import { type Card, SPADES, rankOf, suitOf } from './cards';
import { type TrickCard, legalCards, winningIndex } from './callbreak';

/**
 * Callbreak bot. It sees only what a human in its seat would see:
 * its own hand, the bids, the tricks won and the cards already played.
 */
export interface BotView {
  seat: number;
  hand: Card[];
  trick: TrickCard[];
  bids: (number | null)[];
  won: number[];
  played: Card[];
  maxBid: number;
  minBid: number;
}

const BID_BOOST = 1.05;
const bySuit = (hand: Card[], s: number) => hand.filter((c) => suitOf(c) === s).sort((a, b) => rankOf(b) - rankOf(a));

export function botBid(hand: Card[], minBid = 1, maxBid = 8, rnd: () => number = Math.random, boost = BID_BOOST): number {
  let est = 0;
  const spades = bySuit(hand, SPADES);
  for (const c of spades) {
    const r = rankOf(c);
    if (r === 14) est += 1;
    else if (r === 13) est += spades.length >= 2 ? 0.9 : 0.4;
    else if (r === 12) est += spades.length >= 3 ? 0.7 : 0.2;
    else if (r === 11) est += spades.length >= 4 ? 0.5 : 0.1;
  }
  if (spades.length > 3) est += (spades.length - 3) * 0.6;
  for (let s = 1; s < 4; s++) {
    const cs = bySuit(hand, s);
    const n = cs.length;
    if (n === 0) { est += spades.length >= 3 ? 0.7 : 0.3; continue; }
    if (n === 1 && spades.length >= 3) est += 0.35;
    const top = rankOf(cs[0]);
    if (top === 14) est += n <= 5 ? 1 : 0.7;
    const hasK = cs.some((c) => rankOf(c) === 13);
    if (hasK && n >= 2 && n <= 5) est += top === 14 ? 0.6 : 0.55;
    const hasQ = cs.some((c) => rankOf(c) === 12);
    if (hasQ && n >= 3 && n <= 4 && top >= 13) est += 0.25;
  }
  // small personality so four bots do not bid the same hand the same way every time
  est = est * boost + (rnd() - 0.5) * 0.5;
  return Math.max(minBid, Math.min(maxBid, Math.round(est)));
}

/** Highest card still out (not played, not in our hand) in a suit, or 0 when none. */
function topOutstanding(suit: number, v: BotView): number {
  for (let r = 14; r >= 2; r--) {
    const c = suit * 13 + (r - 2);
    if (!v.played.includes(c) && !v.hand.includes(c) && !v.trick.some((t) => t.card === c)) return r;
  }
  return 0;
}

const outstandingCount = (suit: number, v: BotView) => {
  let n = 0;
  for (let r = 2; r <= 14; r++) {
    const c = suit * 13 + (r - 2);
    if (!v.played.includes(c) && !v.hand.includes(c) && !v.trick.some((t) => t.card === c)) n++;
  }
  return n;
};

const lowest = (cs: Card[]) => cs.reduce((a, b) => (rankOf(b) < rankOf(a) || (rankOf(b) === rankOf(a) && suitOf(a) === SPADES) ? b : a));
const lowestNonSpadeFirst = (cs: Card[]) => {
  const ns = cs.filter((c) => suitOf(c) !== SPADES);
  return lowest(ns.length ? ns : cs);
};

export function botPlay(v: BotView): Card {
  const legal = legalCards(v.hand, v.trick);
  if (legal.length === 1) return legal[0];
  const myBid = v.bids[v.seat] ?? 1;
  const need = myBid - v.won[v.seat];

  if (v.trick.length === 0) return lead(v, legal, need);

  const led = suitOf(v.trick[0].card);
  const winCard = v.trick[winningIndex(v.trick)].card;
  const isLast = v.trick.length === 3;
  const winners = legal.filter((c) => wouldWin(c, winCard, led));

  if (need > 0 && winners.length) {
    // win as cheaply as we can, but if others still play after us make sure the card holds
    const sorted = [...winners].sort((a, b) => rankOf(a) - rankOf(b));
    if (isLast) return sorted[0];
    for (const c of sorted) {
      const s = suitOf(c);
      if (s === SPADES && led !== SPADES) return c; // trumping usually holds
      if (rankOf(c) >= topOutstanding(s, v)) return c;
    }
    return sorted[sorted.length - 1];
  }
  // not trying to win: throw the cheapest card, keeping spades for later
  const losers = legal.filter((c) => !wouldWin(c, winCard, led));
  if (losers.length) return highestLoserOrLowest(losers, need);
  return lowest(legal);
}

function highestLoserOrLowest(losers: Card[], need: number): Card {
  // when we already made the bid, get rid of high cards that might win unwanted tricks later
  if (need <= 0) {
    const ns = losers.filter((c) => suitOf(c) !== SPADES);
    const pool = ns.length ? ns : losers;
    return pool.reduce((a, b) => (rankOf(b) > rankOf(a) ? b : a));
  }
  return lowestNonSpadeFirst(losers);
}

// a card of another side suit never wins, so the led suit is not needed here
function wouldWin(c: Card, winCard: Card, _led: number): boolean {
  const sc = suitOf(c), sw = suitOf(winCard);
  if (sc === sw) return rankOf(c) > rankOf(winCard);
  return sc === SPADES;
}

function lead(v: BotView, legal: Card[], need: number): Card {
  if (need > 0) {
    // 1) a non-spade card that is the top one still out, while the suit is still likely followed
    for (let s = 1; s < 4; s++) {
      const mine = legal.filter((c) => suitOf(c) === s).sort((a, b) => rankOf(b) - rankOf(a));
      if (!mine.length) continue;
      const out = outstandingCount(s, v);
      if (rankOf(mine[0]) > topOutstanding(s, v) && out >= 3) return mine[0];
    }
    // 2) top spade when we hold it and opponents still hold spades
    const sp = legal.filter((c) => suitOf(c) === SPADES).sort((a, b) => rankOf(b) - rankOf(a));
    if (sp.length && rankOf(sp[0]) > topOutstanding(SPADES, v) && outstandingCount(SPADES, v) > 0 && sp.length >= 2) return sp[0];
    // 3) low card from the shortest side suit, to make a void we can trump later
    let best: Card | null = null, bestLen = 99;
    for (let s = 1; s < 4; s++) {
      const mine = legal.filter((c) => suitOf(c) === s);
      if (mine.length && mine.length < bestLen) { bestLen = mine.length; best = lowest(mine); }
    }
    if (best !== null) return best;
    return lowest(legal);
  }
  // already made: lead low from a long side suit so someone else takes it
  let best: Card | null = null, bestLen = -1;
  for (let s = 1; s < 4; s++) {
    const mine = legal.filter((c) => suitOf(c) === s);
    if (mine.length > bestLen && mine.length) { bestLen = mine.length; best = lowest(mine); }
  }
  return best ?? lowest(legal);
}
