import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { BoardDef, BoardProps } from './types';
import { Amt, list, nameOf, ne, nm, vb, type Story } from './say';
import { Ladder, tpSay, tpWhy } from './hands';
import { Flag, useLate } from './trick';
import { tr } from '../i18n';
import { fromDeck, heldCards, isDeal, layHand } from './three';
import { Pin, usePieces } from '../three/host';
import type { Piece } from '../three/pieces';
import { ActBtn, Lbl } from './common';
import { sfx } from '../audio';
import { on } from '../khaas/core';
import { EarlyRow } from '../khaas/bets';
import { fmt, short } from '../ui/bits';
import { bestAs, handPercentile, handRank } from '../../../shared/src/games/teenpatti';
import type { TeenPattiView, TPShowdown } from '../../../shared/src/games/teenpatti';
import type { TableView } from '../../../shared/src/protocol';

const g = (t: TableView) => t.g as TeenPattiView;
/* ---------- what happened, in words ---------- */

/** Hands seen at each table, for the score sheet and the result line. */
const HISTORY = new Map<string, Map<number, TPShowdown>>();
function track(t: TableView) {
  const v = g(t);
  if (!v?.last || v.last.reason === 'sideshow') return;
  let m = HISTORY.get(t.id);
  if (!m) { m = new Map(); HISTORY.set(t.id, m); if (HISTORY.size > 6) HISTORY.delete(HISTORY.keys().next().value!); }
  m.set(v.last.hand, v.last);
}
const startStack = (v: TeenPattiView) => Math.round((v.players.reduce((a, p) => a + p.chips, 0) + v.pot) / Math.max(1, v.players.length));

/** who won the pot and why */
function wonStory(t: TableView, last: TPShowdown): Story {
  const v = g(t); const w = last.winners[0], many = last.winners.length > 1; const get = (s: number) => last.reveal.find((r) => r.seat === s)?.cards;
  const text = many ? tr(<>{list(last.winners.map((x, i) => (i ? nm(t, x) : nameOf(t, x))))} share <Amt n={last.pot} /></>, <>{list(last.winners.map((x, i) => (i ? nm(t, x) : nameOf(t, x))))} mein <Amt n={last.pot} /> bantega</>) : tr(<>{nameOf(t, w)} {vb(t, w, 'win', 'wins')} the pot: <Amt n={last.pot} /></>, <>Pot {w === t.you ? 'tumhara' : `${nameOf(t, w)} ka`}: <Amt n={last.pot} /></>);
  const rivals = last.reveal.filter((x) => !last.winners.includes(x.seat)); const W = get(w); const best = rivals.length && W ? rivals.reduce((a, b) => (tpBetter(b.cards, a.cards, v) ? b : a)) : null;
  const why = last.reason === 'pack' || !W ? tr('Everyone else gave up, so no cards are shown', 'Baaki sab ne chhod diya, isliye patte dikhane nahi padte') : best ? tpWhy(W, best.cards, v.variant, v.wild) : tpSay(W, v.variant, v.wild);
  return { seat: w, tone: last.winners.includes(t.you) ? 'win' : 'bad', text, why, gains: last.winners.map((x) => ({ seat: x, good: true, text: `+${fmt(Math.floor(last.pot / last.winners.length))}` })) };
}
const tpBetter = (a: number[], b: number[], v: TeenPattiView): boolean => { const x = handRank(bestAs(a, v.variant, v.wild)), y = handRank(bestAs(b, v.variant, v.wild)); let d = x.rank - y.rank; for (let i = 0; !d && i < 3; i++) d = (x.score[i] ?? 0) - (y.score[i] ?? 0); return v.variant === 'muflis' ? d < 0 : d > 0; };

function story(t: TableView): Story | null {
  const v = g(t), e = t.ev; const s = typeof e.seat === 'number' ? e.seat : -1; const n = typeof e.amount === 'number' ? e.amount : 0; const who = s >= 0 ? nameOf(t, s) : ''; const paid = n ? [{ seat: s, good: false, text: `−${fmt(n)}` }] : undefined;
  const pot = tr(<>Pot is now <Amt n={v.pot} /></>, <>Ab pot <Amt n={v.pot} /></>); const end = v.phase === 'handEnd' && v.last && v.last.hand === v.hand ? wonStory(t, v.last) : undefined; const left = v.players.filter((p) => p.status === 'blind' || p.status === 'seen').length;
  switch (e.k) {
    case 'start': case 'deal': return { text: tr(<>Hand {v.hand}: everyone puts in <Amt n={v.boot} /></>, <>Hand {v.hand}: sabne <Amt n={v.boot} /> daale</>), why: vnote(v) || tr('The best three cards win the pot', 'Jiske teen patte sabse bade, pot uska') };
    case 'see': return { seat: s, text: tr(`${who} looked at ${s === t.you ? 'your' : 'their'} cards`, `${ne(t, s)} apne patte dekhe`), why: tr(`From now on ${s === t.you ? 'you pay' : 'they pay'} double`, `Ab ${s === t.you ? 'tumhe' : 'unhe'} har baar double daalna hoga`) };
    case 'chaal': return { seat: s, text: e.blind ? tr(<>{who} played blind: <Amt n={n} /></>, <>{ne(t, s)} bina dekhe <Amt n={n} /> daale</>) : tr(<>{who} played: <Amt n={n} /></>, <>{ne(t, s)} <Amt n={n} /> daale</>), why: pot, gains: paid };
    case 'raise': return { seat: s, tone: 'ask', text: tr(<>{who} raised: <Amt n={n} /></>, <>{ne(t, s)} badha diya: <Amt n={n} /></>), why: tr(`Now everyone pays more: ${fmt(Number(e.stake))} blind, ${fmt(Number(e.stake) * 2)} seen`, `Ab sabko zyada dena hoga: bina dekhe ${fmt(Number(e.stake))}, dekh ke ${fmt(Number(e.stake) * 2)}`), gains: paid };
    case 'pack': return { seat: s, tone: 'move', text: tr(`${who} gave up the hand`, `${ne(t, s)} patte chhod diye`), why: end ? undefined : tr(`${left} still in`, `Ab ${left} log bache`), then: end };
    case 'show': return { seat: s, tone: 'ask', text: tr(<>{who} paid <Amt n={n} /> for a show</>, <>{ne(t, s)} <Amt n={n} /> deke show maanga</>), why: tr('Both hands are turned up', 'Ab dono ke patte khulenge'), gains: paid, then: end };
    case 'ask': return { seat: s, tone: 'ask', text: tr(`${who} asked ${nm(t, Number(e.with))} for a sideshow`, `${ne(t, s)} ${Number(e.with) === t.you ? 'tumse' : `${nameOf(t, Number(e.with))} se`} sideshow maanga`), why: tr('The two compare in secret, and the lower hand is out', 'Dono chupke se patte milayenge, chhota wala bahar'), gains: paid };
    case 'refuse': return { seat: s, text: tr(`${who} said no to the sideshow`, `${ne(t, s)} sideshow se mana kiya`), why: tr('Both stay in and play goes on', 'Dono khel mein hain, khel chalega'), then: end };
    case 'sideshow': { const w = Number(e.winner), lo = Number(e.loser); const W = v.last?.reveal.find((r) => r.seat === w)?.cards, L = v.last?.reveal.find((r) => r.seat === lo)?.cards; return { seat: w, tone: lo === t.you ? 'bad' : w === t.you ? 'win' : 'ask', text: tr(`${nameOf(t, w)} ${vb(t, w, 'have', 'has')} the better hand: ${nm(t, lo)} ${vb(t, lo, 'are', 'is')} out`, `${w === t.you ? 'Tumhare' : `${nameOf(t, w)} ke`} patte bade: ${nm(t, lo)} bahar`), why: W && L ? tpWhy(W, L, v.variant, v.wild) : tr('Only the two of them saw the cards', 'Patte sirf un dono ne dekhe'), then: end }; }
    default: return end && v.phase === 'handEnd' && e.k !== 'turn' ? end : null;
  }
}

/** Your own cards of the current hand: the view hides them again after you pack, but you saw them. */
const MINE = new Map<string, { hand: number; cards: number[]; name: string }>();

/* ---------- the table ---------- */

const RANK = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const vnote = (v: TeenPattiView) => (v.variant === 'muflis' ? tr('Muflis: the lowest hand wins', 'Muflis: sabse chhota haath jeetega') : v.variant === 'ak47' ? tr('A, K, 4 and 7 are jokers', 'A, K, 4 aur 7 joker hain') : v.variant === 'joker' && v.wild ? tr(`Every ${RANK[v.wild]} is a joker`, `Har ${RANK[v.wild]} joker hai`) : '');

/** cards this player can see of their own: the live hand, the shown hand, or what they saw before packing */
function ownCards(t: TableView): { cards: number[] | null; name: string | null; kept: boolean } {
  const v = g(t), me = v.players[t.you]; if (!me) return { cards: null, name: null, kept: false };
  if (v.cards && v.handName) MINE.set(t.id, { hand: v.hand, cards: v.cards, name: v.handName });
  const last = v.last && v.last.hand === v.hand ? v.last : null; const shown = v.phase === 'handEnd' || v.phase === 'over' ? last?.reveal.find((r) => r.seat === t.you) : undefined; const k = MINE.get(t.id); const kept = me.status === 'packed' && k && k.hand === v.hand ? k : null;
  return { cards: v.cards ?? shown?.cards ?? kept?.cards ?? null, name: v.handName ?? shown?.name ?? kept?.name ?? null, kept: !!kept };
}

function Scene({ t, rel, geo, act, myTurn }: BoardProps) {
  const v = g(t); track(t); const P: Piece[] = []; const deal = isDeal(t); const n = v.players.length;
  const ended = v.phase === 'handEnd' || v.phase === 'over'; const last = v.last && v.last.hand === v.hand ? v.last : null; const showing = ended || v.phase === 'sideshow'; const order = (s: number) => (rel(s) + n - 1) % n;
  const turned = (s: number) => (ended ? v.open.find((x) => x.seat === s) : undefined); const seen = (s: number) => turned(s) ?? (showing && last && (ended || last.reveal.some((x) => x.seat === t.you)) ? last.reveal.find((x) => x.seat === s) : undefined);
  for (let s = 0; s < n; s++) {
    const p = v.players[s]; if (!p?.dealt || s === t.you) continue; const r = rel(s), at = geo.spot(r, .66), up = seen(s), yaw = Math.atan2(at.x, at.z) * 180 / Math.PI; const win = ended && !!last?.winners.includes(s);
    if (p.status === 'packed' && !up) continue;
    if (up) up.cards.forEach((c, i) => P.push({ t: 'card', k: `tp${v.hand}-${s}-${i}`, c, at: { on: 'table', x: at.x + (i - 1) * .20 * geo.cs, z: at.z + Math.abs(i - 1) * .012, y: i * .004, yaw: (i - 1) * 7, s: geo.cs * .86, up: true, prop: 6 }, glow: win ? 1 : 0, dim: win ? 0 : .3, exit: fromDeck(), dur: .5, delay: i * .09 }));
    else if (p.status === 'seen') P.push(...heldCards({ seat: s, rel: r, n: 3, key: `tp${v.hand}`, from: { on: 'table', x: at.x, z: at.z, up: false } }).map((c, i) => ({ ...c, k: `tp${v.hand}-${s}-${i}`, exit: fromDeck() } as Piece)));
    // blind: the three cards stay face down in front of them, untouched
    else for (let i = 0; i < 3; i++) P.push({ t: 'card', k: `tp${v.hand}-${s}-${i}`, c: -1, at: { on: 'table', x: at.x + (i - 1) * .055, z: at.z, y: i * .004, yaw: -yaw * .35 + (i - 1) * 9, s: geo.cs * .72, up: false }, from: deal ? fromDeck() : undefined, delay: deal ? (i * n + order(s)) * .07 : 0, exit: fromDeck(), dur: .46 });
  }
  // what everyone has put in lies before them until the hand ends, then all of it goes to the winner
  for (let s = 0; s < n; s++) { const p = v.players[s]; if (ended || !p || p.inPot <= 0) continue; const q = geo.spot(rel(s), rel(s) === 0 ? .50 : .40), side = rel(s) === 0 ? .30 : .0; P.push({ t: 'chips', k: `b${v.hand}-${s}`, amount: p.inPot, max: 7, at: { on: 'table', x: q.x + side, z: q.z, s: geo.tall ? 1.15 : 1 }, from: { on: 'seat', seat: rel(s) }, exit: last ? { on: 'table', ...geo.spot(rel(last.winners[0]), .5) } : null, dur: .5 }); }
  const pot = ended && last ? last.pot : v.pot; if (pot > 0) { const w = ended && last ? geo.spot(rel(last.winners[0]), .46) : { x: 0, z: -.02 }; P.push({ t: 'chips', k: `pot${v.hand}`, amount: pot, max: 14, at: { on: 'table', x: w.x, z: w.z, s: geo.tall ? 1.25 : 1.1 }, dur: .8, delay: ended ? .55 : 0, exit: { on: 'seat', seat: ended && last ? rel(last.winners[0]) : 0 } }); }
  if (typeof t.ev.amount === 'number' && t.ev.amount > 0 && typeof t.ev.seat === 'number' && !ended) P.push({ t: 'chips', k: `fly${t.seq}`, amount: t.ev.amount, max: 5, at: { on: 'table', ...geo.spot(rel(t.ev.seat), rel(t.ev.seat) === 0 ? .50 : .40), y: .05 }, from: { on: 'seat', seat: rel(t.ev.seat) }, exit: null, dur: .42 });
  const d = geo.spot(rel(v.dealer), .78); P.push({ t: 'btn', k: 'dealer', label: 'D', at: { on: 'table', x: d.x + (rel(v.dealer) === 0 ? .42 : d.x < 0 ? .1 : -.1), z: d.z + (rel(v.dealer) === 0 ? 0 : .2) } });
  if (v.wildCard !== null) P.push({ t: 'card', k: `wild${v.hand}`, c: v.wildCard, at: { on: 'table', x: geo.tall ? .30 : .36, z: -.06, yaw: 12, s: geo.cs * .8, up: true, prop: 8 }, from: fromDeck(), delay: deal ? .5 : 0, glow: .5, exit: fromDeck() });
  // your own three
  const me = v.players[t.you]; const own = ownCards(t); const betting = myTurn && v.phase === 'betting'; const mw = ended && !!last?.winners.includes(t.you);
  if (me?.dealt) P.push(...layHand({ W: geo.W, H: geo.H, cards: [0, 1, 2].map((i) => ({ k: `tp${v.hand}-${t.you}-${i}`, c: own.cards ? own.cards[i] : -1, dim: own.kept ? .5 : 0, glow: mw ? 1 : 0, tap: betting && v.can.see && !own.cards ? () => act({ t: 'see' }) : undefined, from: deal ? fromDeck() : undefined, delay: deal ? (i * n + n - 1) * .07 : 0 })) }));
  usePieces(P);
  const wv = vnote(v); const ask = v.ask; const an = ask ? geo.spot(rel(ask.to), .7) : null; const told = useLate(`${v.hand}-${v.phase}`, ended && !!last, 900); const say = (x: { cards: number[] }) => tpSay(x.cards, v.variant, v.wild);
  return (
    <>
      {!ended && v.pot > 0 && <Pin at={{ on: 'table', x: 0, z: -.02 }} ay={0} dy={geo.low ? 14 : 24} class="pot-plate"><small>{tr('Pot', 'Pot')}</small><b>{fmt(v.pot)}</b><small>{tr(`to play ${fmt(v.stake)}`, `chaal ${fmt(v.stake)}`)}</small></Pin>}
      {v.phase === 'deal' && <Pin at={{ on: 'table', x: 0, z: -.34 }} ay={.5} class="cloth-note"><b>Hand {v.hand}</b><span>{tr(`of ${v.hands}`, `${v.hands} mein se`)}{wv ? `. ${wv}` : ''}</span></Pin>}
      {v.wildCard !== null && v.phase !== 'deal' && !ended && <Pin at={{ on: 'table', x: geo.tall ? .30 : .36, z: -.06 }} ay={1} dy={geo.tall ? -34 : -44} class="tiny-note"><b>Joker</b></Pin>}
      {ask && an && ask.to !== t.you && <Pin at={{ on: 'table', x: an.x, z: an.z }} ay={1} dy={-26} class="callout" key={`a${t.seq}`}><b>Sideshow?</b></Pin>}
      {showing && last && [...last.reveal, ...v.open.filter((o) => !last.reveal.some((r) => r.seat === o.seat))].map((x) => { const q = x.seat === t.you ? null : geo.spot(rel(x.seat), .66); const win = last.winners.includes(x.seat); return q && <Pin key={`rv${x.seat}`} at={{ on: 'table', x: q.x, z: q.z }} ay={0} dy={geo.tall ? 26 : 34} class={'tiny-note' + (win && told ? ' win' : '')}><b>{say(x)}</b></Pin>; })}
      {told && last!.winners.map((x) => { const q = x === t.you ? geo.spot(0, .30) : geo.spot(rel(x), .66); return <Flag key={`w${x}`} at={{ on: 'table', x: q.x, z: q.z, y: .06 }} dy={geo.tall ? -30 : -38}>{last!.reason === 'pack' ? tr('Wins the pot', 'Pot inka') : tr('Best hand', 'Sabse bada haath')}</Flag>; })}
    </>
  );
}

/* ---------- your cards and moves ---------- */

function Dock({ t, act, myTurn }: BoardProps) {
  const v = g(t); const me = v.players[t.you]; const [sent, setSent] = useState(false); useEffect(() => setSent(false), [t.seq]);
  if (!me) return null;
  const send = (a: { t: string }) => { if (sent) return; setSent(true); act(a); setTimeout(() => setSent(false), 1500); };
  const own = ownCards(t); const betting = myTurn && v.phase === 'betting', asked = myTurn && v.phase === 'asked'; const c = v.can; const blind = me.status === 'blind'; let tag: JSX.Element | null = null;
  if (me.status === 'out' || !me.dealt) tag = <span class="hand-tag">{tr('Out of chips for this match', 'Is match ke chips khatam')}</span>;
  else if (me.status === 'packed') tag = <span class="hand-tag">{tr('You gave up', 'Tumne chhod diya')}{own.cards ? `: ${tpSay(own.cards, v.variant, v.wild)}` : ''}</span>;
  else if (own.cards && own.name) { const p = handPercentile(bestAs(own.cards, v.variant, v.wild)); const pct = Math.round((v.variant === 'muflis' ? 1 - p : p) * 100); tag = <span class="hand-tag"><b>{tpSay(own.cards, v.variant, v.wild)}</b>{v.variant === 'classic' || v.variant === 'muflis' ? <span class="more">{tr(`, beats ${pct} of 100 hands`, `, 100 mein ${pct} haath se bada`)}</span> : ''}</span>; }
  else tag = <span class="hand-tag">{tr('Playing blind', 'Bina dekhe khel rahe ho')}{me.blindBets ? tr(`, ${me.blindBets} of 4 blind bets`, `, 4 mein ${me.blindBets} baar`) : ''}</span>;
  if (asked) return (
    <div class="dock-panel">
      <div class="dp-title">{tr(`${nameOf(t, v.ask!.from)} asks you for a sideshow`, `${ne(t, v.ask!.from)} tumse sideshow maanga`)}</div>
      <div class="act-row">
        <ActBtn kind="red" disabled={sent} onClick={() => send({ t: 'refuse' })}><Lbl a={tr('Refuse', 'Mana karo')} b={tr('Play on', 'Khel chalega')} /></ActBtn>
        <ActBtn kind="green" disabled={sent} onClick={() => send({ t: 'accept' })}><Lbl a={tr('Accept', 'Haan')} b={tr('Lower hand is out', 'Chhota wala bahar')} /></ActBtn>
      </div>
    </div>
  );
  return (
    <>
      {betting && (
        <div class="act-row">
          {c.see && <ActBtn kind={v.mustSee ? 'gold' : 'glass'} disabled={sent} onClick={() => send({ t: 'see' })}><Lbl a={tr('See cards', 'Patte dekho')} b={tr('Free', 'Free')} /></ActBtn>}
          <ActBtn kind="red" disabled={sent} onClick={() => send({ t: 'pack' })}><Lbl a="Pack" b={tr('Give up', 'Chhodo')} /></ActBtn>
          {c.sideshow && v.sideshowWith !== null && <ActBtn kind="glass" disabled={sent} onClick={() => send({ t: 'sideshow' })}><Lbl a="Sideshow" b={v.sureSideshow ? tr('Cannot refuse', 'Mana nahi hoga') : fmt(v.cost.sideshow)} /></ActBtn>}
          {v.active === 2 && <ActBtn kind="green" disabled={sent || !c.show} onClick={() => send({ t: 'show' })}><Lbl a="Show" b={fmt(v.cost.show)} /></ActBtn>}
          {!v.mustSee && <ActBtn kind="gold" disabled={sent || !c.raise} onClick={() => send({ t: 'raise' })}><Lbl a={tr('Raise', 'Badhao')} b={fmt(v.cost.raise)} /></ActBtn>}
          {!v.mustSee && <ActBtn kind="gold" disabled={sent || !c.chaal} onClick={() => send({ t: 'chaal' })}><Lbl a={blind ? tr('Blind', 'Blind') : 'Chaal'} b={fmt(v.cost.chaal)} /></ActBtn>}
        </div>
      )}
      {!myTurn && v.phase === 'betting' && on('teenpatti', 'pre') && (me.status === 'blind' || me.status === 'seen') && <EarlyRow at={`${v.hand}-${v.stake}`} items={[['out', tr('Pack', 'Pack')], ['call', `${blind ? 'Blind' : 'Chaal'} ${fmt(blind ? v.stake : v.stake * 2)}`]]} />}
      {tag}
    </>
  );
}

function hint(t: TableView): Story['text'] {
  const v = g(t);
  if (v.phase === 'asked') return tr('Compare in secret, or refuse and play on?', 'Chupke se milao, ya mana karke khelo?');
  if (v.phase !== 'betting') return null;
  const me = v.players[t.you];
  if (v.mustSee) return tr('4 blind bets done: now look at your cards', '4 baar bina dekhe khel liya: ab patte dekhne padenge');
  if (me.status === 'blind') return !v.can.chaal ? tr('Not enough chips to bet: see, show or pack', 'Chaal ke chips nahi: patte dekho, show ya pack') : tr(<>Pay <Amt n={v.cost.chaal} /> to stay in, or look at your cards first</>, <><Amt n={v.cost.chaal} /> daal ke khel mein raho, ya pehle patte dekho</>);
  if (!v.can.chaal && v.active !== 2) return tr('Not enough chips for a chaal: pack', 'Chaal ke chips nahi: pack karo');
  if (v.active === 2) return tr(<>Only two left. Pay <Amt n={v.cost.chaal} />, or <Amt n={v.cost.show} /> for a show</>, <>Sirf do bache. <Amt n={v.cost.chaal} /> daalo, ya <Amt n={v.cost.show} /> deke show</>);
  return tr(<>Pay <Amt n={v.cost.chaal} /> to stay in, raise, or give up</>, <><Amt n={v.cost.chaal} /> daal ke khel mein raho, badhao, ya chhodo</>);
}

/* ---------- score sheet ---------- */

function Score({ t }: { t: TableView }) {
  const v = g(t);
  track(t);
  const start = startStack(v);
  const order = v.players.map((_, i) => i).sort((a, b) => v.players[b].chips - v.players[a].chips);
  const hands = [...(HISTORY.get(t.id)?.values() ?? [])].sort((a, b) => a.hand - b.hand);
  return (
    <div class="score-scroll">
      <table class="score">
        <thead><tr><th>{tr('Player', 'Khiladi')}</th><th>Chips</th><th>{tr('Change', 'Faayda')}</th><th>{tr('Hands won', 'Hand jeete')}</th></tr></thead>
        <tbody>
          {order.map((s) => {
            const p = v.players[s];
            const d = p.chips + p.inPot - start;
            return (
              <tr class={s === t.you ? 'me' : ''}>
                <td>{nameOf(t, s)}</td>
                <td><b>{fmt(p.chips)}</b></td>
                <td class={d >= 0 ? 'plus' : 'minus'}>{d >= 0 ? '+' : ''}{fmt(d)}</td>
                <td>{hands.filter((h) => h.winners.includes(s)).length}{p.status === 'out' ? tr(', out', ', bahar') : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {hands.length > 0 && (
        <table class="score tp-log">
          <thead><tr><th>Hand</th><th>{tr('Winner', 'Kisne jeeta')}</th><th>Pot</th><th>{tr('How', 'Kaise')}</th></tr></thead>
          <tbody>
            {hands.map((h) => (
              <tr>
                <td>{h.hand}</td>
                <td>{h.winners.map((w) => nameOf(t, w)).join(', ')}</td>
                <td>{fmt(h.pot)}</td>
                <td>{h.reason === 'pack' ? tr('Others gave up', 'Baaki ne chhoda') : h.reveal.find((r) => r.seat === h.winners[0]) ? tpSay(h.reveal.find((r) => r.seat === h.winners[0])!.cards, v.variant, v.wild) : 'Show'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p class="muted small">{tr(`Hand ${v.hand} of ${v.hands}. Everyone started with ${fmt(start)} chips. The pot is shown down at ${fmt(v.potLimit)}.`, `${v.hands} mein se hand ${v.hand}. Sabne ${fmt(start)} chips se shuru kiya. Pot ${fmt(v.potLimit)} pahunche toh sabke patte khulte hain.`)}</p>
    </div>
  );
}

export const teenpattiBoard: BoardDef = {
  Scene, Dock, Score, hint, story,
  nextLabel: (t) => { const v = g(t); return v.hand >= v.hands || v.players.filter((p) => p.chips >= v.boot).length < 2 ? tr('See the result', 'Result dekho') : tr('Next hand', 'Agla hand'); },
  advise: (t, a) => {
    const v = g(t); const own = v.cards ? tpSay(v.cards, v.variant, v.wild) : '';
    switch (a.t) {
      case 'see': return { text: tr('Look at your cards first', 'Pehle apne patte dekho') };
      case 'chaal': return { text: own ? tr(`${own} is good enough to stay in: play chaal`, `${own} se khel mein reh sakte ho: chaal karo`) : tr('Stay in blind: it costs half', 'Bina dekhe khelo: aadha hi lagta hai') };
      case 'raise': return { text: own ? tr(`${own} is strong: raise`, `${own} tagda hai: badhao`) : tr('Raise while you are blind', 'Bina dekhe badhao') };
      case 'pack': return { text: tr(`${own || 'This hand'} is too weak: give up and save chips`, `${own || 'Yeh haath'} kamzor hai: chhod ke chips bachao`) };
      case 'show': return { text: tr('Ask for a show and compare the hands', 'Show maango aur patte milao') };
      case 'sideshow': return { text: tr('Ask for a sideshow', 'Sideshow maango') };
      case 'accept': return { text: tr(`Accept: you hold ${own}`, `Haan bolo: tumhare paas ${own} hai`) };
      default: return { text: tr('Refuse and play on', 'Mana karo aur khelo') };
    }
  },
  review: { label: () => tr('Which hand wins', 'Kaun bada'), Panel: ({ t }) => { const v = g(t), own = ownCards(t); return <Ladder kind="tp" mine={own.cards ? handRank(bestAs(own.cards, v.variant, v.wild)).rank : null} foot={v.variant === 'classic' ? tr('A-K-Q is the top sequence, then A-2-3, then K-Q-J.', 'Sequence mein A-K-Q sabse upar, phir A-2-3, phir K-Q-J.') : vnote(v)} />; } },
  isOut: (t, s) => ['out', 'packed'].includes(g(t).players[s]?.status ?? ''),
  seatNote: (t, s) => {
    const p = g(t).players[s]; if (!p) return null;
    return <><b>{short(p.chips)}</b> {p.status === 'out' ? tr('Out', 'Bahar') : p.status === 'packed' ? tr('Gave up', 'Chhod diya') : p.status === 'seen' ? tr('Seen', 'Dekh liya') : tr('Blind', 'Bina dekhe')}</>;
  },
  react: (t, _p, s, rel) => {
    const e = t.ev, v = g(t); const seat = typeof e.seat === 'number' ? rel(e.seat) : -1, d = seat > 0 ? s.dolls[seat] : null; const mid = s.world({ on: 'table', x: 0, z: 0 });
    if (['chaal', 'raise', 'show', 'ask'].includes(e.k)) d?.reach(mid, .7); else if (e.k === 'pack') { d?.reach(mid, .6); d?.cheer(-1); } else if (e.k === 'refuse') d?.reach(null, .6, 'tap'); else if (isDeal(t)) s.dolls.forEach((x) => x?.lookAt(mid));
    if (v.phase === 'handEnd' && v.last && e.k !== 'sync') { const w = v.last.winners.map(rel); setTimeout(() => { w.forEach((q) => s.dolls[q]?.cheer(1)); v.last!.reveal.forEach((r) => { if (!v.last!.winners.includes(r.seat)) s.dolls[rel(r.seat)]?.cheer(-1); }); s.fx.petals(s.world({ on: 'table', x: 0, z: 0, y: .1 }), 20); }, 900); }
  },
  sound: (t) => {
    const k = t.ev.k, v = g(t);
    if (k === 'deal' || k === 'start') { sfx.shuffle(); setTimeout(() => sfx.deal(), 250); } else if (k === 'chaal' || k === 'ask') sfx.chip(); else if (k === 'raise') sfx.chips(); else if (k === 'see' || k === 'sideshow' || k === 'show' || k === 'refuse') sfx.card(); else if (k === 'pack') sfx.collect();
    if (v.phase === 'handEnd' && v.last) setTimeout(() => sfx.chips(), 900);
  },
  resultLine: (t) => {
    const v = g(t); track(t); const won = [...(HISTORY.get(t.id)?.values() ?? [])].filter((h) => h.winners.includes(t.you)).length; const d = v.players[t.you].chips - startStack(v); const c = `${d >= 0 ? '+' : '−'}${fmt(Math.abs(d))}`;
    return tr(`You won ${won} of ${v.hand} hands and ended with ${fmt(v.players[t.you].chips)} chips (${c})`, `${v.hand} mein se ${won} hand tumhare. Aakhir mein ${fmt(v.players[t.you].chips)} chips (${c})`);
  },
  rules: () => ({
    title: tr('How to play Teen Patti', 'Teen Patti kaise khelte hain'),
    lines: tr([
      'Goal: Win the pot, either with the best three cards or by staying in until everyone else gives up. The most chips after the last hand wins.',
      'Boot: Each hand starts with everyone putting the same small amount, the boot, into the pot. Then each gets 3 cards face down.',
      'Hand order: Trail, pure sequence, sequence, colour, pair, high card. The button at the top shows them with pictures. A-K-Q is the top sequence, then A-2-3, then K-Q-J.',
      'Blind or seen: You may play without looking. A blind bet costs the stake; once you have looked, a chaal costs twice the stake. After 4 blind bets you must look.',
      'Raise: Pays double your chaal and doubles the stake for everyone.',
      'Pack: Give up the hand and what you have put in.',
      'Sideshow: When you and the player before you have both seen your cards and 3 or more are in, pay a chaal and ask to compare in secret. They may refuse. If they accept, the lower hand is out; on a tie the one who asked is out. The third time the same player cannot refuse you.',
      'Show: When only 2 are left, pay to turn both hands up. The better hand takes the pot. On a tie the player who did not ask wins.',
      'Pot limit: When the pot reaches 1,024 boots every hand still in is shown and the best takes it. A player who cannot pay the boot sits out.',
      'Other kinds: At private tables and in practice you can play Muflis (the lowest hand wins), AK47 (A, K, 4 and 7 are jokers) and Joker (one rank is turned up as joker).',
      'Time: You have 30 seconds for each move.',
    ], [
      'Maqsad: Pot jeeto, ya toh sabse bade teen patton se, ya tab tak tik ke jab baaki sab chhod dein. Aakhri hand ke baad sabse zyada chips wala jeetta hai.',
      'Boot: Har hand ki shuruaat mein sab barabar thode chips pot mein daalte hain. Phir sabko 3 ulte patte.',
      'Kaun bada: Trail, pure sequence, sequence, color, pair, high card. Upar wale button mein tasveer ke saath dikhta hai. Sequence mein A-K-Q sabse bada, phir A-2-3, phir K-Q-J.',
      'Blind ya seen: Bina dekhe bhi khel sakte ho. Bina dekhe chaal ek guna, dekhne ke baad do guna. 4 baar bina dekhe khel liya toh dekhna padega.',
      'Badhao: Apni chaal ka double daalo, aur sabke liye chaal double ho jaati hai.',
      'Pack: Hand chhod do. Jo daala woh gaya.',
      'Sideshow: Tumne aur tumse pehle wale ne patte dekh liye hon aur 3 ya zyada log bache hon, toh chaal deke unse chupke se patte milane ko bolo. Woh mana kar sakte hain. Haan bola toh chhota haath bahar; barabar ho toh maangne wala bahar. Teesri baar wahi khiladi mana nahi kar sakta.',
      'Show: Sirf 2 bache hon toh chips deke dono ke patte khulwao. Bada haath pot le jaata hai. Barabar ho toh jisne nahi maanga woh jeeta.',
      'Pot limit: Pot 1,024 boot tak pahunche toh sabke patte khulte hain aur sabse bada pot leta hai. Jiske paas boot ke chips nahi, woh baith jaata hai.',
      'Aur tareeke: Private table aur practice mein Muflis (sabse chhota haath jeeta), AK47 (A, K, 4, 7 joker) aur Joker (ek patta khulta hai, uske jaise sab joker) bhi hain.',
      'Time: Har chaal ke liye 30 second.',
    ]),
  }),
};
