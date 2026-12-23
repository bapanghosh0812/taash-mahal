import { callbreak } from './callbreak';
import { rummy } from './rummy';
import { teenpatti } from './teenpatti';
import { poker } from './poker';
import { twentynine } from './twentynine';
import { ludo } from './ludo';
import { rangoli } from './rangoli';
import { solitaire } from './solitaire';
import type { GameId, GameModule, GameOpts } from './types';

export const GAMES: Record<GameId, GameModule> = { callbreak, rummy, teenpatti, poker, twentynine, ludo, rangoli, solitaire };

/** Lobby facts for each game. */
export interface GameInfo {
  id: GameId;
  name: string;
  tagline: string;
  /** seats used for public tables */
  seats: number;
  /** accent colours for the game's lobby card */
  hue: [string, string];
  /** public tables use coin entries; solitaire is free with a reward for a win */
  coins: boolean;
  /** can be used for a tournament (4-seat placement games) */
  tourney: boolean;
}

export const GAME_INFO: GameInfo[] = [
  { id: 'callbreak', name: 'Callbreak', tagline: 'Call your tricks, cut with spades', seats: 4, hue: ['#6b1f7d', '#2a0b3a'], coins: true, tourney: true },
  { id: 'rummy', name: 'Rummy', tagline: '13 cards: make sequences and sets', seats: 4, hue: ['#0d6b52', '#06372c'], coins: true, tourney: true },
  { id: 'teenpatti', name: 'Teen Patti', tagline: 'Three cards, blind or seen', seats: 5, hue: ['#9b1530', '#4a0614'], coins: true, tourney: false },
  { id: 'poker', name: "Hold'em Poker", tagline: 'Two cards, five on the board', seats: 5, hue: ['#1d4fa3', '#0a1f4d'], coins: true, tourney: false },
  { id: 'twentynine', name: '29', tagline: 'Partner game: bid, hide trump, win points', seats: 4, hue: ['#d9660f', '#7a2e00'], coins: true, tourney: false },
  { id: 'ludo', name: 'Ludo', tagline: 'Roll, race and capture', seats: 4, hue: ['#0b7f8f', '#03323f'], coins: true, tourney: true },
  { id: 'rangoli', name: 'Rangoli', tagline: 'Match colours, empty your hand first', seats: 4, hue: ['#c45a86', '#5a1e3a'], coins: true, tourney: true },
  { id: 'solitaire', name: 'Solitaire', tagline: 'Classic Klondike, just you', seats: 1, hue: ['#2a6e4f', '#123a29'], coins: false, tourney: false },
];

export const gameInfo = (id: GameId): GameInfo => GAME_INFO.find((g) => g.id === id)!;

/** Known ways of playing the same game, offered on private tables and in practice. The first is the usual one. */
export interface Variant { id: string; name: string; note: string; opts: Partial<GameOpts> }
export const VARIANTS: Partial<Record<GameId, Variant[]>> = {
  callbreak: [
    { id: 'r5', name: '5 rounds', note: 'The usual match', opts: { rounds: 5 } },
    { id: 'r3', name: '3 rounds', note: 'A quick one', opts: { rounds: 3 } },
    { id: 'r7', name: '7 rounds', note: 'A long evening', opts: { rounds: 7 } },
  ],
  rummy: [
    { id: 'points', name: 'Points', note: 'One deal, lowest points win', opts: { variant: 'points' } },
    { id: 'pool101', name: 'Pool 101', note: 'Cross 101 points and you are out', opts: { variant: 'pool101' } },
    { id: 'pool201', name: 'Pool 201', note: 'The long pool, drops cost 25 and 50', opts: { variant: 'pool201' } },
    { id: 'deals2', name: '2 deals', note: 'Most chips after two deals', opts: { variant: 'deals2' } },
    { id: 'deals3', name: '3 deals', note: 'Most chips after three deals', opts: { variant: 'deals3' } },
  ],
  teenpatti: [
    { id: 'classic', name: 'Classic', note: 'Trail beats everything', opts: { variant: 'classic' } },
    { id: 'muflis', name: 'Muflis', note: 'The lowest hand wins', opts: { variant: 'muflis' } },
    { id: 'ak47', name: 'AK47', note: 'Every A, K, 4 and 7 is a joker', opts: { variant: 'ak47' } },
    { id: 'joker', name: 'Joker', note: 'One rank is wild, new in every hand', opts: { variant: 'joker' } },
  ],
  poker: [
    { id: 'normal', name: 'Classic', note: 'The blinds stay the same', opts: {} },
    { id: 'turbo', name: 'Turbo', note: 'The blinds double every 2 hands', opts: { variant: 'turbo' } },
    { id: 'deep', name: 'Big stacks', note: 'Everyone starts with double chips', opts: { variant: 'deep' } },
  ],
  twentynine: [
    { id: 'six', name: 'To 6', note: 'The usual match, first team to 6', opts: {} },
    { id: 'three', name: 'To 3', note: 'A quick match, first team to 3', opts: { variant: 'three' } },
  ],
  ludo: [
    { id: 'classic', name: 'Classic', note: 'All four tokens home', opts: { variant: 'classic' } },
    { id: 'jaldi', name: 'Quick', note: 'One token starts out, two home wins', opts: { variant: 'jaldi' } },
    { id: 'shaant', name: 'Peaceful', note: 'Nobody can be sent home', opts: { variant: 'shaant' } },
  ],
  rangoli: [
    { id: 'classic', name: 'Classic', note: '7 cards each', opts: { variant: 'classic' } },
    { id: 'jhatpat', name: 'Jhatpat', note: '5 cards each, over quickly', opts: { variant: 'jhatpat' } },
    { id: 'dher', name: 'Pile up', note: 'Answer +2 with +2, the next one takes them all', opts: { variant: 'dher' } },
    { id: 'uthao', name: 'Keep drawing', note: 'Draw until a card fits', opts: { variant: 'uthao' } },
  ],
};
/** Options of a variant, or none when the game or the id is not known. */
export const variantOpts = (id: GameId, v: unknown): Partial<GameOpts> => VARIANTS[id]?.find((x) => x.id === v)?.opts ?? {};

/** Game options for a public table with a given entry. Chip games buy in with the entry. */
export function optsFor(id: GameId, entry: number, seats: number): GameOpts {
  if (id === 'teenpatti') return { players: seats, buyIn: entry, boot: Math.max(1, Math.round(entry / 100)) };
  if (id === 'poker') return { players: seats, buyIn: entry, boot: Math.max(2, Math.round(entry / 50)) };
  return { players: seats };
}

/** Solitaire pays coins for a real (server-checked) win, a few times a day. */
export const SOLITAIRE_REWARD = { draw1: 150, draw3: 300, perDay: 10 };

export type { GameId, GameModule } from './types';
