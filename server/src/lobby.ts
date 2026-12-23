import { CONFIG } from './config';
import { applyCoins, flag, GameError, useAdReward, meView } from './players';
import { finishPrivate, finishPublic, finishSolo } from './results';
import { sessionOf, type Session } from './sessions';
import { Table, seatFromPlayer } from './table';
import { joinCode, now } from './util';
import { TABLES } from '../../shared/src/economy';
import { tierIndex, tierOf, TIERS } from '../../shared/src/ranks';
import type { QueueState } from '../../shared/src/protocol';
import { GAME_INFO, VARIANTS, gameInfo, optsFor, variantOpts } from '../../shared/src/games';
import type { GameId } from '../../shared/src/games/types';

const GAME_IDS = new Set<string>(GAME_INFO.map((g) => g.id));
export function asGame(v: unknown, fallback: GameId = 'callbreak'): GameId {
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'string' || !GAME_IDS.has(v)) throw new GameError('Unknown game');
  return v as GameId;
}

/* ---------------- matchmaking for public tables ---------------- */

interface Waiting { s: Session; since: number }
const queues = new Map<string, Waiting[]>();
for (const g of GAME_INFO) if (g.coins) for (const t of TABLES) queues.set(`${g.id}:${t.id}`, []);
const keyParts = (k: string) => { const [game, tableId] = k.split(':'); return { game: game as GameId, tableId }; };

/** How often two accounts sat at the same public table in the last day (soft-play collusion check). */
const pairSeen = new Map<string, { n: number; first: number }>();

export function queueState(s: Session): QueueState | null {
  if (!s.queue) return null;
  const list = queues.get(s.queue) ?? [];
  const me = list.find((w) => w.s === s);
  if (!me) return null;
  const oldest = list[0]?.since ?? me.since;
  const { game, tableId } = keyParts(s.queue);
  return { game, tableId, since: me.since, botsAt: oldest + CONFIG.botFillMs, waiting: list.length, seats: gameInfo(game).seats };
}

export function joinQueue(s: Session, gameRaw: unknown, tableId: unknown): void {
  const game = asGame(gameRaw);
  if (!gameInfo(game).coins) throw new GameError('This game has no coin tables');
  const tier = TABLES.find((t) => t.id === tableId);
  if (!tier) throw new GameError('Unknown table');
  if (s.tableId && Table.all.get(s.tableId) && !Table.all.get(s.tableId)!.ended) throw new GameError('You are already at a table');
  if (TIERS.indexOf(tierOf(s.player.rp)) < tierIndex(tier.minRank)) throw new GameError(`${tier.name} needs ${TIERS[tierIndex(tier.minRank)].name} rank`);
  if (s.player.coins < tier.entry) throw new GameError('Not enough coins for this table');
  leaveQueue(s);
  const key = `${game}:${tier.id}`;
  s.queue = key;
  queues.get(key)!.push({ s, since: now() });
  notifyQueue(key);
}

export function leaveQueue(s: Session): void {
  if (!s.queue) return;
  const list = queues.get(s.queue);
  if (list) {
    const i = list.findIndex((w) => w.s === s);
    if (i >= 0) list.splice(i, 1);
    const id = s.queue;
    s.queue = null;
    notifyQueue(id);
  } else s.queue = null;
  s.send({ t: 'queue', state: null });
}

function notifyQueue(tierId: string): void {
  for (const w of queues.get(tierId) ?? []) w.s.send({ t: 'queue', state: queueState(w.s) });
}

/** Picks up to 4 waiting players with different networks, oldest first. */
function pickDistinct(list: Waiting[], n: number): Waiting[] {
  const out: Waiting[] = [];
  const ips = new Set<string>();
  for (const w of list) {
    if (out.length === n) break;
    if (ips.has(w.s.ip)) continue;
    ips.add(w.s.ip);
    out.push(w);
  }
  return out;
}

async function formTable(key: string, group: Waiting[]): Promise<void> {
  const { game, tableId } = keyParts(key);
  const tier = TABLES.find((t) => t.id === tableId)!;
  const seats = gameInfo(game).seats;
  const list = queues.get(key)!;
  for (const w of group) { list.splice(list.indexOf(w), 1); w.s.queue = null; }
  const t = new Table({
    kind: 'public', game, title: `${gameInfo(game).name} · ${tier.name}`, entry: tier.entry, seats, opts: optsFor(game, tier.entry, seats), tier, onEnd: finishPublic,
  });
  let seat = 0;
  for (const w of group) {
    // the entry is taken when the table forms; a player who spent the coins meanwhile is skipped
    try {
      await applyCoins(w.s.player.id, -tier.entry, 'entry', t.id);
    } catch {
      w.s.send({ t: 'toast', text: 'Not enough coins for this table', kind: 'bad' });
      w.s.send({ t: 'queue', state: null });
      continue;
    }
    t.seats[seat++] = seatFromPlayer(w.s.player, w.s.ip);
    w.s.tableId = t.id;
    w.s.send({ t: 'queue', state: null });
    w.s.send({ t: 'me', me: meView(w.s.player, t.id) });
  }
  if (seat === 0) { t.dispose(); return; }
  trackPairs(t);
  await t.begin();
  notifyQueue(key);
}

function trackPairs(t: Table): void {
  const ids = t.humanSeats().map((i) => t.seats[i]!.playerId!).sort();
  const cutoff = now() - 86_400_000;
  for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
    const k = ids[a] + '|' + ids[b];
    const e = pairSeen.get(k);
    if (!e || e.first < cutoff) { pairSeen.set(k, { n: 1, first: now() }); continue; }
    e.n++;
    if (e.n === 8) void flag(ids[a], 'frequent_pair', { with: ids[b], times: e.n });
  }
  if (pairSeen.size > 200_000) pairSeen.clear();
}

let ticking = false;
export async function matchmakerTick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    for (const [key, list] of queues) {
      if (!list.length) continue;
      const n = gameInfo(keyParts(key).game).seats;
      // drop players who disconnected
      for (const w of [...list]) if (sessionOf(w.s.player.id) !== w.s) list.splice(list.indexOf(w), 1);
      while (list.length >= n) {
        const g = pickDistinct(list, n);
        if (g.length < n) break;
        await formTable(key, g);
      }
      if (list.length && now() - list[0].since >= CONFIG.botFillMs) {
        await formTable(key, pickDistinct(list, n));
      }
    }
  } finally {
    ticking = false;
  }
}

/* ---------------- private tables ---------------- */

const byCode = new Map<string, Table>();

/** Private tables are free: chip games use play chips, nothing is paid out. */
export function createPrivate(s: Session, gameRaw: unknown, variant: unknown): Table {
  if (s.tableId && Table.all.get(s.tableId) && !Table.all.get(s.tableId)!.ended) throw new GameError('You are already at a table');
  const game = asGame(gameRaw);
  if (game === 'solitaire') throw new GameError('Solitaire is played alone');
  leaveQueue(s);
  const seats = gameInfo(game).seats;
  let code = joinCode();
  while (byCode.has(code)) code = joinCode();
  const opts = { ...optsFor(game, 10_000, seats), ...variantOpts(game, variant) };
  const how = VARIANTS[game]?.find((x) => x.id === variant);
  const t = new Table({
    kind: 'private', game, title: `${gameInfo(game).name}, ${how ? how.name : 'private'}`, entry: 0, seats, opts, code, onEnd: finishPrivate,
    onDispose: (tt) => byCode.delete(tt.opts.code!),
  });
  byCode.set(code, t);
  t.seats[0] = seatFromPlayer(s.player, s.ip);
  t.host = 0;
  s.tableId = t.id;
  // a private table nobody starts closes itself after 20 minutes
  setTimeout(() => { if (!t.started) t.dispose(); }, 20 * 60_000).unref();
  t.broadcast({ k: 'seat' });
  return t;
}

export function joinPrivate(s: Session, code: unknown): Table {
  if (typeof code !== 'string') throw new GameError('Enter a table code');
  const t = byCode.get(code.trim().toUpperCase());
  if (!t || t.ended) throw new GameError('No table with that code');
  if (t.seatOfPlayer(s.player.id) >= 0) { s.tableId = t.id; t.rejoin(s.player.id); return t; }
  if (t.started) throw new GameError('That game has already started');
  const free = t.emptySeats();
  if (!free.length) throw new GameError('That table is full');
  if (s.tableId && Table.all.get(s.tableId) && !Table.all.get(s.tableId)!.ended) throw new GameError('You are already at a table');
  leaveQueue(s);
  t.seats[free[0]] = seatFromPlayer(s.player, s.ip);
  s.tableId = t.id;
  t.broadcast({ k: 'seat' });
  return t;
}

export async function startPrivate(s: Session): Promise<void> {
  const t = s.tableId ? Table.all.get(s.tableId) : undefined;
  if (!t || t.kind !== 'private') throw new GameError('You are not at a private table');
  if (t.seatOfPlayer(s.player.id) !== t.host) throw new GameError('Only the host can start');
  if (t.started) return;
  await t.begin();
}

/* ---------------- solitaire ---------------- */

export async function startSolo(s: Session, draw: unknown): Promise<Table> {
  if (s.tableId && Table.all.get(s.tableId) && !Table.all.get(s.tableId)!.ended) throw new GameError('You are already at a table');
  leaveQueue(s);
  const drawCount = draw === 3 ? 3 : 1;
  const t = new Table({
    kind: 'solo', game: 'solitaire', title: drawCount === 3 ? 'Solitaire · Draw 3' : 'Solitaire · Draw 1', entry: 0, seats: 1,
    opts: { players: 1, drawCount }, onEnd: finishSolo,
  });
  t.seats[0] = seatFromPlayer(s.player, s.ip);
  s.tableId = t.id;
  await t.begin();
  return t;
}

/* ---------------- double coins after a public win ---------------- */

export async function doubleWin(s: Session, tableId: unknown): Promise<number> {
  const t = typeof tableId === 'string' ? Table.all.get(tableId) : undefined;
  if (!t || !t.ended || !t.result || t.kind !== 'public' || !t.result.canDouble) throw new GameError('This reward has expired');
  const seat = t.seatOfPlayer(s.player.id);
  // only the winnings above the entry are doubled
  const coins = seat >= 0 ? Math.max(0, t.result.coins[seat] - t.opts.entry) : 0;
  if (coins <= 0) throw new GameError('Nothing to double');
  if (t.doubled.has(seat)) throw new GameError('Already doubled');
  t.doubled.add(seat);
  await useAdReward(s.player);
  await applyCoins(s.player.id, coins, 'ad_double', t.id);
  return coins;
}
