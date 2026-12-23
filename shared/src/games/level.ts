import type { GameId, Rng } from './types';

/**
 * How well the computer players play in practice. The strong player is the game's own bot. The
 * easier ones sometimes make a plain, legal move without thinking, the way a beginner does.
 * They decide from the same view a person in that seat would have.
 */
export type Level = 'easy' | 'normal' | 'strong';
export const LEVELS: Level[] = ['easy', 'normal', 'strong'];
const SLIP: Record<Level, number> = { easy: 45, normal: 14, strong: 0 };
export const asLevel = (x: unknown): Level => (LEVELS.includes(x as Level) ? (x as Level) : 'normal');

/** A careless but legal move for this view, or null where the game leaves nothing to be careless about. */
export function careless(game: GameId, v: any, rng: Rng): any {
  const any = <T>(xs: T[]): T => xs[rng.int(xs.length)];
  switch (game) {
    case 'callbreak': case 'twentynine': return v.phase === 'playing' && v.legal?.length > 1 ? { t: 'play', card: any(v.legal) } : null;
    case 'rangoli': { const plain = (v.legal as number[]).filter((c) => c < 100); return plain.length > 1 ? { t: 'play', card: any(plain) } : null; }
    case 'ludo': return v.moves?.length > 1 ? { t: 'move', token: any(v.moves as { token: number }[]).token } : null;
    case 'teenpatti': return v.can?.chaal ? { t: 'chaal' } : null;
    case 'poker': return v.can?.check ? { t: 'check' } : v.can?.call && v.toCall <= v.bigBlind * 3 ? { t: 'call' } : null;
    case 'rummy': return v.can?.drawClosed ? { t: 'draw', from: 'closed' } : null;
    default: return null;
  }
}
export function play(game: GameId, bot: (v: any, rng: Rng) => any, v: any, rng: Rng, level: Level): any {
  if (SLIP[level] && rng.int(100) < SLIP[level]) { const a = careless(game, v, rng); if (a) return a; }
  return bot(v, rng);
}
