import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEALS_CHIPS, RUMMY_VARIANTS, bestMelds, meldKind, rummy, wildRankOf, type RummyState } from '../src/games/rummy';
import { seededRng, shuffled, simulate } from '../src/games/types';

// card helpers: c('7h') = 7 of hearts from deck 0, c('7h', 1) from deck 1
const SUITS = 'shcd';
const RANKS: Record<string, number> = { A: 14, K: 13, Q: 12, J: 11, T: 10 };
function c(s: string, deck = 0): number {
  const r = RANKS[s[0]] ?? Number(s.slice(0, -1));
  return deck * 52 + SUITS.indexOf(s[s.length - 1]) * 13 + r - 2;
}
const PJ1 = 104;
const PJ2 = 105;
const cs = (s: string) => s.split(' ').map((x) => (x === 'PJ' ? PJ1 : x === 'PJ2' ? PJ2 : x.endsWith("'") ? c(x.slice(0, -1), 1) : c(x)));

function allCards(s: RummyState): number[] {
  return [...s.hands.flat(), ...s.stock, ...s.open, s.wildCard].sort((a, b) => a - b);
}

test('rummy: 300 full bot games for each table size', () => {
  for (const n of rummy.seatOptions) {
    let declared = 0;
    for (let i = 0; i < 300; i++) {
      const { s, result } = simulate(rummy, { players: n }, seededRng(i * 7 + n));
      assert.equal(result.order.length, n);
      assert.equal(new Set(result.order).size, n);
      assert.ok(s.over);
      for (const p of s.points) assert.ok(p !== null && p >= 0 && p <= 80);
      if (s.winner !== null) {
        assert.equal(s.points[s.winner], 0);
        assert.equal(result.order[0], s.winner);
      }
      if (s.declarer !== null) {
        declared++;
        assert.equal(s.shows[s.declarer]!.valid, true);
        assert.equal(s.hands[s.declarer].length, 13);
      }
      // ordered by points
      for (let k = 1; k < n; k++) assert.ok(s.points[result.order[k - 1]]! <= s.points[result.order[k]]!);
      // every card still accounted for (declared card leaves the table face down)
      const cards = allCards(s);
      assert.equal(cards.length, s.declarer !== null ? 105 : 106);
      assert.equal(new Set(cards).size, cards.length);
    }
    assert.ok(declared > 200, `bots should usually finish by declaring (${declared}/300 at ${n} seats)`);
  }
});

test('bestMelds: a valid hand', () => {
  // pure 4-5-6 spades, impure 9h PJ Jh, set of 7s, sequence Q K A clubs
  const hand = cs('4s 5s 6s 9h PJ Jh 7s 7h 7d Qc Kc Ac 3d');
  const m = bestMelds(hand, 3); // 3s are wild, so 3d is a joker
  assert.equal(m.valid, true);
  assert.equal(m.points, 0);
  assert.equal(m.deadwood.length, 0);
  assert.deepEqual([...m.groups.flat()].sort((a, b) => a - b), [...hand].sort((a, b) => a - b));
  for (const g of m.groups) assert.ok(meldKind(g, 3));
});

test('bestMelds: no pure sequence means every card counts', () => {
  // impure runs and sets only
  const hand = cs('4s PJ 6s 9h 9c 9d Jc Qc PJ2 2h 2c 2d 8s');
  const m = bestMelds(hand, 3);
  assert.equal(m.valid, false);
  const total = 4 + 6 + 9 * 3 + 10 + 10 + 2 * 3 + 8;
  assert.equal(m.points, Math.min(80, total));
});

test('bestMelds: one pure sequence but no second sequence: sets still count', () => {
  const hand = cs('4s 5s 6s 9h 9c 9d Kc Kh Kd 2h 5c 8d Jh');
  const m = bestMelds(hand, 3);
  assert.equal(m.valid, false);
  // everything but the pure run counts: 9*3 + 10*3 + 2 + 5 + 8 + 10 = 82 -> capped
  assert.equal(m.points, 80);
  const hand2 = cs('4s 5s 6s 9h 9c 9d 2h 2c 2d 5c 8d 3h 4h');
  // 3h is wild but sits in its natural place: 2h 3h 4h is a second pure sequence, which breaks the set of 2s
  const m2 = bestMelds(hand2, 3);
  assert.equal(m2.points, 2 + 2 + 5 + 8);
});

test('bestMelds: a wild card in its own place keeps a sequence pure', () => {
  const hand = cs('5h 6h 7h 9s Ts Js 2c 2d 2s Kd Kc Ks 4d');
  // 7s are wild: 5h 6h 7h is still pure, 9s Ts Js pure too
  const m = bestMelds(hand, 7);
  assert.equal(m.valid, false); // 4d is loose
  assert.equal(m.points, 4);
  const kinds = m.groups.map((g) => meldKind(g, 7));
  assert.ok(kinds.filter((k) => k === 'pure').length >= 2);
});

test('melds: aces high or low, no wrap, sets need different suits', () => {
  assert.equal(meldKind(cs('As 2s 3s'), 9), 'pure');
  assert.equal(meldKind(cs('Qs Ks As'), 9), 'pure');
  assert.equal(meldKind(cs('Ks As 2s'), 9), null);
  assert.equal(meldKind(cs('Ks PJ 2s'), 9), null);
  assert.equal(meldKind(cs('7s 7h 7d'), 9), 'set');
  assert.equal(meldKind(cs("7s 7h 7s'"), 9), null);
  assert.equal(meldKind(cs('7s 7h 7d 7c'), 9), 'set');
  assert.equal(meldKind(cs('7s 7h 9d'), 9), 'set'); // 9d is wild
  assert.equal(meldKind(cs('7s 9d 9s'), 9), 'seq'); // 7s + two jokers
  assert.equal(meldKind(cs('3s PJ 5s'), 9), 'seq');
  assert.equal(meldKind(cs('3s 4s 5h'), 9), null);
  // the K-A-2 wrap is never a sequence, even with jokers
  const h = cs('Ks As 2s 9h 9c 9d 4c 5c 6c Jd Qd Kd 3h');
  const m = bestMelds(h, 8);
  for (const g of m.groups) {
    const k = meldKind(g, 8);
    assert.ok(k);
  }
  assert.equal(m.valid, false);
});

test('printed joker as the wild card makes aces wild', () => {
  assert.equal(wildRankOf(104), 14);
  assert.equal(wildRankOf(c('7h')), 7);
  const hand = cs('4s 5s 6s 9h Ah Jh 7s 7h Ad Qc Kc Ac 2d');
  const m = bestMelds(hand, 14);
  assert.equal(m.points, 2);
});

test('points are capped at 80', () => {
  const hand = cs('Ks Qh Jd Kc Qs Jh Kd Qc Js 9h 9c 8d 7s');
  const m = bestMelds(hand, 2);
  assert.equal(m.points, 80);
});

test('bestMelds is fast on 13 and 14 cards', () => {
  const rng = seededRng(3);
  let worst = 0;
  for (let i = 0; i < 3000; i++) {
    const wr = 2 + rng.int(13);
    const jokers = shuffled([104, 105, ...[0, 1].flatMap((d) => [0, 1, 2, 3].map((s) => d * 52 + s * 13 + wr - 2))], rng).slice(0, rng.int(7));
    const rest = shuffled(Array.from({ length: 104 }, (_, k) => k).filter((k) => (k % 13) + 2 !== wr), rng).slice(0, 13 + (i % 2) - jokers.length);
    const t0 = performance.now();
    const m = bestMelds([...jokers, ...rest], wr);
    worst = Math.max(worst, performance.now() - t0);
    assert.equal(m.groups.flat().length + m.deadwood.length, 13 + (i % 2));
  }
  assert.ok(worst < 50, `worst ${worst} ms`);
});

// ---- table rules

function fresh(n: number, seed = 1): RummyState {
  const rng = seededRng(seed);
  const s = rummy.init({ players: n }, rng);
  rummy.advance(s, rng);
  return s;
}

test('turn order, draw then discard, and the picked open card cannot go straight back', () => {
  const rng = seededRng(11);
  const s = fresh(4);
  const seat = s.turn;
  const other = (seat + 1) % 4;
  assert.equal(typeof rummy.act(s, other, { t: 'draw', from: 'closed' }, rng), 'string');
  assert.equal(typeof rummy.act(s, seat, { t: 'discard', card: s.hands[seat][0] }, rng), 'string');
  const top = s.open[s.open.length - 1];
  const ev = rummy.act(s, seat, { t: 'draw', from: 'open' }, rng);
  assert.equal(typeof ev, 'object');
  assert.equal(s.hands[seat].length, 14);
  assert.equal(typeof rummy.act(s, seat, { t: 'draw', from: 'closed' }, rng), 'string');
  assert.equal(typeof rummy.act(s, seat, { t: 'discard', card: top }, rng), 'string');
  assert.equal(typeof rummy.act(s, seat, { t: 'declare', card: top }, rng), 'string');
  assert.equal(typeof rummy.act(s, seat, { t: 'discard', card: 999 }, rng), 'string');
  assert.equal(typeof rummy.act(s, seat, { t: 'drop' }, rng), 'string');
  const card = s.hands[seat].find((x) => x !== top)!;
  assert.equal(typeof rummy.act(s, seat, { t: 'discard', card }, rng), 'object');
  assert.equal(s.open[s.open.length - 1], card);
  assert.equal(s.turn, other);
  assert.equal(s.phase, 'draw');
});

test('a closed draw does not reveal the card to others', () => {
  const rng = seededRng(12);
  const s = fresh(4);
  const seat = s.turn;
  const ev = rummy.act(s, seat, { t: 'draw', from: 'closed' }, rng) as Record<string, unknown>;
  assert.equal(ev.card, undefined);
  const v = rummy.view(s, (seat + 1) % 4);
  assert.equal(v.last?.card, undefined);
});

test('drop costs 20 before the first draw, 40 later', () => {
  const rng = seededRng(13);
  const s = fresh(4);
  const a = s.turn;
  assert.deepEqual(rummy.act(s, a, { t: 'drop' }, rng), { k: 'drop', seat: a, points: 20 });
  assert.equal(s.status[a], 'dropped');
  const b = s.turn;
  assert.notEqual(b, a);
  rummy.act(s, b, { t: 'draw', from: 'closed' }, rng);
  rummy.act(s, b, { t: 'discard', card: s.hands[b][0] }, rng);
  // play round until b again
  while (s.turn !== b) {
    const t = s.turn;
    rummy.act(s, t, { t: 'draw', from: 'closed' }, rng);
    rummy.act(s, t, { t: 'discard', card: s.hands[t][0] }, rng);
  }
  assert.equal(rummy.view(s, b).dropCost, 40);
  rummy.act(s, b, { t: 'drop' }, rng);
  assert.equal(s.points[b], 40);
  // dropped seats are skipped
  for (let k = 0; k < 6; k++) {
    const t = s.turn;
    assert.ok(t !== a && t !== b);
    rummy.act(s, t, { t: 'draw', from: 'closed' }, rng);
    rummy.act(s, t, { t: 'discard', card: s.hands[t][0] }, rng);
  }
});

test('last player left after drops wins with 0', () => {
  const rng = seededRng(14);
  const s = fresh(2);
  const a = s.turn;
  rummy.act(s, a, { t: 'drop' }, rng);
  const b = 1 - a;
  assert.equal(s.winner, b);
  assert.equal(s.points[b], 0);
  assert.equal(rummy.step(s).t, 'pause');
  rummy.advance(s, rng);
  assert.equal(rummy.step(s).t, 'over');
  assert.deepEqual(rummy.result(s).order, [b, a]);
});

test('valid declare ends the deal: declarer 0, others score their hands', () => {
  const rng = seededRng(15);
  const s = fresh(4);
  s.wildCard = c('3c');
  s.wildRank = 3;
  const seat = s.turn;
  // 13 melded cards + 1 to throw
  s.hands[seat] = cs('4s 5s 6s 9h PJ Jh 7s 7h 7d Qc Kc Ac 3d Th');
  const o1 = (seat + 1) % 4, o2 = (seat + 2) % 4, o3 = (seat + 3) % 4;
  s.hands[o1] = cs("4h 5h 6h 8c 9c Tc 2s 2h 2d Ks' Kh' Kd' 5d"); // 2 pure seqs: only 5d counts
  s.hands[o2] = cs("4c 5c 6c 9s 9d 9c' Jd Qd 2c 8h 8s 6d 4d"); // pure only, no 2nd seq
  s.hands[o3] = cs("Qs Js' Kc' Qh' Jh' Kd 2c' 8h' Td' 9d' 6s' 5h' 4h'"); // nothing; counts
  // the seat holds 14 cards: as if it has just drawn
  s.phase = 'discard';
  const ev = rummy.act(s, seat, { t: 'declare', card: c('Th') }, rng) as Record<string, unknown>;
  assert.equal(ev.valid, true);
  assert.equal(s.winner, seat);
  assert.equal(s.points[seat], 0);
  assert.equal(s.points[o1], 5);
  assert.equal(s.points[o2], 9 * 3 + 10 + 10 + 2 + 8 + 8 + 6 + 4); // sets count without a 2nd sequence
  assert.equal(s.points[o3], 80);
  rummy.advance(s, rng);
  assert.equal(rummy.step(s).t, 'over');
  const v = rummy.view(s, o3);
  assert.equal(v.phase, 'over');
  assert.ok(v.seats[seat].show && v.seats[seat].show!.valid);
  assert.deepEqual(rummy.result(s).order, [seat, o1, o2, o3]);
});

test('invalid declare: 80 points, out of the deal, play goes on', () => {
  const rng = seededRng(16);
  const s = fresh(4);
  const seat = s.turn;
  rummy.act(s, seat, { t: 'draw', from: 'closed' }, rng);
  const card = s.hands[seat][0];
  const ev = rummy.act(s, seat, { t: 'declare', card }, rng) as Record<string, unknown>;
  assert.equal(ev.valid, false);
  assert.equal(s.status[seat], 'out');
  assert.equal(s.points[seat], 80);
  assert.equal(rummy.step(s).t, 'pause');
  rummy.advance(s, rng);
  const st = rummy.step(s);
  assert.equal(st.t, 'turn');
  assert.notEqual((st as { seat: number }).seat, seat);
  // the shown hand is public
  assert.ok(rummy.view(s, (seat + 2) % 4).seats[seat].show);
  // the out seat cannot act
  assert.equal(typeof rummy.act(s, seat, { t: 'drop' }, rng), 'string');
});

test('empty stock is rebuilt from the open pile (top stays)', () => {
  const rng = seededRng(17);
  const s = fresh(2);
  const seat = s.turn;
  s.open.push(...s.stock.splice(0, s.stock.length - 1));
  const top = s.open[s.open.length - 1];
  const openBefore = s.open.length;
  rummy.act(s, seat, { t: 'draw', from: 'closed' }, rng); // takes the last stock card
  rummy.act(s, seat, { t: 'discard', card: s.hands[seat][0] }, rng); // empty stock is refilled now
  assert.ok(s.stock.length >= openBefore - 1);
  assert.equal(s.open.length, 1);
  assert.notEqual(s.open[0], top);
  const n = s.turn;
  assert.equal(typeof rummy.act(s, n, { t: 'draw', from: 'closed' }, rng), 'object');
});

test('the deal ends after 60 turns each with everyone scoring', () => {
  const rng = seededRng(18);
  const s = fresh(2);
  s.turns = [59, 59];
  const a = s.turn;
  rummy.act(s, a, { t: 'draw', from: 'closed' }, rng);
  rummy.act(s, a, { t: 'discard', card: s.hands[a][0] }, rng);
  assert.equal(s.pause, null);
  const b = s.turn;
  rummy.act(s, b, { t: 'draw', from: 'closed' }, rng);
  const ev = rummy.act(s, b, { t: 'discard', card: s.hands[b][0] }, rng) as Record<string, unknown>;
  assert.equal(ev.limit, true);
  assert.equal(s.pause, 'end');
  assert.ok(s.points.every((p) => p !== null));
});

test('a view never shows another seat\'s cards', () => {
  const rng = seededRng(19);
  const s = fresh(4);
  for (let seat = -1; seat < 4; seat++) {
    const v = rummy.view(s, seat);
    const json = JSON.stringify(v);
    assert.equal(json.includes('"hands"'), false);
    assert.equal(json.includes('"stock":['), false);
    if (seat >= 0) assert.deepEqual(v.hand, s.hands[seat]);
    else assert.deepEqual(v.hand, []);
    const visible = new Set([...v.hand, ...v.openRecent, v.wildCard]);
    for (let o = 0; o < 4; o++) {
      if (o === seat) continue;
      for (const card of s.hands[o]) assert.equal(visible.has(card), false);
    }
    assert.ok(v.seats.every((x) => x.show === null && x.points === null));
  }
  // after a closed draw the drawer's view has it, nobody else's does
  const t = s.turn;
  rummy.act(s, t, { t: 'draw', from: 'closed' }, rng);
  const drawn = s.hands[t][13];
  for (let o = 0; o < 4; o++) if (o !== t) assert.equal(rummy.view(s, o).hand.includes(drawn), false);
});

test('rummy: new cards before your first draw, once a game', async () => {
  const { rummy } = await import('../src/games/rummy');
  const { seededRng } = await import('../src/games/types');
  const rng = seededRng(5);
  const s = rummy.init({ players: 4 }, rng);
  rummy.advance(s, rng);
  const seat = s.turn;
  assert.equal(rummy.view(s, seat).canAskRedeal, true);
  const before = s.hands[seat].join();
  const ev = rummy.act(s, seat, { t: 'redeal' }, rng);
  assert.equal(typeof ev, 'object');
  assert.notEqual(s.hands[seat].join(), before);
  assert.ok(s.hands.every((h) => h.length === 13));
  rummy.advance(s, rng);
  assert.equal(rummy.view(s, seat).canAskRedeal, false);
  if (s.turn === seat) assert.equal(typeof rummy.act(s, seat, { t: 'redeal' }, rng), 'string');
});

test('open pile: a thrown joker cannot be taken, the first card turned up can', () => {
  const rng = seededRng(3);
  const s = rummy.init({ players: 2 }, rng);
  s.pause = null;
  s.wildRank = 7;
  s.open = [c('7h')];
  assert.equal(rummy.view(s, s.turn).can.drawOpen, true, 'first card of the deal');
  s.open = [c('9h'), c('7d')];
  s.turns[(s.turn + 1) % 2] = 1;
  const v = rummy.view(s, s.turn);
  assert.equal(v.can.drawOpen, false);
  assert.equal(v.openLocked, true);
  assert.equal(typeof rummy.act(s, s.turn, { t: 'draw', from: 'open' }, rng), 'string');
  assert.notEqual(typeof rummy.act(s, s.turn, { t: 'draw', from: 'closed' }, rng), 'string');
});

test('rummy formats: every match ends with a full score sheet', () => {
  for (const variant of RUMMY_VARIANTS) for (let i = 0; i < (variant.startsWith('pool') ? 12 : 24); i++) {
    const n = i % 2 ? 2 : 4;
    const { s, result } = simulate(rummy, { players: n, variant }, seededRng(i * 5 + n), 60_000);
    assert.equal(new Set(result.order).size, n);
    assert.equal(s.sheet.length, s.deal);
    if (variant === 'points') assert.equal(s.deal, 1);
    if (variant === 'deals2' || variant === 'deals3') {
      assert.equal(s.deal, variant === 'deals2' ? 2 : 3);
      assert.equal(s.totals.reduce((a, b) => a + b, 0), DEALS_CHIPS * n, 'chips are only passed round');
      for (let k = 1; k < n; k++) assert.ok(s.totals[result.order[k - 1]] >= s.totals[result.order[k]]);
    }
    if (variant.startsWith('pool')) {
      const lim = variant === 'pool101' ? 101 : 201;
      assert.equal(s.gone.filter((g) => g === null).length, 1, 'one player is left');
      assert.equal(s.gone[result.order[0]], null);
      s.gone.forEach((g, p) => { if (g !== null) assert.ok(s.totals[p] >= lim); });
      s.totals.forEach((t, p) => assert.equal(t, s.sheet.reduce((a, r) => a + r[p], 0)));
    }
  }
});

test('pool 201: a drop costs 25 or 50, and players who are out get no cards', () => {
  const rng = seededRng(12);
  const s = rummy.init({ players: 4, variant: 'pool201' }, rng);
  rummy.advance(s, rng);
  assert.equal(rummy.view(s, s.turn).dropCost, 25);
  const a = s.turn;
  rummy.act(s, a, { t: 'drop' }, rng);
  assert.equal(s.points[a], 25);
  s.totals[a] = 190;
  rummy.act(s, s.turn, { t: 'drop' }, rng);
  rummy.act(s, s.turn, { t: 'drop' }, rng);
  assert.equal(s.pause, 'end');
  assert.equal(s.gone[a], 1);
  rummy.advance(s, rng);
  assert.equal(s.deal, 2);
  assert.equal(s.hands[a].length, 0);
  assert.equal(s.hands.flat().length, 39);
  assert.notEqual(s.turn, a);
  assert.equal(rummy.view(s, a).seats[a].status, 'out');
});
