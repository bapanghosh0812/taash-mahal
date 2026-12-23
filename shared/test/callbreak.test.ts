import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCard, SPADES, HEARTS, CLUBS, DIAMONDS, fullDeck } from '../src/cards';
import { legalCards, newGame, startRound, placeBid, playCard, nextTrick, roundPoints10, needsRedeal, splitDeck, standings, type CallbreakState } from '../src/callbreak';
import { botBid, botPlay } from '../src/bot';
import { planStages, prizeSplit, seatTables } from '../src/tourney';
import { CATALOG } from '../src/cosmetics';

const c = makeCard;

test('must follow suit and beat if possible', () => {
  const hand = [c(HEARTS, 5), c(HEARTS, 12), c(SPADES, 3), c(CLUBS, 9)];
  const trick = [{ seat: 0, card: c(HEARTS, 10) }];
  assert.deepEqual(legalCards(hand, trick), [c(HEARTS, 12)]);
  const trick2 = [{ seat: 0, card: c(HEARTS, 13) }];
  assert.deepEqual(legalCards(hand, trick2).sort(), [c(HEARTS, 5), c(HEARTS, 12)].sort());
});

test('follow suit freely once a spade has cut', () => {
  const hand = [c(HEARTS, 5), c(HEARTS, 12)];
  const trick = [{ seat: 0, card: c(HEARTS, 10) }, { seat: 1, card: c(SPADES, 2) }];
  assert.equal(legalCards(hand, trick).length, 2);
});

test('void in led suit must trump and overtrump', () => {
  const hand = [c(SPADES, 4), c(SPADES, 9), c(CLUBS, 9)];
  assert.deepEqual(legalCards(hand, [{ seat: 0, card: c(HEARTS, 10) }]).sort(), [c(SPADES, 4), c(SPADES, 9)].sort());
  assert.deepEqual(legalCards(hand, [{ seat: 0, card: c(HEARTS, 10) }, { seat: 1, card: c(SPADES, 6) }]), [c(SPADES, 9)]);
  // cannot overtrump: any card
  assert.equal(legalCards(hand, [{ seat: 0, card: c(HEARTS, 10) }, { seat: 1, card: c(SPADES, 14) }]).length, 3);
});

test('no spade and void: anything', () => {
  const hand = [c(CLUBS, 4), c(DIAMONDS, 9)];
  assert.equal(legalCards(hand, [{ seat: 0, card: c(HEARTS, 10) }]).length, 2);
});

test('scoring', () => {
  assert.equal(roundPoints10(3, 3), 30);
  assert.equal(roundPoints10(3, 5), 32);
  assert.equal(roundPoints10(4, 3), -40);
});

function shuffled(rnd: () => number): number[] {
  const d = fullDeck();
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
function mulberry(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function playGame(seed: number): CallbreakState {
  const rnd = mulberry(seed);
  const st = newGame();
  while (st.phase !== 'gameEnd') {
    let deck = shuffled(rnd);
    while (needsRedeal(splitDeck(deck))) deck = shuffled(rnd);
    startRound(st, deck);
    while (st.phase === 'bidding') assert.equal(placeBid(st, st.turn, botBid(st.hands[st.turn], 1, 8, rnd)), null);
    while (st.phase === 'playing' || st.phase === 'trickEnd') {
      if (st.phase === 'trickEnd') { nextTrick(st); continue; }
      const s = st.turn;
      const card = botPlay({ seat: s, hand: st.hands[s], trick: st.trick, bids: st.bids, won: st.won, played: st.played, minBid: 1, maxBid: 8 });
      const r = playCard(st, s, card);
      assert.notEqual(typeof r, 'string', `bot made illegal move: ${r}`);
      if (typeof r !== 'string' && r.roundOver) break;
    }
  }
  return st;
}

test('2000 full bot games run clean', () => {
  let made = 0, rounds = 0;
  for (let g = 0; g < 2000; g++) {
    const st = playGame(g + 1);
    assert.equal(st.history.length, 5);
    for (const r of st.history) {
      assert.equal(r.won.reduce((a, b) => a + b, 0), 13);
      for (let s = 0; s < 4; s++) { rounds++; if (r.won[s] >= r.bids[s]) made++; }
    }
    assert.equal(new Set(standings(st)).size, 4);
  }
  const rate = made / rounds;
  // a sensible bot makes most of its bids
  assert.ok(rate > 0.55 && rate < 0.95, `bid success ${rate}`);
  console.log('bot bid success rate', rate.toFixed(3));
});

test('tournament stages', () => {
  const p50 = planStages(50);
  assert.equal(p50[p50.length - 1].name, 'Final');
  assert.equal(p50[p50.length - 1].players, 4);
  assert.deepEqual(p50.map((s) => s.players), [50, 13, 4]);
  assert.deepEqual(planStages(12).map((s) => s.players), [12, 6, 4]);
  assert.deepEqual(planStages(3).map((s) => s.players), [3]);
  assert.deepEqual(planStages(256).map((s) => s.players), [256, 64, 16, 4]);
  const t = seatTables([1, 2, 3, 4, 5, 6, 7, 8], 2);
  assert.deepEqual(t, [[1, 4, 5, 8], [2, 3, 6, 7]]);
  const ps = prizeSplit(1000, 4);
  assert.ok(ps.place.reduce((a, b) => a + b, 0) + ps.semi * 4 <= 1000);
});

test('catalog has 100+ items with unique ids', () => {
  assert.ok(CATALOG.length >= 100, String(CATALOG.length));
  assert.equal(new Set(CATALOG.map((i) => i.id)).size, CATALOG.length);
});

test('a hand with no Jack, Queen, King or Ace is thrown in too', async () => {
  const { needsRedeal } = await import('../src/callbreak');
  const { makeCard } = await import('../src/cards');
  const low = [2, 3, 4, 5, 6, 7, 8, 9, 10].map((r) => makeCard(0, r)).concat([2, 3, 4, 5].map((r) => makeCard(1, r)));
  const rich = [11, 12, 13, 14, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((r) => makeCard(2, r));
  rich[4] = makeCard(0, 2);
  const ok = Array.from({ length: 13 }, (_, i) => makeCard(i % 4, 14 - Math.floor(i / 4)));
  assert.equal(needsRedeal([low, ok, ok, ok]), true);
  assert.equal(needsRedeal([rich, ok, ok, ok]), false);
});
