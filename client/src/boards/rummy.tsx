import type { ComponentChildren } from 'preact';
import { signal } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { BoardDef, BoardProps } from './types';
import { K, RANK1, advice, ka, nameOf as seatName, ne, refuse, suits, vb, type Story } from './say';
import { Flag, useLate } from './trick';
import { tr } from '../i18n';
import { fromDeck, heldCards, isDeal, type Geo } from './three';
import { view } from '../three/view';
import { Pin, usePieces, type DropInfo } from '../three/host';
import type { At, Piece } from '../three/pieces';
import { ActBtn, Lbl } from './common';
import { CardSvg } from '../ui/bits';
import { sfx } from '../audio';
import { on } from '../khaas/core';
import { heavy } from '../khaas/rummy';
import { SUIT_PATH as SUIT_D } from '../art/suits';
import { Icon } from '../ui/icons';
import { bestMelds, cardPoints, isJoker, meldKind, MAX_POINTS, type MeldKind, type RummyView } from '../../../shared/src/games/rummy';
import type { TableView } from '../../../shared/src/protocol';

const g = (t: TableView) => t.g as RummyView;

/* ---------------------------------------------------------------- card names and helpers */

const SUIT_WORD = ['spades', 'hearts', 'clubs', 'diamonds'];
const rankOfId = (id: number) => ((id % 52) % 13) + 2;
const suitOfId = (id: number) => Math.floor((id % 52) / 13);
const rankWord = (r: number) => RANK1[r];
const cardName = (id: number): string => (id >= 104 ? 'Joker' : `${rankWord(rankOfId(id))} ${suits(suitOfId(id))}`);
/** the card as a small picture inside a sentence */
const RK = ({ id }: { id: number }) => (id >= 104 ? <span class="ck jk">Joker</span> : <K c={id % 52} />);
/** the picture of a card: 0 to 51, or the printed joker */
const cell = (id: number) => (id >= 104 ? 52 : id % 52);
const sum = (ids: number[], wr: number) => ids.reduce((a, c) => a + cardPoints(c, wr), 0);

const kindLabel = (k: MeldKind): string => ({ pure: 'Pure sequence', seq: 'Sequence', set: 'Set' })[k];

interface GroupInfo { kind: MeldKind | null; label: string; counted: boolean; points: number }
interface Arrangement { groups: GroupInfo[]; points: number; valid: boolean; pure: number; seqs: number; status: string }

/** Scores the player's own grouping with the Points Rummy counting the engine uses. */
function arrangement(groups: number[][], wr: number): Arrangement {
  const kinds = groups.map((gr) => meldKind(gr, wr));
  const pure = kinds.filter((k) => k === 'pure').length;
  const seqs = kinds.filter((k) => k === 'pure' || k === 'seq').length;
  let total = 0;
  const infos = groups.map((gr, i) => {
    const k = kinds[i];
    // with 2+ sequences (one pure) every meld is free; with only the pure sequence, just it is free
    const free = k !== null && pure >= 1 && (seqs >= 2 || k === 'pure');
    const pts = free ? 0 : sum(gr, wr);
    total += pts;
    return { kind: k, label: k ? kindLabel(k) : tr('Not a group', 'Group nahi bana'), counted: !free, points: pts };
  });
  const allMelds = kinds.every((k) => k !== null);
  const valid = pure >= 1 && seqs >= 2 && allMelds;
  const status = valid ? tr('ready to declare', 'declare kar sakte ho') : pure === 0 ? tr('first make a pure sequence', 'pehle pure sequence banao') : seqs < 2 ? tr('now a second sequence', 'ab doosra sequence banao') : tr('now group the loose cards', 'ab khule patton ke group banao');
  return { groups: infos, points: Math.min(total, MAX_POINTS), valid, pure, seqs, status };
}

/** Best melds first, then the loose cards in one group by suit and rank. */
function autoGroups(hand: number[], wr: number): number[][] {
  if (!hand.length) return [];
  const m = bestMelds(hand, wr);
  const key = (c: number) => (c >= 104 || isJoker(c, wr) ? 400 : suitOfId(c) * 100) + rankOfId(c);
  const loose = [...m.deadwood].sort((a, b) => key(a) - key(b));
  return [...m.groups.map((x) => [...x]), ...(loose.length ? [loose] : [])];
}

/** One group per suit, low to high, printed jokers on their own. */
function suitGroups(hand: number[]): number[][] {
  const by: number[][] = [[], [], [], [], []];
  for (const c of hand) by[c >= 104 ? 4 : suitOfId(c)].push(c);
  for (const gr of by) gr.sort((a, b) => rankOfId(a) - rankOfId(b) || a - b);
  return by.filter((x) => x.length);
}

/** Keeps the player's grouping in step with the hand: gone cards leave, new cards sit at the end. */
function reconcile(layout: number[][] | null, hand: number[], wr: number): number[][] {
  if (!layout) return autoGroups(hand, wr);
  const inHand = new Set(hand);
  const out = layout.map((gr) => gr.filter((c) => inHand.has(c))).filter((gr) => gr.length);
  const placed = new Set(out.flat());
  const fresh = hand.filter((c) => !placed.has(c));
  if (fresh.length) out.push(fresh);
  return out;
}

/* ---------------------------------------------------------------- your own arrangement, shared by the table and the buttons */

const layS = signal<{ id: string; deal: number; groups: number[][] } | null>(null);
const selS = signal<number[]>([]);
const askS = signal<{ kind: 'declare'; card: number } | { kind: 'drop' } | null>(null);
function mine(t: TableView) { const v = g(t); const l = layS.value; const groups = reconcile(l && l.id === t.id && l.deal === v.deal ? l.groups : null, v.hand, v.wildRank); return { groups, sel: selS.value.filter((c) => v.hand.includes(c)) }; }
const save = (t: TableView, groups: number[][]) => { layS.value = { id: t.id, deal: g(t).deal, groups: groups.filter((x) => x.length) }; };
const without = (groups: number[][], ids: number[]) => groups.map((gr) => gr.filter((c) => !ids.includes(c)));
function moveTo(t: TableView, groups: number[][], ids: number[], gi: number, at?: number) {
  const pos = at === undefined ? groups[gi].filter((c) => !ids.includes(c)).length : groups[gi].slice(0, at).filter((c) => !ids.includes(c)).length;
  const next = without(groups, ids); next[gi] = [...next[gi].slice(0, pos), ...ids, ...next[gi].slice(pos)]; save(t, next); selS.value = []; sfx.card();
}
const newGroup = (t: TableView, groups: number[][], ids: number[]) => { save(t, [...without(groups, ids), ids]); selS.value = []; sfx.card(); };

/* ---------------------------------------------------------------- what is said */

function story(t: TableView): Story | null {
  const v = g(t), e = t.ev; const s = typeof e.seat === 'number' ? e.seat : -1; const who = s >= 0 ? seatName(t, s) : ''; const you = s === t.you;
  const jok = v.wildCard >= 104 ? tr('A printed joker turned up, so every Ace is a joker too', 'Joker khula, isliye har A bhi joker hai') : tr(`Every ${rankWord(v.wildRank)} is a joker this time`, `Is baar har ${rankWord(v.wildRank)} joker hai`);
  // the last thing before the hands are counted: who won the deal and why
  const over = (): Story | undefined => { if (v.phase !== 'over' || v.winner === null || v.winner === undefined) return undefined; const w = v.winner; const seats = v.seats.map((_, i) => i).filter((i) => v.gone[i] === null || v.gone[i] === undefined || v.gone[i] === v.deal);
    return { seat: w, tone: w === t.you ? 'win' : 'bad', text: tr(`${seatName(t, w)} ${vb(t, w, 'win', 'wins')} this deal`, `Yeh deal ${w === t.you ? 'tumhari' : ka(t, w, 'ki')}`), why: v.declarer === w ? tr('All 13 cards are in groups, with two sequences and one of them pure', 'Saare 13 patte group mein, do sequence aur unmein ek pure') : v.declarer === null && v.seats.filter((x) => x.status === 'in').length <= 1 ? tr('Everyone else left the deal', 'Baaki sab deal chhod gaye') : tr('Fewest points left in hand', 'Haath mein sabse kam point'), gains: seats.map((i) => ({ seat: i, good: i === w, text: i === w ? tr('0 points', '0 point') : tr(`+${v.seats[i].points ?? 0} points`, `+${v.seats[i].points ?? 0} point`) })) }; };
  switch (e.k) {
    case 'start': case 'deal': return { text: tr(`${v.deals !== 1 ? `Deal ${v.deal}: ` : ''}13 cards each`, `${v.deals !== 1 ? `Deal ${v.deal}: sabko` : 'Sabko'} 13 patte`), why: jok };
    case 'redeal': return { seat: s, text: tr(`${who} asked for new cards`, `${ne(t, s)} naye patte maange`), why: jok };
    case 'draw': return e.from === 'open' ? { seat: s, text: tr(<>{who} took <RK id={e.card as number} /> from the open pile</>, <>{ne(t, s)} khule dher se <RK id={e.card as number} /> uthaya</>), why: you ? tr('Now throw one card you do not need', 'Ab ek patta phenko jo kaam ka nahi') : tr('They need it for a group, so be careful with cards like it', 'Unhe iski zaroorat hai, aise patte sambhal ke phenko') }
      : { seat: s, text: tr(`${who} took a card from the closed deck`, `${ne(t, s)} band gaddi se patta uthaya`), why: you ? tr('Now throw one card you do not need', 'Ab ek patta phenko jo kaam ka nahi') : tr('Nobody sees which one', 'Kaun sa, yeh kisi ko nahi dikhta') };
    case 'discard': return { seat: s, text: tr(<>{who} threw <RK id={e.card as number} /></>, <>{ne(t, s)} <RK id={e.card as number} /> phenka</>), why: e.limit ? tr('The turns are over, so hands are counted', 'Baariyan khatam, ab patte ginenge') : t.turn === t.you ? tr('You may take it if it helps you', 'Kaam ka ho toh tum utha sakte ho') : undefined, then: over() };
    case 'drop': return { seat: s, tone: you ? 'bad' : 'move', text: tr(`${who} left this deal`, `${ne(t, s)} yeh deal chhod di`), why: tr(`That costs ${e.points} points`, `Iske ${e.points} point lage`), gains: [{ seat: s, good: false, text: tr(`+${e.points} points`, `+${e.points} point`) }], then: over() };
    case 'declare': return e.valid ? { seat: s, tone: 'ask', text: tr(`${who} declared!`, `${ne(t, s)} declare kiya!`), why: tr('The cards are checked', 'Patte check ho rahe hain'), then: over() } : { seat: s, tone: you ? 'bad' : 'ask', text: tr(`${who} made a wrong show`, `${ka(t, s)} show galat nikla`), why: tr(`The cards were not all in groups: ${e.points} points`, `Saare patte group mein nahi the: ${e.points} point`), gains: [{ seat: s, good: false, text: tr(`+${e.points} points`, `+${e.points} point`) }], then: over() };
    default: return null;
  }
}

/* ---------------------------------------------------------------- the table */

interface Slot { id: number; gi: number; i: number; x: number; y: number; h: number; rot: number; z: number; cover: number }
interface Tab { gi: number; x: number; w: number; y: number }
/** Your cards in their groups: one row on a computer, two on a phone. Returns where each card and each group's label lies. */
function layGroups(groups: number[][], geo: Geo): { slots: Slot[]; tabs: Tab[]; top: number; h: number; w: number } {
  const n = groups.reduce((a, x) => a + x.length, 0); const hb = geo.hand(n); const { h, w } = hb; const { W, H } = geo; const slots: Slot[] = [], tabs: Tab[] = []; if (!n) return { slots, tabs, top: hb.top, h, w };
  // rows of [group, from, to]
  let rows: [number, number, number][][] = [groups.map((x, i) => [i, 0, x.length])];
  if (hb.rows === 2) {
    let best = 1e9, cut = 0, acc = 0; const need = (list: number[][]) => list.reduce((a, x) => a + x.length, 0) + list.length * .8;
    for (let i = 1; i < groups.length; i++) { acc += groups[i - 1].length; const m = Math.max(need(groups.slice(0, i)), need(groups.slice(i))); if (m < best) { best = m; cut = i; } }
    if (cut && best < 10.5) rows = [groups.slice(0, cut).map((x, i) => [i, 0, x.length]), groups.slice(cut).map((x, i) => [i + cut, 0, x.length])];
    else { const half = Math.ceil(n / 2); let k = 0; rows = [[], []]; groups.forEach((x, i) => { const a = Math.max(0, Math.min(x.length, half - k)); if (a > 0) rows[0].push([i, 0, a]); if (a < x.length) rows[1].push([i, a, x.length]); k += x.length; }); }
  }
  const L = geo.phone && geo.low ? view.handL : 0, R = geo.phone && geo.low ? view.handR : 0; const avail = L || R ? W - L - R : W * (geo.tall ? .955 : geo.low ? .74 : W > 1100 ? .80 : .72); let step = w * (geo.tall ? .62 : .5); const big = Math.max(...rows.map((r) => r.length)); const side = geo.phone && geo.low; const gap = w * (side ? .52 : geo.tall ? (big > 3 ? .62 : .8) : big > 5 ? .86 : 1.07);
  for (const r of rows) { const cards = r.reduce((a, [, f, e]) => a + e - f, 0); const gaps = r.length - 1; step = Math.min(step, (avail - w - gaps * gap) / Math.max(1, cards - 1 - gaps)); }
    rows.forEach((r, ri) => {
    const cards = r.reduce((a, [, f, e]) => a + e - f, 0); const width = step * (cards - r.length) + gap * (r.length - 1) + w; let x = (W + L - R) / 2 - width / 2 + w / 2; const y = H - hb.m - h * .5 - (rows.length - 1 - ri) * h * .60;
    for (const [gi, f, e] of r) {
      const x0 = x - w / 2; for (let i = f; i < e; i++) { slots.push({ id: groups[gi][i], gi, i, x, y, h, rot: ((i - (f + e - 1) / 2) * 1.1), z: ri * 20 + slots.length % 20, cover: i < e - 1 ? step / w : gap < w ? gap / w : 0 }); if (i < e - 1) x += step; }
      tabs.push({ gi, x: x0, w: x + w / 2 - x0, y: side ? H - 27 : ri === rows.length - 1 ? H - hb.m - 24 : y - h * .5 + h * .60 - 25 }); x += gap;
    }
  });
  return { slots, tabs, top: hb.top, h, w };
}

const DECK: { x: number; z: number } = { x: -.30, z: -.20 }, OPEN = { x: .34, z: -.20 };

function Scene({ t, rel, geo, act, myTurn }: BoardProps) {
  const v = g(t); const wr = v.wildRank; const { groups, sel } = mine(t); const [over, setOver] = useState<string | null>(null);
  const info = useMemo(() => arrangement(groups, wr), [groups, wr]); const lay = layGroups(groups, geo); const deal = isDeal(t); const n = v.players; const cs = geo.tall ? 1.24 : 1.12; const k = geo.tall ? 1.02 : 1.12; const dz = geo.tall ? -.16 : 0; const P: Piece[] = []; const e = t.ev; const key = `m${v.deal}`;
  const deckAt = (y: number): At => ({ on: 'table', x: DECK.x * k, z: (DECK.z + dz), y, up: false, s: cs, yaw: 2 }); const openAt = (i: number, id: number): At => ({ on: 'table', x: OPEN.x * k + ((id * 13) % 7 - 3) * .004, z: (OPEN.z + dz) + ((id * 29) % 7 - 3) * .004, y: i * .004, yaw: ((id * 47) % 18) - 9, s: cs, up: true });
  const draw = myTurn && (v.can.drawClosed || v.can.drawOpen); const layers = Math.min(16, Math.ceil(v.stock / 5)); const deckTop = .004 + layers * .0044;
  // the wild joker lies face up, half under the closed deck
  P.push({ t: 'card', k: `${key}wild`, c: cell(v.wildCard), at: { on: 'table', x: DECK.x * k - .19 * cs, z: (DECK.z + dz), y: .001, yaw: 90, s: cs, up: true }, from: fromDeck(), delay: deal ? .9 : 0, exit: fromDeck() });
  for (let i = 0; i < layers; i++) P.push({ t: 'card', k: `${key}s${i}`, c: -1, at: { ...deckAt(.004 + i * .0044), yaw: 2 + ((i * 37) % 5 - 2) * .5 } as At, dur: .2, glow: i === layers - 1 && myTurn && v.can.drawClosed ? .8 : 0, tap: myTurn && v.can.drawClosed ? () => act({ t: 'draw', from: 'closed' }) : undefined });
  P.push({ t: 'zone', k: 'closed', at: { on: 'table', x: DECK.x * k, z: (DECK.z + dz), y: deckTop }, w: .34 * cs, d: .44 * cs, tap: myTurn && v.can.drawClosed ? () => act({ t: 'draw', from: 'closed' }) : undefined });
  P.push({ t: 'zone', k: 'open', at: { on: 'table', x: OPEN.x * k, z: (OPEN.z + dz), y: .03 }, w: .44 * cs, d: .5 * cs, tap: myTurn && v.can.drawOpen ? () => act({ t: 'draw', from: 'open' }) : undefined });
  const by = (e.k === 'discard' || e.k === 'declare') && typeof e.seat === 'number' ? rel(e.seat) : null;
  v.openRecent.forEach((id, i, l) => P.push({ t: 'card', k: `rm${v.deal}-${id}`, c: cell(id), at: openAt(i, id), from: id === e.card && by !== null ? { on: 'seat', seat: by } : fromDeck(), exit: null, dur: .36, delay: deal ? .95 : 0, glow: i === l.length - 1 && myTurn && v.can.drawOpen ? .8 : 0, dim: i === l.length - 1 && v.openLocked && draw ? .35 : 0 }));
  // the others hold their cards
  const drew = e.k === 'draw' && typeof e.seat === 'number' && e.seat !== t.you ? e.seat : -1;
  for (let s = 0; s < n; s++) { const st = v.seats[s]; if (s === t.you || !st || st.status !== 'in' || v.phase === 'over') continue; P.push(...heldCards({ seat: s, rel: rel(s), n: st.cards, max: 14, key, deal: deal ? (i) => (i * n + ((s - v.dealer - 1 + n) % n)) * .02 : undefined }).map((c, i, l) => (s === drew && i === l.length - 1 ? { ...c, from: e.from === 'open' ? openAt(0, Number(e.card)) : deckAt(deckTop), dur: .42 } as Piece : c))); }
  // your hand
  const dear = useMemo(() => heavy(v), [v.hand.join(), on('rummy', 'heavy')]); const seenHand = useRef<{ k: string; h: number[]; fresh: number }>({ k: '', h: [], fresh: -1 }); { const q = seenHand.current, kk = `${t.id}-${v.deal}`; if (q.k !== kk) seenHand.current = { k: kk, h: v.hand, fresh: -1 }; else if (q.h.join() !== v.hand.join()) { const f = v.hand.filter((c) => !q.h.includes(c)); seenHand.current = { k: kk, h: v.hand, fresh: f.length === 1 ? f[0] : -1 }; } } const fresh = on('rummy', 'fresh', true) ? seenHand.current.fresh : -1;
  useEffect(() => { if (on('rummy', 'tidy') && v.hand.length) save(t, autoGroups(v.hand, wr)); }, [v.hand.join(), on('rummy', 'tidy')]);
  const tap = (id: number) => { sfx.click(); selS.value = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]; };
  for (const s of lay.slots) { const up = sel.includes(s.id); P.push({ t: 'card', k: `rm${v.deal}-${s.id}`, c: cell(s.id), at: { on: 'screen', x: s.x, y: s.y - (up ? s.h * .15 : 0), h: s.h, rot: s.rot, z: s.z, lean: -4, bend: .006, turn: 3 }, from: deckAt(deckTop), exit: fromDeck(), glow: up || (myTurn && advice.value?.card === s.id) ? .9 : s.id === fresh ? .55 : dear.has(s.id) ? .5 : 0, gc: !up && advice.value?.card === s.id ? '#8fe36a' : !up && s.id !== fresh && dear.has(s.id) ? '#ff5a3c' : undefined, cover: s.cover < 1 ? s.cover : 0, slant: .05, dur: .4, delay: deal ? (v.hand.indexOf(s.id) * n + ((t.you - v.dealer - 1 + n) % n)) * .02 : 0, tap: () => tap(s.id), drag: true }); }
  const idOf = (p: Piece | null) => (p?.k.startsWith('rm') ? Number(p.k.slice(p.k.indexOf('-') + 1)) : -1); const inHand = (y: number) => y > lay.top - lay.h * .18;
  const dragged = (id: number) => (sel.includes(id) ? groups.flat().filter((c) => sel.includes(c)) : [id]);
  const spotOf = (d: DropInfo) => { let best: Slot | null = null, bd = 1e9; for (const s of lay.slots) { const dx = Math.abs(d.x - s.x), dy = Math.abs(d.y - s.y) * .7; const q = Math.hypot(dx, dy); if (q < bd) { bd = q; best = s; } } return best && bd < lay.w * .95 ? best : null; };
  const drop = (d: DropInfo) => {
    setOver(null); const id = idOf(d.piece); if (id < 0) return; const ids = dragged(id);
    if (!inHand(d.y)) { if ((d.target?.k === 'open' || idOf(d.target) >= 0) && ids.length === 1 && myTurn && v.can.discard && ids[0] !== v.tookOpen) { selS.value = []; act({ t: 'discard', card: ids[0] }); } else { sfx.error(); if (d.target?.k === 'open' || idOf(d.target) >= 0) refuse(!myTurn ? tr('Wait for your turn', 'Apni baari ka intezaar karo') : !v.can.discard ? tr('First take a card, then throw one', 'Pehle ek patta uthao, phir phenko') : ids.length > 1 ? tr('Throw one card at a time', 'Ek baar mein ek hi patta phenko') : tr('You just took this card from the open pile, so you cannot throw it now', 'Yeh patta abhi khule dher se uthaya hai, ise abhi nahi phenk sakte')); } return; }
    const s = spotOf(d); if (!s) { newGroup(t, groups, ids); return; } moveTo(t, groups, ids, s.gi, s.i + (d.x > s.x ? 1 : 0));
  };
  usePieces(P, { onDrop: drop, onDrag: (d) => { const id = idOf(d.piece); const many = dragged(id).length > 1; setOver(inHand(d.y) ? (spotOf(d) ? null : tr('A new group', 'Naya group')) : !myTurn ? tr('Wait for your turn', 'Apni baari ka intezaar') : !v.can.discard ? tr('Take a card first', 'Pehle ek patta uthao') : many ? tr('One card at a time', 'Ek ek karke') : id === v.tookOpen ? tr('You just took this card', 'Abhi toh uthaya hai') : tr('Throw it', 'Phenko')); }, dragKeys: (p) => dragged(idOf(p)).map((id) => `rm${v.deal}-${id}`), dragHeight: lay.h });
  useEffect(() => { selS.value = []; askS.value = null; }, [t.id, v.deal]);
  const live = v.phase !== 'over'; const meIn = v.seats[t.you]?.status === 'in';
  return (
    <>
      {live && <Pin at={{ on: 'table', x: DECK.x * k, z: (DECK.z + dz), y: deckTop }} ay={geo.tall ? 0 : 1} dy={geo.tall ? 40 : -44} class="tiny-note"><b>{tr(`${v.stock} left`, `${v.stock} bache`)}</b></Pin>}
      {live && <Pin at={{ on: 'table', x: DECK.x * k - .30 * cs, z: (DECK.z + dz) }} ax={geo.tall ? .3 : 1} ay={geo.tall ? 1 : .5} dy={geo.tall ? -30 : 0} dx={geo.tall ? 0 : -8} class="tiny-note"><b>{tr(`Every ${rankWord(wr)} is a joker`, `Har ${rankWord(wr)} joker hai`)}</b></Pin>}
      {live && draw && v.openLocked && <Pin at={{ on: 'table', x: OPEN.x * k, z: (OPEN.z + dz) }} ay={0} dy={geo.tall ? 40 : 46} class="tiny-note"><b>{tr('A joker cannot be taken', 'Joker nahi utha sakte')}</b></Pin>}
      {live && over && <Pin at={{ on: 'table', x: OPEN.x * k, z: (OPEN.z + dz) }} ay={1} dy={-46} class="tiny-note win"><b>{over}</b></Pin>}
      {live && deal && v.deals !== 1 && <Pin at={{ on: 'table', x: 0, z: .1 }} ay={.5} class="cloth-note"><b>Deal {v.deal}</b><span>{v.limit ? tr(`Out at ${v.limit} points`, `${v.limit} point pe bahar`) : tr(`of ${v.deals}`, `${v.deals} mein se`)}</span></Pin>}
      {v.phase === 'over' && v.winner !== null && v.winner !== undefined && v.winner !== t.you && <Flag at={{ on: 'table', ...geo.spot(rel(v.winner), .62), y: .1 }}>{tr('Wins the deal', 'Deal inki')}</Flag>}
      {live && meIn && lay.tabs.map((b) => { const q = info.groups[b.gi]; if (!q) return null; const cls = q.kind === 'pure' ? 'pure' : q.kind && !q.counted ? 'ok' : q.kind ? 'half' : 'none'; const full = groups[b.gi]; const can = sel.length > 0 && !(sel.length === full.length && full.every((c) => sel.includes(c))); return can
        ? <button class="grp-tab go" style={{ left: `${b.x + b.w / 2}px`, top: `${b.y}px`, maxWidth: `${b.w}px` }} aria-label={tr('Move the chosen cards to this group', 'Chune hue patte is group mein rakho')} onClick={() => moveTo(t, groups, groups.flat().filter((c) => sel.includes(c)), b.gi)}>{b.w > 86 ? tr('Put here', 'Yahan rakho') : <Icon name="plus" size={15} />}</button>
        : <span class={'grp-tab ' + cls} style={{ left: `${b.x + b.w / 2}px`, top: `${b.y}px`, maxWidth: `${b.w}px` }}>{q.kind ? (b.w < 110 ? (q.kind === 'pure' ? 'Pure' : q.kind === 'seq' ? 'Seq.' : 'Set') : q.label) : b.w > 100 ? tr(`${q.points} points`, `${q.points} point`) : q.points}</span>; })}
      {live && lay.slots.filter((s) => s.id < 104 && isJoker(s.id, wr) && !sel.includes(s.id)).map((s) => <i class="wild-star" key={s.id} style={{ left: `${s.x - lay.w * .5 + lay.w * .13}px`, top: `${s.y - lay.h * .5 + lay.h * .37}px` }}><svg viewBox="0 0 20 20"><path d="M10 1.2l2.6 5.6 6.1.6-4.6 4 1.4 6L10 14.2l-5.5 3.2 1.4-6-4.6-4 6.1-.6z" /></svg></i>)}
      <ShowPanel t={t} key={`${t.id}-${v.deal}`} />
    </>
  );
}

/* ---------------------------------------------------------------- shows (end of the deal, wrong shows) */

const Minis = ({ ids, wr }: { ids: number[]; wr: number }) => <div class="minis">{ids.map((id) => <span class={id < 104 && isJoker(id, wr) ? 'wild' : ''}><CardSvg card={cell(id)} /></span>)}</div>;

function ShowRow({ t, seat }: { t: TableView; seat: number }) {
  const v = g(t); const st = v.seats[seat]; const wr = v.wildRank; const sh = st.show; const won = v.winner === seat; const many = v.deals !== 1;
  return (
    <div class={'show-row' + (seat === t.you ? ' me' : '') + (won ? ' won' : '')}>
      <div class="show-who"><b>{seatName(t, seat)}</b><span>{won ? (v.declarer === seat ? tr('Declared: all cards in groups', 'Declare kiya: saare patte group mein') : tr('Last one in the deal', 'Deal mein aakhri bacha')) : st.status === 'dropped' ? tr('Left the deal', 'Deal chhod di') : st.status === 'out' ? tr('Wrong show', 'Galat show') : tr('Points of the loose cards', 'Khule patton ke point')}</span></div>
      <div class="show-pt"><b>{st.points ?? 0}</b><small>{tr('points', 'point')}</small>{many && <em>{v.limit ? tr(`${v.totals[seat]} of ${v.limit}`, `kul ${v.totals[seat]} / ${v.limit}`) : `${v.totals[seat]} chips`}</em>}</div>
      {sh ? (
        <div class="show-cards">
          {sh.groups.map((gr) => { const k = meldKind(gr, wr); return <div class="show-grp"><Minis ids={gr} wr={wr} /><span class={k ?? 'none'}>{k ? kindLabel(k) : tr('Not a group', 'Group nahi')}</span></div>; })}
          {sh.deadwood.length > 0 && <div class="show-grp"><Minis ids={sh.deadwood} wr={wr} /><span class="none">{tr('Loose', 'Khule')}, {sum(sh.deadwood, wr)}</span></div>}
        </div>
      ) : <div class="show-none">{st.status === 'dropped' ? tr('Left before the show', 'Show se pehle hi chhod di') : tr('Cards not shown', 'Patte nahi dikhaye')}</div>}
    </div>
  );
}

function ShowPanel({ t }: { t: TableView }) {
  const v = g(t); const [hidden, setHidden] = useState(false);
  const wrong = t.ev.k === 'declare' && !t.ev.valid && v.phase !== 'over' && typeof t.ev.seat === 'number' ? (t.ev.seat as number) : null;
  const late = useLate(`${v.deal}-${v.phase}-${wrong}`, v.phase === 'over' || wrong !== null, 2100); if (!late || (v.phase !== 'over' && wrong === null) || t.over || hidden) return null;
  const seats = wrong !== null ? [wrong] : v.seats.map((_, i) => i).filter((s) => v.gone[s] === null || v.gone[s] === v.deal).sort((a, b) => (v.seats[a].points ?? 99) - (v.seats[b].points ?? 99) || (a === v.winner ? -1 : b === v.winner ? 1 : 0));
  return (
    <div class="mid-panel board shows" role="dialog" aria-label="Shown hands">
      <div class={'rs-title ' + (wrong === null ? (v.winner === t.you ? 'good' : '') : wrong === t.you ? 'bad' : '')}>{wrong !== null ? tr(`${seatName(t, wrong)} made a wrong show`, `${ka(t, wrong)} show galat nikla`) : v.winner === t.you ? tr('You win this deal!', 'Yeh deal tumhari!') : v.winner !== null && v.winner !== undefined ? tr(`${seatName(t, v.winner)} wins this deal`, `Yeh deal ${ka(t, v.winner, 'ki')}`) : tr('The deal is over', 'Deal khatam')}</div>
      {wrong === null && <p class="rs-sub">{tr('Fewer points are better. Only loose cards count.', 'Jitne kam point utna accha. Sirf khule patte ginte hain.')}</p>}
      {seats.map((s) => <ShowRow t={t} seat={s} />)}
      {wrong !== null && <p class="muted small">{tr(`A wrong show costs ${MAX_POINTS} points. Play goes on without them.`, `Galat show ke ${MAX_POINTS} point lagte hain. Khel unke bina chalega.`)}</p>}
      {wrong !== null && v.phase !== 'over' && !t.rest?.gate && <button class="btn act glass" onClick={() => setHidden(true)}>{tr('Close', 'Band karo')}</button>}
    </div>
  );
}

/* ---------------------------------------------------------------- buttons */

function Dock({ t, act, myTurn, geo }: BoardProps) {
  const v = g(t); const wr = v.wildRank; const { groups, sel } = mine(t); const info = useMemo(() => arrangement(groups, wr), [groups, wr]); const ask = askS.value; const [sent, setSent] = useState(false);
  useEffect(() => setSent(false), [t.seq]); useEffect(() => { if (!myTurn) askS.value = null; }, [myTurn]);
  if (v.phase === 'over') return null; const meIn = v.seats[t.you]?.status === 'in';
  if (!meIn) return <span class="hand-tag">{v.gone[t.you] !== null && v.gone[t.you] !== undefined ? tr('You are out of this match', 'Tum is match se bahar ho') : v.seats[t.you]?.status === 'dropped' ? tr(<>You left this deal: <b>{v.seats[t.you].points} points</b></>, <>Tumne deal chhod di: <b>{v.seats[t.you].points} point</b></>) : tr(<>Wrong show: <b>{v.seats[t.you]?.points} points</b></>, <>Galat show: <b>{v.seats[t.you]?.points} point</b></>)}</span>;
  const send = (a: unknown) => { if (sent) return; setSent(true); selS.value = []; act(a); setTimeout(() => setSent(false), 1200); };
  const one = sel.length === 1 ? sel[0] : null; const okOne = one !== null && one !== v.tookOpen; const drawPhase = myTurn && (v.can.drawClosed || v.can.drawOpen); const discardPhase = myTurn && v.can.discard;
  const declare = (c: number) => { const rest = v.hand.filter((x) => x !== c); if (rest.length === 13 && bestMelds(rest, wr).valid) send({ t: 'declare', card: c }); else askS.value = { kind: 'declare', card: c }; };
  // a card that, thrown now, leaves a hand that can be shown
  const win = discardPhase ? v.hand.find((c) => c !== v.tookOpen && bestMelds(v.hand.filter((x) => x !== c), wr).valid) : undefined;
  if (ask) return (
    <div class="dock-panel ask-panel">
      <div class="dp-title">{ask.kind === 'declare' ? tr('Your cards are not ready yet', 'Abhi show nahi ban raha') : tr('Leave this deal?', 'Yeh deal chhodni hai?')}</div>
      <p>{ask.kind === 'declare' ? tr(`Without ${cardName(ask.card)}, not all your cards are in groups with two sequences, one of them pure. A wrong show costs ${MAX_POINTS} points.`, `${cardName(ask.card)} hatane ke baad bhi saare patte group mein nahi: do sequence chahiye, ek pure. Galat show ke ${MAX_POINTS} point lagenge.`) : tr(`It costs ${v.dropCost} points now.${v.seats[t.you].turns === 0 ? ` Later it costs ${v.dropCost * 2}.` : ''} Good when your cards are bad.`, `Abhi ${v.dropCost} point lagenge.${v.seats[t.you].turns === 0 ? ` Baad mein ${v.dropCost * 2}.` : ''} Patte kharab hon toh sahi hai.`)}</p>
      <div class="act-row"><ActBtn kind="glass" onClick={() => { askS.value = null; }}>{tr('Keep playing', 'Khelte raho')}</ActBtn><ActBtn kind="red" onClick={() => { const a = ask; askS.value = null; send(a.kind === 'declare' ? { t: 'declare', card: a.card } : { t: 'drop' }); }}>{ask.kind === 'declare' ? tr('Declare anyway', 'Phir bhi declare') : tr(`Leave for ${v.dropCost}`, `${v.dropCost} deke chhodo`)}</ActBtn></div>
    </div>
  );
  return (
    <div class="rummy-dock">
      <div class="act-row">
        {drawPhase && <>
          <ActBtn disabled={sent || !v.can.drawClosed} onClick={() => send({ t: 'draw', from: 'closed' })}><Lbl a={tr('Closed deck', 'Band gaddi')} b={tr('a new card', 'naya patta')} /></ActBtn>
          {v.openTop !== null && v.can.drawOpen && <ActBtn kind="green" disabled={sent} onClick={() => send({ t: 'draw', from: 'open' })}><span class="lbl"><span>{tr('Take', 'Lo')} {shortName(v.openTop)}</span><b>{tr('open pile', 'khula patta')}</b></span></ActBtn>}
          <ActBtn kind="red" disabled={sent || !v.can.drop} onClick={() => { askS.value = { kind: 'drop' }; }}><Lbl a={tr('Leave', 'Chhodo')} b={tr(`${v.dropCost} points`, `${v.dropCost} point`)} /></ActBtn>
        </>}
        {discardPhase && <>
          <ActBtn kind="gold" disabled={sent || !okOne} onClick={() => okOne && send({ t: 'discard', card: one })}><Lbl a={tr('Throw', 'Phenko')} b={one !== null ? (one === v.tookOpen ? tr('just taken', 'abhi uthaya') : cardName(one)) : tr('choose a card', 'patta chuno')} /></ActBtn>
          {(okOne || win !== undefined) && <ActBtn kind="green" disabled={sent} onClick={() => declare(win !== undefined ? win : one!)}><Lbl a="Declare" b={win !== undefined ? tr('you are ready!', 'sab ban gaya!') : tr('show your cards', 'patte dikhao')} /></ActBtn>}
        </>}
      </div>
      <div class="hand-tools">
        <span class={'hand-tag' + (info.valid ? ' good' : '')}>{tr(<><b>{info.points}</b> points</>, <><b>{info.points}</b> point</>)}{geo.tall ? '' : `, ${info.status}`}</span>
        <button class="tool" onClick={() => { sfx.shuffle(); save(t, autoGroups(v.hand, wr)); selS.value = []; }}>{tr('Sort for me', 'Group bana do')}</button>
        <button class="tool" onClick={() => { sfx.card(); save(t, suitGroups(v.hand)); selS.value = []; }}>{tr('By suit', 'Color se')}</button>
        {sel.length > 0 && <button class="tool" onClick={() => newGroup(t, groups, groups.flat().filter((c) => sel.includes(c)))}>{tr('New group', 'Naya group')}</button>}
        {sel.length > 0 && <button class="tool" aria-label={tr('Put the cards back', 'Patte wapas rakho')} onClick={() => { selS.value = []; }}><Icon name="close" size={16} /></button>}
      </div>
    </div>
  );
}

function shortName(id: number): ComponentChildren {
  if (id >= 104) return 'joker';
  const r = rankOfId(id);
  const word = r <= 10 ? String(r) : rankWord(r);
  return <>{word}<svg class="suit in" viewBox="0 0 100 100" aria-label={SUIT_WORD[suitOfId(id)]}><path d={SUIT_D[suitOfId(id)]} /></svg></>;
}

/* ---------------------------------------------------------------- score sheet */

function Score({ t }: { t: TableView }) {
  const v = g(t); const many = v.deals !== 1;
  const statusText = (s: number) => {
    const st = v.seats[s]; if (v.gone[s] !== null && v.gone[s] !== undefined && v.gone[s] !== v.deal) return tr(`Out in deal ${v.gone[s]}`, `Deal ${v.gone[s]} mein bahar`);
    if (st.status === 'dropped') return tr('Left the deal', 'Deal chhod di'); if (st.status === 'out') return tr('Wrong show', 'Galat show');
    if (v.phase === 'over') return v.winner === s ? tr('Won the deal', 'Deal jeeti') : tr('Counted', 'Gine gaye'); return v.turn === s ? tr('Playing now', 'Abhi baari') : tr('In the deal', 'Khel mein');
  };
  return (
    <div class="score-scroll">
      {many ? (
        <table class="score">
          <thead><tr><th>Deal</th>{v.seats.map((_, s) => <th>{seatName(t, s)}</th>)}</tr></thead>
          <tbody>
            {v.sheet.map((r, i) => <tr><td>{i + 1}</td>{r.map((p, s) => <td class={p === 0 ? 'plus' : ''}>{v.gone[s] !== null && v.gone[s] !== undefined && v.gone[s]! < i + 1 ? tr('out', 'bahar') : p}</td>)}</tr>)}
            {!v.sheet.length && <tr><td colSpan={v.players + 1} class="muted">{tr('No deal finished yet.', 'Abhi koi deal poori nahi hui.')}</td></tr>}
            <tr class="total"><td>{v.limit ? tr('Total', 'Kul') : 'Chips'}</td>{v.totals.map((x) => <td><b>{x}</b></td>)}</tr>
            <tr><td>{tr('Now', 'Abhi')}</td>{v.seats.map((_, s) => <td><small>{statusText(s)}</small></td>)}</tr>
          </tbody>
        </table>
      ) : (
        <table class="score">
          <thead><tr><th>{tr('Player', 'Khiladi')}</th><th>{tr('Now', 'Abhi')}</th><th>{tr('Turns', 'Baari')}</th><th>{tr('Points', 'Point')}</th></tr></thead>
          <tbody>{v.seats.map((st, s) => <tr class={s === t.you ? 'me' : ''}><td class="nm">{seatName(t, s)}</td><td>{statusText(s)}</td><td>{st.turns}</td><td>{st.points ?? tr('Not yet', 'Abhi nahi')}</td></tr>)}</tbody>
        </table>
      )}
      <p class="muted small">{v.limit ? tr(`Points add up from deal to deal. Whoever reaches ${v.limit} is out, and the last one left wins.`, `Point har deal mein judte hain. Jo ${v.limit} pe pahuncha woh bahar, aakhri bacha hua jeeta.`) : v.deals > 1 ? tr('The winner of each deal collects the points of the others as chips. Most chips after the last deal wins.', 'Har deal ka jeetne wala baaki sab ke point chips mein leta hai. Aakhir mein sabse zyada chips wala jeeta.') : tr('One deal. Fewest points wins.', 'Ek deal. Sabse kam point wala jeeta.')} {tr(`Leaving costs ${v.variant === 'pool201' ? '25 before your first pick, 50 later' : '20 before your first pick, 40 later'}, a wrong show ${MAX_POINTS}. A hand never counts more than ${MAX_POINTS}.`, `Chhodne ke ${v.variant === 'pool201' ? 'pehle 25, baad mein 50' : 'pehle 20, baad mein 40'} point, galat show ke ${MAX_POINTS}. Ek haath ke ${MAX_POINTS} se zyada nahi ginte.`)}</p>
    </div>
  );
}

/* ---------------------------------------------------------------- board */

export const rummyBoard: BoardDef = {
  Scene, Dock, Score, story,
  nextLabel: (t) => { const v = g(t); if (v.phase !== 'over') return tr('Play on', 'Khel jaari rakho'); const last = v.deals === 1 || (v.limit ? v.totals.filter((x, i) => x < v.limit! && (v.gone[i] === null || v.gone[i] === undefined)).length <= 1 : v.deal >= v.deals); return last ? tr('See the result', 'Result dekho') : tr('Next deal', 'Agli deal'); },
  advise: (t, a) => {
    const v = g(t); if (a.t === 'draw') return { text: a.from === 'open' && v.openTop !== null ? tr(<>Take <RK id={v.openTop} />: it helps a group</>, <><RK id={v.openTop} /> lo: group banane mein kaam aayega</>) : tr('Take a new card from the closed deck', 'Band gaddi se naya patta lo') };
    if (a.t === 'drop') return { text: tr(`These cards are bad: leave now for ${v.dropCost} points`, `Patte kharab hain: abhi ${v.dropCost} point deke chhod do`) };
    if (a.t === 'declare') return { card: a.card, text: tr(<>You are ready! Declare with <RK id={a.card} /></>, <>Sab ban gaya! <RK id={a.card} /> phenk ke declare karo</>) };
    return a.t === 'discard' ? { card: a.card, text: tr(<>Throw <RK id={a.card} />: it fits no group</>, <><RK id={a.card} /> phenko: kisi group mein nahi baithta</>) } : null;
  },
  seatNote: (t, s, short) => {
    const v = g(t); const st = v.seats[s]; if (!st) return null; const tot = v.deals === 1 ? null : v.limit ? tr(`${v.totals[s]} of ${v.limit}`, `${v.totals[s]} / ${v.limit}`) : `${v.totals[s]} chips`;
    if (v.gone[s] !== null && v.gone[s] !== undefined && v.gone[s] !== v.deal) return tr('Out of the match', 'Match se bahar'); if (st.status === 'dropped') return <>{tr('Left', 'Chhod di')}, <b>{st.points}</b></>; if (st.status === 'out') return <>{tr('Wrong show', 'Galat show')}, <b>{st.points}</b></>;
    if (v.phase === 'over' && st.points !== null) return v.winner === s ? <b>{tr('Wins', 'Jeet')}</b> : <><b>{st.points}</b> {tr('points', 'point')}</>;
    if (short) return tot ? <b>{tot}</b> : null; if (v.turn === s && t.turn === s) return v.phase === 'draw' ? tr('Takes a card', 'Patta uthana hai') : tr('Throws a card', 'Patta phenkna hai'); return tot ? <b>{tot}</b> : tr('13 cards', '13 patte');
  },
  react: (t, _prev, s, rel) => {
    const e = t.ev; const d = typeof e.seat === 'number' ? s.dolls[rel(e.seat)] : null; const dz = s.H > s.W ? -.16 : 0; const deck = s.world({ on: 'table', x: DECK.x, z: DECK.z + dz }), open = s.world({ on: 'table', x: OPEN.x, z: OPEN.z + dz });
    if (e.k === 'draw') d?.reach(e.from === 'open' ? open : deck, .6); else if (e.k === 'discard') { d?.reach(open, .55); s.dolls.forEach((x) => x?.lookAt(open)); }
    else if (e.k === 'declare') { d?.reach(open, .6); if (e.valid) { d?.cheer(1); s.fx.petals(s.world({ on: 'table', x: 0, z: 0, y: .1 }), 34); } else d?.cheer(-1); } else if (e.k === 'drop') d?.reach(null, .7, 'tap'); else if (isDeal(t)) s.dolls.forEach((x) => x?.lookAt(deck));
  },
  hint: (t) => {
    const v = g(t); if (v.can.drawClosed || v.can.drawOpen) return v.can.drawOpen && v.openTop !== null ? tr(<>Take a card: <RK id={v.openTop} /> from the open pile, or a new one</>, <>Ek patta uthao: khula <RK id={v.openTop} />, ya band gaddi se naya</>) : tr('Take a card from the closed deck', 'Band gaddi se ek patta uthao');
    return v.can.discard ? tr('Now throw one card: choose it, then press Throw', 'Ab ek patta phenko: chuno, phir Phenko dabao') : null;
  },
  sound: (t) => { const k = t.ev.k; if (k === 'draw' || k === 'discard') sfx.card(); else if (k === 'deal' || k === 'start') sfx.shuffle(); else if (k === 'drop') sfx.collect(); else if (k === 'declare') (t.ev.valid ? sfx.pop() : sfx.error()); },
  resultLine: (t) => {
    const v = g(t); const st = v.seats[t.you]; if (!st) return null;
    if (v.deals !== 1) return v.limit ? tr(`You finished on ${v.totals[t.you]} points after ${v.deal} deals`, `${v.deal} deal ke baad tumhare ${v.totals[t.you]} point`) : tr(`You finished with ${v.totals[t.you]} chips after ${v.deal} deals`, `${v.deal} deal ke baad tumhare ${v.totals[t.you]} chips`);
    if (v.winner === t.you) return v.declarer === t.you ? tr('You declared a right show: 0 points', 'Tumhara show sahi nikla: 0 point') : tr('Everyone else left the deal: 0 points for you', 'Baaki sab ne deal chhod di: tumhare 0 point');
    if (st.status === 'dropped') return tr(`You left for ${st.points} points`, `Tumne ${st.points} point deke deal chhodi`); if (st.status === 'out') return tr(`Your show was wrong: ${st.points} points`, `Tumhara show galat nikla: ${st.points} point`);
    return tr(`Your loose cards were worth ${st.points ?? 0} points${v.declarer !== null ? `. ${seatName(t, v.declarer)} declared` : ''}`, `Tumhare khule patton ke ${st.points ?? 0} point lage${v.declarer !== null ? `. ${ne(t, v.declarer)} declare kiya` : ''}`);
  },
  rules: () => ({
    title: tr('How to play Rummy', 'Rummy kaise khelte hain'),
    lines: tr([
      'Goal: Be the first to put all 13 cards into groups. Everyone else gets points for their loose cards, and fewer points are better.',
      'Your turn: Take one card, from the closed deck or the open pile. Then throw one card onto the open pile.',
      'Sequence: Three or more cards in a row of one suit, like 5-6-7 of hearts. The Ace can be low or high.',
      'Pure sequence: A sequence without any joker. You must have at least one.',
      'Set: Three or four cards of one rank in different suits, like three 8s.',
      'Jokers: One card is turned up after the deal, and every card of its rank is a joker. A joker stands for any card. If a printed joker turns up, every Ace is a joker.',
      'Declare: When your 13 cards are all in groups, with at least two sequences and one of them pure, choose the 14th card and press Declare. A wrong show costs 80 points.',
      'Open pile: You cannot throw back a card you took from the open pile in the same turn. A joker on the open pile cannot be taken, except the very first card.',
      'Leaving: Before you take a card you may leave the deal: 20 points on your first turn, 40 later (25 and 50 in Pool 201).',
      'Points: 2 to 10 count their number, J, Q, K and A count 10, jokers 0. Without a pure sequence every card counts; with one but no second sequence, only the pure one is free. The most is 80.',
      'Kinds: Points is one deal. In Pool 101 and Pool 201 points add up and whoever reaches the limit is out. In 2 deals and 3 deals the winner of each deal collects the others\' points as chips.',
      'The cards: Two packs and two printed jokers, 106 cards. Your groups only help you see: when hands are counted, your best arrangement is used. After 60 turns each, hands are counted as they stand.',
      'Time: You have 30 seconds for each move.',
    ], [
      'Maqsad: Sabse pehle apne saare 13 patte group mein lagao. Baaki logon ke khule patton ke point lagte hain, aur kam point accha hai.',
      'Tumhari baari: Ek patta uthao, band gaddi se ya khule dher se. Phir ek patta khule dher pe phenko.',
      'Sequence: Ek hi color ke teen ya zyada patte lagataar, jaise Paan ka 5-6-7. A chhota bhi aur bada bhi chalta hai.',
      'Pure sequence: Bina kisi joker ka sequence. Kam se kam ek zaroori hai.',
      'Set: Ek hi number ke teen ya chaar patte alag alag color ke, jaise teen 8.',
      'Joker: Patte bantne ke baad ek patta khulta hai, us number ke saare patte joker hain. Joker kisi bhi patte ki jagah chalta hai. Joker hi khul jaaye toh har A joker hai.',
      'Declare: Saare 13 patte group mein hon, kam se kam do sequence aur unmein ek pure, toh 14va patta chuno aur Declare dabao. Galat show ke 80 point.',
      'Khula dher: Khule dher se uthaya patta usi baari mein wapas nahi phenk sakte. Dher pe pada joker nahi utha sakte, sirf sabse pehla patta chhod ke.',
      'Chhodna: Patta uthane se pehle deal chhod sakte ho: pehli baari pe 20 point, baad mein 40 (Pool 201 mein 25 aur 50).',
      'Point: 2 se 10 ke utne hi, J, Q, K, A ke 10, joker ke 0. Pure sequence nahi toh saare patte ginte hain; pure hai par doosra sequence nahi toh sirf pure bachta hai. Zyada se zyada 80.',
      'Tareeke: Points mein ek deal. Pool 101 aur 201 mein point judte hain, limit pe pahunchne wala bahar. 2 deal aur 3 deal mein har deal ka jeetne wala baaki ke point chips mein leta hai.',
      'Patte: Do gaddi aur do joker, kul 106. Tumhare group sirf dekhne ke liye hain: ginti mein sabse accha tareeka apne aap lagta hai. 60 baari ke baad jaisa hai waisa gin lete hain.',
      'Time: Har chaal ke liye 30 second.',
    ]),
  }),
};
