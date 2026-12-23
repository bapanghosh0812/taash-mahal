import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import type { Beat, Khaas } from './core';
import { Bars, Empty, Nums, beats, early, free, on, pct } from './core';
import { Face } from './common';
import { localTable } from '../practice';
import { act } from '../net';
import { sfx } from '../audio';
import { fmt, short } from '../ui/bits';
import { Icon } from '../ui/icons';
import { tr } from '../i18n';
import { Amt, K, nameOf, ne } from '../boards/say';
import { pkName, pkSay, tpName, tpSay } from '../boards/hands';
import { bestAs, compareAt, handPercentile, handRank, type TeenPattiView, type TPShowdown } from '../../../shared/src/games/teenpatti';
import { evaluate7, evaluateBest, type PokerShowdown, type PokerView } from '../../../shared/src/games/poker';
import type { TableView } from '../../../shared/src/protocol';

const FRESH = new Set(['start', 'deal']);
/** the beats of every hand played so far, oldest first */
function hands(t: TableView): Beat[][] { const out: Beat[][] = []; for (const b of beats(t)) { if (FRESH.has(b.e.k) || !out.length) out.push([]); out[out.length - 1].push(b); } return out; }

/** The row of moves a player may choose before the turn comes. */
export function EarlyRow({ items, at }: { items: [string, string][]; at: string }) {
  const now = early.value?.at === at || early.value?.id === 'out' ? early.value?.id : null;
  return <div class="early" role="group" aria-label={tr('Choose before your turn', 'Baari se pehle chuno')}><small>{tr('Before my turn', 'Baari se pehle')}</small>{items.map(([id, l]) => <button class={now === id ? 'on' : ''} aria-pressed={now === id} onClick={() => { sfx.click(); early.value = now === id ? null : { id, at }; }}>{now === id && <Icon name="check" size={16} />}{l}</button>)}</div>;
}
/** after the hand: show your cards to the table by choice */
export const ShowMine = () => <button class="redeal show-mine" onClick={() => { sfx.card(); void act('table.act', { a: { t: 'reveal' } }); }}><Icon name="eye" size={18} /> {tr('Show my cards', 'Apne patte dikhao')}</button>;

const rng = () => Math.random();
function draw(pool: number[], n: number): number[] { for (let i = 0; i < n; i++) { const j = i + Math.floor(rng() * (pool.length - i)); [pool[i], pool[j]] = [pool[j], pool[i]]; } return pool.slice(0, n); }
const PreT = () => ({ id: 'pre', ic: 'clock', sec: 'auto' as const, kind: 'toggle' as const, label: tr('Choose my move early', 'Apni chaal pehle se chuno'), note: tr('Small buttons while the others think', 'Doosre sochein tab tak chhote button') });
const RushT = () => ({ id: 'rush', ic: 'next', sec: 'auto' as const, kind: 'toggle' as const, label: tr('Hurry when I am out', 'Main chhod dun toh jaldi khatam karo'), note: tr('Practice: the rest of the hand is played quickly', 'Practice mein baaki hand tez chalega') });

/* ================================================================== Teen Patti */

const tp = (t: TableView) => t.g as TeenPattiView;
const tpEnd = (h: Beat[]): TPShowdown | null => { for (let i = h.length - 1; i >= 0; i--) { const g = h[i].g as TeenPattiView; if (g.last && g.last.hand === g.hand && g.last.reason !== 'sideshow' && (g.phase === 'handEnd' || g.phase === 'over')) return g.last; } return null; };
const tpMine = (h: Beat[]): number[] | null => { for (const b of h) if ((b.g as TeenPattiView).cards) return (b.g as TeenPattiView).cards; return null; };

function TpHistory({ t }: { t: TableView }) {
  const l = hands(t).map((h) => ({ n: (h[0].g as TeenPattiView).hand, end: tpEnd(h), mine: tpMine(h) })).filter((x) => x.end).reverse(); if (!l.length) return <Empty>{tr('No hand is finished yet.', 'Abhi koi hand poora nahi hua.')}</Empty>; const v = tp(t);
  return <div class="kh-hist">{l.map((x) => { const e = x.end!; const w = e.winners[0]; const me = x.mine && !e.reveal.some((r) => r.seat === t.you); return <div class={e.winners.includes(t.you) ? 'me' : ''}><header><b>Hand {x.n}</b><span>{tr(`${nameOf(t, w)} won`, `${ne(t, w)} jeeta`)} <Amt n={e.pot} /></span></header>{e.reveal.map((r) => <p><span class="kh-row">{r.cards.map((c) => <Face g="teenpatti" c={c} win={e.winners.includes(r.seat)} />)}</span><small>{nameOf(t, r.seat)}: {tpSay(r.cards, v.variant)}</small></p>)}{me && <p><span class="kh-row">{x.mine!.map((c) => <Face g="teenpatti" c={c} dim />)}</span><small>{tr('Yours', 'Tumhare')}: {tpSay(x.mine!, v.variant)}</small></p>}{!e.reveal.length && !me && <p class="small">{tr('Everyone else gave up, no cards were shown.', 'Baaki sab ne chhod diya, patte nahi khule.')}</p>}</div>; })}</div>;
}
/** share of random deals in which these cards beat everyone still in */
function tpChance(v: TeenPattiView, tries = 700): number { const mine = v.cards!; const rest = Array.from({ length: 52 }, (_, i) => i).filter((c) => !mine.includes(c) && c !== v.wildCard); const n = Math.max(1, v.active - 1); let w = 0; for (let i = 0; i < tries; i++) { const d = draw(rest, n * 3); let ok = true; for (let j = 0; j < n && ok; j++) if (compareAt(mine, d.slice(j * 3, j * 3 + 3), v.variant, v.wild) < 0) ok = false; if (ok) w++; } return w / tries; }
function TpChance({ t }: { t: TableView }) {
  const v = tp(t); const c = useMemo(() => (v.cards ? tpChance(v) : null), [v.hand, v.active, String(v.cards)]); const cost = v.cost.chaal, get = v.pot;
  return <div>{c === null ? <Empty>{tr('Look at your cards first. Blind, it is a coin toss for everyone.', 'Pehle apne patte dekho. Bina dekhe sabka mauka barabar hai.')}</Empty> : <><Nums items={[[pct(c), tr('chance to win now', 'abhi jeetne ka mauka')], [v.active - 1, tr('others still in', 'aur log khel mein')], [pct(handPercentile(bestAs(v.cards!, v.variant, v.wild))), tr('of all hands are lower', 'haath isse chhote')]]} /><p>{tr('Counted over 700 made-up deals: what the others might hold, not what they do hold.', '700 farzi deal khel ke gina: doosron ke paas kya ho sakta hai, unke asli patte nahi dekhe.')}</p></>}{cost > 0 && <p>{tr(`You pay ${fmt(cost)} to win ${fmt(get)}: worth it if you win more than ${pct(cost / (get + cost))} of the time.`, `${fmt(cost)} daal ke ${fmt(get)} jeet sakte ho: 100 mein se ${Math.round(cost / (get + cost) * 100)} se zyada baar jeeto toh faayda.`)}</p>}</div>;
}
function Rare() {
  const rows: [number, number][] = [[6, 52], [5, 48], [4, 720], [3, 1096], [2, 3744], [1, 16440]];
  return <div><p>{tr('Out of all 22,100 ways to deal three cards:', 'Teen patte 22,100 tarike se bat sakte hain. Unmein se:')}</p><div class="kh-lines">{rows.map(([r, n]) => <div><b>{tpName(r)}</b><span>{n > 5000 ? tr(`${fmt(n)} deals, about ${Math.round(n / 221)} in 100`, `${fmt(n)} baar, yaani 100 mein lagbhag ${Math.round(n / 221)}`) : tr(`${fmt(n)} deals, about 1 in ${Math.round(22100 / n)}`, `${fmt(n)} baar, yaani lagbhag ${Math.round(22100 / n)} mein ek`)}</span></div>)}</div></div>;
}
function Money({ t }: { t: TableView }) {
  const v = tp(t); const pay = beats(t).filter((b) => typeof b.e.amount === 'number'); const start = Math.round((v.players.reduce((a, p) => a + p.chips, 0) + (v.phase === 'handEnd' || v.phase === 'over' ? 0 : v.pot)) / v.players.length);
  return <div><p>{tr(`In this hand ${fmt(v.players[t.you]?.inPot ?? 0)} of the ${fmt(v.pot)} in the pot is yours. The hand ends by itself at ${fmt(v.potLimit)}.`, `Is hand ke ${fmt(v.pot)} ke pot mein ${fmt(v.players[t.you]?.inPot ?? 0)} tumhare hain. ${fmt(v.potLimit)} pe hand khud khatam hota hai.`)}</p><Bars rows={v.players.map((p, i) => ({ name: nameOf(t, i), me: i === t.you, v: p.chips, text: <>{short(p.chips)} <small class={p.chips - start >= 0 ? 'plus' : 'minus'}>{p.chips - start >= 0 ? '+' : '−'}{short(Math.abs(p.chips - start))}</small></> }))} /><p class="small">{tr(`${pay.length} times someone has paid in so far.`, `Ab tak ${pay.length} baar kisi ne pot mein daala.`)}</p></div>;
}
export const tpKhaas: Khaas = {
  extras: (t) => { const v = tp(t); return [
    { id: 'hist', ic: 'log', sec: 'look', kind: 'panel', label: tr('Hands so far', 'Pichhle saare hand'), note: tr('Who won, with which cards', 'Kaun jeeta, kin patton se'), Panel: TpHistory },
    { id: 'money', ic: 'scroll', sec: 'look', kind: 'panel', label: tr('Chips up and down', 'Kiske chips badhe, kiske ghate'), note: tr('Since the first hand', 'Pehle hand se ab tak'), Panel: Money },
    { id: 'rare', ic: 'star', sec: 'look', kind: 'panel', label: tr('How rare is each hand?', 'Kaun sa haath kitna kam aata hai?'), note: tr('A trail comes about once in 425 deals', 'Trail lagbhag 425 mein ek baar'), Panel: Rare },
    ...(free(t) ? [{ id: 'chance', ic: 'bulb', sec: 'look' as const, kind: 'panel' as const, label: tr('My chance to win', 'Mera jeetne ka mauka'), note: tr('And whether the price is worth it', 'Aur daalna faayde ka hai ya nahi'), off: v.phase === 'betting' && v.players[t.you]?.status !== 'packed' ? null : tr('While you are in the hand', 'Jab tum hand mein ho'), Panel: TpChance }] : []),
    { id: 'see', ic: 'eye', sec: 'auto', kind: 'toggle', label: tr('Always look at my cards', 'Patte hamesha dekh ke khelo'), note: tr('Seen from your first turn; every chaal costs double', 'Pehli baari se hi khule; har chaal double') },
    PreT(), RushT()]; },
  auto: (t) => {
    const v = tp(t); if (v.phase !== 'betting') return null; const q = early.value; if (q) { early.value = null; if (q.id === 'out' && v.can.pack) return { a: { t: 'pack' }, ms: 420 }; if (q.id === 'call' && v.can.chaal && q.at === `${v.hand}-${v.stake}`) return { a: { t: 'chaal' }, ms: 420 }; }
    return v.can.see && on('teenpatti', 'see') ? { a: { t: 'see' }, ms: 500 } : null;
  },
  moments: () => { const end = (t: TableView) => { const v = tp(t); return v.phase === 'handEnd' && v.last && v.last.hand === v.hand && v.last.reason !== 'sideshow' && t.ev.k !== 'shown' && v.last.winners.includes(t.you) ? v.last : null; }; const rk = (t: TableView, e: TPShowdown) => { const c = e.reveal.find((r) => r.seat === t.you)?.cards ?? tp(t).cards; return c ? handRank(bestAs(c, tp(t).variant, tp(t).wild)).rank : 0; }; return [
    { id: 'trail', name: tr('Three of a kind', 'Trail'), note: tr('Be dealt three cards of one number', 'Teeno patte ek hi number ke mile'), hit: (t) => t.ev.k === 'see' && t.ev.seat === t.you && !!tp(t).cards && handRank(tp(t).cards!).rank === 6 },
    { id: 'pure', name: 'Pure sequence', note: tr('Win a hand with a pure sequence', 'Pure sequence se hand jeeto'), hit: (t) => { const e = end(t); return !!e && rk(t, e) === 5; } },
    { id: 'blind', name: tr('Eyes shut', 'Aankh band karke'), note: tr('Win a pot without ever looking at your cards', 'Apne patte dekhe bina pot jeeto'), hit: (t) => !!end(t) && tp(t).players[t.you].status === 'blind' },
    { id: 'bluff', name: tr('All talk', 'Khaali haath, bhari jeb'), note: tr('Everyone gives up while you hold nothing but a high card', 'Tumhare paas kuch nahi, phir bhi sab chhod dein'), hit: (t) => { const e = end(t); return !!e && e.reason === 'pack' && !!tp(t).cards && rk(t, e) === 1; } },
    { id: 'pot', name: tr('A mountain of chips', 'Chips ka pahaad'), note: tr('Win a pot of 25 times the boot', 'Boot se 25 guna bada pot jeeto'), hit: (t) => (end(t)?.pot ?? 0) >= tp(t).boot * 25 },
    { id: 'side', name: tr('Whispered win', 'Chupke se jeet'), note: tr('Win a sideshow', 'Sideshow jeeto'), hit: (t) => t.ev.k === 'sideshow' && t.ev.winner === t.you },
  ]; },
  records: () => { const mine = (t: TableView) => hands(t).map((h) => ({ e: tpEnd(h), c: tpMine(h) })); return [
    { id: 'pot', label: tr('Biggest pot won', 'Sabse bada pot jo jeeta'), show: fmt, val: (t) => Math.max(0, ...mine(t).filter((x) => x.e?.winners.includes(t.you)).map((x) => x.e!.pot)) || null },
    { id: 'hand', label: tr('Best hand held', 'Sabse accha haath jo mila'), show: (n) => tpName(n), val: (t) => Math.max(0, ...mine(t).filter((x) => x.c).map((x) => handRank(x.c!).rank)) || null },
    { id: 'wins', label: tr('Hands won in a game', 'Ek game mein jeete hand'), val: (t) => mine(t).filter((x) => x.e?.winners.includes(t.you)).length },
    { id: 'chips', label: tr('Most chips at the end', 'Aakhir mein sabse zyada chips'), show: fmt, val: (t) => tp(t).players[t.you].chips },
  ]; },
  facts: (t, s) => { const h = hands(t); const l = beats(t).filter((b) => b.e.seat === s); const n = (k: string) => l.filter((b) => b.e.k === k).length; const blind = l.filter((b) => b.e.blind).length; return [
    ['Chips', fmt(tp(t).players[s]?.chips ?? 0)], [tr('Hands won', 'Hand jeete'), h.filter((x) => tpEnd(x)?.winners.includes(s)).length], [tr('Gave up', 'Patte chhode'), tr(`${n('pack')} times`, `${n('pack')} baar`)], [tr('Raised', 'Badhaya'), tr(`${n('raise')} times`, `${n('raise')} baar`)], [tr('Played blind', 'Bina dekhe khela'), tr(`${blind} times`, `${blind} baar`)]]; },
};

/* ================================================================== Poker */

const pk = (t: TableView) => t.g as PokerView;
const pkEnd = (h: Beat[]): PokerShowdown | null => { for (let i = h.length - 1; i >= 0; i--) { const g = h[i].g as PokerView; if (g.lastShowdown && g.lastShowdown.hand === g.hand) return g.lastShowdown; } return null; };
const ALL = Array.from({ length: 52 }, (_, i) => i);
/** chips as big blinds when the player likes to think that way */
export const chips = (v: PokerView, n: number, brief = true): string => (on('poker', 'bb') ? `${Math.round(n / v.bigBlind * 10) / 10} BB` : brief ? short(n) : fmt(n));

/** the cards still to come that would give you a better kind of hand, not just a better table */
export function outs(v: PokerView): number[] { if (v.hole.length !== 2 || v.board.length < 3 || v.board.length > 4) return []; const seen = [...v.hole, ...v.board]; const now = evaluateBest(seen).cat; return ALL.filter((c) => { if (seen.includes(c)) return false; const cat = evaluateBest([...seen, c]).cat; return cat > now && cat > evaluateBest([...v.board, c]).cat; }); }
export function equity(v: PokerView, tries = 500): number { const seen = [...v.hole, ...v.board]; const rest = ALL.filter((c) => !seen.includes(c)); const n = Math.max(1, v.seats.filter((p, i) => i !== v.seat && p.inHand && !p.folded).length); const need = 5 - v.board.length; let w = 0; for (let i = 0; i < tries; i++) { const d = draw(rest, need + n * 2); const board = [...v.board, ...d.slice(0, need)]; const me = evaluate7([...v.hole, ...board]).score; let best = 0, ties = 1; for (let j = 0; j < n; j++) { const x = evaluate7([...d.slice(need + j * 2, need + j * 2 + 2), ...board]).score; if (x > best) best = x; if (x === me) ties++; } if (me > best) w += 1; else if (me === best) w += 1 / ties; } return w / tries; }
function PkChance({ t }: { t: TableView }) {
  const v = pk(t); const key = `${v.hand}-${v.board.length}-${v.seats.filter((p) => !p.folded).length}`; const e = useMemo(() => equity(v), [key]); const o = useMemo(() => outs(v), [key]); const left = 5 - v.board.length;
  return <div><Nums items={[[pct(e), tr('chance to win now', 'abhi jeetne ka mauka')], [v.seats.filter((p, i) => i !== t.you && p.inHand && !p.folded).length, tr('others still in', 'aur log khel mein')]]} />{v.board.length >= 3 && left > 0 && (o.length ? <><p>{tr(`${o.length} cards would lift your hand. About ${Math.min(100, o.length * (left === 2 ? 4 : 2))} in 100 that one of them comes.`, `${o.length} patte tumhara haath badha denge. 100 mein lagbhag ${Math.min(100, o.length * (left === 2 ? 4 : 2))} baar unmein se ek aayega.`)}</p><div class="kh-row wrap">{o.map((c) => <K c={c} />)}</div></> : <p>{tr('No single card gives you a better kind of hand.', 'Koi ek patta tumhara haath bada nahi kar sakta.')}</p>)}<p class="small">{tr('Counted over 500 made-up deals. It never looks at the real cards of the others.', '500 farzi deal khel ke gina. Doosron ke asli patte nahi dekhe jaate.')}</p></div>;
}
function Odds({ t }: { t: TableView }) {
  const v = pk(t); const c = v.toCall, p = v.pot; const need = c > 0 ? c / (p + c) : 0;
  return <div>{c > 0 ? <><Nums items={[[chips(v, c), tr('you pay', 'tum daaloge')], [chips(v, p), tr('you can win', 'jeet sakte ho')], [pct(need), tr('is the break-even', 'itna mauka chahiye')]]} /><p>{tr(`If you would win more often than ${Math.round(need * 100)} times in 100, calling pays off over time.`, `100 mein se ${Math.round(need * 100)} se zyada baar jeet sako, tabhi call mein lambe samay mein faayda hai.`)}</p></> : <p>{tr('Nothing to pay right now: checking is free.', 'Abhi kuch nahi daalna: check free hai.')}</p>}<p class="small">{tr(`Blinds now: ${fmt(v.smallBlind)} and ${fmt(v.bigBlind)}. You have ${Math.round((v.seats[t.you]?.chips ?? 0) / v.bigBlind)} big blinds left.`, `Abhi blinds ${fmt(v.smallBlind)} aur ${fmt(v.bigBlind)}. Tumhare paas ${Math.round((v.seats[t.you]?.chips ?? 0) / v.bigBlind)} big blind bache hain.`)}</p></div>;
}
function PkHistory({ t }: { t: TableView }) {
  const l = hands(t).map((h) => ({ g: h[0].g as PokerView, end: pkEnd(h) })).filter((x) => x.end).reverse(); if (!l.length) return <Empty>{tr('No hand is finished yet.', 'Abhi koi hand poora nahi hua.')}</Empty>;
  return <div class="kh-hist">{l.map(({ g, end }) => { const e = end!; const w = e.won.findIndex((n) => n === Math.max(...e.won)); const mine = g.hole.length === 2 && !e.shown.some((x) => x.seat === t.you); return <div class={e.won[t.you] > 0 ? 'me' : ''}><header><b>Hand {e.hand}</b><span>{tr(`${nameOf(t, w)} won`, `${ne(t, w)} jeeta`)} <Amt n={e.won[w]} /></span></header>{e.board.length > 0 && <p><span class="kh-row">{e.board.map((c) => <Face g="poker" c={c} />)}</span><small>{tr('On the table', 'Table pe')}</small></p>}{e.shown.map((r) => <p><span class="kh-row">{r.cards.map((c) => <Face g="poker" c={c} win={e.won[r.seat] > 0} />)}</span><small>{nameOf(t, r.seat)}: {pkSay([...r.cards, ...e.board])}</small></p>)}{mine && <p><span class="kh-row">{g.hole.map((c) => <Face g="poker" c={c} dim />)}</span><small>{tr('Yours', 'Tumhare')}{e.board.length >= 3 ? `: ${pkSay([...g.hole, ...e.board])}` : ''}</small></p>}</div>; })}</div>;
}
/** Practice: the shared cards that would have come had the hand gone on. */
function Rabbit({ t }: { t: TableView }) {
  const v = pk(t); const s = localTable()?.s; if (!s?.deck || v.board.length >= 5) return <Empty>{tr('All five cards were already out.', 'Paanchon patte pehle hi khul chuke the.')}</Empty>; const more = (s.deck as number[]).slice(0, 5 - v.board.length); const all = [...v.board, ...more];
  return <div class="center"><p>{tr('Had nobody given up, these would have come:', 'Koi na chhodta toh yeh patte aate:')}</p><div class="kh-row big">{all.map((c, i) => <Face g="poker" c={c} dim={i < v.board.length} win={i >= v.board.length} />)}</div>{v.hole.length === 2 && <p>{tr('You would have had', 'Tumhare paas hota')}: <b>{pkSay([...v.hole, ...all])}</b></p>}</div>;
}
const FREQ: [number, string][] = [[9, '30,940'], [8, '3,590'], [7, '594'], [6, '38'], [5, '33'], [4, '22'], [3, '21'], [2, '4.3'], [1, '2.3'], [0, '5.7']];
export const pkKhaas: Khaas = {
  extras: (t) => { const v = pk(t); const me = v.seats[t.you]; const inn = v.hole.length === 2 && me && !me.folded && v.phase !== 'handEnd' && v.phase !== 'over'; return [
    ...(free(t) ? [{ id: 'chance', ic: 'bulb', sec: 'look' as const, kind: 'panel' as const, label: tr('My chance and my outs', 'Mera mauka aur kaam ke patte'), note: tr('Which cards would help you', 'Kaun se patte aaye toh baat bane'), off: inn ? null : tr('While you are in the hand', 'Jab tum hand mein ho'), Panel: PkChance }] : []),
    { id: 'odds', ic: 'scroll', sec: 'look', kind: 'panel', label: tr('Is the call worth it?', 'Call karna faayde ka hai?'), note: tr('The price against the pot', 'Kitna daalna, kitna milna'), off: inn ? null : tr('While you are in the hand', 'Jab tum hand mein ho'), Panel: Odds },
    { id: 'hist', ic: 'log', sec: 'look', kind: 'panel', label: tr('Hands so far', 'Pichhle saare hand'), note: tr('Table cards, winners and yours', 'Table ke patte, jeetne wale aur tumhare'), Panel: PkHistory },
    { id: 'rare', ic: 'star', sec: 'look', kind: 'panel', label: tr('How rare is each hand?', 'Kaun sa haath kitna kam aata hai?'), note: tr('With seven cards', 'Saat patton mein'), Panel: () => <div class="kh-lines">{FREQ.map(([c, n]) => <div><b>{pkName(c)}</b><span>{tr(`about 1 in ${n}`, `lagbhag ${n} mein ek`)}</span></div>)}</div> },
    ...(free(t) ? [{ id: 'rabbit', ic: 'eye', sec: 'look' as const, kind: 'panel' as const, label: tr('What would have come?', 'Aage kaun se patte aate?'), note: tr('After a hand that ended early', 'Jab hand beech mein khatam ho'), off: v.phase === 'handEnd' && v.board.length < 5 ? null : tr('When a hand ends early', 'Jab hand jaldi khatam ho'), Panel: Rabbit }] : []),
    { id: 'bb', ic: 'sort', sec: 'show', kind: 'toggle', label: tr('Count in big blinds', 'Big blind mein gino'), note: tr('12 BB in place of 2,400', '2,400 ki jagah 12 BB') },
    { id: 'tagodds', ic: 'eye', sec: 'show', kind: 'toggle', label: tr('Price on the call button', 'Call pe mauka likho'), note: tr('How often you must win to break even', 'Kitni baar jeetna zaroori hai') },
    PreT(), RushT()]; },
  auto: (t) => { const v = pk(t); const q = early.value; if (!q || v.phase !== 'betting') return null; early.value = null; if (q.id === 'out') return { a: { t: v.can.check ? 'check' : 'fold' }, ms: 420 }; if (q.id === 'check') return v.can.check ? { a: { t: 'check' }, ms: 420 } : null; if (q.id === 'call' && q.at === `${v.hand}-${v.street}-${v.curBet}`) return v.can.call ? { a: { t: 'call' }, ms: 420 } : v.can.check ? { a: { t: 'check' }, ms: 420 } : null; return null; },
  moments: () => { const end = (t: TableView) => { const v = pk(t); return v.phase === 'handEnd' && t.ev.k !== 'shown' && t.ev.k !== 'turn' && v.lastShowdown?.hand === v.hand && v.lastShowdown.won[t.you] > 0 ? v.lastShowdown : null; }; const cat = (t: TableView) => { const e = end(t); return e && !e.byFold && pk(t).hole.length === 2 ? evaluateBest([...pk(t).hole, ...e.board]).cat : -1; }; return [
    { id: 'flush', name: tr('One colour', 'Sab ek rang'), note: tr('Win with a flush', 'Flush se jeeto'), hit: (t) => cat(t) === 5 },
    { id: 'full', name: 'Full house', note: tr('Win with a full house', 'Full house se jeeto'), hit: (t) => cat(t) === 6 },
    { id: 'four', name: tr('The rare ones', 'Saalon mein ek baar'), note: tr('Win with four of a kind or a straight flush', 'Chaar ek jaise ya straight flush se jeeto'), hit: (t) => cat(t) >= 7 },
    { id: 'allin', name: tr('Everything in', 'Sab kuch daav pe'), note: tr('Go all in and win the showdown', 'All in karo aur showdown jeeto'), hit: (t) => { const e = end(t); return !!e && !e.byFold && beats(t).slice(-30).some((b) => b.e.k === 'allin' && b.e.seat === t.you && b.g.hand === pk(t).hand); } },
    { id: 'bluff', name: tr('Nothing at all', 'Khaali haath jeet'), note: tr('Everyone folds after the flop while you hold only a high card', 'Flop ke baad sab chhod dein aur tumhare paas jodi bhi na ho'), hit: (t) => { const e = end(t); return !!e && e.byFold && pk(t).board.length >= 3 && pk(t).hole.length === 2 && evaluateBest([...pk(t).hole, ...pk(t).board]).cat === 0; } },
    { id: 'seven', name: tr('The worst start', 'Sabse kharab shuruaat'), note: tr('Win a pot with 7 and 2', '7 aur 2 se pot jeeto'), hit: (t) => !!end(t) && [...pk(t).hole].map((c) => c % 13 + 2).sort((a, b) => a - b).join() === '2,7' },
  ]; },
  records: () => { const ends = (t: TableView) => hands(t).map((h) => ({ e: pkEnd(h), g: h[0].g as PokerView })).filter((x) => x.e); return [
    { id: 'pot', label: tr('Biggest pot won', 'Sabse bada pot jo jeeta'), show: fmt, val: (t) => Math.max(0, ...ends(t).map((x) => x.e!.won[t.you])) || null },
    { id: 'hand', label: tr('Best hand shown', 'Sabse bada haath jo dikhaya'), show: (n) => pkName(n), val: (t) => { const xs = ends(t).filter((x) => x.e!.shown.some((q) => q.seat === t.you)).map((x) => evaluateBest([...x.g.hole, ...x.e!.board]).cat); return xs.length ? Math.max(...xs) : null; } },
    { id: 'wins', label: tr('Hands won in a game', 'Ek game mein jeete hand'), val: (t) => ends(t).filter((x) => x.e!.won[t.you] > 0).length },
    { id: 'chips', label: tr('Most chips at the end', 'Aakhir mein sabse zyada chips'), show: fmt, val: (t) => pk(t).seats[t.you].chips },
  ]; },
  facts: (t, s) => { const h = hands(t); const l = beats(t).filter((b) => b.e.seat === s); const n = (k: string) => l.filter((b) => b.e.k === k).length; const inn = h.filter((x) => x.some((b) => b.e.seat === s && b.g.street === 'preflop' && ['call', 'bet', 'raise', 'allin'].includes(b.e.k))).length; const sd = h.map(pkEnd).filter((e) => e?.shown.some((x) => x.seat === s)); return [
    ['Chips', fmt(pk(t).seats[s]?.chips ?? 0)], [tr('Pays to play', 'Paise daal ke khelte hain'), tr(`${inn} of ${h.length} hands`, `${h.length} mein ${inn} hand`)], [tr('Raised or bet', 'Badhaya ya lagaya'), tr(`${n('raise') + n('bet')} times`, `${n('raise') + n('bet')} baar`)], [tr('Folded', 'Chhoda'), tr(`${n('fold')} times`, `${n('fold')} baar`)], [tr('Showdowns won', 'Showdown jeete'), sd.length ? tr(`${sd.filter((e) => e!.won[s] > 0).length} of ${sd.length}`, `${sd.length} mein ${sd.filter((e) => e!.won[s] > 0).length}`) : '·']]; },
};
export type { ComponentChildren };
