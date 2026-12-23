import { GATE_MS } from '../pace';
import { shuffled, type GameEvent, type GameModule, type Rng } from './types';

/**
 * Rangoli — our own colour-matching shedding card game.
 *
 * Deck: 108 cards. For each colour (Kesar, Mor, Patta, Gulabi): one 0, two each of 1-9,
 * two Ruko (skip), two Ulta (reverse), two Do Lo (next draws 2 and loses the turn).
 * Plus 4 Rang (wild) and 4 Rang +4 (wild, next draws 4 and loses the turn).
 *
 * Card ids: colour c (0..3) owns ids c*25 .. c*25+24:
 *   +0 = 0, +1..+9 = 1..9, +10..+18 = 1..9 (second copy), +19,+20 Ruko, +21,+22 Ulta, +23,+24 Do Lo.
 *   100..103 = Rang, 104..107 = Rang +4.
 */

export const COLORS = ['Kesar', 'Mor', 'Patta', 'Gulabi'] as const;

export type RColor = 0 | 1 | 2 | 3 | -1;
export type RKind = 'num' | 'ruko' | 'ulta' | 'dolo' | 'rang' | 'rang4';
export interface RCard { color: RColor; kind: RKind; num?: number; points: number }

const DECK_SIZE = 108;
const HAND = 7;
const TURN_MS = 30_000;
const END_MS = GATE_MS;
const DEAL_MS = 2000;
/** safety cap so a match can never run forever (a normal game is far shorter) */
const MAX_TURNS = 1500;

export function rcard(id: number): RCard {
  if (!Number.isInteger(id) || id < 0 || id >= DECK_SIZE) throw new Error(`bad rangoli card ${id}`);
  if (id >= 104) return { color: -1, kind: 'rang4', points: 50 };
  if (id >= 100) return { color: -1, kind: 'rang', points: 50 };
  const color = Math.floor(id / 25) as 0 | 1 | 2 | 3;
  const i = id % 25;
  if (i === 0) return { color, kind: 'num', num: 0, points: 0 };
  if (i <= 18) {
    const num = i <= 9 ? i : i - 9;
    return { color, kind: 'num', num, points: num };
  }
  if (i <= 20) return { color, kind: 'ruko', points: 20 };
  if (i <= 22) return { color, kind: 'ulta', points: 20 };
  return { color, kind: 'dolo', points: 20 };
}

const isCardId = (c: unknown): c is number => typeof c === 'number' && Number.isInteger(c) && c >= 0 && c < DECK_SIZE;
const isWild = (c: RCard) => c.kind === 'rang' || c.kind === 'rang4';

/** Can `card` go on `top` when the current colour is `color` (-1 = free, any card goes)? */
export function canPlayOn(card: number, top: number, color: RColor): boolean {
  const c = rcard(card);
  if (isWild(c) || color === -1 || c.color === color) return true;
  const t = rcard(top);
  if (t.kind === 'num') return c.kind === 'num' && c.num === t.num;
  return c.kind === t.kind;
}

export function handPoints(hand: number[]): number {
  return hand.reduce((a, c) => a + rcard(c).points, 0);
}

export type RangoliEvent =
  | { k: 'start'; top: number; dealer: number; first: number; skipped?: number; reversed?: boolean; penalty?: { seat: number; n: number } }
  | {
      k: 'play'; seat: number; card: number; color: RColor; out: boolean;
      skipped?: number; reversed?: boolean; penalty?: { seat: number; n: number }; lastCard?: boolean; pending?: number;
    }
  | { k: 'draw'; seat: number; n: number; canPlay: boolean; pile?: boolean }
  | { k: 'pass'; seat: number }
  | { k: 'end'; winner: number | null; order: number[] };

export interface RangoliState {
  n: number;
  hands: number[][];
  draw: number[];
  discard: number[];
  color: RColor;
  dir: 1 | -1;
  dealer: number;
  turn: number;
  /** the card the current seat just drew, when it is playable (they may play it or pass) */
  drew: number | null;
  phase: 'deal' | 'play' | 'end' | 'over';
  winner: number | null;
  last: RangoliEvent | null;
  turns: number;
  /** consecutive turns with no card played */
  idle: number;
  order: number[] | null;
  variant: RangoliVariant;
  /** dher: cards waiting for the next player, who may add to them or must take them all */
  pending: number;
}

/** classic; jhatpat: 5 cards each; dher: draw cards pile up when answered; uthao: draw until a card fits */
export type RangoliVariant = 'classic' | 'jhatpat' | 'dher' | 'uthao';
export const RANGOLI_VARIANTS: RangoliVariant[] = ['classic', 'jhatpat', 'dher', 'uthao'];

export type RangoliAction = { t: 'play'; card: number; color?: 0 | 1 | 2 | 3 } | { t: 'draw' } | { t: 'pass' };

export interface RangoliView {
  game: 'rangoli';
  seat: number;
  phase: RangoliState['phase'];
  /** seat whose turn it is (-1 when no one is to move) */
  turn: number;
  dealer: number;
  dir: 1 | -1;
  /** own cards (empty for spectators) */
  hand: number[];
  top: number;
  /** colour to match; -1 = free (a Rang was flipped to start and no colour is chosen yet) */
  color: RColor;
  drawPile: number;
  discardCount: number;
  counts: number[];
  /** public "on last card" flags (one card left) */
  lastCard: boolean[];
  /** card ids this seat may play right now */
  legal: number[];
  canDraw: boolean;
  /** this seat just drew a playable card: it may play that card or pass */
  canPass: boolean;
  /** the card this seat just drew (only in the drawer's own view) */
  drawn: number | null;
  last: RangoliEvent | null;
  winner: number | null;
  /** all hands, shown only once the game has ended */
  reveal: number[][] | null;
  /** points left in each hand, shown only once the game has ended */
  points: number[] | null;
  order: number[] | null;
  variant: RangoliVariant;
  /** dher: cards the seat to move must take unless it answers with a draw card */
  pending: number;
}

function nextSeat(s: RangoliState, from: number, steps = 1): number {
  return (((from + s.dir * steps) % s.n) + s.n) % s.n;
}

function drawOne(s: RangoliState, rng: Rng): number | null {
  if (s.draw.length === 0 && s.discard.length > 1) {
    const top = s.discard[s.discard.length - 1];
    s.draw = shuffled(s.discard.slice(0, -1), rng);
    s.discard = [top];
  }
  return s.draw.pop() ?? null;
}

function drawN(s: RangoliState, seat: number, n: number, rng: Rng): number {
  let got = 0;
  for (let i = 0; i < n; i++) {
    const c = drawOne(s, rng);
    if (c === null) break;
    s.hands[seat].push(c);
    got++;
  }
  return got;
}

function computeOrder(s: RangoliState): number[] {
  const start = s.winner ?? (s.turn >= 0 ? s.turn : 0);
  const pos = (seat: number) => (((seat - start) * s.dir) % s.n + s.n) % s.n;
  const rest = [...Array(s.n).keys()].filter((x) => x !== s.winner);
  rest.sort((a, b) => handPoints(s.hands[a]) - handPoints(s.hands[b]) || s.hands[a].length - s.hands[b].length || pos(a) - pos(b));
  return s.winner === null ? rest : [s.winner, ...rest];
}

function finish(s: RangoliState, winner: number | null) {
  s.winner = winner;
  s.phase = 'end';
  s.drew = null;
  s.order = computeOrder(s);
}

/** Ends the current seat's turn without a play. Guards against a stuck table. */
function idleTurn(s: RangoliState, seat: number) {
  s.drew = null;
  s.turn = nextSeat(s, seat);
  s.turns++;
  s.idle++;
  const stuck = s.idle >= s.n * 3 && s.draw.length === 0 && s.discard.length <= 1;
  if (stuck || s.turns >= MAX_TURNS) finish(s, null);
}

function legalFor(s: RangoliState, seat: number): number[] {
  if (s.phase !== 'play' || seat < 0 || s.turn !== seat) return [];
  const top = s.discard[s.discard.length - 1];
  if (s.drew !== null) return canPlayOn(s.drew, top, s.color) ? [s.drew] : [];
  if (s.pending > 0) return s.hands[seat].filter((c) => rcard(c).kind === 'dolo' || rcard(c).kind === 'rang4');
  return s.hands[seat].filter((c) => canPlayOn(c, top, s.color));
}

export const rangoli: GameModule<RangoliState, RangoliAction, RangoliView> = {
  id: 'rangoli',
  name: 'Rangoli',
  seatOptions: [4, 3, 2],
  payout: 'placement',
  minutes: 6,

  init(opts, rng) {
    const n = [2, 3, 4].includes(opts.players) ? opts.players : 4;
    let deck = shuffled([...Array(DECK_SIZE).keys()], rng);
    const dealer = rng.int(n);
    const hands: number[][] = Array.from({ length: n }, () => []);
    const variant: RangoliVariant = RANGOLI_VARIANTS.includes(opts.variant as RangoliVariant) ? (opts.variant as RangoliVariant) : 'classic';
    for (let r = 0; r < (variant === 'jhatpat' ? 5 : HAND); r++) for (let i = 1; i <= n; i++) hands[(dealer + i) % n].push(deck.pop()!);
    let top = deck.pop()!;
    while (rcard(top).kind === 'rang4') {
      deck.push(top);
      deck = shuffled(deck, rng);
      top = deck.pop()!;
    }
    const s: RangoliState = {
      n, hands, draw: deck, discard: [top], color: rcard(top).color, dir: 1, dealer, turn: 0, drew: null,
      phase: 'deal', winner: null, last: null, turns: 0, idle: 0, order: null, variant, pending: 0,
    };
    // The flipped card acts as if the dealer had just played it.
    const first = nextSeat(s, dealer);
    const c = rcard(top);
    const ev: RangoliEvent = { k: 'start', top, dealer, first };
    if (c.kind === 'ruko' || (c.kind === 'ulta' && n === 2)) {
      ev.skipped = first;
      s.turn = nextSeat(s, dealer, 2);
    } else if (c.kind === 'ulta') {
      s.dir = -1;
      ev.reversed = true;
      s.turn = nextSeat(s, dealer);
      ev.first = s.turn;
    } else if (c.kind === 'dolo') {
      ev.penalty = { seat: first, n: drawN(s, first, 2, rng) };
      ev.skipped = first;
      s.turn = nextSeat(s, dealer, 2);
    } else {
      s.turn = first; // number, or Rang (colour stays free until chosen)
    }
    s.last = ev;
    return s;
  },

  step(s) {
    if (s.phase === 'deal') return { t: 'pause', ms: DEAL_MS };
    if (s.phase === 'end') return { t: 'pause', ms: END_MS, gate: true };
    if (s.phase === 'over') return { t: 'over' };
    return { t: 'turn', seat: s.turn, ms: TURN_MS };
  },

  act(s, seat, a, rng) {
    if (s.phase !== 'play') return 'wait';
    if (seat !== s.turn) return 'Not your turn';
    if (!a || typeof a !== 'object') return 'bad action';
    // a game that was saved before the pile-up game existed
    s.pending ??= 0; s.variant ??= 'classic';
    const top = s.discard[s.discard.length - 1];

    if (a.t === 'draw') {
      if (s.drew !== null) return 'You already drew this turn';
      if (s.pending > 0) {
        const n = drawN(s, seat, s.pending, rng);
        s.pending = 0;
        const ev: RangoliEvent = { k: 'draw', seat, n, canPlay: false, pile: true };
        s.last = ev;
        idleTurn(s, seat);
        return ev as unknown as GameEvent;
      }
      const c = drawOne(s, rng);
      if (c === null) {
        const ev: RangoliEvent = { k: 'draw', seat, n: 0, canPlay: false };
        s.last = ev;
        idleTurn(s, seat);
        return ev as unknown as GameEvent;
      }
      s.hands[seat].push(c);
      let canPlay = canPlayOn(c, top, s.color);
      let got = 1;
      let lastCard = c;
      while (s.variant === 'uthao' && !canPlay && got < 12) {
        const more = drawOne(s, rng);
        if (more === null) break;
        s.hands[seat].push(more);
        got++;
        lastCard = more;
        canPlay = canPlayOn(more, top, s.color);
      }
      const ev: RangoliEvent = { k: 'draw', seat, n: got, canPlay };
      s.last = ev;
      if (canPlay) s.drew = lastCard;
      else idleTurn(s, seat);
      return ev as unknown as GameEvent;
    }

    if (a.t === 'pass') {
      if (s.drew === null) return 'You can pass only after drawing a playable card';
      const ev: RangoliEvent = { k: 'pass', seat };
      s.last = ev;
      idleTurn(s, seat);
      return ev as unknown as GameEvent;
    }

    if (a.t === 'play') {
      const card = a.card;
      if (!isCardId(card)) return 'Unknown card';
      const hand = s.hands[seat];
      const idx = hand.indexOf(card);
      if (idx < 0) return 'You do not have that card';
      if (s.drew !== null && card !== s.drew) return 'After drawing you may only play the card you drew';
      const c = rcard(card);
      if (s.pending > 0 && c.kind !== 'dolo' && c.kind !== 'rang4') return 'Answer with a draw card, or take the pile';
      if (s.pending === 0 && !canPlayOn(card, top, s.color)) return 'That card does not match the colour, number or kind';
      let color: RColor = c.color;
      if (isWild(c)) {
        if (a.color === undefined || ![0, 1, 2, 3].includes(a.color)) return 'Choose a colour for Rang';
        color = a.color;
      }
      hand.splice(idx, 1);
      s.discard.push(card);
      s.color = color;
      s.drew = null;
      s.idle = 0;
      s.turns++;
      const out = hand.length === 0;
      const ev: RangoliEvent = { k: 'play', seat, card, color, out };
      if (hand.length === 1) ev.lastCard = true;
      let next = nextSeat(s, seat);
      if (c.kind === 'ruko' || (c.kind === 'ulta' && s.n === 2)) {
        ev.skipped = next;
        next = nextSeat(s, seat, 2);
      } else if (c.kind === 'ulta') {
        s.dir = s.dir === 1 ? -1 : 1;
        ev.reversed = true;
        next = nextSeat(s, seat);
      } else if (s.variant === 'dher' && !out && (c.kind === 'dolo' || c.kind === 'rang4')) {
        s.pending += c.kind === 'dolo' ? 2 : 4;
        ev.pending = s.pending;
      } else if (c.kind === 'dolo' || c.kind === 'rang4') {
        const victim = next;
        ev.penalty = { seat: victim, n: drawN(s, victim, s.pending + (c.kind === 'dolo' ? 2 : 4), rng) };
        s.pending = 0;
        ev.skipped = victim;
        next = nextSeat(s, seat, 2);
      }
      s.last = ev;
      if (out) finish(s, seat);
      else {
        s.turn = next;
        if (s.turns >= MAX_TURNS) finish(s, null);
      }
      return ev as unknown as GameEvent;
    }
    return 'bad action';
  },

  advance(s) {
    if (s.phase === 'deal') {
      s.phase = 'play';
      return (s.last ?? { k: 'turn' }) as unknown as GameEvent;
    }
    if (s.phase === 'end') {
      s.phase = 'over';
      const ev: RangoliEvent = { k: 'end', winner: s.winner, order: s.order ?? computeOrder(s) };
      return ev as unknown as GameEvent;
    }
    return { k: 'sync' };
  },

  view(s, seat) {
    const own = seat >= 0 && seat < s.n;
    const ended = s.phase === 'end' || s.phase === 'over';
    const myTurn = own && s.phase === 'play' && s.turn === seat;
    return {
      game: 'rangoli',
      seat,
      phase: s.phase,
      turn: ended ? -1 : s.turn,
      dealer: s.dealer,
      dir: s.dir,
      hand: own ? [...s.hands[seat]] : [],
      top: s.discard[s.discard.length - 1],
      color: s.color,
      drawPile: s.draw.length,
      discardCount: s.discard.length,
      counts: s.hands.map((h) => h.length),
      lastCard: s.hands.map((h) => h.length === 1),
      legal: myTurn ? legalFor(s, seat) : [],
      canDraw: myTurn && s.drew === null,
      canPass: myTurn && s.drew !== null,
      drawn: myTurn ? s.drew : null,
      last: s.last ? (JSON.parse(JSON.stringify(s.last)) as RangoliEvent) : null,
      winner: ended ? s.winner : null,
      reveal: ended ? s.hands.map((h) => [...h]) : null,
      points: ended ? s.hands.map(handPoints) : null,
      order: ended ? s.order : null,
      variant: s.variant,
      pending: s.pending,
    };
  },

  bot(v, rng) {
    const n = v.counts.length;
    if (v.legal.length === 0) {
      if (v.canDraw) return { t: 'draw' };
      return { t: 'pass' };
    }
    const next = (((v.seat + v.dir) % n) + n) % n;
    const nextCount = v.counts[next];
    const minOpp = Math.min(...v.counts.filter((_, i) => i !== v.seat));
    const danger = minOpp <= 2;

    // colour counts in the hand (excluding wilds)
    const held = [0, 0, 0, 0];
    const heldPts = [0, 0, 0, 0];
    for (const id of v.hand) {
      const c = rcard(id);
      if (c.color >= 0) { held[c.color]++; heldPts[c.color] += c.points; }
    }
    const bestColor = (exclude: number): 0 | 1 | 2 | 3 => {
      let best = -1;
      let bestScore = -1;
      for (let col = 0; col < 4; col++) {
        let cnt = held[col];
        let pts = heldPts[col];
        const ex = exclude >= 0 ? rcard(exclude) : null;
        if (ex && ex.color === col) { cnt--; pts -= ex.points; }
        const score = cnt * 100 + pts;
        if (score > bestScore) { bestScore = score; best = col; }
      }
      if (bestScore <= 0) return rng.int(4) as 0 | 1 | 2 | 3;
      return best as 0 | 1 | 2 | 3;
    };

    const nonWild = v.legal.filter((id) => !isWild(rcard(id)));
    let best = v.legal[0];
    let bestScore = -Infinity;
    for (const id of v.legal) {
      const c = rcard(id);
      let score = 0;
      if (isWild(c)) {
        // keep wilds for later unless needed
        score = nonWild.length > 0 ? -40 : 10;
        if (c.kind === 'rang4') score += nextCount <= 2 ? 70 : nextCount <= 3 ? 25 : -5;
        if (v.hand.length <= 2) score += 30; // close to going out: just go
      } else {
        score = 20;
        // keep playing the colour we hold most of
        score += held[c.color] * 3;
        const attacks = c.kind === 'ruko' || c.kind === 'dolo' || (c.kind === 'ulta' && n === 2);
        if (attacks) score += nextCount <= 2 ? 45 : nextCount <= 4 ? 12 : -4;
        if (c.kind === 'dolo') score += nextCount <= 3 ? 8 : 0;
        if (c.kind === 'ulta' && n > 2) {
          // reverse to turn play away from a next player close to going out
          const prev = (((v.seat - v.dir) % n) + n) % n;
          score += nextCount <= 2 && v.counts[prev] > nextCount ? 35 : 0;
        }
        // dump high-point cards when someone is close to going out
        score += danger ? c.points * 1.5 : c.points * 0.2;
      }
      score += rng.int(100) / 1000;
      if (score > bestScore) { bestScore = score; best = id; }
    }

    // after drawing a playable card: play it unless it is a wild we would rather keep
    if (v.canPass) {
      const c = rcard(best);
      if (isWild(c) && !danger && v.hand.length > 3 && !(c.kind === 'rang4' && nextCount <= 3)) return { t: 'pass' };
    }

    const c = rcard(best);
    if (isWild(c)) return { t: 'play', card: best, color: bestColor(best) };
    return { t: 'play', card: best };
  },

  result(s) {
    return { order: s.order ?? computeOrder(s) };
  },
};
