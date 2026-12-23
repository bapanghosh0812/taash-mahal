/** Rank tiers by rating points (RP). Public tables move RP; private tables never do. */
export interface Tier {
  id: 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'master' | 'grandmaster';
  name: string;
  min: number;
  color: string;
  glow: string;
}

export const TIERS: Tier[] = [
  { id: 'bronze', name: 'Bronze', min: 0, color: '#c98a5a', glow: '#7a4a2a' },
  { id: 'silver', name: 'Silver', min: 250, color: '#cfd6e2', glow: '#6d7a90' },
  { id: 'gold', name: 'Gold', min: 700, color: '#f3c75b', glow: '#a3741a' },
  { id: 'platinum', name: 'Platinum', min: 1300, color: '#7fe3d6', glow: '#1e8c80' },
  { id: 'diamond', name: 'Diamond', min: 2100, color: '#8fb8ff', glow: '#3b5fd1' },
  { id: 'master', name: 'Master', min: 3000, color: '#d79bff', glow: '#7d2fc0' },
  { id: 'grandmaster', name: 'Grandmaster', min: 4200, color: '#ff8a7a', glow: '#c0302a' },
];

export type TierId = Tier['id'];

export function tierOf(rp: number): Tier {
  let t = TIERS[0];
  for (const x of TIERS) if (rp >= x.min) t = x;
  return t;
}

export const tierIndex = (id: TierId): number => TIERS.findIndex((t) => t.id === id);

/** Division III, II or I inside a tier (Grandmaster has none). */
export function divisionOf(rp: number): string {
  const t = tierOf(rp);
  const i = TIERS.indexOf(t);
  if (t.id === 'grandmaster') return '';
  const span = TIERS[i + 1].min - t.min;
  const d = Math.min(2, Math.floor(((rp - t.min) / span) * 3));
  return ['III', 'II', 'I'][d];
}

export function rankLabel(rp: number): string {
  const d = divisionOf(rp);
  return tierOf(rp).name + (d ? ' ' + d : '');
}

/** Progress 0..1 to the next tier. */
export function tierProgress(rp: number): number {
  const t = tierOf(rp);
  const i = TIERS.indexOf(t);
  if (i === TIERS.length - 1) return 1;
  return (rp - t.min) / (TIERS[i + 1].min - t.min);
}

/** RP change for a finishing place (0 = first) on a public table of a given stake level. */
export function rpChange(place: number, stakeLevel: number, rp: number): number {
  const base = [30, 12, -6, -15][place];
  const mult = 1 + stakeLevel * 0.15;
  let d = Math.round(base * mult);
  // gentle start: no loss in Bronze
  if (d < 0 && tierOf(rp).id === 'bronze') d = 0;
  // higher tiers lose a little more, so Grandmaster stays rare
  if (d < 0 && rp >= 3000) d = Math.round(d * 1.3);
  return d;
}
