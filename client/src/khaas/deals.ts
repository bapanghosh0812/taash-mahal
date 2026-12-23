import type { GameId, Rng } from '../../../shared/src/games/types';
import { solitaire } from '../../../shared/src/games/solitaire';
import { pref } from '../prefs';

/** The same row of random numbers for the same words: today's deal, or a deal by its number. */
export function seeded(words: string): Rng {
  let h = 1779033703 ^ words.length; for (let i = 0; i < words.length; i++) { h = Math.imul(h ^ words.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  const mix = () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; };
  let a = mix(), b = mix(), c = mix(), d = mix();
  const next = () => { a |= 0; b |= 0; c |= 0; d |= 0; const t = (a + b | 0) + d | 0; d = d + 1 | 0; a = b ^ (b >>> 9); b = c + (c << 3) | 0; c = (c << 21) | (c >>> 11); c = c + t | 0; return t >>> 0; };
  for (let i = 0; i < 12; i++) next();
  return { int(n) { const lim = Math.floor(0x100000000 / n) * n; for (;;) { const x = next(); if (x < lim) return x % n; } } };
}
export const today = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** today's deal of a game: the same for everyone who plays it on this date */
export const dailyRng = (g: GameId, day = today()): Rng => seeded(`taash mahal ${g} ${day}`);

export const MAXDEAL = 999_999;
const rnd = () => 1 + Math.floor(Math.random() * MAXDEAL);
export const dealRng = (n: number, draw: number) => seeded(`solitaire ${draw} ${n}`);
/** Plays a deal through with the same helper that gives the hints: true when it can be solved. */
export function solvable(n: number, draw: 1 | 3): boolean {
  const rng = dealRng(n, draw); const s = solitaire.init({ players: 1, drawCount: draw, draw } as never, rng); const think = seeded('x' + n);
  for (let k = 0; k < 1500; k++) { const st = solitaire.step(s); if (st.t === 'over') break; if (st.t === 'pause') { solitaire.advance(s, rng); continue; } solitaire.act(s, 0, solitaire.bot(solitaire.view(s, 0), think), rng); } return s.won;
}
/** A new deal's number: any, or one that is known to come out. */
export function pickDeal(draw: 1 | 3, sure = true): number { if (!sure || !pref<boolean>('solitaire', 'solvable', false)) return rnd(); for (let i = 0; i < 160; i++) { const n = rnd(); if (solvable(n, draw)) return n; } return rnd(); }

