import type { Piece } from './pieces';
import { view } from './view';
/** Lays the player's cards at the bottom of the screen: one fan on wide screens, two rows on a tall phone. All in CSS pixels. */
export interface HandOpts { cards: { k: string; c: number; dim?: number; glow?: number; gc?: string; tap?: () => void; from?: any; delay?: number; drag?: boolean; exit?: any }[]; W: number; H: number; lift?: string | null; gaps?: Set<number>; bottom?: number; up?: boolean; max?: number }
export interface HandBox { h: number; w: number; top: number; rows: number; m: number }
export function handBox(n: number, W: number, H: number, bottom = 0): HandBox {
  const tall = W / H < .8; const rows = tall && n > 8 ? 2 : 1; const low = H < 480;
  const ph = view.phone; const h = tall ? Math.min(H * (ph ? .186 : .165), W * (ph ? .41 : .37)) : low ? H * (ph ? .385 : .30) : Math.min(H * .232, 236);
  // a phone held sideways has little height: the cards are bigger there and their lower part stays below the edge
  const m = bottom + (tall ? Math.max(ph ? 14 : 20, H * (ph ? .018 : .026)) : low ? (ph ? -h * .38 : 12) : 24);
  return { h, w: h / 1.4, rows, top: H - m - h * (rows === 2 ? 1.62 : tall ? 1.05 : 1.12), m };
}
export function layHand(o: HandOpts): Piece[] {
  const n = o.cards.length; if (!n) return []; const { W, H } = o; const tall = W / H < .8; const low = H < 480; const { h, w, rows, m: mg } = handBox(n, W, H, o.bottom ?? 0); const per = Math.ceil(n / rows); const out: Piece[] = [];
  for (let r = 0; r < rows; r++) {
    const row = o.cards.slice(r * per, (r + 1) * per); const m = row.length; let gaps = 0; const gapsHere = row.filter((_, i) => i > 0 && o.gaps?.has(r * per + i - 1)).length; const L = low && view.phone ? view.handL : 0, R = low && view.phone ? view.handR : 0; const avail = (L || R ? W - L - R : W * (tall ? .955 : W > 1100 ? .74 : .70)) - w; const step = Math.min(w * (tall ? .84 : .66), avail / Math.max(1, per - 1 + gapsHere * .4)); const width = step * (m - 1 + gapsHere * .4); const fan = tall ? Math.min(6, m * .8) : Math.min(13, m * 1.3);
    row.forEach((c, i) => {
      if (i > 0 && o.gaps?.has(r * per + i - 1)) gaps++; const u = m > 1 ? (i / (m - 1)) * 2 - 1 : 0; const x = (W + L - R) / 2 - width / 2 + i * step + gaps * step * .4; const up = o.lift === c.k; const arc = (1 - u * u) * h * (tall ? .03 : .07); const y = H - mg - h * .5 - arc - (rows - 1 - r) * h * .60 - (up ? h * (tall ? .16 : .2) : 0);
      const cover = i < m - 1 ? step * (o.gaps?.has(r * per + i) ? 1.4 : 1) / w : 0;
      out.push({ t: 'card', k: c.k, c: c.c, dim: c.dim, glow: up ? Math.max(.9, c.glow ?? 0) : c.glow, gc: c.gc, at: { on: 'screen', x, y, h: h * (up ? 1.06 : 1), rot: u * fan * .5, z: r * 20 + i, lean: -4, bend: .006, turn: 3, up: c.c >= 0 }, from: c.from, exit: c.exit, delay: c.delay, tap: c.tap, drag: c.drag, cover: cover < 1 ? cover : 0, slant: .05, dur: .5 });
    });
  }
  return out;
}
