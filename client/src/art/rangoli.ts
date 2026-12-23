import { rcard } from '../../../shared/src/games/rangoli';

/*
 * Rangoli card art — our own deck, drawn as 250 x 350 SVG strings and cached.
 * An ivory card with a lacquered colour panel, a gold rule and a floor-pattern (kolam) of dots.
 * The value sits in a lotus medallion; action cards carry a drawn symbol and their name.
 * Wild cards (Rang, Rang +4) sit on night lapis with a four-colour lotus.
 */

export interface RColorStyle { name: string; main: string; light: string; dark: string; ink: string }

/** Kesar (saffron), Mor (peacock blue), Patta (leaf green), Gulabi (rose pink) */
export const RCOLORS: RColorStyle[] = [
  { name: 'Kesar', main: '#e5761a', light: '#ffc074', dark: '#7c3204', ink: '#8a3a05' },
  { name: 'Mor', main: '#1b62b5', light: '#6fb3f5', dark: '#0a2656', ink: '#0d3a7a' },
  { name: 'Patta', main: '#2f8a3c', light: '#8fd77a', dark: '#0f3d16', ink: '#14561f' },
  { name: 'Gulabi', main: '#d23474', light: '#ff9cc2', dark: '#5f0b2f', ink: '#8c1446' },
];

const W = 250, H = 350;
const cache = new Map<string, string>();

/** Small kolam dots and a petal border, in white over the colour panel. */
function kolam(op = 0.22): string {
  let s = '';
  for (let y = 46; y <= 304; y += 26) for (let x = 40; x <= 210; x += 26) {
    const off = ((y - 46) / 26) % 2 ? 13 : 0;
    if (x + off > 214) continue;
    s += `<circle cx="${x + off}" cy="${y}" r="2.1"/>`;
  }
  return `<g fill="#fff" opacity="${op}">${s}</g>`;
}

/** Lotus medallion: eight petals around a disc. */
function lotus(cx: number, cy: number, r: number, petal: string, disc: string, line: string): string {
  let p = '';
  for (let i = 0; i < 8; i++) {
    p += `<path d="M${cx} ${cy - r * 1.42} C${cx + r * 0.42} ${cy - r * 1.05} ${cx + r * 0.36} ${cy - r * 0.55} ${cx} ${cy - r * 0.4} C${cx - r * 0.36} ${cy - r * 0.55} ${cx - r * 0.42} ${cy - r * 1.05} ${cx} ${cy - r * 1.42}Z" transform="rotate(${i * 45 + 22.5} ${cx} ${cy})"/>`;
  }
  return `<g fill="${petal}" stroke="${line}" stroke-width="2">${p}</g>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${disc}" stroke="${line}" stroke-width="3"/>
    <circle cx="${cx}" cy="${cy}" r="${r - 7}" fill="none" stroke="${line}" stroke-width="1.2" opacity=".55" stroke-dasharray="2 4"/>`;
}

/* ---- symbols, drawn around (0,0) about 80 wide ---- */
const SYM = {
  ruko: (c: string) => `<circle r="30" fill="none" stroke="${c}" stroke-width="9"/><path d="M-21 21 L21 -21" stroke="${c}" stroke-width="9" stroke-linecap="round"/>`,
  ulta: (c: string) => `<g fill="none" stroke="${c}" stroke-width="8" stroke-linecap="round">
      <path d="M-26 -6 A27 27 0 0 1 20 -20"/><path d="M26 6 A27 27 0 0 1 -20 20"/></g>
      <path d="M12 -33 L30 -18 L8 -10Z" fill="${c}"/><path d="M-12 33 L-30 18 L-8 10Z" fill="${c}"/>`,
  dolo: (c: string, bg: string) => `<rect x="-30" y="-30" width="32" height="46" rx="6" fill="${bg}" stroke="${c}" stroke-width="5" transform="rotate(-12)"/>
      <rect x="-4" y="-16" width="32" height="46" rx="6" fill="${c}" stroke="${c}" stroke-width="5" transform="rotate(10)"/>
      <text x="13" y="16" text-anchor="middle" font-family="Cinzel" font-weight="900" font-size="22" fill="${bg}" transform="rotate(10)">2</text>`,
};

/** small corner glyph for a card */
function cornerGlyph(id: number, fill: string): string {
  const c = rcard(id);
  if (c.kind === 'num') return `<text x="0" y="0" text-anchor="middle" font-family="Cinzel" font-weight="900" font-size="38" fill="${fill}">${c.num}</text>`;
  if (c.kind === 'ruko') return `<g transform="translate(0 -12) scale(.42)">${SYM.ruko(fill)}</g>`;
  if (c.kind === 'ulta') return `<g transform="translate(0 -12) scale(.42)">${SYM.ulta(fill)}</g>`;
  if (c.kind === 'dolo') return `<text x="0" y="0" text-anchor="middle" font-family="Cinzel" font-weight="900" font-size="30" fill="${fill}">+2</text>`;
  if (c.kind === 'rang4') return `<text x="0" y="0" text-anchor="middle" font-family="Cinzel" font-weight="900" font-size="30" fill="${fill}">+4</text>`;
  // rang: tiny four-colour flower
  return `<g transform="translate(0 -12)">${RCOLORS.map((k, i) => `<circle cx="${[0, 8, 0, -8][i]}" cy="${[-8, 0, 8, 0][i]}" r="6.5" fill="${k.main}" stroke="#fff3d6" stroke-width="1.5"/>`).join('')}<circle r="3.5" fill="#fff3d6"/></g>`;
}

const NAME: Record<string, string> = { ruko: 'Ruko', ulta: 'Ulta', dolo: 'Do Lo', rang: 'Rang', rang4: 'Rang +4' };

export function rangoliFace(id: number): string {
  const hit = cache.get('f' + id);
  if (hit) return hit;
  const c = rcard(id);
  const wild = c.color < 0;
  const col = wild ? null : RCOLORS[c.color];
  const gid = wild ? 'rgw' : `rgp${c.color}`;
  const panelGrad = wild
    ? `<radialGradient id="${gid}" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="#2b347c"/><stop offset=".7" stop-color="#141840"/><stop offset="1" stop-color="#080a1f"/></radialGradient>`
    : `<radialGradient id="${gid}" cx=".5" cy=".38" r=".8"><stop offset="0" stop-color="${col!.light}"/><stop offset=".55" stop-color="${col!.main}"/><stop offset="1" stop-color="${col!.dark}"/></radialGradient>`;
  const gold = '#d9ad55';
  let centre: string;
  if (wild) {
    // four-colour lotus: one petal pair per colour
    let petals = '';
    for (let i = 0; i < 8; i++) {
      const k = RCOLORS[Math.floor(i / 2)];
      petals += `<path d="M125 108 C143 124 142 146 125 154 C108 146 107 124 125 108Z" fill="${k.main}" stroke="#fff3d6" stroke-width="2.5" transform="rotate(${i * 45 + 22.5} 125 172)"/>`;
    }
    centre = `${petals}<circle cx="125" cy="172" r="30" fill="#fff6e2" stroke="${gold}" stroke-width="4"/>
      ${c.kind === 'rang4'
        ? `<text x="125" y="185" text-anchor="middle" font-family="Cinzel" font-weight="900" font-size="36" fill="#141840">+4</text>`
        : `<circle cx="125" cy="172" r="10" fill="${gold}"/><circle cx="125" cy="172" r="4" fill="#fff6e2"/>`}`;
  } else {
    const ink = col!.ink;
    let inner: string;
    if (c.kind === 'num') inner = `<text x="125" y="${c.num === 1 ? 199 : 198}" text-anchor="middle" font-family="Cinzel" font-weight="900" font-size="74" fill="${ink}">${c.num}</text>`;
    else if (c.kind === 'dolo') inner = `<g transform="translate(125 172)">${SYM.dolo(ink, '#fff8ea')}</g>`;
    else inner = `<g transform="translate(125 172)">${SYM[c.kind as 'ruko' | 'ulta'](ink)}</g>`;
    centre = `${lotus(125, 172, 44, 'rgba(255,248,234,.9)', '#fff8ea', gold)}${inner}`;
  }
  const label = c.kind === 'num' ? '' : `<text x="125" y="292" text-anchor="middle" font-family="Cinzel" font-weight="700" font-size="21" letter-spacing="1" fill="#fff6e2">${NAME[c.kind]}</text>`;
  const cornerFill = '#fff8ea';
  const corner = `<g transform="translate(46 74)">${cornerGlyph(id, cornerFill)}</g>`;
  const svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>${panelGrad}
      <linearGradient id="rg-ivory" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#f1e4c6"/></linearGradient>
    </defs>
    <rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="18" fill="url(#rg-ivory)" stroke="#cbb07a" stroke-width="3"/>
    <rect x="14" y="14" width="${W - 28}" height="${H - 28}" rx="12" fill="url(#${gid})"/>
    ${kolam(wild ? 0.16 : 0.2)}
    <path d="M14 ${H / 2} Q30 ${H / 2 - 18} 14 ${H / 2 - 36} M${W - 14} ${H / 2} Q${W - 30} ${H / 2 + 18} ${W - 14} ${H / 2 + 36}" fill="none" stroke="${gold}" stroke-width="2" opacity=".7"/>
    <rect x="21" y="21" width="${W - 42}" height="${H - 42}" rx="9" fill="none" stroke="${gold}" stroke-width="2"/>
    ${centre}
    ${label}
    ${corner}<g transform="rotate(180 125 175)">${corner}</g>
  </svg>`;
  cache.set('f' + id, svg);
  return svg;
}

export function rangoliBack(): string {
  const hit = cache.get('back');
  if (hit) return hit;
  const gold = '#e8c574';
  let rings = '';
  for (let ring = 0; ring < 3; ring++) {
    const n = [8, 12, 16][ring], r = [30, 52, 74][ring], len = [14, 16, 13][ring];
    const fill = [RCOLORS[0].main, RCOLORS[3].main, RCOLORS[1].main][ring];
    for (let i = 0; i < n; i++) {
      rings += `<ellipse cx="125" cy="${175 - r}" rx="${len / 2.6}" ry="${len}" fill="${fill}" stroke="${gold}" stroke-width="1.6" transform="rotate(${(360 / n) * i + (ring % 2) * (180 / n)} 125 175)"/>`;
    }
  }
  let dots = '';
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    dots += `<circle cx="${(125 + Math.cos(a) * 96).toFixed(1)}" cy="${(175 + Math.sin(a) * 96).toFixed(1)}" r="2.6" fill="${i % 2 ? RCOLORS[2].light : gold}"/>`;
  }
  const svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="rg-back" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#24307a"/><stop offset="1" stop-color="#0a0c26"/></radialGradient></defs>
    <rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="18" fill="#fffaf0" stroke="#cbb07a" stroke-width="3"/>
    <rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="13" fill="url(#rg-back)"/>
    <rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="9" fill="none" stroke="${gold}" stroke-width="2"/>
    <rect x="24" y="24" width="${W - 48}" height="${H - 48}" rx="6" fill="none" stroke="${gold}" stroke-width="1" opacity=".5" stroke-dasharray="3 5"/>
    ${dots}${rings}
    <circle cx="125" cy="175" r="18" fill="#fff6e2" stroke="${gold}" stroke-width="3"/>
    <circle cx="125" cy="175" r="7" fill="${RCOLORS[2].main}"/>
    <text x="125" y="300" text-anchor="middle" font-family="Cinzel" font-weight="900" font-size="24" letter-spacing="3" fill="${gold}">Rangoli</text>
  </svg>`;
  cache.set('back', svg);
  return svg;
}

/** A plain-words name for a card: "Mor 7", "Kesar Ruko", "Rang +4". */
export function rangoliName(id: number): string {
  const c = rcard(id);
  if (c.kind === 'rang') return 'Rang';
  if (c.kind === 'rang4') return 'Rang +4';
  const col = RCOLORS[c.color as number].name;
  return c.kind === 'num' ? `${col} ${c.num}` : `${col} ${NAME[c.kind]}`;
}
