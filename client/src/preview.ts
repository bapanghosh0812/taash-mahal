/**
 * The game on one device, with no server: `npm run play` and the builds for Poki, GamePix and Y8.
 * Your profile (coins, shop, missions, trophies, ranks) is kept in this browser, and coin tables
 * run the real game rules and computer players in the browser through the same payout code the
 * server uses. Things that need other real people (private tables, tournaments, the global
 * leaderboard) answer that they need the server; the portal builds do not show them at all.
 * Builds that talk to the server never include this file.
 */
import { conn, config, me, queue, rewards } from './store';
import { startLocal } from './practice';
import type { LocalTable } from './host/local';
import { DEFAULT_EQUIP, ITEM, STARTER_ITEMS, type Kind } from '../../shared/src/cosmetics';
import { ACHIEVEMENTS, emptyStats, missionsFor, type Delta } from '../../shared/src/progress';
import { DAILY_BONUS, REFILL_BELOW, REFILL_COINS, START_COINS, TABLES, XP_PER_MATCH, XP_PER_WIN, MAX_AD_REWARDS_PER_DAY } from '../../shared/src/economy';
import { TOURNEYS, prizePool } from '../../shared/src/tourney';
import { GAMES, SOLITAIRE_REWARD, gameInfo } from '../../shared/src/games';
import type { GameId, GameResult } from '../../shared/src/games/types';
import { coinsFor, rpPlace } from '../../shared/src/payouts';
import { rpChange, TIERS, tierIndex, tierOf } from '../../shared/src/ranks';
import type { Me, MatchResult, TourneyView } from '../../shared/src/protocol';
import { READY } from '../../shared/src/cast';
import { FREE_SEATS, OWN_PAGE, PORTAL, prizeAt } from './portal';
import { tr } from './i18n';

const KEY = PORTAL ? 'tm_save_1' : 'tm_preview_v2';
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

/** the day's missions are drawn from this name */
const WHO = 'preview';
interface Saved { me: Me; day: string; adsUsed: number; solWins: number; lastDaily: string }

function fresh(): Saved {
  const day = today();
  return {
    day, adsUsed: 0, solWins: 0, lastDaily: '',
    me: {
      id: WHO, name: PORTAL ? tr('Player', 'Khiladi') : 'Khiladi', coins: START_COINS, rp: 0, xp: 0, avatar: 0, equip: { ...DEFAULT_EQUIP } as Record<Kind, string>,
      owned: [...STARTER_ITEMS], stats: emptyStats(), achievements: [], streak: 0, dailyReady: true,
      missions: missionsFor(WHO, day).map((d) => ({ id: d.id, text: d.text, target: d.target, progress: 0, reward: d.reward, claimed: false })),
      titles: [], title: '', adRewardsLeft: MAX_AD_REWARDS_PER_DAY, isGuest: true, activeTableId: null,
    },
  };
}

let S: Saved = fresh();

function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Saved;
      s.me = { ...fresh().me, ...s.me, stats: { ...emptyStats(), ...s.me.stats }, activeTableId: null };
      return s;
    }
  } catch { /* ignore */ }
  return fresh();
}

/** Rolls the day over: new missions, daily bonus ready, ad and solitaire counters reset. */
function rollDay() {
  const d = today();
  if (S.day === d) return;
  S.day = d;
  S.adsUsed = 0;
  S.solWins = 0;
  S.me.missions = missionsFor(WHO, d).map((x) => ({ id: x.id, text: x.text, target: x.target, progress: 0, reward: x.reward, claimed: false }));
  S.me.dailyReady = S.lastDaily !== d;
}

function save() {
  S.me.adRewardsLeft = Math.max(0, MAX_AD_REWARDS_PER_DAY - S.adsUsed);
  me.value = { ...S.me, owned: [...S.me.owned], missions: S.me.missions.map((x) => ({ ...x })) };
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* ignore */ }
}

export function startPreview(): void {
  S = load();
  rollDay();
  save();
  config.value = { name: 'Taash Mahal', turnMs: 30000, bidMs: 30000, adRewardsLeft: S.me.adRewardsLeft };
  conn.value = 'online';
}

const fail = (e: string): never => { throw new Error(e); };

function addMissions(d: Delta) {
  for (const x of S.me.missions) {
    const def = missionsFor(WHO, S.day).find((y) => y.id === x.id);
    const inc = def ? d[def.metric] ?? 0 : 0;
    if (inc && !x.claimed) x.progress = Math.min(x.target, x.progress + inc);
  }
}

function checkTrophies() {
  const st = S.me.stats;
  st.bestTier = Math.max(st.bestTier, TIERS.indexOf(tierOf(S.me.rp)));
  for (const a of ACHIEVEMENTS) {
    if (S.me.achievements.includes(a.id) || !a.check(st, S.me.owned.length)) continue;
    S.me.achievements.push(a.id);
    S.me.coins += a.reward;
    rewards.value = [...rewards.value, { title: `Trophy unlocked: ${a.name}`, coins: a.reward, text: a.text }];
  }
}

/** Same bookkeeping as the server's recordSeat, for this device. */
function record(t: LocalTable, place: number, coins: number, rp: number, won: boolean): number {
  const c = t.c[0];
  const st = S.me.stats;
  const xp = XP_PER_MATCH + (won ? XP_PER_WIN : 0) + Math.min(13, c.tricks) + c.handsWon * 2 + c.captures * 2;
  S.me.xp += xp;
  S.me.rp = Math.max(0, S.me.rp + rp);
  S.me.coins += coins;
  st.games++;
  if (won) st.wins++;
  if (place === 1 && !won) st.seconds++;
  st.tricks += c.tricks; st.roundsPlayed += c.rounds; st.bidsMade += c.bidsMade; st.bigBidsMade += c.bigBidsMade; st.eightsMade += c.eightsMade;
  st.aceTricks += c.aceTricks; st.trumpTricks += c.trumpTricks; st.sweeps += c.sweeps;
  st.handsWon = (st.handsWon ?? 0) + c.handsWon;
  st.captures = (st.captures ?? 0) + c.captures;
  st.coinsWon += Math.max(0, coins - t.o.entry);
  st.per = st.per ?? {};
  const pg = (st.per[t.game] = st.per[t.game] ?? { g: 0, w: 0 });
  pg.g++;
  if (won) pg.w++;
  addMissions({
    games: 1, wins: won ? 1 : 0, top2: place <= 1 && t.n > 1 ? 1 : 0, tricks: c.tricks, bidsMade: c.bidsMade, bigBidsMade: c.bigBidsMade,
    aceTricks: c.aceTricks, trumpTricks: c.trumpTricks, roundsPlayed: c.rounds, handsWon: c.handsWon, captures: c.captures,
    highTable: (TABLES.find((x) => x.id === t.o.tableId)?.level ?? 0) >= 2 ? 1 : 0, [`win:${t.game}`]: won ? 1 : 0,
  } as Delta);
  checkTrophies();
  save();
  return xp;
}

function coinTableEnd(t: LocalTable, res: GameResult): MatchResult {
  const zero = () => t.seats.map(() => 0);
  const out: MatchResult = { order: res.order, coins: zero(), rp: zero(), xp: zero(), canDouble: !OWN_PAGE };   // no videos to watch on the game's own page
  const place = res.order.indexOf(0);
  const level = TABLES.find((x) => x.id === t.o.tableId)?.level ?? 0;
  const kind = GAMES[t.game].payout, team = kind === 'team';
  const coins = FREE_SEATS ? (team ? (res.winners?.includes(0) ? prizeAt(t.o.tableId ?? '', true)[0] : 0) : prizeAt(t.o.tableId ?? '')[place] ?? 0) : coinsFor(kind, t.o.entry, t.n, res, 0, place);
  const rp = rpChange(rpPlace(t.n, res, 0, place), level, S.me.rp);
  const won = res.winners ? res.winners.includes(0) : place === 0;
  out.coins[0] = coins;
  out.rp[0] = rp;
  out.xp[0] = record(t, place, coins, rp, won);
  extra = { id: t.id, coins: Math.max(0, coins - t.o.entry) };
  return out;
}

function solitaireEnd(t: LocalTable, res: GameResult): MatchResult {
  let coins = 0;
  if (res.won && S.solWins < SOLITAIRE_REWARD.perDay) { coins = t.o.opts?.drawCount === 3 ? SOLITAIRE_REWARD.draw3 : SOLITAIRE_REWARD.draw1; S.solWins++; }
  const out: MatchResult = { order: [0], coins: [coins], rp: [0], xp: [0], canDouble: false };
  out.xp[0] = record(t, res.won ? 0 : 1, coins, 0, !!res.won);
  return out;
}

/** what a watched ad adds after the last coin table */
let extra = { id: '', coins: 0 };

function sundayAt(h: number): number {
  const d = new Date();
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7));
  d.setHours(h, 0, 0, 0);
  return d.getTime();
}

export function previewCall(m: string, a: any): unknown {
  rollDay();
  const p = S.me;
  switch (m) {
    case 'me': return me.value;
    case 'queue.join': {
      const game = a?.game as GameId;
      const t = TABLES.find((x) => x.id === a?.tableId);
      if (!t || !gameInfo(game)?.coins) fail('Unknown table');
      if (TIERS.indexOf(tierOf(p.rp)) < tierIndex(t!.minRank)) fail(`${t!.name} needs ${TIERS[tierIndex(t!.minRank)].name} rank`);
      const entry = FREE_SEATS ? 0 : t!.entry;
      if (p.coins < entry) fail('Not enough coins for this table');
      p.coins -= entry;
      save();
      queue.value = null;
      startLocal({ game, kind: 'public', title: `${gameInfo(game).name} · ${t!.name}`, entry, tableId: t!.id, onEnd: coinTableEnd });
      return 'local';
    }
    case 'solo.start': {
      const draw = a?.draw === 3 ? 3 : 1;
      startLocal({ game: 'solitaire', kind: 'solo', title: `Solitaire · Draw ${draw}`, entry: 0, tableId: 'solo', opts: { drawCount: draw }, onEnd: solitaireEnd });
      return 'local';
    }
    case 'queue.leave': queue.value = null; return null;
    case 'table.double': {
      const id = String(a?.tableId ?? '');
      if (extra.id !== id || !extra.coins) fail('Already doubled');
      if (S.adsUsed >= MAX_AD_REWARDS_PER_DAY) fail('No more ad rewards today');
      const c = extra.coins;
      extra = { id: '', coins: 0 };
      S.adsUsed++;
      p.coins += c;
      save();
      return c;
    }
    case 'shop.buy': {
      const it = ITEM[a?.item];
      if (!it || it.price <= 0) fail('This item can only be won');
      if (p.owned.includes(it.id)) fail('You already own this');
      if (p.coins < it.price) fail('Not enough coins');
      p.coins -= it.price;
      p.owned.push(it.id);
      checkTrophies();
      save();
      return null;
    }
    case 'equip': {
      if (!p.owned.includes(a?.item)) fail('You do not own this');
      p.equip = { ...p.equip, [a.kind as Kind]: a.item };
      save();
      return null;
    }
    case 'daily.claim': {
      if (!p.dailyReady) fail('Already claimed today');
      const yesterday = new Date(Date.now() + 330 * 60_000 - 86_400_000).toISOString().slice(0, 10);
      p.streak = S.lastDaily === yesterday ? p.streak + 1 : 1;
      const c = DAILY_BONUS[(p.streak - 1) % 7];
      p.coins += c;
      p.dailyReady = false;
      S.lastDaily = S.day;
      save();
      return c;
    }
    case 'mission.claim': {
      const x = p.missions.find((y) => y.id === a?.id);
      if (!x) fail('Unknown mission');
      if (x!.claimed) fail('Already claimed');
      if (x!.progress < x!.target) fail('Not finished yet');
      x!.claimed = true;
      p.coins += x!.reward;
      save();
      return x!.reward;
    }
    case 'ad.refill': {
      if (!PORTAL && p.coins >= REFILL_BELOW) fail(`Refills are for under ${REFILL_BELOW} coins`);
      if (S.adsUsed >= MAX_AD_REWARDS_PER_DAY) fail('No more ad rewards today');
      S.adsUsed++;
      p.coins += REFILL_COINS;
      save();
      return REFILL_COINS;
    }
    case 'profile.name': {
      const n = String(a?.name ?? '').trim();
      if (n.length < 3 || n.length > 16) fail('Names are 3 to 16 letters');
      p.name = n;
      save();
      return null;
    }
    case 'profile.avatar': { const i = Number(a?.avatar) || 0; if (READY.includes(i)) p.avatar = i; save(); return null; }
    case 'profile.title': p.title = p.titles.includes(a?.title) ? a.title : ''; save(); return null;
    case 'leaderboard': {
      const row = { rank: 1, name: p.name, rp: p.rp, wins: p.stats.wins, avatar: p.avatar, frame: p.equip.frame, title: p.title, me: true };
      return { rows: [row], me: row, note: 'The all-player leaderboard appears once the game server is online.' };
    }
    case 'tourney.list': {
      const mk = (kind: 'weekly' | 'monthly' | 'yearly', startsAt: number): TourneyView => {
        const d = TOURNEYS[kind];
        const eligible = kind === 'weekly' || (kind === 'monthly' && tierIndex('master') <= TIERS.indexOf(tierOf(p.rp)));
        return {
          id: kind, kind, title: d.title, status: 'upcoming', opensAt: startsAt - 86_400_000, startsAt,
          entry: d.entry, minTier: d.minTier, maxPlayers: d.maxPlayers, registered: 0, pool: prizePool(d, 0), youRegistered: false,
          youEligible: eligible, whyNot: kind === 'monthly' && !eligible ? 'Needs Master rank or higher' : kind === 'yearly' ? 'Only this year\u2019s Weekly Cup and Grand Finale winners can enter' : undefined,
          specialPrize: kind === 'yearly' ? 'Secret prize, revealed on the day' : undefined, blurb: d.blurb,
        };
      };
      return [mk('weekly', sundayAt(20)), mk('monthly', sundayAt(21)), mk('yearly', new Date(new Date().getFullYear(), 11, 31, 19).getTime())];
    }
    case 'tourney.register': case 'tourney.unregister': return fail('Tournaments are played against real players, so registration opens once the game server is online.');
    case 'private.create': case 'private.join': case 'private.start': return fail('Private tables connect you with friends, so they open once the game server is online. Practice works now.');
    default: return null;
  }
}
