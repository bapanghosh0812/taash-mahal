import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callbreak } from '../src/games/callbreak';
import { seededRng, simulate } from '../src/games/types';

test('callbreak module: 300 full bot games', () => {
  for (let i = 0; i < 300; i++) {
    const { result, s } = simulate(callbreak, { players: 4 }, seededRng(i + 1));
    assert.equal(new Set(result.order).size, 4);
    assert.equal(s.g.history.length, 5);
  }
});

test('callbreak module: redeal before own bid, once per round', () => {
  const rng = seededRng(5);
  const s = callbreak.init({ players: 4 }, rng);
  callbreak.advance(s, rng);
  const seat = s.g.turn;
  const before = JSON.stringify(s.g.hands[seat]);
  const r = callbreak.act(s, seat, { t: 'redeal' }, rng);
  assert.notEqual(typeof r, 'string');
  assert.equal(s.g.round, 1);
  callbreak.advance(s, rng);
  assert.notEqual(JSON.stringify(s.g.hands[seat]), before);
  // play bids until it is the same seat again: no second redeal
  while (s.g.turn !== seat) callbreak.act(s, s.g.turn, { t: 'bid', n: 2 }, rng);
  assert.equal(typeof callbreak.act(s, seat, { t: 'redeal' }, rng), 'string');
});

test('callbreak view hides other hands', () => {
  const rng = seededRng(9);
  const s = callbreak.init({ players: 4 }, rng);
  const v = callbreak.view(s, 2);
  assert.equal(v.hand.length, 13);
  assert.deepEqual(v.hand, s.g.hands[2]);
  assert.equal(JSON.stringify(v).includes('"hands"'), false);
});
