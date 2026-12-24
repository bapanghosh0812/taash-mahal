import { GATE_MS } from '../pace';
import { shuffled, type GameEvent, type GameModule, type Rng } from './types';
import { bestMelds, cardPoints, isJoker, meldKind, MAX_POINTS, wildRankOf, type MeldResult } from './rummy-melds';

export { bestMelds, cardPoints, isJoker, isPrintedJoker, meldKind, wildRankOf, MAX_POINTS, type MeldKind, type MeldResult } from './rummy-melds';

/**
 * Indian 13-card Points Rummy, one deal.
 *
 * Cards: 0..103 are two 52-card decks (face = id % 52, see ../cards.ts), 104 and 105 are printed jokers.
 * After the deal a stock card is turned up as the wild joker: every card of its rank is a joker (a printed
 * joker turned up makes aces wild). The next stock card starts the open pile.
 * Turn: draw (closed stock or top of the open pile), then discard, or declare (discard and show).
 * Valid declare: 13 cards in melds, 2+ sequences, 1+ pure. Drop: 20 before the first draw, 40 later.
 * A joker lying on the open pile may not be taken, except the very first card turned up.
 *
 * Formats: Points (one deal), Deals (2 or 3 deals; the winner of each collects the others' points as
 * chips) and Pool 101 / 201 (points add up; whoever reaches the limit is out and the last one left wins;
 * in 201 a drop costs 25 or 50).
 */

export type RummyVariant = 'points' | 'deals2' | 'deals3' | 'pool101' | 'pool201';
export const RUMMY_VARIANTS: RummyVariant[] = ['points', 'deals2', 'deals3', 'pool101', 'pool201'];
const DEALS: Record<RummyVariant, number> = { points: 1, deals2: 2, deals3: 3, pool101: 0, pool201: 0 };
const LIMIT: Partial<Record<RummyVariant, number>> = { pool101: 101, pool201: 201 };
/** chips each seat starts a Deals match with */
export const DEALS_CHIPS = 80 * 3;

export type RummyStatus = 'in' | 'dropped' | 'out';

export interface RummyShow {
  groups: number[][];
  deadwood: number[];
  points: number;
  valid: boolean;
}

export interface RummyState {
  n: number;
  dealer: number;
  hands: number[][];
  stock: number[];
  /** open pile, top = last */
  open: number[];
  wildCard: number;
  wildRank: number;
  turn: number;
  phase: 'draw' | 'discard';
  status: RummyStatus[];
  /** turns completed by each seat (a turn ends with a discard) */
  turns: number[];
  /** card taken from the open pile this turn (may not be thrown back this turn) */
  tookOpen: number | null;
  /** final points; null until the deal ends (dropped / out seats get theirs at once) */
  points: (number | null)[];
  /** hands shown face up: invalid declarations at once, everyone still in at the end */
  shows: (RummyShow | null)[];
  declarer: number | null;
  winner: number | null;
  pause: 'deal' | 'show' | 'end' | null;
  over: boolean;
  last: GameEvent | null;
  /** redeals each seat has used */
  redeals?: number[];
  variant: RummyVariant;
  /** deals played, this one included */
  deal: number;
  /** pool: points so far; deals: chips held; points: the points of the one deal */
  totals: number[];
  /** pool: the deal in which each seat went out, or null */
  gone: (number | null)[];
  /** points of every finished deal, for the score sheet */
  sheet: number[][];
}
type Deal = Omit<RummyState, 'redeals' | 'variant' | 'deal' | 'totals' | 'gone' | 'sheet'>;

/** Shuffles and deals a whole new hand (used at the start and for a redeal). */
function freshDeal(n: number, dealer: number, rng: Rng, gone: (number | null)[] = []): Deal {
  const deck = shuffled(Array.from({ length: 106 }, (_, i) => i), rng);
  const hands: number[][] = Array.from({ length: n }, () => []);
  const here = Array.from({ length: n }, (_, i) => gone[i] === undefined || gone[i] === null);
  let first = (dealer + 1) % n;
  while (!here[first]) first = (first + 1) % n;
  for (let r = 0; r < 13; r++) for (let k = 1; k <= n; k++) if (here[(dealer + k) % n]) hands[(dealer + k) % n].push(deck.pop()!);
  const wildCard = deck.pop()!;
  const open = [deck.pop()!];
  return {
    n, dealer, hands, stock: deck, open, wildCard, wildRank: wildRankOf(wildCard),
    turn: first, phase: 'draw',
    status: here.map((x) => (x ? 'in' : 'out') as RummyStatus),
    turns: new Array<number>(n).fill(0), tookOpen: null,
    points: new Array<number | null>(n).fill(null), shows: new Array<RummyShow | null>(n).fill(null),
    declarer: null, winner: null, pause: 'deal', over: false, last: { k: 'deal', dealer, wildCard },
  };
}

/** New cards a player may ask for before their first draw (the server allows it only with computer players). */
export const REDEALS_PER_GAME = 1;

export type RummyAction =
  | { t: 'draw'; from: 'closed' | 'open' }
  | { t: 'discard'; card: number }
  | { t: 'declare'; card: number }
  | { t: 'redeal' }
  | { t: 'drop' };

export interface RummySeatView {
  cards: number;
  status: RummyStatus;
  turns: number;
  /** null until known (drop / invalid declare / end of the deal) */
  points: number | null;
  /** face-up hand (invalid declaration, or everyone still in after the deal) */
  show: RummyShow | null;
}

export interface RummyView {
  game: 'rummy';
  seat: number;
  players: number;
  dealer: number;
  turn: number;
  phase: 'draw' | 'discard' | 'over';
  hand: number[];
  wildCard: number;
  wildRank: number;
  openTop: number | null;
  /** the last few open cards, oldest first (top = last) */
  openRecent: number[];
  openCount: number;
  stock: number;
  seats: RummySeatView[];
  /** this seat's card taken from the open pile this turn (it may not be discarded now) */
  tookOpen: number | null;
  can: { drawClosed: boolean; drawOpen: boolean; discard: boolean; declare: boolean; drop: boolean };
  /** what dropping now would cost this seat */
  dropCost: number;
  /** new cards this seat may still ask for (only before its first draw; the server allows it only with computer players) */
  redealsLeft: number;
  canAskRedeal: boolean;
  maxTurns: number;
  variant: RummyVariant;
  deal: number;
  /** deals in the match; 0 when it goes on until one player is left */
  deals: number;
  /** pool: the score that puts a player out; 0 otherwise */
  limit: number;
  totals: number[];
  gone: (number | null)[];
  sheet: number[][];
  /** the top open card is a joker that may not be taken */
  openLocked: boolean;
  declarer: number | null;
  winner: number | null;
  last: GameEvent | null;
}

export const TURN_MS = 30_000;
const MAX_TURNS = 60;
const FIRST_DROP = 20;
const MIDDLE_DROP = 40;
const dropCost = (s: RummyState, seat: number) => (s.turns[seat] === 0 ? FIRST_DROP : MIDDLE_DROP) * (s.variant === 'pool201' ? 1.25 : 1);
/** a joker thrown on the open pile is dead; only the card turned up at the deal may be taken when it is one */
const locked = (s: RummyState) => s.open.length > 0 && isJoker(s.open[s.open.length - 1], s.wildRank) && !(s.open.length === 1 && s.turns.every((t) => t === 0) && s.tookOpen === null && s.phase === 'draw');

const activeSeats = (s: RummyState) => s.status.map((st, i) => (st === 'in' ? i : -1)).filter((i) => i >= 0);

function nextActive(s: RummyState, from: number): number {
  for (let k = 1; k <= s.n; k++) {
    const q = (from + k) % s.n;
    if (s.status[q] === 'in') return q;
  }
  return from;
}

function refillStock(s: RummyState, rng: Rng): boolean {
  if (s.stock.length > 0 || s.open.length <= 1) return false;
  const top = s.open.pop()!;
  s.stock = shuffled(s.open, rng);
  s.open = [top];
  return true;
}

function show(hand: number[], wildRank: number): RummyShow {
  const m: MeldResult = bestMelds(hand, wildRank);
  return { groups: m.groups, deadwood: m.deadwood, points: m.points, valid: m.valid };
}

/** Ends the deal: everyone still in scores their hand (the winner, if any, scores 0). */
function finish(s: RummyState, winner: number | null) {
  s.winner = winner;
  for (let i = 0; i < s.n; i++) {
    if (s.status[i] !== 'in') continue;
    const sh = show(s.hands[i], s.wildRank);
    if (i === winner) sh.points = 0;
    s.shows[i] = sh;
    s.points[i] = sh.points;
  }
  tally(s);
  s.pause = 'end';
}

/** Adds a finished deal to the match score. */
function tally(s: RummyState) {
  const pts = s.points.map((p, i) => (s.gone[i] !== null ? 0 : p ?? 0));
  s.sheet.push(pts);
  if (s.variant === 'deals2' || s.variant === 'deals3') {
    if (s.winner === null) return;
    for (let i = 0; i < s.n; i++) if (i !== s.winner) { const c = Math.min(pts[i], s.totals[i]); s.totals[i] -= c; s.totals[s.winner] += c; }
    return;
  }
  for (let i = 0; i < s.n; i++) s.totals[i] += pts[i];
  const lim = LIMIT[s.variant];
  if (!lim) return;
  const alive = s.gone.map((g, i) => (g === null ? i : -1)).filter((i) => i >= 0);
  const over = alive.filter((i) => s.totals[i] >= lim);
  // if a deal would put everyone out, the lowest score stays in
  const keep = over.length === alive.length ? [...over].sort((a, b) => s.totals[a] - s.totals[b])[0] : -1;
  for (const i of over) if (i !== keep) s.gone[i] = s.deal;
}

/** Is there another deal to play? */
function goesOn(s: RummyState): boolean {
  return LIMIT[s.variant] ? s.gone.filter((g) => g === null).length > 1 && s.deal < 40 : s.deal < DEALS[s.variant];
}

/** After a seat leaves the deal: one player left wins, else play passes on. */
function afterLeave(s: RummyState, seat: number): boolean {
  const act = activeSeats(s);
  if (act.length <= 1) {
    finish(s, act.length === 1 ? act[0] : null);
    return true;
  }
  if (s.turn === seat) {
    s.turn = nextActive(s, seat);
    s.phase = 'draw';
    s.tookOpen = null;
  }
  return false;
}

export const rummy: GameModule<RummyState, RummyAction, RummyView> = {
  id: 'rummy',
  name: 'Rummy',
  seatOptions: [4, 2],
  payout: 'placement',
  minutes: 6,

  init(opts, rng) {
    const n = Math.max(2, Math.min(6, Math.floor(opts.players || 4)));
    const variant = RUMMY_VARIANTS.includes(opts.variant as RummyVariant) ? (opts.variant as RummyVariant) : 'points';
    return { ...freshDeal(n, rng.int(n), rng), redeals: new Array<number>(n).fill(0), variant, deal: 1, totals: new Array<number>(n).fill(DEALS[variant] > 1 ? DEALS_CHIPS : 0), gone: new Array<number | null>(n).fill(null), sheet: [] };
  },

  step(s) {
    if (s.pause === 'deal') return { t: 'pause', ms: 2000 };
    if (s.pause === 'show') return { t: 'pause', ms: 9000, gate: true };
    if (s.pause === 'end') return { t: 'pause', ms: GATE_MS, gate: true };
    if (s.over) return { t: 'over' };
    return { t: 'turn', seat: s.turn, ms: TURN_MS };
  },

  act(s, seat, a, rng) {
    if (s.over || s.pause) return 'wait';
    if (!Number.isInteger(seat) || seat < 0 || seat >= s.n) return 'Not at this table';
    if (s.status[seat] !== 'in') return 'You are out of this deal';
    if (seat !== s.turn) return 'Not your turn';
    if (!a || typeof a !== 'object') return 'bad action';
    const hand = s.hands[seat];
    let ev: GameEvent;

    if (a.t === 'redeal') {
      const used = s.redeals ?? new Array<number>(s.n).fill(0);
      if (s.phase !== 'draw' || s.turns[seat] !== 0) return 'You can only ask for new cards before your first draw';
      if (used[seat] >= REDEALS_PER_GAME) return 'No more new cards this game';
      Object.assign(s, freshDeal(s.n, s.dealer, rng, s.gone));
      used[seat] += 1;
      s.redeals = used;
      s.last = { k: 'redeal', seat, wildCard: s.wildCard };
      return { k: 'redeal', seat, wildCard: s.wildCard };
    }

    if (a.t === 'drop') {
      if (s.phase !== 'draw') return 'You can only drop before you draw';
      const cost = dropCost(s, seat);
      s.status[seat] = 'dropped';
      s.points[seat] = cost;
      ev = { k: 'drop', seat, points: cost };
      afterLeave(s, seat);
    } else if (a.t === 'draw') {
      if (s.phase !== 'draw') return 'You already drew a card';
      if (a.from === 'open') {
        if (s.open.length === 0) return 'The open pile is empty';
        if (locked(s)) return 'A joker on the open pile cannot be taken';
        const c = s.open.pop()!;
        hand.push(c);
        s.tookOpen = c;
        ev = { k: 'draw', seat, from: 'open', card: c };
      } else if (a.from === 'closed') {
        const reshuffled = refillStock(s, rng);
        if (s.stock.length === 0) return 'The stock is empty';
        hand.push(s.stock.pop()!);
        s.tookOpen = null;
        ev = { k: 'draw', seat, from: 'closed', reshuffled };
      } else return 'Draw from the closed or the open pile';
      s.phase = 'discard';
    } else if (a.t === 'discard' || a.t === 'declare') {
      if (s.phase !== 'discard') return 'Draw a card first';
      const c = a.card;
      const idx = Number.isInteger(c) ? hand.indexOf(c) : -1;
      if (idx < 0) return 'That card is not in your hand';
      if (c === s.tookOpen) return 'You cannot throw back the card you just picked up';
      hand.splice(idx, 1);
      s.tookOpen = null;
      if (a.t === 'discard') {
        s.open.push(c);
        s.turns[seat]++;
        ev = { k: 'discard', seat, card: c };
        const act = activeSeats(s);
        if (act.every((q) => s.turns[q] >= MAX_TURNS)) {
          finish(s, null);
          ev.limit = true;
        } else {
          refillStock(s, rng);
          s.turn = nextActive(s, seat);
          s.phase = 'draw';
        }
      } else {
        const sh = show(hand, s.wildRank);
        if (sh.valid && hand.length === 13) {
          s.declarer = seat;
          ev = { k: 'declare', seat, card: c, valid: true };
          finish(s, seat);
        } else {
          s.open.push(c);
          s.turns[seat]++;
          sh.valid = false;
          s.shows[seat] = sh;
          s.status[seat] = 'out';
          s.points[seat] = MAX_POINTS;
          ev = { k: 'declare', seat, card: c, valid: false, points: MAX_POINTS };
          if (!afterLeave(s, seat)) s.pause = 'show';
        }
      }
    } else return 'bad action';

    s.last = ev;
    return ev;
  },

  advance(s, rng) {
    const p = s.pause;
    s.pause = null;
    let ev: GameEvent;
    if (p === 'end' && goesOn(s)) {
      const { redeals, variant, deal, totals, gone, sheet } = s;
      let d = (s.dealer + 1) % s.n;
      while (gone[d] !== null) d = (d + 1) % s.n;
      Object.assign(s, freshDeal(s.n, d, rng, gone), { redeals, variant, deal: deal + 1, totals, gone, sheet });
      ev = { k: 'deal', dealer: d, wildCard: s.wildCard, deal: s.deal };
    } else if (p === 'end') {
      s.over = true;
      ev = { k: 'end', winner: s.winner, points: [...s.points] };
    } else if (p === 'show' || p === 'deal') ev = { k: 'turn', seat: s.turn };
    else ev = { k: 'sync' };
    s.last = ev;
    return ev;
  },

  view(s, seat) {
    const me = seat >= 0 && seat < s.n ? seat : -1;
    const myTurn = me >= 0 && !s.over && !s.pause && s.turn === me && s.status[me] === 'in';
    const draw = myTurn && s.phase === 'draw';
    const disc = myTurn && s.phase === 'discard';
    return {
      game: 'rummy', seat, players: s.n, dealer: s.dealer, turn: s.turn,
      phase: s.over || s.pause === 'end' ? 'over' : s.phase,
      hand: me >= 0 ? [...s.hands[me]] : [],
      wildCard: s.wildCard, wildRank: s.wildRank,
      openTop: s.open.length ? s.open[s.open.length - 1] : null,
      openRecent: s.open.slice(-5), openCount: s.open.length, stock: s.stock.length,
      seats: s.status.map((st, i) => ({
        cards: s.hands[i].length, status: st, turns: s.turns[i], points: s.points[i],
        show: s.shows[i] ? { groups: s.shows[i]!.groups.map((g) => [...g]), deadwood: [...s.shows[i]!.deadwood], points: s.shows[i]!.points, valid: s.shows[i]!.valid } : null,
      })),
      tookOpen: me >= 0 && s.turn === me ? s.tookOpen : null,
      can: {
        drawClosed: draw && (s.stock.length > 0 || s.open.length > 1),
        drawOpen: draw && s.open.length > 0 && !locked(s),
        discard: disc, declare: disc, drop: draw,
      },
      dropCost: dropCost(s, Math.max(0, me)),
      variant: s.variant, deal: s.deal, deals: DEALS[s.variant], limit: LIMIT[s.variant] ?? 0, totals: [...s.totals], gone: [...s.gone], sheet: s.sheet.map((r) => [...r]), openLocked: locked(s),
      redealsLeft: me >= 0 ? REDEALS_PER_GAME - (s.redeals?.[me] ?? 0) : 0,
      canAskRedeal: draw && me >= 0 && s.turns[me] === 0 && (s.redeals?.[me] ?? 0) < REDEALS_PER_GAME,
      maxTurns: MAX_TURNS,
      declarer: s.declarer, winner: s.winner,
      last: s.last ? { ...s.last } : null,
    };
  },

  bot(v, rng) {
    return rummyBot(v, rng);
  },

  result(s) {
    const seats = Array.from({ length: s.n }, (_, i) => i);
    if (LIMIT[s.variant]) return { order: seats.sort((a, b) => (s.gone[b] ?? 1e9) - (s.gone[a] ?? 1e9) || s.totals[a] - s.totals[b] || a - b) };
    if (DEALS[s.variant] > 1) return { order: seats.sort((a, b) => s.totals[b] - s.totals[a] || (a === s.winner ? -1 : b === s.winner ? 1 : a - b)) };
    const pts = s.points.map((p) => p ?? MAX_POINTS);
    const order = Array.from({ length: s.n }, (_, i) => i).sort((a, b) =>
      (pts[a] - pts[b]) || ((a === s.winner ? 0 : 1) - (b === s.winner ? 0 : 1)) || (a - b));
    return { order };
  },
};

// ---------------------------------------------------------------- computer player

const evalCache = new Map<string, number>();

/** Lower is better: points still in the hand, with progress toward a pure and a second sequence. */
function handScore(hand: number[], wr: number): number {
  const key = wr + ':' + [...hand].sort((x, y) => x - y).join(',');
  const hit = evalCache.get(key);
  if (hit !== undefined) return hit;
  const m = bestMelds(hand, wr);
  let sc: number;
  if (m.valid) sc = -1000;
  else {
    const kinds = m.groups.map((g) => meldKind(g, wr));
    const pure = kinds.filter((k) => k === 'pure').length;
    const seqs = kinds.filter((k) => k === 'pure' || k === 'seq').length;
    let dw = 0;
    for (const c of m.deadwood) dw += cardPoints(c, wr);
    sc = dw + (pure > 0 ? 0 : 30) + (seqs >= 2 ? 0 : 12);
    // loose cards that are one card away from a meld are worth keeping
    const nat = m.deadwood.filter((c) => !isJoker(c, wr));
    for (const c of nat) {
      const f = c % 52, s = Math.floor(f / 13), r = (f % 13) + 2;
      const near = nat.some((d) => {
        if (d === c) return false;
        const g = d % 52, t = Math.floor(g / 13), q = (g % 13) + 2;
        if (q === r) return t !== s;
        if (t !== s) return false;
        const diff = Math.abs(q - r);
        return diff <= 2 || (r === 14 && q <= 3) || (q === 14 && r <= 3);
      });
      if (near) sc -= 4;
    }
  }
  if (evalCache.size > 20_000) evalCache.clear();
  evalCache.set(key, sc);
  return sc;
}

/** Best card to let go of from a 14-card hand: [card, score after, declares]. */
function bestDiscard(hand: number[], wr: number, banned: number | null): { card: number; score: number; declare: boolean } {
  let best = { card: hand.find((c) => c !== banned) ?? hand[0], score: Infinity, declare: false };
  const tried = new Set<number>();
  for (const c of hand) {
    if (c === banned) continue;
    // two copies of the same card leave the same hand
    const ident = c >= 104 ? 104 : c % 52;
    if (tried.has(ident)) continue;
    tried.add(ident);
    const rest = hand.filter((x) => x !== c);
    let sc = handScore(rest, wr);
    let declare = false;
    if (sc <= -1000) {
      declare = rest.length === 13 && bestMelds(rest, wr).valid;
      if (!declare) sc = 0;
    }
    // ties: throw the higher card, never a joker
    const tie = cardPoints(c, wr) * -0.01 + (isJoker(c, wr) ? 50 : 0);
    if (sc + tie < best.score) best = { card: c, score: sc + tie, declare };
  }
  return best;
}

function rummyBot(v: RummyView, rng: Rng): RummyAction {
  const wr = v.wildRank;
  if (v.can.drawClosed || v.can.drawOpen) {
    const now = handScore(v.hand, wr);
    // very poor opening hand: sometimes walk away cheaply, but never as the last opponent: a deal must not end before everyone has played
    if (v.can.drop && v.seats.filter((p) => p.status === 'in').length > 2 && v.dropCost <= FIRST_DROP * 1.25 && now >= 100 && !v.hand.some((c) => isJoker(c, wr)) && rng.int(4) === 0 && !(v.limit && v.totals[v.seat] + v.dropCost >= v.limit)) {
      return { t: 'drop' };
    }
    if (v.can.drawOpen && v.openTop !== null) {
      const o = v.openTop;
      if (isJoker(o, wr)) return { t: 'draw', from: 'open' };
      const withOpen = bestDiscard([...v.hand, o], wr, o);
      if (withOpen.declare || !v.can.drawClosed) return { t: 'draw', from: 'open' };
      // take it only when it lands in a meld and the hand gets clearly better
      if (withOpen.score < now - 3) {
        const after = bestMelds([...v.hand, o].filter((c) => c !== withOpen.card), wr);
        if (after.groups.some((g) => g.includes(o))) return { t: 'draw', from: 'open' };
      }
    }
    return { t: 'draw', from: 'closed' };
  }
  if (v.can.discard) {
    const b = bestDiscard(v.hand, wr, v.tookOpen);
    return b.declare ? { t: 'declare', card: b.card } : { t: 'discard', card: b.card };
  }
  if (v.can.drop) return { t: 'drop' };
  return { t: 'draw', from: 'closed' };
}
