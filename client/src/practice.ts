import { me, screen, serverNow, settings, setLatestTable, tableGone, tableInbox } from './store';
import { LocalTable, type LocalOpts } from './host/local';
import { gameInfo } from '../../shared/src/games';
import type { GameId } from '../../shared/src/games/types';
import type { TableView } from '../../shared/src/protocol';
import { levelFromXp } from '../../shared/src/economy';
import { asLevel } from '../../shared/src/games/level';
import { pref } from './prefs';
import { dailyRng, dealRng, pickDeal, today } from './khaas/deals';
import { PORTAL } from './portal';
import { platform } from './platform';

/** The table running in this browser (Practice, or a preview coin table), if any. */
let cur: LocalTable | null = null;
export const isLocal = () => !!cur;
export const localTable = () => cur;
/** The time by the clocks on screen: it stands still while the table is held. */
export const tableNow = () => serverNow() - (cur?.heldFor ?? 0);

function push(v: TableView) {
  setLatestTable(v);
  tableInbox.value = [...tableInbox.value, v];
}

export function startLocal(o: Omit<LocalOpts, 'onView' | 'player'>): LocalTable {
  cur?.stop();
  const m = me.value;
  const player = m
    ? { name: m.name, avatar: m.avatar, frame: m.equip.frame, rp: m.rp, level: levelFromXp(m.xp).level, title: m.title }
    : { name: 'You', avatar: 0, frame: 'frame.gold', rp: 0, level: 1, title: '' };
  // every Solitaire deal comes from a number, so it can be played again or given to a friend
  if (o.game === 'solitaire' && !o.rng) { const draw = o.opts?.drawCount === 3 ? 3 : 1; const deal = o.deal ?? pickDeal(draw, !o.onEnd); o = { ...o, deal, rng: dealRng(deal, draw) }; }
  const t = new LocalTable({ speed: () => settings.value.speed, level: () => asLevel(pref(o.game, 'level', 'normal')), ...o, player, onView: (v) => { if (cur === t) push(v); } });
  cur = t;
  tableInbox.value = [];
  screen.value = 'game';
  // on a portal an ad may run on the way to the table, but never before a guided first game; the table waits and its picture loads meanwhile
  if (PORTAL && !o.learn) { t.hold(true, 'door'); void platform.adBreak('start').then(() => t.hold(false, 'door')); }
  t.start();
  return t;
}

/** Free play against computer players: real rules and bots, no coins, no rank. */
export function startPractice(game: GameId, opts?: LocalOpts['opts'], more: Pick<LocalOpts, 'company' | 'deal' | 'daily' | 'rng'> = {}): void {
  startLocal({ game, kind: 'solo', title: `${gameInfo(game).name} · Practice`, entry: 0, tableId: 'practice', opts, ...more });
}

/** Today's deal: the same cards (or dice) for everyone who plays this game today. */
export function startDaily(game: GameId): void { const day = today(); startPractice(game, undefined, { daily: day, rng: dailyRng(game, day) }); }

/** The guided first game: real cards and players, no clock, and a teacher who explains things as they happen. */
export function startLearning(game: GameId, opts?: LocalOpts['opts']): void {
  startLocal({ game, kind: 'solo', title: `${gameInfo(game).name} · Practice`, entry: 0, tableId: 'practice', opts, learn: true, speed: () => (settings.value.speed === 'step' ? 'step' : 'easy') });
}

export function leaveLocal(): void {
  cur?.leave();
  cur = null;
  setLatestTable(null);
  tableGone.value++;
}

/** Table calls while a local table runs; undefined when the call is not for it. */
export function localCall(m: string, a: any): { ok: boolean; err?: string; data?: unknown } | undefined {
  if (!cur || !m.startsWith('table.')) return undefined;
  switch (m) {
    case 'table.act': { const e = cur.act(a?.a); return e ? { ok: false, err: e } : { ok: true }; }
    case 'table.next': cur.next(); return { ok: true };
    case 'table.pace': return { ok: true };
    case 'table.leave': leaveLocal(); return { ok: true };
    case 'table.emote': push({ ...cur.view({ k: 'emote', seat: 0, emote: String(a?.emote ?? '') }) }); return { ok: true };
    case 'table.get': return { ok: true, data: cur.view({ k: 'sync' }) };
    case 'table.rejoin': return { ok: true };
    default: return undefined;
  }
}

if (import.meta.env.DEV || import.meta.env.VITE_TEST) (globalThis as any).tmLocal = localTable;
