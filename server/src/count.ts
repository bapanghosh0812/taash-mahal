import { CONFIG } from './config';
import { one, q } from './db';
import { dayKey, now } from './util';
import { onlineCount, type Session } from './sessions';
import { GAME_INFO } from '../../shared/src/games';

/**
 * Counts for the owner's daily report: how many people came, how long they played, and what.
 * Only visits to the game's own page are counted. A row knows the random player id, the hour, the game, whether it was
 * a phone or a computer, and which well-known site the visit came from. No name, network address or place is kept here.
 *
 * Counts are gathered in memory and written every 30 seconds, so a busy evening costs the database very little.
 */
export type Device = 'phone' | 'tablet' | 'computer';

/** The kind of device, from the browser's own description. The description itself is not kept. */
export function deviceOf(agent: string | undefined): Device {
  const a = agent ?? '';
  if (/iPad|Tablet|PlayBook|Silk/i.test(a) || (/Android/i.test(a) && !/Mobile/i.test(a))) return 'tablet';
  return /Mobi|iPhone|iPod|Android/i.test(a) ? 'phone' : 'computer';
}

const SITES: [RegExp, string][] = [
  [/(^|\.)google\./, 'google'], [/(^|\.)bing\.com$/, 'bing'], [/(^|\.)(duckduckgo\.com|search\.yahoo\.com|ecosia\.org|yandex\.\w+|search\.brave\.com)$/, 'search'],
  [/(^|\.)instagram\.com$/, 'instagram'], [/(^|\.)(facebook\.com|fb\.com|messenger\.com)$/, 'facebook'], [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'], [/(^|\.)(telegram\.(org|com)|t\.me)$/, 'telegram'], [/(^|\.)(x\.com|twitter\.com|t\.co)$/, 'x'], [/(^|\.)reddit\.com$/, 'reddit'],
  [/(^|\.)github\.(com|io)$/, 'github'], [/(^|\.)(chatgpt\.com|claude\.ai|gemini\.google\.com|perplexity\.ai)$/, 'ai'],
];
/** Where a visit came from, as one of a few fixed words. An address we do not know is only ever "other". */
export function cameFrom(raw: unknown): string {
  if (typeof raw !== 'string' || !raw) return 'direct';
  if (raw === 'invite') return 'invite';
  const host = raw.toLowerCase().slice(0, 100);
  return (SITES.find(([re, name]) => name === 'ai' && re.test(host)) ?? SITES.find(([re]) => re.test(host)))?.[1] ?? 'other';
}

/** a break longer than this starts a new visit */
const VISIT_GAP = '30 minutes';
const PLACES = new Set<string>(['lobby', ...GAME_INFO.map((g) => g.id)]);

const time = new Map<string, number>();                          // "day|hour|player|game" -> seconds
const visits = new Map<number, { s: number; at: number }>();     // visit -> seconds since the last write, last sign of life
const sums = new Map<string, number>();                          // "day|kind|game" -> count
const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

const hourOf = (t: number) => new Date(t + CONFIG.tzOffsetMin * 60_000).getUTCHours();

/** One more of something today, for example a finished game. */
export function bump(kind: string, game = '', by = 1): void { add(sums, `${dayKey()}|${kind}|${game}`, by); }

/** Someone opened the game's page (or came back within half an hour: then the same visit goes on). */
export function visitStart(s: Session, from: unknown): void {
  if (s.platform !== 'web') return;
  const came = cameFrom(from);
  s.count = { visit: null, credit: 45, at: now() };
  const c = s.count;
  void (async () => {
    const r = await one<{ id: number }>(`UPDATE visits SET last_at=now() WHERE id=(SELECT id FROM visits WHERE player_id=$1 AND last_at > now() - interval '${VISIT_GAP}' ORDER BY id DESC LIMIT 1) RETURNING id`, [s.player.id])
      ?? await one<{ id: number }>('INSERT INTO visits (player_id, day, device, came) VALUES ($1,$2,$3,$4) RETURNING id', [s.player.id, dayKey(), s.device, came]);
    c.visit = r?.id ?? null;
  })().catch((e) => console.error('visit', e));
}

/**
 * The page says how many seconds the game was really in use since it last said so: in view, with a tap or key in the last two minutes.
 * It can never claim more time than has passed.
 */
export function visitBeat(s: Session, places: unknown, done: unknown): void {
  const c = s.count;
  if (!c) return;
  const t = now();
  c.credit = Math.min(180, c.credit + (t - c.at) / 1000);
  c.at = t;
  let sum = 0;
  if (places && typeof places === 'object') for (const [k, v] of Object.entries(places).slice(0, 12)) {
    const sec = Math.min(Math.floor(Number(v) || 0), Math.floor(c.credit));
    if (!PLACES.has(k) || sec <= 0) continue;
    c.credit -= sec;
    sum += sec;
    add(time, `${dayKey(t)}|${hourOf(t)}|${s.player.id}|${k}`, sec);
  }
  if (c.visit !== null) { const v = visits.get(c.visit) ?? { s: 0, at: t }; v.s += sum; v.at = t; visits.set(c.visit, v); }
  if (done && typeof done === 'object') for (const [k, v] of Object.entries(done).slice(0, 12)) if (PLACES.has(k) && k !== 'lobby' && Number(v) >= 1) bump('practice', k, Math.min(5, Math.floor(Number(v))));
}

/** Writes what was gathered. Nothing is lost when the database is away for a moment: it is tried again with the next write. */
let writing: Promise<void> | null = null;
export function writeCounts(): Promise<void> { return (writing ??= write().finally(() => { writing = null; })); }
async function write(): Promise<void> {
  const T = [...time], V = [...visits], S = [...sums];
  time.clear(); visits.clear(); sums.clear();
  try {
    if (T.length) {
      const c = T.map(([k]) => k.split('|'));
      await q(`INSERT INTO activity (day, hour, player_id, game, seconds)
        SELECT u.d, u.h, u.p, u.g, u.s FROM unnest($1::date[], $2::int[], $3::uuid[], $4::text[], $5::int[]) AS u(d,h,p,g,s) JOIN players ON players.id = u.p
        ON CONFLICT (day, hour, player_id, game) DO UPDATE SET seconds = activity.seconds + EXCLUDED.seconds`,
      [c.map((x) => x[0]), c.map((x) => +x[1]), c.map((x) => x[2]), c.map((x) => x[3]), T.map(([, s]) => s)]);
      T.length = 0;
    }
    if (V.length) {
      await q('UPDATE visits v SET seconds = v.seconds + u.s, last_at = greatest(v.last_at, to_timestamp(u.a)) FROM unnest($1::bigint[], $2::int[], $3::float8[]) AS u(id,s,a) WHERE v.id = u.id',
        [V.map(([id]) => id), V.map(([, v]) => v.s), V.map(([, v]) => v.at / 1000)]);
      V.length = 0;
    }
    if (S.length) {
      const c = S.map(([k]) => k.split('|'));
      await q(`INSERT INTO day_counts (day, kind, game, n) SELECT * FROM unnest($1::date[], $2::text[], $3::text[], $4::int[])
        ON CONFLICT (day, kind, game) DO UPDATE SET n = CASE WHEN EXCLUDED.kind = 'peak' THEN greatest(day_counts.n, EXCLUDED.n) ELSE day_counts.n + EXCLUDED.n END`,
      [c.map((x) => x[0]), c.map((x) => x[1]), c.map((x) => x[2]), S.map(([, v]) => v)]);
      S.length = 0;
    }
  } catch (e) {
    for (const [k, v] of T) add(time, k, v);
    for (const [id, v] of V) { const o = visits.get(id); visits.set(id, { s: v.s + (o?.s ?? 0), at: Math.max(v.at, o?.at ?? 0) }); }
    for (const [k, v] of S) if (k.includes('|peak|')) sums.set(k, Math.max(v, sums.get(k) ?? 0)); else add(sums, k, v);
    throw e;
  }
}

/** Every 30 seconds: how many people are here, that the server is up, and write it all down. */
export function countTick(): void {
  const k = `${dayKey()}|peak|`;
  sums.set(k, Math.max(sums.get(k) ?? 0, onlineCount()));
  bump('up');
  void writeCounts().catch((e) => console.error('counts', e));
}

/** Rows older than a year are removed (the privacy page says so). */
export async function forgetOldCounts(): Promise<void> {
  const before = dayKey(now() - 366 * 86_400_000);
  await q('DELETE FROM activity WHERE day < $1', [before]);
  await q('DELETE FROM visits WHERE day < $1', [before]);
  await q('DELETE FROM day_counts WHERE day < $1', [before]);
}
