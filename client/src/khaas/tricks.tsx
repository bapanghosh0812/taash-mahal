import type { ComponentChildren } from 'preact';
import type { Beat, Khaas } from './core';
import { Bars, Empty, Nums, autoCard, free, on, round, beats } from './core';
import { Face } from './common';
import { tr } from '../i18n';
import { K, RANK1, SuitIc, nameOf, ne } from '../boards/say';
import { botBid } from '../../../shared/src/bot';
import { suitOf } from '../../../shared/src/cards';
import { fmtPoints } from '../../../shared/src/callbreak';
import type { CBView } from '../../../shared/src/games/callbreak';
import { DEAL_POINTS, deck29, points29, power29, handEstimate, type TwentyNineView } from '../../../shared/src/games/twentynine';
import type { TableView } from '../../../shared/src/protocol';

type Trick = { cards: { seat: number; card: number }[]; winner: number; points?: number };
const done = (l: Beat[]): Trick[] => l.filter((b) => b.e.k === 'play' && b.g.lastTrick && b.g.trick.length === b.g.lastTrick.cards.length).map((b) => b.g.lastTrick);
/** suits a player has shown to be out of: they did not follow the first card */
function voids(l: Beat[], seat: number): number[] { const out = new Set<number>(); for (const b of l) { if (b.e.k !== 'play' || b.e.seat !== seat) continue; const tk = b.g.trick as Trick['cards']; if (!tk.length) continue; const mine = tk.find((x) => x.seat === seat); if (mine && suitOf(tk[0].card) !== suitOf(mine.card)) out.add(suitOf(tk[0].card)); } return [...out].sort(); }
const voidNote = (xs: number[]): ComponentChildren => (xs.length ? xs.map((s) => <><SuitIc s={s} /> </>) : tr('Not known yet', 'Abhi pata nahi'));

function Tricks({ t, note }: { t: TableView; note?: (x: Trick) => ComponentChildren }) {
  const l = done(round(t)); if (!l.length) return <Empty>{tr('No trick is finished yet in this round.', 'Is round mein abhi koi haath poora nahi hua.')}</Empty>;
  return <div class="kh-tricks">{l.map((x, i) => <div class={x.winner === t.you ? 'me' : ''}><b>{i + 1}</b><div class="kh-row">{x.cards.map((c) => <span class="kh-who"><Face g="callbreak" c={c.card} win={c.seat === x.winner} dim={c.seat !== x.winner} /><small>{nameOf(t, c.seat)}</small></span>)}</div><em>{note?.(x) ?? tr(`${nameOf(t, x.winner)} won`, `${ne(t, x.winner)} jeeta`)}</em></div>)}</div>;
}
/** every card of the deck: gone, in my hand, or still with the others */
function Tracker({ ranks, gone, mine }: { ranks: number[]; gone: Set<number>; mine: Set<number> }) {
  return <div class="kh-track">{[0, 1, 2, 3].map((s) => { const left = ranks.filter((r) => !gone.has(s * 13 + r - 2) && !mine.has(s * 13 + r - 2)).length; return <div class={s % 2 ? 'r' : ''}><b><SuitIc s={s} /></b>{ranks.map((r) => { const c = s * 13 + r - 2; return <i class={gone.has(c) ? 'gone' : mine.has(c) ? 'mine' : ''}>{RANK1[r]}</i>; })}<em>{left}</em></div>; })}<p class="small"><i class="mine">A</i> {tr('in your hand', 'tumhare haath mein')} <i>A</i> {tr('still with the others', 'abhi doosron ke paas')} <i class="gone">A</i> {tr('gone', 'khela ja chuka')}</p></div>;
}
const HIGH = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
export const handOrder = (g: 'callbreak' | 'twentynine', mode: string, hand: number[], power: (c: number) => number): number[] => (mode === 'high' ? [...hand].sort((a, b) => power(b) - power(a) || suitOf(a) - suitOf(b)) : mode === 'short' ? (() => { const n = [0, 0, 0, 0]; hand.forEach((c) => n[suitOf(c)]++); return [...hand].sort((a, b) => n[suitOf(b)] - n[suitOf(a)] || suitOf(a) - suitOf(b) || power(b) - power(a)); })() : hand);
const sortPick = { id: 'sort', ic: 'sort', sec: 'show' as const, kind: 'pick' as const, def: 'suit', get label() { return tr('How my cards are laid', 'Mere patte kaise lagein'); }, get opts(): [string, string][] { return [['suit', tr('By suit', 'Rang se')], ['high', tr('Highest first', 'Bade pehle')], ['short', tr('Longest suit first', 'Lamba rang pehle')]]; } };
const queueT = () => ({ id: 'queue', ic: 'clock', sec: 'auto' as const, kind: 'toggle' as const, label: tr('Choose my next card early', 'Agla patta pehle se chuno'), note: tr('Tap a card while others play; it is thrown on your turn if it fits', 'Doosron ki baari mein patta chhuo, tumhari baari pe chal jaayega agar chal sakta ho') });
const singleT = () => ({ id: 'single', ic: 'play', sec: 'auto' as const, kind: 'toggle' as const, label: tr('Play the only card that fits', 'Ek hi patta chalta ho toh khud chale'), note: tr('When the rules leave you one choice', 'Jab rule ke hisaab se aur koi raasta na ho') });
const leadT = () => ({ id: 'lead', ic: 'flag', sec: 'show' as const, kind: 'toggle' as const, label: tr('Light up the card in front', 'Jo patta aage hai woh chamke'), note: tr('See who is winning before the trick is over', 'Haath khatam hone se pehle dikhe kaun jeet raha hai') });

/* ================================================================== Callbreak */

const cb = (t: TableView) => t.g as CBView;
/** a card nothing left in the game can beat in its own suit */
export function sure(c: number, played: number[], hand: number[], power: (c: number) => number, all: number[]): boolean { return all.every((x) => suitOf(x) !== suitOf(c) || power(x) <= power(c) || played.includes(x) || hand.includes(x)); }
const ALL52 = Array.from({ length: 52 }, (_, i) => i);
export const cbSure = (v: CBView, c: number) => v.phase === 'playing' && sure(c, [...v.played, ...v.trick.map((x) => x.card)], v.hand, (x) => x % 13, ALL52);

function BidWhy({ t }: { t: TableView }) {
  const v = cb(t); const by = [0, 1, 2, 3].map((s) => v.hand.filter((c) => suitOf(c) === s).sort((a, b) => b - a)); const rk = (c: number) => c % 13 + 2; const n = botBid(v.hand, 1, 8, () => .5);
  const line = (s: number): ComponentChildren => { const l = by[s], top = l.map(rk); if (s === 0) return !l.length ? tr('No spade: you cannot cut anything', 'Ek bhi Hukum nahi: kuch kaat nahi sakte') : l.length >= 4 ? tr(`${l.length} spades: the high ones win, and the extra ones cut`, `${l.length} Hukum: bade wale jeetenge, baaki se kaat sakte ho`) : tr(`${l.length} spades`, `${l.length} Hukum`); if (!l.length) return tr('None: you can cut this suit with a spade', 'Ek bhi nahi: is rang ko Hukum se kaat sakte ho'); if (top[0] === 14) return top[1] === 13 ? tr('Ace and King: two good chances', 'Ikka aur Raja: do acche mauke') : tr('The Ace wins, unless somebody cuts it', 'Ikka jeetega, agar koi kaate nahi'); if (top[0] === 13 && l.length > 1) return tr('The King wins once the Ace has gone', 'Ikka nikal jaaye toh Raja jeetega'); return l.length <= 2 ? tr('Short: soon you can cut here', 'Kam patte: jaldi hi yahan kaat sakoge') : tr('Nothing here wins by itself', 'Yahan apne aap jeetne wala kuch nahi'); };
  return <div class="kh-lines"><Nums items={[[n, tr('tricks look likely', 'haath ban sakte hain')], [v.hand.filter((c) => suitOf(c) === 0).length, 'Hukum'], [v.hand.filter((c) => c % 13 === 12).length, tr('Aces', 'Ikke')]]} />{[0, 1, 2, 3].map((s) => <div><div class="kh-row">{by[s].length ? by[s].map((c) => <K c={c} />) : <SuitIc s={s} />}</div><span>{line(s)}</span></div>)}</div>;
}
function Need({ t }: { t: TableView }) {
  const v = cb(t); const left = 13 - v.won.reduce((a, b) => a + b, 0);
  return <div><p>{tr(`${left} tricks are still to be played in this round.`, `Is round mein ${left} haath baaki hain.`)}</p><Bars max={8} rows={v.bids.map((b, i) => { const need = Math.max(0, (b ?? 0) - v.won[i]); return { name: nameOf(t, i), me: i === t.you, v: b === null ? 0 : need, c: need > left ? '#c8372d' : need === 0 && b !== null ? '#2f9a5b' : undefined, text: b === null ? tr('has not bid', 'bola nahi') : need === 0 ? tr('bid made', 'bid poori') : need > left ? tr(`needs ${need}, cannot`, `${need} chahiye, nahi hoga`) : tr(`needs ${need} more`, `${need} aur chahiye`) }; })} /></div>;
}
export const cbKhaas: Khaas = {
  extras: (t) => { const v = cb(t); return [
    { id: 'track', ic: 'cards', sec: 'look', kind: 'panel', label: tr('Cards still out', 'Kaun se patte bahar hain'), note: tr('All 52, marked as they go', 'Poore 52, jaise jaise nikle'), Panel: ({ t: x }) => { const w = cb(x); return <Tracker ranks={HIGH} gone={new Set([...w.played, ...w.trick.map((c) => c.card)])} mine={new Set(w.hand)} />; } },
    { id: 'tricks', ic: 'log', sec: 'look', kind: 'panel', label: tr('All tricks of this round', 'Is round ke saare haath'), note: tr('Who threw what, one by one', 'Kisne kya phenka, ek ek karke'), Panel: ({ t: x }) => <Tricks t={x} /> },
    { id: 'need', ic: 'flag', sec: 'look', kind: 'panel', label: tr('Who still needs how many', 'Kisko kitne haath aur chahiye'), note: tr('And who can no longer make it', 'Aur kiski bid ab nahi ho sakti'), Panel: Need },
    { id: 'bidwhy', ic: 'bulb', sec: 'look', kind: 'panel', label: tr('What are my cards worth?', 'Mere patte kitne haath denge?'), note: tr('Suit by suit, before you bid', 'Rang rang ka hisaab, bolne se pehle'), off: v.phase === 'bidding' ? null : tr('Only while bidding', 'Sirf bolte waqt'), Panel: BidWhy },
    { id: 'spades', ic: 'star', sec: 'show', kind: 'toggle', label: tr('Count the spades', 'Hukum ginte raho'), note: tr('Shows on the table how many the others hold', 'Table pe dikhega doosron ke paas kitne Hukum bache') },
    { id: 'boss', ic: 'star', sec: 'show', kind: 'toggle', label: tr('Mark my sure cards', 'Mere pakke patte chamkein'), note: tr('Nothing left in that suit can beat them', 'Us rang mein ab inse bada koi nahi bacha') },
    leadT(), sortPick, queueT(), singleT()]; },
  auto: (t) => { const v = cb(t); if (v.phase !== 'playing') return null; const c = autoCard('callbreak', v.legal); return c && { a: { t: 'play', card: c.card }, ms: c.ms }; },
  moments: () => { const end = (t: TableView) => t.ev.roundOver === true; const last = (t: TableView) => cb(t).history[cb(t).history.length - 1]; const won = (t: TableView) => t.ev.trickWinner === t.you; return [
    { id: 'spot', name: tr('Right on the mark', 'Nishane pe'), note: tr('Bid 4 or more and win exactly that many', '4 ya zyada bolo aur theek utne hi jeeto'), hit: (t) => end(t) && last(t).bids[t.you] >= 4 && last(t).won[t.you] === last(t).bids[t.you] },
    { id: 'big', name: tr('Seven or more', 'Saat ka saahas'), note: tr('Bid 7 or 8 and make it', '7 ya 8 bolo aur poora karo'), hit: (t) => end(t) && last(t).bids[t.you] >= 7 && last(t).won[t.you] >= last(t).bids[t.you] },
    { id: 'cut', name: tr('Ace cut down', 'Ikka kaata'), note: tr("Beat somebody's Ace with a spade", 'Kisi ke Ikke ko Hukum se kaato'), hit: (t) => { const l = cb(t).lastTrick; if (!won(t) || !l) return false; const mine = l.cards.find((x) => x.seat === t.you)!.card; return suitOf(mine) === 0 && suitOf(l.cards[0].card) !== 0 && l.cards.some((x) => x.seat !== t.you && x.card % 13 === 12 && suitOf(x.card) !== 0); } },
    { id: 'five', name: tr('Five in a row', 'Lagataar paanch'), note: tr('Win five tricks one after another', 'Ek ke baad ek paanch haath jeeto'), hit: (t) => { const l = done(round(t)).slice(-5); return won(t) && l.length === 5 && l.every((x) => x.winner === t.you); } },
    { id: 'small', name: tr('The little one wins', 'Chhote ka dum'), note: tr('Win a trick with a 5 or lower', '5 ya usse chhote patte se haath jeeto'), hit: (t) => { const l = cb(t).lastTrick; return won(t) && !!l && l.cards.find((x) => x.seat === t.you)!.card % 13 <= 3; } },
    { id: 'all', name: tr('Never missed', 'Ek bhi nahi chooka'), note: tr('Make your bid in every round of a game', 'Game ke har round mein apni bid poori karo'), hit: (t) => t.ev.k === 'end' && cb(t).history.length >= 3 && cb(t).history.every((r) => r.won[t.you] >= r.bids[t.you]) },
  ]; },
  records: () => [
    { id: 'pts', label: tr('Best final score', 'Sabse zyada point ek game mein'), val: (t) => cb(t).totals10[t.you], show: (n) => fmtPoints(n) },
    { id: 'bid', label: tr('Biggest bid made', 'Sabse badi bid jo poori ki'), val: (t) => Math.max(...cb(t).history.map((r) => (r.won[t.you] >= r.bids[t.you] ? r.bids[t.you] : 0))) || null },
    { id: 'tricks', label: tr('Most tricks in a round', 'Ek round mein sabse zyada haath'), val: (t) => Math.max(...cb(t).history.map((r) => r.won[t.you])) },
    { id: 'made', label: tr('Bids made in one game', 'Ek game mein poori hui bid'), val: (t) => cb(t).history.filter((r) => r.won[t.you] >= r.bids[t.you]).length },
  ],
  facts: (t, s) => { const v = cb(t); const h = v.history; const made = h.filter((r) => r.won[s] >= r.bids[s]).length; return [
    [tr('Points so far', 'Ab tak ke point'), fmtPoints(v.totals10[s])], [tr('Bids made', 'Bid poori ki'), h.length ? tr(`${made} of ${h.length}`, `${h.length} mein ${made}`) : tr('First round', 'Pehla round')],
    [tr('Usual bid', 'Aksar bolte hain'), h.length ? (h.reduce((a, r) => a + r.bids[s], 0) / h.length).toFixed(1) : '·'], [tr('This round', 'Is round'), v.bids[s] === null ? tr('has not bid', 'bola nahi') : tr(`${v.won[s]} of ${v.bids[s]}`, `${v.bids[s]} mein ${v.won[s]}`)],
    [tr('Has run out of', 'Yeh rang khatam'), voidNote(voids(round(t), s))]]; },
};

/* ================================================================== 29 */

const tn = (t: TableView) => t.g as TwentyNineView; const tm = (s: number) => s % 2; const R29 = [11, 9, 14, 10, 13, 12, 8, 7]; const D29 = deck29();
export const tnSure = (v: TwentyNineView, c: number) => v.phase === 'playing' && sure(c, [...v.played, ...v.trick.map((x) => x.card)], v.hand, power29, D29);
function Worth({ t }: { t: TableView }) {
  const v = tn(t); const p = v.hand.reduce((a, c) => a + points29(c), 0); const by = [0, 1, 2, 3].map((s) => v.hand.filter((c) => suitOf(c) === s).sort((a, b) => power29(b) - power29(a))); const best = by.map((l, s) => ({ s, w: l.length * 2 + l.reduce((a, c) => a + points29(c), 0) })).sort((a, b) => b.w - a.w)[0]; const est = Math.round(handEstimate(v.hand));
  return <div class="kh-lines"><Nums items={[[p, tr('points in hand', 'point haath mein')], [est >= 16 ? Math.min(28, est) : 'Pass', tr('a fair bid', 'theek boli')], [<SuitIc s={best.s} />, tr('best trump', 'accha trump')]]} />{by.map((l, s) => l.length ? <div><div class="kh-row">{l.map((c) => <K c={c} />)}</div><span>{(() => { const q = l.reduce((a, c) => a + points29(c), 0); return points29(l[0]) === 3 ? tr(`The Jack is the highest card of the suit. ${q} points here`, `Ghulam is rang ka sabse bada patta. Yahan ${q} point`) : l.length >= 3 ? tr(`${l.length} cards: could be trump. ${q} points`, `${l.length} patte: trump ban sakta hai. ${q} point`) : tr(`${q} points`, `${q} point`); })()}</span></div> : null)}</div>;
}
/** what each number of points would mean for this deal, by the house rules */
function Stakes({ t }: { t: TableView }) {
  const v = tn(t); if (v.bidder === null || v.phase === 'bidding') return <Empty>{tr('Wait for the bidding to end.', 'Pehle boli khatam hone do.')}</Empty>; const bt = tm(v.bidder), us = bt === tm(t.you); const half = Math.ceil(v.target / 2), got = v.points[bt]; const x = v.doubled === 2 ? 4 : v.doubled === 1 ? 2 : 1; const who = us ? tr('your team', 'tumhari team') : tr('the other team', 'doosri team');
  if (v.single !== null) return <p>{tr(`${nameOf(t, v.single)} plays alone: all 8 tricks is +3, one lost trick is −3. The other team neither wins nor loses.`, `${nameOf(t, v.single)} akele khel rahe: aathon haath jeete toh +3, ek bhi gaya toh −3. Doosri team ka kuch nahi badalta.`)}</p>;
  const rows: [string, string, boolean][] = [[tr(`${v.target} or more`, `${v.target} ya zyada`), `+${x}`, got >= v.target], [tr(`${half} to ${v.target - 1}`, `${half} se ${v.target - 1}`), `−${x}`, got >= half && got < v.target], [tr(`under ${half}`, `${half} se kam`), `−${2 * x}`, got < half], [tr('all 8 tricks', 'aathon haath'), `+${2 * x}`, v.tricksWon[bt] === 8]];
  return <div><p>{tr(`Bid ${v.bid} by ${who}. So far ${got} points; ${v.target} are needed, half of that is ${half}.`, `${v.bid} ki boli, ${who} ki. Ab tak ${got} point; chahiye ${v.target}, aadha hota hai ${half}.`)}</p><div class="kh-stakes">{rows.map(([a, b, now]) => <div class={now ? 'now' : ''}><span>{a}</span><b class={b[0] === '+' ? 'plus' : 'minus'}>{b}</b>{now && <small>{tr('here now', 'abhi yahan')}</small>}</div>)}</div>{x > 1 && <p class="small">{tr(`This deal counts ${x} times.`, `Yeh deal ${x} guna gini jaayegi.`)}</p>}</div>;
}
function BidLog({ t }: { t: TableView }) {
  const l = round(t).filter((b) => ['bid', 'pass', 'single', 'double', 'redouble', 'trump'].includes(b.e.k)); if (!l.length) return <Empty>{tr('Nobody has bid yet.', 'Abhi kisi ne boli nahi lagayi.')}</Empty>;
  return <ol class="kh-list">{l.map((b) => <li class={b.e.seat === t.you ? 'me' : ''}><b>{nameOf(t, Number(b.e.seat))}</b><span>{b.e.k === 'bid' ? tr(`bid ${b.e.bid ?? b.g.bid}`, `${b.e.bid ?? b.g.bid} bola`) : b.e.k === 'pass' ? 'Pass' : b.e.k === 'trump' ? tr('chose the trump', 'trump chuna') : b.e.k[0].toUpperCase() + b.e.k.slice(1)}</span></li>)}</ol>;
}
export const tnKhaas: Khaas = {
  extras: (t) => { const v = tn(t); const look = free(t) || v.phase === 'dealEnd' || t.over; const hush = tr('The rules allow it only in practice or after the deal', 'Rule ke hisaab se sirf practice mein ya deal ke baad'); const left = 28 - v.points[0] - v.points[1]; return [
    { id: 'stakes', ic: 'scroll', sec: 'look', kind: 'panel', label: tr('What this deal is worth', 'Is deal pe kya milega, kya katega'), note: tr('+1, −1, −2 and why', '+1, −1, −2 aur kyun'), Panel: Stakes },
    { id: 'track', ic: 'cards', sec: 'look', kind: 'panel', label: tr('Cards still out', 'Kaun se patte bahar hain'), note: tr(`${Math.max(0, left)} points not won yet`, `${Math.max(0, left)} point abhi baaki`), off: look ? null : hush, Panel: ({ t: x }) => { const w = tn(x); return <Tracker ranks={R29} gone={new Set([...w.played, ...w.trick.map((c) => c.card)])} mine={new Set(w.hand)} />; } },
    { id: 'tricks', ic: 'log', sec: 'look', kind: 'panel', label: tr('All tricks of this deal', 'Is deal ke saare haath'), note: tr('With the points in each', 'Har ek ke point ke saath'), off: look ? null : hush, Panel: ({ t: x }) => <Tricks t={x} note={(k) => tr(`${nameOf(x, k.winner)}: ${k.points ?? 0} points`, `${nameOf(x, k.winner)}: ${k.points ?? 0} point`)} /> },
    { id: 'bids', ic: 'chat', sec: 'look', kind: 'panel', label: tr('Who bid what', 'Kisne kya bola'), note: tr('In order, with Single and Double', 'Kram se, Single aur Double bhi'), Panel: BidLog },
    { id: 'worth', ic: 'bulb', sec: 'look', kind: 'panel', label: tr('What are my cards worth?', 'Mere patte kitne ke hain?'), note: tr('Points, a fair bid and the best trump', 'Point, theek boli aur accha trump'), off: v.hand.length ? null : tr('No cards now', 'Abhi patte nahi'), Panel: Worth },
    { id: 'boss', ic: 'star', sec: 'show', kind: 'toggle', label: tr('Mark my sure cards', 'Mere pakke patte chamkein'), note: tr('The highest left in their suit', 'Apne rang mein ab sabse bade') },
    { id: 'pts', ic: 'eye', sec: 'show', kind: 'toggle', label: tr('Points on my cards', 'Mere patton pe point'), note: tr('J 3, 9 2, A and 10 one each', 'J ke 3, 9 ke 2, A aur 10 ka ek') },
    leadT(), sortPick, queueT(), singleT()]; },
  auto: (t) => { const v = tn(t); if (v.phase !== 'playing' || !v.can.play || v.can.reveal || v.can.pair) return null; const c = autoCard('twentynine', v.legal); return c && { a: { t: 'play', card: c.card }, ms: c.ms }; },
  moments: () => { const fin = (t: TableView) => (tn(t).phase === 'dealEnd' && t.ev.k === 'play' ? tn(t).history[tn(t).history.length - 1] : null); const mine = (t: TableView) => { const l = tn(t).lastTrick; return t.ev.k === 'play' && l && tn(t).trick.length === l.cards.length && l.winner === t.you ? l : null; }; return [
    { id: 'eight', name: tr('All eight', 'Aathon haath'), note: tr('Your team takes every trick of a deal', 'Tumhari team deal ke saare haath jeete'), hit: (t) => fin(t)?.tricksWon?.[tm(t.you) as 0 | 1] === 8 },
    { id: 'single', name: tr('Alone against two', 'Akela sher'), note: tr('Play Single and win it', 'Single khelo aur jeeto'), hit: (t) => { const r = fin(t); return !!r && r.kind === 'singleWon' && r.single === t.you; } },
    { id: 'bold', name: tr('Bold bid', 'Himmat ki boli'), note: tr('Bid 21 or more yourself and make it', 'Khud 21 ya zyada bolo aur poora karo'), hit: (t) => { const r = fin(t); return !!r && r.made && r.bidder === t.you && r.bid >= 21; } },
    { id: 'rich', name: tr('A trick full of points', 'Bhari hui thaali'), note: tr('Win a trick worth 7 points or more', '7 ya zyada point wala haath jeeto'), hit: (t) => (mine(t)?.points ?? 0) >= 7 },
    { id: 'pair', name: tr('King and Queen', 'Raja Rani ki jodi'), note: tr('Show the pair of trumps', 'Trump ki jodi dikhao'), hit: (t) => t.ev.k === 'pair' && t.ev.seat === t.you },
    { id: 'stop', name: tr('Stopped them', 'Rok diya'), note: tr('Hold the other team under half of its bid', 'Doosri team ko uski boli ke aadhe se neeche rakho'), hit: (t) => { const r = fin(t); return !!r && r.kind === 'underHalf' && tm(r.bidder) !== tm(t.you); } },
  ]; },
  records: () => [
    { id: 'bid', label: tr('Biggest bid you made', 'Tumhari sabse badi boli jo poori hui'), val: (t) => Math.max(0, ...tn(t).history.filter((r) => r.made && r.bidder === t.you).map((r) => r.bid)) || null },
    { id: 'pts', label: tr('Most points in a deal', 'Ek deal mein sabse zyada point'), val: (t) => Math.max(...tn(t).history.map((r) => r.points[tm(t.you)])) },
    { id: 'fast', label: tr('Quickest win, in deals', 'Sabse kam deal mein jeet'), low: true, val: (t) => (t.result?.winners?.includes(t.you) ? tn(t).history.length : null) },
    { id: 'all', label: tr('Deals with all 8 tricks', 'Aathon haath wali deal ek game mein'), val: (t) => tn(t).history.filter((r) => r.tricksWon?.[tm(t.you)] === 8).length || null },
  ],
  facts: (t, s) => { const v = tn(t); const own = v.history.filter((r) => r.bidder === s); const l = beats(t); const pts = l.filter((b) => b.e.k === 'play' && b.g.lastTrick && b.g.trick.length === b.g.lastTrick.cards.length && b.g.lastTrick.winner === s).reduce((a, b) => a + b.g.lastTrick.points, 0); const f: [string, ComponentChildren][] = [
    [tr('Team', 'Team'), tm(s) === tm(t.you) ? tr('Yours', 'Tumhari') : tr('The other one', 'Doosri')], [tr('Won the bidding', 'Boli jeeti'), tr(`${own.length} times`, `${own.length} baar`)], [tr('And made it', 'Aur poori ki'), own.length ? tr(`${own.filter((r) => r.made).length} of ${own.length}`, `${own.length} mein ${own.filter((r) => r.made).length}`) : '·'], [tr('Points collected', 'Point jode'), pts], [tr('Bid in this deal', 'Is deal ki boli'), v.bids[s] ?? (v.passed[s] ? 'Pass' : '·')]];
    if (free(t)) f.push([tr('Has run out of', 'Yeh rang khatam'), voidNote(voids(round(t), s))]); return f; },
};
export const pointsNote = (c: number): number => points29(c);
void DEAL_POINTS; void on;
