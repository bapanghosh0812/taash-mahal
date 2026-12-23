import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Pin } from '../three/host';
import type { At, Piece } from '../three/pieces';
import { tr } from '../i18n';
import { K, suit1, suits } from './say';

/** true once a view has been up for `ms`, so a win is marked after the last card has landed */
export function useLate(key: string | number, on: boolean, ms: number): boolean {
  const [k, setK] = useState<string | number | null>(null);
  useEffect(() => { if (!on) { setK(null); return; } const i = setTimeout(() => setK(key), ms); return () => clearTimeout(i); }, [key, on]);
  return on && k === key;
}
/** a small flag planted on the winning card */
export function Flag({ at, children, dy = 0 }: { at: At; children: ComponentChildren; dy?: number }): JSX.Element { return <Pin at={at} class="flag" dy={dy}><b>{children}</b></Pin>; }

const su = (c: number) => Math.floor(c / 13);
/** Why this card took the trick: the reason every new player asks for. `trump` null: no trump in play. */
export function trickWhy(cards: number[], win: number, trump: number | null): ComponentChildren {
  const led = su(cards[0]), w = su(win); const same = cards.filter((c) => su(c) === w).length;
  if (trump !== null && w === trump && led !== trump) return same > 1
    ? tr(<><K c={win} /> is the highest trump. Trump ({suits(trump)}) beats every other suit</>, <><K c={win} /> sabse bada trump hai. Trump ({suits(trump)}) baaki sab rang ko kaat-ta hai</>)
    : tr(<><K c={win} /> is a trump, and a trump ({suits(trump)}) beats every {suit1(led)}</>, <><K c={win} /> trump hai, aur trump ({suits(trump)}) har {suit1(led)} ko kaat-ta hai</>);
  const off = cards.some((c) => su(c) !== led);
  return off ? tr(<><K c={win} /> is the highest {suit1(led)}. Other suits do not count</>, <><K c={win} /> sabse bada {suit1(led)} hai. Doosre rang yahan nahi ginte</>)
    : tr(<><K c={win} /> is the highest card here</>, <><K c={win} /> yahan sabse bada patta hai</>);
}

/** Small signs that lie on the cards in my hand, under the corner number: a card's points, or a star on one that is sure to win. */
export function OnCards({ laid, mark, low }: { laid: Piece[]; mark: (c: number) => ComponentChildren; low?: boolean }) {
  return <>{laid.map((p) => { if (p.t !== 'card' || p.c < 0) return null; const m = mark(p.c); if (m === null || m === undefined) return null; const a = p.at as unknown as { x: number; y: number; h: number }, w = a.h / 1.4; return <i class={'pt-on' + (low ? ' low' : '')} key={p.k} style={{ left: `${a.x - w * .35}px`, top: `${a.y + a.h * (low ? .06 : -.10)}px` }}>{m}</i>; })}</>;
}
