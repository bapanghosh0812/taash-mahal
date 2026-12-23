import WebSocket from 'ws';
import type { ServerMsg, TableView, Me } from '../../shared/src/protocol';
import { PROTOCOL_VERSION } from '../../shared/src/protocol';
import { GAMES } from '../../shared/src/games';
import { mathRng } from '../../shared/src/games/types';

/** A tiny scripted game client for tests. */
export class TestClient {
  ws!: WebSocket;
  me!: Me;
  token = '';
  table: TableView | null = null;
  msgs: ServerMsg[] = [];
  private rid = 1;
  private waiters = new Map<number, (m: any) => void>();
  onTable?: (t: TableView) => void;

  async connect(url: string, token?: string): Promise<void> {
    this.ws = new WebSocket(url);
    await new Promise((r, j) => { this.ws.once('open', r); this.ws.once('error', j); });
    this.ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString()) as ServerMsg;
      this.msgs.push(m);
      if (m.t === 'welcome') { this.me = m.me; this.token = m.token; }
      if (m.t === 'me') this.me = m.me;
      if (m.t === 'table') { this.table = m.table; this.onTable?.(m.table); }
      if (m.t === 'res') { this.waiters.get(m.id)?.(m); this.waiters.delete(m.id); }
    });
    this.ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, token }));
    await this.until(() => !!this.me, 5000);
  }

  rpc(m: string, a?: unknown): Promise<{ ok: boolean; data?: any; err?: string }> {
    const id = this.rid++;
    return new Promise((r) => { this.waiters.set(id, r); this.ws.send(JSON.stringify({ t: 'rpc', id, m, a })); });
  }

  async until(fn: () => boolean, ms = 30000): Promise<void> {
    const end = Date.now() + ms;
    while (!fn()) { if (Date.now() > end) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 20)); }
  }

  act(a: unknown) { return this.rpc('table.act', { a }); }

  /** Plays its own seat with the same computer player the server uses (it decides from this seat's view only). */
  autoplay(): void {
    let lastSeq = -1;
    this.onTable = (t) => {
      if (t.seq === lastSeq || !t.started || t.over || !t.g) return;
      lastSeq = t.seq;
      // a finished round waits for its players: say that we have seen it
      if (t.rest?.gate && t.rest.need.includes(t.you) && !t.rest.done.includes(t.you)) { void this.rpc('table.next').then((r) => { if (!r.ok) this.errors.push(r.err ?? '?'); }); return; }
      if (t.turn !== t.you) return;
      const a = GAMES[t.game].bot(t.g, mathRng);
      // stay under the server's rate limit (10 messages a second)
      const wait = Math.max(0, this.lastAct + 110 - Date.now());
      this.lastAct = Date.now() + wait;
      void new Promise((r) => setTimeout(r, wait)).then(() => this.act(a)).then((r) => { if (!r.ok && !/turn/i.test(r.err ?? '')) this.errors.push(r.err ?? '?'); });
    };
  }
  errors: string[] = [];
  private lastAct = 0;
  close() { this.ws.close(); }
}
