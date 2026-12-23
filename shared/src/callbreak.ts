import { type Card, SPADES, rankOf, suitOf } from './cards';

/**
 * Callbreak rules engine. Pure functions over a plain state object, so the server
 * runs it authoritatively and tests can drive it directly.
 *
 * Rules used (common Indian / Nepali Callbreak):
 *  - 4 players, 13 cards each, spades are always trump.
 *  - Every player bids 1..8 tricks, starting left of the dealer.
 *  - Must follow the led suit. If you can, you must beat the card that is winning.
 *  - If you have none of the led suit you must play a spade, and beat the highest spade if you can.
 *  - Only when you have neither may you throw any card.
 *  - Made the bid: bid + 0.1 per extra trick. Missed: minus the bid.
 *  - Cards are dealt again if any hand has no spade.
 */

export interface CallbreakConfig {
  rounds: number;
  minBid: number;
  maxBid: number;
}

export const DEFAULT_CONFIG: CallbreakConfig = { rounds: 5, minBid: 1, maxBid: 8 };

export type Phase = 'bidding' | 'playing' | 'trickEnd' | 'roundEnd' | 'gameEnd';

export interface TrickCard { seat: number; card: Card }

export interface RoundResult {
  bids: number[];
  won: number[];
  /** score in tenths: 32 means 3.2 */
  points10: number[];
}

export interface CallbreakState {
  cfg: CallbreakConfig;
  round: number; // 1-based
  dealer: number;
  phase: Phase;
  turn: number;
  hands: Card[][];
  bids: (number | null)[];
  won: number[];
  trick: TrickCard[];
  leader: number;
  trickNo: number; // 0..12
  lastTrick: { cards: TrickCard[]; winner: number } | null;
  history: RoundResult[];
  totals10: number[];
  /** every card played this round, public knowledge */
  played: Card[];
}

export const next = (seat: number): number => (seat + 1) % 4;

export function newGame(cfg: CallbreakConfig = DEFAULT_CONFIG, dealer = 0): CallbreakState {
  return {
    cfg, round: 0, dealer: (dealer + 3) % 4, phase: 'roundEnd', turn: 0,
    hands: [[], [], [], []], bids: [null, null, null, null], won: [0, 0, 0, 0],
    trick: [], leader: 0, trickNo: 0, lastTrick: null, history: [], totals10: [0, 0, 0, 0], played: [],
  };
}

/** True when this deal must be thrown in (a hand without any spade). */
/**
 * A deal is thrown in and shuffled again when any hand has no spade, or no picture card or Ace
 * (no Jack, Queen, King or Ace). The same rule applies to every seat.
 */
export function needsRedeal(hands: Card[][]): boolean {
  return hands.some((h) => !h.some((c) => suitOf(c) === SPADES) || !h.some((c) => rankOf(c) >= 11));
}

export function splitDeck(deck: Card[]): Card[][] {
  return [0, 1, 2, 3].map((s) => deck.slice(s * 13, s * 13 + 13));
}

/** Starts the next round with an already shuffled deck (the server shuffles securely). */
export function startRound(st: CallbreakState, deck: Card[]): void {
  if (st.phase !== 'roundEnd') throw new Error('round in progress');
  if (deck.length !== 52 || new Set(deck).size !== 52) throw new Error('bad deck');
  st.round += 1;
  st.dealer = next(st.dealer);
  st.hands = splitDeck(deck);
  st.bids = [null, null, null, null];
  st.won = [0, 0, 0, 0];
  st.trick = [];
  st.trickNo = 0;
  st.lastTrick = null;
  st.played = [];
  st.turn = next(st.dealer);
  st.leader = st.turn;
  st.phase = 'bidding';
}

export function placeBid(st: CallbreakState, seat: number, bid: number): string | null {
  if (st.phase !== 'bidding') return 'not bidding';
  if (seat !== st.turn) return 'not your turn';
  if (!Number.isInteger(bid) || bid < st.cfg.minBid || bid > st.cfg.maxBid) return 'bad bid';
  st.bids[seat] = bid;
  st.turn = next(seat);
  if (st.bids.every((b) => b !== null)) {
    st.phase = 'playing';
    st.turn = st.leader;
  }
  return null;
}

/** Index in trick of the card currently winning it. */
export function winningIndex(trick: TrickCard[]): number {
  let best = 0;
  for (let i = 1; i < trick.length; i++) if (beats(trick[i].card, trick[best].card, suitOf(trick[0].card))) best = i;
  return best;
}

function beats(a: Card, b: Card, led: number): boolean {
  const sa = suitOf(a), sb = suitOf(b);
  if (sa === sb) return rankOf(a) > rankOf(b);
  if (sa === SPADES) return true;
  if (sb === SPADES) return false;
  return sa === led && sb !== led;
}

export function legalCards(hand: Card[], trick: TrickCard[]): Card[] {
  if (trick.length === 0) return [...hand];
  const led = suitOf(trick[0].card);
  const win = trick[winningIndex(trick)].card;
  const sameSuit = hand.filter((c) => suitOf(c) === led);
  if (sameSuit.length) {
    // if the trick is still won by the led suit, beat it when possible
    if (suitOf(win) === led) {
      const higher = sameSuit.filter((c) => rankOf(c) > rankOf(win));
      if (higher.length) return higher;
    }
    return sameSuit;
  }
  const spades = hand.filter((c) => suitOf(c) === SPADES);
  if (spades.length) {
    if (suitOf(win) === SPADES) {
      const higher = spades.filter((c) => rankOf(c) > rankOf(win));
      if (higher.length) return higher;
      // cannot overtrump: rules let you play any card, but common play keeps you on spades
      return [...hand];
    }
    return spades;
  }
  return [...hand];
}

export interface PlayOutcome {
  trickWinner?: number;
  roundOver?: boolean;
  gameOver?: boolean;
}

export function playCard(st: CallbreakState, seat: number, card: Card): string | PlayOutcome {
  if (st.phase !== 'playing') return 'not playing';
  if (seat !== st.turn) return 'not your turn';
  const hand = st.hands[seat];
  if (!hand.includes(card)) return 'card not in hand';
  if (!legalCards(hand, st.trick).includes(card)) return 'illegal card';
  hand.splice(hand.indexOf(card), 1);
  st.trick.push({ seat, card });
  st.played.push(card);
  if (st.trick.length < 4) {
    st.turn = next(seat);
    return {};
  }
  const winner = st.trick[winningIndex(st.trick)].seat;
  st.won[winner] += 1;
  st.lastTrick = { cards: st.trick, winner };
  st.trickNo += 1;
  st.phase = 'trickEnd';
  st.turn = winner;
  const out: PlayOutcome = { trickWinner: winner };
  if (st.trickNo === 13) {
    const points10 = st.bids.map((b, i) => roundPoints10(b as number, st.won[i]));
    st.history.push({ bids: st.bids.map((b) => b as number), won: [...st.won], points10 });
    st.totals10 = st.totals10.map((t, i) => t + points10[i]);
    out.roundOver = true;
    st.phase = st.round >= st.cfg.rounds ? 'gameEnd' : 'roundEnd';
    out.gameOver = st.phase === 'gameEnd';
  }
  return out;
}

/** After a trick has been shown, clear the table so the winner leads. */
export function nextTrick(st: CallbreakState): void {
  if (st.phase !== 'trickEnd') return;
  st.trick = [];
  st.leader = st.turn;
  st.phase = 'playing';
}

export function roundPoints10(bid: number, won: number): number {
  return won >= bid ? bid * 10 + (won - bid) : -bid * 10;
}

export const fmtPoints = (p10: number): string => (p10 / 10).toFixed(1);

/**
 * Final order of seats, best first. Ties go to more bids made, then more tricks in total,
 * then the seat that bid first in round 1 (so it is always decided).
 */
export function standings(st: CallbreakState): number[] {
  const made = [0, 1, 2, 3].map((s) => st.history.filter((r) => r.won[s] >= r.bids[s]).length);
  const tricks = [0, 1, 2, 3].map((s) => st.history.reduce((a, r) => a + r.won[s], 0));
  return [0, 1, 2, 3].sort((a, b) =>
    (st.totals10[b] - st.totals10[a]) || (made[b] - made[a]) || (tricks[b] - tricks[a]) || (a - b));
}
