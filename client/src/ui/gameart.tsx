import type { JSX } from 'preact';
import { SUIT_PATH } from '../art/suits';
import type { GameId } from '../../../shared/src/games/types';

/* Small hand-drawn scenes for each game's lobby arch, all vector so they stay sharp. */

const INK = ['#17181f', '#c41e3a', '#17181f', '#c41e3a'];

function Mini({ x, y, rot = 0, rank, suit, w = 34 }: { x: number; y: number; rot?: number; rank: string; suit: number; w?: number }) {
  const h = w * 1.4;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={w * 0.1} fill="#fffaf0" stroke="#c9b58a" stroke-width="1" />
      <text x={-w / 2 + 4} y={-h / 2 + 11} font-size="10" font-weight="800" fill={INK[suit]} font-family="Outfit">{rank}</text>
      <g transform={`translate(${-w * 0.26} ${-w * 0.2}) scale(${w * 0.0052})`}><path d={SUIT_PATH[suit]} fill={INK[suit]} /></g>
    </g>
  );
}

function Chip({ x, y, c = '#c41e3a', n = 4 }: { x: number; y: number; c?: string; n?: number }) {
  return (
    <g>
      {Array.from({ length: n }, (_, i) => (
        <g transform={`translate(${x} ${y - i * 4})`}>
          <ellipse rx="13" ry="5" cy="2" fill="#000" opacity=".35" />
          <ellipse rx="13" ry="5" fill={c} stroke="#fff" stroke-width="1.6" stroke-dasharray="4 3" />
        </g>
      ))}
    </g>
  );
}

const SCENES: Record<GameId, () => JSX.Element> = {
  callbreak: () => <><Mini x={36} y={70} rot={-18} rank="Q" suit={0} /><Mini x={50} y={64} rank="K" suit={0} /><Mini x={64} y={70} rot={18} rank="A" suit={0} /></>,
  rummy: () => <><Mini x={30} y={66} rank="7" suit={1} /><Mini x={50} y={66} rank="8" suit={1} /><Mini x={70} y={66} rank="9" suit={1} /><path d="M18 95h64" stroke="#e8c574" stroke-width="2" stroke-linecap="round" opacity=".7" /></>,
  teenpatti: () => <><Mini x={40} y={62} rot={-14} rank="A" suit={3} /><Mini x={52} y={58} rank="A" suit={2} /><Mini x={64} y={62} rot={14} rank="A" suit={1} /><Chip x={30} y={100} c="#127a72" /><Chip x={72} y={102} c="#c41e3a" n={3} /></>,
  poker: () => <><Mini x={42} y={60} rot={-10} rank="A" suit={0} /><Mini x={58} y={60} rot={10} rank="K" suit={0} /><Chip x={28} y={102} c="#1d3f9e" n={5} /><Chip x={52} y={104} c="#161616" n={3} /><Chip x={74} y={102} c="#c41e3a" n={4} /></>,
  twentynine: () => <><Mini x={38} y={64} rot={-12} rank="J" suit={1} w={38} /><Mini x={62} y={64} rot={12} rank="9" suit={1} w={38} /></>,
  ludo: () => (
    <g transform="translate(20 38)">
      <rect width="60" height="60" rx="6" fill="#fffaf0" stroke="#c9b58a" />
      <rect x="2" y="2" width="24" height="24" rx="4" fill="#c41e3a" /><rect x="34" y="2" width="24" height="24" rx="4" fill="#127a72" />
      <rect x="2" y="34" width="24" height="24" rx="4" fill="#1d3f9e" /><rect x="34" y="34" width="24" height="24" rx="4" fill="#e3a21a" />
      <path d="M30 22 38 30 30 38 22 30z" fill="#e8c574" />
      <g transform="translate(38 46) rotate(12)"><rect width="22" height="22" rx="5" fill="#fff" stroke="#17181f" stroke-width="1.4" /><circle cx="6" cy="6" r="2.2" fill="#17181f" /><circle cx="11" cy="11" r="2.2" fill="#17181f" /><circle cx="16" cy="16" r="2.2" fill="#17181f" /></g>
    </g>
  ),
  rangoli: () => (
    <g transform="translate(50 68)">
      {['#e3a21a', '#127a72', '#2e7d32', '#c2185b'].map((c, i) => Array.from({ length: 2 }, (_, j) => (
        <ellipse rx="9" ry="20" cy="-18" fill={c} opacity=".9" transform={`rotate(${i * 90 + j * 45})`} />
      )))}
      <circle r="9" fill="#fffaf0" stroke="#e8c574" stroke-width="2" />
      <circle r="3.5" fill="#c41e3a" />
    </g>
  ),
  solitaire: () => <><Mini x={50} y={46} rank="K" suit={0} w={30} /><Mini x={50} y={60} rank="Q" suit={1} w={30} /><Mini x={50} y={74} rank="J" suit={2} w={30} /><Mini x={50} y={88} rank="10" suit={3} w={30} /></>,
};

/** The scene for a game, drawn in a 100 x 120 box. */
export function GameArt({ game }: { game: GameId }) {
  return (
    <svg class="game-art" viewBox="0 0 100 120" aria-hidden="true">
      <defs><radialGradient id={`ga-${game}`} cx=".5" cy=".55" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".16" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></radialGradient></defs>
      <ellipse cx="50" cy="72" rx="46" ry="38" fill={`url(#ga-${game})`} />
      {SCENES[game]()}
    </svg>
  );
}
