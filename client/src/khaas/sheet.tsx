import { signal } from '@preact/signals';
import { KHAAS } from './index';
import { pref, setPref, type Extra, type Sec } from './core';
import { shared } from './common';
import { onShakeAllowed } from './shake';
import { Modal, Avatar } from '../ui/bits';
import { Icon } from '../ui/icons';
import { sfx } from '../audio';
import { tr } from '../i18n';
import { FREE_SEATS } from '../portal';
import { ITEM } from '../../../shared/src/cosmetics';
import { rankLabel } from '../../../shared/src/ranks';
import type { TableView } from '../../../shared/src/protocol';

/** which panel is open inside the sheet */
export const panel = signal<string | null>(null);
const SEC: Sec[] = ['look', 'auto', 'show', 'free', 'mine'];
const SEC_NAME = (s: Sec): string => ({ look: tr('Look', 'Dekho'), auto: tr('Do it for me', 'Khud ho jaaye'), show: tr('How it looks and sounds', 'Dikhawat aur awaaz'), free: tr('For practice', 'Practice ke liye'), mine: tr('Mine', 'Mera khaata') })[s];
/** "all.voice" belongs to every game, "queue" to this one */
const place = (t: TableView, id: string): [TableView['game'] | 'all', string] => (id.startsWith('all.') ? ['all', id.slice(4)] : [t.game, id]);
export const extrasOf = (t: TableView): Extra[] => { const k = KHAAS[t.game]; const l = [...k.extras(t), ...shared(t, k)]; return FREE_SEATS ? l.filter((x) => !(t.game === 'solitaire' && x.id === 'count')) : l; };

function Row({ t, x, close }: { t: TableView; x: Extra; close: () => void }) {
  const [g, id] = place(t, x.id);
  if (x.kind === 'toggle') { const on = pref<boolean>(g, id, !!x.def); return <button class={'kh-tog' + (on ? ' on' : '')} role="switch" aria-checked={on} onClick={() => { sfx.click(); const v = !on; if (x.id === 'shake' && v) onShakeAllowed(); setPref(g, id, v); }}><Icon name={x.ic} size={22} /><span><b>{x.label}</b>{x.note && <small>{x.note}</small>}</span><i /></button>; }
  if (x.kind === 'pick') { const v = pref<string>(g, id, String(x.def)); return <div class="kh-pick"><span><b>{x.label}</b>{x.note && <small>{x.note}</small>}</span><div class="seg" role="radiogroup" aria-label={x.label}>{x.opts!.map(([k, l]) => <button key={k} role="radio" aria-checked={v === k} class={v === k ? 'on' : ''} onClick={() => { sfx.click(); setPref(g, id, k); }}>{l}</button>)}</div></div>; }
  return <button class="kh-tile" disabled={!!x.off} onClick={() => { sfx.click(); if (x.kind === 'panel') panel.value = x.id; else { close(); x.go?.(t); } }}><Icon name={x.ic} size={24} /><span><b>{x.label}</b><small>{x.off ?? x.note}</small></span></button>;
}
/** Everything extra in this game, behind one button. */
export function KhaasSheet({ t, onClose }: { t: TableView; onClose: () => void }) {
  const l = extrasOf(t); const open = l.find((x) => x.id === panel.value && x.kind === 'panel' && !x.off); const close = () => { panel.value = null; onClose(); };
  if (open?.Panel) return <Modal class="khaas" wide title={<span class="kh-title"><button class="kh-back" aria-label={tr('Back', 'Wapas')} onClick={() => { sfx.click(); panel.value = null; }}><Icon name="back" size={20} /></button>{open.label}</span>} onClose={close}><div class="kh-body" key={open.id}><open.Panel t={t} /></div></Modal>;
  return (
    <Modal class="khaas" wide title={tr('Extras', 'Khaas')} onClose={close}>
      {SEC.map((s) => { const xs = l.filter((x) => x.sec === s); if (!xs.length) return null; return <section class="kh-sec" key={s}><h4>{SEC_NAME(s)}</h4><div class="kh-grid">{xs.map((x) => <Row key={x.id} t={t} x={x} close={close} />)}</div></section>; })}
    </Modal>
  );
}
/** A tap on a name plate: who this is and how they have played in this game. */
export function SeatCard({ t, seat, onClose }: { t: TableView; seat: number; onClose: () => void }) {
  const s = t.seats[seat]; if (!s) return null; const f = t.started ? KHAAS[t.game].facts(t, seat) : [];
  return <Modal class="seatcard" title={seat === t.you ? tr('You', 'Tum') : s.name} onClose={onClose}><div class="sc-top"><Avatar avatar={s.avatar} frame={s.frame} size={104} /><div><b>{rankLabel(s.rp)}</b><span>{tr('Level', 'Level')} {s.level}</span>{s.title && <span>{ITEM[s.title]?.name ?? ''}</span>}{s.bot && <span>{tr('A computer player', 'Computer khiladi')}</span>}{s.away && <span>{tr('Away, the computer plays for them', 'Bahar hai, computer khel raha hai')}</span>}</div></div>{f.length > 0 && <div class="kh-recs">{f.map(([a, b]) => <div><span>{a}</span><b>{b}</b></div>)}</div>}</Modal>;
}
