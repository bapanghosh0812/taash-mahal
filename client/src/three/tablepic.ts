import { ITEM } from '../../../shared/src/cosmetics';
import { paintFelt } from './felt';
/** A small picture of a table from the shop: its cloth, painted the same way as in the game, inside its rim. */
const cache = new Map<string, string>();
export function tablePic(id: string): string {
  let u = cache.get(id); if (u) return u; const it = ITEM[id] ?? ITEM['table.green.teak']; const rim = String(it.p.rim); const S = 420; const o = Array.from({ length: 72 }, (_, i): [number, number] => [Math.cos(i / 36 * Math.PI) * .98, Math.sin(i / 36 * Math.PI) * .98]);
  const { cv } = paintFelt({ game: 'callbreak', felt: String(it.p.felt), outline: o, special: it.p.special as string, size: 512 }); const c = document.createElement('canvas'); c.width = S; c.height = Math.round(S * .62); const x = c.getContext('2d')!; const cx = S / 2, cy = c.height * .47, rx = S * .485, ry = c.height * .44; const col = rim === 'gold' ? ['#ffe08a', '#b9791c', '#4d2015'] : rim === 'marble' ? ['#ffffff', '#d9d0c2', '#8f887a'] : ['#c07a4a', '#7a3a1c', '#3b1a0e'];
  const e = (dy: number, k: number, f: string | CanvasGradient) => { x.beginPath(); x.ellipse(cx, cy + dy, rx * k, ry * k, 0, 0, Math.PI * 2); x.fillStyle = f; x.fill(); }; const g = x.createLinearGradient(0, cy - ry, 0, cy + ry); g.addColorStop(0, col[0]); g.addColorStop(.5, col[1]); g.addColorStop(1, col[2]); e(13, 1, '#1b100a'); e(8, 1, col[2]); e(0, 1, g); e(0, .875, '#1b100a'); x.save(); x.beginPath(); x.ellipse(cx, cy + 1, rx * .855, ry * .855, 0, 0, Math.PI * 2); x.clip(); x.drawImage(cv, cx - rx * .875, cy - ry * .875, rx * 1.75, ry * 1.75); x.restore();
  u = c.toDataURL('image/webp', .9); cache.set(id, u); return u;
}
