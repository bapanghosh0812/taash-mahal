import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { TestClient } from './client';
import type { TableView } from '../../shared/src/protocol';

const PORT = 8899;
const URL = `ws://127.0.0.1:${PORT}`;
const DB = 'postgres://taash:taash_dev@127.0.0.1:5432/taash_test';
let srv: ChildProcess;

before(async () => {
  const c = new pg.Client({ connectionString: DB });
  await c.connect();
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await c.end();
  srv = spawn('node', ['--import', 'tsx', 'server/src/index.ts'], {
    env: { ...process.env, PORT: String(PORT), DATABASE_URL: DB, BOT_FILL_MS: '400', TURN_MS: '4000', BID_MS: '4000', PAUSE_SCALE: '0.01', BOT_SCALE: '0.003', ADMIN_TOKEN: 'test-admin', MAX_CONN_PER_IP: '80', MAX_NEW_ACCOUNTS_PER_IP: '200' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stderr!.on('data', (d) => process.stderr.write('[srv] ' + d));
  await new Promise<void>((r) => srv.stdout!.on('data', (d) => { if (String(d).includes('server on')) r(); }));
});
after(() => { srv.kill('SIGINT'); });

const trophyCoins = (c: TestClient) => c.msgs.reduce((n, m) => n + (m.t === 'reward' ? m.reward.coins ?? 0 : 0), 0);
const fairOk = (t: TableView) => !!t.fair.key && createHash('sha256').update(Buffer.from(t.fair.key, 'hex')).digest('hex') === t.fair.commit;

test('guest plays a full Callbreak game against bots and gets paid by place', async () => {
  const a = new TestClient();
  await a.connect(URL);
  assert.equal(a.me.coins, 5000);
  assert.ok(a.token.length > 20);
  a.autoplay();
  const r = await a.rpc('queue.join', { game: 'callbreak', tableId: 'haveli' });
  assert.ok(r.ok, r.err);
  await a.until(() => !!a.table?.result, 60000);
  const t = a.table!;
  assert.equal(t.seats.filter((s) => s?.bot).length, 3);
  const place = t.result!.order.indexOf(t.you);
  await new Promise((r) => setTimeout(r, 300));
  const expected = 5000 - 200 + [480, 240, 0, 0][place] + trophyCoins(a);
  await a.until(() => a.me.coins === expected, 5000);
  assert.equal(t.g.history.length, 5);
  // fairness proof: the revealed key hashes to the commitment shown at the start
  assert.ok(fairOk(t), 'fair key matches commit');
  const first = a.msgs.find((m) => m.t === 'table' && m.table.started) as { table: TableView };
  assert.equal(first.table.fair.key, undefined, 'key is hidden while the game runs');
  assert.deepEqual(a.errors, []);
  a.close();
});

test('cards of other players are never sent', async () => {
  const a = new TestClient();
  await a.connect(URL);
  await a.rpc('queue.join', { game: 'callbreak', tableId: 'haveli' });
  await a.until(() => (a.table?.g?.hand.length ?? 0) === 13, 20000);
  for (const m of a.msgs) {
    if (m.t !== 'table' || !m.table.g) continue;
    const s = JSON.stringify(m.table.g);
    assert.ok(!s.includes('"hands"'), 'no hands array');
    assert.equal(m.table.g.hand.length <= 13, true);
  }
  a.close();
});

test('illegal play is refused', async () => {
  const a = new TestClient();
  await a.connect(URL);
  await a.rpc('queue.join', { game: 'callbreak', tableId: 'haveli' });
  const myTurn = () => a.table?.turn === a.table?.you && !!a.table?.g;
  await a.until(myTurn, 20000);
  if (a.table!.g.phase === 'bidding') { assert.ok((await a.act({ t: 'bid', n: 1 })).ok); await a.until(() => myTurn() && a.table!.g.phase === 'playing', 20000); }
  const g = a.table!.g;
  const illegal = [...Array(52).keys()].find((c) => !g.legal.includes(c));
  assert.equal((await a.act({ t: 'play', card: illegal })).ok, false);
  const notMine = [...Array(52).keys()].find((c) => !g.hand.includes(c));
  assert.equal((await a.act({ t: 'play', card: notMine })).ok, false);
  assert.equal((await a.act({ t: 'bid', n: 3 })).ok, false);
  assert.equal((await a.rpc('table.act', { a: 'x'.repeat(600) })).ok, false);
  a.close();
});

test('redeal: only with computer players, once a round, before your bid', async () => {
  const a = new TestClient();
  await a.connect(URL);
  await a.rpc('queue.join', { game: 'callbreak', tableId: 'haveli' });
  await a.until(() => !!a.table?.canRedeal, 20000);
  const before = [...a.table!.g.hand];
  const r = await a.act({ t: 'redeal' });
  assert.ok(r.ok, r.err);
  await a.until(() => a.table!.g.round === 1 && a.table!.g.hand.join() !== before.join(), 5000);
  await a.until(() => a.table?.turn === a.table?.you && a.table?.g.phase === 'bidding', 20000);
  assert.equal(a.table!.canRedeal, false);
  assert.equal((await a.act({ t: 'redeal' })).ok, false);
  a.close();
});

for (const game of ['rummy', 'teenpatti', 'poker', 'twentynine', 'ludo', 'rangoli'] as const) {
  test(`${game}: a full public game against bots pays by the game's rules`, async () => {
    const a = new TestClient();
    await a.connect(URL);
    a.autoplay();
    const r = await a.rpc('queue.join', { game, tableId: 'haveli' });
    assert.ok(r.ok, r.err);
    await a.until(() => !!a.table?.result, 120000);
    const t = a.table!;
    assert.equal(t.game, game);
    const paid = t.result!.coins[t.you];
    assert.ok(paid >= 0);
    if (game === 'twentynine') assert.equal(paid, t.result!.winners!.includes(t.you) ? 360 : 0);
    if (game === 'teenpatti' || game === 'poker') {
      const stack = t.result!.stacks![t.you];
      assert.equal(paid, stack > 200 ? stack - Math.floor((stack - 200) * 0.05) : stack);
    }
    if (game === 'rummy' || game === 'ludo' || game === 'rangoli') assert.equal(paid, [480, 240, 0, 0][t.result!.order.indexOf(t.you)]);
    await new Promise((r) => setTimeout(r, 300));
    await a.until(() => a.me.coins === 5000 - 200 + paid + trophyCoins(a), 5000);
    assert.ok(fairOk(t));
    assert.equal(a.me.stats.per[game].g, 1);
    assert.deepEqual(a.errors, []);
    a.close();
  });
}

test('solitaire: free to play, a win pays, giving up pays nothing', async () => {
  const a = new TestClient();
  await a.connect(URL);
  const r = await a.rpc('solo.start', { draw: 1 });
  assert.ok(r.ok, r.err);
  await a.until(() => !!a.table?.g && a.table.turn === 0, 5000);
  assert.equal(a.table!.game, 'solitaire');
  assert.ok((await a.act({ t: 'resign' })).ok);
  await a.until(() => !!a.table?.result, 5000);
  assert.equal(a.table!.result!.coins[0], 0);
  assert.equal(a.table!.result!.won, false);
  // play games with the computer helper until one is won
  let won = false;
  for (let i = 0; i < 6 && !won; i++) {
    const prev = a.table!.id;
    await a.rpc('table.leave');
    assert.ok((await a.rpc('solo.start', { draw: 1 })).ok);
    a.autoplay();
    await a.until(() => !!a.table?.result && a.table.game === 'solitaire' && a.table.id !== prev, 120000);
    won = !!a.table!.result!.won;
    a.onTable = undefined;
  }
  if (won) assert.equal(a.table!.result!.coins[0], 150);
  a.close();
});

test('same network players are kept apart; reconnect keeps the seat', async () => {
  const cs = [new TestClient(), new TestClient(), new TestClient(), new TestClient()];
  for (const c of cs) await c.connect(URL);
  await Promise.all(cs.map((c) => c.rpc('queue.join', { game: 'callbreak', tableId: 'darbar' })));
  await Promise.all(cs.map((c) => c.until(() => !!c.table, 20000)));
  assert.equal(new Set(cs.map((c) => c.table!.id)).size, 4, 'players from one network are never seated together');
  const tok = cs[0].token;
  const tid = cs[0].table!.id;
  cs[0].close();
  const again = new TestClient();
  await again.connect(URL, tok);
  await again.until(() => again.table?.id === tid, 10000);
  for (const c of cs.slice(1)) c.close();
  again.close();
});

test('private tables: any game, code to join, host starts, bots fill, no coins', async () => {
  for (const game of ['callbreak', 'rangoli'] as const) {
    const t0 = Date.now();
    const h = new TestClient(); const g = new TestClient();
    await h.connect(URL); await g.connect(URL);
    const r = await h.rpc('private.create', { game, variant: 'r3' });
    assert.ok(r.ok, r.err);
    const j = await g.rpc('private.join', { code: r.data });
    assert.ok(j.ok, j.err);
    await h.until(() => h.table?.seats.filter(Boolean).length === 2);
    assert.equal(h.table!.game, game);
    assert.equal((await g.rpc('private.start')).ok, false);
    h.autoplay(); g.autoplay();
    assert.ok((await h.rpc('private.start')).ok);
    await h.until(() => !!h.table?.result, 120000);
    if (game === 'callbreak') assert.equal(h.table!.g.history.length, 3);
    assert.deepEqual(h.table!.result!.coins, [0, 0, 0, 0]);
    assert.deepEqual([...h.errors, ...g.errors], []);
    assert.ok(Date.now() - t0 < 120000);
    h.close(); g.close();
  }
  const x = new TestClient();
  await x.connect(URL);
  assert.equal((await x.rpc('private.create', { game: 'chess' })).ok, false);
  assert.equal((await x.rpc('queue.join', { game: 'solitaire', tableId: 'haveli' })).ok, false);
  x.close();
});

test('shop, equip, daily bonus, missions, name', async () => {
  const a = new TestClient();
  await a.connect(URL);
  assert.equal((await a.rpc('shop.buy', { item: 'back.jali.emerald' })).ok, true);
  await a.until(() => a.me.coins === 2500);
  assert.equal((await a.rpc('shop.buy', { item: 'back.sunburst.royal' })).ok, false);
  assert.equal((await a.rpc('shop.buy', { item: 'frame.grand' })).ok, false);
  assert.equal((await a.rpc('equip', { kind: 'back', item: 'back.jali.emerald' })).ok, true);
  assert.equal((await a.rpc('equip', { kind: 'back', item: 'back.lotus.ruby' })).ok, false);
  const d = await a.rpc('daily.claim');
  assert.equal(d.data, 500);
  assert.equal((await a.rpc('daily.claim')).ok, false);
  assert.equal((await a.rpc('profile.name', { name: 'Test Player' })).ok, true);
  assert.equal((await a.rpc('profile.name', { name: 'x' })).ok, false);
  assert.equal(a.me.missions.length, 3);
  a.close();
});

test('weekly tournament runs to a winner with prizes', async () => {
  const cs = Array.from({ length: 6 }, () => new TestClient());
  for (const c of cs) { await c.connect(URL); c.autoplay(); }
  const adm = (p: string, init?: RequestInit) => fetch(`http://127.0.0.1:${PORT}${p}`, { ...init, headers: { authorization: 'Bearer test-admin', 'content-type': 'application/json' } });
  const created = await (await adm('/admin/tournament', { method: 'POST', body: JSON.stringify({ kind: 'weekly', startsAt: new Date(Date.now() + 3600_000).toISOString() }) })).json();
  await new Promise((r) => setTimeout(r, 5500));
  const list = (await cs[0].rpc('tourney.list')).data as any[];
  const t = list.find((x) => x.id === created.id);
  assert.ok(t, 'listed');
  assert.equal(t.status, 'open');
  for (const c of cs) { const r = await c.rpc('tourney.register', { id: created.id }); assert.ok(r.ok, r.err); }
  assert.equal((await cs[0].rpc('tourney.register', { id: created.id })).ok, false);
  await adm(`/admin/tournament/${created.id}/start`, { method: 'POST' });
  await cs[0].until(() => cs.some((c) => c.msgs.some((m) => m.t === 'reward' && m.reward.title.startsWith('You won'))), 120000);
  const winners = cs.filter((c) => c.msgs.some((m) => m.t === 'reward' && m.reward.title.startsWith('You won')));
  assert.equal(winners.length, 1);
  let done: any;
  for (let i = 0; i < 50 && done?.status !== 'done'; i++) {
    done = ((await cs[0].rpc('tourney.list')).data as any[]).find((x) => x.id === created.id);
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.equal(done.status, 'done');
  assert.ok(done.winners.length >= 4);
  for (const c of cs) c.close();
});
