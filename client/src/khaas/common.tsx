import type { Extra, Khaas } from './core';
import { albumOf, bookOf, canBuzz, canSpeak, dailyOf, dailyRun, free, today, Empty, Nums } from './core';
import { localTable, startDaily, startPractice } from '../practice';
import { LEVELS, type Level } from '../../../shared/src/games/level';
import type { GameId } from '../../../shared/src/games/types';
import type { TableView } from '../../../shared/src/protocol';
import { K, nameOf } from '../boards/say';
import { cardPic, rangCell } from '../three/deck';
import { CardSvg } from '../ui/bits';
import { Icon } from '../ui/icons';
import { sfx } from '../audio';
import { lang, tr } from '../i18n';

export const LEVEL_NAME = (l: Level): string => ({ easy: tr('Easy', 'Aasan'), normal: tr('Normal', 'Normal'), strong: tr('Tough', 'Pakka') })[l];
const cardGame = (g: GameId) => g !== 'ludo' && g !== 'rangoli';

/** One card in a panel, from the game's own deck. */
export function Face({ g, c, dim, win }: { g: GameId; c: number; dim?: boolean; win?: boolean }) {
  const cls = 'kh-card' + (dim ? ' dim' : '') + (win ? ' win' : '');
  if (g === 'rangoli') return <span class={cls}><img src={cardPic('rang', rangCell(c))} alt="" draggable={false} /></span>;
  return <span class={cls}>{c >= 104 ? <img src={cardPic('joker', c === 105 ? 1 : 0)} alt="Joker" draggable={false} /> : <CardSvg card={c % 52} />}</span>;
}

/** Practice, after a round: what everybody was dealt. */
function AllHands({ t }: { t: TableView }) {
  const s = localTable()?.dealtState(); if (!s) return <Empty>{tr('Nothing to show yet.', 'Abhi dikhane ko kuch nahi.')}</Empty>;
  const hands: number[][] = t.game === 'callbreak' ? s.g.hands : t.game === 'poker' ? s.hole : t.game === 'teenpatti' ? s.cards : t.game === 'twentynine' ? s.hands.map((h: number[], i: number) => (h.length > 4 ? h : [...h, ...(s.rest ?? []).slice(i * 4, i * 4 + 4)])) : s.hands;
  const sorted = (h: number[]) => [...h].sort((a, b) => a - b);
  return <div class="kh-hands"><p class="small">{tr('What each player was dealt this round. Look where a different card would have changed it.', 'Is round mein kisko kaun se patte mile the. Dekho kahan alag khelte toh baat badal jaati.')}</p>{hands.map((h, i) => h?.length ? <div class={i === t.you ? 'me' : ''}><b>{nameOf(t, i)}</b><div class="kh-row">{sorted(h).map((c) => <Face g={t.game} c={c} />)}</div></div> : null)}</div>;
}

function DailyPanel({ t }: { t: TableView }) {
  const d = dailyOf(t.game), run = dailyRun(d), now = today(); const days = Array.from({ length: 7 }, (_, i) => { const x = new Date(); x.setDate(x.getDate() - 6 + i); return x; }); const done = d[now]; const here = localTable()?.o.daily === now;
  return (
    <div class="kh-daily">
      <p>{t.game === 'ludo' ? tr('Today the dice fall the same way for everyone who plays this game. Your first try goes on the sheet.', 'Aaj is game mein sabke paase ek hi kram mein girenge. Pehli koshish khaate mein likhi jaayegi.') : tr('Today everyone who plays this game gets the same cards. Your first try goes on the sheet.', 'Aaj is game mein sabko wahi patte milenge. Pehli koshish khaate mein likhi jaayegi.')}</p>
      <div class="kh-week">{days.map((x) => { const r = d[today(x)]; return <div class={(r ? (r.won ? 'won' : 'done') : '') + (today(x) === now ? ' now' : '')}><small>{x.toLocaleDateString('en-IN', { weekday: 'short' })}</small><b>{r ? (r.won ? <Icon name="check" size={20} /> : r.place) : x.getDate()}</b></div>; })}</div>
      <Nums items={[[run, tr('days in a row', 'din lagataar')], [Object.values(d).filter((x) => x.won).length, tr('won', 'jeete')], [Object.keys(d).length, tr('played', 'khele')]]} />
      <button class="btn gold kh-main" disabled={here} onClick={() => { sfx.click(); startDaily(t.game); }}>{here ? tr("You are playing today's deal", 'Aaj ki deal abhi chal rahi hai') : done ? tr("Play today's deal again", 'Aaj ki deal phir se khelo') : tr("Play today's deal", 'Aaj ki deal khelo')}</button>
      {!here && !t.over && <p class="small center">{tr('The game on the table now will end.', 'Table pe abhi ka game band ho jaayega.')}</p>}
    </div>
  );
}

const bookPanel = (k: Khaas) => function BookPanel({ t }: { t: TableView }) {
  const b = bookOf(t.game); const rs = k.records();
  return b.played ? <div><Nums items={[[b.played, tr('games', 'game khele')], [b.won, tr('won', 'jeete')], [b.best, tr('best run of wins', 'sabse lambi jeet ki ladi')]]} /><div class="kh-recs">{rs.map((r) => <div><span>{r.label}</span><b>{b.vals[r.id] === undefined ? tr('not yet', 'abhi nahi') : r.show ? r.show(b.vals[r.id]) : b.vals[r.id]}</b></div>)}</div><p class="small">{tr('Kept on this device. Games where you took a move back set no records.', 'Isi phone ya computer pe rehta hai. Jis game mein chaal wapas li, usse record nahi banta.')}</p></div>
    : <Empty>{tr('Finish one game and your records start here.', 'Ek game poora khelo, tumhare record yahin se shuru honge.')}</Empty>;
};
const albumPanel = (k: Khaas) => function AlbumPanel({ t }: { t: TableView }) {
  const a = albumOf(t.game); const ms = k.moments(); const n = ms.filter((m) => a[m.id]).length;
  return <div><p>{tr(`${n} of ${ms.length} found. These are plays people talk about after the game.`, `${ms.length} mein se ${n} mile. Yeh woh chaal hain jinki baat game ke baad bhi hoti hai.`)}</p><div class="kh-album">{ms.map((m) => { const x = a[m.id]; return <div class={x ? 'got' : ''}><Icon name={x ? 'star' : 'lock'} size={26} /><b>{m.name}</b><span>{m.note}</span>{x && <small>{x[0] > 1 ? tr(`${x[0]} times, first on ${x[1]}`, `${x[0]} baar, pehli baar ${x[1]}`) : x[1]}</small>}</div>; })}</div></div>;
};

/** What every game has, each with its own content: practice tools, the day's deal, the record book, the album. */
export function shared(t: TableView, k: Khaas): Extra[] {
  const lt = localTable(); const pr = free(t); const g = t.game; const over = t.over || !!t.rest?.gate; const x: Extra[] = [];
  if (pr && g !== 'solitaire') {
    x.push({ id: 'level', ic: 'friends', sec: 'free', kind: 'pick', def: 'normal', label: tr('How well the computer plays', 'Computer kitna accha khele'), opts: LEVELS.map((l) => [l, LEVEL_NAME(l)]) });
    x.push({ id: 'back', ic: 'undo', sec: 'free', kind: 'go', label: tr('Take my move back', 'Meri chaal wapas'), note: tr('The table goes back to your last turn', 'Table tumhari pichhli baari pe laut aayega'), off: lt?.canBack ? null : lt?.o.daily ? tr("Not in the day's deal", 'Aaj ki deal mein nahi') : tr('Make a move first', 'Pehle ek chaal chalo'), go: () => lt?.takeBack() });
    x.push({ id: 'again', ic: 'shuffle', sec: 'free', kind: 'go', label: g === 'ludo' ? tr('Start this race again', 'Yahi daud phir se') : tr('The same cards again', 'Wahi patte phir se'), note: g === 'ludo' ? tr('Everyone goes back home', 'Sab goti apne ghar') : tr('Play this deal in another way', 'Isi deal ko alag tarike se khelo'), off: lt?.canAgain ? null : tr("Not in the day's deal", 'Aaj ki deal mein nahi'), go: () => lt?.again() });
    if (g !== 'ludo') x.push({ id: 'hands', ic: 'eye', sec: 'look', kind: 'panel', label: tr("Everyone's cards", 'Sabke patte'), note: tr('After the round, in practice', 'Round ke baad, practice mein'), off: over ? null : tr('When the round is over', 'Round khatam hone pe'), Panel: AllHands });
    x.push({ id: 'same', ic: 'friends', sec: 'free', kind: 'go', label: tr('A new game with the same people', 'Inhi logon ke saath naya game'), note: tr('The game on the table now ends', 'Abhi wala game band ho jaayega'), go: () => lt && startPractice(g, lt.o.opts, { company: lt.seats }) });
  }
  if (t.kind === 'solo') x.push({ id: 'daily', ic: 'clock', sec: 'mine', kind: 'panel', label: g === 'ludo' ? tr("Today's dice", 'Aaj ke paase') : tr("Today's deal", 'Aaj ki deal'), note: tr('The same for everyone today', 'Aaj sabke liye ek jaisi'), Panel: DailyPanel });
  x.push({ id: 'album', ic: 'star', sec: 'mine', kind: 'panel', label: tr('Album of great plays', 'Kamaal ki album'), note: tr(`${Object.keys(albumOf(g)).length} of ${k.moments().length} found`, `${k.moments().length} mein se ${Object.keys(albumOf(g)).length} mile`), Panel: albumPanel(k) });
  x.push({ id: 'book', ic: 'scroll', sec: 'mine', kind: 'panel', label: tr('My records', 'Mere record'), note: tr('Best scores in this game', 'Is game mein sabse accha'), Panel: bookPanel(k) });
  if (cardGame(g)) x.push({ id: 'four', ic: 'cards', sec: 'show', kind: 'toggle', label: tr('Four colours', 'Chaar color ke patte'), note: tr('Each suit in its own colour, so clubs never look like spades', 'Har rang ka apna color, Chidi aur Hukum mein dhokha nahi') });
  if (canSpeak && g !== 'solitaire') x.push({ id: 'all.voice', ic: 'sound', sec: 'show', kind: 'toggle', label: tr('The table speaks', 'Table bol ke bataye'), note: lang.value === 'hi' ? 'Har chaal awaaz mein suno' : 'Hear every move read out' });
  if (canBuzz && g !== 'solitaire') x.push({ id: 'all.buzz', ic: 'chat', sec: 'show', kind: 'toggle', def: true, label: tr('Buzz on my turn', 'Meri baari pe phone hile'), note: tr('A short buzz when the table waits for you', 'Jab table tumhara intezaar kare') });
  return x;
}
export { K };
