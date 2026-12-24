/**
 * What is different when the game runs on a game portal (GamePix, Y8, Poki, CrazyGames).
 * This file is loaded before everything else and trims the shared lists, so the rest of the game
 * simply never sees what a portal does not take. The plain web and server builds are untouched.
 *
 * Poki, Y8 and CrazyGames (made for players from 13) take nothing that looks like gambling: no Teen Patti, no Poker, and nobody pays coins to sit down.
 * GamePix takes card rooms, but no religious buildings, dress or signs.
 * All four run on one device against computer players, because there is no game server behind them.
 */
import { GAMES, GAME_INFO } from '../../shared/src/games';
import type { GameId } from '../../shared/src/games/types';
import { ACHIEVEMENTS, MISSIONS } from '../../shared/src/progress';
import { CATALOG } from '../../shared/src/cosmetics';
import { READY } from '../../shared/src/cast';
import { PLACES } from './three/places';

export type PortalId = 'poki' | 'gamepix' | 'y8' | 'crazy';
const ID = import.meta.env.VITE_PLATFORM;
/** the portal this build is for, or null everywhere else */
export const PORTAL: PortalId | null = ID === 'poki' || ID === 'gamepix' || ID === 'y8' || ID === 'crazy' ? ID : null;
/** the game's own page while it has no game server yet (`npm run build:site` without VITE_SERVER_URL) */
export const OWN_PAGE = !PORTAL && !!import.meta.env.VITE_ALONE;
/** no game server behind this build: cups, private tables and the world list are not shown at all */
export const ALONE = !!PORTAL || OWN_PAGE;
/** sitting down costs nothing here; the first two places win coins for the shop */
export const FREE_SEATS = ID === 'poki' || ID === 'y8' || ID === 'crazy';
/** Reward videos. CrazyGames opens a new game without any ads (Basic Launch), so its build leaves the buttons out until VITE_CRAZY_ADS=1. */
export const VIDEOS = ID !== 'crazy' || import.meta.env.VITE_CRAZY_ADS === '1';

/** coins for 1st and 2nd place (or for each winner of a team game) where sitting down is free */
const PRIZE: Record<string, [number, number]> = { haveli: [300, 150], darbar: [800, 400], sheesh: [2_500, 1_200], rang: [8_000, 4_000], taj: [25_000, 12_000] };
export const prizeAt = (tableId: string, team = false): [number, number] => { const [a, b] = PRIZE[tableId] ?? [0, 0]; return team ? [Math.round(a * .75), 0] : [a, b]; };

const inIndia = (() => { try { return /^Asia\/(Kolkata|Calcutta)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { return false; } })();
/** The game a newcomer sees first: one they are likely to know. */
export const FIRST_GAME: GameId = PORTAL && !inIndia ? 'rangoli' : 'callbreak';

const keep = <T>(list: T[], ok: (x: T) => boolean): void => { for (let i = list.length - 1; i >= 0; i--) if (!ok(list[i])) list.splice(i, 1); };

if (OWN_PAGE) {
  keep(MISSIONS, (m) => m.id !== 'friends');
  keep(ACHIEVEMENTS, (a) => a.group !== 'tourney' && a.id !== 'friends');
  keep(CATALOG, (i) => i.rarity !== 'exclusive');
  for (const a of ACHIEVEMENTS) if (a.id === 'master') a.text = 'Reach Master rank';
}

if (PORTAL) {
  const drop: GameId[] = FREE_SEATS ? ['poker', 'teenpatti'] : [];
  keep(GAME_INFO, (g) => !drop.includes(g.id));
  for (const g of drop) delete (GAMES as Partial<typeof GAMES>)[g];
  if (!inIndia) { const order: GameId[] = ['rangoli', 'ludo', 'solitaire', 'callbreak', 'rummy', 'twentynine', 'poker', 'teenpatti']; GAME_INFO.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)); }

  // nothing to do or to win that needs the server or a game that is not here
  const noTask = ['friends', ...(drop.length ? ['hands3', 'poker1', 'tp1'] : [])];
  keep(MISSIONS, (m) => !noTask.includes(m.id));
  keep(ACHIEVEMENTS, (a) => a.group !== 'tourney' && a.id !== 'friends' && !(drop.length && a.id === 'hands25'));
  keep(CATALOG, (i) => i.rarity !== 'exclusive');
  const n = GAME_INFO.length; const ids = GAME_INFO.map((g) => g.id);
  for (const a of ACHIEVEMENTS) {
    if (a.id === 'variety') { a.text = `Win at all ${n} games`; a.check = (s) => ids.every((g) => (s.per?.[g]?.w ?? 0) > 0); }
    if (a.id === 'explorer') { a.text = `Play all ${n} games`; a.check = (s) => ids.every((g) => (s.per?.[g]?.g ?? 0) > 0); }
    if (a.id === 'master') a.text = 'Reach Master rank';
  }

  // the people: number 23 is dressed as a god for the stage and stays at home on every portal
  const away = ID === 'gamepix' ? [3, 5, 9, 13, 17, 22, 23] : [23];
  keep(READY, (i) => !away.includes(i));

  // the places: only those of the games that are here, and on GamePix none with a temple or a tomb
  const at = (id: string) => PLACES.find((p) => p.id === id)!;
  if (ID === 'gamepix') {
    PLACES[PLACES.indexOf(at('bishnupur'))] = { ...at('kolkata'), game: 'callbreak', photo: 'subah' };
    PLACES[PLACES.indexOf(at('varanasi'))] = { ...at('jaipur'), game: 'rangoli', photo: 'dopahar' };
  }
  keep(PLACES, (p) => !!p.game && !drop.includes(p.game));
}

/** The portal's page around the game must not scroll while someone plays. Lists inside the game still do. */
export function keepPageStill(): void {
  const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input, select, textarea');
  addEventListener('keydown', (e) => {
    if (typing(e.target)) return;
    const onButton = e.target instanceof HTMLElement && !!e.target.closest('button, a');
    if ((e.key === ' ' && !onButton) || e.key.startsWith('Arrow')) e.preventDefault();
  });
  addEventListener('wheel', (e) => {
    for (let el = e.target as HTMLElement | null; el && el !== document.body; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return;
    e.preventDefault();
  }, { passive: false });
}
