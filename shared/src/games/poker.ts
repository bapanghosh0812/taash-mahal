import { GATE_MS } from '../pace';
import { fullDeck, rankOf, suitOf, type Card } from '../cards';
import { shuffled, type GameEvent, type GameModule, type Rng } from './types';

/**
 * No-Limit Texas Hold'em with coins (chips) only.
 *
 * Hands: dealer button moves each hand, small/big blinds (heads-up: the dealer posts the small blind
 * and acts first pre-flop), 2 hole cards, betting pre-flop / flop / turn / river. Minimum raise is the
 * size of the last full bet or raise (at least the big blind). An all-in for less than a full raise does
 * not reopen betting for players who already acted. Uncalled bets go back at the end of each round,
 * side pots are built from all-ins, ties split (odd chips to the first winner left of the button).
 * Seats with 0 chips are out. The match ends after `rounds` hands or when one seat has every chip.
 */

// ---------------------------------------------------------------------------------------------
// Hand evaluation

export const HAND_NAMES = [
  'High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush', 'Royal flush',
] as const;

export interface HandValue { cat: number; name: string; score: number }
export interface HandValueBest extends HandValue { best: Card[] }

/** Highest straight in a rank set (ace also counts low): returns the top rank, or 0. */
function straightHigh(has: (r: number) => boolean): number {
  const h = (r: number) => has(r === 1 ? 14 : r);
  for (let hi = 14; hi >= 5; hi--) {
    if (h(hi) && h(hi - 1) && h(hi - 2) && h(hi - 3) && h(hi - 4)) return hi;
  }
  return 0;
}

/** Best five cards of up to seven, with the five cards themselves (for highlighting). */
export function evaluateBest(cards: Card[]): HandValueBest {
  const byRank: Card[][] = Array.from({ length: 15 }, () => []);
  const bySuit: Card[][] = [[], [], [], []];
  for (const c of cards) { byRank[rankOf(c)].push(c); bySuit[suitOf(c)].push(c); }
  const desc = (list: Card[]) => [...list].sort((a, b) => rankOf(b) - rankOf(a));
  const make = (cat: number, ranks: number[], best: Card[]): HandValueBest => {
    let score = cat;
    for (let i = 0; i < 5; i++) score = score * 15 + (ranks[i] ?? 0);
    return { cat, name: HAND_NAMES[cat], score, best };
  };
  const kickers = (used: Set<number>, k: number) => desc(cards.filter((c) => !used.has(rankOf(c)))).slice(0, k);
  const straightCards = (hi: number, pool: Card[][]) => {
    const out: Card[] = [];
    for (let r = hi; r > hi - 5; r--) out.push(pool[r === 1 ? 14 : r][0]);
    return out;
  };

  // straight flush / royal flush
  const fs = bySuit.findIndex((l) => l.length >= 5);
  if (fs >= 0) {
    const pool: Card[][] = Array.from({ length: 15 }, () => []);
    for (const c of bySuit[fs]) pool[rankOf(c)].push(c);
    const hi = straightHigh((r) => pool[r].length > 0);
    if (hi) return make(hi === 14 ? 9 : 8, [hi], straightCards(hi, pool));
  }

  const quads: number[] = [], trips: number[] = [], pairs: number[] = [];
  for (let r = 14; r >= 2; r--) {
    const n = byRank[r].length;
    if (n === 4) quads.push(r); else if (n === 3) trips.push(r); else if (n === 2) pairs.push(r);
  }

  if (quads.length) {
    const q = quads[0];
    const k = kickers(new Set([q]), 1);
    return make(7, [q, ...k.map(rankOf)], [...byRank[q], ...k]);
  }
  if (trips.length && (trips.length > 1 || pairs.length)) {
    const t = trips[0];
    const p = Math.max(trips[1] ?? 0, pairs[0] ?? 0);
    return make(6, [t, p], [...byRank[t], ...byRank[p].slice(0, 2)]);
  }
  if (fs >= 0) {
    const top = desc(bySuit[fs]).slice(0, 5);
    return make(5, top.map(rankOf), top);
  }
  const sh = straightHigh((r) => byRank[r].length > 0);
  if (sh) return make(4, [sh], straightCards(sh, byRank));
  if (trips.length) {
    const t = trips[0];
    const k = kickers(new Set([t]), 2);
    return make(3, [t, ...k.map(rankOf)], [...byRank[t], ...k]);
  }
  if (pairs.length >= 2) {
    const [a, b] = pairs;
    const k = kickers(new Set([a, b]), 1);
    return make(2, [a, b, ...k.map(rankOf)], [...byRank[a], ...byRank[b], ...k]);
  }
  if (pairs.length) {
    const p = pairs[0];
    const k = kickers(new Set([p]), 3);
    return make(1, [p, ...k.map(rankOf)], [...byRank[p], ...k]);
  }
  const top = desc(cards).slice(0, 5);
  return make(0, top.map(rankOf), top);
}

/** Best five of up to seven cards. Higher score wins; equal scores tie. */
export function evaluate7(cards: number[]): { cat: number; name: string; score: number } {
  const { cat, name, score } = evaluateBest(cards);
  return { cat, name, score };
}

// ---------------------------------------------------------------------------------------------
// Types

export type PokerStreet = 'preflop' | 'flop' | 'turn' | 'river';
const STREETS: PokerStreet[] = ['preflop', 'flop', 'turn', 'river'];

export type PokerLast = 'sb' | 'bb' | 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin';

export interface PokerShowdown {
  hand: number;
  board: Card[];
  /** true when everyone else folded: nobody's cards are shown */
  byFold: boolean;
  /** players who reached showdown, with their hole cards, best five and hand name */
  shown: { seat: number; cards: Card[]; best: Card[]; name: string }[];
  /** each pot (main first, then side pots), who won it and with what */
  pots: { amount: number; winners: number[]; name: string }[];
  /** chips each seat collected from the pots this hand */
  won: number[];
}

export interface PokerState {
  /** turbo: the blinds double every two hands */
  turbo: boolean;
  /** hands turned up by choice after a hand is over */
  open: number[];
  n: number;
  bb: number;
  sb: number;
  hands: number;
  handNo: number;
  stacks: number[];
  out: boolean[];
  /** hand number in which a seat ran out of chips (0 = still playing) */
  bustHand: number[];
  dealer: number;
  sbSeat: number;
  bbSeat: number;
  deck: Card[];
  hole: Card[][];
  board: Card[];
  inHand: boolean[];
  folded: boolean[];
  allIn: boolean[];
  /** chips put in during the current betting round */
  bet: number[];
  /** chips put in during the whole hand */
  contrib: number[];
  acted: boolean[];
  /** the bet level a seat last acted at (for the "short all-in does not reopen" rule) */
  actedAt: number[];
  last: (PokerLast | null)[];
  street: number;
  curBet: number;
  minRaise: number;
  turn: number;
  pause: null | 'deal' | 'street' | 'hand';
  over: boolean;
  showdown: PokerShowdown | null;
}

export type PokerAction =
  | { t: 'fold' }
  | { t: 'check' }
  | { t: 'call' }
  | { t: 'raise'; to: number }
  | { t: 'allin' };

export interface PokerSeatView {
  chips: number;
  bet: number;
  folded: boolean;
  allIn: boolean;
  /** out of the match (no chips) */
  out: boolean;
  /** dealt into the current hand */
  inHand: boolean;
  dealer: boolean;
  sb: boolean;
  bb: boolean;
  /** last action this betting round */
  last: PokerLast | null;
}

export interface PokerView {
  game: 'poker';
  /** hands a player chose to turn up after the hand was over */
  open: { seat: number; cards: Card[] }[];
  /** this seat may still show its cards for this finished hand */
  canReveal: boolean;
  seat: number;
  hand: number;
  hands: number;
  phase: 'deal' | 'betting' | 'street' | 'handEnd' | 'over';
  street: PokerStreet;
  /** seat to act, -1 when nobody */
  turn: number;
  dealer: number;
  smallBlind: number;
  bigBlind: number;
  board: Card[];
  /** this seat's own hole cards (empty for spectators and seats not in the hand) */
  hole: Card[];
  seats: PokerSeatView[];
  /** pots collected from earlier betting rounds: main pot first, then side pots */
  pots: { amount: number; eligible: number[] }[];
  /** everything in the middle, including this round's bets */
  pot: number;
  curBet: number;
  /** what calling costs this seat right now */
  toCall: number;
  /** raise-to limits (total bet this round); 0 when raising is not allowed */
  minRaiseTo: number;
  maxRaiseTo: number;
  can: { fold: boolean; check: boolean; call: boolean; raise: boolean; allin: boolean };
  lastShowdown: PokerShowdown | null;
}

// ---------------------------------------------------------------------------------------------
// Engine helpers

const live = (s: PokerState, j: number) => s.inHand[j] && !s.folded[j];
const liveCount = (s: PokerState) => s.inHand.filter((_, j) => live(s, j)).length;
const canBetCount = (s: PokerState) => s.inHand.filter((_, j) => live(s, j) && !s.allIn[j]).length;

function nextActive(s: PokerState, from: number): number {
  for (let k = 1; k <= s.n; k++) {
    const j = (from + k) % s.n;
    if (!s.out[j]) return j;
  }
  return from;
}

function needsAction(s: PokerState, j: number): boolean {
  if (!live(s, j) || s.allIn[j]) return false;
  if (s.acted[j] && s.bet[j] >= s.curBet) return false;
  // the only player who can still bet, and nothing to call: no one to bet against
  if (canBetCount(s) === 1 && s.bet[j] >= s.curBet) return false;
  return true;
}

function firstNeeding(s: PokerState, from: number): number {
  for (let k = 0; k < s.n; k++) {
    const j = (from + k) % s.n;
    if (needsAction(s, j)) return j;
  }
  return -1;
}

function put(s: PokerState, j: number, amount: number): number {
  const a = Math.max(0, Math.min(amount, s.stacks[j]));
  s.stacks[j] -= a;
  s.bet[j] += a;
  s.contrib[j] += a;
  if (s.stacks[j] === 0 && s.inHand[j]) s.allIn[j] = true;
  return a;
}

function raiseRights(s: PokerState, j: number): boolean {
  const others = s.inHand.some((_, k) => k !== j && live(s, k) && !s.allIn[k]);
  if (!others) return false;
  return !s.acted[j] || s.curBet - s.actedAt[j] >= s.minRaise;
}

interface Options {
  toCall: number;
  minTo: number;
  maxTo: number;
  can: PokerView['can'];
}

function options(s: PokerState, j: number): Options {
  const toCall = Math.max(0, s.curBet - s.bet[j]);
  const stack = s.stacks[j];
  const rights = raiseRights(s, j);
  const minTo = s.curBet + s.minRaise;
  const maxTo = s.bet[j] + stack;
  const raise = rights && maxTo >= minTo;
  return {
    toCall,
    minTo: raise ? minTo : 0,
    maxTo: raise ? maxTo : 0,
    can: {
      fold: true,
      check: toCall === 0,
      call: toCall > 0,
      raise,
      allin: stack > 0 && (stack <= toCall || (rights && maxTo > s.curBet)),
    },
  };
}

/** Raise the table's bet level after seat j's bet grew. */
function lift(s: PokerState, j: number) {
  if (s.bet[j] > s.curBet) {
    const inc = s.bet[j] - s.curBet;
    if (inc >= s.minRaise) s.minRaise = inc; // a full raise; a short all-in leaves the minimum as it was
    s.curBet = s.bet[j];
  }
}

/** At the end of a betting round, the part of the top bet nobody matched goes back. */
function returnUncalled(s: PokerState) {
  let top = -1;
  for (let j = 0; j < s.n; j++) if (s.inHand[j] && (top < 0 || s.contrib[j] > s.contrib[top])) top = j;
  if (top < 0) return;
  let second = 0;
  for (let j = 0; j < s.n; j++) if (j !== top && s.inHand[j]) second = Math.max(second, s.contrib[j]);
  const diff = s.contrib[top] - second;
  if (diff > 0) {
    s.contrib[top] -= diff;
    s.bet[top] = Math.max(0, s.bet[top] - diff);
    s.stacks[top] += diff;
    if (s.stacks[top] > 0) s.allIn[top] = false;
    s.curBet = Math.max(0, ...s.bet);
  }
}

export interface Pot { amount: number; eligible: number[]; contributors: number[] }

/** Main pot and side pots from what each seat put in. */
export function buildPots(contrib: number[], folded: boolean[]): Pot[] {
  const levels = [...new Set(contrib.filter((c) => c > 0))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let prev = 0;
  for (const L of levels) {
    let amount = 0;
    const contributors: number[] = [];
    contrib.forEach((c, j) => {
      amount += Math.min(c, L) - Math.min(c, prev);
      if (c >= L) contributors.push(j);
    });
    const eligible = contributors.filter((j) => !folded[j]);
    const last = pots[pots.length - 1];
    if (last && last.eligible.join() === eligible.join() && contributors.length > 1 && last.contributors.length > 1) {
      last.amount += amount;
    } else {
      pots.push({ amount, eligible, contributors });
    }
    prev = L;
  }
  return pots;
}

/** Split an amount between winners; odd chips go one each to the first winners left of the button. */
function split(s: PokerState, amount: number, winners: number[]): number[] {
  const order = [...winners].sort((a, b) => ((a - s.dealer - 1 + s.n) % s.n) - ((b - s.dealer - 1 + s.n) % s.n));
  const each = Math.floor(amount / order.length);
  let rest = amount - each * order.length;
  const gets = new Array(s.n).fill(0);
  for (const w of order) {
    gets[w] = each + (rest > 0 ? 1 : 0);
    if (rest > 0) rest--;
  }
  return gets;
}

function finishHand(s: PokerState) {
  const liveSeats = s.inHand.map((_, j) => j).filter((j) => live(s, j));
  const byFold = liveSeats.length === 1;
  const pots = buildPots(s.contrib, s.folded);
  const won = new Array(s.n).fill(0);
  const values = new Map<number, HandValueBest>();
  if (!byFold) for (const j of liveSeats) values.set(j, evaluateBest([...s.hole[j], ...s.board]));
  const potsOut: PokerShowdown['pots'] = [];
  for (const p of pots) {
    if (p.contributors.length === 1 && !s.folded[p.contributors[0]]) {
      s.stacks[p.contributors[0]] += p.amount; // uncalled chips back
      continue;
    }
    const elig = p.eligible.length ? p.eligible : liveSeats;
    let winners = elig;
    let name = '';
    if (!byFold && elig.length > 1) {
      const best = Math.max(...elig.map((j) => values.get(j)!.score));
      winners = elig.filter((j) => values.get(j)!.score === best);
      name = values.get(winners[0])!.name;
    } else if (!byFold) {
      name = values.get(elig[0])!.name;
    }
    const gets = split(s, p.amount, winners);
    gets.forEach((g, j) => { s.stacks[j] += g; won[j] += g; });
    potsOut.push({ amount: p.amount, winners: [...winners].sort((a, b) => a - b), name });
  }
  s.showdown = {
    hand: s.handNo,
    board: [...s.board],
    byFold,
    shown: byFold ? [] : liveSeats.map((j) => {
      const v = values.get(j)!;
      return { seat: j, cards: [...s.hole[j]], best: v.best, name: v.name };
    }),
    pots: potsOut,
    won,
  };
  s.contrib = new Array(s.n).fill(0);
  s.bet = new Array(s.n).fill(0);
  s.curBet = 0;
  s.turn = -1;
  for (let j = 0; j < s.n; j++) {
    if (!s.out[j] && s.stacks[j] === 0) { s.out[j] = true; s.bustHand[j] = s.handNo; }
  }
  const alive = s.out.filter((o) => !o).length;
  if (s.handNo >= s.hands || alive <= 1) s.over = true;
  s.pause = 'hand';
}

function startHand(s: PokerState, rng: Rng) {
  s.handNo += 1;
  s.open = [];
  if (s.turbo && s.handNo > 1 && s.handNo % 2 === 1) { s.bb *= 2; s.sb = Math.max(1, Math.floor(s.bb / 2)); }
  if (s.handNo > 1) s.dealer = nextActive(s, s.dealer);
  const n = s.n;
  s.deck = shuffled(fullDeck(), rng);
  s.inHand = s.out.map((o) => !o);
  s.folded = new Array(n).fill(false);
  s.allIn = new Array(n).fill(false);
  s.bet = new Array(n).fill(0);
  s.contrib = new Array(n).fill(0);
  s.acted = new Array(n).fill(false);
  s.actedAt = new Array(n).fill(-1);
  s.last = new Array(n).fill(null);
  s.hole = Array.from({ length: n }, () => []);
  s.board = [];
  s.street = 0;
  // deal two cards each, one at a time, starting left of the button
  for (let r = 0; r < 2; r++) {
    for (let k = 1; k <= n; k++) {
      const j = (s.dealer + k) % n;
      if (s.inHand[j]) s.hole[j].push(s.deck.shift()!);
    }
  }
  const active = s.inHand.filter(Boolean).length;
  if (active === 2) {
    s.sbSeat = s.dealer;
    s.bbSeat = nextActive(s, s.dealer);
  } else {
    s.sbSeat = nextActive(s, s.dealer);
    s.bbSeat = nextActive(s, s.sbSeat);
  }
  put(s, s.sbSeat, s.sb);
  s.last[s.sbSeat] = 'sb';
  put(s, s.bbSeat, s.bb);
  s.last[s.bbSeat] = 'bb';
  s.curBet = Math.max(...s.bet);
  s.minRaise = s.bb;
  const first = active === 2 ? s.sbSeat : nextActive(s, s.bbSeat);
  s.turn = firstNeeding(s, first);
  s.pause = 'deal';
}

function roundDone(s: PokerState) {
  returnUncalled(s);
  s.turn = -1;
  s.pause = 'street';
}

const potTotal = (s: PokerState) => s.contrib.reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------------------------------------
// Module

/** a hand is over, and this seat's cards are still hidden */
const mayReveal = (s: PokerState, seat: number): boolean => s.pause === 'hand' && Number.isInteger(seat) && seat >= 0 && seat < s.n && s.hole[seat]?.length === 2 && !s.open.includes(seat) && !s.showdown?.shown.some((x) => x.seat === seat);

export const poker: GameModule<PokerState, PokerAction, PokerView> = {
  id: 'poker',
  name: "Texas Hold'em",
  seatOptions: [5, 4, 3, 2],
  payout: 'chips',
  minutes: 8,

  init(opts, rng) {
    const n = Math.max(2, Math.min(5, Math.floor(opts.players || 5)));
    const bb = Math.max(2, Math.floor(opts.boot ?? 20));
    const buyIn = Math.max(bb, Math.floor(opts.buyIn ?? 2000)) * (opts.variant === 'deep' ? 2 : 1);
    const s: PokerState = {
      turbo: opts.variant === 'turbo', open: [],
      n, bb, sb: Math.max(1, Math.floor(bb / 2)), hands: Math.max(1, Math.floor(opts.rounds ?? 10)), handNo: 0,
      stacks: new Array(n).fill(buyIn), out: new Array(n).fill(false), bustHand: new Array(n).fill(0),
      dealer: rng.int(n), sbSeat: 0, bbSeat: 0, deck: [], hole: [], board: [],
      inHand: [], folded: [], allIn: [], bet: [], contrib: [], acted: [], actedAt: [], last: [],
      street: 0, curBet: 0, minRaise: bb, turn: -1, pause: null, over: false, showdown: null,
    };
    startHand(s, rng);
    return s;
  },

  step(s) {
    if (s.pause === 'deal') return { t: 'pause', ms: 1800 };
    if (s.pause === 'street') return { t: 'pause', ms: 1500 };
    if (s.pause === 'hand') return { t: 'pause', ms: GATE_MS, gate: true };
    if (s.over) return { t: 'over' };
    return { t: 'turn', seat: s.turn, ms: 30_000 };
  },

  act(s, seat, a) {
    if ((a as { t?: string } | null)?.t === 'reveal') {
      if (!mayReveal(s, seat)) return 'You can show your cards only when a hand is over';
      s.open.push(seat);
      return { k: 'shown', seat };
    }
    if (s.over) return 'The game is over';
    if (s.pause) return 'wait';
    if (!Number.isInteger(seat) || seat < 0 || seat >= s.n) return 'bad seat';
    if (seat !== s.turn) return 'Not your turn';
    if (!a || typeof a !== 'object') return 'bad action';
    const o = options(s, seat);
    const before = s.bet[seat];
    let label: PokerLast;
    switch (a.t) {
      case 'fold':
        s.folded[seat] = true;
        label = 'fold';
        break;
      case 'check':
        if (!o.can.check) return 'You must call, raise or fold';
        label = 'check';
        break;
      case 'call':
        if (!o.can.call) return 'Nothing to call, check instead';
        put(s, seat, o.toCall);
        label = s.allIn[seat] ? 'allin' : 'call';
        break;
      case 'raise': {
        if (!o.can.raise) return 'You cannot raise now';
        const to = a.to;
        if (!Number.isInteger(to)) return 'Raise must be a whole number';
        if (to < o.minTo) return `Minimum raise is to ${o.minTo}`;
        if (to > o.maxTo) return `You only have ${o.maxTo} in total`;
        const wasBet = s.curBet === 0;
        put(s, seat, to - s.bet[seat]);
        lift(s, seat);
        label = s.allIn[seat] ? 'allin' : wasBet ? 'bet' : 'raise';
        break;
      }
      case 'allin':
        if (!o.can.allin) return 'You cannot go all-in now';
        put(s, seat, s.stacks[seat]);
        lift(s, seat);
        label = 'allin';
        break;
      default:
        return 'bad action';
    }
    s.acted[seat] = true;
    s.actedAt[seat] = s.curBet;
    s.last[seat] = label;
    const ev: GameEvent = { k: label, seat, bet: s.bet[seat], put: s.bet[seat] - before, pot: potTotal(s), curBet: s.curBet };
    if (liveCount(s) === 1) {
      finishHand(s);
      ev.win = s.showdown;
      return ev;
    }
    const nxt = firstNeeding(s, (seat + 1) % s.n);
    if (nxt < 0) roundDone(s);
    else s.turn = nxt;
    return ev;
  },

  advance(s, rng) {
    const p = s.pause;
    s.pause = null;
    if (p === 'deal') {
      if (s.turn < 0) roundDone(s);
      return { k: 'turn', hand: s.handNo };
    }
    if (p === 'street') {
      s.bet = new Array(s.n).fill(0);
      if (s.street >= 3) {
        finishHand(s);
        return { k: 'showdown', ...s.showdown! };
      }
      s.street += 1;
      const cards = s.deck.splice(0, s.street === 1 ? 3 : 1);
      s.board.push(...cards);
      s.curBet = 0;
      s.minRaise = s.bb;
      s.acted = new Array(s.n).fill(false);
      s.actedAt = new Array(s.n).fill(-1);
      s.last = s.last.map((l, j) => (s.folded[j] ? 'fold' : s.allIn[j] ? 'allin' : l === 'fold' || l === 'allin' ? l : null));
      if (canBetCount(s) >= 2) {
        s.turn = firstNeeding(s, nextActive(s, s.dealer));
        if (s.turn < 0) roundDone(s);
      } else {
        s.turn = -1;
        s.pause = 'street'; // nobody can bet: run the board out
      }
      return { k: 'board', street: STREETS[s.street], cards, board: [...s.board] };
    }
    if (p === 'hand') {
      if (s.over) return { k: 'end' };
      startHand(s, rng);
      return { k: 'deal', hand: s.handNo, dealer: s.dealer };
    }
    return { k: 'sync' };
  },

  view(s, seat) {
    const me = seat >= 0 && seat < s.n ? seat : -1;
    const myTurn = me >= 0 && s.turn === me && !s.pause && !s.over;
    const o = myTurn ? options(s, me) : null;
    const phase: PokerView['phase'] = s.over && !s.pause ? 'over'
      : s.pause === 'deal' ? 'deal' : s.pause === 'street' ? 'street' : s.pause === 'hand' ? 'handEnd' : 'betting';
    const collected = s.contrib.map((c, j) => c - s.bet[j]);
    return {
      game: 'poker',
      open: s.pause === 'hand' ? s.open.map((j) => ({ seat: j, cards: [...s.hole[j]] })) : [],
      canReveal: mayReveal(s, seat),
      seat,
      hand: s.handNo,
      hands: s.hands,
      phase,
      street: STREETS[s.street],
      turn: s.pause || s.over ? -1 : s.turn,
      dealer: s.dealer,
      smallBlind: s.sb,
      bigBlind: s.bb,
      board: [...s.board],
      hole: me >= 0 && s.inHand[me] ? [...s.hole[me]] : [],
      seats: Array.from({ length: s.n }, (_, j) => ({
        chips: s.stacks[j],
        bet: s.bet[j],
        folded: !!s.folded[j],
        allIn: !!s.allIn[j],
        out: s.out[j],
        inHand: !!s.inHand[j],
        dealer: j === s.dealer,
        sb: j === s.sbSeat,
        bb: j === s.bbSeat,
        last: s.last[j] ?? null,
      })),
      pots: buildPots(collected, s.folded).map((p) => ({ amount: p.amount, eligible: p.eligible })),
      pot: potTotal(s),
      curBet: s.curBet,
      toCall: me >= 0 && live(s, me) && !s.allIn[me] ? Math.max(0, Math.min(s.curBet - s.bet[me], s.stacks[me])) : 0,
      minRaiseTo: o?.minTo ?? 0,
      maxRaiseTo: o?.maxTo ?? 0,
      can: o?.can ?? { fold: false, check: false, call: false, raise: false, allin: false },
      lastShowdown: s.showdown,
    };
  },

  bot(v, rng) {
    return botDecide(v, rng);
  },

  result(s) {
    const order = Array.from({ length: s.n }, (_, j) => j).sort((a, b) =>
      (s.stacks[b] - s.stacks[a]) || (bustKey(s, b) - bustKey(s, a)) || (a - b));
    return { order, stacks: [...s.stacks] };
  },
};

/** Later busts rank above earlier ones; seats still in rank above both. */
const bustKey = (s: PokerState, j: number) => (s.bustHand[j] === 0 ? Infinity : s.bustHand[j]);

// ---------------------------------------------------------------------------------------------
// Computer player (decides from the view only)

/** Chen-style pre-flop score: about -1 (7-2 offsuit) to 20 (aces). */
export function preflopScore(hole: Card[]): number {
  const [a, b] = [...hole].sort((x, y) => rankOf(y) - rankOf(x));
  const ra = rankOf(a), rb = rankOf(b);
  const pts = (r: number) => (r === 14 ? 10 : r === 13 ? 8 : r === 12 ? 7 : r === 11 ? 6 : r / 2);
  let sc = pts(ra);
  if (ra === rb) return Math.max(5, sc * 2);
  if (suitOf(a) === suitOf(b)) sc += 2;
  const gap = ra - rb - 1;
  sc -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && ra < 12) sc += 1;
  return Math.ceil(sc);
}

/** Ranks that would complete a straight for this card set (ace high and low). */
function straightOuts(cards: Card[]): Set<number> {
  const has = new Set(cards.map(rankOf));
  const res = new Set<number>();
  if (straightHigh((r) => has.has(r))) return res;
  for (let r = 2; r <= 14; r++) {
    if (has.has(r)) continue;
    if (straightHigh((x) => x === r || has.has(x))) res.add(r);
  }
  return res;
}

/** Rough count of cards that improve a drawing hand. */
function drawOuts(hole: Card[], board: Card[]): number {
  if (board.length >= 5 || board.length < 3) return 0;
  const all = [...hole, ...board];
  let outs = 0;
  for (let su = 0; su < 4; su++) {
    const n = all.filter((c) => suitOf(c) === su).length;
    if (n === 4 && hole.some((c) => suitOf(c) === su) && board.filter((c) => suitOf(c) === su).length < 4) outs += 9;
  }
  const mine = straightOuts(all);
  const boards = straightOuts(board);
  let st = 0;
  for (const r of mine) if (!boards.has(r)) st += 4;
  outs += Math.min(8, st);
  if (outs > 9 && st > 0) outs -= 2;
  return Math.min(15, outs);
}

/** Made-hand strength after the flop, 0..1, judged against what the board alone shows. */
function madeStrength(hole: Card[], board: Card[]): number {
  const me = evaluate7([...hole, ...board]);
  const bd = evaluate7(board);
  if (me.score === bd.score) return 0.12; // the board plays
  const maxBoard = Math.max(...board.map(rankOf));
  const holeRanks = hole.map(rankOf);
  if (me.cat >= 4 && me.cat > bd.cat) {
    // flushes / straights: weaker if the board is already four to it
    if ((me.cat === 4 || me.cat === 5) && board.length >= 4) {
      const fourFlush = [0, 1, 2, 3].some((su) => board.filter((c) => suitOf(c) === su).length >= 4);
      if (me.cat === 5 && fourFlush) return Math.max(...hole.map(rankOf)) >= 12 ? 0.8 : 0.55;
    }
    return me.cat >= 6 ? 0.97 : 0.9;
  }
  if (me.cat === 3) {
    const pocketPair = holeRanks[0] === holeRanks[1];
    return bd.cat >= 1 && !pocketPair ? 0.78 : 0.9; // trips with a board pair vs a set
  }
  if (me.cat === 2) {
    if (bd.cat >= 1) {
      // board has a pair: we really have one pair from our cards
      const pr = Math.max(...holeRanks.filter((r) => board.some((c) => rankOf(c) === r)), 0);
      if (holeRanks[0] === holeRanks[1]) return holeRanks[0] > maxBoard ? 0.62 : 0.45;
      return pr >= maxBoard ? 0.58 : pr ? 0.42 : 0.2;
    }
    return 0.76;
  }
  if (me.cat === 1 && bd.cat === 0) {
    if (holeRanks[0] === holeRanks[1]) return holeRanks[0] > maxBoard ? 0.68 : 0.4;
    const pr = holeRanks.find((r) => board.some((c) => rankOf(c) === r)) ?? 0;
    const kicker = holeRanks.find((r) => r !== pr) ?? 0;
    if (pr >= maxBoard) return kicker >= 11 || pr === 14 ? 0.62 : 0.52;
    return pr >= 9 ? 0.38 : 0.32;
  }
  // high card only: ace-high has a little showdown value
  return Math.max(...holeRanks) === 14 ? 0.2 : 0.1;
}

function legalize(v: PokerView, a: PokerAction): PokerAction {
  const c = v.can;
  if (a.t === 'raise') {
    if (c.raise) {
      const to = Math.max(v.minRaiseTo, Math.min(v.maxRaiseTo, Math.round(a.to)));
      return to >= v.maxRaiseTo && c.allin ? { t: 'allin' } : { t: 'raise', to };
    }
    if (c.allin) return { t: 'allin' };
    return c.call ? { t: 'call' } : c.check ? { t: 'check' } : { t: 'fold' };
  }
  if (a.t === 'allin') {
    if (c.allin) return a;
    if (c.raise) return { t: 'raise', to: v.maxRaiseTo };
    return c.call ? { t: 'call' } : c.check ? { t: 'check' } : { t: 'fold' };
  }
  if (a.t === 'call') return c.call ? a : c.check ? { t: 'check' } : { t: 'fold' };
  if (a.t === 'check') return c.check ? a : { t: 'fold' };
  return c.check ? { t: 'check' } : { t: 'fold' };
}

function botDecide(v: PokerView, rng: Rng): PokerAction {
  if (v.turn !== v.seat || v.seat < 0) return { t: 'check' };
  const me = v.seats[v.seat];
  const roll = () => rng.int(1000) / 1000;
  const bb = v.bigBlind;
  const toCall = v.toCall;
  const pot = v.pot;
  const stack = me.chips;
  const opponents = v.seats.filter((x, j) => j !== v.seat && x.inHand && !x.folded).length;
  const raiseTo = (size: number) => legalize(v, { t: 'raise', to: v.curBet + Math.max(size, bb) });
  const raiseTotal = (to: number) => legalize(v, { t: 'raise', to });
  // position: live players still to act after us in this betting round (0 = we act last)
  const n = v.seats.length;
  const end = v.street === 'preflop' ? v.seats.findIndex((x) => x.bb) : v.dealer;
  let behind = 0;
  if (v.seat !== end) {
    for (let k = 1; k < n; k++) {
      const j = (v.seat + k) % n;
      const x = v.seats[j];
      if (x.inHand && !x.folded && !x.allIn) behind++;
      if (j === end) break;
    }
  }
  const late = behind <= 1;

  if (v.street === 'preflop') {
    // fewer opponents: play wider (heads-up most hands are worth a look)
    const c = preflopScore(v.hole) + Math.max(0, 4 - opponents) * 0.75;
    const raised = v.curBet > bb;
    const deep = stack / bb;
    if (deep <= 12) {
      // short stack: push or fold
      if (c >= 9 || (c >= 7 && !raised && late)) return legalize(v, { t: 'allin' });
      if (toCall === 0) return legalize(v, { t: 'check' });
      return legalize(v, { t: 'fold' });
    }
    if (c >= 12) {
      if (!raised) return raiseTotal(bb * (3 + rng.int(2)));
      const target = v.curBet * 3;
      if (target - me.bet >= stack * 0.4) return legalize(v, { t: 'allin' });
      return roll() < 0.75 ? legalize(v, { t: 'raise', to: target }) : legalize(v, { t: 'call' });
    }
    if (c >= 9) {
      if (!raised) return roll() < 0.85 ? raiseTotal(bb * (2 + rng.int(2)) + (bb >> 1)) : legalize(v, { t: 'call' });
      if (toCall <= stack * 0.12 || (c >= 10 && toCall <= stack * 0.3)) return legalize(v, { t: 'call' });
      return legalize(v, { t: 'fold' });
    }
    if (c >= 7) {
      if (toCall === 0) return late && roll() < 0.35 ? raiseTotal(bb * 3) : legalize(v, { t: 'check' });
      if (!raised && (late || roll() < 0.5)) return roll() < 0.25 && late ? raiseTotal(bb * 3) : legalize(v, { t: 'call' });
      if (toCall <= bb * 4 && toCall <= stack * 0.08) return legalize(v, { t: 'call' });
      return legalize(v, { t: 'fold' });
    }
    if (c >= 5) {
      if (toCall === 0) return legalize(v, { t: 'check' });
      if (!raised && toCall <= bb && roll() < 0.55) return legalize(v, { t: 'call' });
      return legalize(v, { t: 'fold' });
    }
    if (toCall === 0) return legalize(v, { t: 'check' });
    if (!raised && late && opponents <= 2 && roll() < 0.08) return raiseTotal(bb * 3); // steal
    if (!raised && toCall <= v.smallBlind && roll() < 0.3) return legalize(v, { t: 'call' });
    return legalize(v, { t: 'fold' });
  }

  // after the flop
  const strength = madeStrength(v.hole, v.board);
  const outs = drawOuts(v.hole, v.board);
  const drawEq = v.street === 'flop' ? Math.min(0.55, outs * 0.04) : v.street === 'turn' ? Math.min(0.35, outs * 0.022) : 0;
  const multi = opponents >= 3 ? 0.06 : 0; // need a bit more against many players
  const s = strength - multi;
  const bet = (frac: number) => raiseTo(Math.round((pot * frac) / bb) * bb || bb);

  if (toCall === 0) {
    if (s >= 0.85) {
      if (roll() < 0.15 && v.street !== 'river') return legalize(v, { t: 'check' }); // slow-play now and then
      return pot * 0.75 >= stack * 0.6 ? legalize(v, { t: 'allin' }) : bet(0.6 + rng.int(3) * 0.075);
    }
    if (s >= 0.7) return roll() < 0.8 ? bet(0.55 + rng.int(3) * 0.1) : legalize(v, { t: 'check' });
    if (s >= 0.55) return roll() < (late ? 0.6 : 0.4) ? bet(0.5) : legalize(v, { t: 'check' });
    if (s >= 0.42 && late && opponents <= 2 && roll() < 0.3) return bet(0.5);
    if (drawEq >= 0.25 && roll() < 0.45) return bet(0.5 + rng.int(2) * 0.15); // semi-bluff
    if (opponents <= 2 && late && roll() < 0.1) return bet(0.5); // bluff
    return legalize(v, { t: 'check' });
  }

  const odds = toCall / (pot + toCall);
  const bigBet = toCall >= stack * 0.5;
  if (s >= 0.88) {
    if (roll() < 0.65) {
      const target = v.curBet + Math.max(v.curBet - me.bet, Math.round((pot + toCall) * 0.75));
      if (target - me.bet >= stack * 0.55) return legalize(v, { t: 'allin' });
      return legalize(v, { t: 'raise', to: target });
    }
    return legalize(v, { t: 'call' });
  }
  if (s >= 0.72) {
    if (!bigBet && toCall <= pot * 0.5 && roll() < 0.25) return legalize(v, { t: 'raise', to: v.curBet * 2 + Math.round(pot * 0.3) });
    if (bigBet && odds > 0.45) return legalize(v, { t: 'fold' });
    return legalize(v, { t: 'call' });
  }
  const need = Math.max(drawEq + 0.04, s >= 0.55 ? 0.4 : s >= 0.4 ? 0.3 : s >= 0.3 ? 0.22 : 0);
  if (odds <= need && !(bigBet && s < 0.55 && drawEq < 0.3)) return legalize(v, { t: 'call' });
  if (!bigBet && toCall <= bb && roll() < 0.03 && opponents === 1) return legalize(v, { t: 'raise', to: v.curBet * 3 }); // rare bluff-raise
  return legalize(v, { t: 'fold' });
}
