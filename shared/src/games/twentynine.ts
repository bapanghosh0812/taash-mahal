import { GATE_MS } from '../pace';
import { type Card, type Suit, makeCard, rankOf, suitOf } from '../cards';
import { STEADY, shuffled, type GameModule, type Rng } from './types';

/**
 * 29 (Twenty-Nine), the Indian partnership trick-taking game.
 *
 * Rules used:
 *  - 4 players, seats 0 & 2 vs 1 & 3. 32 cards: J 9 A 10 K Q 8 7 of each suit (that is also the
 *    trick order, high to low). Card points: J 3, 9 2, A 1, 10 1 (28 in the deck), and the team that
 *    wins the last trick of a deal gets 1 more point, so 29 points are won in every deal.
 *  - 4 cards each, then bidding from the dealer's left: bid higher than the current bid (16..28) or
 *    pass; a passed player is out. Ends when three have passed after a bid (or someone bids 28).
 *    If all four pass, the dealer's left is forced to bid 16.
 *  - The bidder secretly picks a trump suit, or says "seventh card": then the suit of the third card of
 *    their second four becomes trump, and that card lies face down, unknown even to them, until trump is
 *    opened (at the latest before the last trick). Then 4 more cards each. Dealer's left leads.
 *  - Must follow suit. A player who cannot follow may ask for trump to be revealed while it is
 *    hidden, and must then play a trump if they hold one. Until the reveal no card counts as a trump.
 *    Once revealed, trumps count (including trumps already lying in the current trick).
 *  - Pair (K+Q of trump), after the reveal, once per deal, only when the declarer's team has won a
 *    trick: bidder's team -> target -4 (min 16), other team -> target +4 (max 28).
 *  - After the second deal the deal is cancelled and the same dealer deals again (bidding starts over)
 *    if BOTH opponents of the bidder hold no card of the trump suit, or if any player holds no point
 *    card at all (no Jack, 9, Ace or 10).
 *  - Then, from the dealer's left, each player may declare Single, Double (only the bidder's opponents)
 *    or pass. After a Double the bidder may Redouble. Double x2 and Redouble x4 the game points of the deal.
 *  - Single: the declarer plays alone against both opponents, the partner sits out, there is no trump,
 *    the declarer leads and must win all 8 tricks: +3 to the declarer's team, else -3 (the deal stops
 *    at the first lost trick). The opponents' score does not change and the bid does not count.
 *  - Scoring (bidding team): target reached +1; all 8 tricks +2 (and the other team -2); short of the
 *    target but at least half of it -1; less than half -2; a team that takes no trick at all gets -2.
 *    The match goes on deal after deal until a team reaches +6 or falls to -6. `opts.rounds` can cap the
 *    number of deals (0 or unset: no cap); at the cap the higher total wins (tie: more card points).
 */

/** time each player has for a bid, a trump choice or a card */
export const TURN_MS = 30_000;

export interface TrickCard { seat: number; card: Card }

export interface DealResult {
  deal: number;
  bidder: number;
  bid: number;
  target: number;
  trump: Suit;
  points: [number, number];
  made: boolean;
  /** game points of both teams after this deal */
  gamePoints: [number, number];
  /** how the deal was scored */
  kind?: DealKind;
  /** game points each team got or lost in this deal */
  change?: [number, number];
  /** 1 normal, 2 doubled, 4 redoubled */
  mult?: number;
  /** seat that played single, if any */
  single?: number | null;
  tricksWon?: [number, number];
}

export type DealKind = 'made' | 'allTricks' | 'allTricksLost' | 'short' | 'underHalf' | 'singleWon' | 'singleLost';

export type TwentyNinePhase = 'bidding' | 'trump' | 'declare' | 'playing' | 'dealEnd' | 'over';

export interface TwentyNineState {
  /** game points that win the match: 6, or 3 in a quick match */
  goal: number;
  rounds: number;
  deal: number; // 1-based
  dealer: number;
  phase: TwentyNinePhase;
  turn: number;
  hands: Card[][];
  /** cards for the second half of the deal (hidden) */
  rest: Card[];
  /** the bidder's seventh card while it lies face down as trump */
  seventh?: Card | null;
  /** trump of this deal was left to the seventh card */
  bySeventh?: boolean;
  bid: number | null;
  bidder: number | null;
  bids: (number | null)[];
  passed: boolean[];
  target: number;
  trump: Suit | null;
  trumpRevealed: boolean;
  revealedBy: number | null;
  revealTrick: number | null;
  /** the seat that asked for the reveal and must play a trump in this trick (if it has one) */
  mustTrump: number | null;
  pair: { seat: number; delta: number } | null;
  leader: number;
  trick: TrickCard[];
  lastTrick: { cards: TrickCard[]; winner: number; points: number } | null;
  tricks: number; // completed this deal
  played: Card[];
  tricksWon: [number, number];
  points: [number, number];
  gamePoints: [number, number];
  matchPoints: [number, number];
  history: DealResult[];
  winnerTeam: 0 | 1 | null;
  pause: 'deal' | 'deal2' | 'trick' | 'dealEnd' | 'void' | null;
  /** new cards each seat has asked for this deal */
  redeals?: number[];
  /** seat playing single this deal */
  single?: number | null;
  /** 0 none, 1 doubled, 2 redoubled */
  doubled?: 0 | 1 | 2;
  doubledBy?: number | null;
  /** seats that already spoke in the Single / Double round */
  spoke?: boolean[];
}

export type TwentyNineAction =
  | { t: 'bid'; n: number }
  | { t: 'pass' }
  | { t: 'trump'; suit: Suit }
  | { t: 'trump'; seventh: true }
  | { t: 'play'; card: Card }
  | { t: 'reveal' }
  | { t: 'pair' }
  | { t: 'redeal' }
  | { t: 'single' }
  | { t: 'double' }
  | { t: 'redouble' };

export interface TwentyNineView {
  game: 'twentynine';
  goal: number;
  seat: number;
  deal: number;
  rounds: number;
  dealer: number;
  phase: TwentyNinePhase;
  /** seat to act, -1 while a pause runs */
  turn: number;
  hand: Card[];
  counts: number[];
  /** the bidder's seventh card is lying face down as trump */
  seventh: boolean;
  /** trump was left to the seventh card (even the bidder does not know it until it opens) */
  bySeventh: boolean;
  bid: number | null;
  bidder: number | null;
  /** last bid of each seat this deal */
  bids: (number | null)[];
  passed: boolean[];
  target: number;
  /** shown only once revealed, to the bidder, or after the deal */
  trump: Suit | null;
  trumpSet: boolean;
  trumpRevealed: boolean;
  revealedBy: number | null;
  /** this seat asked for the reveal and must play a trump now if it has one */
  mustTrump: boolean;
  pair: { seat: number; delta: number } | null;
  leader: number;
  trick: TrickCard[];
  lastTrick: { cards: TrickCard[]; winner: number; points: number } | null;
  tricks: number;
  played: Card[];
  tricksWon: [number, number];
  points: [number, number];
  gamePoints: [number, number];
  matchPoints: [number, number];
  history: DealResult[];
  legal: Card[];
  can: {
    bid: boolean; minBid: number; maxBid: number; pass: boolean; trump: boolean; play: boolean; reveal: boolean; pair: boolean;
    /** Single / Double / Redouble round: pass means no declaration */
    single: boolean; double: boolean; redouble: boolean;
  };
  /** seat playing single, or null */
  single: number | null;
  /** the single player's partner, who sits out this deal */
  sittingOut: number | null;
  /** 0 none, 1 doubled, 2 redoubled */
  doubled: 0 | 1 | 2;
  doubledBy: number | null;
  /** new cards this seat may still ask for this deal (only before its first bid) */
  redealsLeft: number;
  canAskRedeal: boolean;
}

/** new cards a player may ask for in a deal, before their first bid (the server allows it only with computer players) */
export const REDEALS_PER_DEAL = 1;
export const MIN_BID = 16;
/** points for winning the last trick of a deal */
export const LAST_TRICK_BONUS = 1;
/** every deal hands out the 28 card points plus the last-trick point */
export const DEAL_POINTS = 28 + LAST_TRICK_BONUS;
export const MAX_BID = 28;
export const WIN_GP = 6;
/** game points for a single, won or lost */
export const SINGLE_GP = 3;
/** game points for taking all 8 tricks (and lost by a team that takes none) */
export const ALL_TRICKS_GP = 2;
/** trick order, high to low */
export const RANKS29 = [11, 9, 14, 10, 13, 12, 8, 7];
const POWER: Record<number, number> = { 11: 7, 9: 6, 14: 5, 10: 4, 13: 3, 12: 2, 8: 1, 7: 0 };
const POINTS: Record<number, number> = { 11: 3, 9: 2, 14: 1, 10: 1 };

export const power29 = (c: Card): number => POWER[rankOf(c)] ?? -1;
export const points29 = (c: Card): number => POINTS[rankOf(c)] ?? 0;
export const team = (seat: number): 0 | 1 => (seat % 2) as 0 | 1;
export const is29Card = (c: unknown): c is Card => Number.isInteger(c) && (c as number) >= 0 && (c as number) < 52 && POWER[rankOf(c as number)] !== undefined;

export function deck29(): Card[] {
  const d: Card[] = [];
  for (let s = 0; s < 4; s++) for (const r of RANKS29) d.push(makeCard(s as Suit, r));
  return d;
}

/** Seat that wins the trick. `trump` is the suit that counts as trump right now (null before the reveal). */
export function trickWinner(trick: TrickCard[], trump: Suit | null): number {
  const led = suitOf(trick[0].card);
  let best = trick[0];
  for (const t of trick.slice(1)) {
    const s = suitOf(t.card);
    const bs = suitOf(best.card);
    const isT = trump !== null && s === trump;
    const bestT = trump !== null && bs === trump;
    if (isT && !bestT) best = t;
    else if (isT && bestT) { if (power29(t.card) > power29(best.card)) best = t; }
    else if (!isT && !bestT && s === led && power29(t.card) > power29(best.card)) best = t;
  }
  return best.seat;
}

const sumPoints = (cards: Card[]) => cards.reduce((n, c) => n + points29(c), 0);
const effTrump = (s: TwentyNineState): Suit | null => (s.single == null && s.trumpRevealed ? s.trump : null);
/** next seat to play; the single player's partner sits out */
const nextSeat = (s: TwentyNineState, seat: number): number => {
  const n = (seat + 1) % 4;
  return s.single != null && n === (s.single + 2) % 4 ? (n + 1) % 4 : n;
};
const trickSize = (s: TwentyNineState) => (s.single != null ? 3 : 4);
const sortHand29 = (h: Card[]) => [...h].sort((a, b) => (suitOf(a) - suitOf(b)) || (power29(b) - power29(a)));

/** Cards this seat may play now. */
export function legalFor(s: TwentyNineState, seat: number): Card[] {
  if (s.phase !== 'playing' || s.pause || s.turn !== seat || seat < 0) return [];
  const hand = s.hands[seat];
  if (s.trick.length === 0) return [...hand];
  const led = suitOf(s.trick[0].card);
  const follow = hand.filter((c) => suitOf(c) === led);
  if (follow.length) return follow;
  if (s.mustTrump === seat && s.trump !== null && s.single == null) {
    const tr = hand.filter((c) => suitOf(c) === s.trump);
    if (tr.length) return tr;
  }
  return [...hand];
}

function canReveal(s: TwentyNineState, seat: number): boolean {
  if (s.phase !== 'playing' || s.pause || s.turn !== seat || s.trumpRevealed || s.trump === null || s.single != null) return false;
  if (s.trick.length === 0) return false;
  const led = suitOf(s.trick[0].card);
  return !s.hands[seat].some((c) => suitOf(c) === led);
}

function canPair(s: TwentyNineState, seat: number): boolean {
  if (s.phase !== 'playing' || s.pause || s.turn !== seat || !s.trumpRevealed || s.trump === null || s.pair || s.single != null) return false;
  if (s.tricksWon[team(seat)] < 1) return false;
  const h = s.hands[seat];
  return h.includes(makeCard(s.trump, 13)) && h.includes(makeCard(s.trump, 12));
}

function startDeal(s: TwentyNineState, rng: Rng) {
  const deck = shuffled(deck29(), rng);
  s.hands = [0, 1, 2, 3].map((i) => sortHand29(deck.slice(i * 4, i * 4 + 4)));
  s.rest = deck.slice(16);
  s.phase = 'bidding';
  s.turn = (s.dealer + 1) % 4;
  s.bid = null;
  s.bidder = null;
  s.bids = [null, null, null, null];
  s.passed = [false, false, false, false];
  s.target = MIN_BID;
  s.trump = null;
  s.seventh = null;
  s.bySeventh = false;
  s.trumpRevealed = false;
  s.revealedBy = null;
  s.revealTrick = null;
  s.mustTrump = null;
  s.pair = null;
  s.leader = (s.dealer + 1) % 4;
  s.trick = [];
  s.lastTrick = null;
  s.tricks = 0;
  s.played = [];
  s.tricksWon = [0, 0];
  s.points = [0, 0];
  s.single = null;
  s.doubled = 0;
  s.doubledBy = null;
  s.spoke = [false, false, false, false];
  s.pause = 'deal';
}

/** The seventh card comes back to the bidder's hand. */
function takeSeventh(s: TwentyNineState): Card | null {
  const c = s.seventh ?? null;
  if (c === null || s.bidder === null) return null;
  s.hands[s.bidder] = sortHand29([...s.hands[s.bidder], c]);
  s.seventh = null;
  return c;
}

function startPlay(s: TwentyNineState) {
  if (s.single != null) takeSeventh(s); // no trump in a Single
  s.phase = 'playing';
  s.leader = s.single != null ? s.single : (s.dealer + 1) % 4;
  s.turn = s.leader;
}

/** next seat that has not spoken in the Single / Double round, or -1 */
function nextSpeaker(s: TwentyNineState, from: number): number {
  for (let i = 1; i <= 4; i++) {
    const p = (from + i) % 4;
    if (!s.spoke![p]) return p;
  }
  return -1;
}

function endBidding(s: TwentyNineState) {
  s.phase = 'trump';
  s.target = s.bid!;
  s.turn = s.bidder!;
}

function nextBidder(s: TwentyNineState, from: number): number {
  for (let i = 1; i <= 4; i++) {
    const p = (from + i) % 4;
    if (!s.passed[p]) return p;
  }
  return from;
}

function finishDeal(s: TwentyNineState) {
  const bt = team(s.bidder!);
  const dt = (1 - bt) as 0 | 1;
  const change: [number, number] = [0, 0];
  let kind: DealKind;
  let made: boolean;
  let mult = 1;
  if (s.single != null) {
    const st = team(s.single);
    made = s.tricksWon[st] === 8;
    kind = made ? 'singleWon' : 'singleLost';
    change[st] = made ? SINGLE_GP : -SINGLE_GP;
  } else {
    mult = s.doubled === 2 ? 4 : s.doubled === 1 ? 2 : 1;
    made = s.points[bt] >= s.target;
    if (s.tricksWon[bt] === 8) { kind = 'allTricks'; change[bt] = ALL_TRICKS_GP; change[dt] = -ALL_TRICKS_GP; }
    else if (s.tricksWon[dt] === 8) { kind = 'allTricksLost'; change[bt] = -ALL_TRICKS_GP; change[dt] = ALL_TRICKS_GP; }
    else if (made) { kind = 'made'; change[bt] = 1; }
    else if (s.points[bt] < Math.ceil(s.target / 2)) { kind = 'underHalf'; change[bt] = -2; }
    else { kind = 'short'; change[bt] = -1; }
    change[0] *= mult;
    change[1] *= mult;
  }
  s.gamePoints[0] += change[0];
  s.gamePoints[1] += change[1];
  s.matchPoints[0] += s.points[0];
  s.matchPoints[1] += s.points[1];
  s.history.push({
    deal: s.deal, bidder: s.bidder!, bid: s.bid!, target: s.target, trump: s.trump!,
    points: [s.points[0], s.points[1]], made, gamePoints: [s.gamePoints[0], s.gamePoints[1]],
    kind, change, mult, single: s.single ?? null, tricksWon: [s.tricksWon[0], s.tricksWon[1]],
  });
  s.phase = 'dealEnd';
  s.pause = 'dealEnd';
  const [a, b] = s.gamePoints;
  const zeroWins = a >= s.goal || b <= -s.goal;
  const oneWins = b >= s.goal || a <= -s.goal;
  if (zeroWins && !oneWins) s.winnerTeam = 0;
  else if (oneWins && !zeroWins) s.winnerTeam = 1;
  else if (zeroWins && oneWins) s.winnerTeam = a >= b ? 0 : 1;
  else if (s.rounds > 0 && s.deal >= s.rounds) {
    if (a !== b) s.winnerTeam = a > b ? 0 : 1;
    else if (s.matchPoints[0] !== s.matchPoints[1]) s.winnerTeam = s.matchPoints[0] > s.matchPoints[1] ? 0 : 1;
    else s.winnerTeam = change[0] >= change[1] ? 0 : 1; // still level: the team that did better in the last deal
  }
  return { made, kind, change, mult };
}

export const twentynine: GameModule<TwentyNineState, TwentyNineAction, TwentyNineView> = {
  id: 'twentynine',
  name: '29',
  seatOptions: [4],
  payout: 'team',
  minutes: 60,

  init(opts, rng) {
    const s = {
      goal: opts.variant === 'three' ? 3 : WIN_GP,
      rounds: Math.max(0, Math.floor(opts.rounds ?? 0)), deal: 1, dealer: rng.int(4), phase: 'bidding', turn: 0,
      hands: [[], [], [], []], rest: [], bid: null, bidder: null, bids: [null, null, null, null], passed: [false, false, false, false],
      target: MIN_BID, trump: null, trumpRevealed: false, revealedBy: null, revealTrick: null, mustTrump: null, pair: null,
      leader: 0, trick: [], lastTrick: null, tricks: 0, played: [], tricksWon: [0, 0], points: [0, 0],
      gamePoints: [0, 0], matchPoints: [0, 0], history: [], winnerTeam: null, pause: null,
    } as TwentyNineState;
    startDeal(s, rng);
    return s;
  },

  step(s) {
    if (s.pause === 'deal') return { t: 'pause', ms: 1800 };
    if (s.pause === 'deal2') return { t: 'pause', ms: 1700 };
    if (s.pause === 'trick') return { t: 'pause', ms: 2700, look: true };
    if (s.pause === 'dealEnd') return { t: 'pause', ms: GATE_MS, gate: true };
    if (s.pause === 'void') return { t: 'pause', ms: 9000, gate: true };
    if (s.phase === 'over') return { t: 'over' };
    return { t: 'turn', seat: s.turn, ms: TURN_MS };
  },

  act(s, seat, a, rng) {
    if (s.pause) return 'Please wait';
    if (s.phase === 'over' || s.phase === 'dealEnd') return 'The deal is over';
    if (seat !== s.turn) return 'Not your turn';
    if (!a || typeof a !== 'object') return 'Bad action';

    if (a.t === 'redeal') {
      const used = s.redeals ?? [0, 0, 0, 0];
      if (s.phase !== 'bidding' || s.bids[seat] !== null || s.passed[seat]) return 'You can only ask for new cards before your first bid';
      if (used[seat] >= REDEALS_PER_DEAL) return 'No more new cards this deal';
      used[seat] += 1;
      startDeal(s, rng);
      s.redeals = used;
      return { k: 'redeal', seat, deal: s.deal, dealer: s.dealer, asked: true };
    }

    if ((a.t === 'bid' || a.t === 'pass') && s.phase !== 'declare') {
      if (s.phase !== 'bidding') return 'Bidding is over';
      if (a.t === 'bid') {
        const n = a.n;
        if (!Number.isInteger(n) || n < MIN_BID || n > MAX_BID) return `Bid must be ${MIN_BID} to ${MAX_BID}`;
        if (s.bid !== null && n <= s.bid) return `Bid must be higher than ${s.bid}`;
        s.bid = n;
        s.bidder = seat;
        s.bids[seat] = n;
        const others = s.passed.filter((p, i) => p && i !== seat).length;
        const done = n === MAX_BID || others === 3;
        if (done) endBidding(s);
        else s.turn = nextBidder(s, seat);
        return { k: 'bid', seat, bid: n, done };
      }
      s.passed[seat] = true;
      const passes = s.passed.filter(Boolean).length;
      if (s.bid === null && passes === 4) {
        const forced = (s.dealer + 1) % 4;
        s.bid = MIN_BID;
        s.bidder = forced;
        s.bids[forced] = MIN_BID;
        endBidding(s);
        return { k: 'pass', seat, forced: true, bidder: forced, bid: MIN_BID, done: true };
      }
      if (s.bid !== null && passes >= 3) {
        endBidding(s);
        return { k: 'pass', seat, done: true, bidder: s.bidder, bid: s.bid };
      }
      s.turn = nextBidder(s, seat);
      return { k: 'pass', seat, done: false };
    }

    if (a.t === 'trump') {
      if (s.phase !== 'trump') return 'Not choosing trump now';
      if (seat !== s.bidder) return 'Only the bidder picks trump';
      const seventh = 'seventh' in a && a.seventh === true ? s.rest[seat * 4 + 2] : null;
      const pick = seventh === null && 'suit' in a ? a.suit : null;
      if (seventh === null && (!Number.isInteger(pick) || pick! < 0 || pick! > 3)) return 'Bad suit';
      s.trump = seventh === null ? pick! : suitOf(seventh);
      s.bySeventh = seventh !== null;
      for (let i = 0; i < 4; i++) s.hands[i] = sortHand29([...s.hands[i], ...s.rest.slice(i * 4, i * 4 + 4)]);
      s.rest = [];
      // the deal is cancelled (same dealer deals again) when BOTH opponents of the bidder hold no
      // card of the trump suit, or when any hand holds no point card at all (no Jack, 9, Ace or 10)
      const opps = [(seat + 1) % 4, (seat + 3) % 4];
      const oppsVoid = opps.every((i) => !s.hands[i].some((c) => suitOf(c) === s.trump));
      const noTrump = oppsVoid ? opps : [];
      const noPoints = [0, 1, 2, 3].filter((i) => !s.hands[i].some((c) => points29(c) > 0));
      if (noTrump.length || noPoints.length) {
        s.pause = 'void';
        // the deal is cancelled, so the suit is no longer a secret: say what happened
        return { k: 'trump', seat, voided: true, trump: s.trump, noTrump, noPoints };
      }
      if (seventh !== null) { s.seventh = seventh; s.hands[seat] = s.hands[seat].filter((c) => c !== seventh); }
      s.phase = 'declare';
      s.spoke = [false, false, false, false];
      s.turn = (s.dealer + 1) % 4;
      s.leader = s.turn;
      s.pause = 'deal2';
      // the suit stays secret: it is not in the event
      return { k: 'trump', seat, seventh: s.bySeventh };
    }

    if (s.phase === 'declare') {
      const spoke = s.spoke!;
      const bt = team(s.bidder!);
      if (a.t === 'single') {
        if (s.doubled) return 'Single can only be called before a Double';
        s.single = seat;
        startPlay(s);
        return { k: 'single', seat };
      }
      if (a.t === 'double') {
        if (team(seat) === bt) return 'Only the bidder\'s opponents can Double';
        if (s.doubled) return 'Already doubled';
        s.doubled = 1;
        s.doubledBy = seat;
        spoke[seat] = true;
        s.turn = s.bidder!;
        return { k: 'double', seat };
      }
      if (a.t === 'redouble') {
        if (s.doubled !== 1 || seat !== s.bidder) return 'Only the bidder can Redouble, after a Double';
        s.doubled = 2;
        startPlay(s);
        return { k: 'redouble', seat };
      }
      if (a.t === 'pass') {
        if (s.doubled === 1) {
          // the bidder declined to redouble
          startPlay(s);
          return { k: 'pass', seat, declare: true, done: true };
        }
        spoke[seat] = true;
        const n = nextSpeaker(s, seat);
        if (n < 0) {
          startPlay(s);
          return { k: 'pass', seat, declare: true, done: true };
        }
        s.turn = n;
        return { k: 'pass', seat, declare: true, done: false };
      }
      return 'Call Single, Double or pass';
    }

    if (s.phase !== 'playing') return 'Not playing now';

    if (a.t === 'reveal') {
      if (s.trumpRevealed) return 'Trump is already open';
      if (s.trick.length === 0) return 'You can ask for trump only when you cannot follow suit';
      if (!canReveal(s, seat)) return 'You can ask for trump only when you cannot follow suit';
      s.trumpRevealed = true;
      s.revealedBy = seat;
      s.revealTrick = s.tricks + 1;
      const card7 = takeSeventh(s);
      if (s.hands[seat].some((c) => suitOf(c) === s.trump)) s.mustTrump = seat;
      return { k: 'reveal', seat, suit: s.trump, ...(card7 === null ? {} : { seventh: card7 }) };
    }

    if (a.t === 'pair') {
      if (!s.trumpRevealed) return 'Trump must be open first';
      if (s.pair) return 'A pair was already declared this deal';
      if (s.tricksWon[team(seat)] < 1) return 'Your team must win a trick first';
      if (!canPair(s, seat)) return 'You need the King and Queen of trump';
      const bidderTeam = team(s.bidder!) === team(seat);
      const before = s.target;
      s.target = bidderTeam ? Math.max(MIN_BID, s.target - 4) : Math.min(MAX_BID, s.target + 4);
      s.pair = { seat, delta: s.target - before };
      return { k: 'pair', seat, target: s.target, delta: s.target - before };
    }

    if (a.t === 'play') {
      const card = a.card;
      if (!is29Card(card) || !s.hands[seat].includes(card)) return 'You do not have that card';
      if (!legalFor(s, seat).includes(card)) {
        if (s.mustTrump === seat) return 'You asked for trump, so you must play a trump';
        return 'You must follow suit';
      }
      s.hands[seat] = s.hands[seat].filter((c) => c !== card);
      s.trick.push({ seat, card });
      s.played.push(card);
      if (s.mustTrump === seat) s.mustTrump = null;
      if (s.trick.length < trickSize(s)) {
        s.turn = nextSeat(s, seat);
        return { k: 'play', seat, card };
      }
      const winner = trickWinner(s.trick, effTrump(s));
      const bonus = s.tricks === 7 ? LAST_TRICK_BONUS : 0;
      const pts = sumPoints(s.trick.map((t) => t.card)) + bonus;
      s.tricksWon[team(winner)] += 1;
      s.points[team(winner)] += pts;
      s.lastTrick = { cards: [...s.trick], winner, points: pts };
      s.tricks += 1;
      s.mustTrump = null;
      const singleLost = s.single != null && winner !== s.single;
      if (s.tricks >= 8 || singleLost) {
        const r = finishDeal(s);
        return {
          k: 'play', seat, card, trickWinner: winner, points: pts, lastTrickBonus: bonus, dealOver: true,
          made: r.made, kind: r.kind, change: r.change, mult: r.mult, trump: s.trump,
        };
      }
      s.pause = 'trick';
      return { k: 'play', seat, card, trickWinner: winner, points: pts };
    }

    return 'Bad action';
  },

  advance(s, rng) {
    const p = s.pause;
    s.pause = null;
    if (p === 'deal') return { k: 'turn', deal: s.deal };
    if (p === 'deal2') return { k: 'turn', dealt: true };
    if (p === 'void') {
      startDeal(s, rng);
      return { k: 'redeal', deal: s.deal, dealer: s.dealer };
    }
    if (p === 'trick') {
      const w = s.lastTrick?.winner ?? s.leader;
      s.trick = [];
      s.leader = w;
      s.turn = w;
      if (s.seventh != null && s.hands[s.bidder!].length === 0) {
        // only the seventh card is left with the bidder, so trump opens by itself
        s.trumpRevealed = true;
        s.revealedBy = s.bidder;
        s.revealTrick = s.tricks + 1;
        return { k: 'reveal', seat: s.bidder!, suit: s.trump, seventh: takeSeventh(s), auto: true, winner: w };
      }
      return { k: 'trick', winner: w };
    }
    if (p === 'dealEnd') {
      if (s.winnerTeam !== null) {
        s.phase = 'over';
        s.trick = [];
        return { k: 'end', winners: s.winnerTeam === 0 ? [0, 2] : [1, 3] };
      }
      s.deal += 1;
      s.dealer = (s.dealer + 1) % 4;
      s.redeals = [0, 0, 0, 0];
      startDeal(s, rng);
      return { k: 'deal', deal: s.deal, dealer: s.dealer };
    }
    return { k: 'sync' };
  },

  view(s, seat) {
    const mine = seat >= 0 && seat < 4 ? s.hands[seat] : [];
    const myTurn = seat >= 0 && !s.pause && s.turn === seat;
    const showTrump = s.trumpRevealed || (seat >= 0 && seat === s.bidder && !s.bySeventh) || s.phase === 'dealEnd' || s.phase === 'over';
    const minBid = s.bid === null ? MIN_BID : s.bid + 1;
    return {
      game: 'twentynine', goal: s.goal, seat, deal: s.deal, rounds: s.rounds, dealer: s.dealer, phase: s.phase,
      turn: s.pause || s.phase === 'over' ? -1 : s.turn,
      hand: [...mine], counts: s.hands.map((h, i) => h.length + (s.seventh != null && i === s.bidder ? 1 : 0)), seventh: s.seventh != null, bySeventh: !!s.bySeventh,
      bid: s.bid, bidder: s.bidder, bids: [...s.bids], passed: [...s.passed], target: s.target,
      trump: showTrump ? s.trump : null, trumpSet: s.trump !== null, trumpRevealed: s.trumpRevealed, revealedBy: s.revealedBy,
      mustTrump: seat >= 0 && s.mustTrump === seat, pair: s.pair ? { ...s.pair } : null,
      leader: s.leader, trick: s.trick.map((t) => ({ ...t })), lastTrick: s.lastTrick ? { ...s.lastTrick, cards: s.lastTrick.cards.map((t) => ({ ...t })) } : null,
      tricks: s.tricks, played: [...s.played], tricksWon: [s.tricksWon[0], s.tricksWon[1]], points: [s.points[0], s.points[1]],
      gamePoints: [s.gamePoints[0], s.gamePoints[1]], matchPoints: [s.matchPoints[0], s.matchPoints[1]],
      history: s.history.map((h) => ({ ...h })),
      legal: myTurn ? legalFor(s, seat) : [],
      can: {
        bid: myTurn && s.phase === 'bidding' && minBid <= MAX_BID,
        minBid, maxBid: MAX_BID,
        pass: myTurn && (s.phase === 'bidding' || s.phase === 'declare'),
        trump: myTurn && s.phase === 'trump' && s.bidder === seat,
        play: myTurn && s.phase === 'playing',
        reveal: myTurn && canReveal(s, seat),
        pair: myTurn && canPair(s, seat),
        single: myTurn && s.phase === 'declare' && !s.doubled,
        double: myTurn && s.phase === 'declare' && !s.doubled && s.bidder !== null && team(seat) !== team(s.bidder),
        redouble: myTurn && s.phase === 'declare' && s.doubled === 1 && seat === s.bidder,
      },
      single: s.single ?? null,
      sittingOut: s.single != null ? (s.single + 2) % 4 : null,
      doubled: s.doubled ?? 0,
      doubledBy: s.doubledBy ?? null,
      redealsLeft: seat >= 0 ? REDEALS_PER_DEAL - (s.redeals?.[seat] ?? 0) : 0,
      canAskRedeal: myTurn && s.phase === 'bidding' && s.bids[seat] === null && !s.passed[seat] && (s.redeals?.[seat] ?? 0) < REDEALS_PER_DEAL,
    };
  },

  bot(v, rng) {
    if (v.phase === 'bidding') return botBid(v, rng);
    if (v.phase === 'trump') {
      const b = bestSuit(v.hand);
      return b.len <= 1 && !b.hasJ && rng.int(3) === 0 ? { t: 'trump', seventh: true } : { t: 'trump', suit: b.suit };
    }
    if (v.phase === 'declare') return botDeclare(v);
    return botPlay(v);
  },

  result(s) {
    const w = s.winnerTeam ?? (s.gamePoints[0] >= s.gamePoints[1] ? 0 : 1);
    const winners = w === 0 ? [0, 2] : [1, 3];
    const losers = w === 0 ? [1, 3] : [0, 2];
    return { order: [...winners, ...losers], winners };
  },
};

// ---------------------------------------------------------------- computer player

function bestSuit(hand: Card[]): { suit: Suit; len: number; hasJ: boolean; has9: boolean } {
  let best = { suit: 0 as Suit, len: 0, hasJ: false, has9: false, score: -1 };
  for (let su = 0; su < 4; su++) {
    const cs = hand.filter((c) => suitOf(c) === su);
    const score = cs.length * 10 + cs.reduce((n, c) => n + power29(c), 0);
    if (score > best.score) {
      best = { suit: su as Suit, len: cs.length, hasJ: cs.some((c) => rankOf(c) === 11), has9: cs.some((c) => rankOf(c) === 9), score };
    }
  }
  return best;
}

/** How high this 4-card hand is worth bidding. */
export function handEstimate(hand: Card[]): number {
  const b = bestSuit(hand);
  const hp = sumPoints(hand);
  const jacks = hand.filter((c) => rankOf(c) === 11).length;
  return 13 + hp * 0.5 + jacks * 0.7 + (b.len - 1) * 1 + (b.hasJ ? 1 : 0) + (b.has9 ? 0.5 : 0);
}

/** True when leading from the top of every suit wins all 8 tricks with no trump: in each suit the hand
 * holds the highest cards of that suit, in an unbroken run from the Jack down. */
export function sureSingle(hand: Card[]): boolean {
  if (hand.length !== 8) return false;
  for (let su = 0; su < 4; su++) {
    const mine = hand.filter((c) => suitOf(c) === su).map(rankOf);
    for (let i = 0; i < mine.length; i++) if (!mine.includes(RANKS29[i])) return false;
  }
  return true;
}

function botDeclare(v: TwentyNineView): TwentyNineAction {
  if (v.can.single && sureSingle(v.hand)) return { t: 'single' };
  const hp = sumPoints(v.hand);
  if (v.can.redouble) {
    const tr = v.trump !== null ? v.hand.filter((c) => suitOf(c) === v.trump).length : 0;
    if (tr >= 4 && hp >= 12) return { t: 'redouble' };
    return { t: 'pass' };
  }
  if (v.can.double) {
    const jacks = v.hand.filter((c) => rankOf(c) === 11).length;
    if (v.target >= 20 && hp >= 11 && jacks >= 2) return { t: 'double' };
  }
  return { t: 'pass' };
}

/** what the board suggests while the bidding is on; the same as the computer's own choice, without the luck */
export const adviseBid = (v: TwentyNineView): TwentyNineAction => botBid(v, STEADY);
function botBid(v: TwentyNineView, rng: Rng): TwentyNineAction {
  if (!v.can.bid) return { t: 'pass' };
  const est = Math.floor(handEstimate(v.hand) + rng.int(100) / 100);
  const partnerHigh = v.bidder !== null && v.bidder === (v.seat + 2) % 4;
  const need = v.can.minBid + (partnerHigh ? 1 : 0);
  if (est >= need && v.can.minBid <= MAX_BID) return { t: 'bid', n: v.can.minBid };
  return { t: 'pass' };
}

function botPlay(v: TwentyNineView): TwentyNineAction {
  const me = v.seat;
  const partner = (me + 2) % 4;
  const myTeam = team(me);
  const bidderTeam = v.bidder !== null ? team(v.bidder) : -1;
  const eff: Suit | null = v.trumpRevealed ? v.trump : null;
  const known: Suit | null = v.trump; // trump suit as far as this seat knows

  if (v.can.pair) {
    const useful = myTeam === bidderTeam ? v.target > MIN_BID : v.target < MAX_BID;
    if (useful) return { t: 'pair' };
  }

  const trick = v.trick;
  const trickPts = sumPoints(trick.map((t) => t.card));
  const winnerNow = trick.length ? trickWinner(trick, eff) : -1;
  const partnerWinning = winnerNow === partner;

  if (v.can.reveal && !partnerWinning) {
    if (me === v.bidder) {
      const haveTrump = known !== null && v.hand.some((c) => suitOf(c) === known);
      if (haveTrump && trickPts >= 1) return { t: 'reveal' };
    } else if (trickPts >= 2) {
      return { t: 'reveal' };
    }
  }

  const legal = v.legal.length ? v.legal : v.hand;
  const seen = new Set<Card>([...v.played, ...v.hand]);
  const isBoss = (c: Card) => {
    const su = suitOf(c);
    for (const r of RANKS29) {
      const x = makeCard(su, r);
      if (power29(x) <= power29(c)) break;
      if (!seen.has(x)) return false;
    }
    return true;
  };
  const isKnownTrump = (c: Card) => known !== null && suitOf(c) === known;
  const by = (cards: Card[], key: (c: Card) => number[]) =>
    [...cards].sort((a, b) => {
      const ka = key(a), kb = key(b);
      for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
      return a - b;
    })[0];
  const dump = () => by(legal, (c) => [points29(c), isKnownTrump(c) ? 1 : 0, power29(c)]);
  const play = (card: Card): TwentyNineAction => ({ t: 'play', card });

  // leading
  if (trick.length === 0) {
    if (eff !== null && myTeam === bidderTeam) {
      const myTrumps = legal.filter((c) => suitOf(c) === eff);
      const outTrumps = 8 - v.played.filter((c) => suitOf(c) === eff).length - myTrumps.length;
      const bossTrump = myTrumps.find(isBoss);
      if (bossTrump !== undefined && outTrumps > 0) return play(bossTrump);
    }
    const bosses = legal.filter((c) => isBoss(c) && (eff === null || suitOf(c) !== eff || myTeam === bidderTeam));
    if (bosses.length) return play(by(bosses, (c) => [-points29(c), -power29(c)]));
    const plain = legal.filter((c) => !isKnownTrump(c));
    return play(by(plain.length ? plain : legal, (c) => [points29(c), power29(c)]));
  }

  // following
  const last = trick.length === 3;
  if (partnerWinning) {
    const pCard = trick.find((t) => t.seat === partner)!.card;
    // partner's card holds if nobody is left to play, or only one opponent is left and it is a top card
    const safe = last || (trick.length === 2 && isBoss(pCard) && (eff === null || suitOf(pCard) === eff));
    if (safe) {
      const give = legal.filter((c) => !isKnownTrump(c) || legal.every(isKnownTrump));
      return play(by(give.length ? give : legal, (c) => [-points29(c), power29(c)]));
    }
    return play(dump());
  }
  const winners = legal.filter((c) => trickWinner([...trick, { seat: me, card: c }], eff) === me);
  if (winners.length) {
    if (last) return play(by(winners, (c) => [power29(c), -points29(c)]));
    const strong = winners.filter((c) => isBoss(c) || (eff !== null && suitOf(c) === eff));
    if (strong.length) return play(by(strong, (c) => [power29(c)]));
    if (trickPts >= 2) return play(by(winners, (c) => [-power29(c)]));
  }
  return play(dump());
}
