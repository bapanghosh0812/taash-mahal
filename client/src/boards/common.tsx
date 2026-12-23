import type { ComponentChildren, JSX } from 'preact';
import { useState } from 'preact/hooks';
import { cardBack, cardFace } from '../art/cards';
import { ITEM } from '../../../shared/src/cosmetics';
import { settings } from '../store';
import { sfx } from '../audio';
import { short } from '../ui/bits';

/** One playing card (0..51) or a face-down back. `k` makes it fly when it moves. */
export function Card({ c, face, back, k, from, cls = '', style, onClick, title }: {
  c?: number | null; face?: string; back?: string; k?: string; from?: string; cls?: string; style?: JSX.CSSProperties; onClick?: () => void; title?: string;
}) {
  let html: string;
  if (c === undefined || c === null || c < 0) {
    const it = ITEM[back ?? 'back.jali.royal'];
    html = cardBack(String(it?.p.pattern ?? 'jali'), String(it?.p.palette ?? 'royal'));
  } else html = cardFace(c, String(ITEM[face ?? 'face.classic']?.p.face ?? 'classic'));
  return <div class={'pc ' + cls} style={style} onClick={onClick} data-k={k} data-from={from} title={title} role={onClick ? 'button' : undefined} dangerouslySetInnerHTML={{ __html: html }} />;
}

/**
 * The player's hand, fanned in an arc at the bottom of the screen.
 * Tap once to lift a card and tap again to play it (or play on the first tap with One tap play on).
 */
export function FanHand({ cards, legal, onPlay, face, active, render, gapAfter, keyPrefix = 'c' }: {
  cards: number[];
  /** cards that may be played now; others are dimmed when active */
  legal?: number[] | null;
  onPlay?: (c: number) => void;
  face: string;
  /** the player may act now */
  active: boolean;
  /** custom face for non-standard decks (rangoli, rummy jokers) */
  render?: (c: number) => ComponentChildren;
  /** indexes after which a small gap is drawn (for rummy groups) */
  gapAfter?: Set<number>;
  keyPrefix?: string;
}) {
  const [lift, setLift] = useState<number | null>(null);
  const n = cards.length;
  const spread = Math.min(2.4, 26 / Math.max(1, n));
  const legalSet = legal ? new Set(legal) : null;
  const tap = (c: number) => {
    if (!active || !onPlay) { setLift(lift === c ? null : c); return; }
    if (legalSet && !legalSet.has(c)) { sfx.error(); setLift(c); return; }
    if (settings.value.oneTap || lift === c) { setLift(null); onPlay(c); return; }
    sfx.click();
    setLift(c);
  };
  let gaps = 0;
  return (
    <div class={'fan' + (active ? ' active' : '')} style={{ '--n': n } as JSX.CSSProperties}>
      {cards.map((c, i) => {
        if (gapAfter?.has(i - 1)) gaps++;
        const mid = (n - 1) / 2;
        const a = (i - mid) * spread;
        const ok = !legalSet || legalSet.has(c);
        const st = { '--a': `${a}deg`, '--i': i, '--g': gaps, '--y': `${(i - mid) * (i - mid) * 0.9}px`, zIndex: i } as JSX.CSSProperties;
        const cls = `fan-card ${lift === c ? 'lift' : ''} ${active && legalSet ? (ok ? 'ok' : 'no') : ''}`;
        return render
          ? <div class={cls + ' custom'} style={st} data-k={`${keyPrefix}${c}`} data-from="deck" onClick={() => tap(c)}>{render(c)}</div>
          : <Card c={c} face={face} k={`${keyPrefix}${c}`} from="deck" cls={cls} style={st} onClick={() => tap(c)} />;
      })}
    </div>
  );
}

/** A few stacked face-down cards beside a seat, showing how many they hold. */
export function BackStack({ n, back, x, y, rot = 0 }: { n: number; back: string; x: number; y: number; rot?: number }) {
  if (n <= 0) return null;
  const show = Math.min(n, 5);
  return (
    <div class="back-stack" style={{ left: x + '%', top: y + '%', '--r': `${rot}deg` } as JSX.CSSProperties}>
      {Array.from({ length: show }, (_, i) => <Card c={null} back={back} cls="mini" style={{ '--o': i } as JSX.CSSProperties} />)}
      <b>{n}</b>
    </div>
  );
}

const CHIP_COLORS = [['#f4efe3', '#9b8f6f'], ['#d23b4a', '#7d1020'], ['#1f7a5a', '#0a3d2b'], ['#2c4bb0', '#101f5a'], ['#161616', '#e2bd68'], ['#7b2fa8', '#3c0f57']];

/** A pile of casino chips for an amount. `k` makes it fly. */
export function Chips({ amount, k, from, x, y, label = true }: { amount: number; k?: string; from?: string; x?: number; y?: number; label?: boolean }) {
  if (amount <= 0) return null;
  const tiers = [1_000_000, 100_000, 10_000, 1_000, 100, 10];
  const chips: number[] = [];
  let left = amount;
  for (let t = 0; t < tiers.length && chips.length < 7; t++) while (left >= tiers[t] && chips.length < 7) { chips.push(t); left -= tiers[t]; }
  if (!chips.length) chips.push(5);
  const pos = x !== undefined ? { left: x + '%', top: y + '%', position: 'absolute' } : {};
  return (
    <div class="chips" data-k={k} data-from={from} style={pos as JSX.CSSProperties}>
      <div class="chip-pile">
        {chips.map((t, i) => {
          const [a, b] = CHIP_COLORS[t % CHIP_COLORS.length];
          return <i style={{ '--ca': a, '--cb': b, '--i': i } as JSX.CSSProperties} />;
        })}
      </div>
      {label && <b>{short(amount)}</b>}
    </div>
  );
}

/** Round action button used by the docks. */
export function ActBtn({ children, onClick, kind = 'gold', disabled }: { children: ComponentChildren; onClick: () => void; kind?: 'gold' | 'glass' | 'red' | 'green'; disabled?: boolean }) {
  return <button class={`btn act ${kind}`} disabled={disabled} onClick={() => { if (!disabled) { sfx.click(); onClick(); } }}>{children}</button>;
}

/** a button with what it does and what it costs */
export const Lbl = ({ a, b }: { a: string; b: string }) => <span class="lbl"><span>{a}</span><b>{b}</b></span>;
