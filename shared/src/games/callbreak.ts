import { GATE_MS } from '../pace';
import { fullDeck, type Card } from '../cards';
import {
  DEFAULT_CONFIG, legalCards, needsRedeal, newGame, nextTrick, placeBid, playCard, splitDeck, standings, startRound,
  type CallbreakState, type RoundResult, type TrickCard,
} from '../callbreak';
import { botBid, botPlay } from '../bot';
import { shuffled, type GameModule } from './types';

/** Callbreak as a game module (rules engine in ../callbreak.ts). */

export interface CBState { g: CallbreakState; redeals: number[]; pause: 'deal' | 'trick' | 'round' | null }

export type CBAction = { t: 'bid'; n: number } | { t: 'play'; card: Card } | { t: 'redeal' };

export interface CBView {
  game: 'callbreak';
  seat: number;
  round: number;
  rounds: number;
  dealer: number;
  phase: CallbreakState['phase'];
  turn: number;
  bids: (number | null)[];
  won: number[];
  trick: TrickCard[];
  lastTrick: { cards: TrickCard[]; winner: number } | null;
  history: RoundResult[];
  totals10: number[];
  hand: Card[];
  legal: Card[];
  counts: number[];
  played: Card[];
  /** redeals this seat may still ask for this round (the server allows it only when every other seat is a bot) */
  redealsLeft: number;
  canAskRedeal: boolean;
}

const REDEALS_PER_ROUND = 1;

function deal(s: CBState, rng: { int(n: number): number }) {
  let deck = shuffled(fullDeck(), rng);
  while (needsRedeal(splitDeck(deck))) deck = shuffled(fullDeck(), rng);
  s.g.trick = [];
  startRound(s.g, deck);
  s.redeals = [0, 0, 0, 0];
}

export const callbreak: GameModule<CBState, CBAction, CBView> = {
  id: 'callbreak',
  name: 'Callbreak',
  seatOptions: [4],
  payout: 'placement',
  minutes: 8,

  init(opts, rng) {
    const s: CBState = { g: newGame({ ...DEFAULT_CONFIG, rounds: opts.rounds ?? 5 }, rng.int(4)), redeals: [0, 0, 0, 0], pause: null };
    deal(s, rng);
    s.pause = 'deal';
    return s;
  },

  step(s) {
    if (s.pause === 'deal') return { t: 'pause', ms: 1800 };
    if (s.pause === 'trick') return { t: 'pause', ms: 2700, look: true };
    if (s.pause === 'round') return { t: 'pause', ms: GATE_MS, gate: true };
    if (s.g.phase === 'gameEnd') return { t: 'over' };
    return { t: 'turn', seat: s.g.turn, ms: 30_000 };
  },

  act(s, seat, a, rng) {
    if (s.pause) return 'wait';
    const g = s.g;
    if (a?.t === 'redeal') {
      if (g.phase !== 'bidding' || g.turn !== seat || g.bids[seat] !== null) return 'You can only ask for new cards before your bid';
      if (s.redeals[seat] >= REDEALS_PER_ROUND) return 'No more redeals this round';
      const used = s.redeals[seat] + 1;
      // a fresh deal for this round, same dealer
      g.phase = 'roundEnd';
      g.round -= 1;
      g.dealer = (g.dealer + 3) % 4;
      deal(s, rng);
      s.redeals[seat] = used;
      s.pause = 'deal';
      return { k: 'redeal', seat, round: g.round };
    }
    if (a?.t === 'bid') {
      const err = placeBid(g, seat, a.n);
      return err ?? { k: 'bid', seat, bid: a.n };
    }
    if (a?.t === 'play') {
      const r = playCard(g, seat, a.card);
      if (typeof r === 'string') return r;
      if (r.trickWinner !== undefined) s.pause = r.roundOver ? 'round' : 'trick';
      return { k: 'play', seat, card: a.card, trickWinner: r.trickWinner, roundOver: !!r.roundOver };
    }
    return 'bad action';
  },

  advance(s, rng) {
    const p = s.pause;
    s.pause = null;
    if (p === 'deal') return { k: 'turn' };
    if (p === 'trick') {
      const w = s.g.lastTrick?.winner ?? 0;
      nextTrick(s.g);
      return { k: 'trick', winner: w };
    }
    if (p === 'round') {
      if (s.g.phase === 'gameEnd') return { k: 'end' };
      deal(s, rng);
      s.pause = 'deal';
      return { k: 'deal', round: s.g.round };
    }
    return { k: 'sync' };
  },

  view(s, seat) {
    const g = s.g;
    const mine = seat >= 0 ? g.hands[seat] : [];
    return {
      game: 'callbreak', seat, round: g.round, rounds: g.cfg.rounds, dealer: g.dealer, phase: g.phase, turn: g.turn,
      bids: [...g.bids], won: [...g.won], trick: s.pause === 'round' ? g.lastTrick?.cards ?? [] : [...g.trick], lastTrick: g.lastTrick,
      history: [...g.history], totals10: [...g.totals10], hand: [...mine],
      legal: seat >= 0 && g.turn === seat && g.phase === 'playing' && !s.pause ? legalCards(mine, g.trick) : [],
      counts: g.hands.map((h) => h.length), played: [...g.played],
      redealsLeft: seat >= 0 ? REDEALS_PER_ROUND - (s.redeals[seat] ?? 0) : 0,
      canAskRedeal: seat >= 0 && !s.pause && g.phase === 'bidding' && g.turn === seat && g.bids[seat] === null && (s.redeals[seat] ?? 0) < REDEALS_PER_ROUND,
    };
  },

  bot(v, rng) {
    if (v.phase === 'bidding') return { t: 'bid', n: botBid(v.hand, 1, 8, () => rng.int(1000) / 1000) };
    return { t: 'play', card: botPlay({ seat: v.seat, hand: v.hand, trick: v.trick, bids: v.bids, won: v.won, played: v.played, minBid: 1, maxBid: 8 }) };
  },

  result(s) {
    return { order: standings(s.g) };
  },
};
