import type { GameId } from './games/types';
import type { Kind } from './cosmetics';
import type { Stats } from './progress';
import type { TourneyKind } from './tourney';

export const PROTOCOL_VERSION = 2;

/** Client -> server */
export type ClientMsg =
  | { t: 'hello'; v: number; token?: string; crazyToken?: string; name?: string; platform?: string; lang?: string; from?: string }
  | { t: 'rpc'; id: number; m: string; a?: unknown }
  /** only from the game's own page: seconds the game was in use since the last time, by game ("lobby" outside a table), and practice games finished */
  | { t: 'here'; s: Record<string, number>; n?: Record<string, number> }
  | { t: 'ping'; at: number };

/** Server -> client */
export type ServerMsg =
  | { t: 'welcome'; token: string; me: Me; now: number; config: PublicConfig }
  | { t: 'res'; id: number; ok: boolean; data?: unknown; err?: string }
  | { t: 'me'; me: Me }
  | { t: 'table'; table: TableView }
  | { t: 'tableGone'; reason: string }
  | { t: 'queue'; state: QueueState | null }
  | { t: 'toast'; text: string; kind?: 'info' | 'good' | 'bad' }
  | { t: 'reward'; reward: RewardInfo }
  | { t: 'tourney'; tourney: TourneyView }
  | { t: 'pong'; at: number; now: number }
  | { t: 'kicked'; reason: string };

export interface PublicConfig { name: string; turnMs: number; bidMs: number; adRewardsLeft: number }

export interface Me {
  id: string;
  name: string;
  coins: number;
  rp: number;
  xp: number;
  avatar: number;
  equip: Record<Kind, string>;
  owned: string[];
  stats: Stats;
  achievements: string[];
  streak: number;
  dailyReady: boolean;
  missions: MissionView[];
  titles: string[];
  title: string;
  adRewardsLeft: number;
  isGuest: boolean;
  activeTableId: string | null;
}

export interface MissionView { id: string; text: string; target: number; progress: number; reward: number; claimed: boolean }

export interface SeatView {
  seat: number;
  name: string;
  avatar: number;
  frame: string;
  rp: number;
  level: number;
  title: string;
  bot: boolean;
  away: boolean;
  connected: boolean;
}

export type TableKind = 'public' | 'private' | 'tourney' | 'solo';

export interface TableEvent { k: string; seat?: number; [x: string]: unknown }

export interface TableView {
  id: string;
  seq: number;
  kind: TableKind;
  game: GameId;
  title: string;
  entry: number;
  tableId: string; // tier id for public tables
  code?: string; // private table join code
  host?: number; // seat of the private table host
  started: boolean;
  over: boolean;
  seats: (SeatView | null)[];
  you: number;
  turn: number; // -1 while nobody acts
  turnEndsAt: number;
  turnMs: number;
  /** the game's own view for this seat (see shared/src/games/<game>.ts); null before the start */
  g: any;
  ev: TableEvent;
  result: MatchResult | null;
  tourney?: { id: string; stage: string; kind: TourneyKind };
  /** sha256 of the secret random key shown at the start; the key itself is revealed at the end */
  fair: { commit: string; key?: string };
  /** Callbreak: new cards may be asked for when every other seat is a computer player */
  canRedeal: boolean;
  /** the table rests so everyone can look: it goes on when all who are asked have tapped, or by itself at `endsAt` (0: only on a tap) */
  rest?: { gate: boolean; endsAt: number; ms: number; done: number[]; need: number[] } | null;
  now: number;
}

export interface MatchResult {
  order: number[]; // seats best first
  coins: number[]; // coins paid out per seat
  rp: number[];
  xp: number[];
  canDouble: boolean;
  winners?: number[];
  stacks?: number[];
  won?: boolean;
  score?: number;
}

export interface QueueState { game: GameId; tableId: string; since: number; botsAt: number; waiting: number; seats: number }

export interface RewardInfo { title: string; coins?: number; items?: string[]; text?: string }

export interface ShopState { owned: string[]; coins: number }

export interface LeaderRow { rank: number; name: string; rp: number; wins: number; avatar: number; frame: string; title: string; me?: boolean }

export interface TourneyView {
  id: string;
  kind: TourneyKind;
  title: string;
  status: 'upcoming' | 'open' | 'running' | 'done' | 'cancelled';
  opensAt: number;
  startsAt: number;
  entry: number;
  minTier: string;
  maxPlayers: number;
  registered: number;
  pool: number;
  youRegistered: boolean;
  youEligible: boolean;
  whyNot?: string;
  stage?: string;
  stages?: { name: string; players: number; tables: number }[];
  winners?: { place: number; name: string; prize: number }[];
  /** yearly: hidden until the admin reveals it */
  specialPrize?: string;
  blurb: string;
}
