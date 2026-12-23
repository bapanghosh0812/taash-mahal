import type { GameId } from '../../../shared/src/games/types';
import type { Khaas } from './core';
import { cbKhaas, tnKhaas } from './tricks';
import { pkKhaas, tpKhaas } from './bets';
import { rmKhaas } from './rummy';
import { luKhaas, rgKhaas } from './race';
import { slKhaas } from './solo';

export const KHAAS: Record<GameId, Khaas> = { callbreak: cbKhaas, twentynine: tnKhaas, teenpatti: tpKhaas, poker: pkKhaas, rummy: rmKhaas, ludo: luKhaas, rangoli: rgKhaas, solitaire: slKhaas };
