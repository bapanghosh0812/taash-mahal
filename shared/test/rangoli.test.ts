import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLORS, canPlayOn, handPoints, rangoli, rcard, type RangoliState } from '../src/games/rangoli';
import { seededRng, simulate, type Rng } from '../src/games/types';

const rng0: Rng = { int: () => 0 };

/** Ids: colour c number k (first copy) = c*25 + k (k 0..9); Ruko c*25+19, Ulta +21, Do Lo +23; Rang 100, Rang+4 104. */
const num = (c: number, k: number) => c * 25 + k;
const RUKO = (c: number) => c * 25 + 19;
const ULTA = (c: number) => c * 25 + 21;
const DOLO = (c: number) => c * 25 + 23;
const RANG = 100;
const RANG4 = 104;

/** A hand-made state in play phase. Cards not in hands/discard go to the draw pile. */
function mk(n: number, hands: number[][], top: number, opts: Partial<RangoliState> = {}): RangoliState {
  const used = new Set([...hands.flat(), top]);
  const draw = [...Array(108).keys()].filter((c) => !used.has(c));
  return {
    n, hands: hands.map((h) => [...h]), draw, discard: [top], color: rcard(top).color, dir: 1, dealer: n - 1, turn: 0, drew: null,
    phase: 'play', winner: null, last: null, turns: 0, idle: 0, order: null, ...opts,
  };
}

test('rangoli deck: 108 cards with the right make-up and points', () => {
  assert.deepEqual([...COLORS], ['Kesar', 'Mor', 'Patta', 'Gulabi']);
  const all = [...Array(108).keys()].map(rcard);
  const count = (f: (c: ReturnType<typeof rcard>) => boolean) => all.filter(f).length;
  for (let col = 0; col < 4; col++) {
    assert.equal(count((c) => c.color === col && c.kind === 'num' && c.num === 0), 1);
    for (let k = 1; k <= 9; k++) assert.equal(count((c) => c.color === col && c.kind === 'num' && c.num === k), 2);
    for (const kind of ['ruko', 'ulta', 'dolo'] as const) assert.equal(count((c) => c.color === col && c.kind === kind), 2);
  }
  assert.equal(count((c) => c.kind === 'rang' && c.color === -1), 4);
  assert.equal(count((c) => c.kind === 'rang4' && c.color === -1), 4);
  assert.equal(rcard(num(0, 7)).points, 7);
  assert.equal(rcard(RUKO(1)).points, 20);
  assert.equal(rcard(RANG4).points, 50);
  assert.equal(handPoints([num(2, 9), RANG, DOLO(3)]), 79);
  assert.throws(() => rcard(108));
});

for (const players of [4, 3, 2]) {
  test(`rangoli: 300 full bot games with ${players} players`, () => {
    let wins = 0;
    for (let i = 0; i < 300; i++) {
      const { result, s } = simulate(rangoli, { players }, seededRng(i * 7 + players));
      assert.equal(result.order.length, players);
      assert.equal(new Set(result.order).size, players);
      assert.equal(s.phase, 'over');
      // every card is still somewhere exactly once
      const all = [...s.hands.flat(), ...s.draw, ...s.discard].sort((a, b) => a - b);
      assert.deepEqual(all, [...Array(108).keys()]);
      if (s.winner !== null) {
        wins++;
        assert.equal(result.order[0], s.winner);
        assert.equal(s.hands[s.winner].length, 0);
        const rest = result.order.slice(1).map((x) => handPoints(s.hands[x]));
        for (let k = 1; k < rest.length; k++) assert.ok(rest[k - 1] <= rest[k]);
      }
    }
    assert.ok(wins >= 295, `games should end with someone going out (${wins}/300)`);
  });
}

test('rangoli init: 7 cards each, never starts on Rang +4, first card effects', () => {
  for (let i = 0; i < 400; i++) {
    for (const players of [2, 3, 4]) {
      const rng = seededRng(1000 + i);
      const s = rangoli.init({ players }, rng);
      const top = s.discard[0];
      const c = rcard(top);
      assert.notEqual(c.kind, 'rang4');
      const first = (s.dealer + 1) % players;
      const ev = s.last as any;
      if (c.kind === 'dolo') {
        assert.equal(s.hands[first].length, 9);
        assert.equal(s.turn, (s.dealer + 2) % players);
        assert.deepEqual(ev.penalty, { seat: first, n: 2 });
      } else {
        for (const h of s.hands) assert.equal(h.length, 7);
      }
      if (c.kind === 'ruko' || (c.kind === 'ulta' && players === 2)) assert.equal(s.turn, (s.dealer + 2) % players);
      if (c.kind === 'ulta' && players > 2) {
        assert.equal(s.dir, -1);
        assert.equal(s.turn, (s.dealer - 1 + players) % players);
      }
      if (c.kind === 'num' || c.kind === 'rang') assert.equal(s.turn, first);
      if (c.kind === 'rang') {
        assert.equal(s.color, -1);
        // free colour: any card is legal for the first player
        rangoli.advance(s, rng);
        const v = rangoli.view(s, s.turn);
        assert.equal(v.legal.length, v.hand.length);
      }
      assert.equal(rangoli.step(s).t, c.kind === 'rang' ? 'turn' : 'pause');
    }
  }
});

test('rangoli matching: colour, number or kind; wilds always', () => {
  assert.ok(canPlayOn(num(0, 3), num(0, 8), 0)); // colour
  assert.ok(canPlayOn(num(2, 8), num(0, 8), 0)); // number
  assert.ok(!canPlayOn(num(2, 7), num(0, 8), 0));
  assert.ok(canPlayOn(RUKO(3), RUKO(1), 1)); // kind
  assert.ok(!canPlayOn(ULTA(3), RUKO(1), 1));
  assert.ok(!canPlayOn(RUKO(3), num(1, 5), 1));
  assert.ok(canPlayOn(RANG, num(1, 5), 1));
  assert.ok(canPlayOn(RANG4 + 2, num(1, 5), 1));
  // after a wild, only the chosen colour (or another wild)
  assert.ok(canPlayOn(num(2, 4), RANG, 2));
  assert.ok(!canPlayOn(num(1, 4), RANG, 2));
  assert.ok(canPlayOn(num(1, 4), RANG, -1)); // free start
});

test('rangoli act validation', () => {
  const s = mk(3, [[num(0, 3), num(1, 5), RANG], [num(0, 4), num(0, 5)], [num(2, 2), num(2, 3)]], num(0, 9));
  assert.equal(typeof rangoli.act(s, 1, { t: 'draw' }, rng0), 'string'); // wrong turn
  assert.equal(typeof rangoli.act(s, 0, { t: 'play', card: num(1, 5) }, rng0), 'string'); // no match
  assert.equal(typeof rangoli.act(s, 0, { t: 'play', card: num(2, 2) }, rng0), 'string'); // not in hand
  assert.equal(typeof rangoli.act(s, 0, { t: 'play', card: 999 }, rng0), 'string');
  assert.equal(typeof rangoli.act(s, 0, { t: 'play', card: RANG }, rng0), 'string'); // no colour
  assert.equal(typeof rangoli.act(s, 0, { t: 'play', card: RANG, color: 7 as any }, rng0), 'string');
  assert.equal(typeof rangoli.act(s, 0, { t: 'pass' }, rng0), 'string'); // pass without drawing
  assert.equal(typeof rangoli.act(s, 0, { t: 'x' } as any, rng0), 'string');
  const ev = rangoli.act(s, 0, { t: 'play', card: RANG, color: 2 }, rng0) as any;
  assert.equal(ev.k, 'play');
  assert.equal(s.color, 2);
  assert.equal(s.turn, 1);
  assert.equal(typeof rangoli.act(s, 1, { t: 'play', card: num(0, 4) }, rng0), 'string'); // colour is Patta now
});

test('rangoli Ruko skips, Ulta reverses (and skips with 2 players)', () => {
  let s = mk(4, [[RUKO(0), num(0, 1)], [num(3, 3)], [num(3, 3) + 9], [num(3, 4)]], num(0, 9));
  rangoli.act(s, 0, { t: 'play', card: RUKO(0) }, rng0);
  assert.equal(s.turn, 2);
  s = mk(4, [[ULTA(0), num(0, 1)], [num(3, 3)], [num(3, 3) + 9], [num(3, 4)]], num(0, 9));
  rangoli.act(s, 0, { t: 'play', card: ULTA(0) }, rng0);
  assert.equal(s.dir, -1);
  assert.equal(s.turn, 3);
  s = mk(2, [[ULTA(0), num(0, 1)], [num(3, 3)]], num(0, 9));
  rangoli.act(s, 0, { t: 'play', card: ULTA(0) }, rng0);
  assert.equal(s.turn, 0);
});

test('rangoli Do Lo and Rang +4: next draws and loses the turn, no stacking', () => {
  let s = mk(3, [[DOLO(0), num(0, 1)], [DOLO(1), num(1, 2)], [num(3, 4)]], num(0, 9));
  rangoli.act(s, 0, { t: 'play', card: DOLO(0) }, rng0);
  assert.equal(s.hands[1].length, 4);
  assert.equal(s.turn, 2);
  s = mk(3, [[RANG4, num(0, 1)], [RANG4 + 1, num(1, 2)], [num(3, 4)]], num(0, 9));
  const ev = rangoli.act(s, 0, { t: 'play', card: RANG4, color: 3 }, rng0) as any;
  assert.deepEqual(ev.penalty, { seat: 1, n: 4 });
  assert.equal(s.hands[1].length, 6);
  assert.equal(s.turn, 2);
  assert.equal(s.color, 3);
});

test('rangoli draw: playable card may be played or passed; unplayable ends the turn', () => {
  // seat 0 holds nothing playable; draw pile top is a Kesar 2 (playable)
  let s = mk(2, [[num(1, 1), num(1, 2)], [num(2, 3)]], num(0, 9));
  s.draw.push(num(0, 2));
  let ev = rangoli.act(s, 0, { t: 'draw' }, rng0) as any;
  assert.deepEqual(ev, { k: 'draw', seat: 0, n: 1, canPlay: true });
  assert.equal(s.turn, 0);
  let v = rangoli.view(s, 0);
  assert.equal(v.canPass, true);
  assert.equal(v.drawn, num(0, 2));
  assert.deepEqual(v.legal, [num(0, 2)]);
  assert.equal(rangoli.view(s, 1).drawn, null);
  assert.equal(typeof rangoli.act(s, 0, { t: 'draw' }, rng0), 'string'); // only one draw
  assert.equal(rangoli.act(s, 0, { t: 'pass' }, rng0) && s.turn, 1);
  assert.equal(s.hands[0].length, 3);

  s = mk(2, [[num(1, 1), num(1, 2)], [num(2, 3)]], num(0, 9));
  s.draw.push(num(0, 2));
  rangoli.act(s, 0, { t: 'draw' }, rng0);
  assert.equal(typeof rangoli.act(s, 0, { t: 'play', card: num(1, 1) }, rng0), 'string'); // only the drawn card
  rangoli.act(s, 0, { t: 'play', card: num(0, 2) }, rng0);
  assert.equal(s.turn, 1);
  assert.equal(s.hands[0].length, 2);

  s = mk(2, [[num(1, 1), num(1, 2)], [num(2, 3)]], num(0, 9));
  s.draw.push(num(3, 5));
  ev = rangoli.act(s, 0, { t: 'draw' }, rng0) as any;
  assert.equal(ev.canPlay, false);
  assert.equal(s.turn, 1);
  v = rangoli.view(s, 0);
  assert.equal(v.drawn, null);
});

test('rangoli: empty draw pile reshuffles the discard pile except the top', () => {
  const s = mk(2, [[num(1, 1)], [num(2, 3)]], num(0, 9));
  const rest = s.draw;
  s.draw = [];
  s.discard = [...rest, num(0, 9)];
  rangoli.act(s, 0, { t: 'draw' }, seededRng(3));
  assert.deepEqual(s.discard, [num(0, 9)]);
  assert.equal(s.draw.length + s.hands[0].length + s.hands[1].length + 1, 108);
});

test('rangoli: last-card flag and ending with a final Do Lo', () => {
  const s = mk(3, [[DOLO(0), num(0, 1)], [num(1, 2), num(1, 3), RANG], [num(3, 4)]], num(0, 9));
  rangoli.act(s, 0, { t: 'play', card: num(0, 1) }, rng0);
  assert.deepEqual(rangoli.view(s, 2).lastCard, [true, false, true]);
  s.turn = 0;
  const ev = rangoli.act(s, 0, { t: 'play', card: DOLO(0) }, rng0) as any;
  assert.equal(ev.out, true);
  assert.equal(s.hands[1].length, 5); // final Do Lo still applies
  assert.deepEqual(rangoli.step(s), { t: 'pause', ms: 14_000, gate: true });
  const v = rangoli.view(s, 2);
  assert.ok(v.reveal && v.reveal[1].length === 5);
  assert.equal(v.winner, 0);
  // seat 2 has 4 points, seat 1 has 2+3+50+two drawn cards
  assert.deepEqual(rangoli.result(s).order, [0, 2, 1]);
  rangoli.advance(s, rng0);
  assert.deepEqual(rangoli.step(s), { t: 'over' });
});

test('rangoli result ties: fewer cards, then turn order after the winner', () => {
  const s = mk(4, [[num(0, 1)], [num(1, 5)], [num(1, 2), num(2, 3)], [num(3, 5)]], num(0, 9));
  rangoli.act(s, 0, { t: 'play', card: num(0, 1) }, rng0);
  // seat 1: 5 pts / 1 card, seat 2: 5 pts / 2 cards, seat 3: 5 pts / 1 card
  assert.deepEqual(rangoli.result(s).order, [0, 1, 3, 2]);
});

test('rangoli view hides other hands and the deck', () => {
  for (let i = 0; i < 30; i++) {
    const rng = seededRng(500 + i);
    const s = rangoli.init({ players: 4 }, rng);
    rangoli.advance(s, rng);
    for (let k = 0; k < 25 && s.phase === 'play'; k++) {
      for (let seat = -1; seat < 4; seat++) {
        const v = rangoli.view(s, seat);
        const text = JSON.stringify(v);
        assert.ok(!('draw' in v) && !('hands' in v));
        assert.equal(v.reveal, null);
        for (let o = 0; o < 4; o++) {
          if (o === seat) continue;
          // other seats' cards never appear in hand / legal / drawn
          for (const c of s.hands[o]) {
            assert.ok(!v.hand.includes(c));
            assert.ok(!v.legal.includes(c));
            assert.notEqual(v.drawn, c);
          }
        }
        if (seat === -1) { assert.deepEqual(v.hand, []); assert.deepEqual(v.legal, []); }
        assert.ok(!text.includes('"draw":['));
      }
      const seat = s.turn;
      const a = rangoli.bot(rangoli.view(s, seat), rng);
      const r = rangoli.act(s, seat, a, rng);
      assert.notEqual(typeof r, 'string');
      // events never carry a drawn card id
      if ((r as any).k === 'draw') assert.ok(!('card' in (r as any)));
    }
  }
});

test('rangoli bot: hits a next player close to going out, keeps wilds', () => {
  // next player (1) has 1 card: prefer Do Lo over a plain number
  let s = mk(3, [[num(0, 2), DOLO(0), RANG, num(1, 4)], [num(2, 2)], [num(3, 1), num(3, 2), num(3, 3), num(3, 4), num(3, 5)]], num(0, 9));
  let a = rangoli.bot(rangoli.view(s, 0), seededRng(1));
  assert.deepEqual(a, { t: 'play', card: DOLO(0) });
  // nobody close: plain number, keep the wild
  s = mk(3, [[num(0, 2), RANG, num(1, 4), num(0, 7)], [num(2, 2), num(2, 3), num(2, 4), num(2, 5), num(2, 6)], [num(3, 1), num(3, 2), num(3, 3), num(3, 4), num(3, 5)]], num(0, 9));
  a = rangoli.bot(rangoli.view(s, 0), seededRng(1)) as any;
  assert.equal(a.t, 'play');
  assert.notEqual((a as any).card, RANG);
  // only a wild playable: choose the colour held most
  s = mk(3, [[RANG, num(2, 1), num(2, 4), num(1, 3)], [num(2, 2), num(2, 3), num(2, 4) + 9, num(2, 5), num(2, 6)], [num(3, 1), num(3, 2), num(3, 3), num(3, 4), num(3, 5)]], num(0, 9));
  a = rangoli.bot(rangoli.view(s, 0), seededRng(1)) as any;
  assert.deepEqual(a, { t: 'play', card: RANG, color: 2 });
});
