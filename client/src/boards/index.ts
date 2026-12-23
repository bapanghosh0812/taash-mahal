import type { GameId } from '../../../shared/src/games/types';
import type { BoardDef } from './types';
import { callbreakBoard } from './callbreak';
import { rummyBoard } from './rummy';
import { teenpattiBoard } from './teenpatti';
import { pokerBoard } from './poker';
import { twentynineBoard } from './twentynine';
import { ludoBoard } from './ludo';
import { rangoliBoard } from './rangoli';
import { solitaireBoard } from './solitaire';

export const BOARDS: Record<GameId, BoardDef> = {
  callbreak: callbreakBoard,
  rummy: rummyBoard,
  teenpatti: teenpattiBoard,
  poker: pokerBoard,
  twentynine: twentynineBoard,
  ludo: ludoBoard,
  rangoli: rangoliBoard,
  solitaire: solitaireBoard,
};
