import type { JSX } from 'preact';
import { memo } from 'preact/compat';
import { BASES, HOME_LANES, SAFE, START_INDEX, TRACK } from '../../../shared/src/games/ludo';

/**
 * Art for Ludo: an inlaid marble board (SVG), glossy pawns and an ivory die.
 * Engine seats are colours: 0 carmine (red), 1 peacock (green), 2 saffron (yellow), 3 lapis (blue).
 */

export interface Tone { name: string; base: string; light: string; mid: string; dark: string; glow: string }

export const TONES: Tone[] = [
  { name: 'Carmine', base: '#a3173c', light: '#ff8aa0', mid: '#c41e48', dark: '#55061d', glow: 'rgba(255, 110, 140, 0.85)' },
  { name: 'Peacock', base: '#127a72', light: '#7fe8d6', mid: '#149081', dark: '#03302b', glow: 'rgba(110, 240, 215, 0.85)' },
  { name: 'Saffron', base: '#d99a22', light: '#ffeaa6', mid: '#e6a52a', dark: '#6e4204', glow: 'rgba(255, 214, 120, 0.9)' },
  { name: 'Lapis', base: '#23409e', light: '#9db8ff', mid: '#2f5ad0', dark: '#0a1855', glow: 'rgba(140, 175, 255, 0.85)' },
];

/** Point in board units (0..15, continuous) after turning the board k quarter turns clockwise. */
export function turn(x: number, y: number, k: number): [number, number] {
  let a = x, b = y;
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) { const n = 15 - b; b = a; a = n; }
  return [a, b];
}

const U = 100; // one square in SVG units

function starPath(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.44 : r;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
  }
  return 'M' + pts.join('L') + 'Z';
}

const YARD_ORIGIN: [number, number][] = [[0, 0], [9, 0], [9, 9], [0, 9]];
const TRI: [number, number][][] = [
  [[6, 6], [6, 9], [7.5, 7.5]],
  [[6, 6], [9, 6], [7.5, 7.5]],
  [[9, 6], [9, 9], [7.5, 7.5]],
  [[6, 9], [9, 9], [7.5, 7.5]],
];

function arrowFor(seat: number): { x: number; y: number; ang: number } {
  const [c, r] = TRACK[(START_INDEX[seat] + 50) % 52];
  const [lc, lr] = HOME_LANES[seat][0];
  const ang = Math.atan2(lr - r, lc - c) * 180 / Math.PI;
  return { x: (c + 0.5) * U, y: (r + 0.5) * U, ang };
}

function jaliBand(x: number, y: number, s: number, key: string) {
  // a ring of small gold lozenges around a yard's inner panel
  const out: JSX.Element[] = [];
  const n = 9;
  const step = s / n;
  for (let i = 0; i < n; i++) {
    for (const [px, py] of [[x + step * (i + 0.5), y], [x + step * (i + 0.5), y + s], [x, y + step * (i + 0.5)], [x + s, y + step * (i + 0.5)]]) {
      out.push(<path key={`${key}${i}-${px}-${py}`} d={`M${px} ${py - 9}L${px + 9} ${py}L${px} ${py + 9}L${px - 9} ${py}Z`} fill="url(#lu-gold)" opacity="0.85" />);
    }
  }
  return out;
}

/** The static board, turned so the viewer's yard sits bottom-left. */
export const LudoBoardArt = memo(function LudoBoardArt({ k, active }: { k: number; active: boolean[] }) {
  const safe = new Set(SAFE);
  const starts = new Map(START_INDEX.map((idx, s) => [idx, s]));
  const lane = new Map<string, number>();
  HOME_LANES.forEach((l, s) => l.slice(0, 5).forEach(([c, r]) => lane.set(`${c},${r}`, s)));
  return (
    <svg class="lu-board-svg" viewBox="-36 -36 1572 1572" aria-hidden="true">
      <defs>
        <linearGradient id="lu-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#fff1c6" /><stop offset="0.38" stop-color="#e8c574" /><stop offset="0.7" stop-color="#b88a36" /><stop offset="1" stop-color="#7a5418" />
        </linearGradient>
        <linearGradient id="lu-frame" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fff0c0" /><stop offset="0.25" stop-color="#d9b062" /><stop offset="0.5" stop-color="#8a5f1e" /><stop offset="0.75" stop-color="#e3be70" /><stop offset="1" stop-color="#6e4a14" />
        </linearGradient>
        <radialGradient id="lu-marble" cx="0.35" cy="0.3" r="0.9">
          <stop offset="0" stop-color="#fffaf0" /><stop offset="0.6" stop-color="#f3e8d2" /><stop offset="1" stop-color="#e2d2b2" />
        </radialGradient>
        <pattern id="lu-veins" width="600" height="600" patternUnits="userSpaceOnUse">
          <path d="M-20 80C80 40 140 160 260 120S420 40 620 110" fill="none" stroke="#bfa98a" stroke-width="2.2" opacity="0.35" />
          <path d="M-20 330C60 300 120 380 230 350S380 250 470 300 560 380 620 340" fill="none" stroke="#c9b597" stroke-width="1.6" opacity="0.4" />
          <path d="M40 620C70 520 150 500 180 430S300 360 330 260" fill="none" stroke="#b9a283" stroke-width="1.2" opacity="0.3" />
          <path d="M380 620C400 560 470 540 520 470S600 420 620 400" fill="none" stroke="#c4ae8e" stroke-width="1.4" opacity="0.35" />
        </pattern>
        {TONES.map((t, s) => (
          <>
            <linearGradient id={`lu-yard${s}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color={t.mid} /><stop offset="0.55" stop-color={t.base} /><stop offset="1" stop-color={t.dark} />
            </linearGradient>
            <linearGradient id={`lu-tile${s}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color={t.light} stop-opacity="0.55" /><stop offset="0.12" stop-color={t.mid} /><stop offset="1" stop-color={t.base} />
            </linearGradient>
            <radialGradient id={`lu-well${s}`} cx="0.5" cy="0.38" r="0.62">
              <stop offset="0" stop-color={t.dark} /><stop offset="0.75" stop-color={t.base} /><stop offset="1" stop-color={t.mid} />
            </radialGradient>
          </>
        ))}
        <radialGradient id="lu-rosette" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stop-color="#2a3a9a" /><stop offset="1" stop-color="#0b0f33" />
        </radialGradient>
      </defs>

      {/* gold frame with a lapis inlay line */}
      <rect x="-36" y="-36" width="1572" height="1572" rx="44" fill="url(#lu-frame)" />
      <rect x="-14" y="-14" width="1528" height="1528" rx="26" fill="#121640" />
      <rect x="-6" y="-6" width="1512" height="1512" rx="20" fill="none" stroke="url(#lu-gold)" stroke-width="4" />

      <g transform={`rotate(${k * 90} 750 750)`}>
        <rect x="0" y="0" width="1500" height="1500" fill="url(#lu-marble)" />
        <rect x="0" y="0" width="1500" height="1500" fill="url(#lu-veins)" />

        {/* yards */}
        {YARD_ORIGIN.map(([ox, oy], s) => {
          const x = ox * U, y = oy * U;
          return (
            <g opacity={active[s] ? 1 : 0.45}>
              <rect x={x} y={y} width={600} height={600} fill={`url(#lu-yard${s})`} />
              <rect x={x + 18} y={y + 18} width={564} height={564} fill="none" stroke="url(#lu-gold)" stroke-width="5" />
              <rect x={x + 30} y={y + 30} width={540} height={540} fill="none" stroke="rgba(255,240,200,0.25)" stroke-width="2" />
              <rect x={x + 85} y={y + 85} width={430} height={430} rx="34" fill="rgba(0,0,0,0.35)" transform="translate(4 8)" />
              <rect x={x + 85} y={y + 85} width={430} height={430} rx="34" fill="url(#lu-marble)" stroke="url(#lu-gold)" stroke-width="7" />
              <rect x={x + 85} y={y + 85} width={430} height={430} rx="34" fill="url(#lu-veins)" />
              {jaliBand(x + 118, y + 118, 364, `j${s}`)}
              <circle cx={x + 300} cy={y + 300} r="46" fill="none" stroke="url(#lu-gold)" stroke-width="3" opacity="0.6" />
              <path d={starPath(x + 300, y + 300, 34)} fill={TONES[s].base} opacity="0.22" />
              {BASES[s].map(([c, r]) => (
                <g>
                  <circle cx={(c + 0.5) * U} cy={(r + 0.5) * U} r="64" fill="url(#lu-gold)" />
                  <circle cx={(c + 0.5) * U} cy={(r + 0.5) * U} r="55" fill={`url(#lu-well${s})`} />
                  <ellipse cx={(c + 0.5) * U} cy={(r + 0.5) * U - 26} rx="34" ry="12" fill="rgba(0,0,0,0.35)" />
                  <circle cx={(c + 0.5) * U} cy={(r + 0.5) * U} r="55" fill="none" stroke="rgba(0,0,0,0.45)" stroke-width="6" />
                </g>
              ))}
            </g>
          );
        })}

        {/* track and home lanes */}
        {TRACK.map(([c, r], idx) => {
          const st = starts.get(idx);
          const fill = st !== undefined ? `url(#lu-tile${st})` : 'transparent';
          return (
            <g>
              <rect x={c * U} y={r * U} width={U} height={U} fill={fill} stroke="#b08a4e" stroke-width="3.5" />
              <rect x={c * U + 5} y={r * U + 5} width={U - 10} height={U - 10} fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="2" />
              {safe.has(idx) && (
                <path d={starPath((c + 0.5) * U, (r + 0.5) * U, 30)} fill={st !== undefined ? '#fff6e0' : 'url(#lu-gold)'} stroke={st !== undefined ? 'rgba(0,0,0,0.35)' : '#6b4a14'} stroke-width="3" />
              )}
            </g>
          );
        })}
        {[...lane.entries()].map(([key, s]) => {
          const [c, r] = key.split(',').map(Number);
          return (
            <g>
              <rect x={c * U} y={r * U} width={U} height={U} fill={`url(#lu-tile${s})`} stroke="#b08a4e" stroke-width="3.5" opacity={active[s] ? 1 : 0.5} />
              <rect x={c * U + 5} y={r * U + 5} width={U - 10} height={U - 10} fill="none" stroke="rgba(255,255,255,0.3)" stroke-width="2" />
            </g>
          );
        })}
        {[0, 1, 2, 3].map((s) => {
          const a = arrowFor(s);
          return (
            <g transform={`translate(${a.x} ${a.y}) rotate(${a.ang})`} opacity={active[s] ? 0.9 : 0.35}>
              <path d="M-26 -12H6V-26L32 0 6 26V12H-26Z" fill={TONES[s].base} stroke="rgba(0,0,0,0.3)" stroke-width="3" />
            </g>
          );
        })}

        {/* home: four triangles meeting at a rosette */}
        <rect x={600} y={600} width={300} height={300} fill="#141840" />
        {TRI.map((pts, s) => (
          <polygon points={pts.map(([x, y]) => `${x * U},${y * U}`).join(' ')} fill={`url(#lu-yard${s})`} stroke="url(#lu-gold)" stroke-width="6" stroke-linejoin="round" opacity={active[s] ? 1 : 0.5} />
        ))}
        <rect x={600} y={600} width={300} height={300} fill="none" stroke="url(#lu-gold)" stroke-width="8" />
        <circle cx="750" cy="750" r="44" fill="url(#lu-gold)" />
        <circle cx="750" cy="750" r="34" fill="url(#lu-rosette)" />
        <path d={starPath(750, 750, 26)} fill="url(#lu-gold)" />
      </g>

      {/* lamp light falling from the top left, and a soft edge shade */}
      <rect x="0" y="0" width="1500" height="1500" fill="url(#lu-light)" pointer-events="none" />
      <defs>
        <radialGradient id="lu-light" cx="0.28" cy="0.15" r="1.05">
          <stop offset="0" stop-color="#fff6dc" stop-opacity="0.22" /><stop offset="0.5" stop-color="#fff6dc" stop-opacity="0" /><stop offset="1" stop-color="#000" stop-opacity="0.28" />
        </radialGradient>
      </defs>
    </svg>
  );
});

/** A glossy standing pawn for one colour. */
export function Pawn({ seat }: { seat: number }) {
  const t = TONES[seat];
  const id = `lu-p${seat}`;
  return (
    <svg class="lu-pawn-svg" viewBox="0 0 40 58" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}h`} cx="0.36" cy="0.3" r="0.75">
          <stop offset="0" stop-color="#fff" stop-opacity="0.95" /><stop offset="0.16" stop-color={t.light} /><stop offset="0.6" stop-color={t.mid} /><stop offset="1" stop-color={t.dark} />
        </radialGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color={t.dark} /><stop offset="0.3" stop-color={t.light} /><stop offset="0.55" stop-color={t.mid} /><stop offset="1" stop-color={t.dark} />
        </linearGradient>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#7a5418" /><stop offset="0.35" stop-color="#fff1c6" /><stop offset="0.65" stop-color="#e8c574" /><stop offset="1" stop-color="#6b4a14" />
        </linearGradient>
      </defs>
      <ellipse cx="20" cy="53" rx="16" ry="4.6" fill="rgba(0,0,0,0.45)" />
      <path d="M5 50C5 46 9 44 20 44S35 46 35 50 30 55 20 55 5 54 5 50Z" fill={`url(#${id}b)`} />
      <path d="M5 49.5C6 47 11 45.6 20 45.6S34 47 35 49.5" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1" />
      <path d="M10 46C13 38 15 31 16 24H24C25 31 27 38 30 46Z" fill={`url(#${id}b)`} />
      <ellipse cx="20" cy="24" rx="7.6" ry="2.6" fill={`url(#${id}g)`} />
      <circle cx="20" cy="14.5" r="10" fill={`url(#${id}h)`} />
      <ellipse cx="16.4" cy="10.6" rx="3.6" ry="2.4" fill="#fff" opacity="0.75" transform="rotate(-30 16.4 10.6)" />
      <path d="M14 30C14.6 36 13 41 11.5 45" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.4" stroke-linecap="round" />
    </svg>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

function Face({ n, cls }: { n: number; cls: string }) {
  return (
    <div class={`lu-face ${cls}`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {PIPS[n].map(([x, y]) => (
          <>
            <circle cx={x} cy={y + 1.5} r={n === 1 ? 13 : 9.5} fill="rgba(255,255,255,0.7)" />
            <circle cx={x} cy={y} r={n === 1 ? 13 : 9.5} fill={n === 1 ? '#a3173c' : '#1b1f4a'} />
            <circle cx={x - 2.5} cy={y - 3} r={n === 1 ? 4 : 3} fill="rgba(255,255,255,0.35)" />
          </>
        ))}
      </svg>
    </div>
  );
}

/** Rotation that brings face `n` to the front of the cube. */
const SHOW: Record<number, [number, number]> = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };

/**
 * An ivory die drawn as a CSS cube. `roll` changes each time it is thrown, which replays the tumble.
 * The face showing `n` points to the front (towards the viewer, or up when it lies on the board).
 */
export function Die({ n, roll, cls = '', style }: { n: number; roll?: string | number; cls?: string; style?: JSX.CSSProperties }) {
  const [rx, ry] = SHOW[n] ?? SHOW[1];
  return (
    <div class={`lu-die ${cls}`} style={style}>
      <div class={'lu-cube' + (roll !== undefined ? ' tumble' : '')} key={roll ?? 'still'} style={{ '--rx': `${rx}deg`, '--ry': `${ry}deg` } as JSX.CSSProperties}>
        <Face n={1} cls="f1" /><Face n={6} cls="f6" /><Face n={3} cls="f3" /><Face n={4} cls="f4" /><Face n={2} cls="f2" /><Face n={5} cls="f5" />
      </div>
    </div>
  );
}

/** A small flat star icon for buttons and notes. */
export function StarIcon({ size = 14 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true"><path d={starPath(50, 54, 46)} fill="currentColor" /></svg>;
}
