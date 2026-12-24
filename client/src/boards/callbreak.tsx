import { useState } from 'preact/hooks';
import type { BoardDef, BoardProps } from './types';
import { K, SuitIc, advice, nameOf, ne, suits, suit1, vb, type Story } from './say';
import { Flag, OnCards, trickWhy, useLate } from './trick';
import { Icon } from '../ui/icons';
import { tr } from '../i18n';
import { fromDeck, heldCards, isDeal, layHand, trickGap, useHand } from './three';
import { Pin, usePieces } from '../three/host';
import type { At, Piece } from '../three/pieces';
import { CardSvg } from '../ui/bits';
import { sfx } from '../audio';
import { lit, on, pref } from '../khaas/core';
import { cbSure, handOrder } from '../khaas/tricks';
import { sortHand, suitOf } from '../../../shared/src/cards';
import { botBid } from '../../../shared/src/bot';
import { fmtPoints } from '../../../shared/src/callbreak';
import type { TableView } from '../../../shared/src/protocol';
import type { CBView } from '../../../shared/src/games/callbreak';

const g = (t: TableView) => t.g as CBView;

/** Where a played card lies, pushed from the middle toward its player, and where tricks won are piled. */
export const TRICK = [{ x: 0, z: .27, r: 3 }, { x: -.34, z: 0, r: -8 }, { x: 0, z: -.27, r: -3 }, { x: .34, z: .01, r: 7 }];
export const PILE = [{ x: .74, z: .50, r: 8 }, { x: -.78, z: .44, r: 82 }, { x: .44, z: -.80, r: 4 }, { x: .80, z: -.36, r: 96 }];

function Scene({ t, rel, geo, act, myTurn }: BoardProps) {
  const v = g(t); const n = 4; const deal = isDeal(t); const hand = handOrder('callbreak', pref<string>('callbreak', 'sort', 'suit'), sortHand(v.hand), (c) => c % 13); const playing = myTurn && v.phase === 'playing'; const legal = new Set(v.legal);
  const { lift, tap } = useHand<number>(playing, (c) => legal.has(c), (c) => act({ t: 'play', card: c }), (c) => whyNot(v, c));
  const P: Piece[] = []; const order = (s: number) => (rel(s) + 3) % 4; const front = on('callbreak', 'lead') && v.trick.length > 0 && v.trick.length < 4 ? v.trick[bestIndex(v.trick.map((x) => x.card))].seat : -1;
  for (let s = 0; s < n; s++) if (s !== t.you) P.push(...heldCards({ seat: s, rel: rel(s), n: v.counts[s], key: `r${v.round}`, deal: deal ? (i) => (i * 4 + order(s)) * .028 : undefined }));
  // tricks won lie in small crossed packs beside their owner (on a phone the number by the name says it)
  if (!geo.phone) for (let s = 0; s < n; s++) { const p = PILE[rel(s)]; for (let j = 0; j < v.won[s]; j++) P.push({ t: 'card', k: `w${v.round}-${s}-${j}`, c: -1, at: { on: 'table', x: p.x, z: p.z, y: .006 + j * .011, yaw: p.r + (j % 2 ? 90 : 0) + ((j * 37) % 9) - 4, up: false, s: .56 * (geo.tall ? 1.2 : 1) }, exit: fromDeck(), dur: .3 }); }
  const done = useLate(`${v.round}-${v.played.length}`, v.trick.length === 4 && !!v.lastTrick, 620); const w = done ? v.lastTrick!.winner : -1;
  const lw = v.trick.length === 4 && v.lastTrick ? v.lastTrick.winner : -1; const exitAt: At | undefined = lw >= 0 ? { on: 'table', x: PILE[rel(lw)].x, z: PILE[rel(lw)].z, y: .02 + v.won[lw] * .011, up: false, s: .56, yaw: PILE[rel(lw)].r } : undefined; const spotOf = (seat: number) => { const p = TRICK[rel(seat)]; return { x: p.x * trickGap(geo).x, z: p.z * trickGap(geo).z - .02 }; };
  v.trick.forEach((tc, i) => { const p = TRICK[rel(tc.seat)]; P.push({ t: 'card', k: `c${v.round}-${tc.card}`, c: tc.card, at: { on: 'table', x: p.x * trickGap(geo).x, z: p.z * trickGap(geo).z - .02, y: i * .005, yaw: p.r + ((tc.card * 37) % 9) - 4, s: geo.cs, up: true, prop: 9 }, from: { on: 'seat', seat: rel(tc.seat), i: 6, n: 13 }, exit: exitAt, glow: tc.seat === w ? 1 : tc.seat === front ? .55 : 0, dim: w >= 0 && tc.seat !== w ? .55 : 0, dur: .42 }); });
  const laid = layHand({ W: geo.W, H: geo.H, lift: lift !== null ? `c${v.round}-${lift}` : null, cards: hand.map((c, i) => ({ k: `c${v.round}-${c}`, c, dim: playing && !legal.has(c) ? .55 : 0, ...lit(c, playing && advice.value?.card === c, on('callbreak', 'boss') && cbSure(v, c)), tap: () => tap(c), from: fromDeck(), delay: deal ? (i * 4 + 3) * .028 : 0 })) }); P.push(...laid);
  usePieces(P);
  const summary = useLate(`s${v.history.length}`, (v.phase === 'roundEnd' || v.phase === 'gameEnd') && v.history.length > 0 && !t.over && t.ev.k !== 'deal', 2300); const wonCard = w >= 0 ? v.trick.find((x) => x.seat === w) : null;
  return (
    <>
      {v.phase === 'bidding' && !v.trick.length && <Pin at={{ on: 'table', x: 0, z: -.1 }} ay={.5} class="cloth-note"><b>{tr('Round', 'Round')} {v.round}</b><span>{tr(`of ${v.rounds}`, `${v.rounds} mein se`)}</span></Pin>}
      {on('callbreak', 'spades') && v.phase === 'playing' && !summary && (geo.tall ? <div class="tiny-note by-me"><b><SuitIc s={0} /> {tr(`${13 - [...v.played, ...v.trick.map((x) => x.card).filter((c) => !v.played.includes(c)), ...v.hand].filter((c) => suitOf(c) === 0).length} with the others`, `${13 - [...v.played, ...v.trick.map((x) => x.card).filter((c) => !v.played.includes(c)), ...v.hand].filter((c) => suitOf(c) === 0).length} doosron ke paas`)}</b></div> : <Pin at={{ on: 'table', x: -.40, z: .50 }} ay={.5} class="tiny-note"><b><SuitIc s={0} /> {tr(`${13 - [...v.played, ...v.trick.map((x) => x.card).filter((c) => !v.played.includes(c)), ...v.hand].filter((c) => suitOf(c) === 0).length} with the others`, `${13 - [...v.played, ...v.trick.map((x) => x.card).filter((c) => !v.played.includes(c)), ...v.hand].filter((c) => suitOf(c) === 0).length} doosron ke paas`)}</b></Pin>)}
      {on('callbreak', 'boss') && !summary && <OnCards laid={laid} mark={(c) => (cbSure(v, c) ? <Icon name="star" size={13} /> : null)} />}
      {wonCard && !summary && <Flag at={{ on: 'table', ...spotOf(w), y: .06 }} dy={geo.phone && geo.tall ? -44 : geo.tall ? -34 : -40}>{tr('Highest', 'Sabse bada')}</Flag>}
      {summary && <RoundSummary t={t} />}
    </>
  );
}

/** how a round's points came about, in words */
const pointWhy = (bid: number, won: number): string => (won < bid ? tr(`bid ${bid}, won only ${won}: minus ${bid}`, `${bid} bole, sirf ${won} jeete: minus ${bid}`) : won === bid ? tr(`bid ${bid}, won ${won}: plus ${bid}`, `${bid} bole, ${won} jeete: plus ${bid}`) : tr(`bid ${bid}, won ${won}: ${bid} plus 0.${won - bid} extra`, `${bid} bole, ${won} jeete: ${bid} aur 0.${won - bid} extra`));

function RoundSummary({ t }: { t: TableView }) {
  const v = g(t); const r = v.history[v.history.length - 1]; const ok = r.won[t.you] >= r.bids[t.you]; const top = Math.max(...v.totals10);
  return (
    <div class="mid-panel board round-summary">
      <div class={'rs-title ' + (ok ? 'good' : 'bad')}>{ok ? tr('You made your bid', 'Tumne apni bid poori ki') : tr('You missed your bid', 'Tumhari bid poori nahi hui')}</div>
      <p class="rs-sub">{v.phase === 'gameEnd' ? tr('Last round', 'Aakhri round') : tr(`Round ${v.history.length} of ${v.rounds}`, `${v.rounds} mein se round ${v.history.length}`)}</p>
      <table>
        <thead><tr><th /><th>{tr('Bid', 'Bola')}</th><th>{tr('Won', 'Jeeta')}</th><th>{tr('This round', 'Is round')}</th><th>{tr('Total', 'Kul')}</th></tr></thead>
        <tbody>
          {t.seats.map((s, i) => s && (<>
            <tr class={i === t.you ? 'me' : ''}>
              <td class="nm">{nameOf(t, i)}{v.totals10[i] === top && <small class="lead">{tr('leads', 'sabse aage')}</small>}</td><td>{r.bids[i]}</td><td>{r.won[i]}</td>
              <td class={r.points10[i] >= 0 ? 'plus' : 'minus'}>{r.points10[i] >= 0 ? '+' : ''}{fmtPoints(r.points10[i])}</td>
              <td><b>{fmtPoints(v.totals10[i])}</b></td>
            </tr>
            <tr class={'why' + (i === t.you ? ' me' : '')}><td colSpan={5}>{pointWhy(r.bids[i], r.won[i])}</td></tr>
          </>))}
        </tbody>
      </table>
    </div>
  );
}

function Dock({ t, act, myTurn }: BoardProps) {
  const v = g(t); return myTurn && v.phase === 'bidding' && v.bids[t.you] === null ? <BidPanel t={t} act={act} /> : null;
}

function BidPanel({ t, act }: { t: TableView; act: (a: unknown) => void }) {
  const v = g(t);
  const [sent, setSent] = useState(false);
  const hint = botBid(v.hand, 1, 8, () => 0.5);
  const others = v.bids.reduce<number>((a, b) => a + (b ?? 0), 0);
  return (
    <div class="dock-panel bid-panel">
      <div class="dp-title">{tr('How many tricks will you win?', 'Kitne haath jeetoge?')}</div>
      <div class="bid-grid">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
          <button class={'bid-btn' + (n === hint ? ' hint' : '')} disabled={sent} onClick={() => { setSent(true); sfx.click(); act({ t: 'bid', n }); setTimeout(() => setSent(false), 1500); }}>{n}</button>
        ))}
      </div>
      <div class="dp-foot">{tr(<>Your cards look good for <b>{hint}</b>. The others have bid {others} of 13.</>, <>Tumhare patton se <b>{hint}</b> haath ban sakte hain. Baaki logon ne 13 mein se {others} bole hain.</>)}</div>
    </div>
  );
}

/** what the player may do now */
function ruleHint(v: CBView): Story['text'] {
  if (!v.trick.length) return tr('You start: play any card', 'Tum shuru karo: koi bhi patta khelo');
  const led = suitOf(v.trick[0].card); const best = v.trick[bestIndex(v.trick.map((x) => x.card))].card;
  if (v.hand.some((x) => suitOf(x) === led)) return suitOf(best) === led && v.legal.some((c) => c % 13 > best % 13) ? tr(<>Play a {suit1(led)} <SuitIc s={led} /> higher than <K c={best} /></>, <><K c={best} /> se bada {suit1(led)} <SuitIc s={led} /> khelo</>) : tr(<>Play any {suit1(led)} <SuitIc s={led} /></>, <>Koi bhi {suit1(led)} <SuitIc s={led} /> khelo</>);
  if (v.hand.some((x) => suitOf(x) === 0)) return tr(<>You have no {suit1(led)}: cut with a spade <SuitIc s={0} /></>, <>Tumhare paas {suit1(led)} nahi hai: Hukum <SuitIc s={0} /> se kaato</>);
  return tr(<>No {suit1(led)} and no spade: play any card</>, <>Na {suit1(led)} hai na Hukum: koi bhi patta khelo</>);
}
/** which card is winning so far (spades are trumps) */
function bestIndex(cs: number[]): number { let b = 0; for (let i = 1; i < cs.length; i++) { const x = cs[i], y = cs[b]; if (suitOf(x) === suitOf(y) ? x % 13 > y % 13 : suitOf(x) === 0) b = i; } return b; }
/** why this card may not be played now */
function whyNot(v: CBView, c: number): Story['text'] {
  if (!v.trick.length) return ''; const led = suitOf(v.trick[0].card); const best = v.trick[bestIndex(v.trick.map((x) => x.card))].card;
  if (v.hand.some((x) => suitOf(x) === led)) return suitOf(c) !== led ? tr(<>You have a {suit1(led)} <SuitIc s={led} />, so you must play it</>, <>Tumhare paas {suit1(led)} <SuitIc s={led} /> hai, wahi khelna padega</>) : tr(<>You can beat <K c={best} />, so play a higher {suit1(led)}</>, <>Tum <K c={best} /> ko hara sakte ho, isliye usse bada {suit1(led)} khelo</>);
  return suitOf(c) !== 0 ? tr(<>No {suit1(led)} in hand: you must cut with a spade <SuitIc s={0} /></>, <>{suit1(led)} nahi hai, toh Hukum <SuitIc s={0} /> se kaatna padega</>) : tr(<>Play a spade higher than <K c={best} /></>, <><K c={best} /> se bada Hukum khelo</>);
}

function Score({ t }: { t: TableView }) {
  const v = g(t);
  return (
    <div class="score-scroll">
      <table class="score">
        <thead><tr><th>{tr('Round', 'Round')}</th>{t.seats.map((_, i) => <th>{nameOf(t, i)}</th>)}</tr></thead>
        <tbody>
          {v.history.map((r, i) => (
            <tr><td>{i + 1}</td>{r.points10.map((p, s) => <td class={p >= 0 ? 'plus' : 'minus'}>{fmtPoints(p)} <small>({r.won[s]}/{r.bids[s]})</small></td>)}</tr>
          ))}
          <tr class="total"><td>{tr('Total', 'Kul')}</td>{v.totals10.map((x) => <td>{fmtPoints(x)}</td>)}</tr>
        </tbody>
      </table>
      <p class="muted small">{tr('Make your bid: your bid, plus 0.1 for each extra trick. Miss it: minus your bid.', 'Bid poori hui: jitna bola utne point, aur har extra haath ka 0.1. Poori nahi hui: utne hi point minus.')}</p>
    </div>
  );
}

const RANKS = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

function story(t: TableView): Story | null {
  const v = g(t); const e = t.ev; const s = typeof e.seat === 'number' ? e.seat : -1;
  switch (e.k) {
    case 'start': case 'deal': return { text: tr(`Round ${v.round}: 13 cards each`, `Round ${v.round}: sabko 13 patte`), why: tr('First everyone says how many tricks they will win', 'Pehle sab bolenge ki kitne haath jeetenge') };
    case 'redeal': return { seat: s, text: tr(`${nameOf(t, s)} asked for new cards`, `${ne(t, s)} naye patte maange`) };
    case 'bid': { const all = v.bids.every((b) => b !== null); return { seat: s, text: tr(`${nameOf(t, s)} bid ${e.bid}`, `${ne(t, s)} ${e.bid} haath bole`), why: all ? tr(`All have bid. ${nameOf(t, v.turn)} ${vb(t, v.turn, 'play', 'plays')} the first card`, `Sabne bol diya. Pehla patta ${v.turn === t.you ? 'tumhara' : `${nameOf(t, v.turn)} ka`}`) : undefined }; }
    case 'play': {
      const c = e.card as number; const cs = v.trick.map((x) => x.card); const at = cs.indexOf(c); const before = cs.slice(0, at); let why: Story['why'];
      if (at > 0) { const led = suitOf(cs[0]); const was = before[bestIndex(before)]; const now = bestIndex(cs.slice(0, at + 1)) === at;
        why = suitOf(c) !== led && suitOf(c) === 0 ? (now ? tr(<>No {suit1(led)} left, so a spade cuts it</>, <>{suit1(led)} nahi tha, toh Hukum se kaata</>) : tr(<>A smaller spade: <K c={was} /> still wins</>, <>Chhota Hukum: abhi bhi <K c={was} /> aage</>))
          : now ? tr(<>Beats <K c={was} /></>, <><K c={was} /> se bada, ab yeh aage</>) : suitOf(c) !== led ? tr(<>No {suit1(led)}: this card cannot win</>, <>{suit1(led)} nahi tha: yeh patta jeet nahi sakta</>) : tr(<><K c={was} /> is still ahead</>, <>Abhi bhi <K c={was} /> aage</>); }
      else why = tr(<>Everyone must follow with {suits(suitOf(c))} <SuitIc s={suitOf(c)} /></>, <>Ab sabko {suits(suitOf(c))} <SuitIc s={suitOf(c)} /> dena hoga</>);
      const base: Story = { seat: s, text: tr(<>{nameOf(t, s)} played <K c={c} /></>, <>{ne(t, s)} <K c={c} /> khela</>), why };
      if (typeof e.trickWinner !== 'number' || !v.lastTrick) return base;
      const w = e.trickWinner, lt = v.lastTrick, wc = lt.cards.find((x) => x.seat === w)!.card; const r = e.roundOver ? v.history[v.history.length - 1] : null; const won = r ? r.won[w] : v.won[w], bid = r ? r.bids[w] : v.bids[w] ?? 0;
      return { ...base, then: { seat: w, tone: 'win', text: tr(w === t.you ? 'You win this trick!' : `${nameOf(t, w)} wins this trick`, w === t.you ? 'Yeh haath tumhara!' : `Yeh haath ${nameOf(t, w)} ka`), why: trickWhy(lt.cards.map((x) => x.card), wc, 0), gains: [{ seat: w, text: tr(`+1 trick: ${won} of ${bid}`, `+1 haath: ${bid} mein ${won}`) }] } };
    }
    default: return null;
  }
}

/** Callbreak lets you look back at the last trick and at every card played this round. */
function Review({ t }: { t: TableView }) {
  const v = g(t);
  const last = v.lastTrick;
  return (
    <div class="cb-review">
      <h3>{tr('Last trick', 'Pichhla haath')}</h3>
      {last ? (
        <div class="cb-last">
          {last.cards.map((tc) => (
            <div class={'cb-lc' + (tc.seat === last.winner ? ' win' : '')}>
              <CardSvg card={tc.card} />
              <span>{nameOf(t, tc.seat)}{tc.seat === last.winner ? tr(', won', ', jeeta') : ''}</span>
            </div>
          ))}
        </div>
      ) : <p class="muted">{tr('No trick finished yet this round.', 'Is round mein abhi koi haath poora nahi hua.')}</p>}
      {last && <p class="center">{trickWhy(last.cards.map((x) => x.card), last.cards.find((x) => x.seat === last.winner)!.card, 0)}</p>}
      <h3>{tr('Cards gone this round', 'Is round mein khele gaye patte')}</h3>
      <div class="cb-played">
        {[0, 1, 2, 3].map((su) => {
          const cards = v.played.filter((c) => Math.floor(c / 13) === su).sort((a, b) => b - a);
          return <div class="cb-suit"><b><SuitIc s={su} /> {suits(su)}</b><span>{cards.length ? cards.map((c) => RANKS[c % 13 + 2]).join('  ') : tr('None yet', 'Abhi ek bhi nahi')}</span></div>;
        })}
      </div>
    </div>
  );
}

export const callbreakBoard: BoardDef = {
  Scene, Dock, Score, story,
  nextLabel: (t) => (g(t).phase === 'gameEnd' ? tr('See the result', 'Result dekho') : tr('Next round', 'Agla round')),
  advise: (t, a) => {
    const v = g(t); if (a.t === 'bid') return { text: tr(<>Bid <b>{a.n}</b>: your high cards and spades should win that many</>, <><b>{a.n}</b> bolo: bade patte aur Hukum itne haath dila denge</>) };
    if (a.t !== 'play') return null; const c = a.card as number; const cs = [...v.trick.map((x) => x.card), c]; const wins = bestIndex(cs) === cs.length - 1;
    return { card: c, text: !v.trick.length ? tr(<>Start with <K c={c} /></>, <><K c={c} /> se shuru karo</>) : wins ? (v.trick.length === 3 ? tr(<><K c={c} /> wins this trick</>, <><K c={c} /> se yeh haath tumhara</>) : tr(<><K c={c} /> takes the lead</>, <><K c={c} /> se tum aage</>)) : tr(<>You cannot win this one: give the small <K c={c} /></>, <>Yeh haath nahi milega: chhota <K c={c} /> de do</>) };
  },
  review: { label: () => tr('Last trick', 'Pichhla haath'), allowed: (t) => g(t).history.length > 0 || !!g(t).lastTrick, Panel: Review },
  seatNote: (t, s, short) => {
    const v = g(t); if (short) return v.bids[s] === null ? null : <><b class={v.won[s] >= (v.bids[s] ?? 99) ? 'plus' : ''}>{v.won[s]}</b>/{v.bids[s]}</>; if (v.bids[s] === null) return v.phase === 'bidding' ? (v.turn === s ? tr('Thinking', 'Soch vichar') : tr('Yet to bid', 'Bolna baaki')) : null;
    return tr(<>Won <b class={v.won[s] >= (v.bids[s] ?? 99) ? 'plus' : ''}>{v.won[s]}</b> of {v.bids[s]}</>, <>{v.bids[s]} mein <b class={v.won[s] >= (v.bids[s] ?? 99) ? 'plus' : ''}>{v.won[s]}</b> jeete</>);
  },
  react: (t, _prev, s, rel) => {
    const e = t.ev; const d = typeof e.seat === 'number' ? s.dolls[rel(e.seat)] : null;
    if (e.k === 'play') { d?.reach(s.world({ on: 'table', x: 0, z: 0 }), .55); if (typeof e.trickWinner === 'number') { const w = e.trickWinner; setTimeout(() => { s.dolls[rel(w)]?.cheer(1); s.fx.petals(s.world({ on: 'table', x: 0, z: 0, y: .1 }), 14); if (w === t.you) sfx.coin(); }, 900); } }
    else if (e.k === 'bid') d?.reach(null, .7, 'tap'); else if (isDeal(t)) s.dolls.forEach((x) => x?.lookAt(s.world({ on: 'table', x: 0, z: 0 })));
  },
  hint: (t) => { const v = g(t); return v.phase === 'bidding' ? tr('Say how many tricks you will win', 'Bolo kitne haath jeetoge') : ruleHint(v); },
  sound: (t) => { if (t.ev.k === 'play') sfx.card(); else if (t.ev.k === 'trick') sfx.collect(); else if (isDeal(t)) sfx.shuffle(); else if (t.ev.k === 'bid') sfx.chip(); },
  resultLine: (t) => { const v = g(t); const made = v.history.filter((r) => r.won[t.you] >= r.bids[t.you]).length; return tr(`You made your bid in ${made} of ${v.history.length} rounds and ended on ${fmtPoints(v.totals10[t.you])} points`, `${v.history.length} mein se ${made} round mein tumhari bid poori hui. Kul point ${fmtPoints(v.totals10[t.you])}`); },
  rules: () => ({
    title: tr('How to play Callbreak', 'Callbreak kaise khelte hain'),
    lines: tr([
      'Goal: Win at least as many tricks as you said you would. The most points after the last round wins.',
      'Trick: Each player plays one card. The highest card takes all four. That is one trick, and there are 13 in a round.',
      'Bid: Before each round, say how many tricks you will win, from 1 to 8.',
      'Follow: Play the same suit as the first card, and a higher one if you have it.',
      'Spades cut: Spades are always trumps. If you have no card of the suit, you must cut with a spade, higher than any spade already there if you can. The highest spade wins the trick.',
      'Points: Make your bid and you score it, plus 0.1 for each extra trick. Miss it and you lose as many points as you bid.',
      'New cards: Playing only with computer players, you may ask for new cards once a round, before you bid.',
      'Time: You have 30 seconds for each move, and everyone sees the ring run down.',
    ], [
      'Maqsad: Jitne haath bole, kam se kam utne jeeto. Aakhri round ke baad sabse zyada point wala jeetta hai.',
      'Haath: Har khiladi ek patta daalta hai. Sabse bada patta chaaron patte le jaata hai. Yeh ek haath hua. Ek round mein 13 haath hote hain.',
      'Bolna: Har round se pehle bolo ki kitne haath jeetoge, 1 se 8 tak.',
      'Rang dena: Pehle patte ka jo rang hai wahi do, aur ho sake toh usse bada do.',
      'Hukum kaat-ta hai: Hukum hamesha trump hai. Woh rang nahi hai toh Hukum se kaatna padega, aur pehle se Hukum pada ho toh ho sake toh usse bada. Sabse bada Hukum haath jeetta hai.',
      'Point: Bid poori hui toh utne point, aur har extra haath ka 0.1. Poori nahi hui toh utne hi point minus.',
      'Naye patte: Sirf computer ke saath khel rahe ho toh har round mein ek baar, bolne se pehle, naye patte maang sakte ho.',
      'Time: Har chaal ke liye 30 second, aur ghoomta hua gola sabko dikhta hai.',
    ]),
  }),
};
