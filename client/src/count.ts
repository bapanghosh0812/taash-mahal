import { effect } from '@preact/signals';
import { isLocal } from './practice';
import { platform } from './platform';
import { latestTable, screen, tableInbox } from './store';
import { tell } from './net';

/**
 * Tells our own game server how long the game was really in use, for the owner's daily report.
 * Only on the game's own page: portal builds do not contain this file. No name and nothing typed is sent, only seconds per game.
 */
const IDLE = 120_000;     // no tap, key or mouse for this long: nobody is playing
const STEP = 5;
let touched = Date.now();
let secs: Record<string, number> = {};
let done: Record<string, number> = {};
let last = '';

const where = () => ((screen.value === 'game' || screen.value === 'private') && latestTable ? latestTable.game : 'lobby');

function flush(): void {
  if (!Object.keys(secs).length && !Object.keys(done).length) return;
  if (tell({ t: 'here', s: secs, ...(Object.keys(done).length ? { n: done } : {}) })) { secs = {}; done = {}; }
}

export function startCount(): void {
  if (platform.id !== 'web') return;
  for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) addEventListener(e, () => { touched = Date.now(); }, { passive: true, capture: true });
  let at = Date.now(), n = 0;
  setInterval(() => {
    const t = Date.now(), dt = Math.min(STEP * 2, Math.round((t - at) / 1000));   // a sleeping phone does not count
    at = t;
    if (!document.hidden && t - touched < IDLE) secs[where()] = (secs[where()] ?? 0) + dt;
    n++;
    if (n === 2 || n === 6 || n % 12 === 0) flush();                               // after 10 and 30 seconds, then every minute
  }, STEP * 1000);
  document.addEventListener('visibilitychange', () => { touched = Date.now(); if (document.hidden) flush(); });
  addEventListener('pagehide', flush);
  // a practice game runs in this browser, so only this browser knows that it was finished
  effect(() => {
    const v = tableInbox.value.at(-1);
    if (!v || !v.over || !isLocal() || v.id + ':' + v.game === last) return;
    last = v.id + ':' + v.game;
    if (v.game === 'solitaire' && !v.result?.won) return;                          // given up, not finished
    done[v.game] = (done[v.game] ?? 0) + 1;
  });
}
