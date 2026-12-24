import { pickCast } from '../../../shared/src/cast';
import { GAMES, gameInfo, optsFor } from '../../../shared/src/games';
import { STEADY, type GameId, type GameOpts, type GameResult, type Rng } from '../../../shared/src/games/types';
import type { MatchResult, SeatView, TableEvent, TableKind, TableView } from '../../../shared/src/protocol';
import { RATE, thinkMs, type Speed } from '../../../shared/src/pace';
import { play, type Level } from '../../../shared/src/games/level';
import { newCounters, trackEvent, type SeatCounters } from '../../../shared/src/gamestats';

/**
 * A table that runs in the browser with the same game modules the server uses.
 * Used for Practice (free play against computer players, no coins or rank) and, in the
 * preview build only, for the coin tables. The game rules, bots and views are the real ones.
 */

const BOT_FRAMES = ['frame.plain', 'frame.silver', 'frame.bronze', 'frame.mint', 'frame.gold', 'frame.ocean', 'frame.rosegold', 'frame.jade'];

/** Browser randomness without modulo bias. */
export const cryptoRng: Rng = {
  int(n) {
    const lim = Math.floor(0x100000000 / n) * n;
    const b = new Uint32Array(1);
    for (;;) { crypto.getRandomValues(b); if (b[0] < lim) return b[0] % n; }
  },
};

export interface LocalOpts {
  game: GameId;
  kind: TableKind;
  title: string;
  entry: number;
  opts?: Partial<GameOpts>;
  tableId?: string;
  player: { name: string; avatar: number; frame: string; rp: number; level: number; title: string };
  /** a guided first game: no clock on the player's own turns */
  learn?: boolean;
  /** read each time, so a change of speed at the table works at once */
  speed?: () => Speed;
  /** how well the computer players play (practice) */
  level?: () => Level;
  /** the same people again */
  company?: SeatView[];
  /** a fixed shuffle: today's deal, or a deal by its number */
  rng?: Rng;
  /** which day's deal this is */
  daily?: string;
  /** Solitaire: the number this deal comes from */
  deal?: number;
  onEnd?: (t: LocalTable, res: GameResult) => MatchResult;
  onView: (v: TableView) => void;
}

export class LocalTable {
  readonly id = 'local-' + Math.random().toString(36).slice(2, 10);
  readonly mod;
  readonly n: number;
  s: any;
  seats: SeatView[];
  seq = 0;
  turn = -1;
  turnEndsAt = 0;
  turnMs = 0;
  over = false;
  result: MatchResult | null = null;
  /** per-seat counters for missions and stats */
  c: SeatCounters[] = [];
  private timer = 0;
  private stopped = false;
  private last: TableEvent | null = null;
  /** what the running timer will do and when, so the table can be held and let go again */
  private due: { at: number; fn: () => void } | null = null;
  private held: { left: number; turn: number; fn: () => void } | null = null;
  private resting: { gate: boolean; endsAt: number; ms: number } | null = null;
  private goOn: (() => void) | null = null;
  /** practice: how the table stood before each of the player's moves, and when this round was dealt */
  private past: string[] = [];
  private dealt = '';
  private rush = false;
  /** moves taken back in this game */
  backs = 0;
  /** the last cards of a finished game are being played again, so it does not count twice in the records */
  redo = false;
  readonly rng: Rng;

  constructor(readonly o: LocalOpts) {
    this.mod = GAMES[o.game];
    this.rng = o.rng ?? cryptoRng;
    this.n = o.game === 'solitaire' ? 1 : gameInfo(o.game).seats;
    const pool = pickCast(this.n - 1, [o.player.avatar], (max) => cryptoRng.int(max));
    this.seats = o.company ? [{ ...o.company[0], ...o.player }, ...o.company.slice(1).map((x) => ({ ...x }))] : Array.from({ length: this.n }, (_, i) => i === 0
      ? { seat: 0, ...o.player, bot: false, away: false, connected: true }
      : { seat: i, name: pool[i - 1].name, avatar: pool[i - 1].avatar, frame: BOT_FRAMES[cryptoRng.int(BOT_FRAMES.length)], rp: Math.max(0, o.player.rp + cryptoRng.int(400) - 200), level: 1 + cryptoRng.int(30), title: '', bot: true, away: false, connected: true });
  }

  get game() { return this.o.game; }

  start(): void {
    const base = this.o.game === 'solitaire' ? { players: 1 } : optsFor(this.o.game, this.o.entry || 10_000, this.n);
    this.c = this.seats.map(() => newCounters());
    this.s = this.mod.init({ ...base, ...this.o.opts, players: this.n } as GameOpts, this.rng);
    this.keepDeal();
    this.drive();
    this.emit({ k: 'start' });
    if (this.why.size) { const l = [...this.why]; this.why.clear(); l.forEach((x) => this.hold(true, x)); }
  }

  stop(): void { this.stopped = true; clearTimeout(this.timer); }

  private later(ms: number, fn: () => void) {
    clearTimeout(this.timer);
    if (this.held) { this.held = { left: ms, turn: this.turnMs, fn }; return; }
    this.due = { at: Date.now() + ms, fn };
    this.timer = window.setTimeout(() => { this.due = null; if (!this.stopped) fn(); }, ms);
  }
  private speed(): Speed { return this.o.speed?.() ?? 'easy'; }

  private why = new Set<string>();
  private heldAt = 0;
  /** Holds the whole table, clocks included (a guided tip or the rules are open, an ad runs). Only the player sits here, so nobody waits. It goes on when every reason is gone. */
  hold(on: boolean, why = 'tip'): void {
    if (this.stopped) return; if (on) this.why.add(why); else this.why.delete(why); on = this.why.size > 0;
    if (this.over || !this.s || on === !!this.held) return;
    if (on) {
      clearTimeout(this.timer);
      this.heldAt = Date.now();
      this.held = { left: this.due ? Math.max(0, this.due.at - Date.now()) : -1, turn: this.turnEndsAt ? Math.max(0, this.turnEndsAt - Date.now()) : 0, fn: this.due?.fn ?? (() => undefined) };
      this.due = null;
    } else {
      const h = this.held!; this.held = null;
      if (this.turnEndsAt) this.turnEndsAt = Date.now() + h.turn;
      if (this.resting?.endsAt && h.left >= 0) this.resting.endsAt = Date.now() + h.left;
      if (h.left >= 0) this.later(h.left, h.fn);
    }
    this.emit({ k: 'sync' });
  }
  get isHeld() { return !!this.held; }
  /** How long the table has been held: the clocks on screen stand still for that time. */
  get heldFor() { return this.held ? Date.now() - this.heldAt : 0; }

  /** The player has seen enough: end a rest at the table now. */
  next(): void { const f = this.goOn; if (!f || this.over) return; this.why.clear(); if (this.held) this.hold(false); clearTimeout(this.timer); this.due = null; f(); }

  /** What the computer would do with exactly what the player can see. */
  suggest(): unknown { return this.over || this.turn !== 0 ? null : this.mod.bot(this.mod.view(this.s, 0), STEADY); }

  /** Only the player's own practice tables can be turned back. */
  get free() { return this.o.kind === 'solo' && this.o.entry === 0 && this.o.game !== 'solitaire'; }
  private keepDeal() { if (this.free || this.o.game === 'solitaire') this.dealt = JSON.stringify(this.s); this.past = []; }
  get canBack() { return this.free && !this.o.daily && this.past.length > 0 && !this.over; }
  /** also once the game is over: a practice table that paid nothing may deal its last cards again */
  get canAgain() { return !!this.dealt && !this.o.daily && (!this.over || this.free || this.o.game === 'solitaire'); }
  private restore(json: string, ev: TableEvent) { clearTimeout(this.timer); this.held = null; this.why.clear(); this.due = null; this.s = JSON.parse(json); this.rush = false; this.last = ev; this.drive(); this.emit(ev); }
  /** Takes the player's last move back, with everything the others did after it. */
  takeBack(): void { const p = this.past.pop(); if (!p || this.over) return; this.backs++; this.restore(p, { k: 'back', seat: 0 }); }
  /** Plays the same deal once more from the first move. */
  again(): void { if (!this.canAgain) return; if (this.over) { this.over = false; this.result = null; this.redo = true; } this.past = []; this.backs++; this.restore(this.dealt, { k: 'again' }); }
  /** Practice: everybody's cards as they were dealt this round. Only looked at when the round is over. */
  dealtState(): any { return this.free && this.dealt ? JSON.parse(this.dealt) : null; }
  /** The player is out of this hand: play the rest of it quickly. */
  hurry(): void { this.rush = true; if (this.due) { const f = this.due.fn; clearTimeout(this.timer); this.due = null; this.later(60, f); } }

  private drive(): void {
    if (this.over) return;
    const st = this.mod.step(this.s);
    const speed = this.rush ? 'fast' : this.speed(); let rate = RATE[speed]; if (this.rush) rate = st.t === 'pause' ? .4 : .12; this.resting = null; this.goOn = null; if (st.t === 'pause' && st.gate) this.rush = false;
    if (st.t === 'over') { this.turn = -1; this.finish(); return; }
    if (st.t === 'pause') {
      this.turn = -1;
      this.turnEndsAt = 0;
      const go = () => { this.resting = null; this.goOn = null; const ev = this.mod.advance(this.s, this.rng); this.last = ev as TableEvent; if (ev.k === 'deal' || ev.k === 'redeal') this.keepDeal(); trackEvent(this.o.game, this.s, ev, this.c); this.drive(); this.emit(ev as TableEvent); };
      const tap = !!st.gate || (!!st.look && speed === 'step'); const ms = Math.round(st.ms * rate);
      if (st.gate || st.look) { this.goOn = go; this.resting = { gate: tap, endsAt: tap ? 0 : Date.now() + ms, ms }; }
      if (!tap) this.later(ms, go); else clearTimeout(this.timer);
      return;
    }
    this.turn = st.seat;
    this.turnMs = st.ms;
    this.turnEndsAt = Date.now() + st.ms;
    if (this.seats[st.seat].bot) {
      const move = () => { this.goOn = null; this.resting = null; this.botMove(st.seat); };
      // one move at a time: the computer players wait for a tap too
      if (speed === 'step') { this.goOn = move; this.resting = { gate: true, endsAt: 0, ms: 0 }; this.turnEndsAt = 0; clearTimeout(this.timer); } else this.later(Math.round(thinkMs(this.o.game, this.last, cryptoRng) * rate), move);
    } else if (this.o.learn) { this.turnEndsAt = 0; clearTimeout(this.timer); this.due = null; } else {
      this.later(st.ms, () => {
        const a = this.o.game === 'solitaire' ? { t: 'resign' } : this.mod.bot(this.mod.view(this.s, st.seat), cryptoRng);
        this.apply(st.seat, a);
      });
    }
  }

  private botMove(seat: number) {
    if (this.turn !== seat) return;
    const err = this.apply(seat, play(this.o.game, this.mod.bot, this.mod.view(this.s, seat), cryptoRng, this.o.kind === 'solo' ? this.o.level?.() ?? 'normal' : 'strong'));
    if (err) console.error('bot move refused', this.o.game, err);
  }

  /** The player's own move. Returns an error message, or null when it was played. */
  act(a: unknown): string | null {
    if (this.over) return 'The game is over';
    if (!a || typeof a !== 'object') return 'bad action';
    if ((a as { t?: string }).t === 'reveal') { const r = this.mod.act(this.s, 0, a, this.rng); if (typeof r === 'string') return r; this.emit(r as TableEvent); return null; }
    if ((a as { t?: string }).t === 'redeal' && !this.redealOk()) return 'New cards are only allowed when you play with computer players';
    if (this.turn !== 0 && (a as { t?: string }).t !== 'resign') return 'Not your turn';
    const before = this.free ? JSON.stringify(this.s) : ''; const err = this.apply(0, a);
    if (!err && before) { if ((a as { t?: string }).t === 'redeal') this.keepDeal(); else { this.past.push(before); if (this.past.length > 40) this.past.shift(); } }
    return err;
  }

  private redealOk() { return this.o.game === 'callbreak' || this.o.game === 'twentynine' || this.o.game === 'rummy'; }

  private apply(seat: number, a: unknown): string | null {
    const r = this.mod.act(this.s, seat, a, this.rng);
    if (typeof r === 'string') return r;
    this.last = r as TableEvent;
    trackEvent(this.o.game, this.s, r, this.c);
    clearTimeout(this.timer);
    this.drive();
    this.emit(r as TableEvent);
    return null;
  }

  private finish() {
    this.over = true;
    clearTimeout(this.timer);
    const res = this.mod.result(this.s);
    const zero = this.seats.map(() => 0);
    this.result = (this.o.game === 'solitaire' && this.backs ? undefined : this.o.onEnd?.(this, res)) ?? { order: res.order, coins: zero, rp: zero, xp: zero, canDouble: false };
    Object.assign(this.result, { order: res.order, winners: res.winners, stacks: res.stacks, won: res.won, score: res.score });
    this.emit({ k: 'end' });
  }

  leave(): void {
    if (!this.over && this.o.game === 'solitaire') { this.apply(0, { t: 'resign' }); }
    this.stop();
  }

  view(ev: TableEvent): TableView {
    const g = this.mod.view(this.s, 0) as any;
    return {
      id: this.id, seq: ++this.seq, kind: this.o.kind, game: this.o.game, title: this.o.title, entry: this.o.entry, tableId: this.o.tableId ?? this.o.kind,
      started: true, over: this.over, seats: this.seats, you: 0, turn: this.turn, turnEndsAt: this.turnEndsAt, turnMs: this.turnMs, g, ev,
      result: this.over ? this.result : null, fair: { commit: '' },
      canRedeal: !this.over && this.turn === 0 && this.redealOk() && !!g?.canAskRedeal,
      rest: this.resting && !this.over ? { ...this.resting, done: [], need: [0] } : null,
      now: Date.now(),
    };
  }

  private emit(ev: TableEvent) { if (!this.stopped || ev.k === 'end') this.o.onView(this.view(ev)); }
}
