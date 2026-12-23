import { useMemo } from 'preact/hooks';
import type { Khaas } from './core';
import { Bars, Empty, Nums, beats, on, round } from './core';
import { tr } from '../i18n';
import { K, RANK1, SuitIc, nameOf, suits } from '../boards/say';
import { bestMelds, cardPoints, isJoker, type RummyView } from '../../../shared/src/games/rummy';
import type { TableView } from '../../../shared/src/protocol';

const g = (t: TableView) => t.g as RummyView; const face = (id: number) => id % 52;
const Rk = ({ id }: { id: number }) => (id >= 104 ? <span class="ck jk">Joker</span> : <K c={face(id)} />);
/** points of a hand; with 14 cards the dearest loose one is about to be thrown */
const worth = (h: number[], wr: number): number => { const m = bestMelds(h, wr); return h.length > 13 && m.deadwood.length ? Math.max(0, m.points - Math.max(...m.deadwood.map((c) => cardPoints(c, wr)))) : m.points; };

/** which cards would bring the points down now, and how many of each may still be out there */
export function wanted(v: RummyView, seen: number[]): { c: number; gain: number; left: number }[] {
  const wr = v.wildRank; const hand = v.hand.slice(0, 14); const base = worth(hand, wr); const thirteen = hand.length > 13 ? (() => { const m = bestMelds(hand, wr); const d = [...m.deadwood].sort((a, b) => cardPoints(b, wr) - cardPoints(a, wr))[0]; return d === undefined ? hand.slice(0, 13) : hand.filter((x) => x !== d); })() : hand;
  const known = [...v.hand, ...seen, v.wildCard]; const out: { c: number; gain: number; left: number }[] = [];
  for (let c = 0; c < 52; c++) { if (isJoker(c, wr)) continue; const left = 2 - known.filter((x) => x < 104 && face(x) === c).length; if (left <= 0) continue; const id = thirteen.includes(c) ? c + 52 : c; const p = worth([...thirteen, id], wr); if (p < base) out.push({ c, gain: base - p, left }); }
  return out.sort((a, b) => b.gain - a.gain).slice(0, 14);
}
const thrown = (t: TableView): number[] => { const taken: number[] = [], l: number[] = []; for (const b of round(t)) { if (b.e.k === 'discard' || b.e.k === 'declare') l.push(Number(b.e.card)); else if (b.e.k === 'draw' && b.e.from === 'open') taken.push(Number(b.e.card)); } return [...new Set([...l, ...taken])].filter((x) => Number.isFinite(x)); };

function Wanted({ t }: { t: TableView }) {
  const v = g(t); const l = useMemo(() => wanted(v, thrown(t)), [v.hand.join(), v.openCount]); const m = useMemo(() => bestMelds(v.hand, v.wildRank), [v.hand.join()]);
  return <div>{m.valid && v.hand.length === 13 ? <p>{tr('All 13 are in groups. Take a card, throw it back and declare.', 'Saare 13 group mein hain. Ek patta uthao, phenko aur declare karo.')}</p> : l.length ? <><p>{tr('These cards would help you now. The number says how many may still be hidden.', 'Abhi yeh patte kaam aayenge. Number batata hai kitne abhi chhupe ho sakte hain.')}</p><div class="kh-want">{l.map((x) => <div><Rk id={x.c} /><small>{tr(`${x.left} left`, `${x.left} bache`)}</small><em>−{x.gain}</em></div>)}</div><p class="small">{tr('−10 means ten points fewer in your hand. Any joker helps too.', '−10 matlab haath mein dus point kam. Joker toh hamesha kaam ka hai.')}</p></> : <Empty>{tr('No single card changes your points now. Build a pair or a run first.', 'Abhi koi ek patta point kam nahi karega. Pehle jodi ya lagataar patte banao.')}</Empty>}</div>;
}
function Thrown({ t }: { t: TableView }) {
  const v = g(t); const l = round(t); return <div class="kh-hands"><p class="small">{tr('What a player throws they do not need; what they take from the open pile they do.', 'Jo phenka woh unke kaam ka nahi, jo khule dher se uthaya woh kaam ka hai.')}</p>{v.seats.map((_, s) => { const th = l.filter((b) => b.e.k === 'discard' && b.e.seat === s).map((b) => Number(b.e.card)), tk = l.filter((b) => b.e.k === 'draw' && b.e.from === 'open' && b.e.seat === s).map((b) => Number(b.e.card)); return <div class={s === t.you ? 'me' : ''}><b>{nameOf(t, s)}</b><p><small>{tr('Threw', 'Phenka')}</small> {th.length ? th.map((c) => <Rk id={c} />) : '·'}</p><p><small>{tr('Took', 'Uthaya')}</small> {tk.length ? tk.map((c) => <Rk id={c} />) : '·'}</p></div>; })}</div>;
}
function Loose({ t }: { t: TableView }) {
  const v = g(t); const m = bestMelds(v.hand, v.wildRank); const d = [...m.deadwood].sort((a, b) => cardPoints(b, v.wildRank) - cardPoints(a, v.wildRank)); const pure = m.groups.length > 0 && m.points < 80;
  return <div><Nums items={[[Math.min(80, m.points), tr('points if it ended now', 'point agar abhi khatam ho')], [v.dropCost, tr('to leave the deal', 'deal chhodne ke')], [d.length, tr('loose cards', 'khule patte')]]} />{m.groups.length > 0 && <><h4>{tr('Your best groups', 'Tumhare sabse acche group')}</h4>{m.groups.map((x) => <p class="kh-row wrap">{x.map((c) => <Rk id={c} />)}</p>)}</>}{d.length > 0 && <><h4>{tr('Dearest loose cards first', 'Khule patte, mehnge pehle')}</h4><p class="kh-row wrap">{d.map((c) => <><Rk id={c} /><small>{cardPoints(c, v.wildRank)}</small></>)}</p></>}<p class="small">{!pure ? tr('Make the pure sequence first: until then every card counts.', 'Pehle pure sequence banao: tab tak saare patte ginte hain.') : v.can.drop && m.points > v.dropCost * 2 ? tr(`Your points are more than twice the price of leaving.`, `Tumhare point, chhodne ke daam se dugne se bhi zyada hain.`) : tr('Throw high cards early when they fit nowhere.', 'Bade patte jo kahin nahi baithte, unhe jaldi phenko.')}</p></div>;
}
function Jokers({ t }: { t: TableView }) {
  const v = g(t); const wr = v.wildRank; const mine = v.hand.filter((c) => c >= 104 || isJoker(c, wr)); const out = thrown(t).filter((c) => !v.hand.includes(c) && (c >= 104 || isJoker(c, wr))); const total = 8 + 2 - 1;
  return <div><Nums items={[[mine.length, tr('jokers in your hand', 'joker tumhare paas')], [out.length, tr('thrown so far', 'ab tak phenke gaye')], [Math.max(0, total - mine.length - out.length), tr('still hidden', 'abhi chhupe hue')]]} /><p>{tr(<>Jokers this deal: every {RANK1[wr]} {[0, 1, 2, 3].map((s) => <SuitIc s={s} />)} and the two printed ones.</>, <>Is deal ke joker: har {RANK1[wr]} {[0, 1, 2, 3].map((s) => <SuitIc s={s} />)} aur do chhape hue joker.</>)}</p>{mine.length > 0 && <p class="kh-row wrap">{mine.map((c) => <Rk id={c} />)}</p>}<p class="small">{tr('A joker cannot help in the pure sequence, but it can finish the second one or a set.', 'Pure sequence mein joker nahi chalta, par doosra sequence ya set poora kar deta hai.')}</p></div>;
}
export const heavy = (v: RummyView): Set<number> => { if (!on('rummy', 'heavy')) return new Set(); const m = bestMelds(v.hand, v.wildRank); return new Set([...m.deadwood].filter((c) => cardPoints(c, v.wildRank) >= 9).slice(0, 4)); };
export const rmKhaas: Khaas = {
  extras: (t) => { const v = g(t); const inn = v.phase !== 'over' && v.seats[t.you]?.status === 'in' && v.hand.length > 0; const off = inn ? null : tr('While you are in the deal', 'Jab tum deal mein ho'); return [
    { id: 'want', ic: 'bulb', sec: 'look', kind: 'panel', label: tr('Which cards do I need?', 'Mujhe kaun se patte chahiye?'), note: tr('With how many are left', 'Aur kitne bache hain'), off, Panel: Wanted },
    { id: 'thrown', ic: 'log', sec: 'look', kind: 'panel', label: tr('Who threw and took what', 'Kisne kya phenka, kya uthaya'), note: tr('Player by player', 'Har khiladi ka alag'), Panel: Thrown },
    { id: 'loose', ic: 'scroll', sec: 'look', kind: 'panel', label: tr('My points, card by card', 'Mere point, patta patta'), note: tr('Stay or leave?', 'Ruku ya chhodun?'), off, Panel: Loose },
    { id: 'jok', ic: 'star', sec: 'look', kind: 'panel', label: tr('Where are the jokers?', 'Joker kahan hain?'), note: tr('Mine, thrown and hidden', 'Mere, phenke hue aur chhupe hue'), off, Panel: Jokers },
    { id: 'heavy', ic: 'flag', sec: 'show', kind: 'toggle', label: tr('Mark dear loose cards', 'Mehnge khule patte laal dikhein'), note: tr('Tens and pictures that fit nowhere yet', '9 se upar ke patte jo kahin nahi baithte') },
    { id: 'fresh', ic: 'eye', sec: 'show', kind: 'toggle', def: true, label: tr('Mark the card I just took', 'Naya uthaya patta chamke'), note: tr('So you never lose it in the hand', 'Taaki haath mein kho na jaaye') },
    { id: 'tidy', ic: 'sort', sec: 'auto', kind: 'toggle', label: tr('Always sort my hand for me', 'Har baar group khud bana do'), note: tr('New best groups after every card', 'Har naye patte ke baad sabse acche group') },
    { id: 'closed', ic: 'play', sec: 'auto', kind: 'toggle', label: tr('Take from the deck when the open card is no use', 'Khula patta bekaar ho toh gaddi se khud uthao'), note: tr('You still choose what to throw', 'Phenkna phir bhi tum chunoge') }]; },
  auto: (t) => { const v = g(t); if (!on('rummy', 'closed') || !v.can.drawClosed || v.hand.length !== 13 || v.seats[t.you].turns === 0) return null; if (v.can.drawOpen && v.openTop !== null) { if (v.openTop >= 104 || isJoker(v.openTop, v.wildRank)) return null; if (worth([...v.hand, v.openTop], v.wildRank) < worth(v.hand, v.wildRank)) return null; } return { a: { t: 'draw', from: 'closed' }, ms: 800 }; },
  moments: () => { const show = (t: TableView) => t.ev.k === 'declare' && t.ev.seat === t.you && t.ev.valid === true; const gr = (t: TableView) => g(t).seats[t.you].show?.groups ?? bestMelds(g(t).hand, g(t).wildRank).groups; return [
    { id: 'fast', name: tr('Quick hands', 'Bijli ki raftaar'), note: tr('Declare within your first six turns', 'Pehli chhe baari mein hi declare karo'), hit: (t) => show(t) && g(t).seats[t.you].turns <= 6 },
    { id: 'clean', name: tr('No jokers needed', 'Joker ke bina'), note: tr('Declare without a single joker', 'Ek bhi joker ke bina declare karo'), hit: (t) => show(t) && gr(t).flat().every((c) => !isJoker(c, g(t).wildRank) && c < 104) },
    { id: 'long', name: tr('Long train', 'Lambi rail'), note: tr('Declare with a run of five or more', 'Paanch ya zyada patton ke sequence ke saath declare karo'), hit: (t) => show(t) && gr(t).some((x) => x.length >= 5) },
    { id: 'full', name: tr('Caught them cold', 'Sabko pakda'), note: tr('Win a deal while somebody sits on 60 points or more', 'Deal jeeto jab kisi ke paas 60 ya zyada point hon'), hit: (t) => show(t) && g(t).seats.some((s, i) => i !== t.you && (s.points ?? 0) >= 60) },
    { id: 'open', name: tr('Thanks for that card', 'Shukriya, wahi chahiye tha'), note: tr('Take an open card and declare in the same turn', 'Khula patta uthao aur usi baari mein declare karo'), hit: (t) => { if (!show(t)) return false; const l = round(t); const d = [...l].reverse().find((b) => b.e.k === 'draw' && b.e.seat === t.you); return d?.e.from === 'open'; } },
    { id: 'wise', name: tr('Wise to leave', 'Samajhdaari'), note: tr('Leave on your first turn, and see somebody else count 40 or more', 'Pehli baari pe chhodo, aur koi doosra 40 ya zyada gine'), hit: (t) => g(t).phase === 'over' && t.ev.k !== 'drop' && g(t).seats[t.you].status === 'dropped' && (g(t).seats[t.you].points ?? 99) <= 25 && g(t).seats.some((s, i) => i !== t.you && s.status !== 'dropped' && (s.points ?? 0) >= 40) },
  ]; },
  records: () => [
    { id: 'turns', label: tr('Fastest show, in turns', 'Sabse jaldi show, kitni baari mein'), low: true, val: (t) => (g(t).declarer === t.you ? g(t).seats[t.you].turns : null) },
    { id: 'pts', label: tr('Fewest points when you lost', 'Haar mein sabse kam point'), low: true, val: (t) => (g(t).winner !== t.you ? g(t).seats[t.you].points : null) },
    { id: 'shows', label: tr('Right shows in one game', 'Ek game mein sahi show'), val: (t) => beats(t).filter((b) => b.e.k === 'declare' && b.e.seat === t.you && b.e.valid).length || null },
    { id: 'deals', label: tr('Longest game, in deals', 'Sabse lamba game, kitni deal'), val: (t) => g(t).deal },
  ],
  facts: (t, s) => { const v = g(t); const l = round(t).filter((b) => b.e.seat === s); const all = beats(t).filter((b) => b.e.seat === s); const last = [...l].reverse().find((b) => b.e.k === 'discard'); return [
    [tr('Turns this deal', 'Is deal mein baari'), v.seats[s]?.turns ?? 0], [tr('Took open cards', 'Khule patte uthaye'), l.filter((b) => b.e.k === 'draw' && b.e.from === 'open').length], [tr('Last card thrown', 'Aakhri phenka patta'), last ? <Rk id={Number(last.e.card)} /> : '·'],
    [tr('Shows', 'Show kiye'), all.filter((b) => b.e.k === 'declare').length], [tr('Total', 'Kul'), v.deals === 1 ? (v.seats[s]?.points ?? '·') : v.totals[s]]]; },
};
void Bars; void suits;
