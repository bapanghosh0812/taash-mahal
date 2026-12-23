import { signal } from '@preact/signals';
import type { GameId } from '../../shared/src/games/types';

/** Choices that belong to one game (how the hand is sorted, what is marked, what plays by itself), kept on this device. */
const KEY = 'tm_prefs';
const read = (): Record<string, unknown> => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
export const prefs = signal<Record<string, unknown>>(read());
export const pref = <T>(g: GameId | 'all', id: string, def: T): T => (prefs.value[`${g}.${id}`] as T) ?? def;
export function setPref(g: GameId | 'all', id: string, v: unknown): void { prefs.value = { ...prefs.value, [`${g}.${id}`]: v }; try { localStorage.setItem(KEY, JSON.stringify(prefs.value)); } catch { /* private mode */ } }
/** things that grow: records, moments, daily results */
export function store<T>(id: string, def: T): T { try { const x = localStorage.getItem('tm_' + id); return x ? JSON.parse(x) as T : def; } catch { return def; } }
export function keep(id: string, v: unknown): void { try { localStorage.setItem('tm_' + id, JSON.stringify(v)); } catch { /* private mode */ } }
