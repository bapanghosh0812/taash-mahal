import { CONFIG } from './config';
import { getSetting, one, q, tx } from './db';
import { applyCoins, grantItem, grantTitle, loadPlayer, GameError, saveProgress, checkAchievements, meView, type Player } from './players';
import { recordSeat } from './results';
import { sessionOf } from './sessions';
import { Table, seatFromPlayer, type SeatState } from './table';
import { now } from './util';
import { MEGA_PARTICIPATION_COINS, TOURNEYS, planStages, prizePool, prizeSplit, seatTables, type StagePlan, type TourneyKind } from '../../shared/src/tourney';
import { TIERS, tierIndex, tierOf } from '../../shared/src/ranks';
import type { MatchResult, TourneyView } from '../../shared/src/protocol';

interface Row {
  id: string; kind: TourneyKind; title: string; opens_at: Date; starts_at: Date; status: string; entry: number;
  max_players: number; min_tier: string; state: RunState; result: { winners: { place: number; name: string; prize: number; id: string }[] } | null;
}

interface RunState {
  stage?: number;
  stages?: StagePlan[];
  alive?: string[];
  tables?: { tableId: string; players: string[]; done: boolean; advanced: string[] }[];
  out?: { id: string; stage: number }[];
  finalOrder?: string[];
}

const IST = CONFIG.tzOffsetMin * 60_000;

/* ---------------- schedule ---------------- */

/** Next date at a given IST weekday/hour (weekday 0 = Sunday). */
function nextWeekly(from: number): number {
  const d = new Date(from + IST);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 20, 0, 0));
  const add = (7 - target.getUTCDay()) % 7;
  target.setUTCDate(target.getUTCDate() + add);
  let t = target.getTime() - IST;
  if (t <= from) t += 7 * 86_400_000;
  return t;
}

function lastSundayOfMonth(y: number, m: number): number {
  const d = new Date(Date.UTC(y, m + 1, 0, 21, 0, 0)); // last day 21:00
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.getTime() - IST;
}
function nextMonthly(from: number): number {
  const d = new Date(from + IST);
  let t = lastSundayOfMonth(d.getUTCFullYear(), d.getUTCMonth());
  if (t <= from) t = lastSundayOfMonth(d.getUTCFullYear(), d.getUTCMonth() + 1);
  return t;
}
function nextYearly(from: number): number {
  const d = new Date(from + IST);
  let t = Date.UTC(d.getUTCFullYear(), 11, 31, 19, 0, 0) - IST;
  if (t <= from) t = Date.UTC(d.getUTCFullYear() + 1, 11, 31, 19, 0, 0) - IST;
  return t;
}

const OPEN_BEFORE: Record<TourneyKind, number> = { weekly: 6 * 86_400_000, monthly: 7 * 86_400_000, yearly: 30 * 86_400_000 };

function nextStart(kind: TourneyKind, from: number): number {
  if (CONFIG.tourneyTestMode) {
    const step = kind === 'weekly' ? 10 : kind === 'monthly' ? 30 : 60;
    return Math.ceil((from + 60_000) / (step * 60_000)) * step * 60_000;
  }
  return kind === 'weekly' ? nextWeekly(from) : kind === 'monthly' ? nextMonthly(from) : nextYearly(from);
}

export async function createTourney(kind: TourneyKind, startsAt: number, opensAt?: number): Promise<string> {
  const def = TOURNEYS[kind];
  const opens = opensAt ?? (CONFIG.tourneyTestMode ? now() : startsAt - OPEN_BEFORE[kind]);
  const month = new Date(startsAt + IST).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
  const year = new Date(startsAt + IST).getUTCFullYear();
  const title = kind === 'weekly' ? def.title : kind === 'monthly' ? `${month} ${def.title}` : `${def.title} ${year}`;
  const r = await one<{ id: string }>(
    `INSERT INTO tournaments (kind, title, opens_at, starts_at, status, entry, max_players, min_tier)
     VALUES ($1,$2,to_timestamp($3/1000.0),to_timestamp($4/1000.0),'upcoming',$5,$6,$7) ON CONFLICT (kind, starts_at) DO NOTHING RETURNING id`,
    [kind, title, opens, startsAt, def.entry, def.maxPlayers, def.minTier]);
  return r?.id ?? '';
}

async function ensureScheduled(): Promise<void> {
  for (const kind of Object.keys(TOURNEYS) as TourneyKind[]) {
    const r = await one(`SELECT id FROM tournaments WHERE kind=$1 AND status IN ('upcoming','open') LIMIT 1`, [kind]);
    if (!r) await createTourney(kind, nextStart(kind, now()));
  }
}

/* ---------------- registration ---------------- */

async function eligible(p: Player, t: Row): Promise<string | null> {
  if (TIERS.indexOf(tierOf(p.rp)) < tierIndex(t.min_tier as never)) return `Needs ${TIERS[tierIndex(t.min_tier as never)].name} rank or higher`;
  if (TOURNEYS[t.kind].qualifiersOnly) {
    const year = new Date(t.starts_at.getTime() + IST).getUTCFullYear();
    const qrow = await one('SELECT 1 FROM qualifiers WHERE year=$1 AND player_id=$2 LIMIT 1', [year, p.id]);
    if (!qrow) return 'Only Weekly Cup and Grand Finale winners of this year can enter';
  }
  return null;
}

export async function register(p: Player, id: unknown): Promise<void> {
  if (typeof id !== 'string') throw new GameError('Unknown tournament');
  const t = await one<Row>('SELECT * FROM tournaments WHERE id=$1', [id]).catch(() => null);
  if (!t) throw new GameError('Unknown tournament');
  if (t.status !== 'open') throw new GameError('Registration is not open');
  const why = await eligible(p, t);
  if (why) throw new GameError(why);
  await tx(async (c) => {
    const n = await one<{ n: number }>('SELECT count(*)::int AS n FROM tourney_entries WHERE tourney_id=$1', [id], c);
    if ((n?.n ?? 0) >= t.max_players) throw new GameError('This tournament is full');
    const ins = await q('INSERT INTO tourney_entries (tourney_id, player_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING player_id', [id, p.id], c);
    if (!ins.length) throw new GameError('You are already registered');
    if (t.entry > 0) await applyCoins(p.id, -t.entry, 'tourney_entry', id, c);
  });
}

export async function unregister(p: Player, id: unknown): Promise<void> {
  if (typeof id !== 'string') throw new GameError('Unknown tournament');
  const t = await one<Row>('SELECT * FROM tournaments WHERE id=$1', [id]).catch(() => null);
  if (!t || t.status !== 'open') throw new GameError('You can only leave before it starts');
  await tx(async (c) => {
    const d = await q('DELETE FROM tourney_entries WHERE tourney_id=$1 AND player_id=$2 RETURNING player_id', [id, p.id], c);
    if (!d.length) throw new GameError('You are not registered');
    if (t.entry > 0) await applyCoins(p.id, t.entry, 'tourney_refund', id, c);
  });
}

/* ---------------- views ---------------- */

export async function listTourneys(p: Player): Promise<TourneyView[]> {
  const rows = await q<Row>(`SELECT * FROM tournaments WHERE status IN ('upcoming','open','running')
    OR (status IN ('done','cancelled') AND starts_at > now() - interval '30 days') ORDER BY starts_at DESC LIMIT 30`);
  const counts = await q<{ tourney_id: string; n: number }>('SELECT tourney_id, count(*)::int AS n FROM tourney_entries WHERE tourney_id = ANY($1) GROUP BY tourney_id', [rows.map((r) => r.id)]);
  const mine = await q<{ tourney_id: string }>('SELECT tourney_id FROM tourney_entries WHERE player_id=$1 AND tourney_id = ANY($2)', [p.id, rows.map((r) => r.id)]);
  const special = await getSetting<{ revealed?: boolean; text?: string }>('mega_special', {});
  const out: TourneyView[] = [];
  for (const r of rows) {
    const def = TOURNEYS[r.kind];
    const n = counts.find((c) => c.tourney_id === r.id)?.n ?? 0;
    const why = await eligible(p, r);
    out.push({
      id: r.id, kind: r.kind, title: r.title, status: r.status as TourneyView['status'], opensAt: r.opens_at.getTime(), startsAt: r.starts_at.getTime(),
      entry: Number(r.entry), minTier: r.min_tier, maxPlayers: r.max_players, registered: n, pool: prizePool(def, n),
      youRegistered: mine.some((m) => m.tourney_id === r.id), youEligible: !why, whyNot: why ?? undefined,
      stage: r.state?.stages && r.state.stage !== undefined ? r.state.stages[r.state.stage]?.name : undefined,
      stages: r.status === 'running' || r.status === 'done' ? r.state.stages?.map((s) => ({ name: s.name, players: s.players, tables: s.tables })) : planStages(Math.max(n, 2)).map((s) => ({ name: s.name, players: s.players, tables: s.tables })),
      winners: r.result?.winners?.map((w) => ({ place: w.place, name: w.name, prize: w.prize })),
      specialPrize: r.kind === 'yearly' ? (special.revealed && special.text ? special.text : 'Secret prize, revealed on the day') : undefined,
      blurb: def.blurb,
    });
  }
  return out;
}

/* ---------------- running ---------------- */

const running = new Map<string, Row>();

async function saveState(t: Row): Promise<void> {
  await q('UPDATE tournaments SET state=$2, status=$3 WHERE id=$1', [t.id, JSON.stringify(t.state), t.status]);
}

async function startTourney(t: Row): Promise<void> {
  const entries = await q<{ player_id: string; rp: number }>(
    'SELECT e.player_id, p.rp FROM tourney_entries e JOIN players p ON p.id = e.player_id WHERE e.tourney_id=$1 ORDER BY p.rp DESC', [t.id]);
  if (entries.length < 2) {
    // not enough players: refund everyone and cancel
    for (const e of entries) if (t.entry > 0) await applyCoins(e.player_id, Number(t.entry), 'tourney_refund', t.id).catch(() => {});
    await q("UPDATE tournaments SET status='cancelled' WHERE id=$1", [t.id]);
    for (const e of entries) sessionOf(e.player_id)?.send({ t: 'toast', text: `${t.title} was cancelled (not enough players). Your entry is back.`, kind: 'info' });
    return;
  }
  t.status = 'running';
  t.state = { stage: 0, stages: planStages(entries.length), alive: entries.map((e) => e.player_id), out: [] };
  for (const e of entries) {
    const p = await loadPlayer(e.player_id);
    if (p) { p.stats.tourneyPlayed++; if (t.kind === 'yearly') p.stats.megaPlayed++; await saveProgress(p); }
  }
  running.set(t.id, t);
  await runStage(t);
}

async function runStage(t: Row): Promise<void> {
  const st = t.state;
  const plan = st.stages![st.stage!];
  const def = TOURNEYS[t.kind];
  const isFinal = st.stage === st.stages!.length - 1;
  // re-sort by rating for seeding
  const alive = st.alive!;
  const groups = seatTables(alive, plan.tables);
  st.tables = [];
  for (const g of groups) {
    const table = new Table({
      kind: 'tourney', game: 'callbreak', title: `${t.title} · ${plan.name}`, entry: 0, seats: 4,
      opts: { players: 4, rounds: isFinal ? def.finalRounds : def.roundsPerTable },
      tourney: { id: t.id, stage: plan.name, kind: t.kind },
      onEnd: (tb, order) => onTableEnd(t, tb, order),
    });
    let seat = 0;
    for (const pid of g) {
      const p = await loadPlayer(pid);
      if (!p) continue;
      const sess = sessionOf(pid);
      const s = seatFromPlayer(p, sess?.ip ?? null);
      const free = !sess?.tableId || !Table.all.get(sess.tableId) || Table.all.get(sess.tableId)!.ended;
      if (sess && free) {
        sess.tableId = table.id;
        sess.send({ t: 'toast', text: `${t.title}: your ${plan.name} table is starting!`, kind: 'good' });
      } else {
        // offline players are played by the computer until they come back
        s.away = true;
        sess?.send({ t: 'toast', text: `${t.title}: your ${plan.name} table started. Open Tournaments to join it.`, kind: 'info' });
      }
      table.seats[seat++] = s;
    }
    st.tables.push({ tableId: table.id, players: g, done: false, advanced: [] });
    await table.begin();
  }
  await saveState(t);
}

async function onTableEnd(t: Row, tb: Table, order: SeatState[]): Promise<MatchResult> {
  const st = t.state;
  const plan = st.stages![st.stage!];
  const entry = st.tables!.find((x) => x.tableId === tb.id);
  const humans = order.filter((s) => !s.bot && s.playerId);
  const res: MatchResult = { order: [], coins: [0, 0, 0, 0], rp: [0, 0, 0, 0], xp: [0, 0, 0, 0], canDouble: false };
  for (let i = 0; i < order.length; i++) {
    const s = order[i];
    if (s.bot) continue;
    res.xp[tb.seats.indexOf(s)] = await recordSeat(tb, s, i, { coins: 0, rp: 0 });
  }
  if (entry) {
    entry.done = true;
    const isFinal = st.stage === st.stages!.length - 1;
    if (isFinal) st.finalOrder = humans.map((s) => s.playerId!);
    else {
      entry.advanced = humans.slice(0, plan.advance).map((s) => s.playerId!);
      for (const s of humans.slice(plan.advance)) {
        st.out!.push({ id: s.playerId!, stage: st.stage! });
        sessionOf(s.playerId)?.send({ t: 'toast', text: `You are out of ${t.title} at the ${plan.name}. Well played!`, kind: 'info' });
      }
      for (const id of entry.advanced) sessionOf(id)?.send({ t: 'toast', text: `You advance in ${t.title}! Next table starts soon.`, kind: 'good' });
    }
  }
  await saveState(t);
  if (st.tables!.every((x) => x.done)) {
    // give players a moment on the result screen before the next stage
    setTimeout(() => void advance(t).catch((e) => console.error('tourney advance', e)), 15_000);
  }
  return res;
}

async function advance(t: Row): Promise<void> {
  const st = t.state;
  if (st.stage === st.stages!.length - 1) return finishTourney(t);
  st.alive = st.tables!.flatMap((x) => x.advanced);
  st.stage! += 1;
  // the plan can shrink if players were missing; rebuild the rest from who is left
  const rest = planStages(st.alive.length);
  st.stages = [...st.stages!.slice(0, st.stage), ...rest.map((r, i) => ({ ...r, name: rest.length - 1 === i ? 'Final' : r.name }))];
  await runStage(t);
}

async function finishTourney(t: Row): Promise<void> {
  const st = t.state;
  const def = TOURNEYS[t.kind];
  const entries = await q<{ player_id: string }>('SELECT player_id FROM tourney_entries WHERE tourney_id=$1', [t.id]);
  const pool = prizePool(def, entries.length);
  const final = st.finalOrder ?? [];
  const semiStage = st.stages!.length - 2;
  const semis = semiStage >= 0 ? st.out!.filter((o) => o.stage === semiStage).map((o) => o.id) : [];
  const split = prizeSplit(pool, semis.length);
  const winners: { place: number; name: string; prize: number; id: string }[] = [];
  const year = new Date(t.starts_at.getTime() + IST).getUTCFullYear();
  const special = await getSetting<{ coins?: number; items?: string[]; title?: string; text?: string }>('mega_special', {});

  const give = async (pid: string, place: number, coins: number) => {
    const p = await loadPlayer(pid);
    if (!p) return;
    const items: string[] = [];
    if (coins > 0) await applyCoins(pid, coins, 'tourney_prize', t.id);
    if (place <= 4) p.stats.tourneyFinals++;
    if (t.kind === 'monthly') { if (await grantItem(pid, 'table.grand.gold', 'tourney')) items.push('table.grand.gold'); }
    if (t.kind === 'monthly' && place <= 4) { if (await grantItem(pid, 'back.grand.royal', 'tourney')) items.push('back.grand.royal'); }
    if (t.kind === 'yearly') {
      await applyCoins(pid, MEGA_PARTICIPATION_COINS, 'mega_participation', t.id);
      coins += MEGA_PARTICIPATION_COINS;
      if (await grantItem(pid, 'back.mega.onyx', 'tourney')) items.push('back.mega.onyx');
    }
    if (place === 1) {
      if (await grantItem(pid, 'emote.trophy', 'tourney')) items.push('emote.trophy');
      if (t.kind === 'weekly') { p.stats.weeklyWins++; await grantItem(pid, 'frame.weekly', 'tourney') && items.push('frame.weekly'); await grantTitle(pid, 'Weekly Champion'); }
      if (t.kind === 'monthly') { p.stats.grandWins++; await grantItem(pid, 'frame.grand', 'tourney') && items.push('frame.grand'); await grantTitle(pid, 'Grand Champion'); }
      if (t.kind === 'yearly') {
        p.stats.megaWins++;
        await grantItem(pid, 'frame.mega', 'tourney') && items.push('frame.mega');
        await grantTitle(pid, special.title || 'Mega Legend');
        if (special.coins) { await applyCoins(pid, special.coins, 'mega_special', t.id); coins += special.coins; }
        for (const it of special.items ?? []) if (await grantItem(pid, it, 'mega_special')) items.push(it);
      }
      if (t.kind !== 'yearly') await q('INSERT INTO qualifiers (year, player_id, source) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [year, pid, `${t.kind}:${t.id}`]);
    }
    await q('UPDATE tourney_entries SET place=$3, prize=$4, status=$5 WHERE tourney_id=$1 AND player_id=$2', [t.id, pid, place, coins, place === 1 ? 'winner' : 'out']);
    await checkAchievements(p);
    await saveProgress(p);
    winners.push({ place, name: p.name, prize: coins, id: pid });
    const sess = sessionOf(pid);
    if (sess) {
      sess.send({ t: 'reward', reward: { title: place === 1 ? `You won ${t.title}!` : `${t.title}: you finished #${place}`, coins, items } });
      sess.send({ t: 'me', me: meView(p, sess.tableId) });
    }
  };

  for (let i = 0; i < final.length; i++) await give(final[i], i + 1, split.place[i] ?? 0);
  for (const pid of semis) await give(pid, 5, split.semi);
  // everyone else in the yearly event still gets the participation prize
  if (t.kind === 'yearly') {
    const done = new Set([...final, ...semis]);
    for (const e of entries) if (!done.has(e.player_id)) await give(e.player_id, 9, 0);
  }
  t.status = 'done';
  await q("UPDATE tournaments SET status='done', state=$2, result=$3 WHERE id=$1",
    [t.id, JSON.stringify(st), JSON.stringify({ winners: winners.filter((w) => w.place <= 5).sort((a, b) => a.place - b.place), pool })]);
  running.delete(t.id);
}

/* ---------------- clock ---------------- */

let busy = false;
export async function tourneyTick(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    await ensureScheduled();
    await q(`UPDATE tournaments SET status='open' WHERE status='upcoming' AND opens_at <= now()`);
    const due = await q<Row>(`SELECT * FROM tournaments WHERE status='open' AND starts_at <= now()`);
    for (const t of due) await startTourney(t);
  } catch (e) {
    console.error('tourney tick', e);
  } finally {
    busy = false;
  }
}

/** After a restart, stages that were running are replayed with the players still in. */
export async function resumeTourneys(): Promise<void> {
  const rows = await q<Row>(`SELECT * FROM tournaments WHERE status='running'`);
  for (const t of rows) {
    if (!t.state?.stages) continue;
    running.set(t.id, t);
    await runStage(t).catch((e) => console.error('resume tourney', e));
  }
}

/** Admin: start a tournament now (for testing or a special event). */
export async function startNow(id: string): Promise<void> {
  const t = await one<Row>('SELECT * FROM tournaments WHERE id=$1', [id]);
  if (!t) throw new GameError('Unknown tournament');
  if (t.status !== 'open' && t.status !== 'upcoming') throw new GameError('Already started');
  await startTourney(t);
}

/** When a tournament player connects, put them back at their table. */
export function tourneyTableFor(pid: string): Table | null {
  for (const t of Table.all.values()) if (t.kind === 'tourney' && !t.ended && t.seatOfPlayer(pid) >= 0) return t;
  return null;
}
