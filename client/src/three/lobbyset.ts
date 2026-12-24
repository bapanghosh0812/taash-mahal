import type { GameId } from '../../../shared/src/games/types';
import type { Piece } from './pieces';
import { view } from './view';

/** What lies on the table while it waits for you: a few things that say which game is played here. */
export function lobbyPieces(g: GameId, tall: boolean): Piece[] {
  // on a phone the name of the game stands over the near half of the table, so these lie in the far half
  const far = tall && view.phone ? -.52 : 0; const s = tall ? 1.3 : 1.05; const card = (k: string, c: number, x: number, z: number, yaw: number, o: any = {}): Piece => ({ t: 'card', k: 'L' + k, c, at: { on: 'table', x, z: z + far, yaw, s, up: c >= 0, y: o.y ?? 0, prop: o.prop ?? 6 }, exit: null, ...o });
  const fan = (cs: number[], x: number, z: number, st = 13, dx = .10): Piece[] => cs.map((c, i) => card('f' + i, c, x + (i - (cs.length - 1) / 2) * dx, z + Math.abs(i - (cs.length - 1) / 2) * .018, (i - (cs.length - 1) / 2) * st, { y: i * .004 }));
  const held = (n: number, k: number): Piece[] => Array.from({ length: n }, (_, a) => Array.from({ length: k }, (_, i): Piece => ({ t: 'card', k: `Lh${a}-${i}`, c: -1, at: { on: 'seat', seat: a + 1, i, n: k }, exit: null }))).flat();
  const chips = (k: string, amount: number, x: number, z: number): Piece => ({ t: 'chips', k: 'L' + k, amount, at: { on: 'table', x, z: z + far }, exit: null });
  switch (g) {
    case 'callbreak': return [...held(3, 9), ...fan([12, 11, 10, 9], 0, .12)];
    case 'twentynine': return [...held(3, 6), ...fan([22, 20, 25, 21], 0, .12), card('t', -1, .55, .1, 12)];
    case 'rummy': return [...held(3, 9), ...fan([4, 5, 6, 7], -.12, .14, 9, .13), card('d', -1, .52, -.05, 4), card('o', 38, .84, -.05, -6)];
    case 'poker': return [...held(4, 2), ...[12, 11, 10, 9, 8].map((c, i) => card('b' + i, 13 + c, (i - 2) * (tall ? .32 : .36), -.02, 0)), chips('p', 12500, 0, .42), chips('q', 4200, .3, .46)];
    case 'teenpatti': return [...held(4, 3), ...fan([12, 25, 38], 0, .16, 14, .16), chips('p', 8800, -.42, -.12), chips('q', 2600, .44, -.1)];
    case 'ludo': { const at = (x: number, z: number): any => ({ on: 'table', x, z }); return [...[0, 1, 2, 3].flatMap((c) => [0, 1].map((i): Piece => ({ t: 'pawn', k: `Lp${c}${i}`, seat: c, at: at([-.52, -.52, .52, .52][c] + (i ? .12 : -.06), [.52, -.52, -.52, .52][c] + (i ? .06 : -.08)), exit: null }))), { t: 'die', k: 'Ld', n: 6, at: at(.1, .06), exit: null }]; }
    case 'rangoli': return [...held(3, 7), ...fan([5, 18, 31], 0, .14, 12, .17), card('d', -1, -.55, -.05, 6)];
    default: return [...fan([12, 24, 36, 48], 0, .1, 10, .24)];
  }
}
