import test from 'node:test';
import assert from 'node:assert/strict';
(globalThis as any).window ??= globalThis;
const mem = new Map<string, string>(); (globalThis as any).localStorage ??= { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
const { LocalTable } = await import('../src/host/local');
const { seeded, dailyRng, dealRng, solvable, pickDeal } = await import('../src/khaas/deals');
import { solitaire } from '../../shared/src/games/solitaire';
import type { GameId } from '../../shared/src/games/types';

const player = { name: 'A', avatar: 0, frame: 'frame.plain', rp: 0, level: 1, title: '' };
const table = (game: GameId, more = {}) => { const views: any[] = []; const t = new LocalTable({ game, kind: 'solo', title: '', entry: 0, tableId: 'practice', player, speed: () => 'fast', onView: (v) => views.push(v), ...more } as any); return { t, views }; };
/** plays on at once, without waiting for clocks, until it is the player's turn or the game is over */
function toMe(t: any, max = 4000) { for (let i = 0; i < max && !t.over; i++) { if (t.goOn && t.resting) { t.next(); continue; } if (t.turn === 0) return true; if (t.due) { const f = t.due.fn; clearTimeout(t.timer); t.due = null; f(); } } return t.turn === 0; }

test('a seed gives the same row of numbers, evenly spread', () => {
  const a = seeded('x 1'), b = seeded('x 1'), c = seeded('x 2'); const l = Array.from({ length: 200 }, () => a.int(52)); assert.deepEqual(l, Array.from({ length: 200 }, () => b.int(52))); assert.notDeepEqual(l, Array.from({ length: 200 }, () => c.int(52)));
  const n = [0, 0, 0, 0, 0, 0]; const d = seeded('dice'); for (let i = 0; i < 60000; i++) n[d.int(6)]++; for (const x of n) assert.ok(Math.abs(x - 10000) < 500, String(n));
});

test("today's deal is the same for two players and differs between days and games", () => {
  const hand = (g: GameId, day: string) => { const { t } = table(g, { daily: day, rng: dailyRng(g, day) }); t.start(); const v = JSON.stringify(t.mod.view(t.s, 0)); t.stop(); return v; };
  assert.equal(hand('callbreak', '2026-12-23'), hand('callbreak', '2026-12-23')); assert.notEqual(hand('callbreak', '2026-12-23'), hand('callbreak', '2026-12-24')); assert.equal(hand('rummy', '2026-12-23'), hand('rummy', '2026-12-23'));
});

test('a Solitaire number always deals the same cards, and a checked deal can be solved', () => {
  const a = solitaire.init({ players: 1, drawCount: 1 } as any, dealRng(77, 1)), b = solitaire.init({ players: 1, drawCount: 1 } as any, dealRng(77, 1)); assert.deepEqual(a, b);
  mem.set('tm_prefs', '{}'); let n = 1; while (!solvable(n, 1)) n++; assert.ok(solvable(n, 1)); assert.ok(pickDeal(1) >= 1);
});

for (const g of ['callbreak', 'twentynine', 'rummy', 'teenpatti', 'poker', 'ludo', 'rangoli'] as GameId[]) {
  test(`${g}: a move can be taken back, and the same deal can be played again`, () => {
    const { t, views } = table(g); t.start(); assert.ok(toMe(t)); assert.equal(t.canBack, false); const first = t.dealtState(); assert.ok(first);
    const before = JSON.stringify(t.s); assert.equal(t.act(t.suggest()), null); assert.equal(t.canBack, true); toMe(t);
    // back to the table exactly as it stood before my last move of this round, if the round is still on
    const back = t.canBack; if (back) { t.takeBack(); assert.equal(views.at(-1).ev.k, 'back'); assert.equal(t.turn, 0); assert.equal(JSON.stringify(t.s), before); }
    t.again(); assert.equal(views.at(-1).ev.k, 'again'); assert.equal(JSON.stringify(t.s), JSON.stringify(t.dealtState())); assert.ok(t.backs > 0);
    for (let i = 0; i < 3000 && !t.over; i++) { if (!toMe(t)) break; const e = t.act(t.suggest()); assert.equal(e, null); } assert.ok(t.over, 'plays to the end'); t.stop();
  });
}
test("moves cannot be taken back in the day's deal or at a coin table", () => {
  const a = table('callbreak', { daily: '2026-12-23', rng: dailyRng('callbreak', '2026-12-23') }).t; a.start(); toMe(a); a.act(a.suggest()); assert.equal(a.canBack, false); assert.equal(a.canAgain, false); a.stop();
  const b = table('callbreak', { kind: 'public', entry: 500 }).t; b.start(); toMe(b); b.act(b.suggest()); assert.equal(b.canBack, false); assert.equal(b.canAgain, false); assert.equal(b.dealtState(), null); b.stop();
});
test('the other players never lose a legal way to play at any strength', () => {
  for (const level of ['easy', 'normal', 'strong']) for (const g of ['callbreak', 'rangoli', 'ludo', 'poker'] as GameId[]) { const { t } = table(g, { level: () => level }); t.start(); for (let i = 0; i < 4000 && !t.over; i++) { if (!toMe(t)) break; assert.equal(t.act(t.suggest()), null); } assert.ok(t.over, `${g} ${level}`); t.stop(); }
});

test('when a practice game is over its last cards can be played once more, and it does not count twice', () => {
  for (const g of ['callbreak', 'rummy', 'ludo'] as GameId[]) {
    const { t, views } = table(g); t.start(); const end = () => { for (let i = 0; i < 6000 && !t.over; i++) { if (!toMe(t)) break; assert.equal(t.act(t.suggest()), null); } }; end(); assert.ok(t.over, g); assert.ok(views.at(-1).result, g); assert.equal(t.canAgain, true); assert.equal(t.redo, false);
    t.again(); assert.equal(t.over, false); assert.equal(views.at(-1).result, null); assert.equal(t.redo, true); end(); assert.ok(t.over, g + ' again'); assert.ok(views.at(-1).result); t.stop();
  }
});

test('the clocks on screen stand still while the table is held, and go on from there', async () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const { t, views } = table('callbreak'); t.start(); assert.ok(toMe(t)); const left = () => t.turnEndsAt - (Date.now() - t.heldFor);
  t.hold(true, 'ad'); const at = left(); assert.ok(at > 1000); await wait(60); assert.ok(Math.abs(left() - at) <= 3, 'still while held'); assert.ok(t.heldFor >= 55);
  t.hold(false, 'ad'); assert.equal(t.heldFor, 0); assert.ok(Math.abs(left() - at) <= 5, 'goes on from the same second'); assert.equal(views.at(-1).turnEndsAt, t.turnEndsAt); t.stop();
});
