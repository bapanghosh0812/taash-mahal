import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { cardPic } from '../three/deck';
import { CAST } from '../../../shared/src/cast';
import { ITEM, FELTS, RIMS, RARITY_COLOR } from '../../../shared/src/cosmetics';
import { tierOf, divisionOf } from '../../../shared/src/ranks';
import { sfx } from '../audio';
import { PORTAL } from '../portal';
import { lang } from '../i18n';
import { settings } from '../store';
import { Icon } from './icons';

/** big numbers the way the player's country writes them: lakh and crore, or thousands and millions */
const west = () => !!PORTAL && lang.value === 'en';
export const fmt = (n: number) => Math.round(n).toLocaleString(west() ? 'en-US' : 'en-IN');
export const short = (n: number) => (west() && n >= 1_000_000 ? (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M' : west() && n >= 100_000 ? Math.round(n / 1000) + 'K' : n >= 10_000_000 ? (n / 10_000_000).toFixed(1).replace(/\.0$/, '') + ' Cr' : n >= 100_000 ? (n / 100_000).toFixed(1).replace(/\.0$/, '') + ' L' : n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : String(n));

/* ---------------- cards ---------------- */

export function CardSvg({ card, face, back, class: cls = '', style, onClick }: { card?: number; face?: string; back?: string; class?: string; style?: JSX.CSSProperties; onClick?: () => void }) {
  return <img class={'card ' + cls} style={style} onClick={onClick} src={card === undefined ? backPic(back ?? 'back.jali.royal') : cardPic('face', card, face ? String(ITEM[face]?.p.face ?? 'classic') : settings.value.cards === 'dark' ? 'dark' : 'classic')} alt="" draggable={false} />;
}
export function backPic(id: string): string { const it = ITEM[id] ?? ITEM['back.jali.royal']; return cardPic('back', String(it.p.pattern), String(it.p.palette)); }

/* ---------------- avatars and frames ---------------- */

export const AVATAR_NAMES = CAST.map((c) => c.name);
export const avatarSrc = (i: number) => `${import.meta.env.BASE_URL}avatars/${((i % 24) + 24) % 24}.webp`;
const AV_BG = ['#24427f', '#8f1f2c', '#1d6b4a', '#c4641a', '#5b2650', '#0e6d74', '#a8781a', '#7a2f1c'];

function FrameSvg({ id }: { id: string }) {
  const it = ITEM[id] ?? ITEM['frame.plain'];
  const { style, c1, c2 } = it.p as { style: string; c1: string; c2: string };
  const gid = 'fg' + id.replace(/\W/g, '');
  const ring = `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <circle cx="60" cy="60" r="47" fill="none" stroke="url(#${gid})" stroke-width="7"/><circle cx="60" cy="60" r="51" fill="none" stroke="${c2}" stroke-width="1.2" opacity=".7"/>`;
  let extra = '';
  if (style === 'arch' || style === 'crown') {
    extra = style === 'crown'
      ? `<path d="M40 16 L44 2 L52 10 L60 -2 L68 10 L76 2 L80 16 Z" fill="url(#${gid})" stroke="${c2}" stroke-width="1.5"/><circle cx="60" cy="-2" r="3" fill="${c1}"/>`
      : `<path d="M44 16 C44 4 52 -2 60 -6 C68 -2 76 4 76 16 Z" fill="url(#${gid})" stroke="${c2}" stroke-width="1.5"/><circle cx="60" cy="6" r="3" fill="#fff"/>`;
  } else if (style === 'petal') {
    for (let i = 0; i < 12; i++) extra += `<ellipse cx="60" cy="6" rx="5" ry="9" fill="url(#${gid})" opacity=".9" transform="rotate(${i * 30} 60 60)"/>`;
  } else if (style === 'spark') {
    for (let i = 0; i < 16; i++) extra += `<circle cx="60" cy="4" r="${i % 2 ? 2 : 3.2}" fill="${i % 2 ? c1 : c2}" transform="rotate(${i * 22.5} 60 60)"/>`;
    extra = `<g class="spin">${extra}</g>`;
  } else if (style === 'aurora') {
    extra = `<g class="spin"><circle cx="60" cy="60" r="54" fill="none" stroke="${c1}" stroke-width="3" stroke-dasharray="40 30" opacity=".85"/><circle cx="60" cy="60" r="54" fill="none" stroke="${c2}" stroke-width="3" stroke-dasharray="20 50" stroke-dashoffset="35"/></g>`;
  } else if (style === 'gem') {
    for (let i = 0; i < 8; i++) extra += `<path d="M60 0 L65 8 L60 14 L55 8Z" fill="${i % 2 ? c1 : c2}" stroke="#fff" stroke-width=".8" transform="rotate(${i * 45} 60 60)"/>`;
  }
  return <svg class="frame" viewBox="-6 -10 132 136" dangerouslySetInnerHTML={{ __html: ring + extra }} />;
}

export function Avatar({ avatar, frame = 'frame.plain', size = 64, bot, timer, dim }: { avatar: number; frame?: string; size?: number; bot?: boolean; timer?: number | null; dim?: boolean }) {
  return (
    <div class={'avatar' + (dim ? ' dim' : '')} style={{ width: size, height: size }}>
      <div class="face" style={{ background: AV_BG[avatar % AV_BG.length] }}><img src={avatarSrc(avatar)} alt="" draggable={false} /></div>
      {timer != null && (
        <svg class="timer" viewBox="0 0 120 120"><circle cx="60" cy="60" r="56" pathLength="100" style={{ strokeDashoffset: 100 - timer * 100 }} class={timer < 0.3 ? 'low' : ''} /></svg>
      )}
      <FrameSvg id={frame} />
      {bot && <span class="bot-tag">AI</span>}
    </div>
  );
}

export function RankBadge({ rp, small }: { rp: number; small?: boolean }) {
  const t = tierOf(rp);
  return (
    <span class={'rank-badge' + (small ? ' small' : '')} style={{ '--tc': t.color, '--tg': t.glow } as JSX.CSSProperties}>
      <svg viewBox="0 0 24 24"><path d="M12 2 L20 6 V13 C20 17.5 16.5 20.8 12 22 C7.5 20.8 4 17.5 4 13 V6 Z" fill="var(--tc)" stroke="var(--tg)" stroke-width="1.5"/><path d="M12 7 L13.6 10.6 L17.5 11 L14.6 13.5 L15.4 17.3 L12 15.3 L8.6 17.3 L9.4 13.5 L6.5 11 L10.4 10.6Z" fill="#fff" opacity=".9"/></svg>
      {!small && <b>{t.name} {divisionOf(rp)}</b>}
    </span>
  );
}

export const CoinIcon = ({ size = 18 }: { size?: number }) => <img class="coin-ic" src={`${import.meta.env.BASE_URL}ui/coin.webp`} width={size} height={size} alt="" draggable={false} />;

export function Coins({ n, big }: { n: number; big?: boolean }) {
  return <span class={'coins' + (big ? ' big' : '')}><CoinIcon size={big ? 24 : 16} />{fmt(n)}</span>;
}

/** Animated number that counts to its value. */
export function CountUp({ to, ms = 900 }: { to: number; ms?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{fmt(v)}</>;
}

/* ---------------- tables ---------------- */

export function feltStyle(itemId: string): JSX.CSSProperties {
  const it = ITEM[itemId] ?? ITEM['table.green.teak'];
  const f = FELTS.find((x) => x.id === it.p.felt) ?? FELTS[0];
  const r = RIMS.find((x) => x.id === it.p.rim) ?? RIMS[0];
  return { '--felt-a': f.a, '--felt-b': f.b, '--rim-a': r.a, '--rim-b': r.b, '--rim-c': r.c } as JSX.CSSProperties;
}

/* ---------------- generic ---------------- */

export function Btn({ children, onClick, kind = 'gold', disabled, class: cls = '', small }: { children: ComponentChildren; onClick?: () => void; kind?: 'gold' | 'glass' | 'green' | 'red' | 'ghost'; disabled?: boolean; class?: string; small?: boolean }) {
  return (
    <button class={`btn ${kind} ${small ? 'small' : ''} ${cls}`} disabled={disabled} onClick={() => { if (disabled) return; sfx.click(); onClick?.(); }}>
      {children}
    </button>
  );
}

export function Modal({ children, onClose, title, wide, class: cls = '' }: { children: ComponentChildren; onClose?: () => void; title?: ComponentChildren; wide?: boolean; class?: string }) {
  return (
    <div class="modal-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div class={'modal ' + (wide ? 'wide ' : '') + cls}>
        {title && <div class="modal-title">{title}{onClose && <button class="x" onClick={() => { sfx.click(); onClose(); }} aria-label="Close"><Icon name="close" size={20} /></button>}</div>}
        {children}
      </div>
    </div>
  );
}

export function Header({ title, onBack, right }: { title: string; onBack: () => void; right?: ComponentChildren }) {
  return (
    <div class="screen-head">
      <button class="back" onClick={() => { sfx.click(); onBack(); }} aria-label="Back">
        <svg viewBox="0 0 24 24" width="22" height="22"><path d="M15 5 L8 12 L15 19" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
      <h2>{title}</h2>
      <div class="head-right">{right}</div>
    </div>
  );
}

export function Countdown({ at, prefix = '' }: { at: number; prefix?: string }) {
  const [, force] = useState(0);
  useEffect(() => { const i = setInterval(() => force((x) => x + 1), 1000); return () => clearInterval(i); }, []);
  const ms = Math.max(0, at - Date.now());
  const d = Math.floor(ms / 86_400_000), h = Math.floor(ms / 3_600_000) % 24, m = Math.floor(ms / 60_000) % 60, s = Math.floor(ms / 1000) % 60;
  const txt = d > 0 ? `${d}d ${h}h ${m}m` : h > 0 ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`;
  return <span class="countdown">{prefix}{txt}</span>;
}

export const rarityStyle = (r: string): JSX.CSSProperties => {
  const c = RARITY_COLOR[r as keyof typeof RARITY_COLOR];
  return { '--rar': c, '--rar-bg': c + '3a', '--rar-bd': c + '80' } as JSX.CSSProperties;
};
