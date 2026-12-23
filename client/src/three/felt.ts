import type { GameId } from '../../../shared/src/games/types';
import { FELTS } from '../../../shared/src/cosmetics';

/** The cloth, stone or wood in the middle of each table, painted on a canvas: weave, stitched border and a motif for each game. */
type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
export const BRASS = '#e2b257';
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mixc = (a: string, b: string, k: number) => { const p = hex(a), q = hex(b); return '#' + p.map((x, i) => Math.round(x + (q[i] - x) * k).toString(16).padStart(2, '0')).join(''); };
const rnd = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

export function noise(c: Ctx, W: number, H: number, amt: number, seed = 7, thread = true) {
  const r = rnd(seed); const s = 256; const t = document.createElement('canvas'); t.width = t.height = s; const x = t.getContext('2d')!; const im = x.createImageData(s, s);
  for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const v = 128 + (r() - .5) * 190 + (thread ? ((i + j) % 2 ? 16 : -16) : 0); const k = (j * s + i) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255; }
  x.putImageData(im, 0, 0); c.save(); c.globalAlpha = amt; c.globalCompositeOperation = 'overlay'; c.fillStyle = c.createPattern(t, 'repeat')!; c.fillRect(0, 0, W, H); c.restore();
}
/** a leafy scroll, repeated round a ring */
function ring(c: Ctx, x: number, y: number, n: number, r: number, f: (c: Ctx, i: number) => void) { for (let i = 0; i < n; i++) { c.save(); c.translate(x, y); c.rotate(i / n * TAU); c.translate(0, -r); f(c, i); c.restore(); } }
export const petal = (c: Ctx, w: number, h: number) => { c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(w, -h * .25, w * .8, -h * .75, 0, -h); c.bezierCurveTo(-w * .8, -h * .75, -w, -h * .25, 0, 0); c.closePath(); };
export const paisley = (c: Ctx, s: number) => { c.beginPath(); c.moveTo(0, s * .55); c.bezierCurveTo(-s * .62, s * .5, -s * .55, -s * .35, s * .12, -s * .62); c.bezierCurveTo(s * .02, -s * .32, s * .6, -s * .2, s * .46, s * .22); c.bezierCurveTo(s * .38, s * .48, s * .16, s * .56, 0, s * .55); c.closePath(); };

/** outline scaled about the middle, in canvas pixels */
type Pt = [number, number];
function inset(o: Pt[], d: number): Pt[] {
  const n = o.length; return o.map((p, i) => { const a = o[(i + n - 1) % n], b = o[(i + 1) % n]; let ex = b[0] - a[0], ey = b[1] - a[1]; const l = Math.hypot(ex, ey) || 1; ex /= l; ey /= l; let nx = -ey, ny = ex; if (nx * p[0] + ny * p[1] > 0) { nx = -nx; ny = -ny; } return [p[0] + nx * d, p[1] + ny * d] as Pt; });
}
const path = (c: Ctx, o: Pt[], X: (p: Pt) => Pt) => { c.beginPath(); o.forEach((p, i) => { const q = X(p); i ? c.lineTo(...q) : c.moveTo(...q); }); c.closePath(); };
/** evenly spaced points along the inset outline, with the direction to face outward */
function walk(o: Pt[], n: number): { p: Pt; a: number }[] {
  const L = [0]; for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; L.push(L[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); } const T = L[o.length]; const out: { p: Pt; a: number }[] = []; let j = 0;
  for (let i = 0; i < n; i++) { const s = (i + .5) / n * T; while (L[j + 1] < s) j++; const k = (s - L[j]) / (L[j + 1] - L[j]); const a = o[j % o.length], b = o[(j + 1) % o.length]; const p: Pt = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); const nx = -Math.sin(ang), ny = Math.cos(ang); if (nx * p[0] + ny * p[1] < 0) ang += Math.PI; out.push({ p, a: ang }); }
  return out;
}

export interface FeltOpts { game: GameId; felt: string; outline: Pt[]; special?: string; size: number }
/** returns the canvas and how many metres one side of it covers */
export function paintFelt(o: FeltOpts): { cv: HTMLCanvasElement; span: number } {
  const f = FELTS.find((x) => x.id === o.felt) ?? FELTS[0]; const ext = Math.max(...o.outline.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])))) + .03; const span = ext * 2; const S = o.size; const k = S / span;
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d')!; const X = (p: Pt): Pt => [S / 2 + p[0] * k, S / 2 + p[1] * k]; const m = S / 2;
  const g = c.createRadialGradient(m, m * .92, 0, m, m, m * 1.05); g.addColorStop(0, mixc(f.a, '#ffffff', .10)); g.addColorStop(.55, f.a); g.addColorStop(1, mixc(f.a, f.b, .72)); c.fillStyle = g; c.fillRect(0, 0, S, S);
  const tone = mixc(f.a, '#ffe9c0', .22), deep = mixc(f.a, f.b, .62), gold = BRASS; const px = S / 1024;
  c.lineJoin = c.lineCap = 'round';
  const border = (d: number, w: number, col: string, dash?: number[]) => { path(c, inset(o.outline, d), X); c.lineWidth = w * px; c.strokeStyle = col; c.setLineDash((dash ?? []).map((x) => x * px)); c.stroke(); c.setLineDash([]); };
  const G = o.game;
  // border band
  if (G !== 'ludo') { border(.055, 40, deep); border(.018, 2.2, gold); border(.092, 2.2, gold); border(.104, 1.2, mixc(f.a, gold, .55)); }
  const per = o.outline.reduce((a, p, i) => { const q = o.outline[(i + 1) % o.outline.length]; return a + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
  const band = (n: number, fn: (i: number) => void) => walk(inset(o.outline, .055), n).forEach(({ p, a }, i) => { c.save(); c.translate(...X(p)); c.rotate(a); fn(i); c.restore(); });
  const n = Math.round(per / .105 / 2) * 2;
  if (G === 'callbreak') band(n, (i) => { c.fillStyle = i % 2 ? gold : '#f3e6c8'; if (i % 2) { c.beginPath(); c.moveTo(0, -9 * px); c.lineTo(8 * px, 0); c.lineTo(0, 9 * px); c.lineTo(-8 * px, 0); c.fill(); } else { c.beginPath(); c.arc(0, 0, 3.6 * px, 0, TAU); c.fill(); } });
  else if (G === 'twentynine') band(n * 2, (i) => { c.fillStyle = i % 2 ? '#efe8db' : '#1c1a18'; c.fillRect(-13 * px, -13 * px, 26 * px, 26 * px); });
  else if (G === 'rummy') band(n, () => { c.strokeStyle = gold; c.lineWidth = 2 * px; c.beginPath(); c.moveTo(-16 * px, 8 * px); c.quadraticCurveTo(0, -20 * px, 16 * px, 8 * px); c.stroke(); c.beginPath(); c.moveTo(-9 * px, 8 * px); c.quadraticCurveTo(0, -8 * px, 9 * px, 8 * px); c.stroke(); });
  else if (G === 'poker') band(Math.round(n * .7), (i) => { c.strokeStyle = gold; c.fillStyle = gold; c.lineWidth = 2 * px; c.beginPath(); c.moveTo(-12 * px, 10 * px); c.lineTo(0, -11 * px); c.lineTo(12 * px, 10 * px); c.stroke(); if (i % 2) { c.beginPath(); c.arc(0, 5 * px, 2.6 * px, 0, TAU); c.fill(); } });
  else if (G === 'teenpatti') band(n, (i) => { c.fillStyle = i % 2 ? '#e8542f' : '#2aa58c'; c.save(); c.rotate(i % 2 ? 0 : Math.PI); paisley(c, 13 * px); c.fill(); c.fillStyle = '#ffe2a6'; c.beginPath(); c.arc(0, 3 * px, 2.4 * px, 0, TAU); c.fill(); c.restore(); });
  else if (G === 'rangoli') band(n, (i) => { c.fillStyle = ['#f08a1c', '#2b7fd0', '#3da656', '#e0457c'][i % 4]; for (let q = 0; q < 5; q++) { c.save(); c.rotate(q / 5 * TAU); petal(c, 6 * px, 13 * px); c.fill(); c.restore(); } c.fillStyle = '#ffe9b0'; c.beginPath(); c.arc(0, 0, 3 * px, 0, TAU); c.fill(); });
  else if (G === 'solitaire') band(n, () => { c.strokeStyle = gold; c.lineWidth = 1.8 * px; c.beginPath(); c.moveTo(-15 * px, 0); c.bezierCurveTo(-7 * px, -13 * px, 7 * px, 13 * px, 15 * px, 0); c.stroke(); });
  // middle motif, tone on tone so cards stay easy to read
  c.globalAlpha = .5; c.strokeStyle = tone; c.fillStyle = tone;
  const R = Math.min(...[0, 1, 2, 3].map((i) => { const e = o.outline.filter((p) => (i < 2 ? Math.abs(p[1 - i]) < .15 : true)); return Math.min(...e.map((p) => Math.hypot(...p))); })) * k;
  if (G === 'callbreak') { ring(c, m, m, 16, R * .30, (x) => { petal(x, R * .085, R * .25); x.lineWidth = 2.4 * px; x.stroke(); petal(x, R * .04, R * .15); x.fill(); }); ring(c, m, m, 32, R * .62, (x) => { x.beginPath(); x.arc(0, 0, 3.4 * px, 0, TAU); x.fill(); }); ring(c, m, m, 8, R * .06, (x) => { petal(x, R * .06, R * .18); x.fill(); }); }
  else if (G === 'twentynine') { for (const q of [.34, .37, .62]) { c.lineWidth = (q === .37 ? 5 : 2) * px; c.beginPath(); c.arc(m, m, R * q, 0, TAU); c.stroke(); } ring(c, m, m, 24, R * .40, (x, i) => { x.lineWidth = 2.4 * px; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -R * (i % 2 ? .10 : .20)); x.stroke(); }); c.font = `${R * .30}px "Rozha One",serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('29', m, m + R * .02); }
  else if (G === 'rummy') { ring(c, m, m, 12, R * .22, (x) => { x.lineWidth = 2.4 * px; for (const s of [1, .7, .42]) { petal(x, R * .13 * s, R * .34 * s); x.stroke(); } }); for (let j = -1; j < 2; j += 2) for (let i = 0; i < 3; i++) { c.lineWidth = 2.4 * px; c.beginPath(); for (let q = 0; q <= 40; q++) { const xx = m + j * R * (.72 + q / 40 * .5), yy = m + (i - 1) * R * .13 + Math.sin(q / 40 * TAU * 2) * R * .025; q ? c.lineTo(xx, yy) : c.moveTo(xx, yy); } c.stroke(); } }
  else if (G === 'poker') { c.lineWidth = 2.4 * px; for (let i = 0; i < 21; i++) { const a = Math.PI + (i + .5) / 21 * Math.PI; c.beginPath(); c.moveTo(m + Math.cos(a) * R * .16, m + R * .26 + Math.sin(a) * R * .16); c.lineTo(m + Math.cos(a) * R * (i % 2 ? .52 : .66), m + R * .26 + Math.sin(a) * R * (i % 2 ? .52 : .66)); c.stroke(); } c.beginPath(); c.arc(m, m + R * .26, R * .14, Math.PI, TAU); c.fill(); for (const q of [.70, .74]) { c.beginPath(); c.arc(m, m + R * .26, R * q, Math.PI, TAU); c.stroke(); } }
  else if (G === 'teenpatti') { ring(c, m, m, 8, R * .34, (x) => { x.save(); paisley(x, R * .15); x.lineWidth = 2.6 * px; x.stroke(); paisley(x, R * .08); x.fill(); x.restore(); }); ring(c, m, m, 16, R * .12, (x) => { petal(x, R * .035, R * .11); x.fill(); }); c.lineWidth = 2.4 * px; c.beginPath(); c.arc(m, m, R * .60, 0, TAU); c.stroke(); }
  else if (G === 'rangoli') { c.globalAlpha = .92; const C = ['#e8791a', '#1f6fbd', '#2f8f49', '#cf3a70']; ring(c, m, m, 16, R * .46, (x, i) => { x.fillStyle = mixc(C[i % 4], f.a, .25); petal(x, R * .085, R * .20); x.fill(); x.fillStyle = mixc('#fff3d6', f.a, .2); petal(x, R * .035, R * .11); x.fill(); }); ring(c, m, m, 32, R * .70, (x, i) => { x.fillStyle = mixc(i % 2 ? '#fff3d6' : C[(i >> 1) % 4], f.a, .25); x.beginPath(); x.arc(0, 0, R * .016, 0, TAU); x.fill(); }); }
  else if (G === 'solitaire') { c.globalAlpha = .28; ring(c, m, m, 10, R * .18, (x) => { petal(x, R * .10, R * .30); x.lineWidth = 2.4 * px; x.stroke(); }); }
  c.globalAlpha = 1;
  if (o.special === 'finale') { c.save(); c.globalAlpha = .8; c.fillStyle = gold; ring(c, m, m, 24, R * .52, (x, i) => { petal(x, R * .025, R * (i % 2 ? .08 : .14)); x.fill(); }); c.restore(); }
  noise(c, S, S, G === 'rangoli' ? .10 : G === 'solitaire' ? .22 : .34);
  return { cv, span };
}
