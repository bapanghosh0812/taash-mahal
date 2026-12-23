import type pg from 'pg';
import { one, q, tx, type Q } from './db';
import { CONFIG } from './config';
import { cleanName, dayKey, guestName, sha256, token as newToken, yesterdayKey } from './util';
import { DEFAULT_EQUIP, ITEM, STARTER_ITEMS, EQUIP_SLOTS, type Kind } from '../../shared/src/cosmetics';
import { ACHIEVEMENTS, emptyStats, missionsFor, type Delta, type MissionDef, type Stats } from '../../shared/src/progress';
import { DAILY_BONUS, MAX_AD_REWARDS_PER_DAY, REFILL_BELOW, REFILL_COINS, START_COINS, levelFromXp } from '../../shared/src/economy';
import { TIERS, tierOf } from '../../shared/src/ranks';
import type { Me } from '../../shared/src/protocol';

export interface Player {
  id: string;
  name: string;
  avatar: number;
  coins: number;
  rp: number;
  xp: number;
  equip: Record<Kind, string>;
  stats: Stats;
  titles: string[];
  title: string;
  streak: number;
  lastDaily: string | null;
  adDay: string | null;
  adCount: number;
  banned: boolean;
  crazyId: string | null;
  owned: Set<string>;
  achievements: Set<string>;
  missions: { day: string; list: { def: MissionDef; progress: number; claimed: boolean }[] } | null;
}

const cache = new Map<string, Player>();

export class GameError extends Error {}

const dateStr = (d: unknown): string | null => (d instanceof Date ? d.toISOString().slice(0, 10) : typeof d === 'string' ? d.slice(0, 10) : null);

function fromRow(r: any, owned: string[], achs: string[]): Player {
  return {
    id: r.id, name: r.name, avatar: r.avatar, coins: Number(r.coins), rp: r.rp, xp: r.xp,
    equip: { ...DEFAULT_EQUIP, ...(r.equip || {}) }, stats: { ...emptyStats(), ...(r.stats || {}) },
    titles: r.titles || [], title: r.title || '', streak: r.streak, lastDaily: dateStr(r.last_daily),
    adDay: dateStr(r.ad_day), adCount: r.ad_count, banned: r.banned, crazyId: r.crazy_id,
    owned: new Set(owned), achievements: new Set(achs), missions: null,
  };
}

export async function loadPlayer(id: string, fresh = false): Promise<Player | null> {
  if (!fresh && cache.has(id)) return cache.get(id)!;
  const r = await one('SELECT * FROM players WHERE id=$1', [id]);
  if (!r) return null;
  const owned = (await q<{ item_id: string }>('SELECT item_id FROM owned_items WHERE player_id=$1', [id])).map((x) => x.item_id);
  const achs = (await q<{ ach_id: string }>('SELECT ach_id FROM achievements WHERE player_id=$1', [id])).map((x) => x.ach_id);
  const p = fromRow(r, owned, achs);
  cache.set(id, p);
  return p;
}

export const cachedPlayer = (id: string) => cache.get(id);
export const forgetPlayer = (id: string) => cache.delete(id);

async function createPlayer(ip: string, crazy?: { id: string; name: string }): Promise<{ id: string; token: string }> {
  const recent = await one<{ n: number }>("SELECT count(*)::int AS n FROM players WHERE created_ip=$1 AND created_at > now() - interval '1 day'", [ip]);
  if ((recent?.n ?? 0) >= CONFIG.maxNewAccountsPerIpPerDay) throw new GameError('Too many new accounts from this network today');
  const tok = newToken();
  const name = (crazy && cleanName(crazy.name)) || guestName();
  return tx(async (c) => {
    const r = await one<{ id: string }>(
      `INSERT INTO players (token_hash, crazy_id, name, avatar, coins, equip, stats, created_ip, last_ip)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) RETURNING id`,
      [sha256(tok), crazy?.id ?? null, name, Math.floor(Math.random() * 24), START_COINS, JSON.stringify(DEFAULT_EQUIP), JSON.stringify(emptyStats()), ip], c);
    const id = r!.id;
    for (const it of STARTER_ITEMS) await q('INSERT INTO owned_items (player_id, item_id, source) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [id, it, 'starter'], c);
    await q('INSERT INTO ledger (player_id, delta, balance, reason) VALUES ($1,$2,$2,$3)', [id, START_COINS, 'welcome'], c);
    return { id, token: tok };
  });
}

/**
 * Finds or creates the player for a connection.
 * CrazyGames players are matched by their CrazyGames user id; everyone else by a secret token
 * kept on their device (Poki has no player accounts).
 */
export async function authenticate(opts: { token?: string; crazy?: { id: string; name: string }; ip: string }): Promise<{ player: Player; token: string }> {
  let id: string | null = null;
  let tok = opts.token && typeof opts.token === 'string' && opts.token.length <= 100 ? opts.token : '';
  if (opts.crazy) {
    const r = await one<{ id: string }>('SELECT id FROM players WHERE crazy_id=$1', [opts.crazy.id]);
    if (r) {
      id = r.id;
      // a CrazyGames login gets a fresh device token each time
      tok = newToken();
      await q('UPDATE players SET token_hash=$2 WHERE id=$1', [id, sha256(tok)]);
    } else if (tok) {
      // link the guest progress on this device to the CrazyGames account
      const g = await one<{ id: string }>('SELECT id FROM players WHERE token_hash=$1 AND crazy_id IS NULL', [sha256(tok)]);
      if (g) { id = g.id; await q('UPDATE players SET crazy_id=$2 WHERE id=$1', [id, opts.crazy.id]); }
    }
  } else if (tok) {
    const r = await one<{ id: string }>('SELECT id FROM players WHERE token_hash=$1', [sha256(tok)]);
    if (r) id = r.id;
  }
  if (!id) {
    const made = await createPlayer(opts.ip, opts.crazy);
    id = made.id;
    tok = made.token;
  }
  await q('UPDATE players SET last_seen=now(), last_ip=$2 WHERE id=$1', [id, opts.ip]);
  const player = (await loadPlayer(id, true))!;
  if (player.banned) throw new GameError('This account is blocked');
  return { player, token: tok };
}

/** Adds or removes coins atomically and writes the ledger. Throws when the balance would go below zero. */
export async function applyCoins(playerId: string, delta: number, reason: string, ref?: string, c?: pg.PoolClient): Promise<number> {
  delta = Math.round(delta);
  const run = async (cl: Q) => {
    const r = await one<{ coins: number }>('UPDATE players SET coins = coins + $2 WHERE id=$1 AND coins + $2 >= 0 RETURNING coins', [playerId, delta], cl);
    if (!r) throw new GameError('Not enough coins');
    await q('INSERT INTO ledger (player_id, delta, balance, reason, ref) VALUES ($1,$2,$3,$4,$5)', [playerId, delta, r.coins, reason, ref ?? null], cl);
    return r.coins;
  };
  const bal = c ? await run(c) : await tx(run);
  const p = cache.get(playerId);
  if (p) {
    p.coins = bal;
    if (delta < 0 && reason !== 'entry' && reason !== 'tourney_entry') p.stats.coinsSpent += -delta;
  }
  return bal;
}

export async function grantItem(playerId: string, itemId: string, source: string): Promise<boolean> {
  if (!ITEM[itemId]) return false;
  const r = await q('INSERT INTO owned_items (player_id, item_id, source) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING item_id', [playerId, itemId, source]);
  cache.get(playerId)?.owned.add(itemId);
  return r.length > 0;
}

export async function grantTitle(playerId: string, title: string): Promise<void> {
  const p = await loadPlayer(playerId);
  if (!p || p.titles.includes(title)) return;
  p.titles.push(title);
  if (!p.title) p.title = title;
  await q('UPDATE players SET titles=$2, title=$3 WHERE id=$1', [playerId, JSON.stringify(p.titles), p.title]);
}

export async function saveProgress(p: Player): Promise<void> {
  await q('UPDATE players SET stats=$2, xp=$3, rp=$4 WHERE id=$1', [p.id, JSON.stringify(p.stats), p.xp, p.rp]);
}

/* ---------------- shop and profile ---------------- */

export async function buyItem(p: Player, itemId: string): Promise<void> {
  const it = ITEM[itemId];
  if (!it) throw new GameError('Unknown item');
  if (it.price <= 0) throw new GameError('This item can only be won');
  if (p.owned.has(itemId)) throw new GameError('You already own this');
  await tx(async (c) => {
    await applyCoins(p.id, -it.price, 'shop', itemId, c);
    await q('INSERT INTO owned_items (player_id, item_id, source) VALUES ($1,$2,$3)', [p.id, itemId, 'shop'], c);
  });
  p.owned.add(itemId);
  await checkAchievements(p);
  await saveProgress(p);
}

export async function equipItem(p: Player, kind: Kind, itemId: string): Promise<void> {
  if (!EQUIP_SLOTS.includes(kind)) throw new GameError('Bad slot');
  const it = ITEM[itemId];
  if (!it || it.kind !== kind) throw new GameError('Wrong item');
  if (!p.owned.has(itemId)) throw new GameError('Not owned');
  p.equip[kind] = itemId;
  await q('UPDATE players SET equip=$2 WHERE id=$1', [p.id, JSON.stringify(p.equip)]);
}

export async function setName(p: Player, raw: unknown): Promise<void> {
  const n = cleanName(raw);
  if (!n) throw new GameError('Please pick another name (3 to 16 letters or numbers)');
  p.name = n;
  await q('UPDATE players SET name=$2 WHERE id=$1', [p.id, n]);
}

export async function setAvatar(p: Player, n: unknown): Promise<void> {
  if (!Number.isInteger(n) || (n as number) < 0 || (n as number) >= 24) throw new GameError('Bad avatar');
  p.avatar = n as number;
  await q('UPDATE players SET avatar=$2 WHERE id=$1', [p.id, p.avatar]);
}

export async function setTitle(p: Player, t: unknown): Promise<void> {
  if (t !== '' && (typeof t !== 'string' || !p.titles.includes(t))) throw new GameError('Title not earned');
  p.title = t as string;
  await q('UPDATE players SET title=$2 WHERE id=$1', [p.id, p.title]);
}

/* ---------------- daily bonus, ads ---------------- */

export function dailyReady(p: Player): boolean {
  return p.lastDaily !== dayKey();
}

export async function claimDaily(p: Player): Promise<number> {
  const today = dayKey();
  if (p.lastDaily === today) throw new GameError('Already claimed today');
  const streak = p.lastDaily === yesterdayKey() ? p.streak + 1 : 1;
  const coins = DAILY_BONUS[Math.min(streak, DAILY_BONUS.length) - 1];
  // the date check inside the update stops a double claim from two tabs
  const r = await one('UPDATE players SET last_daily=$2, streak=$3 WHERE id=$1 AND (last_daily IS NULL OR last_daily < $2::date) RETURNING id', [p.id, today, streak]);
  if (!r) throw new GameError('Already claimed today');
  p.lastDaily = today;
  p.streak = streak;
  p.stats.bestStreak = Math.max(p.stats.bestStreak, streak);
  await applyCoins(p.id, coins, 'daily', today);
  await checkAchievements(p);
  await saveProgress(p);
  return coins;
}

export function adRewardsLeft(p: Player): number {
  return p.adDay === dayKey() ? Math.max(0, MAX_AD_REWARDS_PER_DAY - p.adCount) : MAX_AD_REWARDS_PER_DAY;
}

/**
 * Records one rewarded-ad payout. The portals do not give the server proof that an ad was
 * watched, so the daily cap is what keeps this from being abused.
 */
export async function useAdReward(p: Player): Promise<void> {
  if (adRewardsLeft(p) <= 0) throw new GameError('No more ad rewards today');
  const today = dayKey();
  if (p.adDay !== today) { p.adDay = today; p.adCount = 0; }
  p.adCount++;
  await q('UPDATE players SET ad_day=$2, ad_count=$3 WHERE id=$1', [p.id, today, p.adCount]);
}

export async function claimRefill(p: Player): Promise<number> {
  if (p.coins >= REFILL_BELOW) throw new GameError('You still have coins to play');
  await useAdReward(p);
  await applyCoins(p.id, REFILL_COINS, 'ad_refill');
  return REFILL_COINS;
}

/* ---------------- missions and achievements ---------------- */

export async function ensureMissions(p: Player): Promise<void> {
  const day = dayKey();
  if (p.missions?.day === day) return;
  const defs = missionsFor(p.id, day);
  const rows = await q<{ mission_id: string; progress: number; claimed: boolean }>('SELECT mission_id, progress, claimed FROM missions WHERE player_id=$1 AND day=$2', [p.id, day]);
  p.missions = {
    day,
    list: defs.map((def) => {
      const r = rows.find((x) => x.mission_id === def.id);
      return { def, progress: r?.progress ?? 0, claimed: r?.claimed ?? false };
    }),
  };
}

export async function addMissionProgress(p: Player, d: Delta): Promise<void> {
  await ensureMissions(p);
  for (const m of p.missions!.list) {
    const inc = d[m.def.metric] ?? 0;
    if (!inc || m.claimed || m.progress >= m.def.target) continue;
    m.progress = Math.min(m.def.target, m.progress + inc);
    await q(`INSERT INTO missions (player_id, day, mission_id, progress) VALUES ($1,$2,$3,$4)
      ON CONFLICT (player_id, day, mission_id) DO UPDATE SET progress = EXCLUDED.progress`, [p.id, p.missions!.day, m.def.id, m.progress]);
  }
}

export async function claimMission(p: Player, id: unknown): Promise<number> {
  await ensureMissions(p);
  const m = p.missions!.list.find((x) => x.def.id === id);
  if (!m) throw new GameError('No such mission today');
  if (m.claimed) throw new GameError('Already claimed');
  if (m.progress < m.def.target) throw new GameError('Not finished yet');
  const r = await one(`UPDATE missions SET claimed=true WHERE player_id=$1 AND day=$2 AND mission_id=$3 AND claimed=false AND progress >= $4 RETURNING mission_id`,
    [p.id, p.missions!.day, m.def.id, m.def.target]);
  if (!r) throw new GameError('Already claimed');
  m.claimed = true;
  await applyCoins(p.id, m.def.reward, 'mission', m.def.id);
  p.xp += 40;
  await saveProgress(p);
  return m.def.reward;
}

/** Unlocks any achievements the player now qualifies for and pays their coins. Returns the new ones. */
export async function checkAchievements(p: Player): Promise<string[]> {
  const got: string[] = [];
  p.stats.bestTier = Math.max(p.stats.bestTier, TIERS.indexOf(tierOf(p.rp)));
  for (const a of ACHIEVEMENTS) {
    if (p.achievements.has(a.id) || !a.check(p.stats, p.owned.size)) continue;
    const r = await q('INSERT INTO achievements (player_id, ach_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING ach_id', [p.id, a.id]);
    p.achievements.add(a.id);
    if (r.length) {
      got.push(a.id);
      if (a.reward > 0) await applyCoins(p.id, a.reward, 'achievement', a.id);
    }
  }
  return got;
}

/* ---------------- view ---------------- */

export function meView(p: Player, activeTableId: string | null): Me {
  return {
    id: p.id, name: p.name, coins: p.coins, rp: p.rp, xp: p.xp, avatar: p.avatar, equip: p.equip,
    owned: [...p.owned], stats: p.stats, achievements: [...p.achievements], streak: p.streak,
    dailyReady: dailyReady(p),
    missions: (p.missions?.list ?? []).map((m) => ({ id: m.def.id, text: m.def.text, target: m.def.target, progress: m.progress, reward: m.def.reward, claimed: m.claimed })),
    titles: p.titles, title: p.title, adRewardsLeft: adRewardsLeft(p), isGuest: !p.crazyId, activeTableId,
  };
}

export const levelOf = (p: { xp: number }) => levelFromXp(p.xp).level;

export async function flag(playerId: string | null, kind: string, detail: unknown): Promise<void> {
  await q('INSERT INTO flags (player_id, kind, detail) VALUES ($1,$2,$3)', [playerId, kind, JSON.stringify(detail ?? null)]).catch(() => {});
}
