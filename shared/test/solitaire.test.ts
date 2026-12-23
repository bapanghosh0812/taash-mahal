import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solitaire, solValue, type SolitaireState } from '../src/games/solitaire';
import { seededRng, simulate } from '../src/games/types';
import { makeCard, SPADES, HEARTS, CLUBS, DIAMONDS } from '../src/cards';

const A = 14, K = 13, Q = 12, J = 11;

function fresh(drawCount: 1 | 3 = 1, seed = 1): SolitaireState {
  const rng = seededRng(seed);
  const s = solitaire.init({ players: 1, drawCount }, rng);
  solitaire.advance(s, rng); // end the deal pause
  return s;
}

/** an empty board we can lay out by hand */
function blank(drawCount: 1 | 3 = 1): SolitaireState {
  const s = fresh(drawCount);
  s.tab = Array.from({ length: 7 }, () => ({ down: [], up: [] }));
  s.stock = [];
  s.waste = [];
  s.found = [[], [], [], []];
  return s;
}

const rng = seededRng(42);
const act = (s: SolitaireState, a: Parameters<typeof solitaire.act>[2]) => solitaire.act(s, 0, a, rng);
const ok = (r: unknown) => assert.notEqual(typeof r, 'string', `expected success, got: ${String(r)}`);
const bad = (r: unknown) => assert.equal(typeof r, 'string');

function checkAllCards(s: SolitaireState) {
  const all = [...s.stock, ...s.waste, ...s.found.flat(), ...s.tab.flatMap((p) => [...p.down, ...p.up])];
  assert.equal(all.length, 52);
  assert.equal(new Set(all).size, 52);
}

for (const dc of [1, 3] as const) {
  test(`solitaire: 300 bot games, draw ${dc}`, () => {
    let wins = 0;
    let totalScore = 0;
    for (let i = 0; i < 300; i++) {
      const { s, result } = simulate(solitaire, { players: 1, drawCount: dc }, seededRng(i + 1));
      assert.deepEqual(result.order, [0]);
      assert.ok(s.over);
      checkAllCards(s);
      if (result.won) {
        wins++;
        assert.ok(s.found.every((p) => p.length === 13));
      }
      assert.ok((result.score ?? -1) >= 0);
      assert.ok(s.actions <= 2000);
      totalScore += result.score ?? 0;
    }
    console.log(`  draw ${dc}: bot won ${wins}/300 (${((wins / 300) * 100).toFixed(1)}%), avg score ${(totalScore / 300).toFixed(0)}`);
    assert.ok(wins > 0, 'the bot should win some games');
  });
}

test('solitaire: deal is 7 piles with 1..7 cards, top card face up, 24 in stock', () => {
  const s = solitaire.init({ players: 1 }, seededRng(3));
  for (let i = 0; i < 7; i++) {
    assert.equal(s.tab[i].down.length, i);
    assert.equal(s.tab[i].up.length, 1);
  }
  assert.equal(s.stock.length, 24);
  assert.equal(s.drawCount, 1);
  assert.deepEqual(solitaire.step(s), { t: 'pause', ms: 800 });
  checkAllCards(s);
  solitaire.advance(s, seededRng(1));
  assert.deepEqual(solitaire.step(s), { t: 'turn', seat: 0, ms: 600_000 });
  assert.equal(solitaire.init({ players: 1, drawCount: 3 }, seededRng(3)).drawCount, 3);
});

test('solitaire: draw 1 and draw 3, recycle and its penalty', () => {
  const s = fresh(1);
  for (let i = 0; i < 24; i++) ok(act(s, { t: 'draw' }));
  assert.equal(s.stock.length, 0);
  assert.equal(s.waste.length, 24);
  const top = s.waste[23];
  s.score = 500;
  ok(act(s, { t: 'draw' })); // first recycle is free
  assert.equal(s.score, 500);
  assert.equal(s.stock.length, 24);
  assert.equal(s.stock[0], top); // waste turned over: old top is now at the bottom
  for (let i = 0; i < 24; i++) ok(act(s, { t: 'draw' }));
  ok(act(s, { t: 'draw' })); // second recycle costs 100
  assert.equal(s.score, 400);

  const t = fresh(3);
  ok(act(t, { t: 'draw' }));
  assert.equal(t.waste.length, 3);
  assert.equal(solitaire.view(t, 0).waste.length, 3);
  for (let i = 0; i < 7; i++) ok(act(t, { t: 'draw' }));
  assert.equal(t.stock.length, 0);
  t.score = 50;
  ok(act(t, { t: 'draw' }));
  ok(act(t, { t: 'draw' }));
  for (let i = 0; i < 7; i++) ok(act(t, { t: 'draw' }));
  ok(act(t, { t: 'draw' })); // second recycle, no penalty in draw 3
  assert.ok(t.score >= 50);

  const e = blank();
  bad(act(e, { t: 'draw' })); // nothing to draw
});

test('solitaire: tableau builds down in alternating colours; empty pile takes only a King', () => {
  const s = blank();
  s.tab[0].up = [makeCard(SPADES, 9)];
  s.tab[1].up = [makeCard(SPADES, 8)];
  s.tab[2].up = [makeCard(HEARTS, 8)];
  s.tab[3].up = [makeCard(HEARTS, 10)];
  s.tab[4].up = [makeCard(CLUBS, Q)];
  s.tab[5].down = [makeCard(DIAMONDS, 2)];
  s.tab[5].up = [makeCard(DIAMONDS, K), makeCard(CLUBS, Q)];
  s.found[0] = [makeCard(SPADES, A)];
  s.stock = [makeCard(DIAMONDS, 5)];
  bad(act(s, { t: 'move', from: { k: 'tab', i: 1 }, to: { k: 'tab', i: 0 } })); // same colour
  bad(act(s, { t: 'move', from: { k: 'tab', i: 3 }, to: { k: 'tab', i: 0 } })); // wrong rank
  bad(act(s, { t: 'move', from: { k: 'tab', i: 4 }, to: { k: 'tab', i: 6 } })); // queen onto empty
  ok(act(s, { t: 'move', from: { k: 'tab', i: 2 }, to: { k: 'tab', i: 0 } })); // 8♥ on 9♠
  assert.deepEqual(s.tab[0].up, [makeCard(SPADES, 9), makeCard(HEARTS, 8)]);
  ok(act(s, { t: 'move', from: { k: 'tab', i: 0 }, to: { k: 'tab', i: 3 }, count: 2 })); // 9♠ 8♥ onto 10♥
  assert.equal(s.tab[3].up.length, 3);
  // whole King run to the empty pile flips the card under it (+5)
  const before = s.score;
  ok(act(s, { t: 'move', from: { k: 'tab', i: 5 }, to: { k: 'tab', i: 6 } })); // count found automatically
  assert.deepEqual(s.tab[6].up, [makeCard(DIAMONDS, K), makeCard(CLUBS, Q)]);
  assert.deepEqual(s.tab[5].up, [makeCard(DIAMONDS, 2)]);
  assert.equal(s.tab[5].down.length, 0);
  assert.equal(s.score, before + 5);
  bad(act(s, { t: 'move', from: { k: 'tab', i: 6 }, to: { k: 'tab', i: 6 } }));
  bad(act(s, { t: 'move', from: { k: 'tab', i: 3 }, to: { k: 'tab', i: 4 }, count: 9 }));
  bad(act(s, { t: 'move', from: { k: 'tab', i: 9 } as never, to: { k: 'tab', i: 4 } }));
  bad(act(s, { t: 'move', from: { k: 'tab', i: 3 }, to: { k: 'waste' } }));
});

test('solitaire: foundations build up by suit from Ace, and scoring', () => {
  const s = blank();
  s.waste = [makeCard(HEARTS, A)];
  s.tab[0].up = [makeCard(HEARTS, 3)];
  s.tab[1].down = [makeCard(CLUBS, 4)];
  s.tab[1].up = [makeCard(HEARTS, 2)];
  s.tab[2].up = [makeCard(SPADES, 2)];
  s.tab[3].up = [makeCard(SPADES, 5)];
  s.stock = [makeCard(DIAMONDS, 9)];
  bad(act(s, { t: 'move', from: { k: 'tab', i: 1 }, to: { k: 'found', i: 0 } })); // 2 on empty
  ok(act(s, { t: 'move', from: { k: 'waste' }, to: { k: 'found', i: 2 } })); // any empty foundation takes an Ace
  assert.equal(s.score, 10);
  bad(act(s, { t: 'move', from: { k: 'tab', i: 2 }, to: { k: 'found', i: 2 } })); // wrong suit
  bad(act(s, { t: 'move', from: { k: 'tab', i: 0 }, to: { k: 'found', i: 2 } })); // skips the 2
  ok(act(s, { t: 'move', from: { k: 'tab', i: 1 }, to: { k: 'found', i: 2 } })); // +10, flips 4♣ +5
  assert.equal(s.score, 25);
  assert.deepEqual(s.tab[1].up, [makeCard(CLUBS, 4)]);
  ok(act(s, { t: 'move', from: { k: 'tab', i: 0 }, to: { k: 'found', i: 2 } }));
  assert.equal(s.score, 35);
  // foundation back to tableau costs 15: 3♥ onto 4♣
  ok(act(s, { t: 'move', from: { k: 'found', i: 2 }, to: { k: 'tab', i: 1 } }));
  assert.equal(s.score, 20);
  assert.deepEqual(s.tab[1].up, [makeCard(CLUBS, 4), makeCard(HEARTS, 3)]);
  bad(act(s, { t: 'move', from: { k: 'found', i: 2 }, to: { k: 'found', i: 1 } }));
  bad(act(s, { t: 'move', from: { k: 'tab', i: 3 }, to: { k: 'found', i: 0 }, count: 2 }));
  // waste to tableau +5
  s.waste = [makeCard(DIAMONDS, 4)];
  ok(act(s, { t: 'move', from: { k: 'waste' }, to: { k: 'tab', i: 3 } }));
  assert.equal(s.score, 25);
  assert.equal(s.moves, 5);
  // score never goes below zero
  s.score = 5;
  s.tab[6].up = [makeCard(CLUBS, 3)];
  ok(act(s, { t: 'move', from: { k: 'found', i: 2 }, to: { k: 'tab', i: 6 } })); // 2♥ onto 3♣, -15
  assert.equal(s.score, 0);
});

test('solitaire: win, auto-complete, resign, action cap', () => {
  // all cards face up in four descending alternating runs: auto finishes the game
  const s = blank();
  const runs = [[SPADES, HEARTS], [HEARTS, SPADES], [CLUBS, DIAMONDS], [DIAMONDS, CLUBS]] as const;
  for (let p = 0; p < 4; p++) {
    for (let r = K; r >= 1; r--) {
      const suit = r % 2 === 1 ? runs[p][0] : runs[p][1];
      s.tab[p].up.push(makeCard(suit, r === 1 ? A : r));
    }
  }
  checkAllCards(s);
  assert.equal(solitaire.view(s, 0).can.autoFinish, true);
  let guard = 0;
  while (!s.won && guard++ < 100) ok(act(s, { t: 'auto' }));
  assert.equal(s.won, true);
  assert.equal(s.over, true);
  assert.deepEqual(solitaire.step(s), { t: 'pause', ms: 1500 });
  solitaire.advance(s, rng);
  assert.deepEqual(solitaire.step(s), { t: 'over' });
  assert.deepEqual(solitaire.result(s), { order: [0], won: true, score: 520 });
  bad(act(s, { t: 'draw' }));

  const r = fresh();
  bad(solitaire.act(r, 1, { t: 'draw' }, rng));
  ok(act(r, { t: 'resign' }));
  assert.equal(r.over, true);
  assert.equal(solitaire.result(r).won, false);

  const c = fresh();
  c.actions = 1999;
  ok(act(c, { t: 'draw' }));
  assert.equal(c.over, true);
  assert.equal(c.won, false);
});

test('solitaire: auto only moves safe cards while cards are hidden', () => {
  const s = blank();
  s.found = [[makeCard(SPADES, A), makeCard(SPADES, 2)], [makeCard(HEARTS, A)], [], []];
  s.tab[0].down = [makeCard(CLUBS, 9)];
  s.tab[0].up = [makeCard(SPADES, 3)]; // 3♠ is not safe: red 2s are not both up
  s.stock = [makeCard(DIAMONDS, 9)];
  bad(act(s, { t: 'auto' }));
  s.tab[1].up = [makeCard(HEARTS, 2)];
  ok(act(s, { t: 'auto' })); // 2♥ always safe
  assert.equal(s.found[1].length, 2);
});

test('solitaire: view hides face-down cards and the stock', () => {
  const s = fresh(1, 77);
  const v = solitaire.view(s, 0);
  const hidden = [...s.stock, ...s.tab.flatMap((p) => p.down)];
  const json = JSON.stringify(v);
  for (let i = 0; i < 7; i++) {
    assert.equal(v.tableau[i].down, i);
    assert.equal(v.tableau[i].cards.length, i + 1);
    assert.deepEqual(v.tableau[i].cards.slice(0, i), Array(i).fill(-1));
  }
  const shown = new Set([...v.tableau.flatMap((p) => p.cards), ...v.waste, ...v.foundations.flat()]);
  for (const c of hidden) assert.equal(shown.has(c), false);
  assert.equal(json.includes('"down":['), false);
  assert.equal(v.stock, 24);
  assert.ok(v.legal.every((m) => m.count >= 1));
  // spectator gets no moves
  assert.deepEqual(solitaire.view(s, -1).legal, []);
});

test('solitaire: legal list matches act and the hint is legal', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = fresh(seed % 2 ? 1 : 3, seed);
    for (let k = 0; k < 60 && !s.over; k++) {
      const v = solitaire.view(s, 0);
      for (const m of v.legal) {
        const copy = structuredClone(s);
        ok(solitaire.act(copy, 0, { t: 'move', ...m }, rng));
      }
      if (v.hint) ok(solitaire.act(structuredClone(s), 0, v.hint, rng));
      const a = solitaire.bot(v, rng);
      ok(act(s, a));
    }
  }
  assert.equal(solValue(makeCard(SPADES, A)), 1);
  assert.equal(solValue(makeCard(SPADES, J)), 11);
});

test('solitaire: every move can be taken back, for two points each', () => {
  const rng = seededRng(21);
  const s = solitaire.init({ players: 1 }, rng);
  solitaire.advance(s, rng);
  assert.equal(solitaire.view(s, 0).can.undo, false);
  assert.equal(typeof solitaire.act(s, 0, { t: 'undo' }, rng), 'string');
  const shot = () => JSON.stringify([s.tab, s.stock, s.waste, s.found]);
  const seen = [shot()];
  for (let i = 0; i < 60 && !s.over; i++) { const r = solitaire.act(s, 0, solitaire.bot(solitaire.view(s, 0), rng), rng); assert.notEqual(typeof r, 'string'); seen.push(shot()); }
  const score = s.score;
  seen.pop();
  let first = true;
  while (seen.length) {
    const r = solitaire.act(s, 0, { t: 'undo' }, rng);
    assert.notEqual(typeof r, 'string');
    assert.equal(shot(), seen.pop());
    if (first) { assert.ok(s.score <= score); first = false; }
  }
  assert.equal(solitaire.view(s, 0).can.undo, false);
  assert.equal(s.undos, 60);
  assert.ok(!JSON.stringify(solitaire.view(s, 0)).includes('past'), 'the kept tables never leave the server');
});
