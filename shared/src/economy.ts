import type { TierId } from './ranks';

/** All coin numbers live here, so balancing the economy means editing one file. */

export const START_COINS = 5_000;

export interface TableTier {
  id: string;
  name: string;
  entry: number;
  minRank: TierId;
  /** 0..4, drives RP size and the felt colour of the lobby card */
  level: number;
  blurb: string;
}

export const TABLES: TableTier[] = [
  { id: 'haveli', name: 'Subah', entry: 200, minRank: 'bronze', level: 0, blurb: 'Morning light, friendly games' },
  { id: 'darbar', name: 'Dopahar', entry: 1_000, minRank: 'bronze', level: 1, blurb: 'The everyday afternoon table' },
  { id: 'sheesh', name: 'Shaam', entry: 5_000, minRank: 'silver', level: 2, blurb: 'Lamps are lit, the pots grow' },
  { id: 'rang', name: 'Raat', entry: 25_000, minRank: 'gold', level: 3, blurb: 'Night table for serious players' },
  { id: 'taj', name: 'Jashn', entry: 100_000, minRank: 'diamond', level: 4, blurb: 'Fireworks and the biggest pots' },
];

/** What each place wins, as a multiple of the entry. Bots never pay in or take out. */
export const PAYOUT = [2.4, 1.2, 0, 0];

export const payoutFor = (entry: number, place: number): number => Math.round(entry * PAYOUT[place]);

/** Daily bonus by streak day (day 7 and later pay the last value). */
export const DAILY_BONUS = [500, 750, 1_000, 1_500, 2_000, 3_000, 5_000];

/** Coins from a rewarded ad when the balance is too low to sit at the smallest table. */
export const REFILL_COINS = 1_000;
export const REFILL_BELOW = 200;
export const MAX_AD_REWARDS_PER_DAY = 8;

/** XP for the player level shown on the profile. */
export const XP_PER_MATCH = 20;
export const XP_PER_WIN = 30;
export const xpForLevel = (level: number): number => Math.round(100 * Math.pow(level, 1.35));
export function levelFromXp(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let left = xp;
  while (left >= xpForLevel(level)) { left -= xpForLevel(level); level++; }
  return { level, into: left, need: xpForLevel(level) };
}

export const MAX_NAME = 16;
