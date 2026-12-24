import type { ComponentChildren, FunctionComponent } from 'preact';
import type { TableView } from '../../../shared/src/protocol';
import type { Stage } from '../three/stage';
import type { Geo } from './three';
import type { Advice, Story } from './say';

/**
 * How a game draws itself inside the shared table screen (screens/Table.tsx).
 *
 * The shell draws the 3D place, the table, the seated players with their name plates and timers,
 * the top bar, emotes, the result screen and the fair-play proof. A board draws only the game:
 *  - Scene: puts cards, chips and tokens on the 3D table with usePieces([...]) and returns any
 *    HTML that floats over the scene (labels pinned to points with <Pin>, panels).
 *  - Dock: the buttons above your hand.
 *
 * Movement is automatic: every piece has a stable key `k`. When a piece with the same key is
 * somewhere else in the next view it travels there; a new one flies in from its `from`; one that
 * is gone leaves to its `exit`.
 */
export interface BoardProps {
  t: TableView;
  /** sends the player's move; a refused move shows its reason as a toast */
  act: (a: unknown) => void;
  /** it is this player's turn and the game is waiting for them */
  myTurn: boolean;
  /** sizes and places on the table for this screen */
  geo: Geo;
  /** relative position of a seat: 0 is you (bottom), then clockwise */
  rel: (seat: number) => number;
  /** equipped cosmetics */
  back: string;
  face: string;
}

export interface BoardDef {
  Scene: FunctionComponent<BoardProps>;
  Dock: FunctionComponent<BoardProps>;
  /** a short line under a seat's name: bid and tricks, chips, cards left, points */
  seatNote?: (t: TableView, seat: number, short?: boolean) => ComponentChildren;
  /** out of this hand (packed, folded): their name goes quiet on a phone */
  isOut?: (t: TableView, seat: number) => boolean;
  /** what the players round the table do about this event: throw a card, cheer, look */
  react?: (t: TableView, prev: TableView | null, s: Stage, rel: (seat: number) => number) => void;
  /** what to do now, shown above the dock when it is your turn */
  hint?: (t: TableView) => ComponentChildren;
  /** score sheet, opened from the top bar */
  Score?: FunctionComponent<{ t: TableView }>;
  /** a sound for this event (cards, chips, dice) */
  sound?: (t: TableView) => void;
  /**
   * What just happened in this view, in plain words: who did what, and when something was won, why
   * and what they got. null keeps the last one up (cards being gathered, a clock tick).
   */
  story: (t: TableView, prev: TableView | null) => Story | null;
  /** the computer's idea for the player's move, put in words (practice only; it sees just what the player sees) */
  advise?: (t: TableView, a: any) => Omit<Advice, 'act'> | null;
  /** what the button says that ends a finished round */
  nextLabel?: (t: TableView) => string;
  /**
   * Cards the rules let a player look back at (for example the last trick). Opened from the top bar;
   * `allowed` decides when the button shows.
   */
  review?: { label: () => string; allowed?: (t: TableView) => boolean; Panel: FunctionComponent<{ t: TableView }> };
  /** a line for the result screen about your game (for example "You won 5 of 8 hands") */
  resultLine?: (t: TableView) => string | null;
  /** one player, no seats round the table */
  solo?: boolean;
  /** cards for this game: the player's own deck or the Rangoli deck */
  deck?: 'std' | 'rang';
  rules: () => { title: string; lines: string[] };
}
