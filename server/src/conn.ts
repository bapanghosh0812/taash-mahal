import type { WebSocket } from 'ws';
import { CONFIG } from './config';
import { visitBeat, visitStart, type Device } from './count';
import { one, q } from './db';
import { verifyCrazyToken } from './crazy';
import { createPrivate, doubleWin, joinPrivate, joinQueue, leaveQueue, queueState, startPrivate, startSolo } from './lobby';
import {
  authenticate, buyItem, forgetPlayer, claimDaily, claimMission, claimRefill, ensureMissions, equipItem, flag, GameError, loadPlayer, meView, setAvatar, setName, setTitle,
} from './players';
import { registerSession, sessionOf, unregisterSession, type Session } from './sessions';
import { Table } from './table';
import { listTourneys, register, tourneyTableFor, unregister } from './tournaments';
import { now } from './util';
import { PROTOCOL_VERSION, type ClientMsg, type LeaderRow, type ServerMsg } from '../../shared/src/protocol';
import { ITEM } from '../../shared/src/cosmetics';
import { tierOf } from '../../shared/src/ranks';
import { ACHIEVEMENTS } from '../../shared/src/progress';

let nextId = 1;
const perIp = new Map<string, number>();

/** Token bucket: 20 messages burst, 10 per second sustained. */
class Bucket {
  tokens = 20;
  last = now();
  dropped = 0;
  take(): boolean {
    const t = now();
    this.tokens = Math.min(20, this.tokens + ((t - this.last) / 1000) * 10);
    this.last = t;
    if (this.tokens < 1) { this.dropped++; return false; }
    this.tokens -= 1;
    return true;
  }
}

type Handler = (s: Session, a: any) => Promise<unknown> | unknown;

const currentTable = (s: Session): Table | null => {
  const t = s.tableId ? Table.all.get(s.tableId) : undefined;
  return t ?? null;
};

const refreshMe = (s: Session) => s.send({ t: 'me', me: meView(s.player, s.tableId) });

const RPC: Record<string, Handler> = {
  'me': async (s) => { await ensureMissions(s.player); return meView(s.player, s.tableId); },
  'queue.join': (s, a) => { joinQueue(s, a?.game, a?.tableId); return queueState(s); },
  'solo.start': async (s, a) => { const t = await startSolo(s, a?.draw); return t.id; },
  'queue.leave': (s) => { leaveQueue(s); return null; },

  'table.get': (s) => { const t = currentTable(s); return t ? t.view(t.seatOfPlayer(s.player.id)) : null; },
  'table.act': (s, a) => {
    const t = currentTable(s);
    if (!t) throw new GameError('No table');
    const seat = t.seatOfPlayer(s.player.id);
    if (seat < 0) throw new GameError('You are not at this table');
    const err = t.humanAct(seat, a?.a);
    if (err) {
      // a move the rules forbid means a modified client or a bug: log it
      if (!/turn|running|only allowed/i.test(err)) void flag(s.player.id, 'illegal_move', { game: t.game, err, a: a?.a });
      throw new GameError(err);
    }
    return null;
  },
  /** "go on" after a finished round */
  'table.next': (s) => { const t = currentTable(s); if (t) t.next(t.seatOfPlayer(s.player.id)); return null; },
  /** how fast computer players move, when nobody else is at the table */
  'table.pace': (s, a) => { const t = currentTable(s); if (t) t.setSpeed(t.seatOfPlayer(s.player.id), a?.speed); return null; },
  'table.emote': (s, a) => {
    const t = currentTable(s);
    const id = String(a?.emote ?? '');
    if (!t || !ITEM['emote.' + id] || !s.player.owned.has('emote.' + id)) throw new GameError('Emote not available');
    if (t.emote(t.seatOfPlayer(s.player.id), id)) { s.player.stats.emotes++; }
    return null;
  },
  'table.leave': (s) => {
    const t = currentTable(s);
    if (t) t.leave(s.player.id);
    s.tableId = null;
    refreshMe(s);
    return null;
  },
  'table.rejoin': (s) => {
    const t = tourneyTableFor(s.player.id) ?? findSeatedTable(s.player.id);
    if (!t) throw new GameError('No game to go back to');
    s.tableId = t.id;
    t.rejoin(s.player.id);
    return null;
  },
  'table.double': async (s, a) => { const c = await doubleWin(s, a?.tableId); refreshMe(s); return c; },

  'private.create': (s, a) => { const t = createPrivate(s, a?.game, a?.variant); refreshMe(s); return t.opts.code; },
  'private.join': (s, a) => { joinPrivate(s, a?.code); refreshMe(s); return null; },
  'private.start': async (s) => { await startPrivate(s); return null; },

  'shop.buy': async (s, a) => { await buyItem(s.player, String(a?.item ?? '')); refreshMe(s); return null; },
  'equip': async (s, a) => { await equipItem(s.player, a?.kind, String(a?.item ?? '')); refreshMe(s); return null; },
  'profile.name': async (s, a) => { await setName(s.player, a?.name); refreshMe(s); return null; },
  'profile.avatar': async (s, a) => { await setAvatar(s.player, a?.avatar); refreshMe(s); return null; },
  'profile.title': async (s, a) => { await setTitle(s.player, a?.title ?? ''); refreshMe(s); return null; },
  'profile.get': async (_s, a) => publicProfile(String(a?.id ?? '')),

  'daily.claim': async (s) => { const c = await claimDaily(s.player); refreshMe(s); return c; },
  'mission.claim': async (s, a) => { const c = await claimMission(s.player, a?.id); refreshMe(s); return c; },
  'ad.refill': async (s) => { const c = await claimRefill(s.player); refreshMe(s); return c; },

  'leaderboard': async (s) => leaderboard(s),
  'tourney.list': async (s) => listTourneys(s.player),
  'tourney.register': async (s, a) => { await register(s.player, a?.id); refreshMe(s); return null; },
  'tourney.unregister': async (s, a) => { await unregister(s.player, a?.id); refreshMe(s); return null; },
};

/** The unfinished table this player sits at, if any (after a reload or reconnect). */
function findSeatedTable(pid: string): Table | null {
  for (const t of Table.all.values()) if (!t.ended && t.seatOfPlayer(pid) >= 0) return t;
  return null;
}

async function leaderboard(s: Session): Promise<{ rows: LeaderRow[]; me: LeaderRow }> {
  const rows = await q<{ id: string; name: string; rp: number; avatar: number; equip: { frame?: string }; title: string; stats: { wins?: number } }>(
    'SELECT id, name, rp, avatar, equip, title, stats FROM players WHERE banned=false ORDER BY rp DESC, created_at ASC LIMIT 50');
  const mine = await one<{ n: number }>('SELECT count(*)::int AS n FROM players WHERE banned=false AND rp > $1', [s.player.rp]);
  const row = (r: typeof rows[number], i: number): LeaderRow => ({
    rank: i + 1, name: r.name, rp: r.rp, wins: r.stats?.wins ?? 0, avatar: r.avatar, frame: r.equip?.frame ?? 'frame.plain', title: r.title, me: r.id === s.player.id,
  });
  return {
    rows: rows.map(row),
    me: { rank: (mine?.n ?? 0) + 1, name: s.player.name, rp: s.player.rp, wins: s.player.stats.wins, avatar: s.player.avatar, frame: s.player.equip.frame, title: s.player.title, me: true },
  };
}

async function publicProfile(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new GameError('Unknown player');
  const p = await loadPlayer(id);
  if (!p) throw new GameError('Unknown player');
  return {
    name: p.name, avatar: p.avatar, frame: p.equip.frame, rp: p.rp, rank: tierOf(p.rp).name, title: p.title,
    stats: { games: p.stats.games, wins: p.stats.wins, tricks: p.stats.tricks },
    trophies: ACHIEVEMENTS.filter((a) => p.achievements.has(a.id)).map((a) => a.id),
  };
}

/** Wires one WebSocket connection. */
export function handleConnection(ws: WebSocket, ip: string, device: Device): void {
  const n = (perIp.get(ip) ?? 0) + 1;
  if (n > CONFIG.maxConnPerIp) { ws.close(1008, 'too many connections'); return; }
  perIp.set(ip, n);

  const bucket = new Bucket();
  let session: Session | null = null;
  let helloDone = false;
  const send = (m: ServerMsg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
  const helloTimer = setTimeout(() => { if (!helloDone) ws.close(1008, 'no hello'); }, 10_000);

  ws.on('message', async (raw, isBinary) => {
    if (isBinary) return;
    if (!bucket.take()) {
      if (bucket.dropped > 200) { void flag(session?.player.id ?? null, 'flood', { ip }); ws.close(1008, 'slow down'); }
      return;
    }
    let msg: ClientMsg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.t === 'ping') { send({ t: 'pong', at: Number(msg.at) || 0, now: now() }); return; }

    if (msg.t === 'hello') {
      if (helloDone) return;
      helloDone = true;
      clearTimeout(helloTimer);
      if (msg.v !== PROTOCOL_VERSION) { send({ t: 'kicked', reason: 'update' }); ws.close(); return; }
      try {
        const crazy = msg.crazyToken ? await verifyCrazyToken(msg.crazyToken) : null;
        const { player, token } = await authenticate({ token: msg.token, crazy: crazy ?? undefined, ip });
        await ensureMissions(player);
        session = { id: nextId++, ws, ip, player, tableId: null, queue: null, platform: String(msg.platform ?? 'web').slice(0, 10), device, send };
        const old = registerSession(session);
        if (old) { old.send({ t: 'kicked', reason: 'other_device' }); old.tableId = null; old.ws.close(); }
        const t = tourneyTableFor(player.id) ?? findSeatedTable(player.id);
        if (t) session.tableId = t.id;
        send({ t: 'welcome', token, me: meView(player, session.tableId), now: now(), config: { name: CONFIG.gameName, turnMs: CONFIG.turnMs, bidMs: CONFIG.bidMs, adRewardsLeft: meView(player, null).adRewardsLeft } });
        if (t) t.rejoin(player.id);
        visitStart(session, msg.from);
      } catch (e) {
        send({ t: 'kicked', reason: e instanceof GameError ? e.message : 'server' });
        if (!(e instanceof GameError)) console.error('hello failed', e);
        ws.close();
      }
      return;
    }

    if (msg.t === 'here') { if (session) visitBeat(session, msg.s, msg.n); return; }

    if (msg.t === 'rpc') {
      const id = Number(msg.id) || 0;
      if (!session) { send({ t: 'res', id, ok: false, err: 'not ready' }); return; }
      const h = RPC[String(msg.m)];
      if (!h) { send({ t: 'res', id, ok: false, err: 'unknown' }); return; }
      try {
        const data = await h(session, msg.a);
        send({ t: 'res', id, ok: true, data });
      } catch (e) {
        if (!(e instanceof GameError)) console.error('rpc', msg.m, e);
        send({ t: 'res', id, ok: false, err: e instanceof GameError ? e.message : 'Something went wrong, please try again' });
      }
    }
  });

  ws.on('close', () => {
    clearTimeout(helloTimer);
    const left = (perIp.get(ip) ?? 1) - 1;
    if (left <= 0) perIp.delete(ip); else perIp.set(ip, left);
    if (!session) return;
    leaveQueue(session);
    unregisterSession(session);
    const t = currentTable(session);
    if (t && !t.ended) t.broadcast({ k: 'seat' });
    // drop the cached player some minutes after they leave, unless they are back or still seated
    const pid = session.player.id;
    setTimeout(() => { if (!sessionOf(pid) && !findSeatedTable(pid)) forgetPlayer(pid); }, 10 * 60_000).unref();
  });
}
