import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../src/games';
import { mathRng, type GameId } from '../src/games/types';
import { RATE, asSpeed, seenMs, thinkMs } from '../src/pace';

test('a computer player never moves before the last thing could be seen', () => {
  for (const g of Object.keys(GAMES) as GameId[]) for (const k of ['play', 'bid', 'draw', 'discard', 'roll', 'move', 'chaal', 'call', 'raise', 'turn']) {
    const ev = { k, from: 3, to: 9 }; for (let i = 0; i < 20; i++) assert.ok(thinkMs(g, ev, mathRng) > seenMs(g, ev));
  }
  assert.ok(seenMs('ludo', { k: 'move', from: 0, to: 6 }) > seenMs('ludo', { k: 'move', from: 0, to: 1 }), 'six squares take longer to walk than one');
  assert.ok(seenMs('rangoli', { k: 'play', skipped: 2 }) > seenMs('rangoli', { k: 'play' }), 'an action card needs a second look');
});

test('speeds: easy is slower than normal, fast is quicker, and anything unknown is easy', () => {
  assert.ok(RATE.easy > RATE.normal && RATE.normal > RATE.fast); assert.equal(asSpeed('nonsense'), 'easy'); assert.equal(asSpeed('step'), 'step');
});

test('every game with rounds rests on a finished round, and a won trick can be looked at', () => {
  for (const g of ['callbreak', 'twentynine', 'rummy', 'teenpatti', 'poker', 'rangoli'] as GameId[]) {
    const m = GAMES[g]; const n = m.seatOptions[0]; const s = m.init({ players: n, rounds: 1, buyIn: 1000, boot: 10 }, mathRng); let gate = false, look = false, i = 0;
    for (; i < 6000; i++) {
      const st = m.step(s); if (st.t === 'over') break;
      if (st.t === 'pause') { gate ||= !!st.gate; look ||= !!st.look; if (st.gate) assert.ok(st.ms >= 9000); m.advance(s, mathRng); } else assert.notEqual(typeof m.act(s, st.seat, m.bot(m.view(s, st.seat), mathRng), mathRng), 'string');
    }
    assert.ok(gate, `${g} never rested on a result`); if (g === 'callbreak' || g === 'twentynine') assert.ok(look, `${g} tricks`);
  }
});
