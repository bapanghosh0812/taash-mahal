import { signal } from '@preact/signals';
import type { Me, PublicConfig, QueueState, RewardInfo, TableView } from '../../shared/src/protocol';
import { GAMES } from '../../shared/src/games';
import type { GameId } from '../../shared/src/games/types';
import type { Speed } from '../../shared/src/pace';
import { FIRST_GAME } from './portal';

export type Screen = 'lobby' | 'game' | 'shop' | 'tourneys' | 'missions' | 'trophies' | 'leaders' | 'profile' | 'private' | 'rules' | 'settings';

export const conn = signal<'connecting' | 'online' | 'offline' | 'kicked'>('connecting');
export const kickedReason = signal('');
export const me = signal<Me | null>(null);
export const config = signal<PublicConfig | null>(null);
export const queue = signal<QueueState | null>(null);
export const screen = signal<Screen>('lobby');
export const rewards = signal<RewardInfo[]>([]);
/** the game whose table choice sheet is open in the lobby */
export const pickGame = signal<GameId | null>(null);
/** the last game the player chose, for quick play */
export const lastGame = signal<GameId>((() => { try { const g = localStorage.getItem('tm_last_game') as GameId; return g in GAMES ? g : FIRST_GAME; } catch { return FIRST_GAME; } })());
export function setLastGame(g: GameId) { lastGame.value = g; try { localStorage.setItem('tm_last_game', g); } catch { /* private mode */ } }

/** Table updates arrive here; the game screen plays them one by one with animations. */
export const tableInbox = signal<TableView[]>([]);
export const tableGone = signal(0);
export let latestTable: TableView | null = null;
export const setLatestTable = (t: TableView | null) => { latestTable = t; };

export interface Toast { id: number; text: string; kind: 'info' | 'good' | 'bad' }
export const toasts = signal<Toast[]>([]);
let toastId = 1;
export function toast(text: string, kind: Toast['kind'] = 'info', ms = 3200): void {
  const t = { id: toastId++, text, kind };
  toasts.value = [...toasts.value.slice(-3), t];
  setTimeout(() => { toasts.value = toasts.value.filter((x) => x.id !== t.id); }, ms);
}

/** Server clock minus local clock, for turn timers. */
export let clockSkew = 0;
export const setSkew = (s: number) => { clockSkew = s; };
export const serverNow = () => Date.now() + clockSkew;

export interface Settings { sound: boolean; music: boolean; oneTap: boolean; reduceMotion: boolean; quality: 'auto' | 'high' | 'mid' | 'low'; speed: Speed; learned: GameId[]; help: boolean; cards: 'soft' | 'bright' | 'dark' }
const saved = (() => { try { return JSON.parse(localStorage.getItem('tm_settings') || '{}'); } catch { return {}; } })();
export const settings = signal<Settings>({ sound: true, music: true, quality: 'auto', oneTap: matchMedia('(pointer: fine)').matches, reduceMotion: false, speed: 'easy', learned: [], help: true, cards: 'soft', ...saved });
export function saveSettings(s: Partial<Settings>): void {
  settings.value = { ...settings.value, ...s };
  try { localStorage.setItem('tm_settings', JSON.stringify(settings.value)); } catch { /* private mode */ }
}
