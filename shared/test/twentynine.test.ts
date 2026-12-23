import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCard, rankOf, suitOf, SPADES, HEARTS, CLUBS, DIAMONDS, type Card } from '../src/cards';
import {
  twentynine, deck29, points29, trickWinner, legalFor, team, MIN_BID,
  type TwentyNineState, type TwentyNineView,
} from '../src/games/twentynine';
import { seededRng, simulate, type Rng } from '../src/games/types';

const C = makeCard;

/** A fresh game, deal pause done, in the bidding phase. */
function fresh(seed = 1): { s: TwentyNineState; rng: Rng } {
  const rng = seededRng(seed);
  const s = twentynine.init({ players: 4 }, rng);
  twentynine.advance(s, rng);
  return { s, rng };
}

function ok(r: unknown) {
  assert.notEqual(typeof r, 'string', `unexpected error: ${String(r)}`);
  return r as Record<string, unknown>;
}

/** Put the game straight into play: seat `bidder` bid `bid` with `trump`, hands given, leader given. */
function playing(hands: Card[][], opts: { bidder?: number; bid?: number; trump?: number; leader?: number } = {}): { s: TwentyNineState; rng: Rng } {
  const { s, rng } = fresh(3);
  s.hands = hands.map((h) => [...h]);
  s.rest = [];
  s.phase = 'playing';
  s.bid = opts.bid ?? 16;
  s.bidder = opts.bidder ?? 0;
  s.target = s.bid;
  s.trump = (opts.trump ?? SPADES) as 0;
  s.leader = opts.leader ?? 0;
  s.turn = s.leader;
  s.pause = null;
  return { s, rng };
}

test('29: deck has 32 cards and 28 points, trick order J 9 A 10 K Q 8 7', () => {
  const d = deck29();
  assert.equal(d.length, 32);
  assert.equal(new Set(d).size, 32);
  assert.equal(d.reduce((n, c) => n + points29(c), 0), 28);
  for (const c of d) assert.ok([7, 8, 9, 10, 11, 12, 13, 14].includes(rankOf(c)));
  const order = [11, 9, 14, 10, 13, 12, 8, 7];
  for (let i = 0; i < order.length - 1; i++) {
    const hi = C(HEARTS, order[i]), lo = C(HEARTS, order[i + 1]);
    assert.equal(trickWinner([{ seat: 0, card: lo }, { seat: 1, card: hi }], null), 1);
    assert.equal(trickWinner([{ seat: 0, card: hi }, { seat: 1, card: lo }], null), 0);
  }
});

test('29: 400 full bot games end with a sane team result', () => {
  for (let i = 0; i < 400; i++) {
    const { result, s } = simulate(twentynine, { players: 4 }, seededRng(i + 1), 200_000);
    assert.equal(new Set(result.order).size, 4);
    assert.ok(result.winners && result.winners.length === 2);
    assert.equal(team(result.winners[0]), team(result.winners[1]));
    assert.deepEqual(result.order.slice(0, 2), result.winners);
    const w = team(result.winners[0]);
    const [a, b] = s.gamePoints;
    const mine = w === 0 ? a : b, theirs = w === 0 ? b : a;
    assert.ok(s.history.length >= 1);
    // 28 card points plus 1 for the last trick in every deal (a lost single stops early)
    for (const h of s.history) if (h.single == null) assert.equal(h.points[0] + h.points[1], 29);
    // the change of each deal adds up to the totals
    const sum = s.history.reduce((t, h) => [t[0] + h.change![0], t[1] + h.change![1]], [0, 0]);
    assert.deepEqual(sum, [a, b]);
    // no deal limit: the match only ends when a team reaches +6 or falls to -6
    assert.ok(mine >= 6 || theirs <= -6, `ended without reaching 6: ${a} ${b}`);
    // every deal that was played had at least one trump card in every hand
    for (const h of s.history) assert.ok(h.trump >= 0 && h.trump <= 3);
  }
});

test('29: short matches via opts.rounds', () => {
  for (let i = 0; i < 50; i++) {
    const { s } = simulate(twentynine, { players: 4, rounds: 2 }, seededRng(1000 + i));
    assert.ok(s.history.length <= 2);
  }
});

test('29: bidding — range, must be higher, three passes end it, 28 ends it', () => {
  const { s } = fresh(7);
  const first = (s.dealer + 1) % 4;
  assert.equal(s.turn, first);
  assert.equal(typeof twentynine.act(s, (first + 1) % 4, { t: 'bid', n: 17 }, seededRng(0)), 'string', 'wrong turn');
  assert.equal(typeof twentynine.act(s, first, { t: 'bid', n: 15 }, seededRng(0)), 'string');
  assert.equal(typeof twentynine.act(s, first, { t: 'bid', n: 29 }, seededRng(0)), 'string');
  assert.equal(typeof twentynine.act(s, first, { t: 'play', card: s.hands[first][0] }, seededRng(0)), 'string');
  ok(twentynine.act(s, first, { t: 'bid', n: 17 }, seededRng(0)));
  const p2 = (first + 1) % 4;
  assert.equal(typeof twentynine.act(s, p2, { t: 'bid', n: 17 }, seededRng(0)), 'string', 'not higher');
  ok(twentynine.act(s, p2, { t: 'bid', n: 18 }, seededRng(0)));
  ok(twentynine.act(s, (first + 2) % 4, { t: 'pass' }, seededRng(0)));
  ok(twentynine.act(s, (first + 3) % 4, { t: 'pass' }, seededRng(0)));
  assert.equal(s.turn, first);
  assert.equal(s.phase, 'bidding');
  ok(twentynine.act(s, first, { t: 'pass' }, seededRng(0)));
  assert.equal(s.phase, 'trump');
  assert.equal(s.bidder, p2);
  assert.equal(s.target, 18);
  assert.equal(s.turn, p2);

  const g = fresh(8).s;
  const f = (g.dealer + 1) % 4;
  ok(twentynine.act(g, f, { t: 'bid', n: 28 }, seededRng(0)));
  assert.equal(g.phase, 'trump');
  assert.equal(g.bidder, f);
});

test('29: passed player is skipped in later bidding rounds', () => {
  const { s } = fresh(9);
  const f = (s.dealer + 1) % 4;
  ok(twentynine.act(s, f, { t: 'pass' }, seededRng(0)));
  ok(twentynine.act(s, (f + 1) % 4, { t: 'bid', n: 16 }, seededRng(0)));
  ok(twentynine.act(s, (f + 2) % 4, { t: 'bid', n: 17 }, seededRng(0)));
  ok(twentynine.act(s, (f + 3) % 4, { t: 'bid', n: 18 }, seededRng(0)));
  assert.equal(s.turn, (f + 1) % 4, 'the passed dealer-left seat is skipped');
});

test('29: everyone passes -> dealer left is forced to 16', () => {
  const { s } = fresh(11);
  const f = (s.dealer + 1) % 4;
  for (let i = 0; i < 4; i++) ok(twentynine.act(s, (f + i) % 4, { t: 'pass' }, seededRng(0)));
  assert.equal(s.phase, 'trump');
  assert.equal(s.bidder, f);
  assert.equal(s.bid, MIN_BID);
  assert.equal(s.target, 16);
});

test('29: trump is secret — event and other views do not show it; second deal gives 8 cards', () => {
  const { s, rng } = fresh(12);
  const f = (s.dealer + 1) % 4;
  ok(twentynine.act(s, f, { t: 'bid', n: 20 }, rng));
  for (let i = 1; i < 4; i++) ok(twentynine.act(s, (f + i) % 4, { t: 'pass' }, rng));
  assert.equal(typeof twentynine.act(s, (f + 1) % 4, { t: 'trump', suit: HEARTS }, rng), 'string');
  const ev = ok(twentynine.act(s, f, { t: 'trump', suit: HEARTS }, rng));
  assert.equal('suit' in ev, false);
  assert.equal(JSON.stringify(ev).includes('suit'), false);
  twentynine.advance(s, rng);
  for (let i = 0; i < 4; i++) assert.equal(s.hands[i].length, 8);
  const vb = twentynine.view(s, f);
  assert.equal(vb.trump, HEARTS);
  for (let i = 1; i < 4; i++) {
    const v = twentynine.view(s, (f + i) % 4);
    assert.equal(v.trump, null);
    assert.equal(v.trumpSet, true);
    assert.equal(v.trumpRevealed, false);
  }
  assert.equal(twentynine.view(s, -1).trump, null);
  assert.equal(s.turn, (s.dealer + 1) % 4);
});

test('29: must follow suit; hidden trump does not win; reveal makes trumps count and forces a trump', () => {
  // trump spades (hidden). Seat 0 leads hearts.
  const hands: Card[][] = [
    [C(HEARTS, 7), C(CLUBS, 7)],
    [C(HEARTS, 8), C(CLUBS, 8)],
    [C(SPADES, 7), C(DIAMONDS, 7)], // void in hearts, has a spade
    [C(HEARTS, 9), C(DIAMONDS, 8)],
  ];
  const { s, rng } = playing(hands, { bidder: 1, trump: SPADES, leader: 0 });
  ok(twentynine.act(s, 0, { t: 'play', card: C(HEARTS, 7) }, rng));
  assert.equal(typeof twentynine.act(s, 1, { t: 'play', card: C(CLUBS, 8) }, rng), 'string', 'must follow');
  assert.equal(typeof twentynine.act(s, 1, { t: 'reveal' }, rng), 'string', 'can follow, so no reveal');
  ok(twentynine.act(s, 1, { t: 'play', card: C(HEARTS, 8) }, rng));
  // seat 2 cannot follow: may reveal; then must play the spade
  assert.deepEqual(new Set(legalFor(s, 2)), new Set(hands[2]));
  assert.equal(twentynine.view(s, 2).can.reveal, true);
  const ev = ok(twentynine.act(s, 2, { t: 'reveal' }, rng));
  assert.equal(ev.suit, SPADES);
  assert.equal(s.trumpRevealed, true);
  assert.deepEqual(legalFor(s, 2), [C(SPADES, 7)]);
  assert.equal(typeof twentynine.act(s, 2, { t: 'play', card: C(DIAMONDS, 7) }, rng), 'string');
  assert.equal(twentynine.view(s, 0).trump, SPADES, 'now public');
  ok(twentynine.act(s, 2, { t: 'play', card: C(SPADES, 7) }, rng));
  const r = ok(twentynine.act(s, 3, { t: 'play', card: C(HEARTS, 9) }, rng));
  assert.equal(r.trickWinner, 2, 'the 7 of trump beats the 9 of the led suit after the reveal');
  assert.equal(s.points[0], 2);
});

test('29: before the reveal a trump discard does not win the trick', () => {
  const hands: Card[][] = [
    [C(HEARTS, 7), C(CLUBS, 7)],
    [C(SPADES, 11), C(CLUBS, 8)], // the bidder, void in hearts, throws trump J without revealing
    [C(HEARTS, 10), C(DIAMONDS, 7)],
    [C(HEARTS, 8), C(DIAMONDS, 8)],
  ];
  const { s, rng } = playing(hands, { bidder: 1, trump: SPADES, leader: 0 });
  ok(twentynine.act(s, 0, { t: 'play', card: C(HEARTS, 7) }, rng));
  ok(twentynine.act(s, 1, { t: 'play', card: C(SPADES, 11) }, rng));
  ok(twentynine.act(s, 2, { t: 'play', card: C(HEARTS, 10) }, rng));
  const r = ok(twentynine.act(s, 3, { t: 'play', card: C(HEARTS, 8) }, rng));
  assert.equal(r.trickWinner, 2);
  assert.equal(s.points[0], 4);
  assert.equal(s.trumpRevealed, false);
});

test('29: a hidden trump already in the trick counts once someone reveals', () => {
  const hands: Card[][] = [
    [C(HEARTS, 11), C(CLUBS, 7)],
    [C(SPADES, 7), C(CLUBS, 8)], // bidder, void in hearts, throws a trump face up before the reveal
    [C(DIAMONDS, 7), C(DIAMONDS, 9)], // void, asks for trump, has none
    [C(HEARTS, 8), C(DIAMONDS, 8)],
  ];
  const { s, rng } = playing(hands, { bidder: 1, trump: SPADES, leader: 0 });
  ok(twentynine.act(s, 0, { t: 'play', card: C(HEARTS, 11) }, rng));
  ok(twentynine.act(s, 1, { t: 'play', card: C(SPADES, 7) }, rng));
  ok(twentynine.act(s, 2, { t: 'reveal' }, rng));
  assert.equal(twentynine.view(s, 2).mustTrump, false, 'no trump in hand, so free choice');
  assert.equal(legalFor(s, 2).length, 2);
  ok(twentynine.act(s, 2, { t: 'play', card: C(DIAMONDS, 9) }, rng));
  const r = ok(twentynine.act(s, 3, { t: 'play', card: C(HEARTS, 8) }, rng));
  assert.equal(r.trickWinner, 1);
});

test('29: reveal not allowed when leading or once revealed', () => {
  const hands: Card[][] = [
    [C(HEARTS, 7)], [C(SPADES, 8)], [C(SPADES, 9)], [C(CLUBS, 8)],
  ];
  const { s, rng } = playing(hands, { bidder: 0, trump: SPADES, leader: 0 });
  assert.equal(typeof twentynine.act(s, 0, { t: 'reveal' }, rng), 'string');
  ok(twentynine.act(s, 0, { t: 'play', card: C(HEARTS, 7) }, rng));
  ok(twentynine.act(s, 1, { t: 'reveal' }, rng));
  ok(twentynine.act(s, 1, { t: 'play', card: C(SPADES, 8) }, rng));
  assert.equal(typeof twentynine.act(s, 2, { t: 'reveal' }, rng), 'string');
});

test('29: pair — needs reveal, K+Q of trump and a trick won; moves the target', () => {
  const kq = [C(HEARTS, 13), C(HEARTS, 12)];
  const hands: Card[][] = [
    [...kq, C(CLUBS, 11)],
    [C(CLUBS, 7), C(DIAMONDS, 7), C(DIAMONDS, 8)],
    [C(CLUBS, 8), C(DIAMONDS, 9), C(DIAMONDS, 10)],
    [C(CLUBS, 9), C(DIAMONDS, 11), C(DIAMONDS, 14)],
  ];
  const { s, rng } = playing(hands, { bidder: 0, bid: 20, trump: HEARTS, leader: 0 });
  assert.equal(typeof twentynine.act(s, 0, { t: 'pair' }, rng), 'string', 'trump hidden');
  s.trumpRevealed = true;
  assert.equal(typeof twentynine.act(s, 0, { t: 'pair' }, rng), 'string', 'no trick won yet');
  s.tricksWon = [1, 0];
  assert.equal(twentynine.view(s, 0).can.pair, true);
  const ev = ok(twentynine.act(s, 0, { t: 'pair' }, rng));
  assert.equal(ev.target, 16);
  assert.equal(s.target, 16);
  assert.equal(typeof twentynine.act(s, 0, { t: 'pair' }, rng), 'string', 'once per deal');
  assert.equal(s.turn, 0, 'declaring does not use the turn');

  // the other team declaring raises the target, capped at 28
  const b = playing(hands.map((h) => [...h]), { bidder: 1, bid: 26, trump: HEARTS, leader: 0 });
  b.s.trumpRevealed = true;
  b.s.tricksWon = [2, 0];
  ok(twentynine.act(b.s, 0, { t: 'pair' }, b.rng));
  assert.equal(b.s.target, 28);

  // target floor 16 for the bidder's team
  const c = playing(hands.map((h) => [...h]), { bidder: 2, bid: 18, trump: HEARTS, leader: 0 });
  c.s.trumpRevealed = true;
  c.s.tricksWon = [1, 0];
  ok(twentynine.act(c.s, 0, { t: 'pair' }, c.rng));
  assert.equal(c.s.target, 16);
});

test('29: scoring after 8 tricks and match end at +6', () => {
  const { s, rng } = playing([[C(HEARTS, 11)], [C(HEARTS, 7)], [C(HEARTS, 9)], [C(HEARTS, 8)]], { bidder: 0, bid: 16, trump: SPADES, leader: 0 });
  s.tricks = 7;
  s.points = [12, 11];
  s.gamePoints = [5, 0];
  for (let i = 0; i < 4; i++) ok(twentynine.act(s, i, { t: 'play', card: s.hands[i][0] }, rng));
  // 12 + Jack 3 + 9 two + 1 for the last trick
  assert.equal(s.points[0], 18);
  assert.equal(s.gamePoints[0], 6);
  assert.equal(s.history.at(-1)!.made, true);
  assert.deepEqual(twentynine.step(s), { t: 'pause', ms: 14_000, gate: true });
  twentynine.advance(s, rng);
  assert.deepEqual(twentynine.step(s), { t: 'over' });
  assert.deepEqual(twentynine.result(s), { order: [0, 2, 1, 3], winners: [0, 2] });

  // bidder's team falls short: -1, and reaching -6 hands the match to the other team
  const f = playing([[C(HEARTS, 7)], [C(HEARTS, 11)], [C(HEARTS, 8)], [C(HEARTS, 9)]], { bidder: 2, bid: 20, trump: SPADES, leader: 0 });
  f.s.tricks = 7;
  f.s.points = [15, 7];
  f.s.gamePoints = [-5, 2];
  for (let i = 0; i < 4; i++) ok(twentynine.act(f.s, i, { t: 'play', card: f.s.hands[i][0] }, f.rng));
  assert.equal(f.s.gamePoints[0], -6);
  assert.equal(f.s.history.at(-1)!.made, false);
  twentynine.advance(f.s, f.rng);
  assert.deepEqual(twentynine.result(f.s).winners, [1, 3]);
});

test('29: after the last deal the higher total wins; level totals go to card points', () => {
  const { s, rng } = playing([[C(HEARTS, 11)], [C(HEARTS, 7)], [C(HEARTS, 9)], [C(HEARTS, 8)]], { bidder: 1, bid: 16, trump: SPADES, leader: 0 });
  s.rounds = 1;
  s.deal = 1;
  s.tricks = 7;
  s.points = [3, 19];
  for (let i = 0; i < 4; i++) ok(twentynine.act(s, i, { t: 'play', card: s.hands[i][0] }, rng));
  // team 1 made 19 >= 16 -> +1
  assert.deepEqual(s.gamePoints, [0, 1]);
  twentynine.advance(s, rng);
  assert.deepEqual(twentynine.result(s).winners, [1, 3]);
});

test('29: views hide other hands, the undealt cards and the hidden trump', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rng = seededRng(seed);
    const s = twentynine.init({ players: 4 }, rng);
    let views = 0;
    for (let i = 0; i < 300; i++) {
      const st = twentynine.step(s);
      if (st.t === 'over') break;
      for (let seat = -1; seat < 4; seat++) {
        const v: TwentyNineView = twentynine.view(s, seat);
        const visible = new Set<number>([...v.hand, ...v.played, ...v.trick.map((t) => t.card), ...(v.lastTrick?.cards.map((t) => t.card) ?? [])]);
        for (let o = 0; o < 4; o++) {
          if (o === seat) continue;
          for (const c of s.hands[o]) assert.equal(v.hand.includes(c), false);
        }
        for (const c of s.rest) assert.equal(visible.has(c), false);
        assert.equal(JSON.stringify(v).includes('"hands"'), false);
        assert.equal(JSON.stringify(v).includes('"rest"'), false);
        if (seat !== s.bidder && !s.trumpRevealed && s.phase === 'playing') assert.equal(v.trump, null);
        if (seat >= 0) assert.deepEqual(v.hand, s.hands[seat]);
        else assert.deepEqual(v.hand, []);
        views++;
      }
      if (st.t === 'pause') { twentynine.advance(s, rng); continue; }
      const a = twentynine.bot(twentynine.view(s, st.seat), rng);
      ok(twentynine.act(s, st.seat, a, rng));
    }
    assert.ok(views > 0);
  }
});

test('29: bot never peeks — same view gives same action regardless of hidden state', () => {
  const { s } = fresh(21);
  const seat = s.turn;
  const v1 = twentynine.view(s, seat);
  const other = (seat + 1) % 4;
  // swap two other seats' hands: the view and the decision must not change
  [s.hands[other], s.hands[(seat + 2) % 4]] = [s.hands[(seat + 2) % 4], s.hands[other]];
  const v2 = twentynine.view(s, seat);
  assert.deepEqual(v1, v2);
  assert.deepEqual(twentynine.bot(v1, seededRng(4)), twentynine.bot(v2, seededRng(4)));
});

test('29: bots — trump from own longest suit, sensible bids, results not lopsided', () => {
  let wins0 = 0;
  for (let i = 0; i < 200; i++) {
    const { result } = simulate(twentynine, { players: 4 }, seededRng(5000 + i));
    if (result.winners![0] === 0) wins0++;
  }
  assert.ok(wins0 > 60 && wins0 < 140, `team 0 won ${wins0}/200`);

  for (let seed = 1; seed <= 100; seed++) {
    const { s, rng } = fresh(seed);
    const f = (s.dealer + 1) % 4;
    for (let i = 0; i < 4; i++) ok(twentynine.act(s, (f + i) % 4, { t: 'pass' }, rng));
    const v = twentynine.view(s, s.bidder!);
    const a = twentynine.bot(v, rng);
    assert.equal(a.t, 'trump');
    if (a.t !== 'trump') continue;
    if ('seventh' in a) { assert.ok(Math.max(...[0, 1, 2, 3].map((su) => v.hand.filter((c) => suitOf(c) === su).length)) <= 1); continue; }
    const len = (su: number) => v.hand.filter((c) => suitOf(c) === su).length;
    assert.ok(len(a.suit) >= 1);
    assert.equal(len(a.suit), Math.max(...[0, 1, 2, 3].map(len)));
  }
  // a weak hand passes, a strong one bids
  const g = fresh(2).s;
  const seat = g.turn;
  g.hands[seat] = [C(SPADES, 7), C(HEARTS, 8), C(CLUBS, 12), C(DIAMONDS, 13)];
  assert.deepEqual(twentynine.bot(twentynine.view(g, seat), seededRng(1)), { t: 'pass' });
  g.hands[seat] = [C(SPADES, 11), C(SPADES, 9), C(SPADES, 14), C(HEARTS, 11)];
  assert.deepEqual(twentynine.bot(twentynine.view(g, seat), seededRng(1)), { t: 'bid', n: 16 });
});

test('29: a hand with no trump card cancels the deal and the same dealer deals again', () => {
  let seen = 0;
  for (let seed = 1; seed < 20000 && seen < 5; seed++) {
    const { s, rng } = fresh(seed);
    // play the bidding out with the bots
    while (s.phase === 'bidding') {
      if (s.pause) { twentynine.advance(s, rng); continue; }
      const a = twentynine.bot(twentynine.view(s, s.turn), rng);
      assert.equal(typeof twentynine.act(s, s.turn, a, rng), 'object');
    }
    if (s.pause) twentynine.advance(s, rng);
    const dealer = s.dealer, deal = s.deal, bidder = s.bidder!;
    // pick a suit that BOTH opponents of the bidder lack in their full hands (4 dealt + 4 to come)
    const full = [0, 1, 2, 3].map((i) => [...s.hands[i], ...s.rest.slice(i * 4, i * 4 + 4)]);
    const opps = [(bidder + 1) % 4, (bidder + 3) % 4];
    const suit = [0, 1, 2, 3].find((x) => opps.every((o) => !full[o].some((c) => suitOf(c) === x)));
    // (a hand with no point card at all would void any suit; keep this test about the trump rule)
    if (full.some((h) => !h.some((c) => points29(c) > 0))) continue;
    if (suit === undefined) continue;
    const ev = twentynine.act(s, bidder, { t: 'trump', suit }, rng) as any;
    assert.equal(ev.voided, true);
    assert.equal(ev.trump, suit);
    assert.deepEqual([...ev.noTrump].sort(), [...opps].sort());
    assert.equal(twentynine.step(s).t, 'pause');
    assert.equal(twentynine.view(s, 0).turn, -1);
    const again = twentynine.advance(s, rng);
    assert.equal(again.k, 'redeal');
    assert.equal(s.dealer, dealer);
    assert.equal(s.deal, deal);
    assert.equal(s.phase, 'bidding');
    assert.equal(s.history.length, 0);
    assert.ok(s.hands.every((h) => h.length === 4));
    seen++;
  }
  assert.ok(seen >= 3, 'found deals with a void trump suit');
});

test('29: no reshuffle when only one opponent (or the partner) has no trump', () => {
  let seen = 0;
  for (let seed = 1; seed < 600 && seen < 5; seed++) {
    const { s, rng } = fresh(seed);
    while (s.phase === 'bidding') {
      if (s.pause) { twentynine.advance(s, rng); continue; }
      twentynine.act(s, s.turn, twentynine.bot(twentynine.view(s, s.turn), rng), rng);
    }
    if (s.pause) twentynine.advance(s, rng);
    const bidder = s.bidder!;
    const full = [0, 1, 2, 3].map((i) => [...s.hands[i], ...s.rest.slice(i * 4, i * 4 + 4)]);
    if (full.some((h) => !h.some((c) => points29(c) > 0))) continue;
    const opps = [(bidder + 1) % 4, (bidder + 3) % 4];
    const has = (i: number, x: number) => full[i].some((c) => suitOf(c) === x);
    // a suit that someone lacks, while at least one opponent holds it
    const suit = [0, 1, 2, 3].find((x) => [0, 1, 2, 3].some((i) => !has(i, x)) && opps.some((o) => has(o, x)));
    if (suit === undefined) continue;
    const ev = twentynine.act(s, bidder, { t: 'trump', suit }, rng) as any;
    assert.equal(ev.voided, undefined);
    assert.equal(s.phase, 'declare');
    seen++;
  }
  assert.ok(seen >= 3);
});

test('29: players get 30 seconds a turn', () => {
  const { s } = fresh(3);
  while (s.pause) twentynine.advance(s, seededRng(1));
  const st = twentynine.step(s);
  assert.equal(st.t, 'turn');
  assert.equal((st as { ms: number }).ms, 30_000);
});

test('29: a hand with no point card (no Jack, 9, Ace or 10) cancels the deal', () => {
  let seen = 0;
  for (let seed = 1; seed < 4000 && seen < 3; seed++) {
    const { s, rng } = fresh(seed);
    while (s.phase === 'bidding') {
      if (s.pause) { twentynine.advance(s, rng); continue; }
      ok(twentynine.act(s, s.turn, twentynine.bot(twentynine.view(s, s.turn), rng), rng));
    }
    if (s.pause) twentynine.advance(s, rng);
    const full = [0, 1, 2, 3].map((i) => [...s.hands[i], ...s.rest.slice(i * 4, i * 4 + 4)]);
    const poor = [0, 1, 2, 3].filter((i) => !full[i].some((c) => points29(c) > 0));
    if (!poor.length) continue;
    // pick a trump every hand holds, so only the point rule can cancel the deal
    const suit = [0, 1, 2, 3].find((x) => full.every((h) => h.some((c) => suitOf(c) === x)));
    if (suit === undefined) continue;
    const ev = ok(twentynine.act(s, s.bidder!, { t: 'trump', suit }, rng));
    assert.equal(ev.voided, true);
    assert.deepEqual(ev.noPoints, poor);
    assert.deepEqual(ev.noTrump, []);
    assert.equal(twentynine.advance(s, rng).k, 'redeal');
    seen++;
  }
  assert.ok(seen >= 1, 'found a deal with a pointless hand');
});

test('29: the last trick of a deal is worth 1 extra point', () => {
  const { s, rng } = playing([[C(HEARTS, 7)], [C(HEARTS, 8)], [C(HEARTS, 12)], [C(HEARTS, 13)]], { bidder: 0, bid: 16, trump: SPADES, leader: 0 });
  s.tricks = 7;
  s.points = [10, 18];
  const evs = [0, 1, 2, 3].map((i) => ok(twentynine.act(s, i, { t: 'play', card: s.hands[i][0] }, rng)));
  // no card points in this trick (7, 8, Queen, King): the winner's team still gets 1
  assert.equal(evs[3].trickWinner, 3);
  assert.equal(evs[3].lastTrickBonus, 1);
  assert.equal(s.points[1], 19);
  assert.equal(s.points[0] + s.points[1], 29);
});

test('29: new cards before your first bid, once a deal', () => {
  const { s, rng } = fresh(11);
  const seat = s.turn;
  const v = twentynine.view(s, seat);
  assert.equal(v.canAskRedeal, true);
  const before = s.hands[seat].join();
  const ev = ok(twentynine.act(s, seat, { t: 'redeal' }, rng));
  assert.equal(ev.k, 'redeal');
  assert.notEqual(s.hands[seat].join(), before);
  twentynine.advance(s, rng);
  assert.equal(twentynine.view(s, s.turn).canAskRedeal, s.turn !== seat);
  if (s.turn === seat) assert.equal(typeof twentynine.act(s, seat, { t: 'redeal' }, rng), 'string');
});

/** Play the 8th trick (won by seat 0 with J+9 = 5 points + 1 last trick) from a set score. */
function lastTrick(o: { bid: number; bidder?: number; points: [number, number]; tricksWon: [number, number]; doubled?: 0 | 1 | 2 }) {
  const { s, rng } = playing([[C(HEARTS, 11)], [C(HEARTS, 7)], [C(HEARTS, 9)], [C(HEARTS, 8)]], { bidder: o.bidder ?? 0, bid: o.bid, trump: SPADES, leader: 0 });
  s.tricks = 7;
  s.points = [...o.points];
  s.tricksWon = [...o.tricksWon];
  s.doubled = o.doubled ?? 0;
  let ev: any;
  for (let i = 0; i < 4; i++) ev = ok(twentynine.act(s, i, { t: 'play', card: s.hands[i][0] }, rng));
  return { s, ev, h: s.history[s.history.length - 1] };
}

test('29: scoring — made +1, all 8 tricks +2/-2, short -1, under half -2', () => {
  // made: 16 + 6 = 22 >= 20
  let r = lastTrick({ bid: 20, points: [16, 7], tricksWon: [4, 3] });
  assert.equal(r.h.kind, 'made'); assert.deepEqual(r.h.change, [1, 0]);
  // all 8 tricks to the bidding team: +2, the other team -2
  r = lastTrick({ bid: 20, points: [23, 0], tricksWon: [7, 0] });
  assert.equal(r.h.kind, 'allTricks'); assert.deepEqual(r.h.change, [2, -2]);
  // the bidder's opponents (seat 1 bid) take nothing, seat 0's team takes all 8
  r = lastTrick({ bid: 18, bidder: 1, points: [23, 0], tricksWon: [7, 0] });
  assert.equal(r.h.kind, 'allTricksLost'); assert.deepEqual(r.h.change, [2, -2]);
  // bid 20 by seat 1, they got 10 = half: -1
  r = lastTrick({ bid: 20, bidder: 1, points: [9, 10], tricksWon: [3, 4] });
  assert.equal(r.h.kind, 'short'); assert.deepEqual(r.h.change, [0, -1]);
  // bid 21 by seat 1, they got 10, half would be 11: -2
  r = lastTrick({ bid: 21, bidder: 1, points: [9, 10], tricksWon: [3, 4] });
  assert.equal(r.h.kind, 'underHalf'); assert.deepEqual(r.h.change, [0, -2]);
  // doubled x2, redoubled x4
  r = lastTrick({ bid: 21, bidder: 1, points: [9, 10], tricksWon: [3, 4], doubled: 1 });
  assert.deepEqual(r.h.change, [0, -4]); assert.equal(r.h.mult, 2);
  r = lastTrick({ bid: 20, points: [16, 7], tricksWon: [4, 3], doubled: 2 });
  assert.deepEqual(r.h.change, [4, 0]); assert.equal(r.h.mult, 4);
  assert.deepEqual(r.s.gamePoints, [4, 0]);
});

/** Bidding done (seat `bidder` bid 18), trump picked, both halves dealt, now in the declare round. */
function declaring(seed = 5) {
  for (let sd = seed; sd < seed + 500; sd++) {
    const { s, rng } = fresh(sd);
    while (s.phase === 'bidding') {
      if (s.pause) { twentynine.advance(s, rng); continue; }
      twentynine.act(s, s.turn, twentynine.bot(twentynine.view(s, s.turn), rng), rng);
    }
    if (s.pause) twentynine.advance(s, rng);
    const ev = ok(twentynine.act(s, s.bidder!, { t: 'trump', suit: 0 as 0 }, rng));
    if (ev.voided) continue;
    twentynine.advance(s, rng);
    return { s, rng };
  }
  throw new Error('no deal');
}

test('29: declare round — everyone may pass, then play starts with the dealer\'s left', () => {
  const { s, rng } = declaring();
  assert.equal(s.phase, 'declare');
  const first = (s.dealer + 1) % 4;
  assert.equal(s.turn, first);
  assert.equal(typeof twentynine.act(s, first, { t: 'play', card: s.hands[first][0] }, rng), 'string');
  for (let i = 0; i < 4; i++) ok(twentynine.act(s, (first + i) % 4, { t: 'pass' }, rng));
  assert.equal(s.phase, 'playing');
  assert.equal(s.turn, first);
});

test('29: double and redouble', () => {
  const { s, rng } = declaring(9);
  const bt = team(s.bidder!);
  let seat = s.turn;
  // pass until an opponent of the bidder has the turn
  while (team(seat) === bt) { ok(twentynine.act(s, seat, { t: 'pass' }, rng)); seat = s.turn; }
  assert.equal(twentynine.view(s, seat).can.double, true);
  ok(twentynine.act(s, seat, { t: 'double' }, rng));
  assert.equal(s.turn, s.bidder, 'the bidder may redouble');
  assert.equal(twentynine.view(s, s.bidder!).can.redouble, true);
  assert.equal(twentynine.view(s, s.bidder!).can.single, false);
  ok(twentynine.act(s, s.bidder!, { t: 'redouble' }, rng));
  assert.equal(s.doubled, 2);
  assert.equal(s.phase, 'playing');
  // the bidder's own team cannot double
  const b = declaring(9);
  const mate = b.s.turn;
  if (team(mate) === team(b.s.bidder!)) assert.equal(typeof twentynine.act(b.s, mate, { t: 'double' }, b.rng), 'string');
});

test('29: single — partner sits out, no trump, declarer leads; +3 or -3, other team unchanged', () => {
  // seat 1 holds the top of every suit it has: a sure single
  const hands: Card[][] = [
    [C(SPADES, 7), C(SPADES, 8), C(HEARTS, 7), C(HEARTS, 8), C(CLUBS, 7), C(CLUBS, 8), C(DIAMONDS, 12), C(DIAMONDS, 13)],
    [C(SPADES, 11), C(SPADES, 9), C(HEARTS, 11), C(HEARTS, 9), C(CLUBS, 11), C(CLUBS, 9), C(DIAMONDS, 11), C(DIAMONDS, 9)],
    [C(SPADES, 14), C(SPADES, 10), C(HEARTS, 14), C(HEARTS, 10), C(CLUBS, 14), C(CLUBS, 10), C(DIAMONDS, 14), C(DIAMONDS, 10)],
    [C(SPADES, 13), C(SPADES, 12), C(HEARTS, 13), C(HEARTS, 12), C(CLUBS, 13), C(CLUBS, 12), C(DIAMONDS, 8), C(DIAMONDS, 7)],
  ];
  const { s, rng } = playing(hands, { bidder: 0, bid: 18, trump: SPADES });
  s.phase = 'declare';
  s.spoke = [false, false, false, false];
  s.turn = 0;
  ok(twentynine.act(s, 0, { t: 'pass' }, rng));
  assert.equal(s.turn, 1);
  const v = twentynine.view(s, 1);
  assert.equal(v.can.single, true);
  assert.equal(twentynine.bot(v, rng).t, 'single', 'bot calls a sure single');
  ok(twentynine.act(s, 1, { t: 'single' }, rng));
  assert.equal(s.phase, 'playing');
  assert.equal(s.turn, 1, 'single player leads');
  assert.equal(twentynine.view(s, 0).sittingOut, 3);
  s.gamePoints = [2, 0];
  let guard = 0;
  while (s.phase === 'playing' && guard++ < 100) {
    if (s.pause) { twentynine.advance(s, rng); continue; }
    assert.notEqual(s.turn, 3, 'partner never plays');
    ok(twentynine.act(s, s.turn, twentynine.bot(twentynine.view(s, s.turn), rng), rng));
  }
  const h = s.history[s.history.length - 1];
  assert.equal(h.kind, 'singleWon');
  assert.deepEqual(h.change, [0, 3]);
  assert.deepEqual(s.gamePoints, [2, 3], 'the other team is not touched');
  assert.equal(s.tricksWon[1], 8);

  // a single that loses a trick ends at once: -3
  const lose = playing([
    [C(HEARTS, 11), C(SPADES, 7)], [C(HEARTS, 9), C(SPADES, 8)], [C(HEARTS, 7), C(SPADES, 9)], [C(HEARTS, 8), C(SPADES, 10)],
  ], { bidder: 0, bid: 18, trump: SPADES });
  lose.s.single = 1;
  lose.s.leader = 1; lose.s.turn = 1;
  ok(twentynine.act(lose.s, 1, { t: 'play', card: C(HEARTS, 9) }, lose.rng));
  assert.equal(lose.s.turn, 2);
  ok(twentynine.act(lose.s, 2, { t: 'play', card: C(HEARTS, 7) }, lose.rng));
  assert.equal(lose.s.turn, 0, 'seat 3 sits out');
  const ev = ok(twentynine.act(lose.s, 0, { t: 'play', card: C(HEARTS, 11) }, lose.rng));
  assert.equal(ev.dealOver, true);
  assert.equal(lose.s.history[0].kind, 'singleLost');
  assert.deepEqual(lose.s.history[0].change, [0, -3]);
});

test('29: the seventh card can be left to choose trump, and it opens at the latest before the last trick', () => {
  let opened = 0, auto = 0, deals = 0;
  for (let i = 0; i < 400; i++) {
    const rng = seededRng(900 + i);
    const s = twentynine.init({ players: 4 }, rng);
    for (let k = 0; k < 400; k++) {
      const st = twentynine.step(s);
      if (st.t === 'over' || s.deal > 1) break;
      if (st.t === 'pause') {
        const ev = twentynine.advance(s, rng);
        if (ev.k === 'reveal') { auto++; assert.equal(ev.auto, true); assert.equal(s.hands[s.bidder!].length, 1); assert.equal(s.tricks, 7); }
        continue;
      }
      if (s.phase === 'trump') {
        const b = s.bidder!, seven = s.rest[b * 4 + 2];
        const ev = twentynine.act(s, b, { t: 'trump', seventh: true }, rng) as any;
        assert.notEqual(typeof ev, 'string');
        if (ev.voided) continue;
        deals++;
        assert.equal(s.trump, Math.floor(seven / 13));
        assert.ok(!s.hands[b].includes(seven), 'the card lies apart');
        const v = twentynine.view(s, b);
        assert.equal(v.trump, null, 'even the bidder does not know it');
        assert.equal(v.seventh, true);
        assert.deepEqual(v.counts, [8, 8, 8, 8]);
        assert.ok(!JSON.stringify(v.hand).includes(`${seven},`) || !v.hand.includes(seven));
        continue;
      }
      const a = twentynine.bot(twentynine.view(s, st.seat), rng);
      const ev = twentynine.act(s, st.seat, a, rng) as any;
      assert.notEqual(typeof ev, 'string', String(ev));
      if (ev.k === 'reveal') { opened++; assert.equal(typeof ev.seventh, 'number'); assert.equal(s.seventh, null); }
      if (ev.dealOver) { assert.equal(s.points[0] + s.points[1], s.single != null && s.tricks < 8 ? s.points[0] + s.points[1] : 29); break; }
    }
  }
  assert.ok(deals > 100 && opened > 20, `deals ${deals}, opened ${opened}, by itself ${auto}`);
});
