import { payoutFor } from './economy';
import type { GameResult, PayoutKind } from './games/types';

/** Rake taken from a chip game's profit (coins only, kept small). */
export const CHIP_RAKE = 0.05;

/** Coins a seat gets back at a public table, by the game's payout kind. Same code on server and in offline play. */
export function coinsFor(kind: PayoutKind, entry: number, seats: number, res: GameResult, seat: number, place: number): number {
  switch (kind) {
    case 'placement':
      return seats === 4 ? payoutFor(entry, place) : Math.round(entry * seats * 0.9 * (place === 0 ? 2 / 3 : place === 1 && seats > 2 ? 1 / 3 : 0));
    case 'team':
      return res.winners?.includes(seat) ? Math.round(entry * 1.8) : 0;
    case 'chips': {
      const stack = Math.max(0, Math.round(res.stacks?.[seat] ?? 0));
      const profit = stack - entry;
      return profit > 0 ? stack - Math.floor(profit * CHIP_RAKE) : stack;
    }
    default:
      return 0;
  }
}

/**
 * The rating step a finish is worth, on the 4-player scale used by rpChange.
 * Smaller tables map their places onto it; team games give winners 1st and losers 4th.
 */
export function rpPlace(seats: number, res: GameResult, seat: number, place: number): number {
  if (res.winners) return res.winners.includes(seat) ? 0 : 3;
  if (seats === 2) return place === 0 ? 0 : 3;
  if (seats === 3) return [0, 1, 3][place];
  if (seats === 5) return [0, 1, 2, 3, 3][place];
  return Math.min(3, place);
}
