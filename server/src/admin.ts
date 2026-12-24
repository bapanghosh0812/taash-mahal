import type { IncomingMessage, ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { CONFIG } from './config';
import { getSetting, one, q, setSetting } from './db';
import { applyCoins, cachedPlayer } from './players';
import { onlineCount, sessionOf } from './sessions';
import { Table } from './table';
import { reportPdf, sendReport } from './report/nightly';
import { createTourney, startNow } from './tournaments';
import { ITEM } from '../../shared/src/cosmetics';
import type { TourneyKind } from '../../shared/src/tourney';

/**
 * Small admin API, protected by the ADMIN_TOKEN secret (Authorization: Bearer <token>).
 * It is off when ADMIN_TOKEN is not set.
 */
function authorized(req: IncomingMessage): boolean {
  if (!CONFIG.adminToken) return false;
  const h = req.headers.authorization ?? '';
  const got = Buffer.from(h.replace(/^Bearer\s+/i, ''));
  const want = Buffer.from(CONFIG.adminToken);
  return got.length === want.length && timingSafeEqual(got, want);
}

async function body(req: IncomingMessage): Promise<any> {
  let s = '';
  for await (const ch of req) { s += ch; if (s.length > 20_000) throw new Error('too big'); }
  return s ? JSON.parse(s) : {};
}

const json = (res: ServerResponse, code: number, data: unknown) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
};

export async function handleAdmin(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
  if (!authorized(req)) return json(res, 401, { error: 'unauthorized' });
  try {
    if (req.method === 'GET' && path === '/admin/stats') {
      const players = await one<{ n: number }>('SELECT count(*)::int AS n FROM players');
      const today = await one<{ n: number }>("SELECT count(*)::int AS n FROM players WHERE last_seen > now() - interval '1 day'");
      const matches = await one<{ n: number }>("SELECT count(*)::int AS n FROM matches WHERE started_at > now() - interval '1 day'");
      const coins = await one<{ n: number }>('SELECT coalesce(sum(coins),0)::bigint AS n FROM players');
      return json(res, 200, { online: onlineCount(), tables: Table.all.size, players: players?.n, activeToday: today?.n, matchesToday: matches?.n, coinsInGame: coins?.n });
    }
    if (req.method === 'GET' && path === '/admin/flags') {
      return json(res, 200, await q('SELECT f.*, p.name FROM flags f LEFT JOIN players p ON p.id=f.player_id ORDER BY f.at DESC LIMIT 200'));
    }
    // the daily report: look at any day, or mail it to the owner (REPORT_TO) now
    const rep = path.match(/^\/admin\/report\/(\d{4}-\d{2}-\d{2})(\/send)?$/);
    if (rep && !Number.isNaN(Date.parse(rep[1]))) {
      if (rep[2]) {
        if (req.method !== 'POST') return json(res, 405, { error: 'POST' });
        await sendReport(rep[1]);
        return json(res, 200, { ok: true });
      }
      const pdf = await reportPdf(rep[1]);
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="Taash-Mahal-${rep[1]}.pdf"`, 'cache-control': 'no-store' });
      res.end(pdf);
      return;
    }
    if (req.method === 'GET' && path === '/admin/tournaments') {
      return json(res, 200, await q('SELECT id, kind, title, status, opens_at, starts_at, entry, max_players, min_tier, result FROM tournaments ORDER BY starts_at DESC LIMIT 50'));
    }
    if (req.method === 'POST' && path === '/admin/tournament') {
      const b = await body(req);
      const kind = b.kind as TourneyKind;
      if (!['weekly', 'monthly', 'yearly'].includes(kind)) return json(res, 400, { error: 'kind' });
      const startsAt = Date.parse(b.startsAt);
      if (!startsAt) return json(res, 400, { error: 'startsAt' });
      return json(res, 200, { id: await createTourney(kind, startsAt, Date.now()) });
    }
    const m = path.match(/^\/admin\/tournament\/([0-9a-f-]{36})\/start$/);
    if (req.method === 'POST' && m) { await startNow(m[1]); return json(res, 200, { ok: true }); }

    if (path === '/admin/mega-prize') {
      if (req.method === 'GET') return json(res, 200, await getSetting('mega_special', {}));
      if (req.method === 'PUT') {
        const b = await body(req);
        const items = Array.isArray(b.items) ? b.items.filter((i: string) => ITEM[i]) : [];
        await setSetting('mega_special', { coins: Number(b.coins) || 0, items, title: String(b.title ?? ''), text: String(b.text ?? ''), revealed: !!b.revealed });
        return json(res, 200, { ok: true });
      }
    }
    if (req.method === 'POST' && path === '/admin/ban') {
      const b = await body(req);
      await q('UPDATE players SET banned=$2, ban_reason=$3 WHERE id=$1', [b.id, !!b.banned, String(b.reason ?? '')]);
      const p = cachedPlayer(b.id);
      if (p) p.banned = !!b.banned;
      if (b.banned) { const s = sessionOf(b.id); s?.send({ t: 'kicked', reason: 'This account is blocked' }); s?.ws.close(); }
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && path === '/admin/coins') {
      const b = await body(req);
      const bal = await applyCoins(String(b.id), Number(b.delta) || 0, 'admin', String(b.note ?? ''));
      return json(res, 200, { balance: bal });
    }
    return json(res, 404, { error: 'not found' });
  } catch (e) {
    return json(res, 400, { error: (e as Error).message });
  }
}
