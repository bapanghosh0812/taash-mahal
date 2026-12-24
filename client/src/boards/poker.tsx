import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { BoardDef, BoardProps } from './types';
import { Amt, list, nameOf, ne, nm, vb, type Story } from './say';
import { Ladder, pkSay, pkWhy } from './hands';
import { Flag, useLate } from './trick';
import { tr } from '../i18n';
import { fromDeck, heldCards, isDeal, layHand } from './three';
import { Pin, usePieces } from '../three/host';
import type { Piece } from '../three/pieces';
import { ActBtn, Lbl } from './common';
import { sfx } from '../audio';
import { on, pct } from '../khaas/core';
import { EarlyRow, chips } from '../khaas/bets';
import { fmt, short } from '../ui/bits';
import { rankOf, suitOf, RANK_LABEL } from '../../../shared/src/cards';
import { evaluateBest, preflopScore } from '../../../shared/src/games/poker';
import type { PokerShowdown, PokerView } from '../../../shared/src/games/poker';
import type { TableView } from '../../../shared/src/protocol';

const g = (t: TableView) => t.g as PokerView;

const ended = (v: PokerView) => v.phase === 'handEnd' || v.phase === 'over';
/* ---------- history (score sheet, result line) ---------- */

const HISTORY = new Map<string, Map<number, PokerShowdown>>();
function track(t: TableView) {
  const sd = g(t)?.lastShowdown;
  if (!sd) return;
  let m = HISTORY.get(t.id);
  if (!m) { m = new Map(); HISTORY.set(t.id, m); if (HISTORY.size > 6) HISTORY.delete(HISTORY.keys().next().value!); }
  m.set(sd.hand, sd);
}
const startStack = (v: PokerView) => Math.round((v.seats.reduce((a, p) => a + p.chips, 0) + v.pot) / Math.max(1, v.seats.length));

/** Main winner of a finished hand (biggest share), for chips flying to an avatar. */
function mainWinner(sd: PokerShowdown): number {
  let best = -1;
  sd.won.forEach((w, j) => { if (w > 0 && (best < 0 || w > sd.won[best])) best = j; });
  return best >= 0 ? best : sd.pots[0]?.winners[0] ?? -1;
}

const seven = (sd: PokerShowdown, seat: number): number[] | null => { const x = sd.shown.find((q) => q.seat === seat); return x ? [...x.cards, ...sd.board] : null; };
/** who won the hand and why */
function wonStory(t: TableView, sd: PokerShowdown): Story {
  const w = mainWinner(sd); const top = sd.pots[0]; const gains = sd.won.flatMap((n, seat) => (n > 0 ? [{ seat, good: true, text: `+${fmt(n)}` }] : [])); const split = !sd.byFold && top && top.winners.length > 1;
  const text = split ? tr(<>{list(top.winners.map((x, i) => (i ? nm(t, x) : nameOf(t, x))))} share <Amt n={top.amount} /></>, <>{list(top.winners.map((x, i) => (i ? nm(t, x) : nameOf(t, x))))} mein <Amt n={top.amount} /> bantega</>) : tr(<>{nameOf(t, w)} {vb(t, w, 'win', 'wins')} the pot: <Amt n={sd.won[w]} /></>, <>Pot {w === t.you ? 'tumhara' : `${nameOf(t, w)} ka`}: <Amt n={sd.won[w]} /></>);
  let why = tr('Everyone else folded, so no cards are shown', 'Baaki sab ne chhod diya, isliye patte dikhane nahi padte'); const W = seven(sd, w);
  if (!sd.byFold && W) { const others = sd.shown.filter((x) => x.seat !== w); const best = others.length ? others.reduce((a, b) => (evaluateBest([...b.cards, ...sd.board]).score > evaluateBest([...a.cards, ...sd.board]).score ? b : a)) : null; why = best ? pkWhy(W, [...best.cards, ...sd.board]) : pkSay(W); }
  return { seat: w, tone: sd.won[t.you] > 0 ? 'win' : 'bad', text, why, gains };
}

function story(t: TableView): Story | null {
  const v = g(t), e = t.ev; const s = typeof e.seat === 'number' ? e.seat : -1; const who = s >= 0 ? nameOf(t, s) : ''; const bet = Number(e.bet ?? 0), put = Number(e.put ?? 0); const paid = put > 0 ? [{ seat: s, good: false, text: `−${fmt(put)}` }] : undefined;
  const sd = ended(v) && v.lastShowdown && v.lastShowdown.hand === v.hand ? v.lastShowdown : null; const end = sd ? wonStory(t, sd) : undefined; const pot = tr(<>Pot is now <Amt n={v.pot} /></>, <>Ab pot <Amt n={v.pot} /></>); const left = v.seats.filter((p) => p.inHand && !p.folded).length;
  switch (e.k) {
    case 'start': case 'deal': return { text: tr(`Hand ${v.hand}: 2 cards each`, `Hand ${v.hand}: sabko 2 patte`), why: tr(`Two players must put in first: ${fmt(v.smallBlind)} and ${fmt(v.bigBlind)} (the blinds)`, `Do logon ko pehle daalna padta hai: ${fmt(v.smallBlind)} aur ${fmt(v.bigBlind)} (blinds)`) };
    case 'fold': return { seat: s, text: tr(`${who} gave up the hand`, `${ne(t, s)} patte chhod diye`), why: end ? undefined : tr(`${left} still in`, `Ab ${left} log bache`), then: end };
    case 'check': return { seat: s, text: tr(`${who} checked`, `${ne(t, s)} check kiya`), why: tr('Stays in without paying', 'Bina kuch daale khel mein') };
    case 'call': return { seat: s, text: tr(<>{who} called: <Amt n={put} /></>, <>{ne(t, s)} barabar <Amt n={put} /> daale</>), why: pot, gains: paid, then: end };
    case 'bet': return { seat: s, tone: 'ask', text: tr(<>{who} bet <Amt n={bet} /></>, <>{ne(t, s)} <Amt n={bet} /> lagaye</>), why: tr('The others must match it, raise it or fold', 'Baaki log utna hi daalein, badhayein ya chhodein'), gains: paid };
    case 'raise': return { seat: s, tone: 'ask', text: tr(<>{who} raised to <Amt n={bet} /></>, <>{ne(t, s)} badha ke <Amt n={bet} /> kiya</>), why: tr('The others must match it, raise it or fold', 'Baaki log utna hi daalein, badhayein ya chhodein'), gains: paid };
    case 'allin': return { seat: s, tone: 'ask', text: tr(`${who} ${vb(t, s, 'are', 'is')} all in!`, `${ne(t, s)} saare chips laga diye!`), why: tr(`${fmt(bet)} in this round. ${vb(t, s, 'You', 'They')} can bet no more in this hand`, `Is round mein ${fmt(bet)}. Is hand mein ab aur nahi daal sakte`), gains: paid, then: end };
    case 'board': { const n = v.board.length; return { text: e.street === 'flop' ? tr('The flop: 3 cards for everyone to use', 'Flop: 3 patte jo sabke kaam aayenge') : e.street === 'turn' ? tr('The turn: the 4th shared card', 'Turn: chautha saanjha patta') : tr('The river: the last shared card', 'River: aakhri saanjha patta'), why: v.hole.length === 2 && !v.seats[t.you]?.folded ? tr(`You have now: ${pkSay([...v.hole, ...v.board])}`, `Ab tumhare paas: ${pkSay([...v.hole, ...v.board])}`) : tr(`${5 - n} more to come`, `${5 - n} aur aayenge`) }; }
    case 'showdown': return end ? { text: tr('Showdown: the hands are turned up', 'Showdown: sabke patte khule'), why: tr('Best five of seven cards wins', '7 mein se sabse acche 5 patte jeetenge'), then: end } : null;
    default: return null;
  }
}

/* ---------- strength of your own cards ---------- */

function strength(v: PokerView): { name: string; note: string } | null {
  if (v.hole.length !== 2) return null;
  if (v.board.length < 3) {
    const [a, b] = [...v.hole].sort((x, y) => rankOf(y) - rankOf(x)); const ra = rankOf(a), rb = rankOf(b); const L = (r: number) => RANK_LABEL[r]; const sc = preflopScore(v.hole);
    return { name: ra === rb ? tr(`Pair of ${L(ra)}`, `${L(ra)} ki jodi`) : `${L(ra)}-${L(rb)}${suitOf(a) === suitOf(b) ? tr(', one suit', ', ek color') : ''}`, note: sc >= 12 ? tr('a great start', 'zabardast shuruaat') : sc >= 9 ? tr('a strong start', 'tagdi shuruaat') : sc >= 7 ? tr('playable', 'khel sakte ho') : sc >= 5 ? tr('so-so', 'theek theek') : tr('a weak start', 'kamzor shuruaat') };
  }
  const all = [...v.hole, ...v.board]; const me = evaluateBest(all), bd = evaluateBest(v.board);
  let note = me.score === bd.score ? tr('only the shared cards', 'sirf saanjhe patton se') : me.cat >= 6 ? tr('very strong', 'bahut tagda') : me.cat >= 3 ? tr('strong', 'tagda') : me.cat === 2 ? tr('good', 'accha') : me.cat === 1 ? tr('fair', 'theek') : tr('weak', 'kamzor');
  if (v.board.length < 5) { const draw = [0, 1, 2, 3].some((su) => all.filter((c) => suitOf(c) === su).length === 4 && v.hole.some((c) => suitOf(c) === su)); if (me.cat < 5 && draw) note += tr(', one card from a flush', ', flush se ek patta door'); }
  return { name: pkSay(all), note };
}

/* ---------- the table ---------- */

const BX = .325; // from one board card to the next

function Scene({ t, rel, geo }: BoardProps) {
  const v = g(t); track(t); const P: Piece[] = []; const n = v.seats.length; const deal = isDeal(t); const done = ended(v); const sd = done && v.lastShowdown && v.lastShowdown.hand === v.hand ? v.lastShowdown : null; const order = (s: number) => (rel(s) + n - 1) % n; const best = new Set<number>();
  if (sd && !sd.byFold) { const w = sd.pots[0]?.winners[0]; sd.shown.find((x) => x.seat === w)?.best.forEach((c) => best.add(c)); }
  const big = geo.phone && geo.tall; const cs = big ? 1.34 : geo.phone ? 1.36 : geo.tall ? 1.06 : 1.02, bz = big ? -.04 : geo.tall ? -.36 : -.06;
  v.board.forEach((c, i) => P.push({ t: 'card', k: `pk${v.hand}-b${i}`, c, at: { on: 'table', x: (i - 2) * BX * (big ? 1.09 : geo.phone ? 1.12 : geo.tall ? .92 : 1), z: bz, s: cs, up: true, prop: 5 }, from: fromDeck(), delay: t.ev.k === 'board' && v.board.length === 3 ? i * .11 : 0, glow: sd && best.has(c) ? 1 : 0, dim: sd && !sd.byFold && !best.has(c) ? .45 : 0, exit: fromDeck(), dur: .45 }));
  const bet = (s: number) => geo.spot(rel(s), rel(s) === 0 ? .62 : .56);
  for (let s = 0; s < n; s++) {
    const p = v.seats[s]; if (!p?.inHand) continue; const r = rel(s); const shown = sd?.shown.find((x) => x.seat === s) ?? (done ? v.open.find((x) => x.seat === s) : undefined); const at = geo.spot(r, .80);
    if (r !== 0 && shown) shown.cards.forEach((c, i) => P.push({ t: 'card', k: `pk${v.hand}-h${s}-${i}`, c, at: { on: 'table', x: at.x + (i - .5) * .22, z: at.z + .03, y: i * .004, yaw: (i - .5) * 8, s: .92 * cs, up: true, prop: 7 }, glow: best.has(c) ? 1 : 0, dim: best.has(c) || !best.size ? 0 : .35, exit: fromDeck(), dur: .5, delay: i * .08 }));
    else if (r !== 0 && !p.folded) P.push(...heldCards({ seat: s, rel: r, n: 2, key: `pk${v.hand}`, deal: deal ? (i) => (i * n + order(s)) * .08 : undefined }).map((c, i) => ({ ...c, k: `pk${v.hand}-h${s}-${i}`, exit: fromDeck() } as Piece)));
    if (!done && p.bet > 0) { const q = bet(s); P.push({ t: 'chips', k: `bet${v.hand}-${v.street}-${s}-${p.bet}`, amount: p.bet, max: 8, at: { on: 'table', x: q.x + (r === 0 ? .34 : 0), z: q.z }, from: { on: 'seat', seat: r }, exit: { on: 'table', x: 0, z: bz - .36 }, dur: .45 }); }
  }
  if (sd) sd.pots.forEach((p, i) => { const q = geo.spot(rel(p.winners[0]), .58); P.push({ t: 'chips', k: `pot${v.hand}-${i}`, amount: p.amount, max: 14, at: { on: 'table', x: q.x + i * .13, z: q.z }, dur: .85, delay: .5 + i * .2, exit: { on: 'seat', seat: rel(p.winners[0]) } }); });
  else v.pots.filter((p) => p.amount > 0).forEach((p, i, l) => P.push({ t: 'chips', k: `pot${v.hand}-${i}`, amount: p.amount, max: 14, at: { on: 'table', x: (i - (l.length - 1) / 2) * .26, z: bz + (geo.tall ? .52 : -.36) }, dur: .5, delay: .2 }));
  const d = geo.spot(rel(v.dealer), .78); P.push({ t: 'btn', k: 'dealer', label: 'D', at: { on: 'table', x: d.x + (rel(v.dealer) === 0 ? .5 : 0), z: d.z + (rel(v.dealer) === 0 ? 0 : .22) } });
  const me = v.seats[t.you], mine = sd?.shown.find((x) => x.seat === t.you);
  if (v.hole.length) P.push(...layHand({ W: geo.W, H: geo.H, cards: v.hole.map((c, i) => ({ k: `pk${v.hand}-h${t.you}-${i}`, c, dim: me?.folded ? .5 : 0, glow: mine && best.has(c) ? 1 : 0, from: deal ? fromDeck() : undefined, delay: deal ? (i * n + n - 1) * .08 : 0 })) }));
  usePieces(P); const live = v.pots.filter((p) => p.amount > 0); const told = useLate(`${v.hand}-${v.phase}`, !!sd, 900);
  return (
    <>
      {!done && v.pot > 0 && <Pin at={{ on: 'table', x: 0, z: bz + (geo.tall ? -.33 : .19) }} ay={geo.tall ? 1 : 0} dy={geo.tall ? -4 : geo.low ? 4 : 8} class="pot-plate"><small>Pot</small><b>{chips(v, v.pot, false)}</b>{live.length > 1 && <small>{live.length} pots</small>}</Pin>}
      {v.phase === 'deal' && <Pin at={{ on: 'table', x: 0, z: bz }} ay={.5} class="cloth-note"><b>Hand {v.hand}</b><span>{tr(`of ${v.hands}`, `${v.hands} mein se`)}</span></Pin>}
      {t.ev.k === 'allin' && typeof t.ev.seat === 'number' && !done && <Pin at={{ on: 'table', x: 0, z: bz - .1, y: .4 }} class="callout" key={t.seq}><b>All in!</b></Pin>}
      {sd?.shown.map((x) => { if (x.seat === t.you) return null; const q = geo.spot(rel(x.seat), .80); return <Pin key={`s${x.seat}`} at={{ on: 'table', x: q.x, z: q.z }} ay={0} dy={geo.tall ? 26 : 32} class={'tiny-note' + (sd.won[x.seat] > 0 && told ? ' win' : '')}><b>{pkSay([...x.cards, ...sd.board])}</b></Pin>; })}
      {told && sd && sd.pots[0]?.winners.map((x) => { const q = x === t.you ? geo.spot(0, .40) : geo.spot(rel(x), .80); return <Flag key={`w${x}`} at={{ on: 'table', x: q.x, z: q.z, y: .06 }} dy={geo.tall ? -30 : -38}>{sd.byFold ? tr('Wins the pot', 'Pot inka') : tr('Best hand', 'Sabse bada haath')}</Flag>; })}
    </>
  );
}

/* ---------- your cards and moves ---------- */

function Dock({ t, act, myTurn }: BoardProps) {
  const v = g(t);
  const me = v.seats[t.you];
  const [sent, setSent] = useState(false);
  const [amt, setAmt] = useState(v.minRaiseTo);
  const [open, setOpen] = useState(false);
  const roundKey = `${v.hand}-${v.street}-${v.curBet}-${v.minRaiseTo}-${v.maxRaiseTo}`;
  useEffect(() => { setAmt(v.minRaiseTo); setOpen(false); }, [roundKey]);
  useEffect(() => setSent(false), [t.seq]);
  if (!me) return null;
  const send = (a: unknown) => { if (sent) return; setSent(true); act(a); setTimeout(() => setSent(false), 1500); };
  const betting = myTurn && v.phase === 'betting';
  const c = v.can;
  const st = strength(v);
  const lo = v.minRaiseTo, hi = v.maxRaiseTo;
  const raiseTo = Math.max(lo, Math.min(hi, amt || lo));
  const potAfterCall = v.pot + v.toCall;
  const clampTo = (x: number) => Math.max(lo, Math.min(hi, Math.round(x)));
  const presets = c.raise ? [
    { l: 'Min', to: lo },
    { l: tr('Half pot', 'Aadha pot'), to: clampTo(v.curBet + potAfterCall / 2) },
    { l: 'Pot', to: clampTo(v.curBet + potAfterCall) },
    { l: 'All in', to: hi },
  ] : [];
  const step = Math.max(1, v.smallBlind);
  const isBet = v.curBet === 0;
  const callAll = c.call && v.toCall >= me.chips;
  const raiseLabel = raiseTo >= hi ? 'All in' : isBet ? 'Bet' : tr('Raise to', 'Badhao');
  const doRaise = () => send(raiseTo >= hi && c.allin ? { t: 'allin' } : { t: 'raise', to: raiseTo });
  const showRaise = c.raise && open;

  let tag: JSX.Element | null = null;
  if (me.out) tag = <span class="hand-tag">{tr('Out of chips for this match', 'Is match ke chips khatam')}</span>;
  else if (!me.inHand) tag = <span class="hand-tag">{tr('Waiting for the next hand', 'Agle hand ka intezaar')}</span>;
  else if (me.folded) tag = <span class="hand-tag">{tr('You gave up this hand', 'Yeh hand tumne chhod diya')}</span>;
  else if (st) tag = <span class="hand-tag">{tr('You have', 'Tumhare paas')} <b>{st.name}</b>, {st.note}{me.allIn ? ', all in' : ''}</span>;
  return (
    <>
      {betting && showRaise && (
        <div class="dock-panel raise-panel">
          <div class="pre-row">
            {presets.map((p) => <button class={'pre' + (p.to === raiseTo ? ' on' : '')} onClick={() => { sfx.click(); setAmt(p.to); }}><span>{p.l}</span><b>{short(p.to)}</b></button>)}
          </div>
          <div class="slide">
            <button class="pre step" aria-label={tr('Less', 'Kam')} onClick={() => setAmt(clampTo(raiseTo - step * 2))}>−</button>
            <input type="range" min={lo} max={hi} step={step} value={raiseTo} aria-label={tr('Raise amount', 'Kitna badhana hai')} style={{ '--p': `${hi > lo ? (raiseTo - lo) / (hi - lo) * 100 : 100}%` } as JSX.CSSProperties} onInput={(e) => setAmt(clampTo(Number((e.target as HTMLInputElement).value)))} />
            <button class="pre step" aria-label={tr('More', 'Zyada')} onClick={() => setAmt(clampTo(raiseTo + step * 2))}>+</button>
          </div>
        </div>
      )}
      {betting && (
        <div class="act-row">
          <ActBtn kind="red" disabled={sent} onClick={() => send({ t: 'fold' })}><Lbl a="Fold" b={tr('Give up', 'Chhodo')} /></ActBtn>
          {c.check && <ActBtn kind="glass" disabled={sent} onClick={() => send({ t: 'check' })}><Lbl a="Check" b="Free" /></ActBtn>}
          {c.call && <ActBtn kind="green" disabled={sent} onClick={() => send({ t: 'call' })}><Lbl a={callAll ? 'Call all in' : 'Call'} b={on('poker', 'tagodds') && v.toCall > 0 ? tr(`${chips(v, v.toCall, false)}, win ${pct(v.toCall / (v.pot + v.toCall))}`, `${chips(v, v.toCall, false)}, ${pct(v.toCall / (v.pot + v.toCall))} mauka`) : chips(v, v.toCall, false)} /></ActBtn>}
          {c.raise && (!open
            ? <ActBtn kind="gold" disabled={sent} onClick={() => setOpen(true)}><Lbl a={isBet ? 'Bet' : tr('Raise', 'Badhao')} b={tr(`from ${fmt(lo)}`, `${fmt(lo)} se`)} /></ActBtn>
            : <ActBtn kind="gold" disabled={sent} onClick={doRaise}><Lbl a={raiseLabel} b={fmt(raiseTo)} /></ActBtn>)}
          {!c.raise && c.allin && !callAll && <ActBtn kind="gold" disabled={sent} onClick={() => send({ t: 'allin' })}><Lbl a="All in" b={fmt(me.chips)} /></ActBtn>}
        </div>
      )}
      {!myTurn && v.phase === 'betting' && on('poker', 'pre') && me.inHand && !me.folded && !me.allIn && <EarlyRow at={`${v.hand}-${v.street}-${v.curBet}`} items={v.curBet > me.bet ? [['out', 'Fold'], ['call', `Call ${chips(v, Math.min(me.chips, v.curBet - me.bet))}`]] : [['out', tr('Check or fold', 'Check, warna fold')], ['check', 'Check']]} />}
      {tag}
    </>
  );
}

function hint(t: TableView): Story['text'] {
  const v = g(t); if (v.phase !== 'betting') return null; const me = v.seats[t.you];
  if (v.can.check) return v.can.raise ? tr('Check for free, or put in chips', 'Check karo (free), ya chips lagao') : tr('Check for free', 'Check karo, free hai');
  if (v.toCall >= me.chips) return tr(<>Calling <Amt n={v.toCall} /> takes all your chips. Call or fold?</>, <>Barabar karne mein saare chips lagenge. Lagana hai ya chhodna?</>);
  return v.can.raise ? tr(<>Pay <Amt n={v.toCall} /> to stay in, raise, or fold</>, <><Amt n={v.toCall} /> daal ke khel mein raho, badhao, ya chhodo</>) : tr(<>Pay <Amt n={v.toCall} /> to stay in, or fold</>, <><Amt n={v.toCall} /> daal ke khel mein raho, ya chhodo</>);
}

/* ---------- score sheet ---------- */

function Score({ t }: { t: TableView }) {
  const v = g(t);
  track(t);
  const start = startStack(v);
  const order = v.seats.map((_, i) => i).sort((a, b) => (v.seats[b].chips + v.seats[b].bet) - (v.seats[a].chips + v.seats[a].bet));
  const hands = [...(HISTORY.get(t.id)?.values() ?? [])].sort((a, b) => a.hand - b.hand);
  return (
    <div class="score-scroll">
      <table class="score">
        <thead><tr><th>{tr('Player', 'Khiladi')}</th><th>Chips</th><th>{tr('Change', 'Faayda')}</th><th>{tr('Hands won', 'Hand jeete')}</th></tr></thead>
        <tbody>
          {order.map((s) => {
            const p = v.seats[s];
            const d = p.chips - start;
            return (
              <tr class={s === t.you ? 'me' : ''}>
                <td>{nameOf(t, s)}</td>
                <td><b>{fmt(p.chips)}</b></td>
                <td class={d >= 0 ? 'plus' : 'minus'}>{d >= 0 ? '+' : ''}{fmt(d)}</td>
                <td>{hands.filter((h) => h.won[s] > 0).length}{p.out ? tr(', out', ', bahar') : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {hands.length > 0 && (
        <table class="score pk-log">
          <thead><tr><th>Hand</th><th>{tr('Winner', 'Kisne jeeta')}</th><th>{tr('Won', 'Kitna')}</th><th>{tr('With', 'Kaise')}</th></tr></thead>
          <tbody>
            {hands.map((h) => {
              const w = mainWinner(h);
              return (
                <tr>
                  <td>{h.hand}</td>
                  <td>{h.pots.flatMap((p) => p.winners).filter((x, i, a) => a.indexOf(x) === i).map((x) => nameOf(t, x)).join(', ')}</td>
                  <td>{fmt(h.won.reduce((a, b) => a + b, 0))}</td>
                  <td>{h.byFold ? tr('Others folded', 'Baaki ne chhoda') : (() => { const x = seven(h, w); return x ? pkSay(x) : ''; })()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p class="muted small">{tr(`Hand ${v.hand} of ${v.hands}, blinds ${fmt(v.smallBlind)} and ${fmt(v.bigBlind)}. Everyone started with ${fmt(start)} chips.`, `${v.hands} mein se hand ${v.hand}, blinds ${fmt(v.smallBlind)} aur ${fmt(v.bigBlind)}. Sabne ${fmt(start)} chips se shuru kiya.`)}</p>
    </div>
  );
}

export const pokerBoard: BoardDef = {
  Scene, Dock, Score, hint, story,
  nextLabel: (t) => { const v = g(t); return v.hand >= v.hands || v.seats.filter((p) => p.chips > 0).length < 2 ? tr('See the result', 'Result dekho') : tr('Next hand', 'Agla hand'); },
  advise: (t, a) => {
    const st = strength(g(t)), have = st ? st.name : ''; const v = g(t);
    switch (a.t) {
      case 'fold': return { text: tr(`${have} is too weak for this price: fold`, `${have} pe itna lagana theek nahi: chhod do`) };
      case 'check': return { text: tr('Check: it costs nothing', 'Check karo: kuch nahi lagta') };
      case 'call': return { text: tr(`${have} is worth ${fmt(v.toCall)}: call`, `${have} pe ${fmt(v.toCall)} lagana theek hai: call`) };
      case 'raise': case 'bet': return { text: tr(`${have}: raise to ${fmt(a.to ?? a.amount ?? v.minRaiseTo)}`, `${have}: ${fmt(a.to ?? a.amount ?? v.minRaiseTo)} tak badhao`) };
      default: return { text: tr(`${have}: go all in`, `${have}: saare chips lagao`) };
    }
  },
  review: { label: () => tr('Which hand wins', 'Kaun bada'), Panel: ({ t }) => { const v = g(t); return <Ladder kind="pk" mine={v.hole.length === 2 ? evaluateBest([...v.hole, ...v.board]).cat : null} foot={tr('Your best five cards count, out of your 2 and the 5 on the table.', 'Tumhare 2 aur table ke 5 mein se sabse acche 5 patte ginte hain.')} />; } },
  isOut: (t, s) => !!(g(t).seats[s]?.folded || g(t).seats[s]?.out),
  seatNote: (t, s, short) => {
    const p = g(t).seats[s]; if (!p) return null; if (p.out) return <>{tr('Out', 'Bahar')}</>;
    const state = p.folded ? tr('Folded', 'Chhod diya') : p.allIn ? 'All in' : p.last === 'check' ? 'Check' : p.last === 'call' ? 'Call' : p.last === 'bet' ? 'Bet' : p.last === 'raise' ? tr('Raised', 'Badhaya') : short ? '' : p.sb ? 'Small blind' : p.bb ? 'Big blind' : '';
    return <><b>{chips(g(t), p.chips)}</b>{state ? ` ${state}` : ''}</>;
  },
  react: (t, prev, s, rel) => {
    const e = t.ev, v = g(t); const r = typeof e.seat === 'number' ? rel(e.seat) : -1, d = r > 0 ? s.dolls[r] : null; const mid = s.world({ on: 'table', x: 0, z: 0 });
    if (['call', 'bet', 'raise', 'allin', 'fold'].includes(e.k)) { d?.reach(mid, .65); if (e.k === 'fold') d?.cheer(-1); } else if (e.k === 'check') d?.reach(null, .6, 'tap'); else if (isDeal(t) || e.k === 'board') s.dolls.forEach((x) => x?.lookAt(mid));
    if (ended(v) && (!prev || !ended(g(prev))) && v.lastShowdown) { const sd = v.lastShowdown; setTimeout(() => { sd.won.forEach((w, i) => { const q = s.dolls[rel(i)]; if (w > 0) q?.cheer(1); else if (sd.shown.some((x) => x.seat === i)) q?.cheer(-1); }); s.fx.petals(mid, 20); }, 900); }
  },
  sound: (t) => {
    const k = t.ev.k;
    if (k === 'deal' || k === 'start') { sfx.shuffle(); setTimeout(() => sfx.deal(), 250); } else if (k === 'board') sfx.deal(); else if (k === 'fold') sfx.collect(); else if (k === 'check') sfx.tick(); else if (k === 'call' || k === 'bet') sfx.chip(); else if (k === 'raise' || k === 'allin') sfx.chips(); else if (k === 'showdown') sfx.card();
    if (ended(g(t)) && k !== 'end' && k !== 'sync') setTimeout(() => sfx.chips(), 900);
  },
  resultLine: (t) => {
    const v = g(t); track(t); const won = [...(HISTORY.get(t.id)?.values() ?? [])].filter((h) => h.won[t.you] > 0).length; const d = v.seats[t.you].chips - startStack(v); const c = `${d >= 0 ? '+' : '−'}${fmt(Math.abs(d))}`;
    return tr(`You won ${won} of ${v.hand} hands and ended with ${fmt(v.seats[t.you].chips)} chips (${c})`, `${v.hand} mein se ${won} hand tumhare. Aakhir mein ${fmt(v.seats[t.you].chips)} chips (${c})`);
  },
  rules: () => ({
    title: tr("How to play Hold'em", "Hold'em Poker kaise khelte hain"),
    lines: tr([
      'Goal: Win the pot, with the best five cards at the end or by being the last one who has not folded. The most chips after the last hand wins.',
      'Your cards: You get 2 cards that only you see. Five shared cards come on the table: three together (the flop), then one (the turn), then one more (the river).',
      'Your hand: The best five of those seven cards count. The button at the top shows which hand is bigger, with pictures.',
      'Blinds: Each hand two players must put in chips first, the small blind and the big blind. The turn to do so moves round the table.',
      'Betting: There is a round of betting before the flop and after the flop, the turn and the river. On your turn: check if there is nothing to pay, call to match the bet, raise it, or fold and give up the hand.',
      'Raising: A raise must be at least as big as the last bet or raise, and never less than the big blind.',
      'All in: You can always bet all your chips. A smaller all in than a full raise does not let players who already acted raise again. A bet nobody calls goes back.',
      'Side pots: When players are all in for different amounts, you can only win the part you put chips into.',
      'Showdown: After the last bets the hands are turned up and the best one wins. Equal hands share the pot. If everyone else folds, the last player wins without showing.',
      'Out: A player without chips is out.',
      'Time: You have 30 seconds for each move.',
    ], [
      'Maqsad: Pot jeeto, ya toh aakhir mein sabse acche 5 patton se, ya sabke chhodne ke baad akele bach ke. Aakhri hand ke baad sabse zyada chips wala jeetta hai.',
      'Tumhare patte: 2 patte sirf tumhe dikhte hain. 5 saanjhe patte table pe aate hain: pehle teen saath (flop), phir ek (turn), phir ek aur (river).',
      'Tumhara haath: In saat mein se sabse acche paanch ginte hain. Kaun sa haath bada hai, upar wale button mein tasveer ke saath dikhta hai.',
      'Blinds: Har hand mein do logon ko pehle chips daalne padte hain, small blind aur big blind. Yeh baari table pe ghoomti hai.',
      'Chips lagana: Flop se pehle, aur flop, turn aur river ke baad ek ek round. Tumhari baari pe: kuch dena na ho toh check, barabar karo toh call, badhao toh raise, ya fold karke chhod do.',
      'Badhana: Kam se kam utna badhao jitna pichhli baar badha tha, aur big blind se kam kabhi nahi.',
      'All in: Kabhi bhi saare chips laga sakte ho. Poore raise se kam ka all in ho toh jo khel chuke woh phir se nahi badha sakte. Jis bet ko koi barabar na kare woh wapas aati hai.',
      'Side pot: Alag alag chips pe all in ho toh tum sirf utna hi hissa jeet sakte ho jitne mein tumne daala.',
      'Showdown: Aakhri round ke baad patte khulte hain aur sabse accha haath jeetta hai. Barabar ho toh pot bantta hai. Sab chhod dein toh aakhri bacha hua bina dikhaye jeetta hai.',
      'Bahar: Jiske chips khatam, woh bahar.',
      'Time: Har chaal ke liye 30 second.',
    ]),
  }),
};
