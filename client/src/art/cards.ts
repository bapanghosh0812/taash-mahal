import { SUIT_PATH } from './suits';
import { rankOf, suitOf, RANK_LABEL } from '../../../shared/src/cards';
import { PALETTES, type Palette } from '../../../shared/src/cosmetics';

/*
 * Card art, drawn as SVG strings in a 250 x 350 box and cached.
 * Faces: classic, four, minimal, midnight, royal, neon. Backs: 8 patterns x 8 palettes + seals.
 */

const W = 250, H = 350;

interface FaceStyle {
  bg: string; bg2: string; border: string; inner: string;
  ink: [string, string, string, string]; // per suit
  courtBg: [string, string]; courtLine: string; glow?: boolean; font: string;
}

const RED = '#d0213a', BLACK = '#17181f';
const FACE: Record<string, FaceStyle> = {
  classic: { bg: '#fffdf6', bg2: '#f3ecda', border: '#d8ccb0', inner: '#e9dfc5', ink: [BLACK, RED, BLACK, RED], courtBg: ['#fff7e3', '#f1e2bb'], courtLine: '#b8913d', font: 'Outfit' },
  four: { bg: '#ffffff', bg2: '#f1f3f7', border: '#cfd5df', inner: '#e3e7ee', ink: [BLACK, '#d0213a', '#13894a', '#1f63d6'], courtBg: ['#f7f9fc', '#e5ebf4'], courtLine: '#7c8aa3', font: 'Outfit' },
  minimal: { bg: '#fbfbfd', bg2: '#eef0f5', border: '#d9dce4', inner: '#d9dce4', ink: ['#1c1d24', '#e2364f', '#1c1d24', '#e2364f'], courtBg: ['#ffffff', '#ffffff'], courtLine: '#c9ccd6', font: 'Outfit' },
  midnight: { bg: '#1b1d29', bg2: '#11121a', border: '#3a3e58', inner: '#2a2d42', ink: ['#e9ecff', '#ff5d7a', '#e9ecff', '#ff5d7a'], courtBg: ['#24273a', '#171926'], courtLine: '#8f96c8', font: 'Outfit' },
  royal: { bg: '#fff9ea', bg2: '#f2dfae', border: '#c9a44c', inner: '#e6c879', ink: ['#2a1640', '#a3122b', '#2a1640', '#a3122b'], courtBg: ['#fff3d1', '#ecd08a'], courtLine: '#a8801f', font: 'Cinzel' },
  neon: { bg: '#0c0d16', bg2: '#05060b', border: '#2b2f52', inner: '#1b1e38', ink: ['#5ef2ff', '#ff4fd8', '#7dff8a', '#ffd23f'], courtBg: ['#121428', '#0a0b17'], courtLine: '#5ef2ff', glow: true, font: 'Outfit' },
};

const cache = new Map<string, string>();

const pip = (suit: number, x: number, y: number, size: number, color: string, flip = false) =>
  `<g transform="translate(${x - size / 2} ${y - size / 2})${flip ? ` rotate(180 ${size / 2} ${size / 2})` : ''} scale(${size / 100})"><path d="${SUIT_PATH[suit]}" fill="${color}"/></g>`;

const L = 82, C = 125, R = 168;
const PIPS: Record<number, [number, number, boolean?][]> = {
  2: [[C, 84], [C, 266, true]],
  3: [[C, 84], [C, 175], [C, 266, true]],
  4: [[L, 84], [R, 84], [L, 266, true], [R, 266, true]],
  5: [[L, 84], [R, 84], [C, 175], [L, 266, true], [R, 266, true]],
  6: [[L, 84], [R, 84], [L, 175], [R, 175], [L, 266, true], [R, 266, true]],
  7: [[L, 84], [R, 84], [C, 130], [L, 175], [R, 175], [L, 266, true], [R, 266, true]],
  8: [[L, 84], [R, 84], [C, 130], [L, 175], [R, 175], [C, 220, true], [L, 266, true], [R, 266, true]],
  9: [[L, 84], [R, 84], [L, 145], [R, 145], [C, 175], [L, 205, true], [R, 205, true], [L, 266, true], [R, 266, true]],
  10: [[L, 84], [R, 84], [C, 114], [L, 145], [R, 145], [L, 205, true], [R, 205, true], [C, 236, true], [L, 266, true], [R, 266, true]],
};

function emblem(rank: number, color: string, line: string): string {
  // drawn around (0,0), about 70 wide
  if (rank === 13) {
    return `<path d="M-34 14 L-38 -18 L-19 0 L0 -30 L19 0 L38 -18 L34 14 Z" fill="${color}" stroke="${line}" stroke-width="3" stroke-linejoin="round"/>
      <rect x="-36" y="12" width="72" height="11" rx="3" fill="${line}"/>
      <circle cx="-38" cy="-20" r="5" fill="${line}"/><circle cx="0" cy="-33" r="6" fill="${line}"/><circle cx="38" cy="-20" r="5" fill="${line}"/>
      <circle cx="0" cy="2" r="6" fill="#fff" opacity=".85"/>`;
  }
  if (rank === 12) {
    return `<path d="M-36 16 C-36 -6 -18 -22 0 -22 C18 -22 36 -6 36 16 Z" fill="${color}" stroke="${line}" stroke-width="3"/>
      <path d="M0 -36 C8 -28 10 -20 0 -12 C-10 -20 -8 -28 0 -36Z" fill="${line}"/>
      <path d="M-16 -26 C-10 -22 -8 -16 -12 -10 C-20 -14 -20 -20 -16 -26Z M16 -26 C10 -22 8 -16 12 -10 C20 -14 20 -20 16 -26Z" fill="${line}" opacity=".8"/>
      <rect x="-38" y="14" width="76" height="9" rx="4" fill="${line}"/>
      <circle cx="0" cy="2" r="7" fill="#fff" opacity=".85"/><circle cx="-20" cy="6" r="3.5" fill="#fff" opacity=".7"/><circle cx="20" cy="6" r="3.5" fill="#fff" opacity=".7"/>`;
  }
  // jack: turban with a plume (kalgi)
  return `<path d="M-32 18 C-36 -4 -20 -18 0 -18 C20 -18 36 -4 32 18 Z" fill="${color}" stroke="${line}" stroke-width="3"/>
    <path d="M-30 6 C-10 -2 10 -2 30 6" stroke="${line}" stroke-width="3" fill="none"/>
    <path d="M-30 13 C-10 6 10 6 30 13" stroke="${line}" stroke-width="2" fill="none" opacity=".7"/>
    <path d="M6 -16 C8 -34 22 -42 30 -40 C22 -34 16 -26 12 -14Z" fill="${line}"/>
    <circle cx="4" cy="-14" r="6" fill="#fff" opacity=".9" stroke="${line}" stroke-width="2"/>`;
}

function courtPanel(card: number, f: FaceStyle): string {
  const suit = suitOf(card), rank = rankOf(card), ink = f.ink[suit];
  const half = `<g>
      <g transform="translate(125 100) scale(1.15)">${emblem(rank, ink, f.courtLine)}</g>
      <text x="125" y="161" text-anchor="middle" font-family="Cinzel" font-weight="700" font-size="34" fill="${ink}" ${f.glow ? 'filter="url(#glow)"' : ''}>${RANK_LABEL[rank]}</text>
      ${pip(suit, 92, 150, 20, ink)}${pip(suit, 158, 150, 20, ink)}
    </g>`;
  return `<rect x="46" y="54" width="158" height="242" rx="10" fill="url(#court${f.courtBg[0].slice(1)})" stroke="${f.courtLine}" stroke-width="3"/>
    <rect x="53" y="61" width="144" height="228" rx="7" fill="none" stroke="${f.courtLine}" stroke-width="1.2" opacity=".7"/>
    <line x1="58" y1="175" x2="192" y2="175" stroke="${f.courtLine}" stroke-width="1.5" stroke-dasharray="4 5" opacity=".7"/>
    ${half}<g transform="rotate(180 125 175)">${half}</g>`;
}

function aceCenter(card: number, f: FaceStyle): string {
  const suit = suitOf(card), ink = f.ink[suit];
  const isSpade = suit === 0;
  const ring = isSpade
    ? `<circle cx="125" cy="175" r="78" fill="none" stroke="${f.courtLine}" stroke-width="2"/>
       <circle cx="125" cy="175" r="70" fill="none" stroke="${f.courtLine}" stroke-width="1" stroke-dasharray="3 6"/>
       ${Array.from({ length: 16 }, (_, i) => `<ellipse cx="125" cy="${175 - 86}" rx="5" ry="12" fill="${f.courtLine}" opacity=".55" transform="rotate(${i * 22.5} 125 175)"/>`).join('')}`
    : '';
  return `${ring}${pip(suit, 125, 175, isSpade ? 104 : 92, ink)}`;
}

function minimalCenter(card: number, f: FaceStyle): string {
  const suit = suitOf(card), rank = rankOf(card), ink = f.ink[suit];
  return `<text x="125" y="205" text-anchor="middle" font-family="Outfit" font-weight="800" font-size="120" fill="${ink}" ${f.glow ? 'filter="url(#glow)"' : ''}>${RANK_LABEL[rank]}</text>
    ${pip(suit, 125, 262, 46, ink)}`;
}

export function cardFace(card: number, faceId = 'classic'): string {
  const key = faceId + card;
  const hit = cache.get(key);
  if (hit) return hit;
  const f = FACE[faceId] ?? FACE.classic;
  const suit = suitOf(card), rank = rankOf(card), ink = f.ink[suit];
  const label = RANK_LABEL[rank];
  const corner = `<text x="26" y="58" text-anchor="middle" font-family="${f.font}" font-weight="700" font-size="${label.length > 1 ? 40 : 46}" letter-spacing="-2" fill="${ink}" ${f.glow ? 'filter="url(#glow)"' : ''}>${label}</text>${pip(suit, 26, 84, 28, ink)}`;
  let center: string;
  if (faceId === 'minimal' || faceId === 'neon') center = rank === 14 ? aceCenter(card, f) : rank >= 11 && faceId === 'neon' ? courtPanel(card, f) : minimalCenter(card, f);
  else if (rank === 14) center = aceCenter(card, f);
  else if (rank >= 11) center = courtPanel(card, f);
  else center = PIPS[rank].map(([x, y, fl]) => pip(suit, x, y, rank >= 9 ? 44 : 48, ink, !!fl)).join('');

  const svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg${faceId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${f.bg}"/><stop offset="1" stop-color="${f.bg2}"/></linearGradient>
      <linearGradient id="court${f.courtBg[0].slice(1)}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${f.courtBg[0]}"/><stop offset="1" stop-color="${f.courtBg[1]}"/></linearGradient>
      ${f.glow ? '<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' : ''}
    </defs>
    <rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="18" fill="url(#bg${faceId})" stroke="${f.border}" stroke-width="3"/>
    ${faceId === 'royal' ? `<rect x="9" y="9" width="${W - 18}" height="${H - 18}" rx="13" fill="none" stroke="${f.inner}" stroke-width="2"/>` : ''}
    ${center}
    <g>${corner}</g><g transform="rotate(180 125 175)">${corner}</g>
  </svg>`;
  cache.set(key, svg);
  return svg;
}

/* ---------------- backs ---------------- */

function patternDefs(id: string, pat: string, p: Palette): string {
  const c = p.c, b = p.b;
  switch (pat) {
    case 'jali':
      return `<pattern id="${id}" width="36" height="36" patternUnits="userSpaceOnUse">
        <circle cx="0" cy="0" r="18" fill="none" stroke="${c}" stroke-width="1.6" opacity=".75"/><circle cx="36" cy="0" r="18" fill="none" stroke="${c}" stroke-width="1.6" opacity=".75"/>
        <circle cx="0" cy="36" r="18" fill="none" stroke="${c}" stroke-width="1.6" opacity=".75"/><circle cx="36" cy="36" r="18" fill="none" stroke="${c}" stroke-width="1.6" opacity=".75"/>
        <circle cx="18" cy="18" r="18" fill="none" stroke="${c}" stroke-width="1.6" opacity=".75"/><circle cx="18" cy="18" r="3" fill="${c}" opacity=".9"/></pattern>`;
    case 'chevron':
      return `<pattern id="${id}" width="40" height="24" patternUnits="userSpaceOnUse">
        <path d="M0 18 L20 4 L40 18" fill="none" stroke="${c}" stroke-width="3" opacity=".8"/><path d="M0 24 L20 10 L40 24" fill="none" stroke="${b}" stroke-width="3"/></pattern>`;
    case 'waves':
      return `<pattern id="${id}" width="40" height="20" patternUnits="userSpaceOnUse">
        ${[18, 13, 8].map((r, i) => `<path d="M${20 - r} 20 A${r} ${r} 0 0 1 ${20 + r} 20" fill="${i % 2 ? b : 'none'}" stroke="${c}" stroke-width="1.6" opacity=".8"/>`).join('')}
        ${[18, 13, 8].map((r) => `<path d="M${-r} 10 A${r} ${r} 0 0 1 ${r} 10 M${40 - r} 10 A${r} ${r} 0 0 1 ${40 + r} 10" fill="none" stroke="${c}" stroke-width="1.6" opacity=".55"/>`).join('')}</pattern>`;
    case 'mosaic':
      return `<pattern id="${id}" width="30" height="30" patternUnits="userSpaceOnUse">
        <rect width="30" height="30" fill="${b}"/><path d="M15 0 L30 15 L15 30 L0 15Z" fill="${p.a}" stroke="${c}" stroke-width="1.4"/><circle cx="15" cy="15" r="3.5" fill="${c}"/></pattern>`;
    case 'lotus':
      return `<pattern id="${id}" width="44" height="40" patternUnits="userSpaceOnUse">
        <g transform="translate(22 24)" fill="none" stroke="${c}" stroke-width="1.5" opacity=".85">
        <path d="M0 -14 C7 -6 7 4 0 10 C-7 4 -7 -6 0 -14Z"/><path d="M-2 9 C-14 6 -18 -2 -16 -8 C-8 -6 -3 0 -2 9Z"/><path d="M2 9 C14 6 18 -2 16 -8 C8 -6 3 0 2 9Z"/></g>
        <circle cx="0" cy="4" r="2" fill="${c}"/><circle cx="44" cy="4" r="2" fill="${c}"/></pattern>`;
    case 'stars': {
      let s = '';
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 26; i++) s += `<circle cx="${(rnd() * 80).toFixed(1)}" cy="${(rnd() * 80).toFixed(1)}" r="${(0.6 + rnd() * 1.8).toFixed(1)}" fill="${c}" opacity="${(0.4 + rnd() * 0.6).toFixed(2)}"/>`;
      s += `<path d="M40 30 l2.2 6.8 7 0 -5.7 4.2 2.2 6.8 -5.7 -4.2 -5.7 4.2 2.2 -6.8 -5.7 -4.2 7 0z" fill="${c}"/>`;
      return `<pattern id="${id}" width="80" height="80" patternUnits="userSpaceOnUse">${s}</pattern>`;
    }
    case 'mandala':
      return `<pattern id="${id}" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="10" cy="10" r="1.6" fill="${c}" opacity=".55"/></pattern>`;
    case 'sunburst':
      return `<pattern id="${id}" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M0 8 L8 0 L16 8 L8 16Z" fill="none" stroke="${c}" stroke-width=".8" opacity=".35"/></pattern>`;
    default:
      return `<pattern id="${id}" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="12" cy="12" r="1.5" fill="${c}" opacity=".5"/></pattern>`;
  }
}

function backCenter(pat: string, p: Palette): string {
  const c = p.c;
  if (pat === 'mandala') {
    let s = '';
    for (let ring = 0; ring < 3; ring++) {
      const n = [12, 16, 24][ring], r = [34, 58, 84][ring], len = [16, 20, 18][ring];
      for (let i = 0; i < n; i++) s += `<ellipse cx="125" cy="${175 - r}" rx="${len / 3}" ry="${len}" fill="${ring === 1 ? c : 'none'}" stroke="${c}" stroke-width="1.6" opacity="${ring === 1 ? 0.55 : 0.9}" transform="rotate(${(360 / n) * i + (ring % 2) * (180 / n)} 125 175)"/>`;
    }
    return `${s}<circle cx="125" cy="175" r="22" fill="${p.a}" stroke="${c}" stroke-width="3"/><circle cx="125" cy="175" r="8" fill="${c}"/>`;
  }
  if (pat === 'sunburst') {
    let s = '';
    for (let i = 0; i < 36; i++) s += `<path d="M125 175 L${125 + Math.cos((i * 10 - 2) * Math.PI / 180) * 220} ${175 + Math.sin((i * 10 - 2) * Math.PI / 180) * 220} L${125 + Math.cos((i * 10 + 2) * Math.PI / 180) * 220} ${175 + Math.sin((i * 10 + 2) * Math.PI / 180) * 220}Z" fill="${c}" opacity="${i % 2 ? 0.18 : 0.32}"/>`;
    return `${s}<circle cx="125" cy="175" r="40" fill="${p.b}" stroke="${c}" stroke-width="4"/><path d="M125 147 l8 20 21 0 -17 12 7 20 -19 -12 -19 12 7 -20 -17 -12 21 0z" fill="${c}"/>`;
  }
  if (pat === 'seal') {
    return `<circle cx="125" cy="175" r="72" fill="${p.b}" stroke="${c}" stroke-width="5"/>
      <circle cx="125" cy="175" r="60" fill="none" stroke="${c}" stroke-width="1.5" stroke-dasharray="2 5"/>
      ${Array.from({ length: 10 }, (_, i) => `<path d="M${125 - 64} 175 c-6 -10 -2 -20 8 -24 c-2 10 0 18 -8 24z" fill="${c}" transform="rotate(${-60 + i * 13} 125 175)" opacity=".9"/>`).join('')}
      ${Array.from({ length: 10 }, (_, i) => `<path d="M${125 + 64} 175 c6 -10 2 -20 -8 -24 c2 10 0 18 8 24z" fill="${c}" transform="rotate(${60 - i * 13} 125 175)" opacity=".9"/>`).join('')}
      <path d="M93 190 L101 158 L113 172 L125 148 L137 172 L149 158 L157 190Z" fill="${c}"/><rect x="92" y="190" width="66" height="9" rx="3" fill="${c}"/>`;
  }
  // medallion with a small lotus
  return `<circle cx="125" cy="175" r="44" fill="${p.a}" stroke="${c}" stroke-width="4"/>
    <circle cx="125" cy="175" r="36" fill="none" stroke="${c}" stroke-width="1.2" opacity=".8"/>
    <g transform="translate(125 180)" fill="${c}">
      <path d="M0 -26 C11 -12 11 4 0 14 C-11 4 -11 -12 0 -26Z"/>
      <path d="M-3 13 C-20 10 -27 -2 -24 -12 C-12 -9 -5 0 -3 13Z" opacity=".85"/><path d="M3 13 C20 10 27 -2 24 -12 C12 -9 5 0 3 13Z" opacity=".85"/>
      <rect x="-18" y="14" width="36" height="4" rx="2"/></g>`;
}

export function cardBack(itemPattern: string, paletteId: string): string {
  const key = 'B' + itemPattern + paletteId;
  const hit = cache.get(key);
  if (hit) return hit;
  const p = PALETTES.find((x) => x.id === paletteId) ?? PALETTES[0];
  const pid = `pt-${itemPattern}-${p.id}`;
  const svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>${patternDefs(pid, itemPattern, p)}
      <radialGradient id="bg-${p.id}" cx=".5" cy=".45" r=".75"><stop offset="0" stop-color="${p.b}"/><stop offset="1" stop-color="${p.a}"/></radialGradient>
      <clipPath id="clip-b"><rect x="16" y="16" width="${W - 32}" height="${H - 32}" rx="10"/></clipPath>
    </defs>
    <rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="18" fill="#fffaf0" stroke="${p.c}" stroke-width="3"/>
    <rect x="9" y="9" width="${W - 18}" height="${H - 18}" rx="13" fill="url(#bg-${p.id})"/>
    <g clip-path="url(#clip-b)"><rect x="0" y="0" width="${W}" height="${H}" fill="url(#${pid})"/>${backCenter(itemPattern, p)}</g>
    <rect x="16" y="16" width="${W - 32}" height="${H - 32}" rx="10" fill="none" stroke="${p.c}" stroke-width="2.5"/>
    <rect x="22" y="22" width="${W - 44}" height="${H - 44}" rx="7" fill="none" stroke="${p.c}" stroke-width="1" opacity=".6"/>
  </svg>`;
  cache.set(key, svg);
  return svg;
}
