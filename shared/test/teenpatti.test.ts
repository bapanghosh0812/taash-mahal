import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCard, type Suit } from '../src/cards';
import { TP_VARIANTS, TURN_MS, bestAs, compareAt, compareHands, handPercentile, handRank, teenpatti, type TeenPattiState } from '../src/games/teenpatti';
import { seededRng, simulate } from '../src/games/types';

const S = 0 as Suit, H = 1 as Suit, C = 2 as Suit, D = 3 as Suit;
const c = (suit: Suit, rank: number) => makeCard(suit, rank);

/** Fresh state past the deal pause, with chosen cards. */
function setup(n: number, opts: Partial<{ buyIn: number; boot: number; rounds: number }> = {}, seed = 1) {
  const rng = seededRng(seed);
  const s = teenpatti.init({ players: n, ...opts }, rng);
  teenpatti.advance(s, rng);
  return { s, rng };
}
function force(s: TeenPattiState, hands: number[][]) {
  hands.forEach((h, i) => { s.cards[i] = h; });
}
const ok = (r: unknown) => { assert.notEqual(typeof r, 'string', String(r)); return r as Record<string, unknown>; };

test('teenpatti: 300+ full bot matches for every seat count', () => {
  for (const n of [5, 4, 3, 2]) {
    for (let i = 0; i < 320; i++) {
      const { result, s } = simulate(teenpatti, { players: n }, seededRng(i * 7 + n));
      assert.equal(result.order.length, n);
      assert.equal(new Set(result.order).size, n);
      const stacks = result.stacks!;
      assert.equal(stacks.reduce((a, b) => a + b, 0), 2000 * n, 'chips are conserved');
      for (const x of stacks) assert.ok(x >= 0 && Number.isInteger(x));
      for (let k = 1; k < n; k++) assert.ok(stacks[result.order[k - 1]] >= stacks[result.order[k]]);
      assert.ok(s.hand >= 1 && s.hand <= 8);
      assert.equal(s.pot, 0);
    }
  }
});

test('teenpatti: odd options (high boot, big buy-in, many hands) still finish cleanly', () => {
  for (let i = 0; i < 60; i++) {
    const n = 2 + (i % 4);
    const buyIn = [50, 300, 100000, 2000][i % 4];
    const boot = [10, 25, 10, 100][i % 4];
    const { result } = simulate(teenpatti, { players: n, buyIn, boot, rounds: 20 }, seededRng(1000 + i), 200_000);
    assert.equal(result.stacks!.reduce((a, b) => a + b, 0), buyIn * n);
  }
});

test('handRank: order of hand types and special sequences', () => {
  const trailA = [c(S, 14), c(H, 14), c(C, 14)];
  const trail2 = [c(S, 2), c(H, 2), c(C, 2)];
  const pureAKQ = [c(H, 14), c(H, 13), c(H, 12)];
  const pureA23 = [c(H, 14), c(H, 2), c(H, 3)];
  const seqAKQ = [c(S, 14), c(H, 13), c(D, 12)];
  const seqA23 = [c(S, 14), c(H, 2), c(D, 3)];
  const seqKQJ = [c(S, 13), c(H, 12), c(D, 11)];
  const seq432 = [c(S, 4), c(H, 3), c(D, 2)];
  const colour = [c(C, 14), c(C, 9), c(C, 4)];
  const pairA = [c(S, 14), c(H, 14), c(D, 5)];
  const pairK = [c(S, 13), c(H, 13), c(D, 12)];
  const high = [c(S, 14), c(H, 12), c(D, 9)];
  assert.equal(handRank(trailA).name, 'Trail');
  assert.equal(handRank(pureAKQ).name, 'Pure sequence');
  assert.equal(handRank(seqKQJ).name, 'Sequence');
  assert.equal(handRank(colour).name, 'Colour');
  assert.equal(handRank(pairA).name, 'Pair');
  assert.equal(handRank(high).name, 'High card');
  const ladder = [trailA, trail2, pureAKQ, pureA23, seqAKQ, seqA23, seqKQJ, seq432, colour, pairA, pairK, high];
  for (let i = 1; i < ladder.length; i++) assert.ok(compareHands(ladder[i - 1], ladder[i]) > 0, `step ${i}`);
  // pair kicker and colour high cards
  assert.ok(compareHands([c(S, 9), c(H, 9), c(D, 14)], [c(C, 9), c(D, 9), c(H, 13)]) > 0);
  assert.ok(compareHands([c(C, 14), c(C, 10), c(C, 3)], [c(H, 14), c(H, 10), c(H, 2)]) > 0);
  // same hand in different suits ties
  assert.equal(compareHands([c(S, 14), c(H, 12), c(D, 9)], [c(C, 14), c(D, 12), c(S, 9)]), 0);
  // Q-K-A not wrapping: K-A-2 is just high card
  assert.equal(handRank([c(S, 13), c(H, 14), c(D, 2)]).name, 'High card');
  assert.ok(handPercentile(trailA) > 0.999 && handPercentile([c(S, 5), c(H, 3), c(D, 2)]) < 0.01);
});

test('blind/seen costs, raise doubles stake, see does not end the turn', () => {
  const { s, rng } = setup(3, {}, 3);
  const t0 = s.turn;
  ok(teenpatti.act(s, t0, { t: 'chaal' }, rng));
  assert.equal(s.inPot[t0], 10 + 10);
  const t1 = s.turn;
  ok(teenpatti.act(s, t1, { t: 'see' }, rng));
  assert.equal(s.turn, t1, 'seeing is free and keeps the turn');
  assert.equal(teenpatti.view(s, t1).cost.chaal, 20);
  ok(teenpatti.act(s, t1, { t: 'raise' }, rng));
  assert.equal(s.inPot[t1], 10 + 40);
  assert.equal(s.stake, 20);
  const t2 = s.turn;
  assert.equal(teenpatti.view(s, t2).cost.chaal, 20, 'blind chaal = stake');
  assert.equal(typeof teenpatti.act(s, t0, { t: 'chaal' }, rng), 'string', 'wrong turn rejected');
  assert.equal(typeof teenpatti.act(s, t2, { t: 'show' }, rng), 'string', 'no show with 3 left');
  assert.equal(typeof teenpatti.act(s, t2, { t: 'nonsense' } as never, rng), 'string');
});

test('must see after 4 blind bets', () => {
  const { s, rng } = setup(2, {}, 4);
  for (let k = 0; k < 8; k++) ok(teenpatti.act(s, s.turn, { t: 'chaal' }, rng));
  const t = s.turn;
  assert.equal(s.blindBets[t], 4);
  const v = teenpatti.view(s, t);
  assert.ok(v.mustSee && !v.can.chaal && !v.can.raise && !v.can.show && v.can.see && v.can.pack);
  assert.equal(typeof teenpatti.act(s, t, { t: 'chaal' }, rng), 'string');
  ok(teenpatti.act(s, t, { t: 'see' }, rng));
  ok(teenpatti.act(s, t, { t: 'chaal' }, rng));
});

test('show: higher hand wins, tie goes to the player who did not ask', () => {
  const { s, rng } = setup(2, {}, 5);
  const a = s.turn, b = 1 - a;
  const hands: number[][] = [];
  hands[a] = [c(S, 14), c(H, 12), c(D, 9)];
  hands[b] = [c(C, 14), c(D, 12), c(S, 9)];
  force(s, hands);
  const before = [...s.chips];
  const ev = ok(teenpatti.act(s, a, { t: 'show' }, rng));
  assert.equal(ev.winner, b);
  assert.equal(s.chips[b], before[b] + 30);
  assert.equal(s.chips[a], before[a] - 10);
  assert.equal(s.last!.reason, 'show');
  assert.equal(s.last!.reveal.length, 2);
  assert.equal(teenpatti.step(s).t, 'pause');

  const g = setup(2, {}, 6);
  const x = g.s.turn, y = 1 - x;
  const h2: number[][] = [];
  h2[x] = [c(S, 5), c(H, 5), c(D, 9)];
  h2[y] = [c(C, 14), c(D, 12), c(S, 9)];
  force(g.s, h2);
  assert.equal(ok(teenpatti.act(g.s, x, { t: 'show' }, g.rng)).winner, x);
});

test('sideshow: only vs a seen previous player with 3+ left; lower packs, tie the asker packs', () => {
  const { s, rng } = setup(4, {}, 7);
  const p0 = s.turn;
  ok(teenpatti.act(s, p0, { t: 'see' }, rng));
  ok(teenpatti.act(s, p0, { t: 'chaal' }, rng));
  const p1 = s.turn;
  ok(teenpatti.act(s, p1, { t: 'see' }, rng));
  const hands = s.cards.map((h) => h);
  hands[p0] = [c(S, 13), c(H, 12), c(D, 9)];
  hands[p1] = [c(C, 13), c(D, 12), c(S, 9)]; // exact tie
  force(s, hands);
  assert.equal(teenpatti.view(s, p1).sideshowWith, p0);
  const asked = ok(teenpatti.act(s, p1, { t: 'sideshow' }, rng));
  assert.equal(asked.k, 'ask');
  assert.equal(typeof teenpatti.act(s, p0, { t: 'pack' }, rng), 'string', 'the request must be answered first');
  const ev = ok(teenpatti.act(s, p0, { t: 'accept' }, rng));
  assert.equal(ev.loser, p1, 'tie: asker packs');
  assert.equal(s.status[p1], 'packed');
  assert.equal(s.inPot[p1], 10 + 20);
  assert.equal(teenpatti.step(s).t, 'pause');
  teenpatti.advance(s, rng);
  assert.notEqual(s.turn, p1);
  // the next player is blind, so they cannot ask
  const p2 = s.turn;
  assert.equal(teenpatti.view(s, p2).can.sideshow, false);
  assert.equal(typeof teenpatti.act(s, p2, { t: 'sideshow' }, rng), 'string');
});

test('sideshow: winner stays, loser packs', () => {
  const { s, rng } = setup(3, {}, 8);
  const p0 = s.turn;
  ok(teenpatti.act(s, p0, { t: 'see' }, rng));
  ok(teenpatti.act(s, p0, { t: 'chaal' }, rng));
  const p1 = s.turn;
  ok(teenpatti.act(s, p1, { t: 'see' }, rng));
  const hands = s.cards.map((h) => h);
  hands[p0] = [c(S, 2), c(H, 7), c(D, 9)];
  hands[p1] = [c(C, 13), c(D, 13), c(S, 9)];
  force(s, hands);
  const asked = ok(teenpatti.act(s, p1, { t: 'sideshow' }, rng));
  assert.equal(asked.k, 'ask');
  assert.equal(typeof teenpatti.act(s, p0, { t: 'pack' }, rng), 'string', 'the request must be answered first');
  const ev = ok(teenpatti.act(s, p0, { t: 'accept' }, rng));
  assert.equal(ev.loser, p0);
  assert.equal(s.status[p0], 'packed');
  assert.equal(s.status[p1], 'seen');
  // only the two players in a sideshow see its cards
  const third = [0, 1, 2].find((i) => i !== p0 && i !== p1)!;
  assert.equal(teenpatti.view(s, third).last!.reveal.length, 0);
  assert.equal(teenpatti.view(s, p0).last!.reveal.length, 2);
  assert.equal(teenpatti.view(s, p1).last!.reveal.length, 2);
});

test('pack leaves one player: they win the pot without showing', () => {
  const { s, rng } = setup(3, {}, 9);
  const p0 = s.turn;
  ok(teenpatti.act(s, p0, { t: 'pack' }, rng));
  const p1 = s.turn;
  const ev = ok(teenpatti.act(s, p1, { t: 'pack' }, rng));
  const w = [0, 1, 2].find((i) => i !== p0 && i !== p1)!;
  assert.equal(ev.winner, w);
  assert.equal(s.chips[w], 2000 + 20);
  assert.equal(s.last!.reveal.length, 0);
});

test('pot limit forces a show and the best hand wins', () => {
  const { s, rng } = setup(3, { buyIn: 1_000_000, boot: 10 }, 10);
  const hands = s.cards.map((h) => h);
  hands[0] = [c(S, 14), c(H, 14), c(C, 14)];
  hands[1] = [c(S, 3), c(H, 7), c(D, 9)];
  hands[2] = [c(S, 4), c(H, 8), c(D, 10)];
  force(s, hands);
  let guard = 0;
  while (s.pause === null && guard++ < 200) {
    const t = s.turn;
    if (s.status[t] === 'blind') ok(teenpatti.act(s, t, { t: 'see' }, rng));
    ok(teenpatti.act(s, t, { t: 'raise' }, rng));
  }
  assert.equal(s.last!.reason, 'potlimit');
  assert.deepEqual(s.last!.winners, [0]);
  assert.equal(s.last!.reveal.length, 3);
  assert.equal(s.chips.reduce((a, b) => a + b, 0), 3_000_000);
});

test('short stack: cannot chaal with 3 left (must pack), may go all-in via show with 2 left', () => {
  const { s, rng } = setup(2, { buyIn: 30, boot: 10 }, 11);
  const a = s.turn, b = 1 - a;
  ok(teenpatti.act(s, a, { t: 'raise' }, rng)); // pays 20, a has 0 left, stake 20
  assert.equal(s.chips[a], 0);
  ok(teenpatti.act(s, b, { t: 'chaal' }, rng)); // pays 20, b has 0
  const v = teenpatti.view(s, a);
  assert.ok(!v.can.chaal && !v.can.raise && v.can.show);
  assert.equal(v.cost.show, 0);
  ok(teenpatti.act(s, a, { t: 'show' }, rng));
  assert.equal(s.chips[a] + s.chips[b], 60);
  assert.ok(s.chips.every((x) => x >= 0));
});

test('players without the boot sit out; match ends when one seat can play', () => {
  const { s, rng } = setup(3, { buyIn: 10, boot: 10, rounds: 8 }, 12);
  // everyone is all-in for the boot; first two pack -> third wins 30
  ok(teenpatti.act(s, s.turn, { t: 'pack' }, rng));
  ok(teenpatti.act(s, s.turn, { t: 'pack' }, rng));
  teenpatti.advance(s, rng);
  assert.equal(teenpatti.step(s).t, 'over');
  const r = teenpatti.result(s);
  assert.equal(r.stacks![r.order[0]], 30);
});

test('match runs the chosen number of hands', () => {
  const { s } = simulate(teenpatti, { players: 3, buyIn: 1_000_000, rounds: 5 }, seededRng(77));
  assert.equal(s.hand, 5);
});

test('view never shows other seats\' hidden cards (or own blind cards)', () => {
  const { s, rng } = setup(5, {}, 13);
  const t = s.turn;
  const blindView = JSON.stringify(teenpatti.view(s, t));
  assert.equal(teenpatti.view(s, t).cards, null);
  ok(teenpatti.act(s, t, { t: 'see' }, rng));
  const v = teenpatti.view(s, t);
  assert.deepEqual(v.cards, s.cards[t]);
  for (let other = 0; other < 5; other++) {
    for (const seat of [t, -1, (t + 1) % 5]) {
      if (seat === other) continue;
      const j = teenpatti.view(s, seat);
      assert.ok(j.cards === null || !j.cards.some((x) => s.cards[other].includes(x)) || seat === other);
      const text = JSON.stringify(j);
      if (seat !== t) assert.ok(!text.includes(JSON.stringify(s.cards[t])), 'seen cards stay private');
    }
  }
  assert.ok(!blindView.includes(JSON.stringify(s.cards[t])));
  assert.equal(JSON.stringify(v).includes('"deck"'), false);
  const spec = teenpatti.view(s, -1);
  assert.equal(spec.cards, null);
  assert.ok(Object.values(spec.can).every((x) => !x));
});

test('sideshow: the player asked may refuse; the hand goes on, and the third request must be shown', () => {
  const { s, rng } = setup(3, { buyIn: 50_000 }, 8);
  const p0 = s.turn;
  for (let k = 0; k < 3; k++) { ok(teenpatti.act(s, s.turn, { t: 'see' }, rng)); ok(teenpatti.act(s, s.turn, { t: 'chaal' }, rng)); }
  // everyone has seen; p0 is to act again and p2 is the player before them
  const p2 = (p0 + 2) % 3;
  const hands = s.cards.map((h) => h);
  hands[p0] = [c(S, 14), c(H, 14), c(D, 9)];
  hands[p2] = [c(C, 5), c(D, 7), c(S, 9)];
  force(s, hands);
  for (let round = 1; round <= 2; round++) {
    assert.equal(s.turn, p0);
    assert.equal(teenpatti.view(s, p0).sideshowWith, p2);
    const paid = s.inPot[p0];
    ok(teenpatti.act(s, p0, { t: 'sideshow' }, rng));
    assert.ok(s.inPot[p0] > paid, 'asking costs a chaal');
    const st = teenpatti.step(s);
    assert.ok(st.t === 'turn' && st.seat === p2 && st.ms === TURN_MS);
    assert.deepEqual(teenpatti.view(s, p2).ask, { from: p0, to: p2 });
    assert.equal(teenpatti.view(s, p2).can.accept, true);
    assert.equal(teenpatti.view(s, p0).can.accept, false);
    const ev = ok(teenpatti.act(s, p2, { t: 'refuse' }, rng));
    assert.equal(ev.k, 'refuse');
    assert.equal(s.status[p0], 'seen');
    assert.equal(s.status[p2], 'seen');
    assert.equal(s.turn, (p0 + 1) % 3, 'the turn passes on after a refusal');
    ok(teenpatti.act(s, s.turn, { t: 'chaal' }, rng));
    ok(teenpatti.act(s, s.turn, { t: 'chaal' }, rng));
  }
  assert.equal(teenpatti.view(s, p0).sureSideshow, true);
  const ev = ok(teenpatti.act(s, p0, { t: 'sideshow' }, rng));
  assert.equal(ev.k, 'sideshow');
  assert.equal(ev.loser, p2);
});

test('variations: muflis turns the order round, AK47 and joker cards are wild', () => {
  const trail = [c(S, 9), c(H, 9), c(D, 9)], low = [c(S, 2), c(H, 3), c(D, 5)];
  assert.ok(compareAt(trail, low) > 0);
  assert.ok(compareAt(trail, low, 'muflis') < 0);
  assert.equal(handRank(bestAs([c(S, 14), c(H, 9), c(D, 9)], 'ak47')).name, 'Trail');
  assert.equal(handRank(bestAs([c(S, 4), c(H, 7), c(D, 10)], 'ak47')).name, 'Trail');
  assert.equal(handRank(bestAs([c(S, 7), c(H, 12), c(H, 11)], 'ak47')).name, 'Pure sequence');
  assert.deepEqual(handRank(bestAs([c(S, 14), c(H, 13), c(D, 4)], 'ak47')).score, [14], 'three wild cards are three aces');
  assert.equal(handRank(bestAs([c(S, 6), c(H, 12), c(D, 12)], 'joker', 6)).name, 'Trail');
  assert.deepEqual(bestAs([c(S, 6), c(H, 12), c(D, 3)], 'joker', 9), [c(S, 6), c(H, 12), c(D, 3)]);
});

test('variations: full bot matches keep every chip, and joker shows its card to all', () => {
  for (const variant of TP_VARIANTS) for (let i = 0; i < 120; i++) {
    const n = 2 + (i % 4);
    const { result } = simulate(teenpatti, { players: n, variant }, seededRng(i * 11 + n));
    assert.equal(result.stacks!.reduce((a, b) => a + b, 0), 2000 * n);
  }
  const rng = seededRng(4);
  const s = teenpatti.init({ players: 3, variant: 'joker' }, rng);
  const v = teenpatti.view(s, 1);
  assert.equal(typeof v.wildCard, 'number');
  assert.ok(!s.cards.flat().includes(v.wildCard!), 'the joker card is not in anyone\'s hand');
  assert.equal(teenpatti.init({ players: 3, variant: 'nonsense' }, rng).variant, 'classic');
});
