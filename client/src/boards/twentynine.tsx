import type { ComponentChildren } from 'preact';
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { BoardDef, BoardProps } from './types';
import { fromDeck, heldCards, isDeal, layHand, trickGap, useHand } from './three';
import { Pin, usePieces } from '../three/host';
import type { Piece } from '../three/pieces';
import { TRICK } from './callbreak';
import { K, SuitIc, SUITS_HI, advice, list, nameOf, ne, nm, suit1, suits, vb, type Story } from './say';
import { Flag, OnCards, useLate } from './trick';
import { Icon } from '../ui/icons';
import { tr } from '../i18n';
import { ActBtn, Lbl } from './common';
import { CardSvg } from '../ui/bits';
import { sfx } from '../audio';
import { lit, on, pref } from '../khaas/core';
import { handOrder, tnSure } from '../khaas/tricks';
import { SUIT_PATH } from '../art/suits';
import { suitOf, makeCard, type Suit } from '../../../shared/src/cards';
import { adviseBid, points29, power29, sureSingle, DEAL_POINTS, MAX_BID, MIN_BID, type DealResult, type TwentyNineView } from '../../../shared/src/games/twentynine';
import type { TableView } from '../../../shared/src/protocol';

const g = (t: TableView) => t.g as TwentyNineView;
const teamOf = (seat: number) => seat % 2;
/** the suit's name with a capital, for headings and buttons */
const suitCap = (x: number) => tr(['Spades', 'Hearts', 'Clubs', 'Diamonds'][x], SUITS_HI[x]);

/** Hand order: spades, hearts, clubs, diamonds (colours alternate), strongest first in each suit. */
const sort29 = (h: number[]) => [...h].sort((a, b) => (suitOf(a) - suitOf(b)) || (power29(b) - power29(a)));
const pts = (n: number) => tr(`${n} ${n === 1 ? 'point' : 'points'}`, `${n} point`);
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const teamName = (t: TableView, tm: number) => (tm === teamOf(t.you) ? tr('Your team', 'Tumhari team') : tr('Opponents', 'Doosri team'));

/** Why a deal was scored the way it was, by the rules of this table. */
function dealReason(t: TableView, r: DealResult): string {
  const x = r.mult && r.mult > 1 ? (r.mult === 4 ? tr(' (redoubled, times 4)', ' (redouble, 4 guna)') : tr(' (doubled, times 2)', ' (double, 2 guna)')) : ''; const bt = teamOf(r.bidder), bn = teamName(t, bt), got = r.points[bt], half = Math.ceil(r.target / 2);
  switch (r.kind) {
    case 'singleWon': return tr(`${nameOf(t, r.single!)} played alone and won all 8 tricks: +3`, `${ne(t, r.single!)} akele khel ke aathon haath jeete: +3`);
    case 'singleLost': return tr(`${nameOf(t, r.single!)} played alone and lost a trick: −3`, `${ne(t, r.single!)} akele khela aur ek haath chala gaya: −3`);
    case 'allTricks': return tr(`${bn} took all 8 tricks: +2, and −2 for the team with none${x}`, `${bn} ne aathon haath jeete: +2, aur jise ek bhi nahi mila use −2${x}`);
    case 'allTricksLost': return tr(`The bidding team took no trick at all: −2, and +2 for the others${x}`, `Bolne wali team ko ek bhi haath nahi mila: −2, aur doosri team ko +2${x}`);
    case 'underHalf': return tr(`${got} points is less than half of ${r.target} (half is ${half}): −2${x}`, `${got} point, ${r.target} ke aadhe (${half}) se bhi kam: −2${x}`);
    case 'short': return tr(`${got} points: at least half, but short of ${r.target}: −1${x}`, `${got} point: aadha toh hua, par ${r.target} tak nahi pahunche: −1${x}`);
    case 'made': return tr(`${bn} needed ${r.target} and took ${got}: +1${x}`, `${bn} ko ${r.target} chahiye the, ${got} mile: +1${x}`);
    default: return r.made ? tr('The bidding team made it', 'Bolne wali team ne poora kar diya') : tr('The bidding team fell short', 'Bolne wali team se poora nahi hua');
  }
}

/** A suit drawn as SVG (no font glyphs). */
export function SuitIcon({ s, size = 18 }: { s: number; size?: number }) {
  return <svg class={`suit ${s % 2 ? 'red' : 'black'}`} width={size} height={size} viewBox="0 0 100 100" aria-label={suitCap(s)} role="img"><path d={SUIT_PATH[s]} /></svg>;
}

/** where the trump card lies, beside the bidder */
const TRUMP_AT = [{ x: .47, z: .45, r: -14 }, { x: -.80, z: -.26, r: 78 }, { x: .02, z: -.78, r: 6 }, { x: .82, z: -.12, r: 96 }];
/** tricks won by your team and by the opponents, and the two sixes that keep the score */
const PILE = [{ x: .80, z: .44, r: 8 }, { x: -.50, z: -.74, r: 82 }], SIX = [{ x: -.74, z: .42, r: 4 }, { x: .50, z: -.76, r: -5 }];

/* ------------------------------------------------------------------ table */

function Scene({ t, rel, geo, act, myTurn }: BoardProps) {
  const v = g(t); const my = teamOf(t.you); const deal = isDeal(t); const more = t.ev.k === 'trump' && !t.ev.voided; const hand = handOrder('twentynine', pref('twentynine', 'sort', 'suit'), sort29(v.hand), power29); const front = on('twentynine', 'lead') && v.trick.length > 0 && v.trick.length < (v.single !== null ? 3 : 4) ? v.trick[ahead(v.trick.map((x) => x.card), v.trumpRevealed ? v.trump : null)].seat : -1; const playing = myTurn && v.phase === 'playing' && v.can.play; const legal = new Set(v.legal);
  const { lift, tap } = useHand<number>(playing, (c) => legal.has(c), (c) => act({ t: 'play', card: c }), (c) => whyNot(v, c));
  const P: Piece[] = []; const first = (v.dealer + 1) % 4; const order = (s: number) => (s - first + 4) % 4; const key = `d${v.deal}`;
  // cards come round four at a time, as the game is dealt: four before the bidding and four after the trump is set
  const late = (i: number, s: number) => (deal ? (order(s) * 4 + i) * .05 : (order(s) * 4 + i - 4) * .05); const fresh = (i: number) => deal || (more && i >= 4);
  for (let s = 0; s < 4; s++) if (s !== t.you && v.sittingOut !== s) P.push(...heldCards({ seat: s, rel: rel(s), n: v.counts[s] - (v.seventh && v.bidder === s ? 1 : 0), key }).map((c, i) => (fresh(i) ? { ...c, from: fromDeck(), delay: late(i, s) } as Piece : c)));
  // tricks won lie crossed beside each team (on a phone the score line under the top bar is enough)
  if (!geo.phone) for (const team of [0, 1]) { const r = team === my ? 0 : 1; const p = PILE[r]; for (let j = 0; j < v.tricksWon[team]; j++) P.push({ t: 'card', k: `w${v.deal}-${team}-${j}`, c: -1, at: { on: 'table', x: p.x, z: p.z, y: .006 + j * .011, yaw: p.r + (j % 2 ? 90 : 0) + ((j * 37) % 9) - 4, up: false, s: .56 * (geo.tall ? 1.2 : 1) }, exit: fromDeck(), dur: .3 }); }
  const need = v.single !== null ? 3 : 4; const full = v.trick.length >= need && !!v.lastTrick; const done = useLate(`${v.deal}-${v.tricksWon[0] + v.tricksWon[1]}`, full, 620); const w = done && full ? v.lastTrick!.winner : -1; const lw = full ? v.lastTrick!.winner : -1; const wp = lw >= 0 ? PILE[teamOf(lw) === my ? 0 : 1] : null;
  const spotOf = (seat: number) => { const p = TRICK[rel(seat)]; return { x: p.x * trickGap(geo).x, z: p.z * trickGap(geo).z - .02 }; };
  v.trick.forEach((tc, i) => { const p = TRICK[rel(tc.seat)]; const cut = v.trumpRevealed && v.trump !== null && suitOf(tc.card) === v.trump && suitOf(v.trick[0].card) !== v.trump; P.push({ t: 'card', k: `c${v.deal}-${tc.card}`, c: tc.card, at: { on: 'table', x: p.x * trickGap(geo).x, z: p.z * trickGap(geo).z - .02, y: i * .005, yaw: p.r + ((tc.card * 37) % 9) - 4, s: geo.cs, up: true, prop: 9 }, from: { on: 'seat', seat: rel(tc.seat) }, exit: wp ? { on: 'table', x: wp.x, z: wp.z, y: .09, up: false, s: .56, yaw: wp.r } : fromDeck(), delay: 0, dur: .34, glow: w >= 0 ? (tc.seat === w ? 1 : 0) : tc.seat === front ? .6 : cut ? .5 : 0, dim: w >= 0 && tc.seat !== w ? .5 : 0 }); });
  // the trump card, a two of the suit as players use at home: face down beside the bidder until someone asks for it
  const setAside = v.bidder !== null && v.trumpSet && v.single === null && v.phase !== 'bidding' && v.phase !== 'trump'; const shown = (v.trumpRevealed || v.phase === 'dealEnd') && v.trump !== null; const tp = v.bidder !== null ? TRUMP_AT[rel(v.bidder)] : null; const k = geo.phone ? { x: 1.12, z: 1.12 } : geo.tall ? { x: .92, z: 1.06 } : { x: 1, z: 1 };
  if (setAside && tp) P.push({ t: 'card', k: `tr${v.deal}`, c: shown ? makeCard(v.trump as Suit, 2) : -1, at: { on: 'table', x: tp.x * k.x, z: tp.z * k.z, y: .003, yaw: tp.r, s: (geo.phone ? .56 : .78) * geo.cs, up: shown }, from: { on: 'seat', seat: rel(v.bidder!) }, exit: fromDeck(), dur: .5 });
  // the score is kept the old way: a six covered by another card, one pip opened for each game point
  if (!geo.phone) for (const team of [0, 1]) { const us = team === my; const gp = v.gamePoints[team]; const n = Math.min(6, Math.abs(gp)); const { x, z, r: y } = SIX[us ? 0 : 1]; const c6 = makeCard((gp < 0 ? (us ? 0 : 2) : us ? 1 : 3) as Suit, 6); const s = .60 * (geo.tall ? 1.2 : 1); const sh = SHOW[n]; P.push({ t: 'card', k: `s6-${team}-${gp < 0 ? 'b' : 'r'}`, c: c6, at: { on: 'table', x: x * k.x, z: z * k.z, y: .002, yaw: y, s, up: true } }, { t: 'card', k: `s0-${team}`, c: -1, at: { on: 'table', x: x * k.x + sh.x * s, z: z * k.z + sh.z * s, y: .005, yaw: y + sh.r, s, up: false }, dur: .6 }); }
  const mine = `c${v.deal}-`; const seven = v.seventh && v.bidder === t.you;
  const laid = layHand({ W: geo.W, H: geo.H, lift: lift !== null ? mine + lift : null, cards: hand.map((c, i) => ({ k: mine + c, c, dim: (playing && !legal.has(c)) || v.sittingOut === t.you ? .55 : 0, ...lit(c, playing && advice.value?.card === c, on('twentynine', 'boss') && tnSure(v, c)), tap: () => tap(c), from: fromDeck(), delay: deal ? late(i, t.you) : more ? late(4 + (i % 4), t.you) : 0 })) }); P.push(...laid);
  usePieces(P);
  const e = t.ev; const showSummary = useLate(`e${v.history.length}`, v.phase === 'dealEnd' && v.history.length > 0 && !t.over, 2400); const callAt = typeof e.seat === 'number' ? geo.spot(rel(e.seat), .5) : { x: 0, z: 0 };
  let tl: JSX.Element | string = '';
  if (v.trump !== null && shown) tl = <>{tr('Trump', 'Trump')}: <SuitIcon s={v.trump} size={17} /> {suitCap(v.trump)}</>; else if (v.trump !== null && v.bidder === t.you) tl = <><SuitIcon s={v.trump} size={17} /> {tr('Your secret trump', 'Tumhara chhupa trump')}</>; else tl = v.bySeventh ? tr('Seventh card is trump', 'Saatvan patta trump') : tr('Hidden trump', 'Chhupa trump');
  return (
    <>
      <Tally t={t} trump={setAside && geo.phone && !geo.tall && !seven ? tl : null} />
      {on('twentynine', 'pts') && <OnCards laid={laid} mark={(c) => points29(c) || null} />}
      {on('twentynine', 'boss') && <OnCards laid={laid} low mark={(c) => (tnSure(v, c) ? <Icon name="star" size={13} /> : null)} />}
      {v.phase === 'bidding' && (
        <Pin at={{ on: 'table', x: 0, z: -.06 }} ay={.5} class="cloth-note" key={`b${v.bid}`}>
          {v.bid === null ? <><b>{tr('Deal', 'Deal')} {v.deal}</b><span>{tr(`bids start at ${MIN_BID}`, `boli ${MIN_BID} se shuru`)}</span></> : <><b class="big">{v.bid}</b><span>{tr(`highest bid: ${nameOf(t, v.bidder!)}`, `sabse badi boli: ${nameOf(t, v.bidder!)}`)}</span></>}
        </Pin>
      )}
      {v.phase === 'trump' && v.bidder !== t.you && <Pin at={{ on: 'table', x: 0, z: -.06 }} ay={.5} class="cloth-note"><b>{v.bid}</b><span>{tr(`${nameOf(t, v.bidder!)} is choosing the trump`, `${nameOf(t, v.bidder!)} ki baari: trump chunna`)}</span></Pin>}
      {v.phase === 'declare' && v.turn >= 0 && e.k !== 'single' && <Pin at={{ on: 'table', x: 0, z: -.06 }} ay={.5} class="cloth-note"><b>{tr('Single or Double?', 'Single ya Double?')}</b><span>{v.doubled ? tr(`${nameOf(t, v.doubledBy!)} doubled, ${nm(t, v.bidder!)} may redouble`, `${ne(t, v.doubledBy!)} double kiya, ab ${nm(t, v.bidder!)} chahe toh redouble`) : tr(`${nameOf(t, v.turn)} ${v.turn === t.you ? 'decide' : 'decides'}`, `${v.turn === t.you ? 'tum bolo' : `${nameOf(t, v.turn)} ki baari`}`)}</span></Pin>}
      {setAside && tp && (seven || !geo.phone || geo.tall) && <Pin at={{ on: 'table', x: tp.x * k.x, z: tp.z * k.z }} ay={geo.low || (!geo.tall && geo.H < 760) ? 1 : 0} dy={geo.phone && tp.z < -.5 ? -30 : geo.tall ? 24 : geo.low || geo.H < 760 ? -22 : 28} class={'tiny-note' + (shown ? ' win' : '')} key={`tl${v.deal}${shown}`}><b>{seven && !shown ? tr('Your seventh card', 'Tumhara saatvan patta') : tl}</b></Pin>}
      {w >= 0 && !showSummary && v.trick.map((x) => { const q = spotOf(x.seat), n = points29(x.card); return x.seat === w ? <Flag at={{ on: 'table', ...q, y: .06 }} dy={geo.phone && geo.tall ? -44 : geo.tall ? -34 : -40} key={`f${x.seat}`}>{tr('Highest', 'Sabse bada')}{n ? `, ${n}` : ''}</Flag> : n ? <Pin at={{ on: 'table', ...q, y: .04 }} ay={.5} class="pt-tag" key={`p${x.seat}`}><b>+{n}</b></Pin> : null; })}
      {(e.k === 'single' || e.k === 'double' || e.k === 'redouble' || e.k === 'pair') && <Pin at={{ on: 'table', x: callAt.x, z: callAt.z, y: .35 }} class="callout" key={t.seq}><b>{e.k === 'pair' ? tr(`Pair! Target is now ${e.target}`, `Jodi! Ab ${e.target} chahiye`) : e.k === 'single' ? 'Single!' : e.k === 'double' ? 'Double!' : 'Redouble!'}</b></Pin>}
      {e.k === 'reveal' && v.trump !== null && <Pin at={{ on: 'table', x: 0, z: 0, y: .5 }} class="callout" key={t.seq}><b>{tr(`Trump is ${suits(v.trump)}`, `Trump hai ${suits(v.trump)}`)}</b></Pin>}
      {e.k === 'trump' && e.voided && <VoidBanner t={t} />}
      {showSummary && <DealSummary t={t} />}
    </>
  );
}
/** how the cover lies on the six for 0 to 6 open pips */
const SHOW = [{ x: 0, z: 0, r: 0 }, { x: .13, z: .10, r: 24 }, { x: 0, z: .125, r: 0 }, { x: .12, z: .17, r: 20 }, { x: 0, z: .235, r: 0 }, { x: .11, z: .29, r: 17 }, { x: 0, z: .36, r: 0 }];

/** The two teams' scores: card points this deal against what they need, and game points out of six. */
function Tally({ t, trump }: { t: TableView; trump?: ComponentChildren }) {
  const v = g(t); const my = teamOf(t.you); const bidTeam = v.bidder !== null && v.phase !== 'bidding' && v.single === null ? teamOf(v.bidder) : null;
  const row = (tm: number) => {
    const need = bidTeam === null ? null : bidTeam === tm ? v.target : DEAL_POINTS + 1 - v.target; const got = v.points[tm], gp = v.gamePoints[tm]; const solo = v.single !== null && teamOf(v.single) === tm;
    return (
      <div class={'ty-row ' + (tm === my ? 'us' : 'them')}>
        <span class="ty-n">{teamName(t, tm)}</span>
        <span class="ty-pt"><b class={need !== null && got >= need ? 'made' : ''}>{solo ? v.tricksWon[tm] : got}</b><small>{solo ? tr(<>of 8<i> tricks</i></>, <><i>haath, </i>8 mein</>) : need === null ? <i>point</i> : tr(<>of {need}<i>{bidTeam === tm ? ', the bid' : ' to stop it'}</i></>, <><i>{bidTeam === tm ? 'boli ke liye ' : 'rokne ko '}</i>{need} chahiye</>)}</small></span>
        <span class="ty-pips" role="img" aria-label={`Game ${gp} of ${v.goal}`}>{[1, 2, 3, 4, 5, 6].slice(0, v.goal).map((i) => <i class={gp >= i ? 'up' : -gp >= i ? 'down' : ''} />)}<em>{gp}/{v.goal}</em></span>
      </div>
    );
  };
  return <div class="tally board">{row(my)}{row(1 - my)}{trump && <div class="ty-tr">{trump}</div>}{v.doubled > 0 && <div class="ty-x">{v.doubled === 2 ? tr('Redoubled: this deal counts four times', 'Redouble: yeh deal 4 guna ginegi') : tr('Doubled: this deal counts twice', 'Double: yeh deal 2 guna ginegi')}</div>}</div>;
}

/** A hand without a single trump card cancels the deal: say who and what, then the cards are shuffled again. */
function VoidBanner({ t }: { t: TableView }) {
  const noTrump = (t.ev.noTrump as number[]) ?? [];
  const noPoints = (t.ev.noPoints as number[]) ?? [];
  const suit = t.ev.trump as number;
  const names = (xs: number[]) => list(xs.map((s, i) => (i ? nm(t, s) : nameOf(t, s))));
  return (
    <div class="mid-panel board verdict">
      <div class="rs-title">{tr('Cards are shuffled again', 'Patte phir se baatenge')}</div>
      {noTrump.length > 0 && <p>{tr(<>Trump was <SuitIcon s={suit} size={16} /> {suits(suit)}, and both opponents of the bidder, {names(noTrump)}, had no {suit1(suit)} at all.</>, <>Trump <SuitIcon s={suit} size={16} /> {suits(suit)} tha, aur saamne wale dono, {names(noTrump)}, ke paas ek bhi {suit1(suit)} nahi tha.</>)}</p>}
      {noPoints.length > 0 && <p>{tr(`${names(noPoints)} had no point card at all: no Jack, 9, Ace or 10.`, `${names(noPoints)} ke paas ek bhi point wala patta nahi tha: na J, na 9, na A, na 10.`)}</p>}
      <p>{tr('By the rules nobody loses anything. The same dealer deals again.', 'Rule ke hisaab se kisi ka kuch nahi kata. Wahi dealer phir se baatega.')}</p>
    </div>
  );
}

/** The order in 29 surprises everyone the first time: J, 9, A, 10, K, Q, 8, 7. */
function trickWhy29(cards: number[], win: number, trump: number | null): Story['why'] {
  const led = suitOf(cards[0]), w = suitOf(win); if (trump !== null && w === trump && led !== trump) return tr(<><K c={win} /> is a trump, and a trump beats every {suit1(led)}</>, <><K c={win} /> trump hai, aur trump har {suit1(led)} ko kaat-ta hai</>);
  if (!cards.some((c) => suitOf(c) === w && c % 13 > win % 13)) return tr(<><K c={win} /> is the highest {suit1(w)} here</>, <><K c={win} /> yahan sabse bada {suit1(w)}</>);
  return cards.some((c) => suitOf(c) !== led) ? tr(<><K c={win} /> is the highest {suit1(led)}. In 29 the order is J, 9, A, 10, K, Q, 8, 7</>, <><K c={win} /> sabse bada {suit1(led)} hai. 29 mein: J, 9, A, 10, K, Q, 8, 7</>) : tr(<><K c={win} /> is highest. In 29 the order is J, 9, A, 10, K, Q, 8, 7</>, <><K c={win} /> sabse bada. 29 mein kram: J, 9, A, 10, K, Q, 8, 7</>);
}

function story(t: TableView): Story | null {
  const v = g(t), e = t.ev; const s = typeof e.seat === 'number' ? e.seat : -1; const you = s === t.you; const who = s >= 0 ? nameOf(t, s) : '';
  switch (e.k) {
    case 'start': case 'deal': return { text: tr(`Deal ${v.deal}: 4 cards each`, `Deal ${v.deal}: sabko 4 patte`), why: tr('Now the teams bid: how many of the 29 points will you take?', 'Ab boli lagegi: 29 mein se kitne point loge?') };
    case 'redeal': return { seat: s >= 0 ? s : undefined, text: e.asked ? tr(`${who} asked for new cards`, `${ne(t, s)} naye patte maange`) : tr(`Deal ${v.deal} is dealt again`, `Deal ${v.deal} phir se bant rahi hai`) };
    case 'bid': return { seat: s, text: tr(`${who} bid ${e.bid}`, `${ne(t, s)} ${e.bid} bola`), why: tr(`${teamOf(s) === teamOf(t.you) ? 'Your team' : 'The other team'} must take ${e.bid} points`, `${teamOf(s) === teamOf(t.you) ? 'Tumhari team' : 'Doosri team'} ko ${e.bid} point lene honge`) };
    case 'pass': {
      if (e.declare) return { seat: s, text: v.doubled === 1 && v.bidder === s ? tr(`${who} did not redouble`, `${ne(t, s)} redouble nahi kiya`) : tr(`${who} passed: a normal deal`, `${ne(t, s)} pass kiya: normal deal`) };
      const done = e.done && v.bidder !== null; return { seat: s, text: tr(`${who} passed`, `${ne(t, s)} pass kiya`), why: done ? tr(`${nameOf(t, v.bidder!)} won the bid at ${v.bid} and ${v.bidder === t.you ? 'choose' : 'chooses'} the trump`, `Boli ${v.bid} pe ${v.bidder === t.you ? 'tumhari' : `${nameOf(t, v.bidder!)} ki`}. Ab trump chunna hai`) : undefined };
    }
    case 'single': return { seat: s, tone: 'ask', text: tr(`${who} called Single`, `${ne(t, s)} Single bola`), why: tr(`${you ? 'You play' : 'Plays'} alone, without a trump, and must win all 8 tricks: +3 or −3`, 'Akele, bina trump ke, aathon haath jeetne honge: +3 ya −3') };
    case 'double': return { seat: s, tone: 'ask', text: tr(`${who} doubled`, `${ne(t, s)} double kiya`), why: tr('This deal counts twice', 'Yeh deal 2 guna ginegi') };
    case 'redouble': return { seat: s, tone: 'ask', text: tr(`${who} redoubled`, `${ne(t, s)} redouble kiya`), why: tr('This deal counts four times', 'Yeh deal 4 guna ginegi') };
    case 'trump': return e.voided ? { tone: 'ask', text: tr('This deal does not count', 'Yeh deal nahi ginegi'), why: tr('The cards are shuffled again', 'Patte phir se baatenge') }
      : { seat: s, text: e.seventh ? tr(`${who} left the trump to the seventh card`, `${ne(t, s)} saatvan patta trump rakha`) : tr(`${who} chose a secret trump`, `${ne(t, s)} chhupa trump chun liya`), why: tr('4 more cards each. The trump opens when someone asks for it', 'Sabko 4 patte aur. Trump tab khulega jab koi maangega') };
    case 'reveal': return { seat: s, tone: 'ask', text: e.auto ? tr(<>The seventh card opens: trump is <SuitIc s={e.suit as number} /> {suits(e.suit as number)}</>, <>Saatvan patta khula: trump <SuitIc s={e.suit as number} /> {suits(e.suit as number)}</>) : tr(<>{who} asked for trump: <SuitIc s={e.suit as number} /> {suits(e.suit as number)}</>, <>{ne(t, s)} trump khulwaya: <SuitIc s={e.suit as number} /> {suits(e.suit as number)}</>), why: tr(`From now on a ${suit1(e.suit as number)} beats every other suit`, `Ab se ${suit1(e.suit as number)} baaki sab rang ko kaatega`) };
    case 'pair': { const up = teamOf(s) !== teamOf(v.bidder ?? 0); return { seat: s, tone: 'win', text: tr(`${who} showed King and Queen of trump`, `${ne(t, s)} trump ka Raja Rani dikhaya`), why: up ? tr(`The bidders now need 4 more: ${e.target}`, `Ab bolne wali team ko 4 zyada chahiye: ${e.target}`) : tr(`Their team now needs only ${e.target}`, `Ab unki team ko sirf ${e.target} chahiye`) }; }
    case 'play': {
      const c = e.card as number; const cs = v.trick.map((x) => x.card); const at = cs.indexOf(c); const led = suitOf(cs[0] ?? c); const n = points29(c);
      const worth = n ? tr(`Worth ${pts(n)}`, `Is patte ke ${pts(n)}`) : ''; const trump = v.trumpRevealed ? v.trump : null;
      const why = at <= 0 ? tr(<>Everyone must follow with {suits(led)} <SuitIc s={led} /></>, <>Ab sabko {suits(led)} <SuitIc s={led} /> dena hoga</>) : suitOf(c) !== led ? (trump !== null && suitOf(c) === trump ? tr(<>No {suit1(led)}: cuts with trump</>, <>{suit1(led)} nahi tha: trump se kaata</>) : tr(<>No {suit1(led)}: this card cannot win</>, <>{suit1(led)} nahi tha: yeh patta jeet nahi sakta</>)) : undefined;
      const base: Story = { seat: s, text: tr(<>{who} played <K c={c} /></>, <>{ne(t, s)} <K c={c} /> khela</>), why: why ?? (worth || undefined) };
      if (typeof e.trickWinner !== 'number' || !v.lastTrick) return base;
      const w = e.trickWinner, lt = v.lastTrick, p = Number(e.points), us = teamOf(w) === teamOf(t.you); const wc = lt.cards.find((x) => x.seat === w)!.card; const r = e.dealOver ? v.history[v.history.length - 1] : null; const tot = (r ? r.points : v.points)[teamOf(w)];
      return { ...base, then: { seat: w, tone: us ? 'win' : 'bad', text: tr(`${nameOf(t, w)} ${vb(t, w, 'take', 'takes')} the trick: ${pts(p)} for ${us ? 'your team' : 'the other team'}`, `Yeh haath ${w === t.you ? 'tumhara' : `${nameOf(t, w)} ka`}: ${us ? 'tumhari team' : 'doosri team'} ko ${pts(p)}`), why: <>{trickWhy29(lt.cards.map((x) => x.card), wc, trump)}{e.lastTrickBonus ? tr('. The last trick gives 1 extra', '. Aakhri haath ka 1 extra') : ''}</>, gains: [{ seat: w, good: us, text: tr(`+${p}, now ${tot}`, `+${p}, ab ${tot}`) }] } };
    }
    default: return null;
  }
}

const ko29 = (t: TableView, s: number) => (s === t.you ? 'Tumhe' : `${nameOf(t, s)} ko`);
/** 29 lets you look back only at the last trick. */
function LastTrick({ t }: { t: TableView }) {
  const v = g(t);
  const last = v.lastTrick;
  if (!last) return <p class="muted">{tr('No trick finished yet this deal.', 'Is deal mein abhi koi haath poora nahi hua.')}</p>;
  return (
    <div class="cb-review">
      <div class="cb-last">
        {last.cards.map((tc) => (
          <div class={'cb-lc' + (tc.seat === last.winner ? ' win' : '')}>
            <CardSvg card={tc.card} />
            <span>{nameOf(t, tc.seat)}{points29(tc.card) ? `, ${points29(tc.card)}` : ''}{tc.seat === last.winner ? tr(', won', ', jeeta') : ''}</span>
          </div>
        ))}
      </div>
      <p class="center">{trickWhy29(last.cards.map((x) => x.card), last.cards.find((x) => x.seat === last.winner)!.card, v.trumpRevealed ? v.trump : null)}</p>
      <p class="muted small center">{tr(`${nameOf(t, last.winner)} took ${pts(last.points)}. In 29 only the last trick may be looked at.`, `${ko29(t, last.winner)} ${pts(last.points)} mile. 29 mein sirf pichhla haath dekh sakte ho.`)}</p>
    </div>
  );
}

function DealSummary({ t }: { t: TableView }) {
  const v = g(t);
  const r = v.history[v.history.length - 1];
  const my = teamOf(t.you);
  const ch = r.change ?? [0, 0];
  const good = ch[my] > ch[1 - my] || (ch[my] === ch[1 - my] && ch[my] >= 0);
  const single = r.single ?? null;
  const verdict = single !== null
    ? (teamOf(single) === my ? (r.made ? tr('Your single came off!', 'Tumhara Single ho gaya!') : tr('Your single failed', 'Tumhara Single nahi hua')) : (r.made ? tr('They won their single', 'Unka Single ho gaya') : tr('You broke their single', 'Tumne unka Single tod diya')))
    : r.kind === 'allTricks' || r.kind === 'allTricksLost'
      ? ((r.tricksWon?.[my] ?? 0) === 8 ? tr('Your team took all 8 tricks!', 'Tumhari team ne aathon haath jeete!') : tr('They took all 8 tricks', 'Unhone aathon haath jeete'))
      : teamOf(r.bidder) === my ? (r.made ? tr('Your team made the bid', 'Tumhari team ne boli poori ki') : tr('Your team missed the bid', 'Tumhari team se boli poori nahi hui')) : (r.made ? tr('They made their bid', 'Unhone apni boli poori ki') : tr('You stopped them!', 'Tumne unhe rok diya!'));
  return (
    <div class="mid-panel board deal-sum">
      <div class={'rs-title ' + (good ? 'good' : 'bad')}>{verdict}</div>
      <div class="ds-line">
        {single !== null ? tr(<>{nameOf(t, single)} played Single, no trump</>, <>{ne(t, single)} Single khela, bina trump</>) : <>{tr(`${nameOf(t, r.bidder)} bid ${r.bid}`, `${ne(t, r.bidder)} ${r.bid} bola`)}{r.target !== r.bid ? tr(` (${r.target} after the pair)`, ` (jodi ke baad ${r.target})`) : ''}, trump <SuitIcon s={r.trump} size={15} /> {suits(r.trump)}</>}
      </div>
      <div class="ds-why">{dealReason(t, r)}</div>
      <div class="ds-grid">
        {[my, 1 - my].map((tm) => <div class={tm === my ? 'us' : 'them'}><span>{teamName(t, tm)}</span><b class={ch[tm] > 0 ? 'plus' : ch[tm] < 0 ? 'minus' : ''}>{signed(ch[tm])}</b><small>{tr(`${r.points[tm]} card points, ${r.tricksWon?.[tm] ?? 0} tricks`, `${r.points[tm]} point, ${r.tricksWon?.[tm] ?? 0} haath`)}</small><em>{tr('Game', 'Game')} {r.gamePoints[tm]}/6</em></div>)}
      </div>
      <div class="dp-foot">{tr(`Deals go on until a team reaches ${v.goal}/${v.goal}. A team that falls to −${v.goal}/${v.goal} loses.`, `Jab tak koi team ${v.goal}/${v.goal} na pahunche, khel chalta rahega. −${v.goal}/${v.goal} pe girne wali team haar jaati hai.`)}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ dock */

function Dock({ t, act }: BoardProps) {
  const v = g(t);
  if (v.phase === 'bidding' && (v.can.bid || v.can.pass)) return <BidPanel t={t} act={act} />;
  if (v.can.trump) return <TrumpPanel t={t} act={act} />;
  if (v.phase === 'declare' && v.can.pass) return <DeclarePanel t={t} act={act} />;
  if (v.can.reveal || v.can.pair) return <PlayActions t={t} act={act} />;
  if (v.sittingOut === t.you) return <span class="hand-tag">{tr(<>Your partner plays <b>Single</b>, you sit this deal out</>, <>Tumhare partner ka <b>Single</b>: is deal mein tum baitho</>)}</span>;
  return null;
}

function BidPanel({ t, act }: { t: TableView; act: (a: unknown) => void }) {
  const v = g(t);
  const [sent, setSent] = useState(false);
  useEffect(() => setSent(false), [t.seq]);
  const idea = adviseBid(v);
  const partner = (t.you + 2) % 4;
  const nums: number[] = [];
  for (let n = v.can.minBid; n <= MAX_BID; n++) nums.push(n);
  const suggest = idea.t === 'bid' ? idea.n : null;
  const handPts = v.hand.reduce((n, c) => n + points29(c), 0);
  const send = (a: unknown) => { setSent(true); sfx.click(); act(a); setTimeout(() => setSent(false), 1500); };
  return (
    <div class="dock-panel bid29">
      <div class="dp-title">{v.bid === null ? tr('How many points will your team take?', 'Tumhari team kitne point legi?') : tr(`Go above ${v.bid}, or pass`, `${v.bid} se upar bolo, ya pass karo`)}</div>
      {v.can.bid && (
        <div class="bid-grid many">
          {nums.map((n) => <button class={'bid-btn' + (n === suggest ? ' hint' : '')} disabled={sent} aria-label={`Bid ${n}`} onClick={() => send({ t: 'bid', n })}>{n}</button>)}
          <button class="bid-btn pass" disabled={sent} onClick={() => send({ t: 'pass' })}>Pass</button>
        </div>
      )}
      {!v.can.bid && <div class="act-row"><ActBtn kind="glass" disabled={sent} onClick={() => send({ t: 'pass' })}><Lbl a="Pass" b={tr('28 is the top', '28 sabse upar hai')} /></ActBtn></div>}
      <div class="dp-foot">{tr(`Your four cards hold ${pts(handPts)}.`, `Tumhare chaar patton mein ${pts(handPts)}.`)} {suggest ? tr(`We suggest ${suggest}.`, `Hamari salah: ${suggest}.`) : v.bidder === partner ? tr('Your partner holds the bid.', 'Boli tumhare partner ki hai.') : tr('Passing looks safe.', 'Pass karna theek rahega.')}{v.bid === null ? tr(' If all pass, the first bidder must take 16.', ' Sab pass karein toh pehle wale ko 16 lena padega.') : ''}</div>
    </div>
  );
}

function TrumpPanel({ t, act }: { t: TableView; act: (a: unknown) => void }) {
  const v = g(t);
  const [sent, setSent] = useState(false);
  useEffect(() => setSent(false), [t.seq]);
  const stats = [0, 1, 2, 3].map((s) => {
    const cs = v.hand.filter((c) => suitOf(c) === s);
    return { s, n: cs.length, p: cs.reduce((a, c) => a + points29(c), 0), score: cs.length * 10 + cs.reduce((a, c) => a + power29(c), 0) };
  });
  const best = stats.reduce((a, b) => (b.score > a.score ? b : a)).s;
  const go = (a: unknown) => { setSent(true); sfx.pop(); act(a); setTimeout(() => setSent(false), 1500); };
  return (
    <div class="dock-panel trump-panel">
      <div class="dp-title">{tr(`You won the bid at ${v.bid}. Choose the trump`, `Boli ${v.bid} pe tumhari. Ab trump chuno`)}</div>
      <div class="suit-row">
        {stats.map(({ s, n, p }) => (
          <button class={'suit-btn' + (s === best ? ' hint' : '')} disabled={sent} aria-label={`Trump ${suitCap(s)}`} onClick={() => go({ t: 'trump', suit: s as Suit })}>
            <SuitIcon s={s} size={34} /><b>{suitCap(s)}</b><small>{n ? tr(`${n} ${n === 1 ? 'card' : 'cards'}, ${p} pt`, `${n} patte, ${p} pt`) : tr('none', 'ek bhi nahi')}</small>
          </button>
        ))}
        <button class="suit-btn seven" disabled={sent} aria-label="Leave the trump to your seventh card" onClick={() => go({ t: 'trump', seventh: true })}><i>7th</i><b>{tr('Seventh card', 'Saatvan patta')}</b><small>{tr('leave it to luck', 'kismat pe chhodo')}</small></button>
      </div>
      <div class="dp-foot">{tr('Only you see the trump until someone asks for it. The seventh card stays hidden from you too.', 'Jab tak koi maange nahi, trump sirf tumhe dikhega. Saatvan patta tumse bhi chhupa rahega.')}</div>
    </div>
  );
}

function DeclarePanel({ t, act }: { t: TableView; act: (a: unknown) => void }) {
  const v = g(t);
  const [sent, setSent] = useState(false);
  const [sure, setSure] = useState(false);
  useEffect(() => { setSent(false); setSure(false); }, [t.seq]);
  const send = (a: unknown) => { setSent(true); sfx.click(); act(a); setTimeout(() => setSent(false), 1500); };
  const strong = sureSingle(v.hand);
  return (
    <div class="dock-panel decl-panel">
      <div class="dp-title">{v.can.redouble ? tr(`${nameOf(t, v.doubledBy!)} doubled your bid of ${v.target}`, `${ne(t, v.doubledBy!)} tumhari ${v.target} ki boli double kar di`) : tr(`${nameOf(t, v.bidder!)} bid ${v.target}. Any call before the first card?`, `${ne(t, v.bidder!)} ${v.target} bola. Pehle patte se pehle kuch bolna hai?`)}</div>
      <div class="act-row">
        <ActBtn kind="glass" disabled={sent} onClick={() => send({ t: 'pass' })}><Lbl a={v.can.redouble ? tr('Play on', 'Khelo') : 'Pass'} b={v.can.redouble ? tr('counts twice', '2 guna') : tr('normal deal', 'normal deal')} /></ActBtn>
        {v.can.double && <ActBtn kind="red" disabled={sent} onClick={() => send({ t: 'double' })}><Lbl a="Double" b={tr('counts twice', '2 guna')} /></ActBtn>}
        {v.can.redouble && <ActBtn kind="red" disabled={sent} onClick={() => send({ t: 'redouble' })}><Lbl a="Redouble" b={tr('counts four times', '4 guna')} /></ActBtn>}
        {v.can.single && <ActBtn kind={strong ? 'green' : 'gold'} disabled={sent} onClick={() => (sure || strong ? send({ t: 'single' }) : setSure(true))}><Lbl a={sure && !strong ? tr('Tap again', 'Phir dabao') : 'Single'} b={sure && !strong ? tr('to play alone', 'akele khelne ko') : tr('+3 or −3', '+3 ya −3')} /></ActBtn>}
      </div>
      <div class="dp-foot">{strong && v.can.single ? tr('Your cards are the top of every suit you hold: nobody can stop a Single.', 'Tumhare patte har rang mein sabse upar hain: Single koi nahi rok sakta.') : v.can.single ? tr('Single: you play alone without a trump and must win all 8 tricks.', 'Single: tum akele, bina trump ke, aur aathon haath jeetne honge.') : tr('Redouble only if you are sure of your bid.', 'Redouble tabhi karo jab boli pakki ho.')}</div>
    </div>
  );
}

function PlayActions({ t, act }: { t: TableView; act: (a: unknown) => void }) {
  const v = g(t);
  const [sent, setSent] = useState(false);
  useEffect(() => setSent(false), [t.seq]);
  const my = teamOf(t.you); const bidTeam = v.bidder !== null ? teamOf(v.bidder) : my;
  const newTarget = bidTeam === my ? Math.max(MIN_BID, v.target - 4) : Math.min(MAX_BID, v.target + 4);
  const send = (a: unknown) => { setSent(true); act(a); setTimeout(() => setSent(false), 1500); };
  return (
    <div class="act-row">
      {v.can.reveal && <ActBtn kind="gold" disabled={sent} onClick={() => send({ t: 'reveal' })}><Lbl a={tr('Ask for trump', 'Trump khulwao')} b={tr('then play one if you have it', 'phir ho toh wahi khelna hoga')} /></ActBtn>}
      {v.can.pair && <ActBtn kind="green" disabled={sent} onClick={() => { sfx.coin(); send({ t: 'pair' }); }}><Lbl a={tr('Show King and Queen', 'Raja Rani dikhao')} b={tr(`target ${v.target} to ${newTarget}`, `${v.target} se ${newTarget}`)} /></ActBtn>}
    </div>
  );
}

/* ------------------------------------------------------------------ score */

function Score({ t }: { t: TableView }) {
  const v = g(t);
  const my = teamOf(t.you);
  return (
    <div class="score-scroll">
      <table class="score">
        <thead><tr><th>Deal</th><th>{tr('Bidder', 'Kisne bola')}</th><th>{tr('Bid', 'Boli')}</th><th>Trump</th><th>{teamName(t, my)}</th><th>{teamName(t, 1 - my)}</th><th>{tr('Result', 'Kya hua')}</th><th>+/−</th><th>Game</th></tr></thead>
        <tbody>
          {v.history.map((r) => {
            const ours = teamOf(r.bidder) === my;
            const ch = r.change ?? [0, 0];
            const res = r.single != null ? (r.made ? tr('Single won', 'Single hua') : tr('Single lost', 'Single gaya'))
              : r.kind === 'allTricks' || r.kind === 'allTricksLost' ? tr('All 8 tricks', 'Aathon haath')
              : r.kind === 'underHalf' ? tr('Under half', 'Aadhe se kam') : r.made ? tr('Made', 'Poori') : tr('Missed', 'Adhoori');
            return (
              <tr>
                <td>{r.deal}</td>
                <td class={ours ? 'plus' : ''}>{nameOf(t, r.bidder)}</td>
                <td>{r.bid}{r.target !== r.bid ? <small>{tr(` to ${r.target}`, ` se ${r.target}`)}</small> : null}</td>
                <td><SuitIcon s={r.trump} size={16} /></td>
                <td>{r.points[my]}</td>
                <td>{r.points[1 - my]}</td>
                <td class={ch[my] >= ch[1 - my] ? 'plus' : 'minus'}>{res}{r.mult && r.mult > 1 ? ` ×${r.mult}` : ''}</td>
                <td>{signed(ch[my])} : {signed(ch[1 - my])}</td>
                <td>{r.gamePoints[my]}/{v.goal} : {r.gamePoints[1 - my]}/{v.goal}</td>
              </tr>
            );
          })}
          {!v.history.length && <tr><td colSpan={9} class="muted">{tr('No deal finished yet.', 'Abhi koi deal poori nahi hui.')}</td></tr>}
          <tr class="total"><td colSpan={4}>{tr('Total', 'Kul')}</td><td>{v.matchPoints[my]}</td><td>{v.matchPoints[1 - my]}</td><td /><td /><td>{v.gamePoints[my]}/{v.goal} : {v.gamePoints[1 - my]}/{v.goal}</td></tr>
        </tbody>
      </table>
      <p class="muted small">{tr('Game points: bid made +1; all 8 tricks +2 (the team with none −2); at least half of the bid −1; less than half −2; Single +3 or −3; Double ×2, Redouble ×4. The match goes on until a team reaches 6/6, or a team falls to −6/6 and loses.', 'Game point: boli poori +1; aathon haath +2 (jise ek bhi nahi mila −2); boli ka aadha ya zyada −1; aadhe se kam −2; Single +3 ya −3; Double ×2, Redouble ×4. Jab tak koi 6/6 na pahunche ya −6/6 pe na gire, khel chalta hai.')}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ helpers */

function playHint(t: TableView): Story['text'] {
  const v = g(t);
  if (v.mustTrump) return v.hand.some((c) => v.trump !== null && suitOf(c) === v.trump) ? tr(<>You asked for trump: play a {suit1(v.trump!)} <SuitIc s={v.trump!} /></>, <>Trump khulwaya hai: ab {suit1(v.trump!)} <SuitIc s={v.trump!} /> khelo</>) : tr('You have no trump: play any card', 'Trump nahi hai: koi bhi patta khelo');
  if (!v.trick.length) return tr('You start: play any card', 'Tum shuru karo: koi bhi patta khelo');
  const led = suitOf(v.trick[0].card);
  if (v.hand.some((c) => suitOf(c) === led)) return tr(<>Play a {suit1(led)} <SuitIc s={led} /></>, <>{suit1(led)} <SuitIc s={led} /> khelo</>);
  if (v.can.reveal) return tr(<>No {suit1(led)}: play any card, or ask for trump</>, <>{suit1(led)} nahi hai: koi bhi patta khelo, ya trump khulwao</>);
  return tr(<>No {suit1(led)}: play any card</>, <>{suit1(led)} nahi hai: koi bhi patta khelo</>);
}
function whyNot(v: TwentyNineView, c: number): Story['text'] {
  if (v.mustTrump && v.trump !== null) return tr(<>You asked for trump, so you must play a {suit1(v.trump)} <SuitIc s={v.trump} /></>, <>Trump khulwaya hai, toh {suit1(v.trump)} <SuitIc s={v.trump} /> hi khelna padega</>);
  if (!v.trick.length) return ''; const led = suitOf(v.trick[0].card);
  return suitOf(c) !== led ? tr(<>You have a {suit1(led)} <SuitIc s={led} />, so you must play it</>, <>Tumhare paas {suit1(led)} <SuitIc s={led} /> hai, wahi khelna padega</>) : '';
}
/** the card that is ahead so far */
function ahead(cs: number[], trump: number | null): number { let b = 0; for (let i = 1; i < cs.length; i++) { const x = cs[i], y = cs[b]; if (suitOf(x) === suitOf(y) ? power29(x) > power29(y) : trump !== null && suitOf(x) === trump) b = i; } return b; }

export const twentynineBoard: BoardDef = {
  Scene, Dock, Score, story,
  nextLabel: (t) => (g(t).phase === 'over' || Math.max(...g(t).gamePoints) >= 6 || Math.min(...g(t).gamePoints) <= -6 ? tr('See the result', 'Result dekho') : g(t).phase === 'trump' || t.ev.voided ? tr('Deal again', 'Phir se baato') : tr('Next deal', 'Agli deal')),
  advise: (t, a) => {
    const v = g(t); if (a.t === 'bid') return { text: tr(<>Bid <b>{a.n}</b></>, <><b>{a.n}</b> bolo</>) };
    if (a.t === 'pass') return { text: v.phase === 'bidding' ? tr('Pass: your cards are not strong enough to go higher', 'Pass karo: itne upar jaane layak patte nahi hain') : tr('Pass and play a normal deal', 'Pass karo aur normal deal khelo') };
    if (a.t === 'trump') return { text: a.seventh ? tr('Leave it to the seventh card', 'Saatvan patta rakho') : tr(<>Make <SuitIc s={a.suit} /> {suits(a.suit)} trump: your longest and strongest suit</>, <><SuitIc s={a.suit} /> {suits(a.suit)} ko trump banao: isi mein sabse zyada dum hai</>) };
    if (a.t === 'reveal') return { text: tr('Ask for trump: you may be able to cut this trick', 'Trump khulwao: shayad yeh haath kaat sako') };
    if (a.t === 'pair') return { text: tr('Show the King and Queen of trump', 'Trump ka Raja Rani dikhao') };
    if (a.t === 'single' || a.t === 'double' || a.t === 'redouble') return { text: tr(`Call ${a.t}`, `${a.t} bolo`) };
    if (a.t !== 'play') return null; const c = a.card as number, cs = [...v.trick.map((x) => x.card), c]; const wins = ahead(cs, v.trumpRevealed ? v.trump : null) === cs.length - 1; const partner = v.trick.length > 0 && teamOf(v.trick[ahead(cs.slice(0, -1), v.trumpRevealed ? v.trump : null)].seat) === teamOf(t.you);
    return { card: c, text: !v.trick.length ? tr(<>Start with <K c={c} /></>, <><K c={c} /> se shuru karo</>) : wins ? tr(<><K c={c} /> takes the lead</>, <><K c={c} /> se tum aage</>) : partner && points29(c) ? tr(<>Your partner is winning: give the points of <K c={c} /></>, <>Partner jeet raha hai: <K c={c} /> ke point usi ko do</>) : tr(<>You cannot win this one: give <K c={c} /></>, <>Yeh haath nahi milega: <K c={c} /> de do</>) };
  },
  review: { label: () => tr('Last trick', 'Pichhla haath'), allowed: (t) => g(t).phase === 'playing' && !!g(t).lastTrick, Panel: LastTrick },
  seatNote: (t, s, short) => {
    const v = g(t); const mate = nameOf(t, (s + 2) % 4); const rel = s === t.you ? (short ? '' : tr(`With ${mate}`, `${mate} ke saath`)) : (s + 2) % 4 === t.you ? 'Partner' : short ? '' : tr('Opponent', 'Doosri team'); let status: string | null = null;
    if (v.phase === 'bidding') status = v.passed[s] ? 'Pass' : v.bids[s] !== null ? tr(`Bid ${v.bids[s]}`, `${v.bids[s]} bola`) : v.turn === s ? tr('Bidding', 'Bolna hai') : null;
    else if (v.sittingOut === s) status = tr('Sits out', 'Baitha'); else if (v.single === s) status = 'Single'; else if (v.phase === 'declare' && v.turn === s) status = tr('Deciding', 'Soch vichar');
    else if (v.bidder === s) status = tr(`Bid ${v.bid}`, `Boli ${v.bid}`) + (v.doubled === 2 ? ' ×4' : v.doubled === 1 ? ' ×2' : '');
    if (short && s === t.you && !status) return null;
    return <><i class={'tdot ' + (teamOf(s) === teamOf(t.you) ? 'us' : 'them')} />{status ? (short ? null : <span class="rl">{rel}, </span>) : rel}{status && <b>{status}</b>}</>;
  },
  react: (t, _prev, s, rel) => {
    const e = t.ev; const d = typeof e.seat === 'number' ? s.dolls[rel(e.seat)] : null; const mid = s.world({ on: 'table', x: 0, z: 0 });
    if (e.k === 'play') { d?.reach(mid, .55); if (typeof e.trickWinner === 'number') { const w = e.trickWinner; setTimeout(() => { s.dolls[rel(w)]?.cheer(1); s.fx.petals(s.world({ on: 'table', x: 0, z: 0, y: .1 }), 14); if (teamOf(w) === teamOf(t.you)) sfx.coin(); }, 900); } }
    else if (e.k === 'bid' || e.k === 'double' || e.k === 'redouble' || e.k === 'single') d?.reach(null, .7, 'tap'); else if (e.k === 'trump' && !e.voided) d?.reach(mid, .6);
    else if (e.k === 'pair') { d?.cheer(1); s.fx.petals(s.world({ on: 'table', x: 0, z: 0, y: .1 }), 24); } else if (e.k === 'reveal' || isDeal(t)) s.dolls.forEach((x) => x?.lookAt(mid));
  },
  hint: (t) => {
    const v = g(t);
    if (v.phase === 'bidding') return v.can.bid ? tr(`Bid ${v.can.minBid} or more, or pass`, `${v.can.minBid} ya usse upar bolo, ya pass karo`) : tr('Pass: the bid is already 28', 'Pass karo: boli 28 ho chuki hai');
    if (v.phase === 'trump') return tr('Choose your secret trump', 'Apna chhupa trump chuno');
    if (v.phase === 'declare') return v.can.redouble ? tr('Redouble, or play on at twice the points', 'Redouble karo, ya 2 guna pe khelo') : v.can.double ? tr('Single, Double or pass', 'Single, Double ya pass') : tr('Single or pass', 'Single ya pass');
    if (v.can.pair) return tr('You hold King and Queen of trump: you may show them', 'Trump ka Raja Rani tumhare paas hai: dikha sakte ho'); return playHint(t);
  },
  sound: (t) => {
    const k = t.ev.k;
    if (k === 'play') sfx.card(); else if (k === 'trick') sfx.collect(); else if (k === 'deal' || k === 'start') sfx.shuffle(); else if (k === 'trump') sfx.deal(); else if (k === 'bid') sfx.chip(); else if (k === 'pass') sfx.tick(); else if (k === 'reveal' || k === 'double') sfx.pop(); else if (k === 'pair' || k === 'single' || k === 'redouble') sfx.coin();
  },
  resultLine: (t) => {
    const v = g(t); const my = teamOf(t.you); const bids = v.history.filter((r) => teamOf(r.bidder) === my && r.single == null); const made = bids.filter((r) => r.made).length;
    return tr(`Game points ${v.gamePoints[my]}/${v.goal} to ${v.gamePoints[1 - my]}/${v.goal} after ${v.history.length} deals. Your team made ${made} of ${bids.length} bids`, `${v.history.length} deal ke baad game point ${v.gamePoints[my]}/${v.goal} aur ${v.gamePoints[1 - my]}/${v.goal}. Tumhari team ki ${bids.length} mein se ${made} boli poori hui`);
  },
  rules: () => ({
    title: tr('How to play 29', '29 kaise khelte hain'),
    lines: tr([
      'Goal: You and the player opposite are a team. Bid how many points you will take, then take them. The first team to 6 game points wins.',
      'Card order: Jack is the highest, then 9, Ace, 10, King, Queen, 8 and 7. There are 32 cards.',
      'Card points: Jack 3, 9 two, Ace 1, 10 one, the rest nothing. That is 28, and the last trick of a deal gives 1 more, so 29 points are won in every deal.',
      'Bidding: Everyone gets 4 cards. From the dealer\'s left, bid 16 to 28 for your team, higher than the last bid, or pass. If all four pass, the player left of the dealer must take 16.',
      'Trump: The highest bidder secretly picks the trump suit, or leaves it to the seventh card, which even they do not see. Then everyone gets 4 more cards.',
      'Deal again: The cards are shuffled and dealt again if BOTH opponents of the bidder have no trump card at all, or if any player has no point card at all. If even one opponent has a trump, the deal goes on.',
      'Follow: Play the suit of the first card if you have it. If not, play any card, or ask for trump to be opened. After asking you must play a trump if you have one. Until it is opened, no card counts as trump.',
      'Winning a trick: The highest trump wins; with no trump in it, the highest card of the suit led. The team takes the card points in it.',
      'Pair: Once trump is open, a player with its King and Queen may show them on their turn, once a deal, after their team has won a trick. The bidders then need 4 less (not below 16), or 4 more (up to 28) if the other team shows it.',
      'Game points: The bidders get +1 when they reach their target. A team that takes all 8 tricks gets +2 and the team with none −2. If the bidders fall short but have at least half of the bid, −1; less than half, −2. (Bid 21: half is 11, so 10 points is −2. Bid 20 with 10 points is −1.)',
      'Single: Before the first card a player may call Single: they play alone, their partner sits out, there is no trump, and they lead. All 8 tricks: +3. One trick lost: −3 at once. The other team\'s score does not change.',
      'Double: The bidder\'s opponents may Double before the first card, and the bidder may Redouble. The deal then counts ×2 or ×4.',
      'The end: There is no fixed number of deals. The match goes on until a team reaches 6/6, or falls to −6/6 and loses. Both winning partners are paid.',
      'Looking back: You may look at the last trick, but not at earlier ones.',
      'Time: You have 30 seconds for a bid, a call or a card. Everyone sees every clock. When time runs out the computer plays for that seat.',
    ], [
      'Maqsad: Tum aur saamne baitha khiladi ek team ho. Bolo kitne point loge, phir utne lo. Jo team pehle 6 game point banaye, woh jeeti.',
      'Patton ka kram: J sabse bada, phir 9, A, 10, K, Q, 8 aur 7. Kul 32 patte.',
      'Patton ke point: J ke 3, 9 ke 2, A ka 1, 10 ka 1, baaki ke kuch nahi. Yeh hue 28, aur aakhri haath ka 1 extra, isliye har deal mein 29 point.',
      'Boli: Sabko 4 patte. Dealer ke baad wale se shuru: 16 se 28 tak bolo, pichhli boli se upar, ya pass. Chaaron pass karein toh pehle wale ko 16 lena padega.',
      'Trump: Sabse badi boli wala chupke se trump ka color chunta hai, ya saatvan patta rakhta hai jo use khud bhi nahi dikhta. Phir sabko 4 patte aur.',
      'Phir se shuffle: Agar saamne wale DONO ke paas trump ka ek bhi patta nahi, ya kisi ke bhi paas ek bhi point wala patta nahi, toh patte phir se bante hain. Do mein se ek ke paas bhi trump ho toh deal chalegi.',
      'Rang dena: Pehle patte ka color ho toh wahi do. Nahi hai toh koi bhi patta do, ya trump khulwao. Khulwaya toh trump ho toh wahi khelna padega. Khulne se pehle koi patta trump nahi ginta.',
      'Haath jeetna: Sabse bada trump jeetta hai; trump na ho toh pehle color ka sabse bada patta. Us haath ke saare point us team ke.',
      'Jodi: Trump khulne ke baad jiske paas trump ka K aur Q dono hain, woh apni baari pe dikha sakta hai, deal mein ek baar, jab uski team ek haath jeet chuki ho. Bolne wali team ko 4 kam chahiye (16 se neeche nahi), ya doosri team dikhaye toh 4 zyada (28 tak).',
      'Game point: Boli poori toh +1. Aathon haath toh +2, aur jise ek bhi nahi mila use −2. Boli poori nahi par aadha ya zyada toh −1; aadhe se kam toh −2. (21 bola toh aadha 11: 10 mile toh −2. 20 bola aur 10 mile toh −1.)',
      'Single: Pehle patte se pehle koi Single bol sakta hai: akele khelna, partner baithega, trump nahi, pehla patta uska. Aathon haath toh +3, ek bhi gaya toh turant −3. Doosri team pe koi asar nahi.',
      'Double: Saamne wale pehle patte se pehle Double bol sakte hain, aur bolne wala Redouble. Deal 2 guna ya 4 guna ginti hai.',
      'Kab khatam: Deal ki koi ginti nahi. Jab tak koi team 6/6 na pahunche ya −6/6 pe na gire, khel chalta hai. Jeetne wale dono partner ko coin milte hain.',
      'Peeche dekhna: Sirf pichhla haath dekh sakte ho, usse pehle ka nahi.',
      'Time: Boli ya patte ke liye 30 second. Sabka time sabko dikhta hai. Time khatam toh computer khelega.',
    ]),
  }),
};
