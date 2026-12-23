import { BASES, HOME_LANES, SAFE, START_INDEX, TRACK } from '../../../shared/src/games/ludo';
import { FELTS } from '../../../shared/src/cosmetics';
import { BRASS, mixc, noise, petal } from './felt';

/** A carved and inlaid wooden Ludo board: bone squares, lac-coloured yards, brass lines. Drawn with seat 0's yard top left. */
export const LUDO = [
  { name: 'Red', c: '#c8352b', d: '#7c1716', l: '#f0806a' }, { name: 'Green', c: '#23834a', d: '#0e4527', l: '#79c98a' },
  { name: 'Yellow', c: '#eba51c', d: '#9a5d08', l: '#ffdc86' }, { name: 'Blue', c: '#2464b4', d: '#0f3268', l: '#86b4ec' },
];
export const LUDO_FRAME = .35; // in squares
const TAU = Math.PI * 2;
export function ludoBoardCanvas(S: number, felt: string): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d')!; const u = S / (15 + LUDO_FRAME * 2); const o = LUDO_FRAME * u; const f = FELTS.find((x) => x.id === felt) ?? FELTS[0];
  c.fillStyle = mixc(f.b, '#24130b', .55); c.fillRect(0, 0, S, S); c.strokeStyle = BRASS; c.lineWidth = u * .05; c.strokeRect(o * .45, o * .45, S - o * .9, S - o * .9);
  c.save(); c.translate(o, o); c.scale(u, u);
  const bone = '#f4ead3', line = '#7b4a22';
  c.fillStyle = bone; c.fillRect(0, 0, 15, 15);
  const flower = (x: number, y: number, r: number, col: string, n = 8, mid = BRASS) => { c.save(); c.translate(x, y); c.fillStyle = col; for (let i = 0; i < n; i++) { c.save(); c.rotate(i / n * TAU); petal(c, r * .30, r); c.fill(); c.restore(); } c.fillStyle = mid; c.beginPath(); c.arc(0, 0, r * .24, 0, TAU); c.fill(); c.restore(); };
  // yards
  ([[0, 0], [9, 0], [9, 9], [0, 9]] as const).forEach(([x, y], s) => {
    const T = LUDO[s]; const g = c.createLinearGradient(x, y, x + 6, y + 6); g.addColorStop(0, mixc(T.c, '#ffffff', .10)); g.addColorStop(1, mixc(T.c, T.d, .45)); c.fillStyle = g; c.fillRect(x, y, 6, 6);
    c.strokeStyle = BRASS; c.lineWidth = .045; c.strokeRect(x + .16, y + .16, 5.68, 5.68);
    c.fillStyle = T.l; for (let i = 0; i < 11; i++) for (const [px, py] of [[x + .5 + i * .5, y + .45], [x + .5 + i * .5, y + 5.55], [x + .45, y + .5 + i * .5], [x + 5.55, y + .5 + i * .5]]) { c.beginPath(); c.moveTo(px, py - .13); c.lineTo(px + .1, py); c.lineTo(px, py + .13); c.lineTo(px - .1, py); c.fill(); }
    // cusped bone panel
    c.save(); c.translate(x + 3, y + 3); c.beginPath(); const R = 2.06; for (let i = 0; i <= 8; i++) { const a = i / 8 * TAU, r = R; const a2 = (i + .5) / 8 * TAU; if (!i) c.moveTo(Math.cos(a) * r, Math.sin(a) * r); if (i < 8) c.quadraticCurveTo(Math.cos(a2) * r * 1.24, Math.sin(a2) * r * 1.24, Math.cos((i + 1) / 8 * TAU) * r, Math.sin((i + 1) / 8 * TAU) * r); } c.fillStyle = bone; c.fill(); c.lineWidth = .07; c.strokeStyle = BRASS; c.stroke(); c.restore();
    flower(x + 3, y + 3, .62, mixc(T.c, bone, .15), 10); c.globalAlpha = .5; for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; flower(x + 3 + Math.cos(a) * 1.55, y + 3 + Math.sin(a) * 1.55, .24, T.c, 6); } c.globalAlpha = 1;
    for (const [cc, r] of BASES[s]) { const px = cc + .5, py = r + .5; c.fillStyle = BRASS; c.beginPath(); c.arc(px, py, .60, 0, TAU); c.fill(); const gg = c.createRadialGradient(px, py - .1, .05, px, py, .54); gg.addColorStop(0, T.d); gg.addColorStop(1, T.c); c.fillStyle = gg; c.beginPath(); c.arc(px, py, .53, 0, TAU); c.fill(); }
  });
  const starts = new Map(START_INDEX.map((i, s) => [i, s])); const safe = new Set(SAFE);
  const sq = (x: number, y: number, col: string) => { c.fillStyle = col; c.fillRect(x + .02, y + .02, .96, .96); c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(x + .02, y + .02, .96, .06); c.fillStyle = 'rgba(60,20,0,.16)'; c.fillRect(x + .02, y + .92, .96, .06); };
  c.fillStyle = line; c.fillRect(6, 0, 3, 6); c.fillRect(6, 9, 3, 6); c.fillRect(0, 6, 6, 3); c.fillRect(9, 6, 6, 3);
  TRACK.forEach(([x, y], i) => { const s = starts.get(i); sq(x, y, s !== undefined ? LUDO[s].c : (x + y) % 2 ? '#f6edd8' : '#efe2c4'); if (s !== undefined) flower(x + .5, y + .5, .36, '#fff3d8', 8); else if (safe.has(i)) { flower(x + .5, y + .5, .36, '#8a5a2c', 8); } });
  HOME_LANES.forEach((l, s) => l.slice(0, 5).forEach(([x, y], i) => { sq(x, y, LUDO[s].c); c.fillStyle = LUDO[s].l; c.globalAlpha = .75; c.beginPath(); c.arc(x + .5, y + .5, .13 + .012 * i, 0, TAU); c.fill(); c.globalAlpha = 1; }));
  // arrows into the home lanes
  START_INDEX.forEach((st, s) => { const [x, y] = TRACK[(st + 50) % 52]; const [lx, ly] = HOME_LANES[s][0]; c.save(); c.translate(x + .5, y + .5); c.rotate(Math.atan2(ly - y, lx - x)); c.fillStyle = LUDO[s].c; c.beginPath(); c.moveTo(-.28, -.09); c.lineTo(.02, -.09); c.lineTo(.02, -.26); c.lineTo(.34, 0); c.lineTo(.02, .26); c.lineTo(.02, .09); c.lineTo(-.28, .09); c.fill(); c.restore(); });
  // home: four petals under a sun
  const tri = [[[6, 6], [6, 9]], [[6, 6], [9, 6]], [[9, 6], [9, 9]], [[6, 9], [9, 9]]]; tri.forEach(([a, b], s) => { c.fillStyle = LUDO[s].c; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(7.5, 7.5); c.fill(); c.strokeStyle = BRASS; c.lineWidth = .06; c.stroke(); });
  c.fillStyle = BRASS; c.beginPath(); for (let i = 0; i < 32; i++) { const a = i / 32 * TAU, r = i % 2 ? .40 : .60; i ? c.lineTo(7.5 + Math.cos(a) * r, 7.5 + Math.sin(a) * r) : c.moveTo(7.5 + r, 7.5); } c.fill(); flower(7.5, 7.5, .36, '#8a1f2c', 8, '#fff3d8');
  c.restore(); noise(c, S, S, .10, 11, false);
  return cv;
}
