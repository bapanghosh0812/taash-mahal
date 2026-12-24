import { randomInt } from 'node:crypto';
import { CONFIG } from './config';
import { bump } from './count';
import { q } from './db';
import { FairRng } from './fair';
import { sessionOf } from './sessions';
import { now, uid } from './util';
import { pickCast } from '../../shared/src/cast';
import { GAMES } from '../../shared/src/games';
import type { GameId, GameModule, GameOpts, GameResult } from '../../shared/src/games/types';
import type { MatchResult, SeatView, TableEvent, TableKind, TableView } from '../../shared/src/protocol';
import type { TableTier } from '../../shared/src/economy';
import type { TourneyKind } from '../../shared/src/tourney';
import { levelOf, meView, type Player } from './players';
import { GATE_SOLO_MS, RATE, asSpeed, thinkMs, type Speed } from '../../shared/src/pace';
import { newCounters, trackEvent, type SeatCounters } from '../../shared/src/gamestats';

export interface SeatState {
  playerId: string | null;
  name: string;
  avatar: number;
  frame: string;
  rp: number;
  level: number;
  title: string;
  bot: boolean;
  away: boolean;
  timeouts: number;
  ip: string | null;
  /** how fast this player wants the computer players to move (used when they sit alone with them) */
  speed?: Speed;
  /** per-match counters for stats and missions */
  c: SeatCounters;
  /** plays on the game's own page: the finished game is counted for the daily report */
  web?: boolean;
}

export interface TableOptions {
  kind: TableKind;
  game: GameId;
  title: string;
  entry: number;
  seats: number;
  opts: GameOpts;
  tier?: TableTier;
  code?: string;
  tourney?: { id: string; stage: string; kind: TourneyKind };
  /** called once at the end with the seats best first and the game's own result */
  onEnd?: (t: Table, order: SeatState[], res: GameResult) => Promise<MatchResult | null> | MatchResult | null;
  onDispose?: (t: Table) => void;
}

export function seatFromPlayer(p: Player, ip: string | null): SeatState {
  return {
    playerId: p.id, name: p.name, avatar: p.avatar, frame: p.equip.frame, rp: p.rp, level: levelOf(p), title: p.title,
    bot: false, away: false, timeouts: 0, ip, c: newCounters(), web: sessionOf(p.id)?.platform === 'web',
  };
}

const BOT_FRAMES = ['frame.plain', 'frame.silver', 'frame.bronze', 'frame.mint', 'frame.gold', 'frame.ocean', 'frame.rosegold', 'frame.jade'];

/** taken: the portraits already at the table, so no two people look alike */
export function botSeat(rpNear = 500, taken: number[] = []): SeatState {
  const who = pickCast(1, taken, (max) => randomInt(max))[0];
  const rp = Math.max(0, rpNear + randomInt(-200, 200));
  return {
    playerId: null, name: who.name, avatar: who.avatar, frame: BOT_FRAMES[randomInt(BOT_FRAMES.length)], rp,
    level: 1 + randomInt(30), title: '', bot: true, away: false, timeouts: 0, ip: null, c: newCounters(),
  };
}

const REDEAL_GAMES = new Set<GameId>(['callbreak', 'twentynine', 'rummy']);

export class Table {
  static all = new Map<string, Table>();

  readonly id = uid();
  readonly opts: TableOptions;
  readonly mod: GameModule;
  seats: (SeatState | null)[];
  host = 0;
  s: any = null;
  rng = new FairRng();
  seq = 0;
  started = false;
  ended = false;
  result: MatchResult | null = null;
  doubled = new Set<number>();
  turn = -1;
  turnEndsAt = 0;
  turnMs = 0;
  lastEv: TableEvent = { k: 'seat' };
  createdAt = now();
  private timer: NodeJS.Timeout | null = null;
  private rest: { gate: boolean; endsAt: number; ms: number; done: number[] } | null = null;
  private goOn: (() => void) | null = null;
  private log: unknown[] = [];
  private lastEmote = new Map<number, number>();

  constructor(opts: TableOptions) {
    this.opts = opts;
    this.mod = GAMES[opts.game];
    this.seats = Array.from({ length: opts.seats }, () => null);
    Table.all.set(this.id, this);
  }

  get kind() { return this.opts.kind; }
  get game() { return this.opts.game; }
  humanSeats(): number[] { return this.seats.map((_, i) => i).filter((i) => this.seats[i] && !this.seats[i]!.bot); }
  seatOfPlayer(pid: string): number { return this.seats.findIndex((s) => s?.playerId === pid); }
  emptySeats(): number[] { return this.seats.map((_, i) => i).filter((i) => !this.seats[i]); }

  /* ---------- lifecycle ---------- */

  async begin(): Promise<void> {
    if (this.started) return;
    for (let i = 0; i < this.seats.length; i++) if (!this.seats[i]) this.seats[i] = botSeat(this.avgRp(), this.seats.flatMap((s) => (s ? [s.avatar] : [])));
    this.s = this.mod.init(this.opts.opts, this.rng);
    this.started = true;
    const players = this.seats.map((s) => ({ id: s!.playerId, name: s!.name, bot: s!.bot, entry: s!.bot ? 0 : this.opts.entry }));
    await q('INSERT INTO matches (id, kind, table_tier, entry, tourney_id, players) VALUES ($1,$2,$3,$4,$5,$6)',
      [this.id, `${this.kind}:${this.game}`, this.opts.tier?.id ?? null, this.opts.entry, this.opts.tourney?.id ?? null, JSON.stringify(players)]);
    this.log.push({ commit: this.rng.commit });
    this.drive();
    this.broadcast({ k: 'start' });
  }

  private avgRp(): number {
    const hs = this.seats.filter((s) => s && !s.bot) as SeatState[];
    return hs.length ? Math.round(hs.reduce((a, s) => a + s.rp, 0) / hs.length) : 500;
  }

  /** Sets the timers for whatever the game needs next. Does not send anything. */
  private drive(): void {
    if (this.ended) return;
    const st = this.mod.step(this.s);
    const rate = RATE[this.speed()];
    this.rest = null; this.goOn = null;
    if (st.t === 'over') {
      this.turn = -1;
      this.turnEndsAt = 0;
      this.clearTimer();
      void this.finish();
      return;
    }
    if (st.t === 'pause') {
      this.turn = -1;
      this.turnEndsAt = 0;
      const go = () => {
        this.rest = null; this.goOn = null;
        const ev = this.mod.advance(this.s, this.rng);
        this.log.push({ adv: ev.k });
        trackEvent(this.game, this.s, ev, this.seats.map((x) => x!.c));
        this.lastEv = ev as TableEvent;
        this.drive();
        this.broadcast(ev as TableEvent);
      };
      // a finished round stays up until everyone here has tapped; with other people waiting it ends by itself
      const here = this.watching().length, alone = here === 1 && this.kind !== 'tourney';
      const ms = Math.round((st.gate ? (alone ? GATE_SOLO_MS : here ? st.ms : 2000) : st.ms * rate) * CONFIG.pauseScale);
      if (st.gate || st.look) { this.goOn = go; this.rest = { gate: !!st.gate, endsAt: st.gate && alone ? 0 : now() + ms, ms, done: [] }; }
      this.later(ms, go);
      return;
    }
    const seat = st.seat;
    const s = this.seats[seat]!;
    this.turn = seat;
    this.turnMs = st.ms;
    // everyone sees the same official deadline for every seat; a computer player just answers sooner
    this.turnEndsAt = now() + st.ms;
    if (s.bot || s.away) {
      const think = s.bot ? this.botThink(rate) : 900;
      this.later(think, () => this.autoAct(seat, false));
    } else {
      this.later(st.ms, () => this.onTimeout(seat));
    }
  }

  private botThink(rate: number): number { return Math.round(thinkMs(this.game, this.lastEv, { int: (n) => randomInt(Math.max(1, n)) }) * rate * CONFIG.botScale); }

  /** people who are here and looking at the table now */
  private watching(): number[] { return this.humanSeats().filter((i) => !this.seats[i]!.away && !!sessionOf(this.seats[i]!.playerId)?.tableId); }
  /** One person against computer players sets the speed; with more people it is the same for all. */
  private speed(): Speed { const h = this.humanSeats(); if (h.length !== 1) return 'normal'; const v = this.seats[h[0]]!.speed ?? 'easy'; return v === 'step' ? 'easy' : v; }
  setSpeed(seat: number, v: unknown): void { const s = this.seats[seat]; if (s && !s.bot) s.speed = asSpeed(v); }

  /** A player has seen enough of the finished round. It goes on once everyone who is here has said so. */
  next(seat: number): void {
    if (!this.rest || !this.goOn || !this.seats[seat] || this.seats[seat]!.bot) return;
    this.seats[seat]!.away = false;
    if (!this.rest.done.includes(seat)) this.rest.done.push(seat);
    if (!this.restOver()) this.broadcast({ k: 'sync' });
  }
  private restOver(): boolean { const f = this.goOn, w = this.watching(); if (!f || !this.rest || (w.length === 0 && !this.rest.gate) || !w.every((i) => this.rest!.done.includes(i))) return false; this.clearTimer(); f(); return true; }

  private onTimeout(seat: number): void {
    const s = this.seats[seat];
    if (!s || this.turn !== seat) return;
    s.timeouts++;
    if (s.timeouts >= 2) s.away = true;
    this.autoAct(seat, true);
  }

  private autoAct(seat: number, timeout: boolean): void {
    if (this.turn !== seat || this.ended) return;
    // an idle solitaire game is given up rather than played by the computer
    const a = this.game === 'solitaire' && timeout ? { t: 'resign' } : this.mod.bot(this.mod.view(this.s, seat), this.rng);
    const err = this.apply(seat, a, 'auto');
    if (err) {
      // should never happen: the bot is tested for legal moves. Keep the table moving.
      console.error('bot move refused', this.game, err, JSON.stringify(a));
      const fallback = this.mod.bot(this.mod.view(this.s, seat), this.rng);
      if (this.apply(seat, fallback, 'auto')) void this.finish();
    }
  }

  /* ---------- player input ---------- */

  humanAct(seat: number, a: unknown): string | null {
    const s = this.seats[seat];
    if (!s || !this.started || this.ended) return 'The game is not running';
    if (!a || typeof a !== 'object' || typeof (a as { t?: unknown }).t !== 'string') return 'bad action';
    if (JSON.stringify(a).length > 500) return 'bad action';
    // showing your cards after a hand moves nothing on: the rest at the table goes on as it was
    if ((a as { t: string }).t === 'reveal') {
      const r = this.mod.act(this.s, seat, a, this.rng);
      if (typeof r === 'string') return r;
      this.log.push({ s: seat, a, by: 'human' });
      this.lastEv = r as TableEvent;
      this.broadcast(r as TableEvent);
      return null;
    }
    if (this.turn !== seat) return 'Not your turn';
    if ((a as { t: string }).t === 'redeal' && !this.redealAllowed(seat)) return 'New cards are only allowed when you play with computer players';
    s.timeouts = 0;
    s.away = false;
    return this.apply(seat, a, 'human');
  }

  /** New cards are allowed in these games, and only when every other seat is a computer player. */
  redealAllowed(seat: number): boolean {
    if (!REDEAL_GAMES.has(this.game) || !this.s) return false;
    return this.seats.every((x, i) => i === seat || x?.bot);
  }

  private apply(seat: number, a: unknown, by: string): string | null {
    const r = this.mod.act(this.s, seat, a, this.rng);
    if (typeof r === 'string') return r;
    this.log.push({ s: seat, a, by });
    trackEvent(this.game, this.s, r, this.seats.map((x) => x!.c));
    this.lastEv = r as TableEvent;
    this.clearTimer();
    this.drive();
    this.broadcast(r as TableEvent);
    return null;
  }

  emote(seat: number, emote: string): boolean {
    const last = this.lastEmote.get(seat) ?? 0;
    if (now() - last < 2_500) return false;
    this.lastEmote.set(seat, now());
    this.broadcast({ k: 'emote', seat, emote });
    return true;
  }

  /** Player leaves a running game: the computer plays their seat until the end, and they keep their result. */
  leave(pid: string): void {
    const i = this.seatOfPlayer(pid);
    if (i < 0) return;
    if (!this.started && this.kind === 'private') {
      this.seats[i] = null;
      if (i === this.host) {
        const h = this.humanSeats()[0];
        if (h === undefined) return this.dispose();
        this.host = h;
      }
      this.broadcast({ k: 'seat' });
      return;
    }
    if (this.kind === 'solo' && !this.ended) {
      this.seats[i]!.away = true;
      this.apply(i, { t: 'resign' }, 'leave');
      return;
    }
    const s = this.seats[i]!;
    s.away = true;
    if (this.turn === i && !this.ended) { this.clearTimer(); this.drive(); }
    this.broadcast({ k: 'seat' });
    if (this.rest?.gate) this.restOver();
    if (this.ended && this.humanSeats().every((h) => !sessionOf(this.seats[h]!.playerId)?.tableId)) this.dispose();
  }

  rejoin(pid: string): void {
    const i = this.seatOfPlayer(pid);
    if (i < 0) return;
    const s = this.seats[i]!;
    if (s.away && !this.ended) {
      s.away = false;
      s.timeouts = 0;
      if (this.turn === i) { this.clearTimer(); this.drive(); }
    }
    this.sendTo(i, { k: 'sync' });
    this.broadcast({ k: 'seat' });
  }

  /* ---------- end ---------- */

  private async finish(): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.clearTimer();
    const res = this.mod.result(this.s);
    // for the daily report: who stayed to the end (a Solitaire game that was not won was given up)
    const web = this.seats.filter((s) => s?.web);
    for (const s of web) bump(`${s!.away || (this.game === 'solitaire' && !res.won) ? 'left' : 'done'}:${this.kind}`, this.game);
    if (web.length > 1) bump('together', this.game);
    const seatsInOrder = res.order.map((i) => this.seats[i]!);
    let result: MatchResult | null = null;
    try {
      result = (await this.opts.onEnd?.(this, seatsInOrder, res)) ?? null;
    } catch (e) {
      console.error('match end failed', this.id, e);
    }
    const zero = this.seats.map(() => 0);
    this.result = result ?? { order: res.order, coins: zero, rp: zero, xp: zero, canDouble: false };
    this.result.order = res.order;
    this.result.winners = res.winners;
    this.result.stacks = res.stacks;
    this.result.won = res.won;
    this.result.score = res.score;
    await q('UPDATE matches SET ended_at=now(), result=$2, log=$3 WHERE id=$1',
      [this.id, JSON.stringify({ game: this.game, order: res.order, payout: this.result.coins, stacks: res.stacks, winners: res.winners, won: res.won, score: res.score }),
        JSON.stringify({ commit: this.rng.commit, key: this.rng.keyHex, moves: this.log })]).catch((e) => console.error(e));
    this.broadcast({ k: 'end' });
    // keep the result around for the result screen and the double-coins ad
    this.later(120_000, () => this.dispose());
  }

  dispose(): void {
    this.clearTimer();
    if (!Table.all.has(this.id)) return;
    Table.all.delete(this.id);
    for (const i of this.humanSeats()) {
      const sess = sessionOf(this.seats[i]!.playerId);
      if (sess?.tableId === this.id) { sess.tableId = null; sess.send({ t: 'me', me: meView(sess.player, null) }); sess.send({ t: 'tableGone', reason: this.ended ? 'ended' : 'closed' }); }
    }
    this.opts.onDispose?.(this);
  }

  /* ---------- timers ---------- */

  private later(ms: number, fn: () => void): void {
    this.clearTimer();
    this.timer = setTimeout(() => { this.timer = null; try { fn(); } catch (e) { console.error('table timer', this.game, e); } }, ms);
  }
  private clearTimer(): void { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }

  /* ---------- views ---------- */

  broadcast(ev: TableEvent): void {
    this.seq++;
    if (ev.k !== 'sync') this.lastEv = ev;
    for (let i = 0; i < this.seats.length; i++) this.sendTo(i, ev);
  }

  sendTo(seat: number, ev: TableEvent): void {
    const s = this.seats[seat];
    if (!s || s.bot || !s.playerId) return;
    const sess = sessionOf(s.playerId);
    if (!sess || sess.tableId !== this.id) return;
    sess.send({ t: 'table', table: this.view(seat, ev) });
  }

  view(you: number, ev: TableEvent = { k: 'sync' }): TableView {
    const seats: (SeatView | null)[] = this.seats.map((s, i) => s ? ({
      seat: i, name: s.name, avatar: s.avatar, frame: s.frame, rp: s.rp, level: s.level, title: s.title, bot: s.bot, away: s.away,
      connected: s.bot || !!sessionOf(s.playerId)?.tableId,
    }) : null);
    const g = this.started ? this.mod.view(this.s, you) : null;
    return {
      id: this.id, seq: this.seq, kind: this.kind, game: this.game, title: this.opts.title, entry: this.opts.entry,
      tableId: this.opts.tier?.id ?? this.kind, code: this.opts.code, host: this.kind === 'private' ? this.host : undefined,
      started: this.started, over: this.ended, seats, you, turn: this.turn, turnEndsAt: this.turnEndsAt, turnMs: this.turnMs,
      g, ev, result: this.ended ? this.result : null, tourney: this.opts.tourney,
      fair: { commit: this.rng.commit, key: this.ended ? this.rng.keyHex : undefined },
      canRedeal: this.started && !this.ended && this.turn === you && this.redealAllowed(you) && !!g?.canAskRedeal,
      rest: this.rest && !this.ended ? { ...this.rest, done: [...this.rest.done], need: this.watching() } : null,
      now: now(),
    } as TableView;
  }
}

export type { SeatCounters };
