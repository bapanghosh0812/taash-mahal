import { GATE_MS } from '../pace';
import { fullDeck, rankOf, suitOf, type Card } from '../cards';
import { shuffled, type GameEvent, type GameModule, type Rng } from './types';

/**
 * Teen Patti (3 Patti), coins only. Blind / seen betting with boot, chaal, raise, pack,
 * show (2 left) and sideshow, pot limit 1024 x boot, max 4 blind bets, a fixed number of hands.
 * A sideshow is asked of the player before you, who may accept or refuse; the third time you ask the
 * same player in a hand they cannot refuse. Tables can also play Muflis (lowest hand wins), AK47
 * (every A, K, 4 and 7 is a joker) and Joker (one rank, turned up each hand, is wild).
 */

export type TPVariant = 'classic' | 'muflis' | 'ak47' | 'joker';
export const TP_VARIANTS: TPVariant[] = ['classic', 'muflis', 'ak47', 'joker'];

// ---------------------------------------------------------------------------------------------
// Hand ranking

export const HAND_NAMES = ['', 'High card', 'Pair', 'Colour', 'Sequence', 'Pure sequence', 'Trail'] as const;

/** Rank a 3-card hand. Higher `rank` wins; ties broken by `score` compared left to right. */
export function handRank(cards: number[]): { rank: number; name: string; score: number[] } {
  if (cards.length !== 3) throw new Error('handRank needs exactly 3 cards');
  const r = cards.map(rankOf).sort((a, b) => b - a);
  const flush = suitOf(cards[0]) === suitOf(cards[1]) && suitOf(cards[1]) === suitOf(cards[2]);
  // sequence value: A-K-Q = 15 (top), A-2-3 = 14 (second), then K-Q-J = 13 down to 4-3-2 = 4
  let seq = 0;
  if (r[0] === 14 && r[1] === 3 && r[2] === 2) seq = 14;
  else if (r[0] - r[1] === 1 && r[1] - r[2] === 1) seq = r[0] === 14 ? 15 : r[0];
  let rank: number;
  let score: number[];
  if (r[0] === r[1] && r[1] === r[2]) { rank = 6; score = [r[0]]; }
  else if (seq && flush) { rank = 5; score = [seq]; }
  else if (seq) { rank = 4; score = [seq]; }
  else if (flush) { rank = 3; score = r; }
  else if (r[0] === r[1] || r[1] === r[2]) {
    const pair = r[1];
    const kicker = r[0] === r[1] ? r[2] : r[0];
    rank = 2; score = [pair, kicker];
  } else { rank = 1; score = r; }
  return { rank, name: HAND_NAMES[rank], score };
}

/** > 0 if hand a beats hand b, < 0 if b beats a, 0 on an exact tie. */
export function compareHands(a: number[], b: number[]): number {
  const x = handRank(a);
  const y = handRank(b);
  if (x.rank !== y.rank) return x.rank - y.rank;
  for (let i = 0; i < Math.max(x.score.length, y.score.length); i++) {
    const d = (x.score[i] ?? 0) - (y.score[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Is this card wild in this variation? `wild` is the rank turned up in Joker. */
export function isWild(c: number, v: TPVariant, wild: number | null): boolean {
  const r = rankOf(c);
  return v === 'ak47' ? r === 14 || r === 13 || r === 4 || r === 7 : v === 'joker' ? r === wild : false;
}

/** The hand as it counts at this table: wild cards stand for whatever helps most. */
export function bestAs(cards: number[], v: TPVariant = 'classic', wild: number | null = null): number[] {
  if (v !== 'ak47' && v !== 'joker') return cards;
  const fixed = cards.filter((c) => !isWild(c, v, wild));
  const w = cards.length - fixed.length;
  if (!w) return cards;
  if (w === 3) return [12, 25, 38]; // three aces
  if (w === 2) { const r = rankOf(fixed[0]); return fullDeck().filter((c) => rankOf(c) === r).slice(0, 3); }
  let best = cards;
  let first = true;
  for (const c of fullDeck()) {
    if (fixed.includes(c)) continue;
    const h = [fixed[0], fixed[1], c];
    if (first || compareHands(h, best) > 0) { best = h; first = false; }
  }
  return best;
}

/** compareHands for a table's variation: > 0 if a wins over b. */
export function compareAt(a: number[], b: number[], v: TPVariant = 'classic', wild: number | null = null): number {
  const d = compareHands(bestAs(a, v, wild), bestAs(b, v, wild));
  return v === 'muflis' ? -d : d;
}

function handKey(cards: number[]): number {
  const h = handRank(cards);
  return h.rank * 65536 + (h.score[0] ?? 0) * 4096 + (h.score[1] ?? 0) * 256 + (h.score[2] ?? 0) * 16;
}

let pctTable: Map<number, number> | null = null;
/** Share of all 22,100 possible hands that this hand beats (ties count half), 0..1. */
export function handPercentile(cards: number[]): number {
  if (!pctTable) {
    const keys: number[] = [];
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c = b + 1; c < 52; c++) keys.push(handKey([a, b, c]));
    keys.sort((p, q) => p - q);
    const t = new Map<number, number>();
    let i = 0;
    while (i < keys.length) {
      let j = i;
      while (j < keys.length && keys[j] === keys[i]) j++;
      t.set(keys[i], (i + (j - i) / 2) / keys.length);
      i = j;
    }
    pctTable = t;
  }
  return pctTable.get(handKey(cards)) ?? 0;
}

// ---------------------------------------------------------------------------------------------
// State, actions, view

export type TPStatus = 'blind' | 'seen' | 'packed' | 'out';

export interface TPReveal { seat: number; cards: Card[]; name: string }

export interface TPShowdown {
  /** what ended / compared: a show between the last 2, a sideshow, the pot limit, or everyone else packed */
  reason: 'show' | 'sideshow' | 'potlimit' | 'pack';
  hand: number;
  /** seat that asked for the show / sideshow */
  asker: number | null;
  /** hand winners (sideshow: the seat that stays in) */
  winners: number[];
  /** sideshow: the seat that had to pack */
  loser: number | null;
  /** chips won (0 for a sideshow, the hand goes on) */
  pot: number;
  /** cards that were turned face up (empty when everyone else packed) */
  reveal: TPReveal[];
}

export interface TeenPattiState {
  /** hands turned up by choice after the hand was over */
  open: number[];
  n: number;
  boot: number;
  rounds: number;
  /** hands dealt so far (the current hand number, 1-based) */
  hand: number;
  dealer: number;
  turn: number;
  chips: number[];
  status: TPStatus[];
  cards: Card[][];
  blindBets: number[];
  /** chips each seat put in this hand */
  inPot: number[];
  stake: number;
  pot: number;
  pause: 'deal' | 'side' | 'hand' | null;
  over: boolean;
  last: TPShowdown | null;
  variant: TPVariant;
  /** Joker: the wild rank of this hand */
  wild: number | null;
  /** the card turned up to show the wild rank */
  wildCard: Card | null;
  /** a sideshow waiting for an answer */
  ask: { from: number; to: number } | null;
  /** refusals this hand, as `asker>asked` */
  refused: Record<string, number>;
}

export type TeenPattiAction = { t: 'see' } | { t: 'chaal' } | { t: 'raise' } | { t: 'pack' } | { t: 'show' } | { t: 'sideshow' } | { t: 'accept' } | { t: 'refuse' };

export interface TPCan { see: boolean; chaal: boolean; raise: boolean; pack: boolean; show: boolean; sideshow: boolean; accept: boolean; refuse: boolean }

export interface TPSeatInfo {
  chips: number;
  status: TPStatus;
  /** blind bets made this hand (a blind player must see after 4) */
  blindBets: number;
  /** chips put in this hand */
  inPot: number;
  dealt: boolean;
}

export interface TeenPattiView {
  game: 'teenpatti';
  /** hands a player chose to turn up after the hand was over */
  open: TPReveal[];
  canReveal: boolean;
  seat: number;
  phase: 'deal' | 'betting' | 'asked' | 'sideshow' | 'handEnd' | 'over';
  hand: number;
  hands: number;
  dealer: number;
  /** seat to act, -1 while nobody is */
  turn: number;
  boot: number;
  /** current stake (what a blind chaal costs; a seen chaal costs 2x) */
  stake: number;
  pot: number;
  potLimit: number;
  players: TPSeatInfo[];
  /** this seat's cards, only once it has seen them */
  cards: Card[] | null;
  /** this seat's hand name once seen */
  handName: string | null;
  /** what this seat would pay now (show may be less when going all-in) */
  cost: { chaal: number; raise: number; show: number; sideshow: number };
  /** what this seat may do right now */
  can: TPCan;
  /** a blind seat that made 4 blind bets must see before betting */
  mustSee: boolean;
  /** seat a sideshow would be asked of, or null */
  sideshowWith: number | null;
  /** seats still in the hand */
  active: number;
  last: TPShowdown | null;
  variant: TPVariant;
  wild: number | null;
  wildCard: Card | null;
  /** a sideshow waiting for an answer, seen by everyone */
  ask: { from: number; to: number } | null;
  /** the next sideshow this seat asks for cannot be refused */
  sureSideshow: boolean;
}

const MAX_BLIND = 4;
export const TURN_MS = 30_000;
/** after this many refusals by the same player the next request must be shown */
export const MAX_REFUSALS = 2;

const inHand = (s: TeenPattiState, i: number) => s.status[i] === 'blind' || s.status[i] === 'seen';
const activeSeats = (s: TeenPattiState) => s.status.map((_, i) => i).filter((i) => inHand(s, i));

function nextActive(s: TeenPattiState, from: number): number {
  for (let k = 1; k <= s.n; k++) {
    const i = (from + k) % s.n;
    if (inHand(s, i)) return i;
  }
  return -1;
}
function prevActive(s: TeenPattiState, from: number): number {
  for (let k = 1; k < s.n; k++) {
    const i = (from - k + s.n * 2) % s.n;
    if (inHand(s, i)) return i;
  }
  return -1;
}

function costs(s: TeenPattiState, seat: number) {
  const seen = s.status[seat] === 'seen';
  const chaal = seen ? s.stake * 2 : s.stake;
  return { chaal, raise: chaal * 2, show: Math.min(chaal, s.chips[seat]), sideshow: chaal };
}

function allowed(s: TeenPattiState, seat: number): { can: TPCan; mustSee: boolean; side: number } {
  const none: TPCan = { see: false, chaal: false, raise: false, pack: false, show: false, sideshow: false, accept: false, refuse: false };
  if (s.ask && seat === s.ask.to && !s.over && !s.pause) return { can: { ...none, accept: true, refuse: true }, mustSee: false, side: -1 };
  if (s.ask) return { can: none, mustSee: false, side: -1 };
  if (seat < 0 || s.over || s.pause || s.turn !== seat || !inHand(s, seat)) return { can: none, mustSee: false, side: -1 };
  const seen = s.status[seat] === 'seen';
  const mustSee = !seen && s.blindBets[seat] >= MAX_BLIND;
  const c = costs(s, seat);
  const chips = s.chips[seat];
  const left = activeSeats(s).length;
  const prev = prevActive(s, seat);
  const side = seen && left > 2 && prev >= 0 && s.status[prev] === 'seen' ? prev : -1;
  return {
    mustSee,
    side,
    can: {
      see: !seen,
      chaal: !mustSee && chips >= c.chaal,
      raise: !mustSee && chips >= c.raise,
      pack: true,
      show: !mustSee && left === 2,
      sideshow: side >= 0 && chips >= c.sideshow,
      accept: false,
      refuse: false,
    },
  };
}

function pay(s: TeenPattiState, seat: number, amount: number) {
  const a = Math.max(0, Math.min(amount, s.chips[seat]));
  s.chips[seat] -= a;
  s.inPot[seat] += a;
  s.pot += a;
  return a;
}

const nameAt = (s: TeenPattiState, seat: number) => handRank(bestAs(s.cards[seat], s.variant, s.wild)).name;
const cmp = (s: TeenPattiState, a: number, b: number) => compareAt(s.cards[a], s.cards[b], s.variant, s.wild);

function reveal(s: TeenPattiState, seat: number): TPReveal {
  return { seat, cards: [...s.cards[seat]], name: nameAt(s, seat) };
}

/** Pay the pot to the winners (split on an exact tie, odd chips to the first clockwise from the dealer). */
function award(s: TeenPattiState, winners: number[]) {
  const ordered = [...winners].sort((a, b) => ((a - s.dealer - 1 + s.n * 2) % s.n) - ((b - s.dealer - 1 + s.n * 2) % s.n));
  const share = Math.floor(s.pot / ordered.length);
  let rest = s.pot - share * ordered.length;
  for (const w of ordered) {
    s.chips[w] += share + (rest > 0 ? 1 : 0);
    if (rest > 0) rest--;
  }
  const pot = s.pot;
  s.pot = 0;
  s.turn = -1;
  s.pause = 'hand';
  return pot;
}

function endByPack(s: TeenPattiState, winner: number) {
  const pot = award(s, [winner]);
  s.last = { reason: 'pack', hand: s.hand, asker: null, winners: [winner], loser: null, pot, reveal: [] };
}

function endByPotLimit(s: TeenPattiState) {
  const act = activeSeats(s);
  let best: number[] = [];
  for (const i of act) {
    if (!best.length) { best = [i]; continue; }
    const d = cmp(s, i, best[0]);
    if (d > 0) best = [i];
    else if (d === 0) best.push(i);
  }
  const rev = act.map((i) => reveal(s, i));
  for (const i of act) s.status[i] = 'seen';
  const pot = award(s, best);
  s.last = { reason: 'potlimit', hand: s.hand, asker: null, winners: best, loser: null, pot, reveal: rev };
}

/** After a bet: pot limit check, else pass the turn. */
function afterBet(s: TeenPattiState, seat: number): boolean {
  if (s.pot >= s.boot * 1024) { endByPotLimit(s); return true; }
  s.turn = nextActive(s, seat);
  return false;
}

/** Start the next hand (boot + deal). Returns false when the match is over instead. */
function startHand(s: TeenPattiState, rng: Rng): boolean {
  for (let i = 0; i < s.n; i++) if (s.chips[i] < s.boot) s.status[i] = 'out';
  const able = s.status.filter((x) => x !== 'out').length;
  if (s.hand >= s.rounds || able < 2) {
    s.over = true;
    s.turn = -1;
    s.pause = null;
    return false;
  }
  s.hand += 1;
  s.open = [];
  // dealer moves to the next seat that is still playing
  if (s.hand > 1) {
    for (let k = 1; k <= s.n; k++) {
      const i = (s.dealer + k) % s.n;
      if (s.status[i] !== 'out') { s.dealer = i; break; }
    }
  } else if (s.status[s.dealer] === 'out') {
    s.dealer = s.status.findIndex((x) => x !== 'out');
  }
  const deck = shuffled(fullDeck(), rng);
  s.pot = 0;
  s.stake = s.boot;
  let d = 0;
  for (let i = 0; i < s.n; i++) {
    s.inPot[i] = 0;
    s.blindBets[i] = 0;
    if (s.status[i] === 'out') { s.cards[i] = []; continue; }
    s.status[i] = 'blind';
    s.cards[i] = deck.slice(d, d + 3);
    d += 3;
    pay(s, i, s.boot);
  }
  s.ask = null;
  s.refused = {};
  s.wildCard = s.variant === 'joker' ? deck[d] : null;
  s.wild = s.wildCard === null ? null : rankOf(s.wildCard);
  s.turn = nextActive(s, s.dealer);
  s.pause = 'deal';
  return true;
}

/** The two hands of a sideshow are compared; the lower one packs, and the asker packs on a tie. */
function settleSide(s: TeenPattiState, seat: number, side: number): GameEvent {
  s.ask = null;
  const d = cmp(s, seat, side);
  const loser = d > 0 ? side : seat;
  const winner = loser === seat ? side : seat;
  s.status[loser] = 'packed';
  s.last = { reason: 'sideshow', hand: s.hand, asker: seat, winners: [winner], loser, pot: 0, reveal: [reveal(s, seat), reveal(s, side)] };
  if (s.pot >= s.boot * 1024) { endByPotLimit(s); return { k: 'sideshow', seat, with: side, winner, loser, potLimit: true }; }
  s.turn = nextActive(s, seat);
  s.pause = 'side';
  return { k: 'sideshow', seat, with: side, winner, loser };
}

function clampInt(x: unknown, def: number, min: number, max: number) {
  const v = typeof x === 'number' && Number.isFinite(x) ? Math.floor(x) : def;
  return Math.max(min, Math.min(max, v));
}

/** the hand is over, and this seat's cards are still hidden */
const mayReveal = (s: TeenPattiState, seat: number): boolean => s.pause === 'hand' && Number.isInteger(seat) && seat >= 0 && seat < s.n && s.cards[seat]?.length === 3 && !s.open.includes(seat) && !s.last?.reveal.some((x) => x.seat === seat);

export const teenpatti: GameModule<TeenPattiState, TeenPattiAction, TeenPattiView> = {
  id: 'teenpatti',
  name: 'Teen Patti',
  seatOptions: [5, 4, 3, 2],
  payout: 'chips',
  minutes: 6,

  init(opts, rng) {
    const n = clampInt(opts.players, 5, 2, 5);
    const boot = clampInt(opts.boot, 10, 1, 1e9);
    const buyIn = clampInt(opts.buyIn, 2000, 0, 1e12);
    const s: TeenPattiState = {
      open: [],
      n, boot, rounds: clampInt(opts.rounds, 8, 1, 1000), hand: 0, dealer: rng.int(n), turn: -1,
      chips: Array(n).fill(buyIn), status: Array(n).fill('blind'), cards: Array.from({ length: n }, () => []),
      blindBets: Array(n).fill(0), inPot: Array(n).fill(0), stake: boot, pot: 0, pause: null, over: false, last: null,
      variant: TP_VARIANTS.includes(opts.variant as TPVariant) ? (opts.variant as TPVariant) : 'classic', wild: null, wildCard: null, ask: null, refused: {},
    };
    startHand(s, rng);
    return s;
  },

  step(s) {
    if (s.pause === 'deal') return { t: 'pause', ms: 1800 };
    if (s.pause === 'side') return { t: 'pause', ms: 7000, look: true };
    if (s.pause === 'hand') return { t: 'pause', ms: GATE_MS, gate: true };
    if (s.over) return { t: 'over' };
    return { t: 'turn', seat: s.turn, ms: TURN_MS };
  },

  act(s, seat, a, _rng): string | GameEvent {
    if ((a as { t?: string } | null)?.t === 'reveal') {
      if (!mayReveal(s, seat)) return 'You can show your cards only when a hand is over';
      s.open.push(seat);
      return { k: 'shown', seat };
    }
    if (s.over) return 'The match is over';
    if (s.pause) return 'wait';
    if (!Number.isInteger(seat) || seat < 0 || seat >= s.n) return 'bad seat';
    if (s.turn !== seat) return 'Not your turn';
    if (s.ask && a && (a as { t?: unknown }).t !== 'accept' && (a as { t?: unknown }).t !== 'refuse') return 'Answer the sideshow first';
    if (!a || typeof a !== 'object' || typeof (a as { t?: unknown }).t !== 'string') return 'bad action';
    const { can, side } = allowed(s, seat);
    const c = costs(s, seat);
    const blind = s.status[seat] === 'blind';
    switch (a.t) {
      case 'see': {
        if (!can.see) return 'You have already seen your cards';
        s.status[seat] = 'seen';
        return { k: 'see', seat };
      }
      case 'pack': {
        s.status[seat] = 'packed';
        const left = activeSeats(s);
        if (left.length === 1) {
          endByPack(s, left[0]);
          return { k: 'pack', seat, winner: left[0], pot: s.last!.pot };
        }
        s.turn = nextActive(s, seat);
        return { k: 'pack', seat };
      }
      case 'chaal':
      case 'raise': {
        const raise = a.t === 'raise';
        if (!(raise ? can.raise : can.chaal)) {
          if (blind && s.blindBets[seat] >= MAX_BLIND) return 'You must see your cards first';
          return 'Not enough chips';
        }
        const amount = pay(s, seat, raise ? c.raise : c.chaal);
        if (raise) s.stake *= 2;
        if (blind) s.blindBets[seat] += 1;
        const ended = afterBet(s, seat);
        return { k: raise ? 'raise' : 'chaal', seat, amount, blind, stake: s.stake, potLimit: ended };
      }
      case 'show': {
        if (!can.show) return activeSeats(s).length !== 2 ? 'Show is allowed only when 2 players are left' : 'You must see your cards first';
        const other = nextActive(s, seat);
        const amount = pay(s, seat, c.show);
        const d = cmp(s, seat, other);
        const winner = d > 0 ? seat : other; // tie: the player who did not ask wins
        const loser = winner === seat ? other : seat;
        const rev = [reveal(s, seat), reveal(s, other)];
        s.status[seat] = 'seen';
        s.status[other] = 'seen';
        const pot = award(s, [winner]);
        s.last = { reason: 'show', hand: s.hand, asker: seat, winners: [winner], loser, pot, reveal: rev };
        return { k: 'show', seat, with: other, amount, winner, pot };
      }
      case 'sideshow': {
        if (!can.sideshow) {
          if (side < 0) return 'Sideshow needs you and the previous player to have seen, with more than 2 players left';
          return 'Not enough chips';
        }
        const amount = pay(s, seat, c.sideshow);
        if ((s.refused[`${seat}>${side}`] ?? 0) >= MAX_REFUSALS) return { ...settleSide(s, seat, side), amount, sure: true };
        s.ask = { from: seat, to: side };
        s.turn = side;
        return { k: 'ask', seat, with: side, amount };
      }
      case 'accept':
        return s.ask ? settleSide(s, s.ask.from, seat) : 'Nobody has asked you for a sideshow';
      case 'refuse': {
        if (!s.ask) return 'Nobody has asked you for a sideshow';
        const { from } = s.ask;
        s.ask = null;
        const key = `${from}>${seat}`;
        s.refused[key] = (s.refused[key] ?? 0) + 1;
        const ended = afterBet(s, from);
        return { k: 'refuse', seat, with: from, left: Math.max(0, MAX_REFUSALS - s.refused[key]), potLimit: ended };
      }
      default:
        return 'bad action';
    }
  },

  advance(s, rng) {
    const p = s.pause;
    s.pause = null;
    if (p === 'deal') return { k: 'turn', seat: s.turn };
    if (p === 'side') return { k: 'turn', seat: s.turn };
    if (p === 'hand') {
      if (!startHand(s, rng)) return { k: 'end' };
      return { k: 'deal', hand: s.hand, dealer: s.dealer, pot: s.pot };
    }
    return { k: 'sync' };
  },

  view(s, seat) {
    const own = seat >= 0 && seat < s.n;
    const seen = own && s.status[seat] === 'seen' && s.cards[seat].length === 3;
    const { can, mustSee, side } = allowed(s, own ? seat : -1);
    const c = own && inHand(s, seat) ? costs(s, seat) : { chaal: 0, raise: 0, show: 0, sideshow: 0 };
    const phase: TeenPattiView['phase'] = s.over ? 'over' : s.pause === 'deal' ? 'deal' : s.pause === 'side' ? 'sideshow' : s.pause === 'hand' ? 'handEnd' : s.ask ? 'asked' : 'betting';
    return {
      game: 'teenpatti',
      open: s.pause === 'hand' ? s.open.map((j) => reveal(s, j)) : [],
      canReveal: mayReveal(s, seat), seat, phase, hand: s.hand, hands: s.rounds, dealer: s.dealer, turn: s.pause || s.over ? -1 : s.turn,
      boot: s.boot, stake: s.stake, pot: s.pot, potLimit: s.boot * 1024,
      players: s.status.map((st, i) => ({ chips: s.chips[i], status: st, blindBets: s.blindBets[i], inPot: s.inPot[i], dealt: s.cards[i].length === 3 })),
      cards: seen ? [...s.cards[seat]] : null,
      handName: seen ? nameAt(s, seat) : null,
      cost: c, can, mustSee, sideshowWith: can.sideshow ? side : null,
      active: activeSeats(s).length,
      variant: s.variant, wild: s.wild, wildCard: s.wildCard, ask: s.ask ? { ...s.ask } : null,
      sureSideshow: side >= 0 && (s.refused[`${seat}>${side}`] ?? 0) >= MAX_REFUSALS,
      // a sideshow is private: only the two players in it see the two hands
      last: s.last ? {
        ...s.last, winners: [...s.last.winners],
        reveal: s.last.reason === 'sideshow' && !s.last.reveal.some((r) => r.seat === seat) ? [] : s.last.reveal.map((r) => ({ ...r, cards: [...r.cards] })),
      } : null,
    };
  },

  bot(v, rng) {
    const can = v.can;
    const r = () => rng.int(1000) / 1000;
    const me = v.players[v.seat];
    const others = v.active - 1;
    if (can.accept) {
      if (!v.cards) return { t: 'refuse' };
      const raw = handPercentile(bestAs(v.cards, v.variant, v.wild));
      const p = v.variant === 'muflis' ? 1 - raw : v.variant === 'classic' ? raw : Math.pow(raw, v.variant === 'ak47' ? 2.6 : 1.7);
      return { t: r() < (p > .72 ? .85 : p > .45 ? .5 : .12) ? 'accept' : 'refuse' };
    }

    if (!v.cards) {
      // blind: ride along for a few cheap turns sometimes, then look
      if (!can.see) return { t: 'pack' };
      if (v.mustSee) return { t: 'see' };
      const cheap = v.cost.chaal <= Math.max(v.boot * 4, me.chips * 0.04);
      const keepBlind = cheap && r() < 0.6 - 0.15 * me.blindBets;
      if (keepBlind) {
        if (can.raise && v.stake <= v.boot * 2 && r() < 0.12) return { t: 'raise' };
        if (can.chaal) return { t: 'chaal' };
      }
      return { t: 'see' };
    }

    const raw = handPercentile(bestAs(v.cards, v.variant, v.wild));
    // with jokers about everyone holds more, and in Muflis the low hand is the good one
    const pct = v.variant === 'muflis' ? 1 - raw : v.variant === 'classic' ? raw : Math.pow(raw, v.variant === 'ak47' ? 2.6 : 1.7);
    // chance of beating everyone still in; blind opponents are given a slightly softer weight
    const blindOpp = v.players.filter((p, i) => i !== v.seat && p.status === 'blind').length;
    const win = Math.pow(pct, Math.max(1, others - blindOpp * 0.3));
    const price = v.cost.chaal;
    const odds = price / (v.pot + price); // pot odds
    const big = price > me.chips * 0.25;
    const bluff = r() < 0.07 && !big;

    const pick = (...order: TeenPattiAction['t'][]): TeenPattiAction => {
      for (const t of order) if (can[t]) return { t } as TeenPattiAction;
      return { t: 'pack' };
    };

    if (others === 1) {
      if (win > 0.85) return r() < 0.65 ? pick('raise', 'chaal', 'show') : pick('chaal', 'show');
      if (win > 0.6) {
        if (v.pot > v.boot * 40 || big || !can.chaal) return pick('show');
        return pick('chaal', 'show');
      }
      if (win > 0.4) {
        if (v.pot > v.boot * 16 || big || !can.chaal) return pick('show');
        return r() < 0.5 ? pick('chaal', 'show') : pick('show');
      }
      if (bluff && can.chaal) return { t: 'chaal' };
      if (win > 0.22 && odds < 0.3) return pick('show');
      return { t: 'pack' };
    }

    // three or more in the hand
    if (can.sideshow && win > 0.2 && win < 0.6 && r() < 0.45) return { t: 'sideshow' };
    if (win > 0.7) return r() < 0.55 && !big ? pick('raise', 'chaal') : pick('chaal');
    if (win > 0.32 && !big) return pick('chaal');
    if (win > 0.15 && odds < 0.18 && !big) return pick('chaal');
    if (bluff) return pick('chaal');
    return { t: 'pack' };
  },

  result(s) {
    const order = s.chips.map((_, i) => i).sort((a, b) => s.chips[b] - s.chips[a] || a - b);
    return { order, stacks: [...s.chips] };
  },
};
