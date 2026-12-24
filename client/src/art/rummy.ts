/*
 * Rummy art: the printed joker (card ids 104 and 105), drawn in the same 250 x 350 box as the
 * standard faces so it lines up with them in a hand. Our own design: a palace jester's crown over
 * a lotus medallion, with gold crown corners.
 */

const cache = new Map<string, string>();

export function printedJoker(dark = false): string {
  const key = dark ? 'd' : 'l';
  const hit = cache.get(key);
  if (hit) return hit;
  const bg = dark ? ['#1d2150', '#0b0d26'] : ['#fffaf0', '#f2e3bd'];
  const ink = dark ? '#f3d27e' : '#7a1430';
  const gold = '#c89a3c';
  const petals = Array.from({ length: 12 }, (_, i) =>
    `<ellipse cx="125" cy="128" rx="7" ry="22" fill="${i % 2 ? '#127a72' : '#a3173c'}" opacity=".85" transform="rotate(${i * 30} 125 175)"/>`).join('');
  const dots = Array.from({ length: 24 }, (_, i) => {
    const a = (i * 15 * Math.PI) / 180;
    return `<circle cx="${(125 + Math.cos(a) * 70).toFixed(1)}" cy="${(175 + Math.sin(a) * 70).toFixed(1)}" r="2.6" fill="${gold}"/>`;
  }).join('');
  const corner = `<text x="27" y="50" text-anchor="middle" font-family="Cinzel" font-weight="900" font-size="34" fill="${ink}">J</text>
    <path d="M14 62 L18 78 L27 70 L36 78 L40 62 L33 68 L27 58 L21 68Z" fill="${gold}"/>`;
  const svg = `<svg viewBox="0 0 250 350" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="rmj-bg${key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient>
      <radialGradient id="rmj-md" cx=".5" cy=".45" r=".6"><stop offset="0" stop-color="#fff3cf"/><stop offset=".6" stop-color="#e8c574"/><stop offset="1" stop-color="#9a6a20"/></radialGradient>
    </defs>
    <rect x="1.5" y="1.5" width="247" height="347" rx="18" fill="url(#rmj-bg${key})" stroke="${gold}" stroke-width="3"/>
    <rect x="10" y="10" width="230" height="330" rx="13" fill="none" stroke="${gold}" stroke-width="1.5" opacity=".7"/>
    ${dots}
    ${petals}
    <circle cx="125" cy="175" r="44" fill="url(#rmj-md)" stroke="#7a5418" stroke-width="3"/>
    <path d="M95 192 L90 156 L108 172 L125 140 L142 172 L160 156 L155 192Z" fill="#a3173c" stroke="#5c0b20" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="90" cy="153" r="6" fill="#127a72" stroke="#5c0b20" stroke-width="2"/><circle cx="125" cy="137" r="7" fill="#e8c574" stroke="#5c0b20" stroke-width="2"/><circle cx="160" cy="153" r="6" fill="#127a72" stroke="#5c0b20" stroke-width="2"/>
    <rect x="93" y="190" width="64" height="10" rx="4" fill="#5c0b20"/>
    <circle cx="125" cy="180" r="6" fill="#fff7e0"/>
    <text x="125" y="278" text-anchor="middle" font-family="Cinzel" font-weight="900" font-size="30" letter-spacing="3" fill="${ink}">Joker</text>
    <g>${corner}</g><g transform="rotate(180 125 175)">${corner}</g>
  </svg>`;
  cache.set(key, svg);
  return svg;
}
