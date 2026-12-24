import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { BoardDef, BoardProps } from './types';
import { advice, ka, ko, nameOf as seatName, ne, nm, vb, type Gain, type Story } from './say';
import { Flag, useLate } from './trick';
import { tr } from '../i18n';
import { fromDeck, heldCards, isDeal, layHand, useHand } from './three';
import { Pin, usePieces } from '../three/host';
import type { At, Piece } from '../three/pieces';
import { cardPic, rangCell } from '../three/deck';
import { ActBtn, Lbl } from './common';
import { sfx } from '../audio';
import { lit, on, pref } from '../khaas/core';
import { bestColour, rgOrder } from '../khaas/race';
import { RCOLORS, rangoliName } from '../art/rangoli';
import { handPoints, rcard, type RangoliEvent, type RangoliView } from '../../../shared/src/games/rangoli';
import type { TableView } from '../../../shared/src/protocol';

const g = (t: TableView) => t.g as RangoliView;
const ev = (t: TableView) => t.ev as unknown as RangoliEvent & { k: string };
const colorName = (c: number) => (c >= 0 ? RCOLORS[c].name : tr('any colour', 'koi bhi color'));
/** a small picture of a Rangoli card inside a sentence */
const RC = ({ id }: { id: number }) => { const c = rcard(id); return <span class="rck" style={{ background: c.color >= 0 ? RCOLORS[c.color].main : 'conic-gradient(#e0701f, #1f6fb5, #1d7a4b, #c22a7a, #e0701f)' }} aria-label={rangoliName(id)}>{c.kind === 'num' ? c.num : { ruko: 'Ruko', ulta: 'Ulta', dolo: '+2', rang: 'Rang', rang4: '+4' }[c.kind as 'ruko']}</span>; };
const Col = ({ c }: { c: number }) => (c < 0 ? <b>{colorName(c)}</b> : <b class="rcol"><i style={{ background: RCOLORS[c].main }} />{RCOLORS[c].name}</b>);
const isWildId = (id: number) => id >= 100;

/** Display order: by colour, numbers low to high, then Ruko, Ulta, Do Lo; wild cards last. */
const ORDER: Record<string, number> = { num: 0, ruko: 10, ulta: 11, dolo: 12, rang: 20, rang4: 21 };
function sortHand(hand: number[]): number[] {
  const key = (id: number) => {
    const c = rcard(id);
    const col = c.color < 0 ? 4 : c.color;
    return col * 1000 + ORDER[c.kind] * 20 + (c.num ?? 0) * 2 + (id % 2) * 0.1;
  };
  return [...hand].sort((a, b) => key(a) - key(b));
}

/* ---------------------------------------------------------------- what is said */

function story(t: TableView): Story | null {
  const e = ev(t), v = g(t); const who = 'seat' in e && typeof e.seat === 'number' ? seatName(t, e.seat) : ''; const next = v.phase === 'play' && t.turn >= 0 ? tr(`${seatName(t, t.turn)} ${vb(t, t.turn, 'play', 'plays')} next`, `Ab ${t.turn === t.you ? 'tumhari' : ka(t, t.turn, 'ki')} baari`) : undefined;
  const effect = (x: { penalty?: { seat: number; n: number }; skipped?: number; reversed?: boolean }): { text: string; seat: number; gains?: Gain[] } | null => {
    if (x.penalty) return { seat: x.penalty.seat, text: tr(`${seatName(t, x.penalty.seat)} must draw ${x.penalty.n} and ${vb(t, x.penalty.seat, 'miss', 'misses')} the turn`, `${ko(t, x.penalty.seat)} ${x.penalty.n} patte uthane pade aur baari gayi`), gains: [{ seat: x.penalty.seat, good: false, text: tr(`+${x.penalty.n} cards`, `+${x.penalty.n} patte`) }] };
    if (x.skipped !== undefined) return { seat: x.skipped, text: tr(`${seatName(t, x.skipped)} ${vb(t, x.skipped, 'miss', 'misses')} a turn`, `${ka(t, x.skipped, 'ki')} baari gayi`), gains: [{ seat: x.skipped, good: false, text: tr('Misses a turn', 'Baari gayi') }] };
    return null;
  };
  switch (e.k) {
    case 'start': { if (!('top' in e)) return null; const f = effect(e); return { text: tr(<>{v.variant === 'jhatpat' ? 5 : 7} cards each. <RC id={e.top} /> starts the pile</>, <>Sabko {v.variant === 'jhatpat' ? 5 : 7} patte. <RC id={e.top} /> se shuruaat</>), why: f?.text ?? tr(<>Play a card of the same colour, number or sign. Colour now: <Col c={v.color} /></>, <>Wahi color, wahi number ya wahi nishaan khelo. Abhi color: <Col c={v.color} /></>), gains: f?.gains }; }
    case 'play': {
      const f = effect(e); const wild = isWildId(e.card); const base: Story = { seat: e.seat, text: tr(<>{who} played <RC id={e.card} /></>, <>{ne(t, e.seat)} <RC id={e.card} /> khela</>), why: wild ? tr(<>and chose the colour <Col c={e.color} /></>, <>aur color chuna: <Col c={e.color} /></>) : e.reversed ? tr('Play now goes the other way round', 'Ab khel ulti taraf chalega') : undefined };
      if (e.out) return { ...base, then: { seat: e.seat, tone: e.seat === t.you ? 'win' : 'bad', text: e.seat === t.you ? tr('Your last card: you win!', 'Tumhara aakhri patta: tum jeete!') : tr(`${who} played the last card and wins`, `${ne(t, e.seat)} aakhri patta khela aur jeet pakki`), why: tr('The others are placed by the points left in their hands', 'Baaki logon ka number bache patton ke point se'), gains: [{ seat: e.seat, good: true, text: tr('Out first!', 'Sabse pehle!') }] } };
      if (e.pending) return { ...base, tone: 'ask', why: tr(`${v.pending} cards are waiting: ${nm(t, t.turn)} must answer with +2 or +4, or take them all`, `${v.pending} patte jama: ${ne(t, t.turn)} +2 ya +4 se jawab dena hai, warna sab uthane honge`.replace(' ne ', ' ko ').replace('Tumne', 'tumhe')) };
      if (f) { const bad = f.seat === t.you; return { ...base, then: { seat: f.seat, tone: bad ? 'bad' : 'ask', text: f.text, why: tr(<>Because of <RC id={e.card} /> from {nm(t, e.seat)}</>, <>{ka(t, e.seat, 'ke')} <RC id={e.card} /> ki wajah se</>), gains: f.gains } }; }
      if (e.lastCard) return { ...base, tone: 'ask', why: e.seat === t.you ? tr('One card left! Play it next to win', 'Ek patta bacha! Agli baar khel do toh jeet') : tr(`Careful: ${who} has only one card left`, `Sambhal ke: ${ka(t, e.seat, 'ke')} paas sirf ek patta bacha`), gains: [{ seat: e.seat, good: true, text: tr('Last card!', 'Aakhri patta!') }] };
      return { ...base, why: base.why ?? tr(<>Colour now: <Col c={v.color} /></>, <>Abhi color: <Col c={v.color} /></>) };
    }
    case 'draw': if (e.pile) return { seat: e.seat, tone: e.seat === t.you ? 'bad' : 'ask', text: tr(`${who} ${vb(t, e.seat, 'take', 'takes')} all ${e.n} cards`, `${ko(t, e.seat)} saare ${e.n} patte uthane pade`), why: tr('No +2 or +4 to answer with', 'Jawab mein +2 ya +4 nahi tha'), gains: [{ seat: e.seat, good: false, text: tr(`+${e.n} cards`, `+${e.n} patte`) }] };
      if (e.n > 1) return { seat: e.seat, text: tr(`${who} drew ${e.n} cards until one fitted`, `${ne(t, e.seat)} ${e.n} patte uthaye, tab ek chala`), why: next, gains: [{ seat: e.seat, good: false, text: tr(`+${e.n} cards`, `+${e.n} patte`) }] };
      return e.n === 0 ? { seat: e.seat, text: tr('No cards left to draw', 'Uthane ko patte nahi bache'), why: next } : { seat: e.seat, text: tr(`${who} drew a card`, `${ne(t, e.seat)} ek patta uthaya`), why: e.seat === t.you ? (e.canPlay ? tr('It fits: play it or keep it', 'Yeh chal sakta hai: khelo ya rakho') : tr('It does not fit, so your turn ends', 'Yeh nahi chalega, baari khatam')) : tr('No card in hand fitted, or they saved one', 'Koi patta match nahi hua, ya bacha ke rakha'), gains: [{ seat: e.seat, good: false, text: tr('+1 card', '+1 patta') }] };
    case 'pass': return { seat: e.seat, text: tr(`${who} kept the drawn card`, `${ne(t, e.seat)} uthaya hua patta rakh liya`), why: next };
    default: return null;
  }
}

/* ---------------------------------------------------------------- the table */

/** the wild card waiting for its colour, shared by the hand on the table and the colour buttons */
const pickS = signal<number | null>(null);
const DRAWAT = { x: -.40, z: -.05 }, PILEAT = { x: .16, z: -.05 };
const tops = new Map<string, number[]>();
/** the last few cards of the played pile; the view only carries the top one */
function pileOf(t: TableView): number[] {
  const v = g(t); let l = tops.get(t.id) ?? []; if (l[l.length - 1] !== v.top) l = [...l.filter((x) => x !== v.top), v.top].slice(-5); if (l.length > v.discardCount) l = l.slice(-v.discardCount); tops.set(t.id, l); if (tops.size > 6) tops.delete(tops.keys().next().value!); return l;
}

function Scene({ t, rel, geo, act, myTurn }: BoardProps) {
  const v = g(t); const e = ev(t); const n = v.counts.length; const deal = isDeal(t); const hand = rgOrder(pref('rangoli', 'sort', 'col'), sortHand(v.hand)); const legal = new Set(v.legal); const active = myTurn && v.phase === 'play'; const cs = geo.tall ? 1.24 : 1.14; const P: Piece[] = [];
  const play = (c: number) => { if (isWildId(c)) { pickS.value = c; return; } act({ t: 'play', card: c }); };
  const { lift, setLift, tap } = useHand<number>(active, (c) => legal.has(c), play, () => tr(<>Does not fit. Match <Col c={v.color} />, or the sign <RC id={v.top} />, or play a Rang card</>, <>Yeh match nahi karta. <Col c={v.color} /> color, ya <RC id={v.top} /> jaisa nishaan, ya Rang khelo</>));
  useEffect(() => { if (!active) { pickS.value = null; setLift(null); } }, [active]); useEffect(() => { if (v.drawn !== null) setLift(v.drawn); }, [v.drawn]);
  const up = pickS.value ?? lift; const drawable = active && v.canDraw; const layers = Math.min(14, Math.ceil(v.drawPile / 7)); const deckAt = (y: number): At => ({ on: 'table', x: DRAWAT.x, z: DRAWAT.z, y, yaw: -5, up: false, s: cs });
  for (let i = 0; i < layers; i++) P.push({ t: 'card', k: `rgd${i}`, c: -1, at: { ...deckAt(.004 + i * .0044), yaw: -5 + ((i * 37) % 5 - 2) * .6 } as At, dur: .2, glow: drawable && i === layers - 1 ? .85 : 0, tap: drawable ? () => act({ t: 'draw' }) : undefined });
  P.push({ t: 'zone', k: 'draw', at: { on: 'table', x: DRAWAT.x, z: DRAWAT.z, y: .004 + layers * .0044 }, w: .36 * cs, d: .46 * cs, tap: drawable ? () => act({ t: 'draw' }) : undefined });
  // the played pile inside a rangoli of the colour to follow, turning the way play goes
  const side = geo.low || (!geo.tall && geo.H < 800); const col = v.color >= 0 ? RCOLORS[v.color].main : '#f4e3bd'; P.push({ t: 'mark', k: 'way', color: col, r: .50 * cs, way: v.dir, at: { on: 'table', x: PILEAT.x, z: PILEAT.z } });
  const by = e.k === 'play' ? rel(e.seat) : null;
  pileOf(t).forEach((id, i) => P.push({ t: 'card', k: `rg${id}`, c: rangCell(id), at: { on: 'table', x: PILEAT.x + ((id * 17) % 9 - 4) * .006, z: PILEAT.z + ((id * 31) % 9 - 4) * .006, y: i * .005, yaw: ((id * 53) % 34) - 17, up: true, s: cs }, from: id === v.top && by !== null ? { on: 'seat', seat: by } : fromDeck(), exit: null, dur: .36, delay: deal ? .8 : 0 }));
  // cards drawn as a penalty or by choice come from the pile
  const got = (e.k === 'play' || e.k === 'start') && e.penalty ? { s: e.penalty.seat, n: e.penalty.n } : e.k === 'draw' && e.n ? { s: e.seat, n: e.n } : null; const pen = (e.k === 'play' || e.k === 'start') && e.penalty ? .4 : 0;
  for (let s = 0; s < n; s++) if (s !== t.you) P.push(...heldCards({ seat: s, rel: rel(s), n: v.counts[s], max: 16, key: 'rgh', deal: deal ? (i) => (i * n + ((s - v.dealer - 1 + n) % n)) * .035 : undefined }).map((c, i, l) => (got && got.s === s && i >= l.length - got.n ? { ...c, from: deckAt(.07), delay: pen + (i - l.length + got.n) * .12, dur: .4 } as Piece : c)));
  const fresh = got && got.s === t.you ? new Set(v.drawn !== null ? [v.drawn] : []) : null; let nf = 0;
  P.push(...layHand({ W: geo.W, H: geo.H, lift: up !== null ? `rg${up}` : null, cards: hand.map((c, i) => ({ k: `rg${c}`, c: rangCell(c), dim: active && !legal.has(c) ? .55 : 0, ...lit(c, active && advice.value?.card === c), tap: () => tap(c), from: deckAt(.07), delay: deal ? (i * n + ((t.you - v.dealer - 1 + n) % n)) * .035 : got && got.s === t.you ? pen + (fresh?.has(c) ? 0 : .1 * (nf++ % 4)) : 0 })) }));
  usePieces(P, { onEmpty: () => { pickS.value = null; } });
  const skip = (e.k === 'play' || e.k === 'start') && e.skipped !== undefined ? e.skipped : null; const at = (s: number) => geo.spot(rel(s), rel(s) === 0 ? .5 : .74);
  return (
    <>
      <Pin at={{ on: 'table', x: PILEAT.x, z: PILEAT.z }} ax={side ? 0 : .5} dx={geo.low ? 30 : side ? geo.H * .085 : 0} ay={side ? .5 : geo.tall ? 1 : 0} dy={geo.tall ? -56 : side ? 0 : 66} class="rg-col"><b><i style={{ background: col }} />{v.color >= 0 ? RCOLORS[v.color].name : tr('Any colour', 'Koi bhi color')}</b></Pin>
      <Pin at={{ on: 'table', x: DRAWAT.x, z: DRAWAT.z }} ax={side ? 1 : .5} dx={geo.low ? -26 : side ? -geo.H * .075 : 0} ay={side ? .5 : 0} dy={geo.tall ? 46 : side ? 0 : 52} class="tiny-note"><b>{tr(`${v.drawPile} left`, `${v.drawPile} bache`)}</b></Pin>
      {got && pen > 0 && <Flag at={{ on: 'table', ...at(got.s), y: .3 }} key={`p${t.seq}`}>+{got.n}</Flag>}
      {!pen && skip !== null && <Flag at={{ on: 'table', ...at(skip), y: .3 }} key={`s${t.seq}`}>{tr('Misses a turn', 'Baari gayi')}</Flag>}
      {!pen && skip === null && e.k === 'play' && e.reversed && <Flag at={{ on: 'table', x: PILEAT.x, z: PILEAT.z, y: .34 }} key={`u${t.seq}`}>{tr('Other way round', 'Ulti taraf')}</Flag>}
      <EndPanel t={t} key={t.id} />
    </>
  );
}

const RangPic = ({ id }: { id: number }) => <img class="card" src={cardPic('rang', rangCell(id))} alt={rangoliName(id)} draggable={false} />;

function EndPanel({ t }: { t: TableView }) {
  const v = g(t); const on = useLate('end', !!v.reveal && !!v.order && !t.over, 1900); if (!on) return null; const meAt = v.order!.indexOf(t.you);
  return (
    <div class="mid-panel board shows" role="dialog" aria-label={tr('Hands left', 'Bache hue patte')}>
      <div class={'rs-title ' + (meAt === 0 ? 'good' : '')}>{v.winner === t.you ? tr('You went out first!', 'Tumne sabse pehle patte khatam kiye!') : v.winner !== null ? tr(`${seatName(t, v.winner)} went out first`, `${ne(t, v.winner)} sabse pehle patte khatam kiye`) : tr('Hands are counted', 'Patte gine gaye')}</div>
      <p class="rs-sub">{tr('Fewer points left in hand ranks higher', 'Haath mein jitne kam point, number utna upar')}</p>
      {v.order!.map((s, i) => (
        <div class={'show-row' + (s === t.you ? ' me' : '') + (i === 0 ? ' won' : '')}>
          <div class="show-who"><b>{i + 1}. {seatName(t, s)}</b><span>{v.reveal![s].length ? tr(`${v.reveal![s].length} cards left`, `${v.reveal![s].length} patte bache`) : tr('No cards left', 'Ek bhi patta nahi bacha')}</span></div>
          <div class="show-pt"><b>{v.points![s]}</b><small>{tr('points', 'point')}</small></div>
          {v.reveal![s].length > 0 && <div class="show-cards"><div class="minis">{sortHand(v.reveal![s]).slice(0, 14).map((id) => <span><RangPic id={id} /></span>)}</div></div>}
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- buttons */

function Dock({ t, act, myTurn }: BoardProps) {
  const v = g(t); const active = myTurn && v.phase === 'play'; const pick = pickS.value; if (!active) return null;
  if (pick !== null && v.hand.includes(pick)) return (
    <div class="dock-panel" role="dialog" aria-label={tr('Choose a colour', 'Color chuno')}>
      <div class="dp-title">{tr('Choose the next colour', 'Agla color chuno')}</div>
      <div class="suit-row">{RCOLORS.map((c, i) => <button class={'suit-btn rg-sw' + (on('rangoli', 'best', true) && bestColour(v.hand.filter((x) => x !== pick)) === i ? ' best' : '')} onClick={() => { sfx.click(); pickS.value = null; act({ t: 'play', card: pick, color: i }); }}><i style={{ background: c.main }} /><b>{c.name}</b><small>{(() => { const n = v.hand.filter((x) => x !== pick && rcard(x).color === i).length; return tr(`${n || 'none'} in hand`, n ? `${n} haath mein` : 'ek bhi nahi'); })()}</small></button>)}</div>
      <div class="dp-foot">{rcard(pick).kind === 'rang4' ? tr('The next player draws 4 and misses a turn. ', 'Agla khiladi 4 uthayega aur baari jaayegi. ') : ''}<button class="link-btn" onClick={() => { pickS.value = null; }}>{tr('Choose another card', 'Doosra patta chuno')}</button></div>
    </div>
  );
  if (v.canPass && v.drawn !== null) return <div class="act-row"><ActBtn kind="green" onClick={() => { if (isWildId(v.drawn!)) pickS.value = v.drawn; else act({ t: 'play', card: v.drawn }); }}><Lbl a={tr('Play it', 'Khelo')} b={rangoliName(v.drawn)} /></ActBtn><ActBtn kind="glass" onClick={() => act({ t: 'pass' })}><Lbl a={tr('Keep it', 'Rakho')} b={tr('and pass', 'baari agle ki')} /></ActBtn></div>;
  if (v.canDraw && v.pending > 0) return <div class="act-row"><ActBtn kind={v.legal.length ? 'glass' : 'red'} onClick={() => act({ t: 'draw' })}><Lbl a={tr(`Take all ${v.pending}`, `Saare ${v.pending} uthao`)} b={v.legal.length ? tr('or answer with +2 or +4', 'ya +2, +4 se jawab do') : tr('no +2 or +4 to answer', 'jawab ke liye +2, +4 nahi')} /></ActBtn></div>;
  if (v.canDraw) return <div class="act-row"><ActBtn kind={v.legal.length ? 'glass' : 'gold'} onClick={() => act({ t: 'draw' })}><Lbl a={tr('Draw a card', 'Patta uthao')} b={v.legal.length ? tr('or play one', 'ya ek khelo') : tr('no card fits', 'kuch match nahi')} /></ActBtn></div>;
  return null;
}

/* ---------------------------------------------------------------- score */

function Score({ t }: { t: TableView }) {
  const v = g(t);
  const ended = !!v.points;
  const rows = ended && v.order ? v.order : t.seats.map((_, i) => i);
  return (
    <div class="score-scroll">
      <table class="score">
        <thead><tr>{ended && <th>{tr('Place', 'Number')}</th>}<th>{tr('Player', 'Khiladi')}</th><th>{tr('Cards', 'Patte')}</th>{ended && <th>{tr('Points left', 'Bache point')}</th>}</tr></thead>
        <tbody>
          {rows.map((s, i) => (
            <tr class={s === t.you ? 'me' : ''}>
              {ended && <td>{i + 1}</td>}
              <td>{seatName(t, s)}{v.lastCard[s] && !ended ? <small>{tr(', last card', ', aakhri patta')}</small> : null}</td>
              <td>{v.counts[s]}</td>
              {ended && <td>{v.points![s]}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p class="muted small">
        {ended ? tr('The first player out wins; the rest are ranked by points left in hand.', 'Jo pehle khatam kare woh jeeta; baaki ka number bache point se.') : tr(`Your hand counts ${handPoints(v.hand)} points right now.`, `Tumhare haath mein abhi ${handPoints(v.hand)} point hain.`)} {tr('Numbers count their value, Ruko, Ulta and Do Lo 20, Rang and Rang +4 count 50.', 'Number wale patte ke utne hi point, Ruko, Ulta aur Do Lo ke 20, Rang aur Rang +4 ke 50.')}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------- board */

export const rangoliBoard: BoardDef = {
  Scene, Dock, Score, story,
  nextLabel: () => tr('See the result', 'Result dekho'),
  advise: (_t, a) => {
    if (a.t === 'draw') return { text: tr('Nothing good fits: draw a card', 'Kuch accha match nahi: patta uthao') }; if (a.t === 'pass') return { text: tr('Keep it for later', 'Baad ke liye rakho') }; if (a.t !== 'play') return null;
    const c = rcard(a.card); const why = c.kind === 'num' ? tr('it fits', 'yeh match karta hai') : c.kind === 'ruko' ? tr('the next player misses a turn', 'agle ki baari jaayegi') : c.kind === 'ulta' ? tr('play turns around', 'khel ulta ho jaayega') : c.kind === 'dolo' ? tr('the next player draws 2', 'agla 2 uthayega') : c.kind === 'rang4' ? tr('the next player draws 4', 'agla 4 uthayega') : tr('and choose your best colour', 'aur apna color chuno');
    return { card: a.card, text: tr(<>Play <RC id={a.card} />: {why}</>, <><RC id={a.card} /> khelo: {why}</>) };
  },
  seatNote: (t, s, short) => {
    const v = g(t); if (v.points) return v.winner === s ? <>{tr('Out first', 'Sabse pehle')}</> : tr(<><b>{v.points[s]}</b> points</>, <><b>{v.points[s]}</b> point</>);
    if (v.lastCard[s]) return <b>{tr('Last card!', 'Aakhri patta!')}</b>; return short ? <b>{v.counts[s]}</b> : tr(<><b>{v.counts[s]}</b> cards</>, <><b>{v.counts[s]}</b> patte</>);
  },
  deck: 'rang',
  react: (t, _prev, s, rel) => {
    const e = ev(t); const pile = s.world({ on: 'table', x: PILEAT.x, z: PILEAT.z }), deck = s.world({ on: 'table', x: DRAWAT.x, z: DRAWAT.z });
    if (e.k === 'play') { const d = s.dolls[rel(e.seat)]; d?.reach(pile, .55); if (e.penalty) { const q = s.dolls[rel(e.penalty.seat)]; setTimeout(() => { q?.reach(deck, .6); q?.cheer(-1); }, 420); } if (e.lastCard) d?.cheer(1); if (isWildId(e.card)) s.fx.petals(s.world({ on: 'table', x: PILEAT.x, z: PILEAT.z, y: .1 }), 22); s.dolls.forEach((x) => x?.lookAt(pile)); }
    else if (e.k === 'draw') s.dolls[rel(e.seat)]?.reach(deck, .6); else if (isDeal(t)) s.dolls.forEach((x) => x?.lookAt(deck));
  },
  hint: (t) => {
    const v = g(t); if (v.canPass) return tr('Play the card you drew, or keep it', 'Uthaya hua patta khelo, ya rakh lo');
    if (v.pending > 0) return v.legal.length ? tr(`${v.pending} cards are waiting for you: answer with +2 or +4, or take them all`, `${v.pending} patte tumhare naam: +2 ya +4 se jawab do, ya saare uthao`) : tr(`You have no +2 or +4: take the ${v.pending} cards`, `+2 ya +4 nahi hai: ${v.pending} patte uthane padenge`);
    if (v.legal.length) return v.color < 0 ? tr('Any card may be played now', 'Abhi koi bhi patta chalega') : tr(<>Match the colour <Col c={v.color} /> or the sign <RC id={v.top} /></>, <><Col c={v.color} /> color ya <RC id={v.top} /> jaisa patta khelo</>);
    if (v.canDraw) return v.variant === 'uthao' ? tr('No card fits: draw until one does', 'Koi patta match nahi: tab tak uthao jab tak ek chale') : tr('No card fits: draw one', 'Koi patta match nahi: ek uthao'); return null;
  },
  sound: (t) => { const e = ev(t); if (e.k === 'play') { sfx.card(); if (e.penalty) setTimeout(() => sfx.deal(), 420); } else if (e.k === 'draw') sfx.deal(); else if (e.k === 'pass') sfx.click(); else if (e.k === 'start') sfx.shuffle(); },
  resultLine: (t) => { const v = g(t); if (v.winner === t.you) return tr('You played your last card first', 'Tumhare patte sabse pehle khatam hue'); if (!v.points) return null; const n = v.reveal?.[t.you]?.length ?? 0; return tr(`You had ${n} ${n === 1 ? 'card' : 'cards'} left, worth ${v.points[t.you]} points`, `Tumhare ${n} patte bache, ${v.points[t.you]} point ke`); },
  rules: () => ({
    title: tr('How to play Rangoli', 'Rangoli kaise khelte hain'),
    lines: tr([
      'Goal: Be the first to get rid of all your cards. The others are placed by the points left in their hands, fewest first.',
      'Playing: On your turn play one card that matches the top card in colour, number or sign. There are four colours: Kesar, Mor, Patta and Gulabi.',
      'Drawing: If nothing fits, or you want to save a card, draw one. If it fits you may play it at once.',
      'Ruko: The next player misses a turn.',
      'Ulta: Play turns around. With two players it works like Ruko.',
      'Do Lo (+2): The next player draws 2 and misses a turn.',
      'Rang: Goes on anything, and you choose the next colour.',
      'Rang +4: The same, and the next player draws 4 and misses a turn.',
      'The start: Everyone gets 7 cards and one is turned up. It works as if the dealer had played it. A Rang +4 is never turned up.',
      'The deck: 108 cards. In each colour one 0, two each of 1 to 9, and two each of Ruko, Ulta and Do Lo; plus 4 Rang and 4 Rang +4. When the pile runs out, the played cards are shuffled again.',
      'Points left: Numbers count their value, Ruko, Ulta and Do Lo 20, Rang and Rang +4 count 50.',
      'Time: You have 30 seconds for each move.',
    ], [
      'Maqsad: Apne saare patte sabse pehle khatam karo. Baaki logon ka number haath mein bache point se, jitne kam utna upar.',
      'Khelna: Apni baari pe ek patta khelo jo upar wale patte se color, number ya nishaan mein mile. Chaar color hain: Kesar, Mor, Patta aur Gulabi.',
      'Uthana: Kuch match na ho, ya patta bachana ho, toh ek uthao. Woh match kare toh turant khel sakte ho.',
      'Ruko: Agle khiladi ki baari gayi.',
      'Ulta: Khel ulti taraf chalta hai. Do hi log hon toh Ruko jaisa.',
      'Do Lo (+2): Agla 2 patte uthaye aur baari gayi.',
      'Rang: Kisi pe bhi chalta hai, aur agla color tum chunte ho.',
      'Rang +4: Wahi, aur agla 4 patte uthaye aur baari gayi.',
      'Shuruaat: Sabko 7 patte, aur ek patta khulta hai. Woh aise ginta hai jaise dealer ne khela ho. Rang +4 kabhi nahi khulta.',
      'Patte: Kul 108. Har color mein ek 0, 1 se 9 do do, aur Ruko, Ulta, Do Lo do do; upar se 4 Rang aur 4 Rang +4. Patte khatam ho jaayein toh khele hue patte phir se shuffle hote hain.',
      'Bache point: Number wale patte ke utne hi, Ruko, Ulta aur Do Lo ke 20, Rang aur Rang +4 ke 50.',
      'Time: Har chaal ke liye 30 second.',
    ]),
  }),
};
