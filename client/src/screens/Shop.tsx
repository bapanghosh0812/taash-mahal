import { useState } from 'preact/hooks';
import { me, screen } from '../store';
import { act } from '../net';
import { sfx } from '../audio';
import { tr } from '../i18n';
import { w } from '../words';
import { Avatar, Btn, CardSvg, CoinIcon, Coins, Header, Modal, fmt, rarityStyle } from '../ui/bits';
import { Art } from '../ui/icons';
import { tablePic } from '../three/tablepic';
import { ALONE } from '../portal';
import { CATALOG, ITEM, type Item, type Kind } from '../../../shared/src/cosmetics';

const TABS: { kind: Kind; label: () => string }[] = [
  { kind: 'back', label: () => tr('Card backs', 'Patte ki peeth') },
  { kind: 'face', label: () => tr('Card faces', 'Patte ka chehra') },
  { kind: 'table', label: () => tr('Tables', 'Table') },
  { kind: 'frame', label: () => tr('Frames', 'Photo frame') },
  { kind: 'emote', label: () => tr('Greetings', 'Bol') },
];
const rar = (r: string): string => (tr(r, ({ common: 'aam', rare: 'khaas', epic: 'anokha', legendary: 'shahi', exclusive: 'inaam' } as Record<string, string>)[r] ?? r));

const RAR_ORDER = { common: 0, rare: 1, epic: 2, legendary: 3, exclusive: 4 };

export function Preview({ it, big }: { it: Item; big?: boolean }) {
  const m = me.value!;
  switch (it.kind) {
    case 'back':
      return <div class={'pv pv-back' + (big ? ' big' : '')}><CardSvg back={it.id} /><CardSvg back={it.id} class="b2" /></div>;
    case 'face':
      return <div class={'pv pv-face' + (big ? ' big' : '')}><CardSvg card={12} face={it.id} /><CardSvg card={24} face={it.id} class="f2" /><CardSvg card={50} face={it.id} class="f3" /></div>;
    case 'table':
      return <div class={'pv pv-table' + (big ? ' big' : '')}><img src={tablePic(it.id)} alt="" draggable={false} /></div>;
    case 'frame':
      return <div class="pv pv-frame"><Avatar avatar={m.avatar} frame={it.id} size={big ? 110 : 70} /></div>;
    case 'emote':
      return <div class="pv pv-emote"><Art name={it.id.replace('emote.', 'em-')} size={big ? 120 : 76} /></div>;
  }
}

export function Shop() {
  const m = me.value!;
  const [tab, setTab] = useState<Kind>('back');
  const [sel, setSel] = useState<Item | null>(null);
  const [filter, setFilter] = useState<'all' | 'owned' | 'new'>('all');
  const items = CATALOG.filter((i) => i.kind === tab)
    .filter((i) => filter === 'all' || (filter === 'owned' ? m.owned.includes(i.id) : !m.owned.includes(i.id)))
    .sort((a, b) => RAR_ORDER[a.rarity] - RAR_ORDER[b.rarity] || a.price - b.price);
  const owned = CATALOG.filter((i) => m.owned.includes(i.id)).length;
  return (
    <div class="page shop">
      <Header title={tr('Shop', 'Dukaan')} onBack={() => (screen.value = 'lobby')} right={<span class="coin-pill static"><CoinIcon size={26} /><b>{fmt(m.coins)}</b></span>} />
      <div class="tabs">
        {TABS.map((t) => <button class={'tab' + (tab === t.kind ? ' on' : '')} onClick={() => { sfx.click(); setTab(t.kind); }}>{t.label()}</button>)}
        <div class="tab-filter">
          {(['all', 'new', 'owned'] as const).map((f) => <button class={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{f === 'all' ? tr('All', 'Sab') : f === 'new' ? tr('Not owned', 'Jo nahi hain') : tr('Owned', 'Mere paas')}</button>)}
        </div>
      </div>
      <p class="shop-note small">{ALONE ? tr(`You own ${owned} of ${CATALOG.length} things.`, `${CATALOG.length} mein se ${owned} cheezein tumhari hain.`) : tr(`You own ${owned} of ${CATALOG.length} things. Items marked as a prize can only be won in tournaments.`, `${CATALOG.length} mein se ${owned} cheezein tumhari hain. Jin pe inaam likha hai woh sirf tournament jeet ke milti hain.`)}</p>
      <div class="shop-grid">
        {items.map((it) => {
          const has = m.owned.includes(it.id);
          const on = (m.equip as Record<string, string>)[it.kind] === it.id;
          return (
            <button key={it.id} class={'shop-item ' + it.rarity + (has ? ' owned' : '')} style={rarityStyle(it.rarity)} onClick={() => { sfx.click(); setSel(it); }}>
              <Preview it={it} />
              <div class="si-name">{it.kind === 'emote' ? it.p.text : it.name}</div>
              <div class="si-foot">
                {on ? <span class="tagx eq">{tr('Using', 'Chal raha hai')}</span> : has ? <span class="tagx">{tr('Owned', 'Tumhara')}</span> : it.price > 0 ? <Coins n={it.price} /> : <span class="tagx ex">{tr('Prize', 'Inaam')}</span>}
              </div>
              <span class="rar">{rar(it.rarity)}</span>
            </button>
          );
        })}
      </div>
      {sel && <ItemModal it={sel} onClose={() => setSel(null)} />}
    </div>
  );
}

function ItemModal({ it, onClose }: { it: Item; onClose: () => void }) {
  const m = me.value!;
  const has = m.owned.includes(it.id);
  const equipable = it.kind !== 'emote';
  const on = (m.equip as Record<string, string>)[it.kind] === it.id;
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={it.kind === 'emote' ? it.p.text : it.name} onClose={onClose} class={'item-modal ' + it.rarity}>
      <div class="im-body" style={rarityStyle(it.rarity)}>
        <Preview it={ITEM[it.id]} big />
        <div class="im-rar">{rar(it.rarity)}</div>
        {it.source && <p class="center">{w(it.source)}</p>}
        <div class="row-btns">
          {!has && it.price > 0 && (
            <Btn disabled={busy || m.coins < it.price} onClick={async () => {
              setBusy(true);
              const r = await act('shop.buy', { item: it.id });
              setBusy(false);
              if (r !== null) { sfx.coin(); if (equipable) await act('equip', { kind: it.kind, item: it.id }); }
            }}>{tr('Buy for', 'Kharido')} <CoinIcon size={18} /> {fmt(it.price)}</Btn>
          )}
          {!has && it.price > 0 && m.coins < it.price && <span class="small">{tr(`You need ${fmt(it.price - m.coins)} more coins`, `${fmt(it.price - m.coins)} coin aur chahiye`)}</span>}
          {has && equipable && !on && <Btn onClick={() => void act('equip', { kind: it.kind, item: it.id })}>{tr('Use this', 'Yahi lagao')}</Btn>}
          {has && on && <span class="tagx eq">{tr('In use', 'Laga hua hai')}</span>}
          {has && !equipable && <span>{tr('You own this. Use it from the chat button at the table.', 'Yeh tumhara hai. Table pe baat wale button se bolo.')}</span>}
        </div>
      </div>
    </Modal>
  );
}
