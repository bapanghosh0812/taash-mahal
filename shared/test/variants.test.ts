import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, VARIANTS, variantOpts } from '../src/games';
import { seededRng, simulate, type GameId } from '../src/games/types';
import { LEVELS, careless, play } from '../src/games/level';
import { ludo } from '../src/games/ludo';
import { rangoli, rcard } from '../src/games/rangoli';
import { poker } from '../src/games/poker';
import { teenpatti } from '../src/games/teenpatti';
import { twentynine } from '../src/games/twentynine';

test('every way of playing every game runs to its end', () => {
  for (const g of Object.keys(VARIANTS) as GameId[]) for (const k of VARIANTS[g]!) for (let i = 1; i <= 6; i++) {
    const m = GAMES[g]; const r = simulate(m, { players: m.seatOptions[0], buyIn: 1000, boot: 10, ...variantOpts(g, k.id) }, seededRng(i * 97)); assert.equal(new Set(r.result.order).size, r.result.order.length, `${g} ${k.id}`);
  }
});
test('easier computer players still make only legal moves, and strong ones play their own game', () => {
  for (const g of Object.keys(GAMES) as GameId[]) { if (g === 'solitaire') continue; for (const level of LEVELS) {
    const m = GAMES[g], rng = seededRng(level.length * 31 + g.length); const s = m.init({ players: m.seatOptions[0], rounds: 2, buyIn: 1000, boot: 10 }, rng); let slips = 0, i = 0;
    for (; i < 20000; i++) { const st = m.step(s); if (st.t === 'over') break; if (st.t === 'pause') { m.advance(s, rng); continue; } const v = m.view(s, st.seat); const a = play(g, m.bot, v, rng, level); if (careless(g, v, rng)) slips++; const r = m.act(s, st.seat, a, rng); assert.notEqual(typeof r, 'string', `${g} ${level}: ${r}`); }
    assert.ok(i < 20000, `${g} ${level} ended`); assert.ok(slips > 0, `${g} has careless moves`);
  } }
});
test('quick Ludo: a token starts out, and two home finish a player', () => {
  const s = ludo.init({ players: 4, variant: 'jaldi' }, seededRng(3)); assert.deepEqual(s.tokens.map((t) => t[0]), [0, 0, 0, 0]); assert.equal(s.goal, 2);
  s.pause = null; s.turn = 0; s.phase = 'move'; s.dice = 2; s.tokens[0] = [56, 54, -1, -1]; const e = ludo.act(s, 0, { t: 'move', token: 1 }, seededRng(1)) as any; assert.equal(e.seatDone, true); assert.deepEqual(s.finished, [0]);
});
test('peaceful Ludo: landing on somebody sends nobody home', () => {
  const s = ludo.init({ players: 4, variant: 'shaant' }, seededRng(3)); s.pause = null; s.turn = 0; s.phase = 'move'; s.dice = 3; s.tokens[0] = [1, -1, -1, -1]; s.tokens[1] = [43, -1, -1, -1]; // green on track 4, one step short of nothing safe
  assert.equal(ludo.view(s, 0).moves[0].captures.length, 0); const e = ludo.act(s, 0, { t: 'move', token: 0 }, seededRng(1)) as any; assert.deepEqual(e.captured, []); assert.equal(s.tokens[1][0], 43);
  const c = ludo.init({ players: 4 }, seededRng(3)); c.pause = null; c.turn = 0; c.phase = 'move'; c.dice = 3; c.tokens[0] = [1, -1, -1, -1]; c.tokens[1] = [43, -1, -1, -1]; assert.equal(ludo.view(c, 0).moves[0].captures.length, 1, 'the same move catches in the classic game');
});
test('Rangoli pile up: +2 is answered with +2 and the next player takes them all', () => {
  const s = rangoli.init({ players: 4, variant: 'dher' }, seededRng(5)); const id = (col: number, i: number) => col * 25 + i; s.phase = 'play'; s.turn = 0; s.dir = 1; s.color = 0; s.discard = [id(0, 5)]; s.pending = 0;
  s.hands = [[id(0, 23), id(1, 1), id(1, 2)], [id(1, 23), id(2, 1), id(2, 2)], [id(3, 1), id(3, 2)], [id(3, 3), id(3, 4)]]; assert.equal(rcard(id(0, 23)).kind, 'dolo');
  assert.equal((rangoli.act(s, 0, { t: 'play', card: id(0, 23) }, seededRng(1)) as any).pending, 2); assert.equal(s.turn, 1); assert.deepEqual(rangoli.view(s, 1).legal, [id(1, 23)]);
  assert.equal(rangoli.act(s, 1, { t: 'play', card: id(2, 1) }, seededRng(1)), 'Answer with a draw card, or take the pile');
  rangoli.act(s, 1, { t: 'play', card: id(1, 23) }, seededRng(1)); assert.equal(s.pending, 4); const e = rangoli.act(s, 2, { t: 'draw' }, seededRng(1)) as any; assert.equal(e.n, 4); assert.equal(e.pile, true); assert.equal(s.hands[2].length, 6); assert.equal(s.pending, 0); assert.equal(s.turn, 3);
});
test('Rangoli keep drawing: cards come until one fits', () => {
  const s = rangoli.init({ players: 4, variant: 'uthao' }, seededRng(5)); const id = (col: number, i: number) => col * 25 + i; s.phase = 'play'; s.turn = 0; s.color = 0; s.discard = [id(0, 5)]; s.hands[0] = [id(1, 1)]; s.draw = [id(2, 9), id(0, 8), id(2, 7), id(3, 2)];
  const e = rangoli.act(s, 0, { t: 'draw' }, seededRng(1)) as any; assert.equal(e.n, 3); assert.equal(s.drew, id(0, 8)); assert.deepEqual(rangoli.view(s, 0).legal, [id(0, 8)]);
});
test('turbo poker doubles the blinds every two hands, big stacks start with twice the chips', () => {
  const r = simulate(poker, { players: 5, rounds: 5, buyIn: 100000, boot: 20, variant: 'turbo' }, seededRng(8)); assert.equal(r.s.bb, 80); assert.equal(poker.init({ players: 5, buyIn: 1000, boot: 10, variant: 'deep' }, seededRng(1)).stacks.reduce((a, b) => a + b, 0), 10000 - 15);
});
test('cards can be shown only after a hand, only once, and only by their owner', () => {
  for (const m of [poker, teenpatti] as any[]) {
    const rng = seededRng(12), s = m.init({ players: 4, rounds: 3, buyIn: 5000, boot: 10 }, rng); assert.equal(typeof m.act(s, 0, { t: 'reveal' }, rng), 'string', 'not while the hand runs');
    for (let i = 0; i < 400; i++) { const st = m.step(s); if (st.t === 'pause' && st.gate) break; if (st.t === 'pause') m.advance(s, rng); else m.act(s, st.seat, st.seat === 0 ? (m.id === 'poker' ? { t: 'fold' } : { t: 'pack' }) : m.bot(m.view(s, st.seat), rng), rng); }
    assert.equal(m.view(s, 1).open.length, 0, 'nobody sees a hidden hand'); assert.equal(m.view(s, 0).canReveal, true); assert.deepEqual(m.act(s, 0, { t: 'reveal' }, rng), { k: 'shown', seat: 0 }); assert.equal(m.view(s, 1).open[0].seat, 0); assert.equal(typeof m.act(s, 0, { t: 'reveal' }, rng), 'string'); assert.equal(m.view(s, 0).canReveal, false);
    m.advance(s, rng); assert.equal(m.view(s, 1).open.length, 0, 'gone with the next hand');
  }
});
test('29 to 3 ends at three game points', () => {
  for (let i = 1; i < 8; i++) { const r = simulate(twentynine, { players: 4, variant: 'three' }, seededRng(i)); assert.ok(Math.max(...r.s.gamePoints.map(Math.abs)) >= 3); assert.ok(r.s.history.slice(0, -1).every((d) => d.gamePoints.every((x) => Math.abs(x) < 3))); }
});
