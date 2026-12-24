import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../../shared/src/protocol';
import { config, conn, kickedReason, me, queue, rewards, screen, setLatestTable, setSkew, tableGone, tableInbox, toast } from './store';
import { platform } from './platform';
import { isLocal, localCall } from './practice';
import { cameFrom } from './came';

/** One WebSocket to the game server, with automatic reconnect and request/response calls. */

const TOKEN_KEY = 'tm_token';

function serverUrl(): string {
  const env = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (env) return env;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.hostname || 'localhost'}:8787`;
}

let ws: WebSocket | null = null;
let retry = 0;
let rid = 1;
const pending = new Map<number, { ok: (v: any) => void; fail: (e: Error) => void; timer: number }>();
let stopped = false;

function getToken(): string | undefined {
  try { return localStorage.getItem(TOKEN_KEY) || undefined; } catch { return undefined; }
}
function setToken(t: string): void {
  try { localStorage.setItem(TOKEN_KEY, t); } catch { /* ignore */ }
}

/** Set only by the one-device build, which runs without a server. */
let previewHandler: ((m: string, a: unknown) => unknown) | null = null;
export const setPreviewHandler = (h: typeof previewHandler) => { previewHandler = h; };

export async function connect(): Promise<void> {
  if (stopped) return;
  conn.value = 'connecting';
  const crazyToken = await platform.userToken();
  const sock = new WebSocket(serverUrl());
  ws = sock;
  sock.onopen = () => {
    retry = 0;
    send({ t: 'hello', v: PROTOCOL_VERSION, token: getToken(), crazyToken: crazyToken ?? undefined, platform: platform.id, lang: navigator.language, from: cameFrom() });
  };
  sock.onmessage = (e) => {
    let m: ServerMsg;
    try { m = JSON.parse(e.data); } catch { return; }
    handle(m);
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    for (const [, p] of pending) { clearTimeout(p.timer); p.fail(new Error('Connection lost')); }
    pending.clear();
    if (conn.value === 'kicked' || stopped) return;
    conn.value = 'offline';
    const delay = Math.min(8000, 500 * 2 ** retry++);
    setTimeout(() => void connect(), delay);
  };
}

function send(m: ClientMsg): boolean {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(m));
  return true;
}
/** Used by count.ts; false when there is no connection just now. */
export const tell = (m: Extract<ClientMsg, { t: 'here' }>): boolean => conn.value === 'online' && send(m);

/** Calls a server method; rejects with the server's message on failure. */
export function call<T = unknown>(m: string, a?: unknown): Promise<T> {
  const local = localCall(m, a);
  if (local) return local.ok ? Promise.resolve((local.data ?? null) as T) : Promise.reject(new Error(local.err));
  if (import.meta.env.VITE_PREVIEW && previewHandler) {
    try { return Promise.resolve(previewHandler(m, a) as T); } catch (e) { return Promise.reject(e); }
  }
  return new Promise((ok, fail) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) { fail(new Error('Not connected, please wait')); return; }
    const id = rid++;
    const timer = window.setTimeout(() => { pending.delete(id); fail(new Error('The server did not answer')); }, 12_000);
    pending.set(id, { ok, fail, timer });
    send({ t: 'rpc', id, m, a });
  });
}

/** Like call, but shows the error as a toast and returns null. */
export async function act<T = unknown>(m: string, a?: unknown): Promise<T | null> {
  try {
    return await call<T>(m, a);
  } catch (e) {
    toast((e as Error).message, 'bad');
    return null;
  }
}

function handle(m: ServerMsg): void {
  switch (m.t) {
    case 'welcome':
      setToken(m.token);
      setSkew(m.now - Date.now());
      me.value = m.me;
      config.value = m.config;
      conn.value = 'online';
      if (!m.me.activeTableId && screen.value === 'game') screen.value = 'lobby';
      break;
    case 'me':
      me.value = m.me;
      break;
    case 'res': {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      clearTimeout(p.timer);
      if (m.ok) p.ok(m.data); else p.fail(new Error(m.err || 'Error'));
      break;
    }
    case 'table':
      if (isLocal()) break;
      setSkew(m.table.now - Date.now());
      setLatestTable(m.table);
      tableInbox.value = [...tableInbox.value, m.table];
      if (screen.value !== 'game' && screen.value !== 'private') screen.value = m.table.kind === 'private' && !m.table.started ? 'private' : 'game';
      if (screen.value === 'private' && m.table.started) screen.value = 'game';
      break;
    case 'tableGone':
      setLatestTable(null);
      tableGone.value++;
      break;
    case 'queue':
      queue.value = m.state;
      break;
    case 'toast':
      toast(m.text, m.kind ?? 'info', 4500);
      break;
    case 'reward':
      rewards.value = [...rewards.value, m.reward];
      break;
    case 'kicked':
      conn.value = 'kicked';
      kickedReason.value = m.reason === 'other_device' ? 'You opened the game somewhere else.' : m.reason === 'update' ? 'A new version is out. Please reload.' : m.reason;
      break;
    case 'pong':
      break;
  }
}

export function reconnectNow(): void {
  stopped = false;
  conn.value = 'connecting';
  retry = 0;
  ws?.close();
  if (!ws) void connect();
}
