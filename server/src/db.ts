import pg from 'pg';
import { CONFIG } from './config';

// bigint columns come back as JS numbers; coin totals stay far below 2^53
pg.types.setTypeParser(20, (v) => Number(v));

export const pool = new pg.Pool({ connectionString: CONFIG.databaseUrl, max: 20 });

export type Q = pg.PoolClient | pg.Pool;

export async function q<T = any>(text: string, params: unknown[] = [], c: Q = pool): Promise<T[]> {
  const r = await c.query(text, params);
  return r.rows as T[];
}

export async function one<T = any>(text: string, params: unknown[] = [], c: Q = pool): Promise<T | null> {
  const r = await c.query(text, params);
  return (r.rows[0] as T) ?? null;
}

/** Runs fn inside a transaction; rolls back on any error. */
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text UNIQUE NOT NULL,
  crazy_id text UNIQUE,
  name text NOT NULL,
  avatar int NOT NULL DEFAULT 0,
  coins bigint NOT NULL DEFAULT 0 CHECK (coins >= 0),
  rp int NOT NULL DEFAULT 0,
  xp int NOT NULL DEFAULT 0,
  equip jsonb NOT NULL DEFAULT '{}',
  stats jsonb NOT NULL DEFAULT '{}',
  titles jsonb NOT NULL DEFAULT '[]',
  title text NOT NULL DEFAULT '',
  streak int NOT NULL DEFAULT 0,
  last_daily date,
  ad_day date,
  ad_count int NOT NULL DEFAULT 0,
  banned boolean NOT NULL DEFAULT false,
  ban_reason text,
  created_ip text,
  last_ip text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS players_rp ON players (rp DESC);
CREATE INDEX IF NOT EXISTS players_created_ip ON players (created_ip, created_at);

CREATE TABLE IF NOT EXISTS owned_items (
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  item_id text NOT NULL,
  source text NOT NULL DEFAULT 'shop',
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, item_id)
);

CREATE TABLE IF NOT EXISTS achievements (
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  ach_id text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, ach_id)
);

CREATE TABLE IF NOT EXISTS missions (
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  day date NOT NULL,
  mission_id text NOT NULL,
  progress int NOT NULL DEFAULT 0,
  claimed boolean NOT NULL DEFAULT false,
  PRIMARY KEY (player_id, day, mission_id)
);

CREATE TABLE IF NOT EXISTS ledger (
  id bigserial PRIMARY KEY,
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  delta bigint NOT NULL,
  balance bigint NOT NULL,
  reason text NOT NULL,
  ref text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ledger_player ON ledger (player_id, at DESC);
CREATE INDEX IF NOT EXISTS ledger_ref ON ledger (ref);

CREATE TABLE IF NOT EXISTS matches (
  id uuid PRIMARY KEY,
  kind text NOT NULL,
  table_tier text,
  entry bigint NOT NULL DEFAULT 0,
  tourney_id uuid,
  players jsonb NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  result jsonb,
  log jsonb,
  refunded boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS matches_open ON matches (ended_at) WHERE ended_at IS NULL;

CREATE TABLE IF NOT EXISTS tournaments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  title text NOT NULL,
  opens_at timestamptz NOT NULL,
  starts_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'upcoming',
  entry bigint NOT NULL,
  max_players int NOT NULL,
  min_tier text NOT NULL,
  state jsonb NOT NULL DEFAULT '{}',
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, starts_at)
);

CREATE TABLE IF NOT EXISTS tourney_entries (
  tourney_id uuid NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'in',
  place int,
  prize bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (tourney_id, player_id)
);

CREATE TABLE IF NOT EXISTS qualifiers (
  year int NOT NULL,
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  source text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (year, player_id, source)
);

CREATE TABLE IF NOT EXISTS flags (
  id bigserial PRIMARY KEY,
  player_id uuid,
  kind text NOT NULL,
  detail jsonb,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS flags_player ON flags (player_id, at DESC);

-- counts for the owner's daily report (count.ts)
CREATE TABLE IF NOT EXISTS visits (
  id bigserial PRIMARY KEY,
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  day date NOT NULL,
  device text NOT NULL,
  came text NOT NULL,
  seconds int NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS visits_day ON visits (day);
CREATE INDEX IF NOT EXISTS visits_player ON visits (player_id, id DESC);

CREATE TABLE IF NOT EXISTS activity (
  day date NOT NULL,
  hour int NOT NULL,
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  game text NOT NULL,
  seconds int NOT NULL,
  PRIMARY KEY (day, hour, player_id, game)
);
CREATE INDEX IF NOT EXISTS activity_player ON activity (player_id);

CREATE TABLE IF NOT EXISTS day_counts (
  day date NOT NULL,
  kind text NOT NULL,
  game text NOT NULL DEFAULT '',
  n int NOT NULL,
  PRIMARY KEY (day, kind, game)
);

CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);
`;

export async function migrate(): Promise<void> {
  await pool.query(SCHEMA);
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const r = await one<{ value: T }>('SELECT value FROM settings WHERE key=$1', [key]);
  return r ? r.value : fallback;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await q('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, JSON.stringify(value)]);
}
