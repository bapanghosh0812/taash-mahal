/** Server settings from the environment, with safe local defaults. */
const env = process.env;

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

export const CONFIG = {
  port: num(env.PORT, 8787),
  databaseUrl: env.DATABASE_URL || 'postgres://taash:taash_dev@127.0.0.1:5432/taash',
  adminToken: env.ADMIN_TOKEN || '',
  /** comma separated list of allowed page origins; empty allows any (local development) */
  allowedOrigins: (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  /** trust X-Forwarded-For from a reverse proxy */
  trustProxy: env.TRUST_PROXY === '1',
  gameName: env.GAME_NAME || 'Taash Mahal',
  turnMs: num(env.TURN_MS, 30_000),
  bidMs: num(env.BID_MS, 30_000),
  botFillMs: num(env.BOT_FILL_MS, 15_000),
  /** scales every pause in the games (trick collect, round summary, dealing); 1 in production */
  pauseScale: num(env.PAUSE_SCALE, 1),
  /** scales how long computer players wait before a move (see shared/src/pace.ts); 1 in production */
  botScale: num(env.BOT_SCALE, 1),
  maxConnPerIp: num(env.MAX_CONN_PER_IP, 60),
  // high on purpose: many Indian mobile users share one network address (carrier NAT)
  maxNewAccountsPerIpPerDay: num(env.MAX_NEW_ACCOUNTS_PER_IP, 200),
  /** time zone used for "today" (daily bonus, missions, tournament schedule) */
  tzOffsetMin: num(env.TZ_OFFSET_MIN, 330),
  /** run tournaments on a fast clock for testing (minutes instead of days) */
  tourneyTestMode: env.TOURNEY_TEST_MODE === '1',
  /** the owner's daily report: who gets it, and the key of the mail service (resend.com). Without both, no mail is sent */
  reportTo: env.REPORT_TO || '',
  reportFrom: env.REPORT_FROM || 'Taash Mahal <onboarding@resend.dev>',
  mailKey: env.RESEND_API_KEY || '',
  mailUrl: env.MAIL_URL || 'https://api.resend.com/emails',
  crazyKeyUrl: env.CRAZY_KEY_URL || 'https://sdk.crazygames.com/publicKey.json',
};

export function isProd(): boolean {
  return env.NODE_ENV === 'production';
}
