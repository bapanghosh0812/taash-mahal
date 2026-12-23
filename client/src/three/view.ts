/** Camera and seating for each screen shape: a low, wide view of the place with the table tipped toward the player. */
import type { GameId } from '../../../shared/src/games/types';
export interface Frame { fov: number; elev: number; D: number; dep: number; tilt: number; ts: number; tz: number; turn: number; up: number }
export interface SeatPos { x: number; z: number; yaw: number; s: number; y: number }
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const portraitOf = (w: number, h: number) => w / h < .8;

/** fov: vertical degrees; elev: where the lens axis points (degrees below level); D: distance to the table; dep: how far below eye level the table sits */
export function frameFor(game: GameId | null, W: number, H: number): Frame {
  const a = W / H; const k = Math.max(0, Math.min(1, (a - .5) / 1.15)); // 0 tall phone, 1 wide screen
  const wide: Frame = { fov: 47, elev: 15.5, D: 3.55, dep: 20.5, tilt: 21, ts: 1, tz: 1, turn: 0, up: 0 };
  const tall: Frame = { fov: 58, elev: 16, D: 5.0, dep: 19, tilt: 24, ts: 1, tz: 1.22, turn: 0, up: 0 };
  if (game === 'ludo') { Object.assign(wide, { D: 3.95, tilt: 33, dep: 21.5, elev: 16 }); Object.assign(tall, { D: 4.9, tilt: 38, tz: 1 }); }
  if (game === 'solitaire') { Object.assign(wide, { D: 2.82, tilt: 56, dep: 26, elev: 21 }); Object.assign(tall, { D: 3.7, tilt: 63, dep: 24, elev: 19, fov: 56, tz: 1, turn: 90 }); }
  if (game === 'poker' || game === 'rummy') { Object.assign(wide, { D: 3.8 }); Object.assign(tall, { turn: 90, tz: 1, D: 5.1 }); }
  const f = {} as any; for (const q of Object.keys(wide) as (keyof Frame)[]) f[q] = mix(tall[q], wide[q], k); f.turn = k < .35 ? tall.turn : wide.turn; if (f.turn) f.tz = 1;
  return f as Frame;
}

/** Seats round the table, by distance from the player (0 is the player, who has no doll). */
export function seatAt(game: GameId, n: number, rel: number, W: number, H: number): SeatPos {
  const tall = portraitOf(W, H); const r = rel; const P = (x: number, z: number, y = 0, s = 1.6): SeatPos => ({ x, z, s, y, yaw: Math.atan2(-x, 1.5 - z * .9) });
  if (r === 0) return { x: 0, z: 1.75, yaw: Math.PI, s: 1.5, y: 0 };
  const w = game === 'poker' || game === 'rummy' ? .26 : game === 'ludo' ? .06 : 0;
  if (tall) {
    if (n === 2) return P(0, -1.72);
    if (n === 3) return r === 1 ? P(-.72, -1.62) : P(.72, -1.62);
    if (n === 4) return r === 1 ? P(-1.02, -1.14) : r === 2 ? P(0, -1.90, .04) : P(1.02, -1.14);
    return r === 1 ? P(-1.06, -.78) : r === 2 ? P(-.48, -1.78) : r === 3 ? P(.48, -1.78) : P(1.06, -.78);
  }
  if (n === 2) return P(0, -1.55);
  if (n === 3) return r === 1 ? P(-1.45 - w, -.95) : P(1.45 + w, -.95);
  if (n === 4) return r === 1 ? P(-1.56 - w, -.20) : r === 2 ? P(0, -1.60) : P(1.56 + w, -.20);
  return r === 1 ? P(-1.72 - w, -.02) : r === 2 ? P(-.84 - w * .4, -1.38) : r === 3 ? P(.84 + w * .4, -1.38) : P(1.72 + w, -.02);
}
