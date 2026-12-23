import type { GameModule } from './types';

/**
 * Ludo for 4 seats (or 2 seats sitting opposite: seats 0 and 2).
 * Seats are colours in order: 0 red, 1 green, 2 yellow, 3 blue.
 *
 * Token progress: -1 = in base, 0..50 = on the shared track counted from the seat's own start square,
 * 51..56 = the seat's home lane (56 = finished, in the centre).
 */

// ---------- board geometry (15x15 grid, [col, row], row 0 at the top) ----------

function buildTrack(): [number, number][] {
  const loop: [number, number][] = [];
  for (let c = 0; c <= 5; c++) loop.push([c, 6]); // left arm, upper row, going right
  for (let r = 5; r >= 0; r--) loop.push([6, r]); // top arm, left column, going up
  loop.push([7, 0]);
  for (let r = 0; r <= 5; r++) loop.push([8, r]); // top arm, right column, going down
  for (let c = 9; c <= 14; c++) loop.push([c, 6]); // right arm, upper row, going right
  loop.push([14, 7]);
  for (let c = 14; c >= 9; c--) loop.push([c, 8]); // right arm, lower row, going left
  for (let r = 9; r <= 14; r++) loop.push([8, r]); // bottom arm, right column, going down
  loop.push([7, 14]);
  for (let r = 14; r >= 9; r--) loop.push([6, r]); // bottom arm, left column, going up
  for (let c = 5; c >= 0; c--) loop.push([c, 8]); // left arm, lower row, going left
  loop.push([0, 7]);
  // start at red's start square (1, 6)
  return [...loop.slice(1), loop[0]];
}

/** The 52 shared squares, clockwise, TRACK[0] = red's start square. */
export const TRACK: [number, number][] = buildTrack();

/** Track index where each seat's tokens enter (red, green, yellow, blue). */
export const START_INDEX: number[] = [0, 13, 26, 39];

/** Safe track indexes: the four start squares and the four star squares 8 after each start. */
export const SAFE: number[] = [0, 8, 13, 21, 26, 34, 39, 47];

/** Home lanes in seat order: 6 squares each (progress 51..56); the last one sits in the centre home area. */
export const HOME_LANES: [number, number][][] = [
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
];

/** Base spots: 4 per seat (red top-left, green top-right, yellow bottom-right, blue bottom-left). */
export const BASES: [number, number][][] = [
  [[1, 1], [4, 1], [1, 4], [4, 4]],
  [[10, 1], [13, 1], [10, 4], [13, 4]],
  [[10, 10], [13, 10], [10, 13], [13, 13]],
  [[1, 10], [4, 10], [1, 13], [4, 13]],
];

export const COLOURS = ['red', 'green', 'yellow', 'blue'] as const;

export const LAST_TRACK = 50;
export const FINISH = 56;

/** Track index (0..51) of a token, or -1 when it is in base or in its home lane. */
export function trackIndex(seat: number, progress: number): number {
  if (progress < 0 || progress > LAST_TRACK) return -1;
  return (START_INDEX[seat] + progress) % 52;
}

/** Grid square [col, row] for a token at this progress (its base spot when -1). */
export function squareOf(seat: number, progress: number, token: number): [number, number] {
  if (progress < 0) return BASES[seat][token & 3];
  if (progress <= LAST_TRACK) return TRACK[trackIndex(seat, progress)];
  return HOME_LANES[seat][Math.min(progress, FINISH) - 51];
}

export const isSafe = (idx: number) => SAFE.includes(idx);

// ---------- types ----------

export type LudoAction = { t: 'roll' } | { t: 'move'; token: number };

export interface LudoMove {
  token: number;
  from: number;
  to: number;
  /** opponent tokens this move would send home */
  captures: { seat: number; token: number }[];
}

export type LudoEvent =
  | { k: 'roll'; seat: number; dice: number; movable: number[]; pass: boolean; lost: boolean }
  | {
      k: 'move'; seat: number; token: number; from: number; to: number;
      captured: { seat: number; token: number; from: number }[];
      home: boolean; extra: boolean; seatDone: boolean;
    };

export interface LudoState {
  active: boolean[];
  /** tokens[seat][token] = progress */
  tokens: number[][];
  turn: number;
  phase: 'roll' | 'move';
  dice: number | null;
  /** sixes rolled in a row this turn */
  sixes: number;
  finished: number[];
  /** completed turns (hand-overs) */
  turns: number;
  maxTurns: number;
  pause: 'deal' | 'pass' | 'capture' | 'end' | null;
  last: LudoEvent | null;
  over: boolean;
  /** tokens a seat must bring home to finish (4; quick games 2) */
  goal: number;
  /** a peaceful game: nobody is sent home */
  noCut: boolean;
  variant: LudoVariant;
}

/** classic; jaldi: one token starts out and two home win; shaant: no captures */
export type LudoVariant = 'classic' | 'jaldi' | 'shaant';
export const LUDO_VARIANTS: LudoVariant[] = ['classic', 'jaldi', 'shaant'];

export interface LudoView {
  game: 'ludo';
  seat: number;
  active: boolean[];
  /** every seat's token progress (public) */
  tokens: number[][];
  turn: number;
  phase: 'roll' | 'move';
  /** last dice value (null before the first roll) */
  dice: number | null;
  sixes: number;
  /** tokens this seat may move right now (empty unless it is this seat's move) */
  movable: number[];
  /** the moves behind `movable`, with destination and captures */
  moves: LudoMove[];
  /** true when this seat should roll now */
  canRoll: boolean;
  finished: number[];
  last: LudoEvent | null;
  turns: number;
  maxTurns: number;
  over: boolean;
  goal: number;
  noCut: boolean;
  variant: LudoVariant;
}

// ---------- rules ----------

export const TURN_MS = 30_000;
const MAX_TURNS = 600;

function canMove(p: number, dice: number): boolean {
  if (p < 0) return dice === 6;
  if (p >= FINISH) return false;
  return p + dice <= FINISH;
}

function dest(p: number, dice: number): number {
  return p < 0 ? 0 : p + dice;
}

/** Opponent tokens a token of `seat` landing on progress `to` would capture. */
function capturesAt(tokens: number[][], active: boolean[], seat: number, to: number, noCut = false): { seat: number; token: number }[] {
  if (noCut) return [];
  const idx = trackIndex(seat, to);
  if (idx < 0 || isSafe(idx)) return [];
  const out: { seat: number; token: number }[] = [];
  for (let o = 0; o < 4; o++) {
    if (o === seat || !active[o]) continue;
    const here: number[] = [];
    tokens[o].forEach((p, t) => { if (trackIndex(o, p) === idx) here.push(t); });
    if (here.length === 1) out.push({ seat: o, token: here[0] }); // two or more = a block, cannot be captured
  }
  return out;
}

export function legalMoves(tokens: number[][], active: boolean[], seat: number, dice: number, noCut = false): LudoMove[] {
  const out: LudoMove[] = [];
  tokens[seat].forEach((p, t) => {
    if (!canMove(p, dice)) return;
    const to = dest(p, dice);
    out.push({ token: t, from: p, to, captures: capturesAt(tokens, active, seat, to, noCut) });
  });
  return out;
}

function seatDone(s: LudoState, seat: number) {
  return s.tokens[seat].filter((p) => p >= FINISH).length >= s.goal;
}

function playing(s: LudoState): number[] {
  return [0, 1, 2, 3].filter((x) => s.active[x] && !s.finished.includes(x));
}

/** total progress, for ordering unfinished seats (base = 0) */
export function totalProgress(tokens: number[]): number {
  return tokens.reduce((a, p) => a + p + 1, 0);
}

function checkEnd(s: LudoState): boolean {
  if (playing(s).length <= 1 || s.turns >= s.maxTurns) {
    s.over = true;
    s.pause = 'end';
    return true;
  }
  return false;
}

function nextTurn(s: LudoState) {
  s.turns += 1;
  s.sixes = 0;
  s.phase = 'roll';
  if (checkEnd(s)) return;
  for (let i = 1; i <= 4; i++) {
    const n = (s.turn + i) % 4;
    if (s.active[n] && !s.finished.includes(n)) { s.turn = n; return; }
  }
}

export const ludo: GameModule<LudoState, LudoAction, LudoView> = {
  id: 'ludo',
  name: 'Ludo',
  seatOptions: [4, 2],
  payout: 'placement',
  minutes: 10,

  init(opts, rng) {
    const active = opts.players === 2 ? [true, false, true, false] : [true, true, true, true];
    const seats = [0, 1, 2, 3].filter((x) => active[x]);
    const variant: LudoVariant = LUDO_VARIANTS.includes(opts.variant as LudoVariant) ? (opts.variant as LudoVariant) : 'classic';
    return {
      goal: variant === 'jaldi' ? 2 : 4, noCut: variant === 'shaant', variant,
      active,
      tokens: [0, 1, 2, 3].map(() => [variant === 'jaldi' ? 0 : -1, -1, -1, -1]),
      turn: seats[rng.int(seats.length)],
      phase: 'roll',
      dice: null,
      sixes: 0,
      finished: [],
      turns: 0,
      maxTurns: MAX_TURNS,
      pause: 'deal',
      last: null,
      over: false,
    };
  },

  step(s) {
    if (s.pause === 'deal') return { t: 'pause', ms: 1800 };
    if (s.pause === 'pass') return { t: 'pause', ms: 1900 };
    if (s.pause === 'capture') return { t: 'pause', ms: 1900 + (s.last?.k === 'move' ? 170 * Math.max(1, s.last.to - Math.max(0, s.last.from)) : 0), look: true };
    if (s.pause === 'end') return { t: 'pause', ms: 3500 };
    if (s.over) return { t: 'over' };
    return { t: 'turn', seat: s.turn, ms: TURN_MS };
  },

  act(s, seat, a, rng) {
    if (s.over) return 'The game is over';
    if (s.pause) return 'wait';
    if (seat < 0 || seat > 3 || !s.active[seat]) return 'You are not playing';
    if (seat !== s.turn) return 'Not your turn';
    if (a?.t === 'roll') {
      if (s.phase !== 'roll') return 'Move a token first';
      const dice = 1 + rng.int(6);
      s.dice = dice;
      s.sixes = dice === 6 ? s.sixes + 1 : 0;
      if (s.sixes >= 3) {
        const ev: LudoEvent = { k: 'roll', seat, dice, movable: [], pass: true, lost: true };
        s.last = ev;
        s.pause = 'pass';
        return ev;
      }
      const moves = legalMoves(s.tokens, s.active, seat, dice, s.noCut);
      const ev: LudoEvent = { k: 'roll', seat, dice, movable: moves.map((m) => m.token), pass: moves.length === 0, lost: false };
      s.last = ev;
      if (moves.length === 0) s.pause = 'pass';
      else s.phase = 'move';
      return ev;
    }
    if (a?.t === 'move') {
      if (s.phase !== 'move' || s.dice === null) return 'Roll the dice first';
      const token = a.token;
      if (!Number.isInteger(token) || token < 0 || token > 3) return 'No such token';
      const m = legalMoves(s.tokens, s.active, seat, s.dice, s.noCut).find((x) => x.token === token);
      if (!m) return 'That token cannot move with this roll';
      s.tokens[seat][token] = m.to;
      const captured = m.captures.map((c) => ({ ...c, from: s.tokens[c.seat][c.token] }));
      for (const c of m.captures) s.tokens[c.seat][c.token] = -1;
      const home = m.to === FINISH;
      let done = false;
      if (home && seatDone(s, seat)) {
        s.finished.push(seat);
        done = true;
      }
      const extra = !done && (s.dice === 6 || captured.length > 0 || home);
      const ev: LudoEvent = { k: 'move', seat, token, from: m.from, to: m.to, captured, home, extra, seatDone: done };
      s.last = ev;
      if (done && checkEnd(s)) return ev;
      if (extra) {
        s.phase = 'roll';
        if (s.dice !== 6) s.sixes = 0;
      } else {
        nextTurn(s);
      }
      if (captured.length > 0 && !s.pause) s.pause = 'capture';
      return ev;
    }
    return 'bad action';
  },

  advance(s) {
    const p = s.pause;
    s.pause = null;
    if (p === 'pass') {
      nextTurn(s);
      return { k: 'turn', seat: s.turn };
    }
    if (p === 'end') return { k: 'end' };
    if (p === 'deal') return { k: 'turn', seat: s.turn };
    return { k: 'sync' };
  },

  view(s, seat) {
    const mine = seat >= 0 && seat === s.turn && !s.pause && !s.over && s.active[seat];
    const moves = mine && s.phase === 'move' && s.dice !== null ? legalMoves(s.tokens, s.active, seat, s.dice, s.noCut) : [];
    return {
      game: 'ludo',
      seat,
      active: [...s.active],
      tokens: s.tokens.map((t) => [...t]),
      turn: s.turn,
      phase: s.phase,
      dice: s.dice,
      sixes: s.sixes,
      movable: moves.map((m) => m.token),
      moves,
      canRoll: mine && s.phase === 'roll',
      finished: [...s.finished],
      last: s.last,
      turns: s.turns,
      maxTurns: s.maxTurns,
      over: s.over,
      goal: s.goal,
      noCut: s.noCut,
      variant: s.variant,
    };
  },

  bot(v, rng) {
    if (v.phase === 'roll' || v.moves.length === 0) return { t: 'roll' };
    let best = v.moves[0];
    let bestScore = -Infinity;
    for (const m of v.moves) {
      const sc = scoreMove(v, m) + rng.int(100) / 10_000;
      if (sc > bestScore) { bestScore = sc; best = m; }
    }
    return { t: 'move', token: best.token };
  },

  result(s) {
    const rest = [0, 1, 2, 3]
      .filter((x) => s.active[x] && !s.finished.includes(x))
      .sort((a, b) => totalProgress(s.tokens[b]) - totalProgress(s.tokens[a]) || a - b);
    const empty = [0, 1, 2, 3].filter((x) => !s.active[x]);
    return { order: [...s.finished, ...rest, ...empty] };
  },
};

// ---------- computer player ----------

/** How many opponent tokens could hit track square `idx` next roll (1..6 behind it, still on the track). */
function threatsTo(v: LudoView, idx: number, ignore?: { seat: number; token: number }[]): number {
  let n = 0;
  for (let o = 0; o < 4; o++) {
    if (o === v.seat || !v.active[o] || v.finished.includes(o)) continue;
    v.tokens[o].forEach((p, t) => {
      if (ignore?.some((c) => c.seat === o && c.token === t)) return;
      if (p < 0) return; // base tokens are handled by nearOpponentStart
      const at = trackIndex(o, p);
      if (at < 0) return;
      const d = (idx - at + 52) % 52;
      if (d >= 1 && d <= 6 && p + d <= LAST_TRACK) n += 1;
    });
  }
  return n;
}

function nearOpponentStart(v: LudoView, idx: number): number {
  let n = 0;
  for (let o = 0; o < 4; o++) {
    if (o === v.seat || !v.active[o] || v.finished.includes(o)) continue;
    if (!v.tokens[o].some((p) => p < 0)) continue;
    const d = (idx - START_INDEX[o] + 52) % 52;
    if (d >= 1 && d <= 6) n += 1;
  }
  return n;
}

function scoreMove(v: LudoView, m: LudoMove): number {
  const me = v.seat;
  const own = v.tokens[me];
  let score = 0;
  score += m.captures.length * 120;
  if (m.to === FINISH) score += 90;
  if (m.from < 0) score += 70;
  if (m.from <= LAST_TRACK && m.to > LAST_TRACK && m.to < FINISH) score += 45; // into the safe home lane

  const fromIdx = trackIndex(me, m.from);
  const toIdx = trackIndex(me, m.to);
  const ownAt = (idx: number, except: number) => own.filter((p, t) => t !== except && trackIndex(me, p) === idx).length;

  // danger where the token stands now (escaping it is good)
  if (fromIdx >= 0 && !isSafe(fromIdx) && ownAt(fromIdx, m.token) === 0) {
    const t = threatsTo(v, fromIdx);
    score += t * 35 + (t > 0 ? m.from * 0.4 : 0);
  }
  // breaking up a block leaves the partner alone
  if (fromIdx >= 0 && !isSafe(fromIdx) && ownAt(fromIdx, m.token) === 1) score -= 12 + threatsTo(v, fromIdx) * 20;

  if (toIdx >= 0) {
    if (isSafe(toIdx)) score += 20;
    else if (ownAt(toIdx, m.token) > 0) score += 18; // forms a block
    else {
      const t = threatsTo(v, toIdx, m.captures);
      score -= t * (30 + m.to * 0.5);
      score -= nearOpponentStart(v, toIdx) * 8;
    }
  }
  // steady progress, preferring tokens that are already far along
  score += (m.to - Math.max(m.from, 0)) * 0.6 + Math.max(m.from, 0) * 0.15;
  return score;
}

