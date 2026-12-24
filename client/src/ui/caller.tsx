import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { sfx } from '../audio';
import { act } from '../net';
import { PORTAL } from '../portal';
import { platform } from '../platform';
import { localTable } from '../practice';
import { lang, setLang, tr, type Lang } from '../i18n';
import { saveSettings, serverNow, settings } from '../store';
import type { Story } from '../boards/say';
import type { TableView } from '../../../shared/src/protocol';
import type { Speed } from '../../../shared/src/pace';
import { Avatar } from './bits';
import { Icon } from './icons';

/** The board over the table that tells the game: what just happened, who won it and why, and whose turn it is now. */
export function Caller({ view, story, k, left, secs }: { view: TableView; story: Story | null; k: number; left: number | null; secs: number }) {
  const s = story?.seat !== undefined ? view.seats[story.seat] : null; const mine = view.turn === view.you && view.turn >= 0; const ts = view.turn >= 0 ? view.seats[view.turn] : null; const rest = view.rest;
  const tone = story?.tone ?? 'move'; const me = story?.seat === view.you;
  return (
    <div class={`caller ${tone}${me ? ' me' : ''}`}>
      {s ? <div class="cl-face" key={`f${story!.seat}`}><Avatar avatar={s.avatar} frame={s.frame} size={48} /></div> : <div class="cl-face sign"><Icon name="cards" size={26} /></div>}
      <div class="cl-tx" key={k} role="status" aria-live="polite">
        <b>{story?.text ?? (view.game === 'ludo' ? tr('The game starts', 'Khel shuru') : tr('The cards are being dealt', 'Patte bant rahe hain'))}</b>
        {story?.why && <span>{story.why}</span>}
      </div>
      {rest && !rest.gate && rest.endsAt > 0
        ? <button class="cl-next" onClick={() => { sfx.click(); void act('table.next'); }} aria-label={tr('Go on', 'Aage badho')} style={{ '--ms': `${rest.ms}ms` } as JSX.CSSProperties}><i /><Icon name="next" size={20} /><small>{tr('Next', 'Aage')}</small></button>
        : ts && <div class={'cl-turn' + (mine ? ' mine' : '')}><Avatar avatar={ts.avatar} size={36} timer={left} /><small>{mine ? tr('Your turn', 'Tumhari baari') : tr(`${ts.name}'s turn`, `${ts.name} ki baari`)}</small>{left !== null && secs <= 10 && <em>{secs}</em>}</div>}
    </div>
  );
}

/** The end of a round is a natural break: on a portal an ad may run before the next one, but not while someone is still learning. */
let going = false;
async function goOn(view: TableView) { if (going) return; going = true; sfx.click(); const lt = localTable(); if (PORTAL && lt && !lt.o.learn && view.turn < 0) await platform.adBreak('next'); going = false; if (!lt || lt === localTable()) void act('table.next'); }

/** A finished round stays up until the player taps this. With other people at the table it also shows who is ready and the time left. */
export function GoOn({ view, label, children }: { view: TableView; label: string; children?: ComponentChildren }) {
  const r = view.rest!; const [, tick] = useState(0); const done = r.done.includes(view.you), many = r.need.length > 1;
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 250); return () => clearInterval(i); }, []);
  const left = r.endsAt ? Math.max(0, Math.ceil((r.endsAt - serverNow()) / 1000)) : 0;
  return (
    <div class="go-on">
      {children}
      <button class="btn green" disabled={done} onClick={() => void goOn(view)}>{done ? tr('Waiting for the others', 'Baaki logon ka intezaar') : label}<Icon name="next" size={22} /></button>
      {(many || left > 0) && <small>{many ? tr(`${r.done.length} of ${r.need.length} ready`, `${r.need.length} mein se ${r.done.length} taiyar`) : ''}{many && left ? ', ' : ''}{left ? tr(`goes on in ${left}s`, `${left}s mein khud aage`) : ''}</small>}
    </div>
  );
}

export const SPEED_NAME = (s: Speed): string => ({ step: tr('One move at a time', 'Ek ek chaal'), easy: tr('Relaxed', 'Aaram se'), normal: tr('Normal', 'Normal'), fast: tr('Fast', 'Tez') })[s];
const SPEED_NOTE = (s: Speed): string => ({ step: tr('Every computer move waits for your tap.', 'Computer ki har chaal tumhare tap ka intezaar karti hai.'), easy: tr('Time to read every move. Good for learning.', 'Har chaal padhne ka time. Seekhne ke liye sabse accha.'), normal: tr('Like a table at home.', 'Ghar ki table jaisa.'), fast: tr('For players who know the game well.', 'Jo khel acche se jaante hain, unke liye.') })[s];
/** How fast the computer players move and how long results stay up. */
export function SpeedPick({ note = true }: { note?: boolean }) {
  const now = settings.value.speed;
  return <><div class="seg speed-seg" role="radiogroup" aria-label={tr('Speed of play', 'Khel ki raftaar')}>{(['step', 'easy', 'normal', 'fast'] as Speed[]).map((s) => <button key={s} role="radio" aria-checked={now === s} class={now === s ? 'on' : ''} onClick={() => { sfx.click(); saveSettings({ speed: s }); void act('table.pace', { speed: s }); }}>{SPEED_NAME(s)}</button>)}</div>{note && <p class="small">{SPEED_NOTE(now)}</p>}</>;
}
/** Cards for tired eyes: matt cream by default, brighter for sunlight, dark for the evening. */
export function CardsPick() {
  const now = settings.value.cards, P = [['soft', tr('Soft', 'Halke')], ['bright', tr('Bright', 'Chamakdar')], ['dark', tr('Dark', 'Gehre')]] as const;
  return <div class="seg" role="radiogroup" aria-label={tr('Cards', 'Patte')}>{P.map(([k, n]) => <button key={k} role="radio" aria-checked={now === k} class={now === k ? 'on' : ''} onClick={() => { sfx.click(); saveSettings({ cards: k }); }}>{n}</button>)}</div>;
}
export function LangPick() {
  return <div class="seg" role="radiogroup" aria-label="Language">{([['hi', 'Hinglish'], ['en', 'English']] as [Lang, string][]).map(([l, n]) => <button key={l} role="radio" aria-checked={lang.value === l} class={lang.value === l ? 'on' : ''} onClick={() => { sfx.click(); setLang(l); }}>{n}</button>)}</div>;
}
/** a plain row in the table menu */
export const MenuBtn = ({ ic, children, onClick, on }: { ic: string; children: ComponentChildren; onClick: () => void; on?: boolean }) => <button class={on ? 'on' : ''} onClick={() => { sfx.click(); onClick(); }}><Icon name={ic} size={26} /><span>{children}</span></button>;
