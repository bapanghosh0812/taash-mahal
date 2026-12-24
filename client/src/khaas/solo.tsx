import { useEffect, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import type { Khaas } from './core';
import { Bars, Nums, bookOf, free, on, pref } from './core';
import { localTable, startPractice } from '../practice';
import { sfx } from '../audio';
import { fmt } from '../ui/bits';
import { tr } from '../i18n';
import { K, SuitIc, suits } from '../boards/say';
import { FREE_SEATS } from '../portal';
import { MAXDEAL } from './deals';
import { type SolitaireView, type SolLegalMove } from '../../../shared/src/games/solitaire';
import type { TableView } from '../../../shared/src/protocol';

const g = (t: TableView) => t.g as SolitaireView;
/* the clock of this game: stops while the table is covered */
export const clock = signal({ id: '', ms: 0 });
let at = 0;
export function useClock(t: TableView): number {
  const v = g(t); useEffect(() => { if (clock.value.id !== t.id) clock.value = { id: t.id, ms: 0 }; at = Date.now(); const i = setInterval(() => { const now = Date.now(); const lt = localTable(); if (!v.over && v.moves > 0 && !document.hidden && !lt?.isHeld) clock.value = { id: t.id, ms: clock.value.ms + Math.min(1500, now - at) }; at = now; }, 500); return () => clearInterval(i); }, [t.id, v.over, v.moves > 0]); return clock.value.ms;
}
export const mmss = (ms: number): string => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
/** the old casino way to count: 52 to play, 5 back for every card sent up */
export const vegas = (v: SolitaireView): number => v.foundations.reduce((n, p) => n + p.length, 0) * 5 - 52;
/** a card is safe to send up when no lower card of the other colour could still need it */
export function safeUp(v: SolitaireView): SolLegalMove | null {
  const top = v.foundations.map((p) => p.length); const suitTop = [0, 0, 0, 0]; v.foundations.forEach((p, i) => { if (p.length) suitTop[Math.floor(p[0] / 13)] = top[i]; });
  for (const m of v.legal) { if (m.to.k !== 'found' || m.count !== 1 || m.from.k === 'found') continue; const pile = m.from.k === 'waste' ? v.waste : v.tableau[m.from.i].cards; const c = pile[pile.length - 1]; const n = c % 13 === 12 ? 1 : c % 13 + 2; const red = Math.floor(c / 13) % 2 === 1; const other = [0, 1, 2, 3].filter((s) => (s % 2 === 1) !== red).map((s) => suitTop[s]); if (n <= 2 || Math.min(...other) >= n - 1) return m; }
  return null;
}

function DealNo({ t }: { t: TableView }) {
  const lt = localTable(); const now = lt?.o.deal ?? 0; const [v, setV] = useState(''); const n = Number(v); const ok = Number.isInteger(n) && n >= 1 && n <= MAXDEAL; const draw = g(t).drawCount;
  return <div><Nums items={[[now ? fmt(now) : tr("today's", 'aaj ki'), tr('this deal', 'yeh deal')], [draw, tr('cards at a time', 'patte ek baar mein')]]} /><p>{tr('The same number always deals the same cards. Give it to a friend and see who solves it better.', 'Ek number se hamesha wahi patte bat-te hain. Dost ko number do, dekho kaun behtar solve karta hai.')}</p><div class="kh-in"><input type="number" inputMode="numeric" min={1} max={MAXDEAL} placeholder={tr('Deal number', 'Deal number')} value={v} onInput={(e) => setV((e.target as HTMLInputElement).value)} /><button class="btn gold" disabled={!ok} onClick={() => { sfx.click(); startPractice('solitaire', lt?.o.opts, { deal: n }); }}>{tr('Deal it', 'Yeh baanto')}</button></div>{v !== '' && !ok && <p class="minus">{tr(`Any number from 1 to ${fmt(MAXDEAL)}`, `1 se ${fmt(MAXDEAL)} tak koi bhi number`)}</p>}</div>;
}
function Hidden({ t }: { t: TableView }) {
  const v = g(t); const down = v.tableau.reduce((n, p) => n + p.down, 0); const up = v.foundations.reduce((n, p) => n + p.length, 0); return <div><Nums items={[[up, tr('sent up', 'upar bheje')], [down, tr('still face down', 'abhi ulte')], [v.stock + v.wasteCount, tr('in the pack', 'gaddi mein')]]} /><Bars max={6} rows={v.tableau.map((p, i) => ({ name: tr(`Column ${i + 1}`, `Line ${i + 1}`), v: p.down, text: p.down ? tr(`${p.down} face down`, `${p.down} ulte`) : p.cards.length ? tr('all open', 'sab khule') : tr('empty', 'khaali') }))} /><p class="small">{tr('Open the longest column first: hidden cards are what blocks you.', 'Sabse lambi line pehle kholo: ulte patte hi raasta rokte hain.')}</p></div>;
}
function NextUp({ t }: { t: TableView }) {
  const v = g(t); const need = [0, 1, 2, 3].map((s) => { const p = v.foundations.find((x) => x.length && Math.floor(x[0] / 13) === s); const n = p?.length ?? 0; return { s, n, c: n >= 13 ? null : n === 0 ? s * 13 + 12 : s * 13 + n - 1 }; }); const where = (c: number): string => { const i = v.tableau.findIndex((p) => p.cards.includes(c)); if (i >= 0) { const above = v.tableau[i].cards.length - 1 - v.tableau[i].cards.indexOf(c); return above ? tr(`column ${i + 1}, under ${above} cards`, `line ${i + 1}, ${above} patton ke neeche`) : tr(`column ${i + 1}, free to go up`, `line ${i + 1}, upar ja sakta hai`); } return v.waste.includes(c) ? tr('in the open pile', 'khuli gaddi mein') : tr('not seen yet', 'abhi dikha nahi'); };
  return <div class="kh-lines">{need.map((x) => <div><div class="kh-row"><SuitIc s={x.s} /> {x.c !== null ? <K c={x.c} /> : null}</div><span>{x.c === null ? tr(`${suits(x.s)} done`, `${suits(x.s)} poora`) : where(x.c)}</span></div>)}</div>;
}
export const slKhaas: Khaas = {
  extras: (t) => { const v = g(t); const lt = localTable(); const pr = free(t); return [
    { id: 'next', ic: 'flag', sec: 'look', kind: 'panel', label: tr('Which cards go up next?', 'Agla kaun sa patta upar jaayega?'), note: tr('And where they are now', 'Aur woh abhi kahan hai'), Panel: NextUp },
    { id: 'hidden', ic: 'eye', sec: 'look', kind: 'panel', label: tr('Cards still face down', 'Kitne patte ulte hain'), note: tr('Column by column', 'Line line ka hisaab'), Panel: Hidden },
    ...(pr ? [{ id: 'deal', ic: 'copy', sec: 'look' as const, kind: 'panel' as const, label: tr('Deal number', 'Deal number'), note: lt?.o.deal ? `${fmt(lt.o.deal)}` : tr("Today's deal", 'Aaj ki deal'), Panel: DealNo },
      { id: 'again', ic: 'shuffle', sec: 'free' as const, kind: 'go' as const, label: tr('Start this deal again', 'Yahi deal shuru se'), note: tr('The same cards from the first move', 'Wahi patte, pehli chaal se'), off: lt?.canAgain ? null : tr("Not in the day's deal", 'Aaj ki deal mein nahi'), go: () => lt?.again() },
      { id: 'new', ic: 'cards', sec: 'free' as const, kind: 'go' as const, label: tr('Deal new cards', 'Naye patte baanto'), note: tr('This game ends without a result', 'Yeh game bina result ke band'), go: () => startPractice('solitaire', lt?.o.opts) },
      { id: 'solvable', ic: 'check', sec: 'free' as const, kind: 'toggle' as const, label: tr('Only deals that can be solved', 'Sirf woh deal jo solve ho sakti hai'), note: tr('Each one is played through before you get it', 'Har deal pehle khel ke jaanchi jaati hai. Agli deal se') }] : []),
    { id: 'up', ic: 'next', sec: 'auto', kind: 'toggle', label: tr('Send safe cards up by themselves', 'Pakke patte khud upar jaayein'), note: tr('Only cards nothing below can need any more', 'Sirf woh jinki neeche ab zaroorat nahi') },
    { id: 'can', ic: 'star', sec: 'show', kind: 'toggle', label: tr('Light up what can move', 'Jo patte chal sakte hain woh chamkein'), note: tr('Without telling you which is best', 'Kaun sa sahi hai, woh tum socho') },
    { id: 'left', ic: 'back', sec: 'show', kind: 'toggle', label: tr('For the left hand', 'Baayein haath waalon ke liye'), note: tr('Pack on the right, Aces on the left', 'Gaddi daayein, Ikke baayein') },
    { id: 'time', ic: 'clock', sec: 'show', kind: 'toggle', label: tr('Show the clock', 'Ghadi dikhao'), note: tr('Runs from your first move', 'Pehli chaal se chalti hai') },
    { id: 'count', ic: 'scroll', sec: 'show', kind: 'pick', def: 'pts', label: tr('How to count', 'Ginti kaise ho'), opts: [['pts', tr('Points', 'Point')], ['vegas', 'Vegas']], note: tr('Vegas: 52 to start, 5 back for each card sent up', 'Vegas: shuru mein −52, har upar gaye patte ka +5') }]; void v; },
  auto: (t) => { if (!on('solitaire', 'up') || t.ev.k === 'undo') return null; const m = safeUp(g(t)); return m && { a: { t: 'move', from: m.from, to: m.to, count: 1 }, ms: 260 }; },
  moments: () => { const won = (t: TableView) => t.ev.k === 'end' && g(t).won; return [
    { id: 'pure', name: tr('No way back', 'Ek baar bhi peeche nahi'), note: tr('Solve a deal without a single undo', 'Ek bhi chaal wapas liye bina solve karo'), hit: (t) => won(t) && g(t).undos === 0 },
    { id: 'once', name: tr('Once through the pack', 'Gaddi ek hi baar'), note: tr('Solve it turning the pack over no more than once', 'Gaddi ko zyada se zyada ek baar palat ke solve karo'), hit: (t) => won(t) && g(t).recycles <= 1 },
    { id: 'fast', name: tr('Under three minutes', 'Teen minute mein'), note: tr('Solve a deal in less than 3:00', '3:00 se kam mein solve karo'), hit: (t) => won(t) && clock.value.id === t.id && clock.value.ms > 0 && clock.value.ms < 180_000 },
    { id: 'three', name: tr('The hard way', 'Mushkil raasta'), note: tr('Solve a three-card game', 'Teen patte wala game solve karo'), hit: (t) => won(t) && g(t).drawCount === 3 },
    { id: 'empty', name: tr('Two empty columns', 'Do khaali line'), note: tr('Have two columns empty with 20 cards still down there', 'Do line khaali karo jab neeche 20 patte baaki hon'), hit: (t) => g(t).tableau.filter((p) => !p.cards.length).length >= 2 && g(t).tableau.reduce((n, p) => n + p.cards.length, 0) >= 20 },
    { id: 'king', name: tr('A full family', 'Poora khandaan'), note: tr('Build a run from King down to 2', 'K se 2 tak ki poori line banao'), hit: (t) => g(t).tableau.some((p) => p.cards.length - p.down >= 12) },
  ]; },
  records: () => [
    { id: 'time', label: tr('Fastest solve', 'Sabse tez solve'), low: true, show: mmss, val: (t) => (g(t).won && clock.value.id === t.id && clock.value.ms > 0 ? clock.value.ms : null) },
    { id: 'moves', label: tr('Fewest moves', 'Sabse kam chaal'), low: true, val: (t) => (g(t).won ? g(t).moves : null) },
    { id: 'score', label: tr('Best points', 'Sabse zyada point'), show: fmt, val: (t) => g(t).score || null },
    ...(FREE_SEATS ? [] : [{ id: 'vegas', label: 'Vegas', show: (n: number) => (n >= 0 ? `+${n}` : `−${-n}`), val: (t: TableView) => vegas(g(t)) }]),
    { id: 'up', label: tr('Most cards sent up', 'Sabse zyada patte upar'), val: (t) => g(t).foundations.reduce((n, p) => n + p.length, 0) },
  ],
  facts: () => [],
};
void bookOf; void pref;
