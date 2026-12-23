import type { ComponentChildren, JSX } from 'preact';
import { signal } from '@preact/signals';
import type { TableView } from '../../../shared/src/protocol';
import { SUIT_PATH } from '../art/suits';
import { tr } from '../i18n';
import { fmt } from '../ui/bits';

/**
 * How the table talks. After every move a board gives one Story: who did what, and when something
 * was won, why it was won and what they got. The shell shows it on the board over the table, pops
 * the gains on the name plates and keeps it in the table log.
 */
export interface Gain { seat: number; text: ComponentChildren; good?: boolean }
export interface Story {
  /** whose face goes with it */
  seat?: number;
  text: ComponentChildren;
  /** the reason, in plain words */
  why?: ComponentChildren;
  /** win: somebody got something. bad: somebody lost something. ask: they wait for an answer */
  tone?: 'move' | 'win' | 'bad' | 'ask';
  gains?: Gain[];
  /** the second half, told a moment later when the last card has landed: who won it */
  then?: Story;
}

export const nameOf = (t: TableView, s: number): string => (s === t.you ? tr('You', 'Tum') : t.seats[s]?.name ?? `Seat ${s + 1}`);
/** the same name in the middle of a sentence */
export const nm = (t: TableView, s: number): string => (s === t.you ? tr('you', 'tum') : nameOf(t, s));
/** Hinglish: the doer ("Meera ne"), the receiver ("Meera ko") and the owner ("Meera ka") */
export const ne = (t: TableView, s: number): string => (s === t.you ? 'Tumne' : `${nameOf(t, s)} ne`);
export const ko = (t: TableView, s: number): string => (s === t.you ? 'Tumhe' : `${nameOf(t, s)} ko`);
export const ka = (t: TableView, s: number, g: 'ka' | 'ke' | 'ki' = 'ka'): string => (s === t.you ? { ka: 'Tumhara', ke: 'Tumhare', ki: 'Tumhari' }[g] : `${nameOf(t, s)} ${g}`);
export const low = (x: string): string => x.replace(/^(Tum|You)/, (m) => m.toLowerCase());
export const list = (xs: string[]): string => (xs.length < 2 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')} ${tr('and', 'aur')} ${xs[xs.length - 1]}`);
/** "You win" and "Meera wins" */
export const vb = (t: TableView, s: number, you: string, other: string): string => (s === t.you ? you : other);

/* ---------- cards in a sentence ---------- */
export const SUITS_EN = ['spades', 'hearts', 'clubs', 'diamonds'], SUIT_EN = ['spade', 'heart', 'club', 'diamond'];
/** what card players at home call the suits */
export const SUITS_HI = ['Hukum', 'Paan', 'Chidi', 'Eent'];
export const suits = (s: number): string => tr(SUITS_EN[s], SUITS_HI[s]);
export const suit1 = (s: number): string => tr(SUIT_EN[s], SUITS_HI[s]);
export const RANK1 = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const RANK_EN = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King', 'Ace'];
export const RANK_HI = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Ghulam', 'Rani', 'Raja', 'Ikka'];
export const rankWord = (r: number): string => tr(RANK_EN[r], RANK_HI[r]);
export const SuitIc = ({ s }: { s: number }): JSX.Element => <svg class={'si s' + s + (s % 2 ? ' r' : ' k')} viewBox="0 0 100 100" aria-label={suits(s)} role="img"><path d={SUIT_PATH[s]} /></svg>;
/** a small picture of a card inside a sentence: no word to know, just the card */
export const K = ({ c }: { c: number }): JSX.Element => <span class={'ck s' + Math.floor(c / 13) + (Math.floor(c / 13) % 2 ? ' r' : '')} aria-label={tr(`${RANK_EN[c % 13 + 2]} of ${SUITS_EN[Math.floor(c / 13)]}`, `${SUITS_HI[Math.floor(c / 13)]} ka ${RANK_HI[c % 13 + 2]}`)}>{RANK1[c % 13 + 2]}<svg viewBox="0 0 100 100" aria-hidden="true"><path d={SUIT_PATH[Math.floor(c / 13)]} /></svg></span>;
/** a small sign for an amount of chips */
export const Amt = ({ n }: { n: number }): JSX.Element => <span class="amt">{fmt(n)}</span>;

/* ---------- why a move was refused ---------- */
export const nope = signal<{ text: ComponentChildren; key: number } | null>(null);
let nopeT = 0;
export function refuse(text: ComponentChildren): void { nope.value = { text, key: Date.now() }; clearTimeout(nopeT); nopeT = window.setTimeout(() => { nope.value = null; }, 3600); }

/* ---------- a suggested move (practice only) ---------- */
/** `card`: the card to light up; any other move is only said in words */
export interface Advice { text: ComponentChildren; card?: number | string; act: unknown }
export const advice = signal<Advice | null>(null);
