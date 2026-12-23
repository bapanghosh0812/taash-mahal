/**
 * The contract every game follows. The server runs any game through these functions, so tables,
 * matchmaking, coins, ranks, missions and tournaments work the same for all of them.
 *
 * Fairness rules for every game module:
 *  - All randomness comes from the `rng` passed in (the server gives a secure one).
 *  - `view(s, seat)` returns ONLY what that seat may know (its own hidden cards, public info).
 *  - `bot(view, rng)` decides from that view alone, so a computer player can never peek.
 *  - `act` checks every action fully and returns an error string for anything not allowed.
 */

export type GameId = 'callbreak' | 'rummy' | 'teenpatti' | 'poker' | 'twentynine' | 'ludo' | 'rangoli' | 'solitaire';

export interface Rng {
  /** uniform integer in [0, n) */
  int(n: number): number;
}

/** No luck at all: used when the game gives advice, so the same table always gets the same answer. */
export const STEADY: Rng = { int: (n) => n >> 1 };

/** What the server should do next. */
export type Step =
  | { t: 'turn'; seat: number; ms: number } // wait for this seat; on timeout the server plays bot(view) for it
  /**
   * Let players watch what happened, then call advance(). `look`: something was won or shown, so a
   * player may ask to stay until they tap. `gate`: a round is over and its result stays up until
   * everyone at the table has tapped to go on (hosts put a limit on it when real people wait).
   */
  | { t: 'pause'; ms: number; look?: boolean; gate?: boolean }
  | { t: 'over' };

/** Something that just happened, sent with the next views so the client can animate it. */
export interface GameEvent {
  k: string;
  seat?: number;
  [x: string]: unknown;
}

export interface GameOpts {
  /** number of seats at the table (bots fill empty ones) */
  players: number;
  /** rounds / deals / hands for games that have them; each module has a default */
  rounds?: number;
  /** chip games: starting chips per seat and the forced bet (boot or big blind) */
  buyIn?: number;
  boot?: number;
  /** solitaire: 1 or 3 cards drawn at a time */
  drawCount?: 1 | 3;
  /** a known way of playing the same game (see VARIANTS) */
  variant?: string;
}

export interface GameResult {
  /** seats, best first; seats that tie keep a stable order */
  order: number[];
  /** chip games: chips each seat ends with */
  stacks?: number[];
  /** team games: the winning seats (they share first place) */
  winners?: number[];
  /** solitaire */
  won?: boolean;
  score?: number;
}

export type PayoutKind = 'placement' | 'team' | 'chips' | 'solo';

export interface GameModule<S = any, A = any, V = any> {
  id: GameId;
  name: string;
  /** seats a table of this game can have; the first value is the default */
  seatOptions: number[];
  payout: PayoutKind;
  /** a typical match length, for the lobby */
  minutes: number;
  init(opts: GameOpts, rng: Rng): S;
  step(s: S): Step;
  act(s: S, seat: number, a: A, rng: Rng): string | GameEvent;
  advance(s: S, rng: Rng): GameEvent;
  view(s: S, seat: number): V;
  bot(v: V, rng: Rng): A;
  result(s: S): GameResult;
}

export const mathRng: Rng = { int: (n) => Math.floor(Math.random() * n) };

/** Fisher-Yates with the given rng. */
export function shuffled<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Seeded rng for tests and simulations. */
export function seededRng(seed: number): Rng {
  let s = seed | 0;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { int: (n) => Math.floor(next() * n) };
}

/**
 * Runs a full game with bots in every seat. Used by tests of every module.
 * Throws if a bot makes an illegal move or the game does not end.
 */
export function simulate<S, A, V>(mod: GameModule<S, A, V>, opts: GameOpts, rng: Rng, maxSteps = 20_000): { s: S; result: GameResult; steps: number } {
  const s = mod.init(opts, rng);
  for (let i = 0; i < maxSteps; i++) {
    const st = mod.step(s);
    if (st.t === 'over') return { s, result: mod.result(s), steps: i };
    if (st.t === 'pause') { mod.advance(s, rng); continue; }
    const a = mod.bot(mod.view(s, st.seat), rng);
    const r = mod.act(s, st.seat, a, rng);
    if (typeof r === 'string') throw new Error(`${mod.id}: bot at seat ${st.seat} made an illegal move (${r}): ${JSON.stringify(a)}`);
  }
  throw new Error(`${mod.id}: game did not end in ${maxSteps} steps`);
}
