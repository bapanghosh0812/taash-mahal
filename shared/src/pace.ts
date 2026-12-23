import type { GameEvent, GameId, Rng } from './games/types';

/**
 * One clock for every table. The browser host and the server both take their waiting times from
 * here, so a table feels the same in practice, in a coin game and in a cup.
 *
 * A computer player waits until the last thing has landed and could be read, then thinks for a
 * moment. The numbers are milliseconds at normal speed.
 */
export type Speed = 'step' | 'easy' | 'normal' | 'fast';
export const SPEEDS: Speed[] = ['step', 'easy', 'normal', 'fast'];
/** how much longer than normal everything takes; 'step' waits for a tap as well */
export const RATE: Record<Speed, number> = { step: 1.3, easy: 1.35, normal: 1, fast: .5 };
export const asSpeed = (x: unknown): Speed => (SPEEDS.includes(x as Speed) ? (x as Speed) : 'easy');

/** how long one thing needs to be seen and understood, by game and by what happened */
const SEEN: Record<GameId, Record<string, number>> = {
  callbreak: { bid: 1000, play: 1000, trick: 700 },
  twentynine: { bid: 1000, pass: 900, play: 1000, trick: 700, trump: 1500, reveal: 2100, pair: 2100, single: 2100, double: 2000, redouble: 2000 },
  rummy: { draw: 850, discard: 1250, drop: 1800, declare: 1800 },
  teenpatti: { see: 1000, chaal: 1200, raise: 1500, pack: 1200, ask: 1500, refuse: 1700, show: 1500 },
  poker: { fold: 1000, check: 900, call: 1100, bet: 1300, raise: 1500, allin: 2000, board: 1500 },
  ludo: { roll: 1150, move: 500, turn: 250 },
  rangoli: { play: 1100, draw: 950, pass: 800 },
  solitaire: {},
};

export function seenMs(game: GameId, ev: GameEvent | null): number {
  if (!ev) return 300;
  let ms = SEEN[game][ev.k] ?? 350;
  // a token walks one square at a time, and an action card needs a second look
  if (game === 'ludo' && ev.k === 'move') { ms += 170 * Math.max(1, Number(ev.to ?? 1) - Math.max(0, Number(ev.from ?? 0))); if (Array.isArray(ev.captured) && ev.captured.length) ms += 900; if (ev.home) ms += 500; }
  if (game === 'rangoli' && ev.k === 'play' && (ev.penalty || ev.skipped !== undefined || ev.reversed || ev.lastCard)) ms += 1100;
  return ms;
}

/** the wait before a computer player acts */
export function thinkMs(game: GameId, last: GameEvent | null, rng: Rng): number {
  return seenMs(game, last) + (game === 'ludo' ? 150 + rng.int(250) : 350 + rng.int(550));
}

/** With other real people at the table a finished round still goes on by itself after this long. */
export const GATE_MS = 14_000;
/** One person against computer players: nobody is kept waiting, so the round rests until they tap (or walk away). */
export const GATE_SOLO_MS = 120_000;
