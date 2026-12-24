import { signal } from '@preact/signals';
import type { ComponentChildren, FunctionComponent } from 'preact';
import type { TableEvent, TableView } from '../../../shared/src/protocol';
import type { GameId } from '../../../shared/src/games/types';
import { keep, pref, prefs, setPref, store } from '../prefs';
import { isLocal, localTable } from '../practice';
import { settings, toast } from '../store';
import { isQuiet } from '../audio';
import { lang, tr } from '../i18n';
import type { Story } from '../boards/say';
import { today } from './deals';
import { ITEM } from '../../../shared/src/cosmetics';

/**
 * "Khaas": what a game offers beyond its first table. Everything here is behind one button, so a
 * new player's table stays clean. Each game says what it has (extras), which rare plays it keeps
 * in the album (moments), what it writes in the record book, what a player's card shows, and what
 * may play by itself. Nothing here shows a hidden card at a table with other people: whatever needs
 * the computer's knowledge works in practice only.
 */
export type Sec = 'look' | 'show' | 'auto' | 'free' | 'mine';
export interface Extra {
  id: string; ic: string; label: string; note?: string; sec: Sec; kind: 'panel' | 'toggle' | 'pick' | 'go';
  /** a toggle's or a pick's state before the player touches it */
  def?: unknown;
  opts?: [string, string][];
  Panel?: FunctionComponent<{ t: TableView }>;
  go?: (t: TableView) => void;
  /** why it cannot be used right now */
  off?: string | null;
}
export interface Moment { id: string; name: string; note: string; hit: (t: TableView, prev: TableView | null) => boolean }
export interface Rec { id: string; label: string; val: (t: TableView) => number | null; low?: boolean; show?: (n: number) => ComponentChildren }
export interface Khaas {
  extras: (t: TableView) => Extra[];
  moments: () => Moment[];
  records: () => Rec[];
  facts: (t: TableView, seat: number) => [string, ComponentChildren][];
  /** a move the player has asked the table to make by itself */
  auto?: (t: TableView) => { a: unknown; ms: number } | null;
}

/** practice at this device: help from the computer and turning back are allowed */
export const free = (t: TableView): boolean => t.kind === 'solo' && t.entry === 0 && isLocal();
export const on = (g: GameId | 'all', id: string, def = false): boolean => pref<boolean>(g, id, def);

/* ------------------------------------------------------------------ what happened so far */

export interface Beat { e: TableEvent; g: any; turn: number }
export const tape = signal<{ id: string; l: Beat[] }>({ id: '', l: [] });
const FRESH = new Set(['start', 'deal', 'redeal']);
export function record(t: TableView): void {
  const e = t.ev; let l = tape.value.id === t.id ? tape.value.l : [];
  if (e.k === 'back') { let i = l.length - 1; while (i >= 0 && !(l[i].e.seat === t.you && l[i].turn !== undefined && !FRESH.has(l[i].e.k))) i--; l = i >= 0 ? l.slice(0, i) : l; }
  else if (e.k === 'again') { let i = l.length - 1; while (i >= 0 && !FRESH.has(l[i].e.k)) i--; l = l.slice(0, i + 1); }
  else l = [...l.slice(-1400), { e, g: t.g, turn: t.turn }];
  tape.value = { id: t.id, l };
}
export const beats = (t: TableView): Beat[] => (tape.value.id === t.id ? tape.value.l : []);
/** the beats of the round being played */
export function round(t: TableView): Beat[] { const l = beats(t); let i = l.length - 1; while (i > 0 && !FRESH.has(l[i].e.k)) i--; return l.slice(Math.max(0, i)); }

/* ------------------------------------------------------------------ a card chosen before the turn */

export const queued = signal<number | null>(null);
/** a move chosen before the turn (Teen Patti, Poker) */
export const early = signal<{ id: string; at: string } | null>(null);
export function clearQueue(): void { queued.value = null; early.value = null; }
/** which light a card in the hand wears: the computer's idea is green, a card chosen early or a sure winner gold */
export const lit = (c: number, idea: boolean, boss = false): { glow: number; gc: string } => (idea ? { glow: .9, gc: '#8fe36a' } : queued.value === c ? { glow: .9, gc: '#ffcf5a' } : boss ? { glow: .42, gc: '#ffcf5a' } : { glow: 0, gc: '#8fe36a' });
/** the chosen card if it may be played now, or the only one that may */
export function autoCard(g: GameId, legal: number[]): { card: number; ms: number } | null {
  const q = queued.value;
  if (q !== null) { queued.value = null; if (legal.includes(q)) return { card: q, ms: 420 }; toast(tr('The card you chose does not fit now', 'Chuna hua patta ab nahi chalega'), 'info', 2200); }
  return legal.length === 1 && on(g, 'single') ? { card: legal[0], ms: 900 } : null;
}

/* ------------------------------------------------------------------ a shuffle everyone gets */

export type Daily = Record<string, { place: number; won: boolean; score?: number }>;
export const dailyOf = (g: GameId): Daily => store<Daily>(`daily.${g}`, {});
export function dailyRun(d: Daily): number { let n = 0; const x = new Date(); if (!d[today(x)]) x.setDate(x.getDate() - 1); while (d[today(x)]) { n++; x.setDate(x.getDate() - 1); } return n; }

/* ------------------------------------------------------------------ the record book and the album */

export interface Book { played: number; won: number; run: number; best: number; vals: Record<string, number> }
export const bookOf = (g: GameId): Book => store<Book>(`book.${g}`, { played: 0, won: 0, run: 0, best: 0, vals: {} });
export const albumOf = (g: GameId): Record<string, [number, string]> => store(`album.${g}`, {});
let booked = '';
const wonIt = (t: TableView): boolean => { const r = t.result; return !!r && (r.winners ? r.winners.includes(t.you) : t.game === 'solitaire' ? !!r.won : r.order[0] === t.you); };
/** Writes a finished game in the book. A turned-back practice game counts as played but sets no records. */
export function write(t: TableView, k: Khaas): void {
  if (booked === t.id || !t.result) return; booked = t.id; const lt = isLocal() ? localTable() : null; if (lt?.o.learn) return;
  const b = bookOf(t.game), won = wonIt(t); const clean = !lt?.backs; b.played++; if (won) { b.won++; if (clean) b.run++; } else b.run = 0; b.best = Math.max(b.best, b.run);
  if (clean) for (const r of k.records()) { const v = r.val(t); if (v === null || !Number.isFinite(v)) continue; const old = b.vals[r.id]; if (old === undefined || (r.low ? v < old : v > old)) b.vals[r.id] = v; }
  keep(`book.${t.game}`, b);
  if (lt?.o.daily) { const d = dailyOf(t.game); if (!d[lt.o.daily]) { d[lt.o.daily] = { place: Math.max(0, t.result.order.indexOf(t.you)) + 1, won, score: t.game === 'solitaire' ? t.g.score : undefined }; const days = Object.keys(d).sort().slice(-60); keep(`daily.${t.game}`, Object.fromEntries(days.map((x) => [x, d[x]]))); toast(tr("Today's deal is on your sheet", 'Aaj ki deal tumhare khaate mein likh di'), 'good'); } }
}
export function spot(t: TableView, prev: TableView | null, k: Khaas): void {
  const lt = isLocal() ? localTable() : null; if (lt?.o.learn || lt?.backs) return; const a = albumOf(t.game); let n = 0;
  for (const m of k.moments()) { let hit = false; try { hit = m.hit(t, prev); } catch { /* a view without the piece it looks for */ } if (!hit) continue; const old = a[m.id]; a[m.id] = [(old?.[0] ?? 0) + 1, old?.[1] ?? today()]; n++; toast(old ? tr(`${m.name} again! (${a[m.id][0]})`, `Phir se ${m.name}! (${a[m.id][0]})`) : tr(`New in your album: ${m.name}`, `Kamaal! Album mein naya: ${m.name}`), 'good', 3600); }
  if (n) keep(`album.${t.game}`, a);
}

/* ------------------------------------------------------------------ the table speaks */

export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
/** the words of a sentence that has small pictures of cards in it */
export function plain(v: ComponentChildren): string {
  if (v === null || v === undefined || typeof v === 'boolean') return ''; if (typeof v === 'string' || typeof v === 'number') return String(v); if (Array.isArray(v)) return v.map(plain).join('');
  const x = v as any; if (typeof x.type === 'function') { try { return plain(x.type(x.props)); } catch { return ''; } } if (x.props?.['aria-label']) return ` ${x.props['aria-label']} `; return plain(x.props?.children);
}
let voice: SpeechSynthesisVoice | null | undefined;
export function speak(s: Story, now = true): void {
  if (!canSpeak || !settings.value.sound || isQuiet() || !on('all', 'voice')) return; const syn = window.speechSynthesis;
  if (!voice) { const l = syn.getVoices(); voice = l.find((x) => x.lang.replace('_', '-') === (lang.value === 'hi' ? 'hi-IN' : 'en-IN')) ?? l.find((x) => x.lang.startsWith('en')) ?? null; }
  if (now) syn.cancel(); const u = new SpeechSynthesisUtterance(plain(s.text).replace(/\s+/g, ' ').trim()); if (voice) { u.voice = voice; u.lang = voice.lang; } u.rate = settings.value.speed === 'fast' ? 1.25 : 1; syn.speak(u);
}
export const canBuzz = typeof navigator !== 'undefined' && 'vibrate' in navigator && typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const buzz = (): void => { if (canBuzz && on('all', 'buzz', true)) try { navigator.vibrate(60); } catch { /* not allowed */ } };

/* ------------------------------------------------------------------ small pieces for the panels */

export const pct = (x: number): string => `${Math.round(x * 100)}%`;
export function Bars({ rows, max }: { rows: { name: ComponentChildren; v: number; text?: ComponentChildren; me?: boolean; c?: string }[]; max?: number }) {
  const m = max ?? Math.max(1, ...rows.map((r) => r.v)); return <div class="kh-bars">{rows.map((r) => <div class={r.me ? 'me' : ''}><span>{r.name}</span><i><b style={{ width: `${Math.max(0, Math.min(100, r.v / m * 100))}%`, background: r.c }} /></i><em>{r.text ?? r.v}</em></div>)}</div>;
}
/** two or three big numbers in a row */
export function Nums({ items }: { items: [ComponentChildren, ComponentChildren][] }) { return <div class="kh-nums">{items.map(([v, l]) => <div><b>{v}</b><span>{l}</span></div>)}</div>; }
export const Empty = ({ children }: { children: ComponentChildren }) => <p class="kh-empty">{children}</p>;
export { keep, pref, prefs, setPref, store };
export { seeded, today } from './deals';

/** the look of the cards: the player's own, or one colour for each suit where they asked for it */
export const faceOf = (g: GameId, face: string): string => {
  const dark = settings.value.cards === 'dark'; if (g === 'rangoli') return (dark ? 'dark-' : '') + (on(g, 'signs') ? 'signs' : 'classic');
  if (on(g, 'four')) return dark ? 'dark4' : 'four'; const own = String(ITEM[face]?.p.face ?? 'classic'); return dark && own !== 'midnight' && own !== 'neon' ? 'dark' : own;
};
