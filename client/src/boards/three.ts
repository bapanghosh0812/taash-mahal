import { useState } from 'preact/hooks';
import type { TableView } from '../../../shared/src/protocol';
import type { GameId } from '../../../shared/src/games/types';
import type { At, CardP, Piece } from '../three/pieces';
import { handBox, layHand, type HandBox } from '../three/hand';
import { box } from '../three/host';
import { settings } from '../store';
import { sfx } from '../audio';
import { nope, refuse } from './say';
import { on, queued } from '../khaas/core';
import { latestTable } from '../store';

/** Sizes and spots on the table for the current screen shape. Table units are metres on the cloth. */
export interface Geo { W: number; H: number; tall: boolean; low: boolean; phone: boolean; cs: number; n: number; game: GameId; hand: (n: number) => HandBox; spot: (rel: number, f?: number) => { x: number; z: number }; away: (rel: number) => At }
/** direction of each seat from the middle, on the cloth */
const DIR: Record<number, [number, number][]> = { 1: [[0, 1]], 2: [[0, 1], [0, -1]], 3: [[0, 1], [-.86, -.5], [.86, -.5]], 4: [[0, 1], [-1, 0], [0, -1], [1, 0]], 5: [[0, 1], [-.97, .12], [-.56, -.83], [.56, -.83], [.97, .12]] };
const DIRT: Record<number, [number, number][]> = { ...DIR, 3: [[0, 1], [-.62, -.78], [.62, -.78]], 4: [[0, 1], [-.88, -.25], [0, -1], [.88, -.25]], 5: [[0, 1], [-.92, .0], [-.46, -.89], [.46, -.89], [.92, .0]] };
const HALF: Record<GameId, [number, number]> = { callbreak: [1.0, 1.0], twentynine: [1.02, 1.02], rummy: [1.26, .88], poker: [1.32, .84], teenpatti: [1.02, 1.02], ludo: [1, 1], rangoli: [1.0, 1.0], solitaire: [1.45, .84] };
export function geoOf(game: GameId, n: number): Geo {
  const b = box.value; const tall = b.tall; const turned = tall && (game === 'poker' || game === 'rummy' || game === 'solitaire'); let [hx, hz] = HALF[game]; if (turned) [hx, hz] = [hz, hx];
  const d = (tall ? DIRT : DIR)[n] ?? DIR[4];
  return { ...b, n, game, cs: b.phone ? (tall ? 1.74 : 1.86) : tall ? 1.42 : b.low ? 1.12 : 1.06, hand: (k) => handBox(k, b.W, b.H), spot: (rel, f = .6) => { const v = d[rel] ?? d[0]; const p = { x: v[0] * hx * f, z: v[1] * hz * f }; return p; }, away: (rel) => ({ on: 'seat', seat: rel, i: 0, n: 1, s: .4 }) };
}
/** how far the cards of a trick lie from the middle: further when the cards are bigger */
export const trickGap = (g: Geo) => (g.phone ? (g.tall ? { x: 1.2, z: 1.42 } : { x: 1.6, z: 1.22 }) : g.tall ? { x: .98, z: 1.12 } : { x: 1, z: 1 });
/** from the pack in the middle of the table */
export const fromDeck = (i = 0): At => ({ on: 'table', x: 0, z: 0, y: .02 + i * .001, up: false, s: 1 });

/** Face-down cards the other players hold. */
export function heldCards(o: { seat: number; rel: number; n: number; key: string; deal?: (i: number) => number; max?: number; from?: At }): Piece[] {
  const n = Math.min(o.n, o.max ?? 13); return Array.from({ length: n }, (_, i): CardP => ({ t: 'card', k: `${o.key}h${o.seat}-${i}`, c: -1, at: { on: 'seat', seat: o.rel, i, n }, from: o.deal ? o.from ?? fromDeck() : undefined, delay: o.deal?.(i), exit: null, dur: .42, arc: .3 }));
}

/** Taps on your own cards: tap once to lift and again to play, or play at once with One-tap on. */
export function useHand<T extends string | number = string>(active: boolean, legal: ((k: T) => boolean) | null, play: (k: T) => void, why?: (k: T) => unknown) {
  const [lift, setLift] = useState<T | null>(null);
  const tap = (k: T) => { if (!active) { sfx.click(); if (typeof k === 'number' && latestTable && on(latestTable.game, 'queue')) { queued.value = queued.value === k ? null : k; setLift(null); return; } setLift(lift === k ? null : k); return; } if (legal && !legal(k)) { sfx.error(); setLift(null); const w = why?.(k); if (w) refuse(w as never); return; } nope.value = null; if (settings.value.oneTap || lift === k) { setLift(null); play(k); return; } sfx.click(); setLift(k); };
  return { lift, setLift, tap };
}
export { layHand };
export const isDeal = (t: TableView) => t.ev.k === 'deal' || t.ev.k === 'start' || t.ev.k === 'redeal' || t.ev.k === 'again';
