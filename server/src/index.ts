import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { CONFIG } from './config';
import { migrate, pool, q } from './db';
import { handleConnection } from './conn';
import { countTick, deviceOf, writeCounts } from './count';
import { nightlyTick } from './report/nightly';
import { handleAdmin } from './admin';
import { ADMIN_HTML } from './admin-page';
import { PRIVACY_HTML } from './privacy';
import { matchmakerTick } from './lobby';
import { allSessions, onlineCount } from './sessions';
import { Table } from './table';
import { resumeTourneys, tourneyTick } from './tournaments';
import { applyCoins } from './players';

/** Gives back the entry of any public match that was cut off by a crash or restart. */
async function refundOpenMatches(): Promise<void> {
  const open = await q<{ id: string; players: { id: string | null; entry: number }[] }>(
    "SELECT id, players FROM matches WHERE ended_at IS NULL AND refunded = false");
  for (const m of open) {
    for (const p of m.players) if (p.id && p.entry > 0) await applyCoins(p.id, p.entry, 'refund', m.id).catch((e) => console.error('refund', e));
    await q('UPDATE matches SET refunded=true, ended_at=now() WHERE id=$1', [m.id]);
  }
  if (open.length) console.log(`refunded ${open.length} unfinished matches`);
}

function clientIp(req: import('node:http').IncomingMessage): string {
  if (CONFIG.trustProxy) {
    const f = req.headers['x-forwarded-for'];
    const first = (Array.isArray(f) ? f[0] : f)?.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.socket.remoteAddress ?? 'unknown';
}

function originAllowed(origin: string | undefined): boolean {
  if (!CONFIG.allowedOrigins.length) return true;
  if (!origin) return false;
  let u: URL;
  try { u = new URL(origin); } catch { return false; }
  return CONFIG.allowedOrigins.some((o) => {
    if (o === origin) return true;
    // "https://*.example.com" allows any subdomain of example.com over https
    const m = o.match(/^(https?):\/\/\*\.(.+)$/);
    return !!m && u.protocol === m[1] + ':' && (u.hostname === m[2] || u.hostname.endsWith('.' + m[2]));
  });
}

async function main(): Promise<void> {
  await migrate();
  await refundOpenMatches();

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, online: onlineCount(), tables: Table.all.size }));
      return;
    }
    if (url.pathname === '/admin') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'" });
      res.end(ADMIN_HTML);
      return;
    }
    if (url.pathname === '/privacy') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(PRIVACY_HTML);
      return;
    }
    if (url.pathname.startsWith('/admin/')) return handleAdmin(req, res, url.pathname);
    res.writeHead(404);
    res.end();
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024, perMessageDeflate: false });
  server.on('upgrade', (req, socket, head) => {
    if (!originAllowed(req.headers.origin)) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => {
      alive.add(ws);
      ws.on('pong', () => alive.add(ws));
      handleConnection(ws, clientIp(req), deviceOf(req.headers['user-agent']));
    });
  });

  // dead connections (phones that went to sleep) are closed after a missed heartbeat
  const alive = new WeakSet<object>();
  setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) { ws.terminate(); continue; }
      alive.delete(ws);
      ws.ping();
    }
  }, 25_000).unref();

  setInterval(() => void matchmakerTick().catch((e) => console.error('mm', e)), 500).unref();
  setInterval(() => void tourneyTick(), 5_000).unref();
  setInterval(countTick, 30_000).unref();
  setInterval(() => void nightlyTick().catch((e) => console.error('daily report', (e as Error).message)), 20_000).unref();
  void tourneyTick().then(() => resumeTourneys());

  server.listen(CONFIG.port, () => console.log(`${CONFIG.gameName} server on :${CONFIG.port}`));

  const shutdown = async () => {
    console.log('shutting down');
    for (const s of allSessions()) s.send({ t: 'toast', text: 'Server is restarting, back in a moment', kind: 'info' });
    server.close();
    await writeCounts().catch(() => {});
    // unfinished public matches are refunded on the next start
    await pool.end().catch(() => {});
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
