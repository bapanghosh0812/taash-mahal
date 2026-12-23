import type { TierId } from './ranks';

export type TourneyKind = 'weekly' | 'monthly' | 'yearly';

export interface TourneyDef {
  kind: TourneyKind;
  title: string;
  entry: number;
  maxPlayers: number;
  minTier: TierId;
  /** Callbreak rounds per table in each stage (finals are longer) */
  roundsPerTable: number;
  finalRounds: number;
  /** coins the house adds to the pool, so the pool is worth it even with few players */
  guarantee: number;
  /** share of entries that goes to the pool (the rest leaves the economy) */
  poolShare: number;
  qualifiersOnly?: boolean;
  blurb: string;
}

export const TOURNEYS: Record<TourneyKind, TourneyDef> = {
  weekly: {
    kind: 'weekly', title: 'Weekly Cup', entry: 5_000, maxPlayers: 256, minTier: 'bronze', roundsPerTable: 3, finalRounds: 5,
    guarantee: 50_000, poolShare: 0.9, blurb: 'Every Sunday 8 PM IST. Open to everyone.',
  },
  monthly: {
    kind: 'monthly', title: 'Grand Finale', entry: 100_000, maxPlayers: 50, minTier: 'master', roundsPerTable: 3, finalRounds: 5,
    guarantee: 500_000, poolShare: 0.9, blurb: 'Last Sunday of the month, 9 PM IST. Master rank and above.',
  },
  yearly: {
    kind: 'yearly', title: 'Mega Championship', entry: 0, maxPlayers: 512, minTier: 'bronze', roundsPerTable: 3, finalRounds: 5,
    guarantee: 2_000_000, poolShare: 0, qualifiersOnly: true,
    blurb: 'Once a year, free entry for Weekly and Grand Finale winners. Every player gets a prize.',
  },
};

export interface StagePlan { players: number; tables: number; advance: number; name: string }

/**
 * How a field of n players is cut down to one final table of 4.
 * Each stage seats players at tables of 4 (bots fill empty seats, but bots never advance).
 */
export function planStages(n: number): StagePlan[] {
  const stages: Omit<StagePlan, 'name'>[] = [];
  let left = Math.max(1, n);
  while (left > 4) {
    const tables = Math.ceil(left / 4);
    const advance = tables >= 4 ? 1 : 2;
    stages.push({ players: left, tables, advance });
    left = Math.min(left, tables * advance);
  }
  stages.push({ players: left, tables: 1, advance: 0 });
  return stages.map((s, i) => ({
    ...s,
    name: i === stages.length - 1 ? 'Final' : i === stages.length - 2 ? 'Semifinal' : i === stages.length - 3 ? 'Quarterfinal' : `Round ${i + 1}`,
  }));
}

/** Spread players over tables so the strongest are apart (snake seeding by rating). */
export function seatTables<T>(players: T[], tables: number): T[][] {
  const out: T[][] = Array.from({ length: tables }, () => []);
  players.forEach((p, i) => {
    const lap = Math.floor(i / tables);
    const pos = i % tables;
    out[lap % 2 === 0 ? pos : tables - 1 - pos].push(p);
  });
  return out;
}

/**
 * Prize split by final place: 1st..4th at the final table, then the players knocked out in
 * the semifinal share the rest equally. Returns coins per place index (0 = winner).
 */
export function prizeSplit(pool: number, semifinalists: number): { place: number[]; semi: number } {
  const place = [0.4, 0.2, 0.12, 0.08].map((f) => Math.floor(pool * f));
  const rest = pool - place.reduce((a, b) => a + b, 0);
  const semi = semifinalists > 0 ? Math.floor(rest / semifinalists) : 0;
  if (semifinalists === 0) place[0] += rest;
  return { place, semi };
}

export function prizePool(def: TourneyDef, entries: number): number {
  return Math.max(def.guarantee, Math.floor(def.entry * entries * def.poolShare));
}

/** Coins every Mega Championship player gets just for playing. */
export const MEGA_PARTICIPATION_COINS = 25_000;
