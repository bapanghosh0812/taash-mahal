import { applyCoins, addMissionProgress, checkAchievements, loadPlayer, saveProgress, meView } from './players';
import { sessionOf } from './sessions';
import { one } from './db';
import type { SeatState, Table } from './table';
import { XP_PER_MATCH, XP_PER_WIN } from '../../shared/src/economy';
import { coinsFor, rpPlace } from '../../shared/src/payouts';
import { rpChange } from '../../shared/src/ranks';
import type { MatchResult } from '../../shared/src/protocol';
import { ACHIEVEMENTS, type Delta } from '../../shared/src/progress';
import { GAMES, SOLITAIRE_REWARD } from '../../shared/src/games';
import type { GameResult } from '../../shared/src/games/types';

/** Stats, missions, XP and achievements for one human seat after a match. */
export async function recordSeat(t: Table, s: SeatState, place: number, extra: { coins: number; rp: number; won?: boolean }): Promise<number> {
  if (!s.playerId) return 0;
  const p = await loadPlayer(s.playerId);
  if (!p) return 0;
  const c = s.c;
  const win = extra.won ?? place === 0;
  const xp = XP_PER_MATCH + (win ? XP_PER_WIN : 0) + Math.min(13, c.tricks) + c.handsWon * 2 + c.captures * 2;
  p.xp += xp;
  p.rp = Math.max(0, p.rp + extra.rp);
  const st = p.stats;
  st.games++;
  if (win) st.wins++;
  if (place === 1 && !extra.won) st.seconds++;
  st.tricks += c.tricks;
  st.roundsPlayed += c.rounds;
  st.bidsMade += c.bidsMade;
  st.bigBidsMade += c.bigBidsMade;
  st.eightsMade += c.eightsMade;
  st.aceTricks += c.aceTricks;
  st.trumpTricks += c.trumpTricks;
  st.sweeps += c.sweeps;
  st.handsWon = (st.handsWon ?? 0) + c.handsWon;
  st.captures = (st.captures ?? 0) + c.captures;
  st.coinsWon += Math.max(0, extra.coins - (t.kind === 'public' ? t.opts.entry : 0));
  st.per = st.per ?? {};
  const pg = (st.per[t.game] = st.per[t.game] ?? { g: 0, w: 0 });
  pg.g++;
  if (win) pg.w++;
  if (t.kind === 'private') st.privateGames++;
  const d: Delta = {
    games: 1, wins: win ? 1 : 0, top2: place <= 1 && t.seats.length > 1 ? 1 : 0, tricks: c.tricks, bidsMade: c.bidsMade, bigBidsMade: c.bigBidsMade,
    aceTricks: c.aceTricks, trumpTricks: c.trumpTricks, roundsPlayed: c.rounds, handsWon: c.handsWon, captures: c.captures,
    highTable: t.kind === 'public' && (t.opts.tier?.level ?? 0) >= 2 ? 1 : 0, privateGames: t.kind === 'private' ? 1 : 0,
    [`win:${t.game}`]: win ? 1 : 0,
  } as Delta;
  await addMissionProgress(p, d);
  if (extra.coins > 0) await applyCoins(p.id, extra.coins, t.game === 'solitaire' ? 'solitaire' : 'win', t.id);
  const got = await checkAchievements(p);
  await saveProgress(p);
  const sess = sessionOf(p.id);
  if (sess) {
    for (const a of got) {
      const def = ACHIEVEMENTS.find((x) => x.id === a)!;
      sess.send({ t: 'reward', reward: { title: `Trophy unlocked: ${def.name}`, coins: def.reward, text: def.text } });
    }
    sess.send({ t: 'me', me: meView(p, sess.tableId) });
  }
  return xp;
}

const empty = (t: Table): MatchResult => {
  const z = () => t.seats.map(() => 0);
  return { order: [], coins: z(), rp: z(), xp: z(), canDouble: false };
};

/** End of a public table: coins by the game's payout kind, rating change, then stats. */
export async function finishPublic(t: Table, order: SeatState[], res: GameResult): Promise<MatchResult> {
  const out = empty(t);
  out.canDouble = true;
  const level = t.opts.tier?.level ?? 0;
  for (let place = 0; place < order.length; place++) {
    const s = order[place];
    const seat = t.seats.indexOf(s);
    if (s.bot) continue;
    const coins = coinsFor(GAMES[t.game].payout, t.opts.entry, t.seats.length, res, seat, place);
    const rp = rpChange(rpPlace(t.seats.length, res, seat, place), level, s.rp);
    const won = res.winners ? res.winners.includes(seat) : place === 0;
    out.coins[seat] = coins;
    out.rp[seat] = rp;
    out.xp[seat] = await recordSeat(t, s, place, { coins, rp, won });
  }
  return out;
}

export async function finishPrivate(t: Table, order: SeatState[], res: GameResult): Promise<MatchResult> {
  const out = empty(t);
  for (let place = 0; place < order.length; place++) {
    const s = order[place];
    if (s.bot) continue;
    const seat = t.seats.indexOf(s);
    out.xp[seat] = await recordSeat(t, s, place, { coins: 0, rp: 0, won: res.winners ? res.winners.includes(seat) : place === 0 });
  }
  return out;
}

/** Solitaire: a server-checked win pays a few times a day; no rating change. */
export async function finishSolo(t: Table, order: SeatState[], res: GameResult): Promise<MatchResult> {
  const out = empty(t);
  const s = order[0];
  if (!s || s.bot || !s.playerId) return out;
  let coins = 0;
  if (res.won) {
    const today = await one<{ n: number }>(
      "SELECT count(*)::int AS n FROM ledger WHERE player_id=$1 AND reason='solitaire' AND at > now() - interval '24 hours'", [s.playerId]);
    if ((today?.n ?? 0) < SOLITAIRE_REWARD.perDay) coins = t.opts.opts.drawCount === 3 ? SOLITAIRE_REWARD.draw3 : SOLITAIRE_REWARD.draw1;
  }
  out.coins[0] = coins;
  out.xp[0] = await recordSeat(t, s, res.won ? 0 : 1, { coins, rp: 0, won: !!res.won });
  return out;
}
