import { useEffect } from 'preact/hooks';
import { signal } from '@preact/signals';
import type { BoardDef, BoardProps } from './types';
import { K, RANK1, refuse, type Story } from './say';
import { tr } from '../i18n';
import { isDeal } from './three';
import { Pin, usePieces } from '../three/host';
import type { At, Piece } from '../three/pieces';
import { CARD_H, CARD_W } from '../three/cards';
import { ActBtn } from './common';
import { sfx } from '../audio';
import { on, pref } from '../khaas/core';
import { mmss, useClock, vegas } from '../khaas/solo';
import { settings, toast } from '../store';
import { SUIT_PATH } from '../art/suits';
import { suitOf } from '../../../shared/src/cards';
import type { SolitaireView, SolLoc, SolLegalMove, SolitaireAction } from '../../../shared/src/games/solitaire';
import type { TableView } from '../../../shared/src/protocol';

const g = (t: TableView) => t.g as SolitaireView;
const sameLoc = (a: SolLoc, b: SolLoc) => a.k === b.k && (a.k === 'waste' || (a as { i: number }).i === (b as { i: number }).i);
const locId = (l: SolLoc) => (l.k === 'waste' ? 'waste' : `${l.k}${l.i}`);
const cardsUp = (v: SolitaireView) => v.foundations.reduce((n, p) => n + p.length, 0);
/** the give-up question, asked from the buttons under the table */
const askGiveUp = signal(false);
/** the last hint in words */
const tip = signal<Story['text']>(null);

/** A picked-up source: where it is and how many cards go with it. */
interface Pick { from: SolLoc; count: number }

/* ------------------------------------------------------------------ moves */

/** Legal moves for this source. */
const movesFor = (v: SolitaireView, p: Pick) => v.legal.filter((m) => sameLoc(m.from, p.from) && m.count === p.count);

/** why a card (or a run) has nowhere to go, in words */
function noPlace(c: number): Story['text'] {
  const rk = c % 13 + 2, red = suitOf(c) % 2 === 1; const up = rk === 14 ? null : rk === 13 ? 'K' : RANK1[rk + 1]; const below = rk === 14 ? null : rk === 2 ? 'A' : RANK1[rk - 1];
  if (rk === 13) return tr(<><K c={c} /> goes only into an empty column, or up after its Queen</>, <><K c={c} /> sirf khaali jagah pe jaata hai, ya apni Q ke baad upar</>);
  const col = red ? tr('black', 'kaale') : tr('red', 'laal'); return rk === 14 ? tr(<><K c={c} /> goes up to the Ace places</>, <><K c={c} /> upar A ki jagah pe jaata hai</>) : tr(<><K c={c} /> needs a {col} {up}, or its own {below} on top</>, <><K c={c} /> ko {col} {up} chahiye, ya upar apna {below}</>);
}
/** The best place for a picked card: a foundation first, then a move that turns a card over. */
function bestMove(v: SolitaireView, p: Pick): SolLegalMove | null {
  const ms = movesFor(v, p);
  if (!ms.length) return null;
  const h = v.hint && v.hint.t === 'move' ? v.hint : null;
  const score = (m: SolLegalMove) => {
    let s = 0;
    if (h && sameLoc(h.from, m.from) && sameLoc(h.to, m.to) && (h.count ?? 1) === m.count) s += 200;
    if (m.to.k === 'found') s += 100;
    if (m.from.k === 'tab') {
      const pile = v.tableau[m.from.i];
      const upN = pile.cards.length - pile.down;
      if (m.count === upN && pile.down > 0) s += 50;
      if (m.count === upN && pile.down === 0 && m.to.k === 'tab' && v.tableau[m.to.i].cards.length === 0) s -= 150; // a King hopping between empty piles
    }
    if (m.from.k === 'waste' && m.to.k === 'tab') s += 30;
    if (m.to.k === 'tab') s += v.tableau[m.to.i].cards.length ? 20 : 8;
    if (m.from.k === 'found') s -= 40;
    return s;
  };
  return ms.reduce((a, b) => (score(b) > score(a) ? b : a));
}

/* ------------------------------------------------------------------ the table */

const selS = signal<Pick | null>(null), hintS = signal<SolitaireAction | null>(null), finishS = signal(false);
/** where the piles lie: on a wide table the pack stands at the left and the aces at the right, on a phone both lie above the piles */
function places(tall: boolean, left = false, low = false) {
  const L = right(tall, low); if (!left) return L; const f = <T extends { x: number; z: number }>(q: T): T => ({ ...q, x: -q.x });
  return { ...L, col: (i: number) => L.col(i), stock: f(L.stock), waste: (i: number) => f(L.waste(i)), found: (i: number) => f(L.found(i)) };
}
function right(tall: boolean, low = false) {
  const s = tall ? .755 : .84; const w = CARD_W * s, h = CARD_H * s; const p = tall ? .2335 : .292;
  return tall
    ? { s, w, h, col: (i: number) => ({ x: (i - 3) * p, z: -.84 }), end: 1.30, stock: { x: -3 * p, z: -1.21 }, waste: (i: number) => ({ x: -2 * p + i * .058, z: -1.21 }), found: (f: number) => ({ x: f * p, z: -1.21 }) }
    : { s, w, h, col: (i: number) => ({ x: (i - 3) * p, z: -.565 }), end: .70, stock: { x: -1.235, z: -.565 }, waste: (i: number) => ({ x: -1.235, z: -.145 + i * .085 }), found: (f: number) => ({ x: 1.235, z: -.565 + f * (low ? .305 : .372) }) };
}

function Scene({ t, act, geo }: BoardProps) {
  const v = g(t); const L = places(geo.tall, on('solitaire', 'left'), geo.low); const can = new Set(on('solitaire', 'can') && !v.over ? v.legal.filter((m) => m.from.k !== 'found' && !(m.from.k === 'tab' && m.to.k === 'tab' && !v.tableau[m.to.i].cards.length && m.count === v.tableau[m.from.i].cards.length)).map((m) => `${locId(m.from)}-${m.count - 1}`) : []); const live = !v.over && v.phase === 'play' && t.turn === t.you; const sel = selS.value, hint = hintS.value, finishing = finishS.value; const deal = isDeal(t); const e = t.ev;
  useEffect(() => { selS.value = null; hintS.value = null; tip.value = null; }, [t.seq]); useEffect(() => { finishS.value = false; }, [t.id]);
  // auto finish: send one card up per view until none is left
  useEffect(() => { if (!finishing) return; if (!live || !v.can.auto) { if (v.over || !v.can.auto) finishS.value = false; return; } const id = setTimeout(() => act({ t: 'auto' }), 140); return () => clearTimeout(id); }, [finishing, t.seq, live]);
  const send = (m: SolLegalMove) => { selS.value = null; act({ t: 'move', from: m.from, to: m.to, count: m.count }); };
  const tapPick = (p: Pick) => {
    if (!live) return; if (sel && !sameLoc(sel.from, p.from)) { const to = movesFor(v, sel).find((m) => sameLoc(m.to, p.from)); if (to) { send(to); return; } }
    const same = sel && sameLoc(sel.from, p.from) && sel.count === p.count; const best = bestMove(v, p); if (!best) { selS.value = null; sfx.error(); const pile = p.from.k === 'waste' ? v.waste : p.from.k === 'tab' ? v.tableau[p.from.i].cards : v.foundations[p.from.i]; const c = pile[pile.length - p.count]; if (c >= 0) refuse(noPlace(c)); return; } if (settings.value.oneTap || same) { send(best); return; } sfx.click(); selS.value = p;
  };
  const tapPile = (to: SolLoc) => { if (!live || !sel) { selS.value = null; return; } const m = movesFor(v, sel).find((x) => sameLoc(x.to, to)); if (m) send(m); else selS.value = null; };
  const draw = () => { if (!live) return; selS.value = null; if (!v.can.draw) { sfx.error(); return; } act({ t: 'draw' }); };
  const targets = new Set<string>(); if (sel) for (const m of movesFor(v, sel)) targets.add(locId(m.to)); let from: Pick | null = sel; let stockLit = false; if (hint?.t === 'move') { from = { from: hint.from, count: hint.count ?? 1 }; targets.add(locId(hint.to)); } else if (hint?.t === 'draw') stockLit = true;
  const P: Piece[] = []; const locOf = new Map<string, { loc: SolLoc; count: number }>(); const flat = (x: number, z: number, y: number, up = true): At => ({ on: 'table', x, z, y, s: L.s, up });
  const zone = (loc: SolLoc | null, k: string, x: number, z: number, d = L.h, tap?: () => void) => { if (loc) locOf.set(k, { loc, count: 0 }); P.push({ t: 'zone', k, at: { on: 'table', x, z, y: 0 }, w: L.w, d, tap: tap ?? (loc ? () => tapPile(loc) : undefined) }); };
  const card = (c: number, x: number, z: number, y: number, loc: SolLoc, fromTop: number, o: { from?: At; pick?: boolean; delay?: number; last?: boolean } = {}) => {
    const k = `s${c}`; const held = !!from && sameLoc(from.from, loc) && fromTop < from.count; const aim = o.last && targets.has(locId(loc)); locOf.set(k, { loc, count: fromTop + 1 });
    P.push({ t: 'card', k, c, at: flat(x, z, y + (held ? .035 : 0)), from: o.from, delay: o.delay, dur: .32, arc: .09, glow: held ? 1 : aim ? .8 : can.has(`${locId(loc)}-${fromTop}`) ? .8 : 0, gc: aim ? '#8fe36a' : undefined, tap: o.pick ? () => tapPick({ from: loc, count: fromTop + 1 }) : () => tapPile(loc), drag: !!o.pick && live });
  };
  // the pack
  const S = L.stock; const deck = (y = .02): At => flat(S.x, S.z, y, false); const layers = Math.ceil(v.stock / 3);
  for (let i = 0; i < layers; i++) P.push({ t: 'card', k: `st${i}`, c: -1, at: { ...deck(.002 + i * .0040), yaw: ((i * 37) % 5 - 2) * .5 } as At, dur: .2, glow: stockLit && i === layers - 1 ? 1 : 0, tap: draw, exit: null });
  zone(null, 'zstock', S.x, S.z, L.h, draw);
  // cards turned over from it
  v.waste.forEach((c, i, l) => { const q = L.waste(i); card(c, q.x, q.z, .004 + i * .004, { k: 'waste' }, l.length - 1 - i, { from: deck(.05), pick: i === l.length - 1, last: i === l.length - 1, delay: e.k === 'draw' ? i * .06 : 0 }); });
  // the aces
  for (let f = 0; f < 4; f++) { const q = L.found(f); const loc: SolLoc = { k: 'found', i: f }; const pile = v.foundations[f]; zone(loc, `zf${f}`, q.x, q.z); if (targets.has(locId(loc)) && !pile.length) P.push({ t: 'mark', k: `mf${f}`, color: '#8fe36a', r: .13, hot: true, at: { on: 'table', x: q.x, z: q.z }, exit: null }); pile.forEach((c, i) => { if (i < pile.length - 3) return; card(c, q.x, q.z, .002 + i * .0032, loc, pile.length - 1 - i, { pick: i === pile.length - 1, last: i === pile.length - 1 }); }); }
  // the seven piles
  let nth = 0;
  v.tableau.forEach((p, i) => {
    const q = L.col(i); const loc: SolLoc = { k: 'tab', i }; const nUp = p.cards.length - p.down; let od = L.h * .13, ou = L.h * .28; const need = p.down * od + Math.max(0, nUp - 1) * ou, room = L.end - q.z - L.h * .5; if (need > room && need > 0) { od *= room / need; ou *= room / need; }
    zone(loc, `zt${i}`, q.x, q.z, L.h); if (targets.has(locId(loc)) && !p.cards.length) P.push({ t: 'mark', k: `mt${i}`, color: '#8fe36a', r: .13, hot: true, at: { on: 'table', x: q.x, z: q.z }, exit: null }); let z = q.z;
    p.cards.forEach((c, j) => { const y = .002 + j * .0036, delay = deal ? nth++ * .04 : 0; if (c < 0) { P.push({ t: 'card', k: `d${i}-${j}`, c: -1, at: flat(q.x, z, y, false), from: deal ? deck(.1) : undefined, delay, dur: .32, exit: null, tap: () => tapPile(loc) }); z += od; } else { const ft = p.cards.length - 1 - j; card(c, q.x, z, y, loc, ft, { from: deal ? deck(.1) : e.k === 'move' && e.flipped === c ? flat(q.x, z, y, false) : undefined, delay: deal ? delay : e.k === 'move' && e.flipped === c ? .16 : 0, pick: true, last: !ft }); z += ou; } });
  });
  const keysFrom = (p: Piece) => { const o = locOf.get(p.k); if (!o || o.loc.k !== 'tab') return [p.k]; const pile = v.tableau[o.loc.i].cards; return pile.slice(pile.length - o.count).map((c) => `s${c}`); };
  usePieces(P, {
    dragKeys: keysFrom, dragHeight: geo.tall ? geo.W * .24 : geo.H * .23, onEmpty: () => { selS.value = null; },
    onDrop: (d) => { const src = locOf.get(d.piece.k), to = d.target ? locOf.get(d.target.k) : null; if (!src || !live) return; const m = to ? movesFor(v, { from: src.loc, count: src.count }).find((x) => sameLoc(x.to, to.loc)) : undefined; if (m) send(m); else if (to && !sameLoc(to.loc, src.loc)) { sfx.error(); const pile = src.loc.k === 'waste' ? v.waste : src.loc.k === 'tab' ? v.tableau[src.loc.i].cards : v.foundations[src.loc.i]; const c = pile[pile.length - src.count]; if (c >= 0) refuse(noPlace(c)); } },
  });
  const cost = v.drawCount === 1 && v.recycles >= 1;
  return (
    <>
      {v.stock > 0 && !deal && <Pin at={{ on: 'table', x: S.x, z: S.z }} ay={.5} dy={geo.tall ? 18 : geo.low ? 16 : 30} class="tiny-note"><b>{v.stock}</b></Pin>}
      {!v.stock && <Pin at={{ on: 'table', x: S.x, z: S.z }} ay={.5} class="sol-turn"><b>{v.wasteCount ? tr('Turn over', 'Palto') : tr('Empty', 'Khaali')}</b>{v.wasteCount > 0 && cost && <small>{tr('−100 points', '−100 point')}</small>}</Pin>}
      {askGiveUp.value && live && (
        <div class="mid-panel board verdict ask-panel" role="dialog" aria-label={tr('Give up this game?', 'Yeh game chhodna hai?')}>
          <div class="rs-title">{tr('Give up this game?', 'Yeh game chhodna hai?')}</div>
          <p>{tr(`It ends now with ${v.score} points and ${cardsUp(v)} of 52 cards up. Only a solved game pays coins.`, `Yahin khatam: ${v.score} point, 52 mein se ${cardsUp(v)} patte upar. Coin sirf poora game solve karne pe milte hain.`)}</p>
          <div class="act-row"><button class="btn act glass" onClick={() => { sfx.click(); askGiveUp.value = false; }}>{tr('Keep playing', 'Khelte raho')}</button><button class="btn act red" onClick={() => { sfx.click(); askGiveUp.value = false; act({ t: 'resign' }); }}>{tr('Give up', 'Chhod do')}</button></div>
        </div>
      )}
      {v.foundations.map((p, f) => (p.length ? null : <Pin at={{ on: 'table', ...L.found(f) }} ay={.5} class="sol-ace" key={`a${f}`}><svg viewBox="0 0 100 100" width={geo.tall ? 26 : 40} height={geo.tall ? 26 : 40} aria-label={`Ace pile ${f + 1}`}><path d={SUIT_PATH[f]} /></svg></Pin>))}
    </>
  );
}

/* ------------------------------------------------------------------ buttons */

function Dock({ t, act }: BoardProps) {
  const v = g(t); const live = !v.over && v.phase === 'play' && t.turn === t.you; const finishing = finishS.value; const ms = useClock(t); const vg = pref<string>('solitaire', 'count', 'pts') === 'vegas' ? vegas(v) : null; const left = v.maxActions - v.actions;
  useEffect(() => () => { askGiveUp.value = false; }, []); if (v.over || askGiveUp.value) return null;
  const onHint = () => { if (!live) return; if (!v.hint) { toast(tr('No helpful move is left. You can take moves back, or give up and start a new game.', 'Ab koi kaam ki chaal nahi bachi. Chaal wapas le sakte ho, ya naya game shuru karo.'), 'info'); return; } sfx.pop(); selS.value = null; hintS.value = v.hint; const h = v.hint; if (h.t === 'draw') tip.value = v.stock ? tr('Turn over a new card from the pack', 'Gaddi se naya patta kholo') : tr('Turn the open cards back into the pack', 'Khule patte palat ke phir gaddi banao'); else if (h.t === 'move') { const pile = h.from.k === 'waste' ? v.waste : h.from.k === 'tab' ? v.tableau[h.from.i].cards : v.foundations[h.from.i]; const c = pile[pile.length - (h.count ?? 1)]; const on = h.to.k === 'tab' ? v.tableau[h.to.i].cards.at(-1) : undefined; tip.value = h.to.k === 'found' ? tr(<>Send <K c={c} /> up</>, <><K c={c} /> ko upar bhejo</>) : on === undefined ? tr(<>Put <K c={c} /> in the empty column</>, <><K c={c} /> ko khaali jagah pe rakho</>) : tr(<>Put <K c={c} /> on <K c={on} /></>, <><K c={c} /> ko <K c={on} /> pe rakho</>); } };
  return (
    <>
      <div class="sol-bar">
        <div class="sol-stats">{vg === null ? <span>{tr('Points', 'Point')}<b>{v.score}</b></span> : <span>Vegas<b class={vg >= 0 ? 'plus' : 'minus'}>{vg >= 0 ? `+${vg}` : `−${-vg}`}</b></span>}{on('solitaire', 'time') && <span>{tr('Time', 'Time')}<b>{mmss(ms)}</b></span>}<span>{tr('Moves', 'Chaal')}<b>{v.moves}</b></span><span>{tr('Up', 'Upar')}<b>{cardsUp(v)}/52</b></span>{left <= 300 && <span>{tr('Left', 'Baaki')}<b>{left}</b></span>}</div>
        <ActBtn kind="glass" disabled={!live || !v.can.undo || finishing} onClick={() => act({ t: 'undo' })}>{tr('Undo', 'Wapas')}</ActBtn>
        <ActBtn kind="glass" disabled={!live || finishing} onClick={onHint}>{tr('Hint', 'Madad')}</ActBtn>
        {v.can.autoFinish ? <ActBtn kind="gold" disabled={!live || finishing} onClick={() => { selS.value = null; finishS.value = true; }}>{finishing ? tr('Finishing', 'Ho raha hai') : tr('Finish', 'Poora karo')}</ActBtn> : <ActBtn kind="green" disabled={!live || !v.can.auto} onClick={() => act({ t: 'auto' })}>{tr('Send up', 'Upar bhejo')}</ActBtn>}
        <ActBtn kind="red" disabled={!live || finishing} onClick={() => { askGiveUp.value = true; }}>{tr('Give up', 'Chhodo')}</ActBtn>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ score sheet */

function Score({ t }: { t: TableView }) {
  const v = g(t);
  const rows: [string, string | number][] = [
    [tr('Kind', 'Kism'), tr(`Draw ${v.drawCount}`, `Draw ${v.drawCount}`)],
    [tr('Points', 'Point'), v.score],
    [tr('Moves', 'Chaal'), v.moves],
    [tr('Cards sent up', 'Upar gaye patte'), tr(`${cardsUp(v)} of 52`, `52 mein ${cardsUp(v)}`)],
    [tr('Times the pack was turned', 'Gaddi kitni baar palti'), v.recycles],
    [tr('Moves left', 'Baaki chaal'), v.maxActions - v.actions],
  ];
  return (
    <div class="score-scroll">
      <table class="score"><tbody>{rows.map(([a, b]) => <tr><td>{a}</td><td><b>{b}</b></td></tr>)}</tbody></table>
      <div class="sol-sum">
        {v.foundations.map((p, i) => (
          <div><svg viewBox="0 0 100 100" width="18" height="18" class={p.length && suitOf(p[0]) % 2 ? 'red' : ''} aria-hidden="true"><path d={SUIT_PATH[p.length ? suitOf(p[0]) : i]} /></svg><b>{p.length}</b></div>
        ))}
      </div>
      <p class="muted small">{tr(`+10 for each card sent up, +5 from the pack to a column, +5 for each card turned face up, −15 for a card taken back down${v.drawCount === 1 ? ', −100 each time the pack is turned after the first' : ''}. Never below 0.`, `Har patta upar bhejne ka +10, gaddi se column mein +5, naya patta khulne ka +5, upar se wapas laane ka −15${v.drawCount === 1 ? ', pehli baar ke baad gaddi paltne ka −100' : ''}. 0 se neeche kabhi nahi.`)}</p>
    </div>
  );
}

export const solitaireBoard: BoardDef = {
  Scene, Dock, Score,
  solo: true, story: () => null,
  hint: (t) => {
    const v = g(t); if (tip.value) return tip.value; if (v.can.autoFinish) return tr('Every card is open: press Finish', 'Saare patte khul gaye: Poora karo dabao');
    if (!v.legal.length && v.stock + v.wasteCount === 0) return tr('No moves are left', 'Ab koi chaal nahi bachi');
    return v.moves === 0 ? tr('Put cards in falling order, red on black. Tap Hint if you are stuck', 'Bade pe chhota rakho, laal pe kaala. Atko toh Madad dabao') : null;
  },
  sound: (t) => { const e = t.ev; if (e.k === 'move') { if ((e.to as SolLoc | undefined)?.k === 'found') sfx.pop(); else sfx.card(); } else if (e.k === 'draw') sfx.deal(); else if (e.k === 'recycle' || e.k === 'turn' || e.k === 'start') sfx.shuffle(); },
  resultLine: (t) => { const v = g(t); return v.won ? tr(`Solved in ${v.moves} moves with ${v.score} points`, `${v.moves} chaal mein poora, ${v.score} point`) : tr(`${cardsUp(v)} of 52 cards went up, ${v.score} points in ${v.moves} moves`, `52 mein se ${cardsUp(v)} patte upar gaye, ${v.moves} chaal mein ${v.score} point`); },
  rules: () => ({
    title: tr('How to play Solitaire', 'Solitaire kaise khelte hain'),
    lines: tr([
      'Goal: Send all 52 cards up to the four Ace places. Each is built in one suit, from Ace up to King.',
      'The columns: Put cards in falling order with colours taking turns, for example a red 9 on a black 10. A whole run of open cards can move together.',
      'Empty column: Only a King, or a run that starts with a King, may go there.',
      'The pack: Tap it to turn over one card (Draw 1) or three (Draw 3). Only the top open card can be used.',
      'Turning the pack: When it is empty, tap to turn the open cards back. In Draw 1 the first time is free and later each time costs 100 points; in Draw 3 it is always free.',
      'Points: +10 for each card sent up, +5 for a card from the pack to a column, +5 for each card turned face up, −15 for a card taken back down. Never below 0.',
      'Moving: Tap a card to see its places, tap again to send it to the best one, or drag it.',
      'Help: Hint shows a good move. Send up moves a safe card up. Finish plays out the rest once every card is open.',
      'Undo: Takes back your last move for 2 points, as often as you like.',
      'The end: A game ends after 2000 moves or when you give up. Only a solved game pays coins.',
    ], [
      'Maqsad: Saare 52 patte upar ki chaar jagah pe bhejo. Har jagah ek hi color, A se K tak.',
      'Column: Patte ghat-te kram mein rakho, laal pe kaala aur kaale pe laal. Jaise kaale 10 pe laal 9. Khule patton ki poori kataar saath chal sakti hai.',
      'Khaali column: Wahan sirf K, ya K se shuru hone wali kataar jaati hai.',
      'Gaddi: Chhuo toh ek patta (Draw 1) ya teen (Draw 3) khulte hain. Sirf sabse upar wala khula patta kaam aata hai.',
      'Gaddi paltna: Khaali ho jaaye toh chhu ke khule patte wapas palto. Draw 1 mein pehli baar free, phir har baar 100 point; Draw 3 mein hamesha free.',
      'Point: Upar bheja +10, gaddi se column mein +5, naya patta khula +5, upar se wapas laaye −15. 0 se neeche nahi.',
      'Chalana: Patta chhuo toh uski jagah chamkegi, phir chhuo toh sabse acchi jagah pe jaayega. Kheench ke bhi rakh sakte ho.',
      'Madad: Madad ek acchi chaal dikhata hai. Upar bhejo ek surakshit patta upar bhejta hai. Saare patte khul jaayein toh Poora karo baaki khud khel deta hai.',
      'Wapas: Pichhli chaal wapas lo, 2 point mein, jitni baar chaho.',
      'Khatam: 2000 chaal ke baad ya chhodne pe. Coin sirf poora solve karne pe.',
    ]),
  }),
};
