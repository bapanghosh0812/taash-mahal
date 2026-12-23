import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPots, evaluate7, poker, preflopScore, type PokerState } from '../src/games/poker';
import { seededRng, simulate } from '../src/games/types';
import { makeCard, type Card } from '../src/cards';

// card helper: c('As'), c('Td'), c('2c')
const SUIT: Record<string, 0 | 1 | 2 | 3> = { s: 0, h: 1, c: 2, d: 3 };
const RANK: Record<string, number> = { T: 10, J: 11, Q: 12, K: 13, A: 14 };
const c = (x: string): Card => makeCard(SUIT[x[1]], RANK[x[0]] ?? Number(x[0]));
const cs = (x: string) => x.split(' ').map(c);

const total = (s: PokerState) => s.stacks.reduce((a, b) => a + b, 0) + s.contrib.reduce((a, b) => a + b, 0);

// ------------------------------------------------------------------------------------------
// hand evaluation

test('evaluate7: categories and names', () => {
  const cases: [string, string][] = [
    ['As Ks Qs Js Ts 2d 3c', 'Royal flush'],
    ['9h 8h 7h 6h 5h Ad Ac', 'Straight flush'],
    ['7c 7d 7h 7s Kd 2c 3c', 'Four of a kind'],
    ['Kc Kd Kh 2s 2d 9c 3c', 'Full house'],
    ['Ac 9c 7c 4c 2c Kd Qh', 'Flush'],
    ['9c 8d 7h 6s 5c Kd 2h', 'Straight'],
    ['Ac 2d 3h 4s 5c Kd 9h', 'Straight'],
    ['Qc Qd Qh 8s 5c 3d 2h', 'Three of a kind'],
    ['Jc Jd 4h 4s Ac 3d 2h', 'Two pair'],
    ['Tc Td 8h 6s Ac 3d 2h', 'Pair'],
    ['Ac Jd 8h 6s 4c 3d 2s', 'High card'],
  ];
  for (const [cards, name] of cases) assert.equal(evaluate7(cs(cards)).name, name, cards);
});

test('evaluate7: ordering and tie-breaks', () => {
  const sc = (x: string) => evaluate7(cs(x)).score;
  // the wheel is the lowest straight
  assert.ok(sc('Ac 2d 3h 4s 5c Kd 9h') < sc('2c 3d 4h 5s 6c Kd 9h'));
  // ace-high straight beats king-high
  assert.ok(sc('Ac Kd Qh Js Tc 2d 3h') > sc('9c Kd Qh Js Tc 2d 3h'));
  // steel wheel is a straight flush, but lowest
  assert.equal(evaluate7(cs('Ah 2h 3h 4h 5h Kd 9c')).name, 'Straight flush');
  assert.ok(sc('Ah 2h 3h 4h 5h Kd 9c') < sc('2h 3h 4h 5h 6h Kd 9c'));
  // flush beats straight; full house beats flush
  assert.ok(sc('Ac 9c 7c 4c 2c Kd Qh') > sc('9c 8d 7h 6s 5c Kd 2h'));
  assert.ok(sc('2c 2d 2h 3s 3d 9c 4c') > sc('Ac Kc Qc Jc 9c 2d 3h'));
  // two trips make the best full house
  assert.equal(sc('Kc Kd Kh 9s 9d 9c 2h'), sc('Kc Kd Kh 9s 9d 3c 2h'));
  // two pair: third pair can be the kicker
  assert.ok(sc('Jc Jd 4h 4s 3c 3d Ah') > sc('Jc Jd 4h 4s 3c 3d Kh'));
  assert.equal(sc('Jc Jd 4h 4s 3c 3d 2h'), sc('Jc Jd 4h 4s 3c 2d 2h'));
  // pair kickers count, sixth card does not
  assert.ok(sc('Tc Td Ah 8s 6c 3d 2h') > sc('Tc Td Kh 8s 6c 3d 2h'));
  assert.equal(sc('Tc Td Ah 8s 6c 3d 2h'), sc('Tc Td Ah 8s 6c 4d 2h'));
  // quads kicker
  assert.ok(sc('7c 7d 7h 7s Ad 2c 3c') > sc('7c 7d 7h 7s Kd Qc Jc'));
  // fewer than 7 cards works
  assert.equal(evaluate7(cs('As Ad')).name, 'Pair');
  assert.equal(evaluate7(cs('As Kd 9h 9c 2s')).name, 'Pair');
});

test('preflop score ranks hands sensibly', () => {
  assert.ok(preflopScore(cs('As Ad')) > preflopScore(cs('Ks Kd')));
  assert.ok(preflopScore(cs('As Ks')) > preflopScore(cs('As Kd')));
  assert.ok(preflopScore(cs('9s 8s')) > preflopScore(cs('9s 4d')));
  assert.ok(preflopScore(cs('7d 2c')) < 2);
});

// ------------------------------------------------------------------------------------------
// full games

test('poker: 300 full bot games for every seat count', () => {
  for (const players of poker.seatOptions) {
    for (let i = 0; i < 300; i++) {
      const rng = seededRng(i * 7 + players);
      const { result, s } = simulate(poker, { players }, rng);
      assert.equal(result.order.length, players);
      assert.equal(new Set(result.order).size, players);
      assert.equal(result.stacks!.length, players);
      assert.equal(result.stacks!.reduce((a, b) => a + b, 0), players * 2000, 'chips are conserved');
      assert.ok(result.stacks!.every((x) => x >= 0 && Number.isInteger(x)));
      for (let k = 1; k < players; k++) assert.ok(result.stacks![result.order[k - 1]] >= result.stacks![result.order[k]]);
      assert.ok(s.handNo <= 10);
      assert.ok(s.handNo === 10 || s.out.filter((o) => !o).length === 1);
    }
  }
});

test('poker: custom buy-in, blinds and hand count', () => {
  for (let i = 0; i < 60; i++) {
    const { result, s } = simulate(poker, { players: 3, buyIn: 500, boot: 50, rounds: 25 }, seededRng(1000 + i));
    assert.equal(result.stacks!.reduce((a, b) => a + b, 0), 1500);
    assert.equal(s.bb, 50);
    assert.equal(s.sb, 25);
    assert.ok(s.handNo <= 25);
  }
});

test('poker: chips are conserved after every action', () => {
  const rng = seededRng(77);
  const s = poker.init({ players: 5 }, rng);
  for (let i = 0; i < 5000; i++) {
    const st = poker.step(s);
    if (st.t === 'over') break;
    if (st.t === 'pause') poker.advance(s, rng);
    else assert.equal(typeof poker.act(s, st.seat, poker.bot(poker.view(s, st.seat), rng), rng), 'object');
    assert.equal(total(s), 10_000);
  }
});

// ------------------------------------------------------------------------------------------
// rules

/** A fresh game past the deal pause. */
function fresh(players: number, seed = 1, opts: { buyIn?: number; boot?: number } = {}) {
  const rng = seededRng(seed);
  const s = poker.init({ players, ...opts }, rng);
  poker.advance(s, rng);
  return { s, rng };
}

test('heads-up: dealer posts small blind and acts first pre-flop, last after', () => {
  const { s, rng } = fresh(2);
  const d = s.dealer, o = 1 - d;
  assert.equal(s.sbSeat, d);
  assert.equal(s.bbSeat, o);
  assert.equal(s.bet[d], 10);
  assert.equal(s.bet[o], 20);
  assert.equal(s.turn, d);
  assert.equal(typeof poker.act(s, d, { t: 'call' }, rng), 'object');
  // big blind has the option
  assert.equal(s.turn, o);
  assert.equal(poker.view(s, o).can.check, true);
  poker.act(s, o, { t: 'check' }, rng);
  assert.equal(s.pause, 'street');
  poker.advance(s, rng);
  assert.equal(s.board.length, 3);
  assert.equal(s.turn, o, 'big blind acts first after the flop');
});

test('button and blinds move each hand; 3+ players: UTG acts first', () => {
  const { s, rng } = fresh(4, 3);
  const d = s.dealer;
  assert.equal(s.sbSeat, (d + 1) % 4);
  assert.equal(s.bbSeat, (d + 2) % 4);
  assert.equal(s.turn, (d + 3) % 4);
  // everyone folds to the big blind
  for (let k = 0; k < 3; k++) poker.act(s, s.turn, { t: 'fold' }, rng);
  assert.equal(s.pause, 'hand');
  assert.equal(s.showdown!.byFold, true);
  assert.equal(s.showdown!.shown.length, 0);
  assert.equal(s.stacks[(d + 2) % 4], 2010);
  poker.advance(s, rng);
  assert.equal(s.dealer, (d + 1) % 4);
  assert.equal(s.handNo, 2);
});

test('minimum raise is the last raise size; bad amounts are refused', () => {
  const { s, rng } = fresh(3, 4);
  const p = s.turn;
  assert.equal(poker.view(s, p).minRaiseTo, 40);
  assert.equal(typeof poker.act(s, p, { t: 'raise', to: 39 }, rng), 'string');
  assert.equal(typeof poker.act(s, p, { t: 'raise', to: 2001 }, rng), 'string');
  assert.equal(typeof poker.act(s, p, { t: 'raise', to: 60.5 }, rng), 'string');
  assert.equal(typeof poker.act(s, p, { t: 'check' }, rng), 'string');
  assert.equal(typeof poker.act(s, (p + 1) % 3, { t: 'call' }, rng), 'string', 'not your turn');
  assert.equal(typeof poker.act(s, p, { t: 'raise', to: 100 }, rng), 'object'); // raise of 80
  const q = s.turn;
  assert.equal(poker.view(s, q).minRaiseTo, 180);
  assert.equal(poker.view(s, q).maxRaiseTo, 2000);
});

test('a short all-in does not reopen betting for players who already acted', () => {
  const { s, rng } = fresh(3, 5);
  const [a, b, bbs] = [s.turn, (s.turn + 1) % 3, (s.turn + 2) % 3];
  assert.equal(bbs, s.bbSeat);
  s.stacks[b] = 140; // small blind already posted 10: 150 in total
  poker.act(s, a, { t: 'raise', to: 100 }, rng); // raise of 80
  poker.act(s, b, { t: 'allin' }, rng); // to 150: only 50 more, short of a full raise
  assert.equal(s.curBet, 150);
  assert.equal(s.minRaise, 80);
  poker.act(s, bbs, { t: 'call' }, rng);
  const v = poker.view(s, a);
  assert.equal(s.turn, a);
  assert.equal(v.can.call, true);
  assert.equal(v.can.raise, false);
  assert.equal(v.can.allin, false);
  assert.equal(typeof poker.act(s, a, { t: 'raise', to: 400 }, rng), 'string');
  assert.equal(typeof poker.act(s, a, { t: 'call' }, rng), 'object');
  assert.equal(s.pause, 'street');
});

test('a full raise does reopen betting', () => {
  const { s, rng } = fresh(3, 6);
  const [a, b] = [s.turn, (s.turn + 1) % 3];
  poker.act(s, a, { t: 'call' }, rng); // limp 20
  poker.act(s, b, { t: 'raise', to: 60 }, rng);
  poker.act(s, s.turn, { t: 'call' }, rng);
  assert.equal(s.turn, a);
  assert.equal(poker.view(s, a).can.raise, true);
});

test('side pots: three all-ins of different sizes, uncalled chips go back', () => {
  const { s, rng } = fresh(3, 8);
  const [a, b, c3] = [s.turn, (s.turn + 1) % 3, (s.turn + 2) % 3];
  // a has 300, b (sb) 600, c (bb) 1000 in total
  s.stacks[a] = 300; s.stacks[b] = 590; s.stacks[c3] = 980;
  s.hole[a] = cs('As Ad'); s.hole[b] = cs('Ks Kd'); s.hole[c3] = cs('Qs Qd');
  s.deck = cs('2c 7h 9d 3s 4h');
  poker.act(s, a, { t: 'allin' }, rng);
  poker.act(s, b, { t: 'allin' }, rng);
  poker.act(s, c3, { t: 'call' }, rng);
  // c's bet above b's 600 was uncalled... c called to 600 only, nothing extra
  assert.equal(s.contrib[c3], 600);
  assert.equal(s.stacks[c3], 400);
  for (let i = 0; i < 4; i++) poker.advance(s, rng);
  const sd = s.showdown!;
  assert.equal(sd.byFold, false);
  assert.equal(sd.shown.length, 3);
  assert.deepEqual(sd.pots.map((p) => [p.amount, p.winners]), [[900, [a]], [600, [b]]]);
  assert.equal(s.stacks[a], 900);
  assert.equal(s.stacks[b], 600);
  assert.equal(s.stacks[c3], 400);
});

test('uncalled all-in is returned at the end of the round', () => {
  const { s, rng } = fresh(2, 9);
  const d = s.dealer, o = 1 - d;
  s.stacks[o] = 280; // bb has 300 in total
  poker.act(s, d, { t: 'allin' }, rng); // 2000
  poker.act(s, o, { t: 'call' }, rng); // all-in 300
  assert.equal(s.pause, 'street');
  assert.equal(s.contrib[d], 300);
  assert.equal(s.stacks[d], 1700);
  assert.equal(s.allIn[d], false);
  // nobody can bet: the board runs out with pauses, then showdown
  for (let i = 0; i < 4; i++) { assert.equal(s.pause, 'street'); poker.advance(s, rng); }
  assert.equal(s.board.length, 5);
  assert.equal(s.pause, 'hand');
  assert.equal(total(s), 2300);
});

test('split pot: three-way tie on a board straight', () => {
  const { s, rng } = fresh(3, 10);
  const d = s.dealer;
  const [a, b, c3] = [s.turn, (s.turn + 1) % 3, (s.turn + 2) % 3]; // a is the dealer in 3-handed
  assert.equal(a, d);
  s.hole[a] = cs('2c 3d'); s.hole[b] = cs('4c 5d'); s.hole[c3] = cs('4h 5s');
  s.deck = cs('Ac Kd Qh Js Tc');
  poker.act(s, a, { t: 'raise', to: 41 }, rng);
  poker.act(s, b, { t: 'call' }, rng);
  poker.act(s, c3, { t: 'call' }, rng);
  // everyone checks it down
  while (s.pause !== 'hand') {
    if (s.pause) { poker.advance(s, rng); continue; }
    poker.act(s, s.turn, { t: 'check' }, rng);
  }
  // board straight: all three tie, 123 split 41 each
  assert.deepEqual(s.showdown!.pots[0].winners, [0, 1, 2]);
  assert.equal(s.stacks[a], 2000);
});

test('split pot odd chip order', () => {
  const { s, rng } = fresh(3, 11);
  const [a, b, c3] = [s.turn, (s.turn + 1) % 3, (s.turn + 2) % 3]; // a dealer, b sb, c bb
  s.hole[a] = cs('2c 3d'); s.hole[b] = cs('Ah 9s'); s.hole[c3] = cs('Ad 9c');
  s.deck = cs('Kc Qd 7h 5s 4c');
  poker.act(s, a, { t: 'raise', to: 41 }, rng);
  poker.act(s, b, { t: 'call' }, rng);
  poker.act(s, c3, { t: 'call' }, rng);
  poker.advance(s, rng); // flop
  poker.act(s, s.turn, { t: 'check' }, rng);
  poker.act(s, s.turn, { t: 'check' }, rng);
  poker.act(s, s.turn, { t: 'fold' }, rng); // a folds
  while (s.pause !== 'hand') {
    if (s.pause) { poker.advance(s, rng); continue; }
    poker.act(s, s.turn, { t: 'check' }, rng);
  }
  // 123 between b and c: 62 to b (first left of the button), 61 to c
  assert.deepEqual(s.showdown!.pots[0].winners, [b, c3].sort((x, y) => x - y));
  assert.equal(s.stacks[b], 2000 - 41 + 62);
  assert.equal(s.stacks[c3], 2000 - 41 + 61);
  assert.equal(s.showdown!.shown.length, 2);
  assert.equal(s.showdown!.shown.some((x) => x.seat === a), false, 'folded hand is never shown');
});

test('busted seats are out and the match ends when one seat has every chip', () => {
  const { s, rng } = fresh(2, 12);
  const d = s.dealer, o = 1 - d;
  s.hole[d] = cs('As Ad'); s.hole[o] = cs('7c 2d');
  s.deck = cs('Ac Kd 9h 5s 3c');
  poker.act(s, d, { t: 'allin' }, rng);
  poker.act(s, o, { t: 'call' }, rng);
  while (poker.step(s).t === 'pause') poker.advance(s, rng);
  assert.equal(poker.step(s).t, 'over');
  assert.equal(s.out[o], true);
  const r = poker.result(s);
  assert.deepEqual(r.order, [d, o]);
  assert.equal(r.stacks![d], 4000);
});

test('a busted seat is skipped for button, blinds and deals', () => {
  for (let seed = 0; seed < 20; seed++) {
    const { s, rng } = fresh(3, 14 + seed);
    const gone = seed % 3;
    // pretend this seat lost everything in the hand that just ended
    s.out[gone] = true; s.stacks[gone] = 0;
    s.pause = 'hand';
    poker.advance(s, rng);
    assert.equal(s.inHand[gone], false);
    assert.deepEqual(s.hole[gone], []);
    assert.notEqual(s.dealer, gone);
    assert.notEqual(s.sbSeat, gone);
    assert.notEqual(s.bbSeat, gone);
    // two players left: heads-up rules, the dealer is the small blind
    assert.equal(s.sbSeat, s.dealer);
    assert.equal(poker.view(s, gone).seats[gone].out, true);
  }
});

test('checking is refused facing a bet, calling refused with nothing to call, actions refused during pauses', () => {
  const rng = seededRng(15);
  const s = poker.init({ players: 4 }, rng);
  assert.equal(typeof poker.act(s, s.turn, { t: 'call' }, rng), 'string', 'deal pause');
  poker.advance(s, rng);
  assert.equal(typeof poker.act(s, s.turn, { t: 'check' }, rng), 'string');
  assert.equal(typeof poker.act(s, s.turn, { t: 'nope' } as never, rng), 'string');
  for (let k = 0; k < 3; k++) poker.act(s, s.turn, { t: 'call' }, rng);
  assert.equal(s.turn, s.bbSeat);
  assert.equal(typeof poker.act(s, s.turn, { t: 'call' }, rng), 'string');
});

// ------------------------------------------------------------------------------------------
// privacy

test('view shows only the seat\'s own hole cards', () => {
  for (let seed = 0; seed < 30; seed++) {
    const rng = seededRng(seed);
    const s = poker.init({ players: 5 }, rng);
    for (let me = -1; me < 5; me++) {
      const v = poker.view(s, me);
      const json = JSON.stringify(v);
      assert.equal(json.includes('"deck"'), false);
      assert.deepEqual(v.hole, me >= 0 ? s.hole[me] : []);
      for (let other = 0; other < 5; other++) {
        if (other === me) continue;
        // the view's card lists hold none of another seat's hole cards
        const visible = [...v.hole, ...v.board];
        for (const card of s.hole[other]) assert.equal(visible.includes(card), false);
      }
      // no number array in the view equals another seat's hand
      for (let other = 0; other < 5; other++) {
        if (other !== me) assert.equal(json.includes(JSON.stringify(s.hole[other])), false);
      }
    }
  }
});

test('folded players\' cards never appear at showdown; only showdown players are revealed', () => {
  for (let seed = 0; seed < 200; seed++) {
    const rng = seededRng(500 + seed);
    const s = poker.init({ players: 4 }, rng);
    for (let i = 0; i < 3000 && poker.step(s).t !== 'over'; i++) {
      const st = poker.step(s);
      if (st.t === 'pause') {
        poker.advance(s, rng);
        const sd = s.showdown;
        if (sd && s.pause === 'hand') {
          for (const sh of sd.shown) assert.equal(s.folded[sh.seat], false);
          if (sd.byFold) assert.equal(sd.shown.length, 0);
        }
      } else if (st.t === 'turn') {
        poker.act(s, st.seat, poker.bot(poker.view(s, st.seat), rng), rng);
      }
    }
  }
});

test('buildPots merges equal layers and separates side pots', () => {
  const pots = buildPots([100, 100, 100, 0], [false, false, true, false]);
  assert.deepEqual(pots.map((p) => [p.amount, p.eligible]), [[300, [0, 1]]]);
  const p2 = buildPots([50, 200, 200], [false, false, false]);
  assert.deepEqual(p2.map((p) => [p.amount, p.eligible]), [[150, [0, 1, 2]], [300, [1, 2]]]);
});
