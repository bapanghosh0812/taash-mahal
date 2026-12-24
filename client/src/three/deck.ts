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

interface Face { bg: string; bg2: string; ink: string[]; foil: boolean; tint: string[]; gold: string; keyline: string | null; plain?: boolean; glow?: boolean }
/* Quiet on the eyes: matt paper that never turns white, ink a step away from black, brick red instead of signal red. */
const RED = '#a5392f', BLK = '#322f38';
const FACES: Record<string, Face> = {
  classic: { bg: '#ebe0c8', bg2: '#e1d4b7', ink: [BLK, RED, BLK, RED], foil: false, tint: ['#c6c9cd', '#dfc1b0', '#c3ceb9', '#e2cb9c'], gold: '#b7925a', keyline: null },
  four: { bg: '#ebe2cf', bg2: '#e1d6bf', ink: [BLK, RED, '#2f6f50', '#365f95'], foil: false, tint: ['#c6c9cd', '#dfc1b0', '#c3ceb9', '#c2cddb'], gold: '#b7925a', keyline: null },
  dark: { bg: '#2f2d33', bg2: '#262429', ink: ['#ddd2ba', '#dd8b77', '#ddd2ba', '#dd8b77'], foil: false, tint: ['#3d4451', '#523c3c', '#3a4a41', '#54462f'], gold: '#9a7c4c', keyline: null },
  dark4: { bg: '#2f2d33', bg2: '#262429', ink: ['#ddd2ba', '#dd8b77', '#8fc3a0', '#8fb3dc'], foil: false, tint: ['#3d4451', '#523c3c', '#3a4a41', '#38465a'], gold: '#9a7c4c', keyline: null },
  minimal: { bg: '#efe8da', bg2: '#e8dfcd', ink: ['#3b3940', '#b0503f', '#3b3940', '#b0503f'], foil: false, tint: ['#efe8da', '#efe8da', '#efe8da', '#efe8da'], gold: '#b7925a', keyline: null, plain: true },
  midnight: { bg: '#1f2643', bg2: '#151a31', ink: ['#e2d6b8', '#e78877', '#e2d6b8', '#e78877'], foil: true, tint: ['#2b3560', '#4a2a3c', '#254544', '#4b3a34'], gold: '#c9a55c', keyline: '#c9a55c' },
  royal: { bg: '#ead9b0', bg2: '#dfc78f', ink: ['#2f2a4c', '#93302c', '#2f2a4c', '#93302c'], foil: true, tint: ['#c3c2cc', '#dcb397', '#bcc6a5', '#e0c07c'], gold: '#b0833a', keyline: '#b0833a' },
  neon: { bg: '#1b1824', bg2: '#131119', ink: ['#86d3e2', '#ee8ba0', '#9be0ab', '#ecc873'], foil: false, tint: ['#1f323b', '#3a2430', '#22372a', '#3a3120'], gold: '#6d6680', keyline: null, glow: true },
};

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function suit(c: Ctx, s: number, x: number, y: number, size: number, flip = false) { c.save(); c.translate(x, y); if (flip) c.rotate(Math.PI); c.scale(size / 100, size / 100); c.translate(-50, -50); c.fill(SUITS[s]); c.restore(); }
/** draws the same thing on the colour sheet and on the foil mask */
function both(c: Ctx, f: Ctx, gold: string, on: boolean, fn: (k: Ctx) => void) { c.save(); c.strokeStyle = c.fillStyle = gold; fn(c); c.restore(); if (on) { f.save(); f.strokeStyle = f.fillStyle = '#fff'; fn(f); f.restore(); } }

const C = 160, M = CH / 2;

function paper(c: Ctx, f: Face) {
  const g = c.createLinearGradient(0, 0, CW * .4, CH); g.addColorStop(0, f.bg); g.addColorStop(1, f.bg2); c.fillStyle = g; c.fillRect(0, 0, CW, CH);
}
/** cusped window outline */
function win(c: Ctx, x: number, y: number, w: number, h: number) {
  const s = y + h * .40, k = 5; c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, s);
  for (let i = 0; i < k; i++) { const a0 = Math.PI - (i / k) * Math.PI, a1 = Math.PI - ((i + 1) / k) * Math.PI; const p = (a: number) => [x + w / 2 + Math.cos(a) * w / 2, s - Math.sin(a) ** .9 * h * .36] as const; const [ax, ay] = p(a0), [bx, by] = p(a1); const mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay; c.quadraticCurveTo(mx + dy * .42, my - dx * .42, bx, by); }
  c.lineTo(x + w, y + h); c.closePath();
}

/** One big index where the thumb holds the card, one picture or one sign below it. Nothing is printed twice. */
export function drawFace(c: Ctx, f: Ctx, card: number, style = 'classic') {
  const F = FACES[style] ?? FACES.classic, s = Math.floor(card / 13), r = card % 13 + 2, ink = F.ink[s], lab = RANK[card % 13];
  c.save(); paper(c, F);
  if (F.keyline) both(c, f, F.keyline, F.foil, (k) => { k.lineWidth = 3; rr(k, 13, 13, CW - 26, CH - 26, 16); k.stroke(); if (style === 'royal') { k.lineWidth = 1.5; rr(k, 20, 20, CW - 40, CH - 40, 11); k.stroke(); } });
  if (r === 14) {
    const x = C, y = 292; if (!F.plain) both(c, f, F.gold, F.foil, (k) => { k.globalAlpha = .5; k.lineWidth = 3; k.beginPath(); k.arc(x, y, 104, 0, 7); k.stroke(); for (let i = 0; i < 16; i++) { k.save(); k.translate(x, y); k.rotate((i * Math.PI) / 8); k.beginPath(); k.ellipse(0, -116, 4.5, 7, 0, 0, 7); k.fill(); k.restore(); } });
    c.fillStyle = ink; suit(c, s, x, y + (s === 1 ? 5 : 0), F.plain ? 190 : 150);
  } else if (r >= 11 && !F.plain) {
    const x = 42, w = 236, y = 112; c.save(); if (F.keyline) { rr(c, 21, 21, CW - 42, CH - 42, 10); c.clip(); }
    c.save(); win(c, x, y, w, CH - y); c.fillStyle = F.tint[s]; c.fill(); c.restore();
    if (courts) { const q = courts.naturalWidth / 4, z = 330; c.drawImage(courts, s * q + 5, (13 - r) * q + 8, q - 10, q - 10, -8, CH - z + 1, z, z); }
    c.restore();
  } else { c.fillStyle = ink; c.globalAlpha = .92; suit(c, s, C, 300, r >= 11 ? 180 : 164); c.globalAlpha = 1; }
  if (F.glow) { c.shadowColor = ink; c.shadowBlur = 9; }
  c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = `640 ${lab === '10' ? 104 : 116}px ${UI}`; c.save(); c.translate(lab === '10' ? 64 : 58, 104); if (lab === '10') c.scale(.80, 1); c.fillText(lab, 0, 0); c.restore(); suit(c, s, 58, 150, 62);
  c.restore();
}

export function drawJoker(c: Ctx, f: Ctx, style = 'classic', red = false) {
  const F = FACES[style] ?? FACES.classic; c.save(); paper(c, F); const ink = red ? F.ink[1] : F.ink[0], y = 268;
  const cols = ['#a5392f', '#c98a34', '#4a7a5c', '#4a5f8f']; // a clown's cap made of four suits
  both(c, f, F.gold, F.foil, (k) => { k.globalAlpha = .5; k.lineWidth = 3; k.beginPath(); k.arc(C + 10, y, 124, 0, 7); k.stroke(); });
  for (let i = 0; i < 4; i++) { c.save(); c.translate(C + 10, y); c.rotate(-Math.PI / 4 + i * Math.PI / 2); c.fillStyle = cols[i]; c.beginPath(); c.moveTo(-40, 0); c.quadraticCurveTo(-50, -62, 0, -90); c.quadraticCurveTo(50, -62, 40, 0); c.closePath(); c.fill(); c.fillStyle = '#efe3c9'; suit(c, i, 0, -48, 36); c.restore(); }
  c.fillStyle = F.gold; c.beginPath(); c.arc(C + 10, y, 25, 0, 7); c.fill();
  c.fillStyle = ink; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.font = `680 58px ${UI}`; c.fillText('Joker', 26, 78); c.restore();
}

export function drawBack(c: Ctx, f: Ctx, pattern = 'jali', palette = 'royal') {
  const P = PALETTES.find((p) => p.id === palette) ?? PALETTES[0];
  c.save(); c.fillStyle = '#e6dabf'; c.fillRect(0, 0, CW, CH); const X = 15, Y = 15, W = CW - 30, H = CH - 30;
  c.save(); rr(c, X, Y, W, H, 16); c.clip(); const g = c.createRadialGradient(C, M, 20, C, M, 270); g.addColorStop(0, P.b); g.addColorStop(1, P.a); c.fillStyle = g; c.fillRect(X, Y, W, H);
  f.save(); rr(f, X, Y, W, H, 16); f.clip();
  const gold = (fn: (k: Ctx) => void) => { c.save(); f.save(); c.globalAlpha = .66; f.globalAlpha = .30; both(c, f, P.c, true, fn); c.restore(); f.restore(); }; const soft = (fn: () => void) => { c.save(); c.strokeStyle = c.fillStyle = P.ink; c.globalAlpha = .17; fn(); c.restore(); };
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
      for (let j = 0; j < 6; j++) for (let i = 0; i < 4; i++) { const x = X + 36.5 + i * 72.4, y = Y + 27 + j * 72.8; gold((k) => { k.lineWidth = 3.4; for (const a of [0, Math.PI / 4]) { k.save(); k.translate(x, y); k.rotate(a); k.strokeRect(-23, -23, 46, 46); k.restore(); } }); soft(() => { c.beginPath(); c.arc(x, y, 10, 0, 7); c.fill(); }); }
  }
  // centre medal and frame
  if (pattern !== 'mandala') { c.fillStyle = P.a; c.beginPath(); c.arc(C, M, 52, 0, 7); c.fill(); f.fillStyle = '#000'; f.beginPath(); f.arc(C, M, 52, 0, 7); f.fill(); gold((k) => { k.lineWidth = 4; k.beginPath(); k.arc(C, M, 48, 0, 7); k.stroke(); k.lineWidth = 1.5; k.beginPath(); k.arc(C, M, 41, 0, 7); k.stroke(); }); }
  gold((k) => { k.save(); k.translate(C, M); for (let i = 0; i < 4; i++) { k.save(); k.rotate(i * Math.PI / 2); k.translate(0, -18); k.scale(.24, .24); k.translate(-50, -50); k.fill(SUITS[i]); k.restore(); } k.restore(); });
  c.restore(); f.restore(); gold((k) => { k.lineWidth = 4; rr(k, X + 6, Y + 6, W - 12, H - 12, 11); k.stroke(); }); c.restore();
}

/* ------------------------------------------------------------------ the Rangoli deck: four powder colours */
export const RANG = [
  { name: 'Kesar', main: '#c9803a', dark: '#a9642a', light: '#f0cd9c' }, { name: 'Mor', main: '#4c7dab', dark: '#386491', light: '#b9d3e8' },
  { name: 'Patta', main: '#5a9067', dark: '#437550', light: '#c3dfc0' }, { name: 'Gulabi', main: '#b85f7c', dark: '#994764', light: '#eec3d0' },
];
function kolam(c: Ctx, cx: number, cy: number, r: number, n: number, col: string, a = 1) {
  c.save(); c.translate(cx, cy); c.strokeStyle = c.fillStyle = col; c.globalAlpha = a; c.lineWidth = r * .035;
  for (let i = 0; i < n; i++) { c.save(); c.rotate((i * 2 * Math.PI) / n); c.beginPath(); c.moveTo(0, -r * .34); c.bezierCurveTo(r * .34, -r * .55, r * .24, -r * .86, 0, -r); c.bezierCurveTo(-r * .24, -r * .86, -r * .34, -r * .55, 0, -r * .34); c.stroke(); c.beginPath(); c.arc(0, -r * .70, r * .055, 0, 7); c.fill(); c.rotate(Math.PI / n); c.beginPath(); c.arc(0, -r * .92, r * .045, 0, 7); c.fill(); c.restore(); }
  c.restore();
}
/** which cell a Rangoli card uses: 4 x 13 faces, then the two wild cards */
export const rangCell = (id: number) => { const k = rcard(id); if (k.kind === 'rang') return 52; if (k.kind === 'rang4') return 53; return k.color * 13 + (k.kind === 'num' ? k.num! : k.kind === 'ruko' ? 10 : k.kind === 'ulta' ? 11 : 12); };
/** `signs`: the first letter of the colour in the free corners, for eyes that find the colours alike */
export function drawRang(c: Ctx, f: Ctx, cell: number, signs = false, night = false) {
  const edge = night ? '#2a282d' : '#e8dcc3', cream = '#f3e8d2'; c.save(); c.fillStyle = edge; c.fillRect(0, 0, CW, CH); const X = 14, Y = 14, W = CW - 28, H = CH - 28;
  if (cell >= 52) {
    c.save(); rr(c, X, Y, W, H, 20); c.clip(); c.fillStyle = '#35303a'; c.fillRect(X, Y, W, H);
    for (let i = 0; i < 4; i++) { c.save(); c.translate(C + 8, M + 46); c.rotate(-Math.PI / 4 + i * Math.PI / 2); c.fillStyle = RANG[i].main; c.beginPath(); c.moveTo(0, -14); c.bezierCurveTo(84, -42, 68, -116, 0, -156); c.bezierCurveTo(-68, -116, -84, -42, 0, -14); c.fill(); c.restore(); }
    c.fillStyle = '#35303a'; c.beginPath(); c.arc(C + 8, M + 46, 44, 0, 7); c.fill(); c.restore();
    c.fillStyle = cream; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `680 ${cell === 53 ? 52 : 25}px ${UI}`; c.fillText(cell === 53 ? '+4' : 'Rang', C + 8, M + 49);
    c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.font = `680 ${cell === 53 ? 88 : 54}px ${UI}`; c.fillText(cell === 53 ? '+4' : 'Rang', 32, cell === 53 ? 96 : 76); c.restore(); return;
  }
  const col = RANG[Math.floor(cell / 13)], k = cell % 13; c.save(); rr(c, X, Y, W, H, 20); c.clip(); const g = c.createLinearGradient(0, Y, 0, Y + H); g.addColorStop(0, night ? col.dark : col.main); g.addColorStop(1, col.dark); c.fillStyle = g; c.fillRect(X, Y, W, H);
  kolam(c, C - 6, M + 52, 150, 10, col.light, .30); c.restore();
  const sym = (x: number, y: number, z: number, ink: string, bg: string) => {
    c.save(); c.translate(x, y); c.scale(z, z); c.fillStyle = c.strokeStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineCap = 'round'; c.lineJoin = 'round';
    if (k < 10) { c.font = `660 136px ${UI}`; c.fillText(String(k), 0, 10); if (k === 6 || k === 9) c.fillRect(-28, 58, 56, 8); }
    else if (k === 10) { c.lineWidth = 17; c.beginPath(); c.arc(0, 0, 46, 0, 7); c.stroke(); c.beginPath(); c.moveTo(-32, 32); c.lineTo(32, -32); c.stroke(); }
    else if (k === 11) { c.lineWidth = 15; for (const q of [0, Math.PI]) { c.save(); c.rotate(q); c.beginPath(); c.arc(0, 0, 42, -2.5, -.5); c.stroke(); c.beginPath(); c.moveTo(53, 2); c.lineTo(22, -14); c.lineTo(56, -40); c.closePath(); c.fill(); c.restore(); } }
    else { for (const [a, b, r, fl] of [[-20, -10, -.16, 0], [18, 12, .12, 1]] as const) { c.save(); c.translate(a, b); c.rotate(r); c.lineWidth = 8; rr(c, -26, -37, 52, 74, 9); c.fillStyle = fl ? ink : bg; c.fill(); c.stroke(); c.restore(); } c.fillStyle = bg; c.font = `700 42px ${UI}`; c.fillText('+2', 18, 15); }
    c.restore();
  };
  sym(C - 6, M + 52, 1.12, cream, col.dark);
  c.fillStyle = cream; if (k < 10) { c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = `660 100px ${UI}`; c.fillText(String(k), 60, 102); if (k === 6 || k === 9) c.fillRect(39, 110, 42, 6); } else if (k === 12) { c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.font = `660 82px ${UI}`; c.fillText('+2', 30, 94); } else sym(66, 72, .62, cream, col.dark);
  if (signs) { const L = 'KMPG'[Math.floor(cell / 13)]; c.fillStyle = cream; c.beginPath(); c.arc(CW - 56, 60, 31, 0, 7); c.fill(); c.fillStyle = col.dark; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `720 46px ${UI}`; c.fillText(L, CW - 56, 64); }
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
  else for (let i = 0; i < 54; i++) at(i, (a, b) => drawRang(a, b, i, face.includes('signs'), face.startsWith('dark')));
  const [, pat, pal] = back.split('.'); const mega = back === 'back.grand.royal' || back === 'back.mega.onyx';
  at(CELL_BACK, (a, b) => drawBack(a, b, mega ? 'seal' : pat, mega ? (back.endsWith('onyx') ? 'onyx' : 'royal') : pal)); at(55, (a) => { a.fillStyle = face.startsWith('dark') || face === 'midnight' || face === 'neon' ? '#201e23' : '#e6dabf'; a.fillRect(0, 0, CW, CH); });
  return { col, foil, key: [deck, face, back, w].join('|') };
}

/* pictures of single cards for the flat screens (shop, last trick, score sheets) */
const pics = new Map<string, string>();
export function cardPic(kind: 'face' | 'back' | 'rang' | 'joker', a: number | string, b = 'classic', w = 160): string {
  const key = [kind, a, b, w].join('|'); const hit = pics.get(key); if (hit) return hit;
  const cv = document.createElement('canvas'), fo = document.createElement('canvas'); cv.width = w; cv.height = Math.round(w * 1.4); fo.width = fo.height = 1; const c = cv.getContext('2d')!; c.scale(w / CW, w / CW); rr(c, 0, 0, CW, CH, 22); c.clip(); const f = fo.getContext('2d')!;
  if (kind === 'face') drawFace(c, f, a as number, b); else if (kind === 'rang') drawRang(c, f, a as number, b.includes('signs'), b.startsWith('dark')); else if (kind === 'joker') drawJoker(c, f, b, a === 1); else drawBack(c, f, String(a), b);
  const url = cv.toDataURL('image/png'); pics.set(key, url); return url;
}
