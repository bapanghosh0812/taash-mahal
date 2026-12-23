import { rankOf, suitOf, SPADES } from './cards';
import type { GameEvent, GameId } from './games/types';

/** Counters kept per seat during a match, for stats, missions and trophies. */
export interface SeatCounters {
  tricks: number;
  aceTricks: number;
  trumpTricks: number;
  bidsMade: number;
  bigBidsMade: number;
  eightsMade: number;
  sweeps: number;
  rounds: number;
  handsWon: number;
  captures: number;
}

export const newCounters = (): SeatCounters => ({
  tricks: 0, aceTricks: 0, trumpTricks: 0, bidsMade: 0, bigBidsMade: 0, eightsMade: 0, sweeps: 0, rounds: 0, handsWon: 0, captures: 0,
});

/** Reads one game event (and the state right after it) into the seat counters. */
export function trackEvent(game: GameId, s: any, ev: GameEvent, c: SeatCounters[]): void {
  try {
    if (game === 'callbreak' && ev.k === 'play' && typeof ev.trickWinner === 'number') {
      const w = ev.trickWinner as number;
      const lt = s.g.lastTrick as { cards: { seat: number; card: number }[] } | null;
      c[w].tricks++;
      const win = lt?.cards.find((t) => t.seat === w)?.card;
      if (win !== undefined) {
        if (rankOf(win) === 14 && suitOf(win) !== SPADES) c[w].aceTricks++;
        if (suitOf(win) === SPADES && lt && suitOf(lt.cards[0].card) !== SPADES) c[w].trumpTricks++;
      }
      if (ev.roundOver) {
        const r = s.g.history[s.g.history.length - 1] as { bids: number[]; won: number[] };
        r.bids.forEach((b, i) => {
          c[i].rounds++;
          if (r.won[i] >= b) { c[i].bidsMade++; if (b >= 6) c[i].bigBidsMade++; if (b === 8) c[i].eightsMade++; }
          if (r.won[i] === 13) c[i].sweeps++;
        });
      }
    } else if (game === 'twentynine' && ev.k === 'play' && typeof ev.trickWinner === 'number') {
      c[ev.trickWinner as number].tricks++;
    } else if (game === 'teenpatti' && (ev.k === 'show' || ev.k === 'pack') && typeof ev.winner === 'number') {
      c[ev.winner as number].handsWon++;
    } else if (game === 'poker' && (ev.k === 'showdown' || (ev as { win?: unknown }).win)) {
      const sd = (ev.k === 'showdown' ? ev : (ev as unknown as { win: unknown }).win) as { pots?: { winners: number[] }[] };
      for (const w of sd.pots?.[0]?.winners ?? []) c[w].handsWon++;
    } else if (game === 'ludo' && ev.k === 'move' && Array.isArray(ev.captured) && typeof ev.seat === 'number') {
      c[ev.seat].captures += (ev.captured as unknown[]).length;
    } else if (game === 'rummy' && ev.k === 'declare' && ev.valid && typeof ev.seat === 'number') {
      c[ev.seat].handsWon++;
    }
  } catch {
    // stats must never break a game
  }
}
