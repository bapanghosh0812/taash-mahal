import { CONFIG } from '../config';
import { one, q } from '../db';
import { GAME_INFO } from '../../../shared/src/games';
import { ITEM } from '../../../shared/src/cosmetics';

/** Everything the daily report says about one day (midnight to midnight in the game's time zone). No player is named. */
export interface Report {
  day: string;
  people: number; peopleBefore: number; fresh: number;
  visits: number; seconds: number; secondsBefore: number;
  /** the last 14 days, oldest first; null before counting began */
  days: { day: string; n: number | null }[];
  hours: number[];
  games: { id: string; name: string; people: number; seconds: number; done: number; left: number; practice: number }[];
  lobbySeconds: number;
  /** finished and left games by kind of table */
  tables: { kind: 'public' | 'private' | 'tourney' | 'solo' | 'practice'; n: number }[];
  together: number;
  /** people by how long they stayed that day: under 1, 1-5, 5-15, 15-30, 30-60 minutes, longer */
  stay: number[];
  came: { from: string; n: number }[];
  device: { phone: number; tablet: number; computer: number };
  back: { fresh1: number; back1: number; fresh7: number; back7: number };
  peak: number;
  /** minutes the server was up, out of 1440 */
  up: number;
  shop: { n: number; coins: number; top: { name: string; n: number }[] };
  daily: number; missions: number; refills: number;
  cups: { title: string; entries: number; status: string }[];
  flags: number;
}

const DAY = 86_400_000;
export const shift = (day: string, by: number): string => new Date(Date.parse(day) + by * DAY).toISOString().slice(0, 10);

/** everyone who was here on a day: a visit began, or a visit from before midnight went on */
const HERE = 'SELECT DISTINCT day, player_id FROM (SELECT day, player_id FROM visits UNION ALL SELECT day, player_id FROM activity) h';

export async function dayReport(day: string): Promise<Report> {
  const from = new Date(Date.parse(day) - CONFIG.tzOffsetMin * 60_000), to = new Date(+from + DAY);
  const num = async (sql: string, p: unknown[]) => (await one<{ n: number }>(sql, p))?.n ?? 0;
  const span = [from, to];

  const first = await one<{ d: string | null }>('SELECT min(day)::text AS d FROM day_counts');
  const per = await q<{ d: string; n: number }>(`SELECT day::text AS d, count(*)::int AS n FROM (${HERE}) x WHERE day > $1::date - 14 AND day <= $1::date GROUP BY 1`, [day]);
  const on = (d: string) => per.find((x) => x.d === d)?.n ?? 0;
  const days = Array.from({ length: 14 }, (_, i) => shift(day, i - 13)).map((d) => ({ day: d, n: first?.d && d >= first.d ? on(d) : null }));

  const secs = (d: string) => num('SELECT coalesce(sum(seconds),0)::int AS n FROM activity WHERE day=$1', [d]);
  const hourRows = await q<{ h: number; n: number }>('SELECT hour AS h, count(DISTINCT player_id)::int AS n FROM activity WHERE day=$1 GROUP BY 1', [day]);
  const gameRows = await q<{ g: string; p: number; s: number }>('SELECT game AS g, count(DISTINCT player_id)::int AS p, sum(seconds)::int AS s FROM activity WHERE day=$1 GROUP BY 1', [day]);
  const counts = await q<{ kind: string; game: string; n: number }>('SELECT kind, game, n FROM day_counts WHERE day=$1', [day]);
  const sum = (f: (c: { kind: string; game: string }) => boolean) => counts.filter(f).reduce((a, c) => a + c.n, 0);

  const stayRows = await q<{ b: number; n: number }>(`SELECT CASE WHEN s < 60 THEN 0 WHEN s < 300 THEN 1 WHEN s < 900 THEN 2 WHEN s < 1800 THEN 3 WHEN s < 3600 THEN 4 ELSE 5 END AS b, count(*)::int AS n
    FROM (SELECT x.player_id, coalesce(sum(a.seconds),0) AS s FROM (${HERE}) x LEFT JOIN activity a ON a.player_id = x.player_id AND a.day = x.day WHERE x.day=$1 GROUP BY 1) t GROUP BY 1`, [day]);
  const came = await q<{ from: string; n: number }>('SELECT came AS "from", count(*)::int AS n FROM visits WHERE day=$1 GROUP BY 1 ORDER BY 2 DESC, 1', [day]);
  const dev = await q<{ device: string; n: number }>('SELECT device, count(DISTINCT player_id)::int AS n FROM visits WHERE day=$1 GROUP BY 1', [day]);
  const devN = (d: string) => dev.find((x) => x.device === d)?.n ?? 0;

  // of the people who came for the first time some days ago, how many were here on this day
  const born = (d: string) => { const a = new Date(Date.parse(d) - CONFIG.tzOffsetMin * 60_000); return [a, new Date(+a + DAY)]; };
  const FRESH = `SELECT x.player_id FROM (${HERE}) x JOIN players p ON p.id = x.player_id WHERE x.day=$1 AND p.created_at >= $2 AND p.created_at < $3`;
  const cohort = async (d: string) => {
    const p = [d, ...born(d)];
    return { fresh: await num(`SELECT count(*)::int AS n FROM (${FRESH}) f`, p), back: await num(`SELECT count(*)::int AS n FROM (${FRESH}) f WHERE EXISTS (SELECT 1 FROM (${HERE}) y WHERE y.player_id = f.player_id AND y.day=$4)`, [...p, day]) };
  };
  const b1 = await cohort(shift(day, -1)), b7 = await cohort(shift(day, -7));

  const sold = await q<{ ref: string; n: number; c: number }>("SELECT ref, count(*)::int AS n, sum(-delta)::bigint AS c FROM ledger WHERE reason='shop' AND at >= $1 AND at < $2 GROUP BY 1 ORDER BY 2 DESC, 3 DESC", span);
  const reason = (r: string) => num('SELECT count(*)::int AS n FROM ledger WHERE reason=$3 AND at >= $1 AND at < $2', [...span, r]);
  const KINDS = ['public', 'private', 'tourney', 'solo'] as const;

  return {
    day,
    people: on(day), peopleBefore: on(shift(day, -1)),
    fresh: await num(`SELECT count(*)::int AS n FROM (${FRESH}) f`, [day, ...span]),
    visits: await num('SELECT count(*)::int AS n FROM visits WHERE day=$1', [day]),
    seconds: await secs(day), secondsBefore: await secs(shift(day, -1)),
    days,
    hours: Array.from({ length: 24 }, (_, h) => hourRows.find((x) => x.h === h)?.n ?? 0),
    games: GAME_INFO.map((g) => {
      const r = gameRows.find((x) => x.g === g.id);
      return {
        id: g.id, name: g.name, people: r?.p ?? 0, seconds: r?.s ?? 0,
        done: sum((c) => c.game === g.id && c.kind.startsWith('done:')), left: sum((c) => c.game === g.id && c.kind.startsWith('left:')),
        practice: sum((c) => c.game === g.id && c.kind === 'practice'),
      };
    }).sort((a, b) => b.seconds - a.seconds),
    lobbySeconds: gameRows.find((x) => x.g === 'lobby')?.s ?? 0,
    tables: [...KINDS.map((k) => ({ kind: k, n: sum((c) => c.kind === `done:${k}`) })), { kind: 'practice' as const, n: sum((c) => c.kind === 'practice') }],
    together: sum((c) => c.kind === 'together'),
    stay: Array.from({ length: 6 }, (_, i) => stayRows.find((x) => x.b === i)?.n ?? 0),
    came,
    device: { phone: devN('phone'), tablet: devN('tablet'), computer: devN('computer') },
    back: { fresh1: b1.fresh, back1: b1.back, fresh7: b7.fresh, back7: b7.back },
    peak: sum((c) => c.kind === 'peak'),
    up: Math.min(1440, Math.round(sum((c) => c.kind === 'up') / 2)),
    shop: { n: sold.reduce((a, x) => a + x.n, 0), coins: sold.reduce((a, x) => a + Number(x.c), 0), top: sold.slice(0, 3).map((x) => ({ name: ITEM[x.ref]?.name ?? x.ref, n: x.n })) },
    daily: await reason('daily'), missions: await reason('mission'), refills: await reason('ad_refill'),
    cups: (await q<{ title: string; entries: number; status: string }>(`SELECT t.title, t.status, (SELECT count(*)::int FROM tourney_entries e WHERE e.tourney_id = t.id) AS entries FROM tournaments t WHERE t.starts_at >= $1 AND t.starts_at < $2 ORDER BY t.starts_at`, span)).slice(0, 4),
    flags: await num('SELECT count(*)::int AS n FROM flags WHERE at >= $1 AND at < $2', span),
  };
}
