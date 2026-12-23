import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ludo, BASES, HOME_LANES, SAFE, START_INDEX, TRACK, squareOf, trackIndex, type LudoState,
} from '../src/games/ludo';
import { seededRng, simulate, type Rng } from '../src/games/types';

/** rng that returns the given dice values (1..6) for int(6) calls, falling back to a seeded rng. */
function diceRng(values: number[], fallback = seededRng(1)): Rng {
  const q = [...values];
  return { int: (n) => (n === 6 && q.length ? q.shift()! - 1 : fallback.int(n)) };
}

function ready(players: 4 | 2, turn = 0): LudoState {
  const rng = seededRng(3);
  const s = ludo.init({ players }, rng);
  ludo.advance(s, rng);
  s.turn = turn;
  return s;
}

function rollAndMove(s: LudoState, seat: number, dice: number, token: number) {
  const r = ludo.act(s, seat, { t: 'roll' }, diceRng([dice]));
  assert.notEqual(typeof r, 'string', String(r));
  const m = ludo.act(s, seat, { t: 'move', token }, seededRng(1));
  assert.notEqual(typeof m, 'string', String(m));
  return m;
}

test('board geometry: 52 distinct adjacent track squares, lanes, bases', () => {
  assert.equal(TRACK.length, 52);
  assert.equal(new Set(TRACK.map(String)).size, 52);
  for (let i = 0; i < 52; i++) {
    const [a, b] = [TRACK[i], TRACK[(i + 1) % 52]];
    assert.ok(Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1, `step ${i}`);
  }
  assert.deepEqual(TRACK[0], [1, 6]);
  assert.deepEqual(START_INDEX, [0, 13, 26, 39]);
  assert.equal(SAFE.length, 8);
  for (let s = 0; s < 4; s++) {
    assert.equal(HOME_LANES[s].length, 6);
    assert.equal(BASES[s].length, 4);
    // last track square is next to the first lane square
    const last = squareOf(s, 50, 0), lane = squareOf(s, 51, 0);
    assert.equal(Math.abs(last[0] - lane[0]) + Math.abs(last[1] - lane[1]), 1);
    assert.deepEqual(squareOf(s, -1, 2), BASES[s][2]);
    assert.deepEqual(squareOf(s, 0, 0), TRACK[START_INDEX[s]]);
    assert.deepEqual(squareOf(s, 56, 0), HOME_LANES[s][5]);
    const all = new Set<string>();
    for (let p = -1; p <= 56; p++) all.add(String(squareOf(s, p, 0)));
    assert.equal(all.size, 58);
  }
});

test('ludo: 300 full bot games with 4 seats and 300 with 2 seats', () => {
  for (const players of [4, 2]) {
    for (let i = 0; i < 300; i++) {
      const { result, s } = simulate(ludo, { players }, seededRng(i + 1));
      assert.equal(result.order.length, 4);
      assert.equal(new Set(result.order).size, 4);
      const active = [0, 1, 2, 3].filter((x) => s.active[x]);
      assert.equal(active.length, players);
      // empty seats last
      assert.deepEqual(new Set(result.order.slice(0, players)), new Set(active));
      if (s.turns < s.maxTurns) {
        assert.equal(s.finished.length, players - 1);
        assert.equal(result.order[0], s.finished[0]);
        assert.ok(s.tokens[s.finished[0]].every((p) => p === 56));
      }
      for (const t of s.tokens) for (const p of t) assert.ok(p >= -1 && p <= 56);
    }
  }
});

test('2-player game uses seats 0 and 2 only', () => {
  const rng = seededRng(7);
  const s = ludo.init({ players: 2 }, rng);
  assert.deepEqual(s.active, [true, false, true, false]);
  ludo.advance(s, rng);
  assert.ok(s.turn === 0 || s.turn === 2);
  assert.equal(typeof ludo.act(s, 1, { t: 'roll' }, rng), 'string');
});

test('a 6 is needed to leave base; no move passes the turn after a pause', () => {
  const s = ready(4, 0);
  const r = ludo.act(s, 0, { t: 'roll' }, diceRng([3])) as any;
  assert.equal(r.pass, true);
  assert.deepEqual(r.movable, []);
  assert.deepEqual(ludo.step(s), { t: 'pause', ms: 1900 });
  ludo.advance(s, seededRng(1));
  assert.equal(s.turn, 1);
  assert.equal(s.phase, 'roll');

  const r2 = ludo.act(s, 1, { t: 'roll' }, diceRng([6])) as any;
  assert.deepEqual(r2.movable, [0, 1, 2, 3]);
  assert.equal(s.phase, 'move');
  const m = ludo.act(s, 1, { t: 'move', token: 2 }, seededRng(1)) as any;
  assert.equal(m.to, 0);
  assert.equal(m.extra, true); // a 6 gives another roll
  assert.equal(s.turn, 1);
  assert.equal(s.phase, 'roll');
});

test('validation: wrong turn, wrong phase, bad token, not movable', () => {
  const s = ready(4, 0);
  assert.equal(typeof ludo.act(s, 1, { t: 'roll' }, seededRng(1)), 'string');
  assert.equal(typeof ludo.act(s, 0, { t: 'move', token: 0 }, seededRng(1)), 'string');
  s.tokens[0] = [-1, 10, -1, 55];
  ludo.act(s, 0, { t: 'roll' }, diceRng([3]));
  assert.equal(typeof ludo.act(s, 0, { t: 'roll' }, seededRng(1)), 'string');
  assert.equal(typeof ludo.act(s, 0, { t: 'move', token: 0 }, seededRng(1)), 'string'); // in base, not a 6
  assert.equal(typeof ludo.act(s, 0, { t: 'move', token: 3 }, seededRng(1)), 'string'); // 55 + 3 > 56
  assert.equal(typeof ludo.act(s, 0, { t: 'move', token: 7 }, seededRng(1)), 'string');
  assert.equal(typeof ludo.act(s, 0, { t: 'move', token: 1.5 } as any, seededRng(1)), 'string');
  assert.equal(typeof ludo.act(s, 0, { t: 'nope' } as any, seededRng(1)), 'string');
  assert.notEqual(typeof ludo.act(s, 0, { t: 'move', token: 1 }, seededRng(1)), 'string');
});

test('exact roll needed to finish; finishing gives an extra roll', () => {
  const s = ready(4, 0);
  s.tokens[0] = [54, 56, 56, -1];
  const r = ludo.act(s, 0, { t: 'roll' }, diceRng([3])) as any;
  assert.equal(r.pass, true); // 54+3 > 56 and base needs a 6
  ludo.advance(s, seededRng(1));
  s.turn = 0;
  s.tokens[0] = [54, 56, 56, 10];
  const m = rollAndMove(s, 0, 2, 0) as any;
  assert.equal(m.home, true);
  assert.equal(m.extra, true);
  assert.equal(s.turn, 0);
});

test('capture sends a lone token home and gives an extra roll; safe squares and blocks protect', () => {
  // red token at progress 3 (track 3); green token placed on track 5
  const s = ready(4, 0);
  s.tokens[0] = [3, -1, -1, -1];
  s.tokens[1] = [(5 - START_INDEX[1] + 52) % 52, -1, -1, -1];
  assert.equal(trackIndex(1, s.tokens[1][0]), 5);
  const m = rollAndMove(s, 0, 2, 0) as any;
  assert.equal(m.captured.length, 1);
  assert.equal(s.tokens[1][0], -1);
  assert.equal(m.extra, true);
  { const st = ludo.step(s); assert.ok(st.t === 'pause' && st.look && st.ms > 1900, 'a capture is given time to be seen'); }
  ludo.advance(s, seededRng(1));
  assert.equal(s.turn, 0);

  // safe square (track 8) – no capture
  const s2 = ready(4, 0);
  s2.tokens[0] = [5, -1, -1, -1];
  s2.tokens[1] = [(8 - 13 + 52) % 52, -1, -1, -1];
  const m2 = rollAndMove(s2, 0, 3, 0) as any;
  assert.equal(m2.captured.length, 0);
  assert.equal(trackIndex(1, s2.tokens[1][0]), 8);
  assert.equal(s2.turn, 1); // no extra roll

  // block of two green tokens on track 10 – no capture, both share the square
  const s3 = ready(4, 0);
  s3.tokens[0] = [6, -1, -1, -1];
  const g = (10 - 13 + 52) % 52;
  s3.tokens[1] = [g, g, -1, -1];
  const m3 = rollAndMove(s3, 0, 4, 0) as any;
  assert.equal(m3.captured.length, 0);
  assert.deepEqual(s3.tokens[1].slice(0, 2), [g, g]);
  assert.equal(s3.tokens[0][0], 10);
});

test('three sixes in a row: third six is lost and the turn passes', () => {
  const s = ready(4, 0);
  s.tokens[0] = [10, -1, -1, -1];
  rollAndMove(s, 0, 6, 0);
  rollAndMove(s, 0, 6, 0);
  assert.equal(s.sixes, 2);
  const before = JSON.stringify(s.tokens);
  const r = ludo.act(s, 0, { t: 'roll' }, diceRng([6])) as any;
  assert.equal(r.lost, true);
  assert.equal(JSON.stringify(s.tokens), before);
  ludo.advance(s, seededRng(1));
  assert.equal(s.turn, 1);
  assert.equal(s.sixes, 0);
});

test('seat finishes, game ends when one seat is left; result order', () => {
  const s = ready(2, 0);
  s.tokens[0] = [56, 56, 56, 50];
  s.tokens[2] = [20, -1, -1, -1];
  const m = rollAndMove(s, 0, 6, 3) as any;
  assert.equal(m.seatDone, true);
  assert.equal(m.extra, false);
  assert.deepEqual(s.finished, [0]);
  assert.equal(ludo.step(s).t, 'pause');
  ludo.advance(s, seededRng(1));
  assert.deepEqual(ludo.step(s), { t: 'over' });
  assert.deepEqual(ludo.result(s).order, [0, 2, 1, 3]);
  assert.equal(typeof ludo.act(s, 2, { t: 'roll' }, seededRng(1)), 'string');
});

test('600-turn limit ends the game, ordered by progress', () => {
  const s = ready(4, 0);
  s.maxTurns = 1;
  s.tokens = [[5, -1, -1, -1], [30, 2, -1, -1], [-1, -1, -1, -1], [40, -1, -1, -1]];
  ludo.act(s, 0, { t: 'roll' }, diceRng([1]));
  ludo.act(s, 0, { t: 'move', token: 0 }, seededRng(1));
  ludo.advance(s, seededRng(1));
  assert.deepEqual(ludo.step(s), { t: 'over' });
  assert.deepEqual(ludo.result(s).order, [3, 1, 0, 2]);
});

test('view: movable only for the seat to move; public info only; bot is legal from the view', () => {
  const s = ready(4, 0);
  s.tokens[0] = [-1, 4, -1, -1];
  ludo.act(s, 0, { t: 'roll' }, diceRng([6]));
  const v0 = ludo.view(s, 0);
  assert.equal(v0.game, 'ludo');
  assert.deepEqual(v0.movable, [0, 1, 2, 3]);
  const v1 = ludo.view(s, 1);
  assert.deepEqual(v1.movable, []);
  assert.equal(v1.canRoll, false);
  const spec = ludo.view(s, -1);
  assert.deepEqual(spec.movable, []);
  const json = JSON.stringify(v1);
  assert.equal(json.includes('pause'), false);
  const a = ludo.bot(v0, seededRng(2));
  assert.equal(a.t, 'move');
});

test('bot prefers a capture and avoids danger', () => {
  const s = ready(4, 0);
  // token 0 at 3 can capture green on track 7 with a 4; token 1 at 20 could just advance
  s.tokens[0] = [3, 20, -1, -1];
  s.tokens[1] = [(7 - 13 + 52) % 52, -1, -1, -1];
  ludo.act(s, 0, { t: 'roll' }, diceRng([4]));
  assert.deepEqual(ludo.bot(ludo.view(s, 0), seededRng(1)), { t: 'move', token: 0 });

  // leaving base on a 6 is preferred over a plain step
  const s2 = ready(4, 0);
  s2.tokens[0] = [-1, 30, -1, -1];
  ludo.act(s2, 0, { t: 'roll' }, diceRng([6]));
  const a2 = ludo.bot(ludo.view(s2, 0), seededRng(1)) as any;
  assert.notEqual(a2.token, 1);

  // token under threat (green 2 behind it) runs to a safe square
  const s3 = ready(4, 0);
  s3.tokens[0] = [5, 30, -1, -1];
  s3.tokens[1] = [(3 - 13 + 52) % 52, -1, -1, -1];
  ludo.act(s3, 0, { t: 'roll' }, diceRng([3]));
  assert.deepEqual(ludo.bot(ludo.view(s3, 0), seededRng(1)), { t: 'move', token: 0 });
});
