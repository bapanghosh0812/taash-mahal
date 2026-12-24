import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import pg from 'pg';
import { TestClient } from './client';
import type { Report } from '../src/report/data';

const PORT = 8896, MAIL = 8895;
const DB = 'postgres://taash:taash_dev@127.0.0.1:5432/taash_test_report';
// the settings are read when the modules load, so they come first
Object.assign(process.env, { DATABASE_URL: DB, REPORT_TO: 'owner@example.com', RESEND_API_KEY: 're_test', MAIL_URL: `http://127.0.0.1:${MAIL}/emails` });
const { cameFrom, deviceOf } = await import('../src/count');
const { drawReport, span } = await import('../src/report/draw');
const { reportMail } = await import('../src/report/mail');
const { nightlyTick } = await import('../src/report/nightly');
const { pool } = await import('../src/db');
const day = (t = Date.now()) => new Date(t + 330 * 60_000).toISOString().slice(0, 10);
let srv: ChildProcess, mail: Server, db: pg.Client;
const mails: { key?: string; auth?: string; body: any }[] = [];
let answer = 200;

const start = () => new Promise<void>((r) => {
  srv = spawn(process.execPath, [...process.execArgv.filter((a) => !a.startsWith('--test')), 'server/src/index.ts'], {
    env: { ...process.env, PORT: String(PORT), BOT_FILL_MS: '300', PAUSE_SCALE: '0.01', BOT_SCALE: '0.003', ADMIN_TOKEN: 'test-admin' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  srv.stdout!.on('data', (d) => { if (String(d).includes('server on')) r(); });
});
const stop = () => new Promise<void>((r) => { srv.once('exit', () => r()); srv.kill('SIGINT'); });
const adm = (p: string, method = 'GET') => fetch(`http://127.0.0.1:${PORT}${p}`, { method, headers: { authorization: 'Bearer test-admin' } });

before(async () => {
  const c = new pg.Client({ connectionString: DB.replace('taash_test_report', 'postgres') });
  await c.connect();
  await c.query('DROP DATABASE IF EXISTS taash_test_report');
  await c.query('CREATE DATABASE taash_test_report');
  await c.end();
  mail = createServer(async (req, res) => {
    let s = ''; for await (const ch of req) s += ch;
    mails.push({ key: req.headers['idempotency-key'] as string, auth: req.headers.authorization, body: JSON.parse(s) });
    res.writeHead(answer, { 'content-type': 'application/json' }); res.end(answer === 200 ? '{"id":"1"}' : '{"name":"rate_limit_exceeded"}');
  }).listen(MAIL);
  await start();
  db = new pg.Client({ connectionString: DB });
  await db.connect();
});
after(async () => { await stop(); await db.end(); await pool.end(); mail.close(); });

test('device and source are only ever a few fixed words', () => {
  assert.equal(deviceOf('Mozilla/5.0 (Linux; Android 14; SM-A146B) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36'), 'phone');
  assert.equal(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'phone');
  assert.equal(deviceOf('Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 Chrome/130 Safari/537.36'), 'tablet');
  assert.equal(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'computer');
  assert.equal(deviceOf(undefined), 'computer');
  for (const [host, name] of [['www.google.co.in', 'google'], ['gemini.google.com', 'ai'], ['l.instagram.com', 'instagram'], ['t.me', 'telegram'], ['telegram.com', 'telegram'], ['', 'direct'], ['invite', 'invite'], ['buy-now.example', 'other'], ['notgoogle.com.evil.example', 'other']]) assert.equal(cameFrom(host), name, host);
  assert.equal(cameFrom({ a: 1 }), 'direct');
});

test('visits, time and finished games are counted; time can not be made up', async () => {
  const a = new TestClient(), b = new TestClient();
  await a.connect(`ws://127.0.0.1:${PORT}`);
  await b.connect(`ws://127.0.0.1:${PORT}`);
  await new Promise((r) => setTimeout(r, 200));
  const here = (c: TestClient, s: unknown, n?: unknown) => c.ws.send(JSON.stringify({ t: 'here', s, n }));
  here(a, { callbreak: 20, lobby: 10, nonsense: 5 }, { ludo: 1, lobby: 3 });
  here(b, { rummy: 100_000 });
  here(b, { rummy: 100_000 });
  here(b, 'x');
  a.autoplay();
  await a.rpc('queue.join', { game: 'callbreak', tableId: 'haveli' });
  await a.until(() => !!a.table?.result, 60_000);
  // the same browser again within half an hour: still one visit
  const token = a.token;
  a.close();
  await new Promise((r) => setTimeout(r, 200));
  const again = new TestClient();
  await again.connect(`ws://127.0.0.1:${PORT}`, token);
  await new Promise((r) => setTimeout(r, 200));
  again.close(); b.close();
  await stop(); await start();                                     // a restart writes everything down first
  const rows = (await db.query('SELECT game, sum(seconds)::int AS s FROM activity GROUP BY 1 ORDER BY 1')).rows;
  assert.deepEqual(rows, [{ game: 'callbreak', s: 20 }, { game: 'lobby', s: 10 }, { game: 'rummy', s: 45 }]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM visits')).rows[0].n, 2);
  const counts = Object.fromEntries((await db.query("SELECT kind || ' ' || game AS k, n FROM day_counts WHERE kind NOT IN ('up','peak')")).rows.map((r) => [r.k, r.n]));
  assert.deepEqual(counts, { 'done:public callbreak': 1, 'practice ludo': 1 });
});

test('the admin can open the PDF and mail it; without the token nobody can', async () => {
  const r = await adm(`/admin/report/${day()}`);
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  const pdf = Buffer.from(await r.arrayBuffer());
  assert.ok(pdf.subarray(0, 8).toString().startsWith('%PDF-1.5') && pdf.length > 50_000);
  assert.equal((await fetch(`http://127.0.0.1:${PORT}/admin/report/${day()}`)).status, 401);
  assert.equal((await adm(`/admin/report/${day()}/send`)).status, 405);
  assert.equal((await adm(`/admin/report/${day()}/send`, 'POST')).status, 200);
  const m = mails.at(-1)!;
  assert.deepEqual(m.body.to, ['owner@example.com']);
  assert.equal(m.auth, 'Bearer re_test');
  assert.match(m.body.subject, /2 log/);
  assert.equal(Buffer.from(m.body.attachments[0].content, 'base64').subarray(0, 5).toString(), '%PDF-');
  assert.match(m.body.attachments[0].filename, /^Taash Mahal report \d+ \w+ \d{4}\.pdf$/);
  assert.equal(m.body.from, 'Taash Mahal <onboarding@resend.dev>');
  assert.ok(m.body.html.includes('log aaye') && m.body.text.includes('Log aaye'));
});

test('the nightly mail goes once, is tried again when it fails, and starts with the first full night', async () => {
  await db.query("DELETE FROM settings WHERE key='report_sent'");
  mails.length = 0;
  const at = (d: string, hm: string) => Date.parse(`${d}T${hm}:30+05:30`);
  await nightlyTick(at('2026-12-24', '15:00'));               // switched on in the afternoon: nothing yet
  await nightlyTick(at('2026-12-24', '23:59'));
  assert.equal(mails.length, 0);
  await nightlyTick(at('2026-12-25', '00:00'));               // first minute: the last counts are still coming in
  assert.equal(mails.length, 0);
  answer = 500;
  await assert.rejects(nightlyTick(at('2026-12-25', '00:01')));
  await nightlyTick(at('2026-12-25', '00:05'));               // too soon to try again
  assert.equal(mails.length, 1);
  answer = 200;
  await nightlyTick(at('2026-12-25', '00:12'));
  await nightlyTick(at('2026-12-25', '00:40'));
  await nightlyTick(at('2026-12-25', '18:00'));
  assert.equal(mails.length, 2);
  assert.equal(mails[0].key, mails[1].key);
  assert.match(mails[1].body.subject, /24 Dec/);
  await nightlyTick(at('2026-12-26', '00:01'));
  assert.equal(mails.length, 3);
  assert.match(mails[2].body.subject, /25 Dec: koi nahi aaya/);
});

test('an empty day and a very busy day both fit the pages', () => {
  const none: Report = {
    day: '2026-12-24', people: 0, peopleBefore: 0, fresh: 0, visits: 0, seconds: 0, secondsBefore: 0, days: Array.from({ length: 14 }, (_, i) => ({ day: `2026-12-${11 + i}`, n: i > 11 ? 0 : null })),
    hours: Array(24).fill(0), games: [], lobbySeconds: 0, tables: [], together: 0, stay: Array(6).fill(0), came: [], device: { phone: 0, tablet: 0, computer: 0 },
    back: { fresh1: 0, back1: 0, fresh7: 0, back7: 0 }, peak: 0, up: 1440, shop: { n: 0, coins: 0, top: [] }, daily: 0, missions: 0, refills: 0, cups: [], flags: 0,
  };
  const pages = (r: Report) => (drawReport(r).toString('latin1').match(/\/Type\/Page\//g) ?? []).length;
  assert.equal(pages(none), 1);
  assert.match(reportMail(none).subject, /koi nahi aaya/);
  assert.equal(span(45), '45 second'); assert.equal(span(3600), '1 ghanta'); assert.equal(span(4500), '1 ghanta 15 min');
  const busy: Report = { ...none, people: 123456, peopleBefore: 98765, fresh: 60000, visits: 200000, seconds: 123456 * 900, secondsBefore: 9e7, days: none.days.map((x, i) => ({ ...x, n: 1e5 + i * 1000 })),
    hours: Array.from({ length: 24 }, (_, i) => 5000 + i * 100), games: Array.from({ length: 8 }, (_, i) => ({ id: 'g' + i, name: 'Game ' + i, people: 90000, seconds: 9e7 - i * 1e6, done: 1e5, left: 1e4, practice: 1e4 })),
    tables: (['public', 'private', 'tourney', 'solo', 'practice'] as const).map((kind) => ({ kind, n: 123456 })), stay: Array(6).fill(20000), came: Array.from({ length: 12 }, (_, i) => ({ from: ['direct', 'google', 'instagram', 'whatsapp', 'invite', 'other', 'ai', 'x', 'reddit', 'github', 'bing', 'search'][i], n: 9000 - i })),
    device: { phone: 1e5, tablet: 1000, computer: 22456 }, back: { fresh1: 5e4, back1: 1e4, fresh7: 4e4, back7: 3e3 }, shop: { n: 12345, coins: 1e8, top: [{ name: 'Neel Jali', n: 1 }] }, cups: Array(4).fill({ title: 'Weekly Cup', entries: 256, status: 'done' }), flags: 12, up: 900 };
  assert.equal(pages(busy), 4);
  for (const r of [none, busy]) {
    const m = reportMail(r);
    assert.ok(Buffer.byteLength(m.html) < 60_000, 'Gmail cuts mails over 102 KB');
    assert.equal((m.html.match(/<table/g) ?? []).length, (m.html.match(/<\/table>/g) ?? []).length);
    assert.ok(!/<script|<style|https?:/i.test(m.html), 'nothing Gmail strips, and no links');
    const chart = m.html.match(/<table[^>]*table-layout:fixed.*?<\/table>/)?.[0] ?? '';
    if (r.people) assert.ok((chart.match(/<td/g) ?? []).length === 14 && !/<td[^>]*(width|padding:0 )/.test(chart), 'the 14 days share the width of the chart');
    assert.ok(m.html.includes(`cid:${m.inline.content_id}`));
    assert.ok(!/undefined|NaN|null/.test(m.html + m.text + m.subject));
  }
});
