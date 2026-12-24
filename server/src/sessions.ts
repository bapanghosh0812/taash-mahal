import type { WebSocket } from 'ws';
import type { Device } from './count';
import type { Player } from './players';
import type { ServerMsg } from '../../shared/src/protocol';

export interface Session {
  id: number;
  ws: WebSocket;
  ip: string;
  player: Player;
  tableId: string | null;
  queue: string | null;
  platform: string;
  device: Device;
  /** what count.ts keeps for a visit to the game's own page */
  count?: { visit: number | null; credit: number; at: number };
  send(msg: ServerMsg): void;
}

const byPlayer = new Map<string, Session>();

export const sessionOf = (playerId: string | null | undefined): Session | undefined => (playerId ? byPlayer.get(playerId) : undefined);
export const allSessions = () => byPlayer.values();
export const onlineCount = () => byPlayer.size;

/** Registers a session; returns the older session of the same player, if any, so it can be closed. */
export function registerSession(s: Session): Session | undefined {
  const old = byPlayer.get(s.player.id);
  byPlayer.set(s.player.id, s);
  return old && old !== s ? old : undefined;
}

export function unregisterSession(s: Session): void {
  if (byPlayer.get(s.player.id) === s) byPlayer.delete(s.player.id);
}
