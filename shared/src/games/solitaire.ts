import { fullDeck, isRed, suitOf, type Card } from '../cards';
import { shuffled, type GameEvent, type GameModule, type Rng } from './types';

/**
 * Klondike solitaire, single player, run on the server so a win is real.
 * Draw 1 (default) or draw 3. Windows-style scoring. Any move can be taken back, each for 2 points.
 */

export type SolLoc = { k: 'waste' } | { k: 'tab'; i: number } | { k: 'found'; i: number };

export type SolitaireAction =
  | { t: 'draw' }
  | { t: 'move'; from: SolLoc; to: SolLoc; count?: number }
  | { t: 'auto' }
  | { t: 'undo' }
  | { t: 'resign' };

export interface SolPile { down: Card[]; up: Card[] }

export interface SolitaireState {
  drawCount: 1 | 3;
  tab: SolPile[];
  /** top of stock is the last element */
  stock: Card[];
  /** top of waste is the last element */
  waste: Card[];
  found: Card[][];
  score: number;
  moves: number;
  actions: number;
  recycles: number;
  /** draws (and recycles) since the last card move; lets the bot notice it is stuck */
  drawsSinceMove: number;
  won: boolean;
  resigned: boolean;
  over: boolean;
  pause: 'deal' | 'end' | null;
  last: GameEvent | null;
  /** the table before each move, newest last */
  past: string[];
  undos: number;
}

export interface SolLegalMove { from: SolLoc; to: SolLoc; count: number }

export interface SolitaireView {
  game: 'solitaire';
  seat: number;
  turn: number;
  phase: 'deal' | 'play' | 'over';
  drawCount: 1 | 3;
  /** per pile: `cards` bottom to top with face-down cards as -1; `down` = number of face-down cards */
  tableau: { down: number; cards: number[] }[];
  stock: number;
  /** total cards in the waste */
  wasteCount: number;
  /** up to the top 3 waste cards, bottom to top (last one is playable) */
  waste: Card[];
  /** full foundation piles, Ace first */
  foundations: Card[][];
  score: number;
  moves: number;
  actions: number;
  maxActions: number;
  recycles: number;
  drawsSinceMove: number;
  won: boolean;
  resigned: boolean;
  over: boolean;
  /** every legal card move right now (empty while not this seat's turn) */
  legal: SolLegalMove[];
  can: { draw: boolean; recycle: boolean; auto: boolean; autoFinish: boolean; resign: boolean; undo: boolean };
  undos: number;
  /** the move the built-in solver would make (for the hint button), or null */
  hint: SolitaireAction | null;
  last: GameEvent | null;
}

export const SOL_MAX_ACTIONS = 2000;
const PTS = { wasteToTab: 5, toFound: 10, flip: 5, foundToTab: -15, recycle: -100, undo: -2 };

/** Ace counts low: A=1 .. K=13 */
export const solValue = (c: Card): number => (c % 13 === 12 ? 1 : (c % 13) + 2);

const sameLoc = (a: SolLoc, b: SolLoc) => a.k === b.k && (a.k === 'waste' || (a as { i: number }).i === (b as { i: number }).i);

function validLoc(l: unknown): l is SolLoc {
  if (!l || typeof l !== 'object') return false;
  const o = l as { k?: unknown; i?: unknown };
  if (o.k === 'waste') return true;
  if (o.k === 'tab') return Number.isInteger(o.i) && (o.i as number) >= 0 && (o.i as number) < 7;
  if (o.k === 'found') return Number.isInteger(o.i) && (o.i as number) >= 0 && (o.i as number) < 4;
  return false;
}

/** can card c go onto foundation pile f? */
function fitsFound(pile: Card[], c: Card): boolean {
  if (pile.length === 0) return solValue(c) === 1;
  const top = pile[pile.length - 1];
  return suitOf(top) === suitOf(c) && solValue(c) === solValue(top) + 1;
}

/** can a run whose bottom card is c go onto tableau pile p? */
function fitsTab(p: { down: number; up: Card[] }, c: Card): boolean {
  if (p.up.length === 0) return p.down === 0 && solValue(c) === 13;
  const top = p.up[p.up.length - 1];
  return isRed(top) !== isRed(c) && solValue(c) === solValue(top) - 1;
}

/** the foundation pile a card would go to (its suit's pile, or the first empty one for an Ace), or -1 */
function foundTarget(found: Card[][], c: Card): number {
  for (let i = 0; i < 4; i++) if (found[i].length && fitsFound(found[i], c)) return i;
  if (solValue(c) === 1) return found.findIndex((p) => p.length === 0);
  return -1;
}

/** Shared shape used by both the engine (full state) and the bot (view). */
interface Board {
  tab: { down: number; up: Card[] }[];
  wasteTop: Card | null;
  found: Card[][];
}

function legalMoves(b: Board): SolLegalMove[] {
  const out: SolLegalMove[] = [];
  if (b.wasteTop !== null) {
    const c = b.wasteTop;
    const f = foundTarget(b.found, c);
    if (f >= 0) out.push({ from: { k: 'waste' }, to: { k: 'found', i: f }, count: 1 });
    for (let j = 0; j < 7; j++) if (fitsTab(b.tab[j], c)) out.push({ from: { k: 'waste' }, to: { k: 'tab', i: j }, count: 1 });
  }
  for (let i = 0; i < 7; i++) {
    const up = b.tab[i].up;
    if (!up.length) continue;
    const top = up[up.length - 1];
    const f = foundTarget(b.found, top);
    if (f >= 0) out.push({ from: { k: 'tab', i }, to: { k: 'found', i: f }, count: 1 });
    for (let n = 1; n <= up.length; n++) {
      const base = up[up.length - n];
      for (let j = 0; j < 7; j++) {
        if (j !== i && fitsTab(b.tab[j], base)) out.push({ from: { k: 'tab', i }, to: { k: 'tab', i: j }, count: n });
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    const p = b.found[i];
    if (!p.length) continue;
    const c = p[p.length - 1];
    for (let j = 0; j < 7; j++) if (fitsTab(b.tab[j], c)) out.push({ from: { k: 'found', i }, to: { k: 'tab', i: j }, count: 1 });
  }
  return out;
}

/** safe to put on the foundation: nothing in the tableau could still need it */
function isSafe(found: Card[][], c: Card): boolean {
  const v = solValue(c);
  if (v <= 2) return true;
  const red = isRed(c);
  // opposite-colour foundations must have reached v-1
  let need = 0;
  for (let s = 0; s < 4; s++) {
    const sRed = s === 1 || s === 3;
    if (sRed === red) continue;
    const pile = found.find((p) => p.length && suitOf(p[0]) === s);
    if ((pile?.length ?? 0) >= v - 1) need++;
  }
  return need === 2;
}

function boardOf(s: SolitaireState): Board {
  return {
    tab: s.tab.map((p) => ({ down: p.down.length, up: p.up })),
    wasteTop: s.waste.length ? s.waste[s.waste.length - 1] : null,
    found: s.found,
  };
}

function boardOfView(v: SolitaireView): Board {
  return {
    tab: v.tableau.map((p) => ({ down: p.down, up: p.cards.slice(p.down) })),
    wasteTop: v.waste.length ? v.waste[v.waste.length - 1] : null,
    found: v.foundations,
  };
}

/** auto: one safe foundation move (any foundation move once nothing is hidden) */
function autoMove(b: Board, stockLeft: number, wasteCount: number): SolLegalMove | null {
  const fm = legalMoves(b).filter((m) => m.to.k === 'found');
  const cardOf = (m: SolLegalMove): Card => {
    if (m.from.k === 'waste') return b.wasteTop!;
    const up = b.tab[(m.from as { i: number }).i].up;
    return up[up.length - 1];
  };
  const safe = fm.find((m) => isSafe(b.found, cardOf(m)));
  if (safe) return safe;
  const allOpen = b.tab.every((p) => p.down === 0) && stockLeft === 0 && wasteCount === 0;
  if (allOpen && fm.length) {
    // lowest card first so repeated calls always finish
    return fm.reduce((a, m) => (solValue(cardOf(m)) < solValue(cardOf(a)) ? m : a));
  }
  return null;
}

function addScore(s: SolitaireState, n: number) {
  s.score = Math.max(0, s.score + n);
}

function finishAction(s: SolitaireState) {
  s.actions++;
  if (s.found.every((p) => p.length === 13)) {
    s.won = true;
    s.over = true;
  } else if (s.actions >= SOL_MAX_ACTIONS) {
    s.over = true;
  }
  if (s.over) s.pause = 'end';
}

function doMove(s: SolitaireState, from: SolLoc, to: SolLoc, count: number | undefined): string | GameEvent {
  if (!validLoc(from) || !validLoc(to)) return 'Bad move';
  if (sameLoc(from, to)) return 'Pick a different place';
  if (to.k === 'waste') return 'Cards cannot go back to the waste';
  if (from.k === 'found' && to.k === 'found') return 'Cards cannot move between foundations';
  if (count !== undefined && (!Number.isInteger(count) || count < 1)) return 'Bad card count';

  let moving: Card[];
  if (from.k === 'waste') {
    if (!s.waste.length) return 'The waste is empty';
    if (count !== undefined && count !== 1) return 'Only the top waste card can move';
    moving = [s.waste[s.waste.length - 1]];
  } else if (from.k === 'found') {
    const p = s.found[from.i];
    if (!p.length) return 'That foundation is empty';
    if (count !== undefined && count !== 1) return 'Only one card can leave a foundation';
    moving = [p[p.length - 1]];
  } else {
    const up = s.tab[from.i].up;
    if (!up.length) return 'That pile is empty';
    let n = count;
    if (n === undefined) {
      if (to.k === 'found') n = 1;
      else {
        // find the run that fits the target pile
        const dest = s.tab[to.i];
        n = 0;
        for (let k = 1; k <= up.length; k++) if (fitsTab({ down: dest.down.length, up: dest.up }, up[up.length - k])) { n = k; break; }
        if (!n) return 'Those cards do not fit there';
      }
    }
    if (n > up.length) return 'Not that many face-up cards';
    if (to.k === 'found' && n !== 1) return 'Only one card at a time goes to a foundation';
    moving = up.slice(up.length - n);
  }

  if (to.k === 'found') {
    if (!fitsFound(s.found[to.i], moving[0])) return 'That card does not go on that foundation';
  } else {
    const dest = s.tab[to.i];
    if (!fitsTab({ down: dest.down.length, up: dest.up }, moving[0])) {
      return dest.up.length === 0 ? 'Only a King can go on an empty pile' : 'Build down in alternating colours';
    }
  }

  // apply
  let flipped: Card | undefined;
  if (from.k === 'waste') s.waste.pop();
  else if (from.k === 'found') s.found[from.i].pop();
  else {
    const p = s.tab[from.i];
    p.up.splice(p.up.length - moving.length, moving.length);
    if (!p.up.length && p.down.length) {
      flipped = p.down.pop()!;
      p.up.push(flipped);
      addScore(s, PTS.flip);
    }
  }
  if (to.k === 'found') s.found[to.i].push(moving[0]);
  else s.tab[to.i].up.push(...moving);

  if (to.k === 'found' && from.k !== 'found') addScore(s, PTS.toFound);
  else if (from.k === 'waste' && to.k === 'tab') addScore(s, PTS.wasteToTab);
  else if (from.k === 'found' && to.k === 'tab') addScore(s, PTS.foundToTab);

  s.moves++;
  s.drawsSinceMove = 0;
  finishAction(s);
  const ev: GameEvent = { k: 'move', seat: 0, from, to, cards: moving, score: s.score };
  if (flipped !== undefined) ev.flipped = flipped;
  if (s.won) ev.won = true;
  return ev;
}

// ---------------------------------------------------------------- bot

/** Greedy solver working from a Board plus a few counters. Never loops: every non-draw move it makes
 *  flips a card, shrinks the waste or grows a foundation (or frees a column for a King once). */
function choose(b: Board, stock: number, wasteCount: number, drawCount: number, drawsSinceMove: number): SolitaireAction {
  const moves = legalMoves(b);
  const tabOf = (l: SolLoc) => b.tab[(l as { i: number }).i];
  const cardOf = (m: SolLegalMove): Card => {
    if (m.from.k === 'waste') return b.wasteTop!;
    const up = tabOf(m.from).up;
    return up[up.length - m.count];
  };
  const flips = (m: SolLegalMove) => m.from.k === 'tab' && m.count === tabOf(m.from).up.length && tabOf(m.from).down > 0;
  const mv = (m: SolLegalMove): SolitaireAction => ({ t: 'move', from: m.from, to: m.to, count: m.count });
  const fromTabNoFound = moves.filter((m) => m.from.k !== 'found');

  // 1. safe foundation moves
  const safe = fromTabNoFound.find((m) => m.to.k === 'found' && isSafe(b.found, cardOf(m)));
  if (safe) return mv(safe);

  // 2. moves that turn over a face-down card (most hidden cards first)
  const flipMoves = fromTabNoFound.filter(flips).sort((a, c) => tabOf(c.from).down - tabOf(a.from).down
    || (a.to.k === 'found' ? 1 : 0) - (c.to.k === 'found' ? 1 : 0));
  if (flipMoves.length) return mv(flipMoves[0]);

  // 3. waste to foundation
  const wf = moves.find((m) => m.from.k === 'waste' && m.to.k === 'found');
  if (wf) return mv(wf);

  // 4. a King into an empty column, from the waste (tableau kings with cards under them were step 2)
  const wk = moves.find((m) => m.from.k === 'waste' && m.to.k === 'tab' && tabOf(m.to).up.length === 0);
  if (wk) return mv(wk);

  // 5. waste onto the tableau
  const wt = moves.filter((m) => m.from.k === 'waste' && m.to.k === 'tab');
  if (wt.length) return mv(wt[0]);

  // 6. a tableau card to its foundation when that uncovers a card which can also go up or keeps play going
  const tf = moves.find((m) => m.from.k === 'tab' && m.to.k === 'found');
  if (tf) {
    const up = tabOf(tf.from).up;
    const under = up.length >= 2 ? up[up.length - 2] : null;
    const helpsWaste = b.wasteTop !== null && (up.length >= 2 && fitsTab({ down: 0, up: up.slice(0, -1) }, b.wasteTop));
    if ((under !== null && foundTarget(b.found, under) >= 0) || helpsWaste) return mv(tf);
  }

  // 8. free a column when a King (under which cards hide) or the waste King is waiting for it
  const hasEmpty = b.tab.some((p) => p.down === 0 && p.up.length === 0);
  if (!hasEmpty) {
    const kingWaiting = b.tab.some((p) => p.down > 0 && p.up.length > 0 && solValue(p.up[0]) === 13)
      || (b.wasteTop !== null && solValue(b.wasteTop) === 13);
    if (kingWaiting) {
      const free = moves.find((m) => m.from.k === 'tab' && m.to.k === 'tab' && tabOf(m.from).down === 0
        && m.count === tabOf(m.from).up.length && solValue(cardOf(m)) !== 13 && tabOf(m.to).up.length > 0);
      if (free) return mv(free);
    }
  }

  // 9. any other tableau-to-foundation move
  if (tf) return mv(tf);

  // 10. part of a run to another pile so the card underneath can go up next turn (step 1 or 9 takes it,
  //     so this can never bounce a run back and forth)
  for (const m of moves) {
    if (m.from.k !== 'tab' || m.to.k !== 'tab') continue;
    const up = tabOf(m.from).up;
    if (m.count >= up.length) continue;
    if (foundTarget(b.found, up[up.length - m.count - 1]) >= 0) return mv(m);
  }

  // 11. draw, unless a whole pass went by with nothing to do
  const cycleLen = Math.ceil((stock + wasteCount) / drawCount) + 2;
  if (stock + wasteCount > 0 && drawsSinceMove <= cycleLen) return { t: 'draw' };
  return { t: 'resign' };
}

// ---------------------------------------------------------------- module

export const solitaire: GameModule<SolitaireState, SolitaireAction, SolitaireView> = {
  id: 'solitaire',
  name: 'Solitaire',
  seatOptions: [1],
  payout: 'solo',
  minutes: 6,

  init(opts, rng: Rng) {
    const deck = shuffled(fullDeck(), rng);
    const tab: SolPile[] = [];
    for (let i = 0; i < 7; i++) tab.push({ down: [], up: [] });
    // deal row by row like at a real table
    for (let row = 0; row < 7; row++) {
      for (let i = row; i < 7; i++) {
        const c = deck.pop()!;
        if (i === row) tab[i].up.push(c);
        else tab[i].down.push(c);
      }
    }
    return {
      drawCount: opts.drawCount === 3 ? 3 : 1,
      tab, stock: deck, waste: [], found: [[], [], [], []],
      score: 0, moves: 0, actions: 0, recycles: 0, drawsSinceMove: 0,
      won: false, resigned: false, over: false, pause: 'deal', last: null, past: [], undos: 0,
    };
  },

  step(s) {
    if (s.pause === 'deal') return { t: 'pause', ms: 800 };
    if (s.pause === 'end') return { t: 'pause', ms: 1500 };
    if (s.over) return { t: 'over' };
    return { t: 'turn', seat: 0, ms: 600_000 };
  },

  act(s, seat, a) {
    if (seat !== 0) return 'Not your game';
    if (s.over) return 'The game is over';
    if (s.pause) return 'wait';
    if (!a || typeof a !== 'object') return 'bad action';
    let ev: string | GameEvent;
    const before = a.t === 'undo' || a.t === 'resign' ? '' : JSON.stringify([s.tab, s.stock, s.waste, s.found, s.score, s.recycles, s.drawsSinceMove]);
    switch (a.t) {
      case 'undo': {
        const p = s.past.pop();
        if (!p) return 'Nothing to take back';
        [s.tab, s.stock, s.waste, s.found, s.score, s.recycles, s.drawsSinceMove] = JSON.parse(p);
        addScore(s, PTS.undo);
        s.undos++;
        s.moves++;
        finishAction(s);
        ev = { k: 'undo', seat: 0, score: s.score };
        break;
      }
      case 'draw': {
        if (!s.stock.length && !s.waste.length) return 'Nothing left to draw';
        if (!s.stock.length) {
          s.stock = s.waste.reverse();
          s.waste = [];
          s.recycles++;
          if (s.drawCount === 1 && s.recycles > 1) addScore(s, PTS.recycle);
          s.moves++;
          s.drawsSinceMove++;
          finishAction(s);
          ev = { k: 'recycle', seat: 0, recycles: s.recycles, score: s.score };
          break;
        }
        const n = Math.min(s.drawCount, s.stock.length);
        const drawn: Card[] = [];
        for (let i = 0; i < n; i++) drawn.push(s.stock.pop()!);
        s.waste.push(...drawn);
        s.moves++;
        s.drawsSinceMove++;
        finishAction(s);
        ev = { k: 'draw', seat: 0, cards: drawn };
        break;
      }
      case 'move':
        ev = doMove(s, a.from, a.to, a.count);
        break;
      case 'auto': {
        const m = autoMove(boardOf(s), s.stock.length, s.waste.length);
        if (!m) return 'No card can go up safely';
        ev = doMove(s, m.from, m.to, m.count);
        if (typeof ev !== 'string') ev.auto = true;
        break;
      }
      case 'resign':
        s.resigned = true;
        s.over = true;
        s.pause = 'end';
        s.actions++;
        ev = { k: 'resign', seat: 0 };
        break;
      default:
        return 'bad action';
    }
    if (typeof ev !== 'string') {
      s.last = ev;
      if (before) { s.past.push(before); if (s.past.length > 400) s.past.shift(); }
    }
    return ev;
  },

  advance(s) {
    const p = s.pause;
    s.pause = null;
    if (p === 'deal') return { k: 'turn', seat: 0 };
    if (p === 'end') return { k: 'end', won: s.won, score: s.score };
    return { k: 'sync' };
  },

  view(s, seat) {
    const live = seat === 0 && !s.over && !s.pause;
    const b = boardOf(s);
    const legal = live ? legalMoves(b) : [];
    const autoM = live ? autoMove(b, s.stock.length, s.waste.length) : null;
    const v: SolitaireView = {
      game: 'solitaire', seat, turn: 0,
      phase: s.over ? 'over' : s.pause === 'deal' ? 'deal' : 'play',
      drawCount: s.drawCount,
      tableau: s.tab.map((p) => ({ down: p.down.length, cards: [...p.down.map(() => -1), ...p.up] })),
      stock: s.stock.length,
      wasteCount: s.waste.length,
      waste: s.waste.slice(-3),
      foundations: s.found.map((p) => [...p]),
      score: s.score, moves: s.moves, actions: s.actions, maxActions: SOL_MAX_ACTIONS,
      recycles: s.recycles, drawsSinceMove: s.drawsSinceMove,
      won: s.won, resigned: s.resigned, over: s.over,
      legal,
      can: {
        draw: live && (s.stock.length > 0 || s.waste.length > 0),
        recycle: live && s.stock.length === 0 && s.waste.length > 0,
        auto: !!autoM,
        autoFinish: live && s.stock.length === 0 && s.waste.length === 0 && s.tab.every((p) => p.down.length === 0),
        resign: live,
        undo: live && s.past.length > 0,
      },
      undos: s.undos,
      hint: null,
      last: s.last,
    };
    if (live) {
      const h = choose(b, s.stock.length, s.waste.length, s.drawCount, s.drawsSinceMove);
      v.hint = h.t === 'resign' ? null : h;
    }
    return v;
  },

  bot(v) {
    if (v.over) return { t: 'resign' };
    return choose(boardOfView(v), v.stock, v.wasteCount, v.drawCount, v.drawsSinceMove);
  },

  result(s) {
    return { order: [0], won: s.won, score: s.score };
  },
};
