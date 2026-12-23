import { SUIT_PATH } from '../art/suits';
import { PALETTES } from '../../../shared/src/cosmetics';
import { rcard } from '../../../shared/src/games/rangoli';

/**
 * The decks, drawn on canvas in one sheet at the size the device needs. Every card is painted twice:
 * the colours, and a mask of the parts pressed in gold foil, which the 3D material turns into real metal.
 * Kings, queens and jacks are portraits of our own court, looking out of a carved window.
 */
export const CW = 320, CH = 448;
type Ctx = CanvasRenderingContext2D;
export const SUITS = SUIT_PATH.map((d) => (typeof Path2D !== 'undefined' ? new Path2D(d) : null)) as Path2D[];
const RANK = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const FONT = '"Rozha One", serif', UI = '"Anek Latin Variable", sans-serif';
let courts: HTMLImageElement | null = null;
export async function loadDeckArt(base = './') {
  await Promise.all([document.fonts.load(`40px ${FONT}`), document.fonts.load(`700 20px ${UI}`)]).catch(() => {});
  if (!courts) { const im = new Image(); im.src = base + 'ui/courts.webp'; await im.decode(); courts = im; }
}

interface Face { bg: string; bg2: string; ink: string[]; edge: string; foil: boolean; win: string[]; dot: string; keyline: string | null; minimal?: boolean; glow?: boolean }
const RED = '#b81d2b', BLK = '#1b1a22';
const FACES: Record<string, Face> = {
  classic: { bg: '#fbf5e6', bg2: '#f3e8cf', ink: [BLK, RED, BLK, RED], edge: '#e6d9bb', foil: true, win: ['#24345f', '#8f1a27', '#1c5641', '#b0601a'], dot: 'rgba(255,240,205,.20)', keyline: null },
  four: { bg: '#fcfaf3', bg2: '#f0ede2', ink: [BLK, RED, '#157347', '#1f56b0'], edge: '#dcd8c8', foil: false, win: ['#30303a', '#a11d2b', '#17694a', '#20488f'], dot: 'rgba(255,255,255,.18)', keyline: null },
  minimal: { bg: '#fdfcf8', bg2: '#f5f2ea', ink: [BLK, '#cf2b38', BLK, '#cf2b38'], edge: '#e7e3d8', foil: false, win: ['#f1ece0', '#f6e6e0', '#ecefe2', '#f7ecd9'], dot: 'rgba(0,0,0,.05)', keyline: null, minimal: true },
  midnight: { bg: '#1a2140', bg2: '#0f142b', ink: ['#f0e4c4', '#ff7a6b', '#f0e4c4', '#ff7a6b'], edge: '#0a0e20', foil: true, win: ['#0b1026', '#45101d', '#0b2b24', '#4b2609'], dot: 'rgba(240,205,130,.18)', keyline: '#d8b061' },
  royal: { bg: '#f8e9c4', bg2: '#ecd292', ink: ['#26204a', '#9c1626', '#26204a', '#9c1626'], edge: '#c99f49', foil: true, win: ['#24345f', '#8f1a27', '#1c5641', '#b0601a'], dot: 'rgba(255,240,205,.24)', keyline: '#b9862c' },
  neon: { bg: '#120f1c', bg2: '#08070f', ink: ['#7fe9ff', '#ff6f91', '#9dffb0', '#ffd257'], edge: '#05040a', foil: false, win: ['#0b2a33', '#3a1220', '#10301b', '#3a2c0b'], dot: 'rgba(255,255,255,.14)', keyline: null, glow: true },
};

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function suit(c: Ctx, s: number, x: number, y: number, size: number, flip = false) { c.save(); c.translate(x, y); if (flip) c.rotate(Math.PI); c.scale(size / 100, size / 100); c.translate(-50, -50); c.fill(SUITS[s]); c.restore(); }
/** draws the same thing on the colour sheet and on the foil mask */
function both(c: Ctx, f: Ctx, gold: string, on: boolean, fn: (k: Ctx) => void) { c.save(); c.strokeStyle = c.fillStyle = gold; fn(c); c.restore(); if (on) { f.save(); f.strokeStyle = f.fillStyle = '#fff'; fn(f); f.restore(); } }

const L = 118, C = 160, R = 202, T = 92, B = CH - T, M = CH / 2;
const Y3 = T + (B - T) / 3, Y4 = B - (B - T) / 3;
const PIPS: Record<number, [number, number][]> = {
  2: [[C, T], [C, B]], 3: [[C, T], [C, M], [C, B]], 4: [[L, T], [R, T], [L, B], [R, B]], 5: [[L, T], [R, T], [C, M], [L, B], [R, B]], 6: [[L, T], [R, T], [L, M], [R, M], [L, B], [R, B]],
  7: [[L, T], [R, T], [C, (T + M) / 2], [L, M], [R, M], [L, B], [R, B]], 8: [[L, T], [R, T], [C, (T + M) / 2], [L, M], [R, M], [C, (B + M) / 2], [L, B], [R, B]],
  9: [[L, T], [R, T], [L, Y3], [R, Y3], [C, M], [L, Y4], [R, Y4], [L, B], [R, B]], 10: [[L, T], [R, T], [C, (T + Y3) / 2], [L, Y3], [R, Y3], [L, Y4], [R, Y4], [C, (B + Y4) / 2], [L, B], [R, B]],
};

function paper(c: Ctx, f: Face) {
  const g = c.createLinearGradient(0, 0, CW * .4, CH); g.addColorStop(0, f.bg); g.addColorStop(1, f.bg2); c.fillStyle = g; c.fillRect(0, 0, CW, CH);
}
/** cusped window outline */
function win(c: Ctx, x: number, y: number, w: number, h: number) {
  const s = y + h * .40, k = 5; c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, s);
  for (let i = 0; i < k; i++) { const a0 = Math.PI - (i / k) * Math.PI, a1 = Math.PI - ((i + 1) / k) * Math.PI; const p = (a: number) => [x + w / 2 + Math.cos(a) * w / 2, s - Math.sin(a) ** .9 * h * .36] as const; const [ax, ay] = p(a0), [bx, by] = p(a1); const mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay; c.quadraticCurveTo(mx + dy * .42, my - dx * .42, bx, by); }
  c.lineTo(x + w, y + h); c.closePath();
}

export function drawFace(c: Ctx, f: Ctx, card: number, style = 'classic') {
  const F = FACES[style] ?? FACES.classic, s = Math.floor(card / 13), r = card % 13 + 2, ink = F.ink[s], lab = RANK[card % 13];
  c.save(); paper(c, F);
  if (F.keyline) both(c, f, F.keyline, F.foil, (k) => { k.lineWidth = 3; rr(k, 13, 13, CW - 26, CH - 26, 16); k.stroke(); if (style === 'royal') { k.lineWidth = 1.5; rr(k, 20, 20, CW - 40, CH - 40, 11); k.stroke(); } });
  if (F.glow) { c.shadowColor = ink; c.shadowBlur = 16; }
  const corner = () => { c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = `${lab === '10' ? 80 : 94}px ${FONT}`; c.save(); c.translate(46, 84); if (lab === '10') c.scale(.80, 1); c.fillText(lab, 0, 0); c.restore(); suit(c, s, 46, 120, 50); };
  // centre first, so the corners stay clear
  if (F.minimal && r < 11) { c.fillStyle = ink; suit(c, s, C, M, 168); }
  else if (r === 14) {
    if (!F.minimal) both(c, f, style === 'neon' ? ink : '#c9973f', F.foil, (k) => {
      k.lineWidth = 2.5; for (let i = 0; i < 24; i++) { k.save(); k.translate(C, M); k.rotate((i * Math.PI) / 12); k.beginPath(); k.moveTo(0, -88); k.bezierCurveTo(11, -100, 9, -111, 0, -121); k.bezierCurveTo(-9, -111, -11, -100, 0, -88); i % 2 ? k.stroke() : k.fill(); k.restore(); }
      k.beginPath(); k.arc(C, M, 82, 0, 7); k.lineWidth = 3; k.stroke(); k.beginPath(); k.arc(C, M, 76, 0, 7); k.lineWidth = 1.2; k.stroke();
    });
    c.fillStyle = ink; suit(c, s, C, M + (s === 1 ? 5 : 0), F.minimal ? 190 : 112);
    if (s === 0 && !F.minimal) both(c, f, '#e7c070', F.foil, (k) => { k.save(); k.translate(C, M + 2); for (let i = 0; i < 8; i++) { k.rotate(Math.PI / 4); k.beginPath(); k.ellipse(0, -17, 6, 12, 0, 0, 7); k.fill(); } k.beginPath(); k.arc(0, 0, 5, 0, 7); k.fill(); k.restore(); });
  } else if (r >= 11) {
    const x = 88, y = 34, w = CW - 176, h = CH - 68, row = 13 - r, half = (flip: boolean) => {
      c.save(); if (flip) { c.translate(CW, CH); c.rotate(Math.PI); }
      c.save(); win(c, x, y, w, h / 2); c.clip(); c.shadowBlur = 0; const g = c.createLinearGradient(0, y, 0, y + h / 2); g.addColorStop(0, F.win[s]); g.addColorStop(1, F.win[s]); c.fillStyle = g; c.fillRect(x, y, w, h / 2);
      c.fillStyle = F.dot; for (let j = 0; j < 13; j++) for (let i = 0; i < 12; i++) { c.save(); c.translate(x + 8 + i * 16 + (j % 2 ? 8 : 0), y + 8 + j * 15); c.beginPath(); for (let q = 0; q < 4; q++) { c.rotate(Math.PI / 2); c.ellipse(0, -3.2, 1.6, 2.7, 0, 0, 7); } c.fill(); c.restore(); }
      if (courts) { const q = courts.naturalWidth / 4; c.drawImage(courts, s * q, row * q, q, q, x - 13, y + h / 2 - w - 22, w + 26, w + 26); }
      c.restore(); c.restore();
    };
    half(false); half(true);
    const line = style === 'four' || style === 'minimal' ? '#a9822f' : style === 'neon' ? ink : '#c9973f';
    for (const fl of [false, true]) both(c, f, line, F.foil, (k) => { if (fl) { k.translate(CW, CH); k.rotate(Math.PI); } win(k, x, y, w, h / 2 + 1); k.lineWidth = 5; k.stroke(); win(k, x - 7, y - 8, w + 14, h / 2 + 9); k.lineWidth = 1.6; k.stroke(); });
    both(c, f, line, F.foil, (k) => { k.fillRect(x - 7, M - 6, w + 14, 12); });
    c.fillStyle = F.win[s]; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(x + 6 + i * (w - 12) / 8, M, 2.8, 0, 7); c.fill(); }
  } else { c.fillStyle = ink; for (const [x, y] of PIPS[r]) suit(c, s, x, y, r > 8 ? 54 : 60, y > M + 2); }
  corner(); c.save(); c.translate(CW, CH); c.rotate(Math.PI); corner(); c.restore();
  c.restore();
}

export function drawJoker(c: Ctx, f: Ctx, style = 'classic', red = false) {
  const F = FACES[style] ?? FACES.classic; c.save(); paper(c, F); const ink = red ? F.ink[1] : F.ink[0];
  both(c, f, '#c9973f', F.foil, (k) => { k.lineWidth = 2; for (let i = 0; i < 32; i++) { k.save(); k.translate(C, M); k.rotate((i * Math.PI) / 16); k.beginPath(); k.moveTo(0, -92); k.lineTo(6, -112 - (i % 2) * 16); k.lineTo(-6, -112 - (i % 2) * 16); k.closePath(); k.fill(); k.restore(); } });
  const cols = ['#b81d2b', '#e39a1c', '#1d6b4a', '#2b3f80']; // a clown's cap made of four suits
  for (let i = 0; i < 4; i++) { c.save(); c.translate(C, M); c.rotate(-Math.PI / 4 + i * Math.PI / 2); c.fillStyle = cols[i]; c.beginPath(); c.moveTo(-40, 0); c.quadraticCurveTo(-50, -62, 0, -90); c.quadraticCurveTo(50, -62, 40, 0); c.closePath(); c.fill(); c.fillStyle = '#fff6e0'; suit(c, i, 0, -48, 36); c.restore(); }
  both(c, f, '#c9973f', F.foil, (k) => { k.beginPath(); k.arc(C, M, 26, 0, 7); k.fill(); }); c.fillStyle = '#fff6e0'; c.beginPath(); c.moveTo(C, M - 17); for (let i = 1; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 7.5 : 17; c.lineTo(C + Math.cos(a) * q, M + Math.sin(a) * q); } c.closePath(); c.fill();
  const corner = () => { c.fillStyle = ink; c.textAlign = 'center'; c.font = `34px ${FONT}`; 'JOKER'.split('').forEach((l, i) => c.fillText(l, 38, 62 + i * 34)); }; corner(); c.translate(CW, CH); c.rotate(Math.PI); corner(); c.restore();
}

export function drawBack(c: Ctx, f: Ctx, pattern = 'jali', palette = 'royal') {
  const P = PALETTES.find((p) => p.id === palette) ?? PALETTES[0];
  c.save(); c.fillStyle = '#f7eed9'; c.fillRect(0, 0, CW, CH); const X = 15, Y = 15, W = CW - 30, H = CH - 30;
  c.save(); rr(c, X, Y, W, H, 16); c.clip(); const g = c.createRadialGradient(C, M, 20, C, M, 270); g.addColorStop(0, P.b); g.addColorStop(1, P.a); c.fillStyle = g; c.fillRect(X, Y, W, H);
  f.save(); rr(f, X, Y, W, H, 16); f.clip();
  const gold = (fn: (k: Ctx) => void) => both(c, f, P.c, true, fn); const soft = (fn: () => void) => { c.save(); c.strokeStyle = c.fillStyle = P.ink; c.globalAlpha = .17; fn(); c.restore(); };
  switch (pattern) {
    case 'chevron': for (let j = -1; j < 17; j++) { const dr = (k: Ctx) => { k.beginPath(); for (let i = 0; i <= 8; i++) k.lineTo(X + i * W / 8, Y + j * 28 + (i % 2 ? 22 : 0)); k.lineWidth = j % 3 === 0 ? 4 : 2; k.stroke(); }; j % 3 === 0 ? gold(dr) : soft(() => { c.globalAlpha = .34; dr(c); }); } break;
    case 'waves': for (let j = 0; j < 17; j++) for (let i = -1; i < 9; i++) { const x = X + i * 40 + (j % 2 ? 20 : 0), y = Y + 14 + j * 26; const dr = (k: Ctx) => { for (const q of [18, 12, 6]) { k.beginPath(); k.arc(x + 20, y + 8, q, Math.PI, 0); k.lineWidth = 2; k.stroke(); } }; j % 4 === 0 ? gold(dr) : soft(() => { c.globalAlpha = .4; dr(c); }); } break;
    case 'stars': for (let j = 0; j < 11; j++) for (let i = 0; i < 8; i++) { const x = X + 20 + i * 40 + (j % 2 ? 20 : 0) - 10, y = Y + 22 + j * 40; const dr = (k: Ctx) => { k.beginPath(); for (let q = 0; q < 16; q++) { const a = q * Math.PI / 8, d = q % 2 ? 5 : 14; k.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } k.closePath(); k.fill(); }; (i + j) % 3 === 0 ? gold(dr) : soft(() => { c.globalAlpha = .3; dr(c); }); } break;
    case 'mosaic': for (let j = 0; j < 14; j++) for (let i = 0; i < 9; i++) { const x = X + i * 33 + 13, y = Y + j * 33 + 8; soft(() => { c.globalAlpha = .12 + ((i * 7 + j * 5) % 5) * .06; c.fillRect(x - 13, y - 13, 28, 28); }); if ((i + j) % 2 === 0) gold((k) => { k.save(); k.translate(x + 1, y + 1); k.rotate(Math.PI / 4); k.lineWidth = 2.2; k.strokeRect(-8, -8, 16, 16); k.restore(); }); } break;
    case 'lotus': for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) { const x = X + 4 + i * 71, y = Y + 26 + j * 66 + (i % 2 ? 33 : 0) - 16; const dr = (k: Ctx) => { for (const a of [-1.15, -.6, 0, .6, 1.15]) { k.save(); k.translate(x, y + 14); k.rotate(a); k.beginPath(); k.moveTo(0, 0); k.bezierCurveTo(13, -12, 9, -28, 0, -36); k.bezierCurveTo(-9, -28, -13, -12, 0, 0); k.lineWidth = 2.2; k.stroke(); k.restore(); } }; gold(dr); soft(() => { c.beginPath(); c.arc(x, y - 4, 30, 0, 7); c.fill(); }); } break;
    case 'mandala': case 'sunburst': case 'seal': {
      const n = pattern === 'sunburst' ? 36 : 16; c.save(); f.save(); for (const k of [c, f]) k.translate(C, M);
      if (pattern === 'sunburst') { for (let i = 0; i < n; i += 1) { c.save(); c.rotate((i * 2 * Math.PI) / n); c.fillStyle = P.ink; c.globalAlpha = i % 2 ? .16 : 0; c.beginPath(); c.moveTo(0, 0); c.lineTo(-26, -300); c.lineTo(26, -300); c.fill(); c.restore(); } gold((k) => { for (let i = 0; i < n; i += 2) { k.save(); k.rotate((i * 2 * Math.PI) / n); k.beginPath(); k.moveTo(-1.5, -76); k.lineTo(-4, -250); k.lineTo(4, -250); k.lineTo(1.5, -76); k.fill(); k.restore(); } }); }
      const rings = pattern === 'seal' ? [60, 92, 128] : pattern === 'sunburst' ? [62] : [50, 84, 122, 164];
      for (const [q, rad] of rings.entries()) gold((k) => { const m = 8 + q * 8; for (let i = 0; i < m; i++) { k.save(); k.rotate(((i + (q % 2) * .5) * 2 * Math.PI) / m); k.beginPath(); const h = rad * .36, wd = (rad * 2 * Math.PI) / m * .40; k.moveTo(0, -rad); k.bezierCurveTo(wd, -rad - h * .35, wd * .7, -rad - h * .8, 0, -rad - h); k.bezierCurveTo(-wd * .7, -rad - h * .8, -wd, -rad - h * .35, 0, -rad); k.lineWidth = 2.4; q % 2 ? k.fill() : k.stroke(); k.restore(); } k.beginPath(); k.arc(0, 0, rad - 4, 0, 7); k.lineWidth = 2; k.stroke(); });
      c.restore(); f.restore(); break; }
    default: // jali: pierced stone screen of eight-point stars
      for (let j = 0; j < 9; j++) for (let i = 0; i < 6; i++) { const x = X + 24 + i * 48, y = Y + 17 + j * 48; gold((k) => { k.lineWidth = 2.6; for (const a of [0, Math.PI / 4]) { k.save(); k.translate(x, y); k.rotate(a); k.strokeRect(-15, -15, 30, 30); k.restore(); } }); soft(() => { c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); }); gold((k) => { k.lineWidth = 2; k.beginPath(); k.moveTo(x + 21, y); k.lineTo(x + 27, y); k.moveTo(x, y + 21); k.lineTo(x, y + 27); k.stroke(); }); }
  }
  // centre medal and frame
  if (pattern !== 'mandala') { c.fillStyle = P.a; c.beginPath(); c.arc(C, M, 52, 0, 7); c.fill(); f.fillStyle = '#000'; f.beginPath(); f.arc(C, M, 52, 0, 7); f.fill(); gold((k) => { k.lineWidth = 4; k.beginPath(); k.arc(C, M, 48, 0, 7); k.stroke(); k.lineWidth = 1.5; k.beginPath(); k.arc(C, M, 41, 0, 7); k.stroke(); }); }
  gold((k) => { k.save(); k.translate(C, M); for (let i = 0; i < 4; i++) { k.save(); k.rotate(i * Math.PI / 2); k.translate(0, -18); k.scale(.24, .24); k.translate(-50, -50); k.fill(SUITS[i]); k.restore(); } k.restore(); });
  c.restore(); f.restore(); gold((k) => { k.lineWidth = 4; rr(k, X + 6, Y + 6, W - 12, H - 12, 11); k.stroke(); }); c.restore();
}

/* ------------------------------------------------------------------ the Rangoli deck: four powder colours */
export const RANG = [
  { name: 'Kesar', main: '#e07a12', dark: '#8d3d05', light: '#ffd08a' }, { name: 'Mor', main: '#1c64ab', dark: '#0c2f63', light: '#a9d4f7' },
  { name: 'Patta', main: '#2d8541', dark: '#0f4420', light: '#bfe6a4' }, { name: 'Gulabi', main: '#c92f63', dark: '#6b0f33', light: '#ffc0d3' },
];
function kolam(c: Ctx, cx: number, cy: number, r: number, n: number, col: string, a = 1) {
  c.save(); c.translate(cx, cy); c.strokeStyle = c.fillStyle = col; c.globalAlpha = a; c.lineWidth = r * .035;
  for (let i = 0; i < n; i++) { c.save(); c.rotate((i * 2 * Math.PI) / n); c.beginPath(); c.moveTo(0, -r * .34); c.bezierCurveTo(r * .34, -r * .55, r * .24, -r * .86, 0, -r); c.bezierCurveTo(-r * .24, -r * .86, -r * .34, -r * .55, 0, -r * .34); c.stroke(); c.beginPath(); c.arc(0, -r * .70, r * .055, 0, 7); c.fill(); c.rotate(Math.PI / n); c.beginPath(); c.arc(0, -r * .92, r * .045, 0, 7); c.fill(); c.restore(); }
  c.restore();
}
/** which cell a Rangoli card uses: 4 x 13 faces, then the two wild cards */
export const rangCell = (id: number) => { const k = rcard(id); if (k.kind === 'rang') return 52; if (k.kind === 'rang4') return 53; return k.color * 13 + (k.kind === 'num' ? k.num! : k.kind === 'ruko' ? 10 : k.kind === 'ulta' ? 11 : 12); };
/** `signs`: the first letter of the colour in the free corners, for eyes that find the colours alike */
export function drawRang(c: Ctx, f: Ctx, cell: number, signs = false) {
  c.save(); c.fillStyle = '#f9f1dd'; c.fillRect(0, 0, CW, CH); const X = 16, Y = 16, W = CW - 32, H = CH - 32;
  if (cell >= 52) {
    c.save(); rr(c, X, Y, W, H, 20); c.clip(); c.fillStyle = '#17120f'; c.fillRect(X, Y, W, H);
    for (let i = 0; i < 4; i++) { c.save(); c.translate(C, M); c.rotate(-Math.PI / 4 + i * Math.PI / 2); c.fillStyle = RANG[i].main; c.beginPath(); c.moveTo(0, -14); c.bezierCurveTo(92, -46, 74, -128, 0, -172); c.bezierCurveTo(-74, -128, -92, -46, 0, -14); c.fill(); c.strokeStyle = RANG[i].light; c.lineWidth = 3; c.globalAlpha = .8; c.beginPath(); c.moveTo(0, -36); c.bezierCurveTo(58, -58, 46, -112, 0, -140); c.bezierCurveTo(-46, -112, -58, -58, 0, -36); c.stroke(); c.restore(); }
    c.restore(); both(c, f, '#e3b65a', true, (k) => { k.beginPath(); k.arc(C, M, 50, 0, 7); k.fill(); k.lineWidth = 4; rr(k, X + 7, Y + 7, W - 14, H - 14, 15); k.stroke(); });
    c.fillStyle = '#17120f'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `${cell === 53 ? 58 : 28}px ${FONT}`; c.fillText(cell === 53 ? '+4' : 'Rang', C, M + (cell === 53 ? 5 : 2));
    const cr = () => { c.fillStyle = '#fbe9c2'; c.font = `${cell === 53 ? 54 : 34}px ${FONT}`; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.fillText(cell === 53 ? '+4' : 'Rang', 34, 74); }; cr(); c.translate(CW, CH); c.rotate(Math.PI); cr(); c.restore(); return;
  }
  const col = RANG[Math.floor(cell / 13)], k = cell % 13; c.save(); rr(c, X, Y, W, H, 20); c.clip(); const g = c.createRadialGradient(C, M, 30, C, M, 280); g.addColorStop(0, col.main); g.addColorStop(1, col.dark); c.fillStyle = g; c.fillRect(X, Y, W, H);
  kolam(c, C, M, 176, 12, col.light, .55); kolam(c, C, M, 112, 8, '#fff7e3', .5); c.restore();
  c.fillStyle = '#fbf3df'; c.beginPath(); c.ellipse(C, M, 84, 100, 0, 0, 7); c.fill(); both(c, f, '#c9973f', true, (q) => { q.lineWidth = 4; q.beginPath(); q.ellipse(C, M, 90, 106, 0, 0, 7); q.stroke(); });
  const sym = (x: number, y: number, z: number, ink: string, bg: string) => {
    c.save(); c.translate(x, y); c.scale(z, z); c.fillStyle = c.strokeStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineCap = 'round'; c.lineJoin = 'round';
    if (k < 10) { c.font = `130px ${FONT}`; c.fillText(String(k), 0, 10); if (k === 6 || k === 9) c.fillRect(-26, 62, 52, 7); }
    else if (k === 10) { c.lineWidth = 17; c.beginPath(); c.arc(0, 0, 46, 0, 7); c.stroke(); c.beginPath(); c.moveTo(-32, 32); c.lineTo(32, -32); c.stroke(); }
    else if (k === 11) { c.lineWidth = 15; for (const q of [0, Math.PI]) { c.save(); c.rotate(q); c.beginPath(); c.arc(0, 0, 42, -2.5, -.5); c.stroke(); c.beginPath(); c.moveTo(53, 2); c.lineTo(22, -14); c.lineTo(56, -40); c.closePath(); c.fill(); c.restore(); } }
    else { for (const [a, b, r, fl] of [[-20, -10, -.16, 0], [18, 12, .12, 1]] as const) { c.save(); c.translate(a, b); c.rotate(r); c.lineWidth = 8; rr(c, -26, -37, 52, 74, 9); c.fillStyle = fl ? ink : bg; c.fill(); c.stroke(); c.restore(); } c.fillStyle = bg; c.font = `44px ${FONT}`; c.fillText('+2', 18, 15); }
    c.restore();
  };
  sym(C, M, k < 10 ? 1.06 : .98, col.dark, '#fbf3df');
  const cr = () => { c.fillStyle = '#fff6df'; if (k < 10) { c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = `74px ${FONT}`; c.fillText(String(k), 56, 88); if (k === 6 || k === 9) c.fillRect(42, 95, 28, 5); } else if (k === 12) { c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = `60px ${FONT}`; c.fillText('+2', 62, 84); } else sym(58, 66, .48, '#fff6df', col.dark); }; cr(); c.save(); c.translate(CW, CH); c.rotate(Math.PI); cr(); c.restore();
  if (signs) { const L = 'KMPG'[Math.floor(cell / 13)]; const tag = () => { c.fillStyle = '#fff6df'; c.beginPath(); c.arc(CW - 58, 64, 33, 0, 7); c.fill(); c.fillStyle = col.dark; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `50px ${FONT}`; c.fillText(L, CW - 58, 68); }; tag(); c.save(); c.translate(CW, CH); c.rotate(Math.PI); tag(); c.restore(); }
  c.restore();
}

/* ------------------------------------------------------------------ sheets */
export const COLS = 8, ROWS = 7; // 52 faces, two jokers, back, blank
export const CELL_BACK = 54;
export interface Sheet { col: HTMLCanvasElement; foil: HTMLCanvasElement; key: string }
export function makeSheet(deck: 'std' | 'rang', face: string, back: string, w: number): Sheet {
  const s = w / CW, h = Math.round(CH * s); const col = document.createElement('canvas'), foil = document.createElement('canvas'); col.width = COLS * w; col.height = ROWS * h; foil.width = COLS * w / 2; foil.height = ROWS * h / 2;
  const c = col.getContext('2d', { alpha: false })!, f = foil.getContext('2d', { alpha: false })!; f.fillStyle = '#000'; f.fillRect(0, 0, foil.width, foil.height);
  const at = (i: number, fn: (c: Ctx, f: Ctx) => void) => { const x = (i % COLS) * w, y = Math.floor(i / COLS) * h; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); c.scale(s, h / CH); f.save(); f.beginPath(); f.rect(x / 2, y / 2, w / 2, h / 2); f.clip(); f.translate(x / 2, y / 2); f.scale(s / 2, h / CH / 2); fn(c, f); c.restore(); f.restore(); };
  if (deck === 'std') { for (let i = 0; i < 52; i++) at(i, (a, b) => drawFace(a, b, i, face)); at(52, (a, b) => drawJoker(a, b, face)); at(53, (a, b) => drawJoker(a, b, face, true)); }
  else for (let i = 0; i < 54; i++) at(i, (a, b) => drawRang(a, b, i, face === 'signs'));
  const [, pat, pal] = back.split('.'); const mega = back === 'back.grand.royal' || back === 'back.mega.onyx';
  at(CELL_BACK, (a, b) => drawBack(a, b, mega ? 'seal' : pat, mega ? (back.endsWith('onyx') ? 'onyx' : 'royal') : pal)); at(55, (a) => { a.fillStyle = '#f7eed9'; a.fillRect(0, 0, CW, CH); });
  return { col, foil, key: [deck, face, back, w].join('|') };
}

/* pictures of single cards for the flat screens (shop, last trick, score sheets) */
const pics = new Map<string, string>();
export function cardPic(kind: 'face' | 'back' | 'rang' | 'joker', a: number | string, b = 'classic', w = 160): string {
  const key = [kind, a, b, w].join('|'); const hit = pics.get(key); if (hit) return hit;
  const cv = document.createElement('canvas'), fo = document.createElement('canvas'); cv.width = w; cv.height = Math.round(w * 1.4); fo.width = fo.height = 1; const c = cv.getContext('2d')!; c.scale(w / CW, w / CW); rr(c, 0, 0, CW, CH, 22); c.clip(); const f = fo.getContext('2d')!;
  if (kind === 'face') drawFace(c, f, a as number, b); else if (kind === 'rang') drawRang(c, f, a as number, b === 'signs'); else if (kind === 'joker') drawJoker(c, f, b, a === 1); else drawBack(c, f, String(a), b);
  const url = cv.toDataURL('image/png'); pics.set(key, url); return url;
}
