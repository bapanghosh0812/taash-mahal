import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import type { BoardDef, BoardProps } from './types';
import { advice, ka, ko, nameOf, ne, refuse, vb, type Story } from './say';
import { Flag } from './trick';
import { tr } from '../i18n';
import { Pin, stage, usePieces } from '../three/host';
import type { Piece } from '../three/pieces';
import { LUDO, LUDO_FRAME } from '../three/ludoart';
import { ActBtn, Lbl } from './common';
import { sfx } from '../audio';
import { on } from '../khaas/core';
import { danger } from '../khaas/race';
import { FINISH, LAST_TRACK, SAFE, TRACK, squareOf, totalProgress } from '../../../shared/src/games/ludo';
import type { LudoMove, LudoView } from '../../../shared/src/games/ludo';
import type { TableView } from '../../../shared/src/protocol';

const g = (t: TableView) => t.g as LudoView;

/** the token the player points at in the buttons, lit on the board too */
const hover = signal<number | null>(null);

/** quarter turns that put the viewer's yard bottom-left */
const quarter = (t: TableView) => (((3 - Math.max(0, t.you)) % 4) + 4) % 4;

/** one square of the board, in metres, and a board point on the table */
const U = 2.2 / (15 + LUDO_FRAME * 2);
const at = (x: number, y: number) => ({ x: (x - 7.5) * U, z: (y - 7.5) * U });
/** quarter turns clockwise of a point on the board */
function turn(x: number, y: number, k: number): [number, number] { for (let i = 0; i < ((k % 4) + 4) % 4; i++) [x, y] = [15 - y, x]; return [x, y]; }
const Dot = ({ s }: { s: number }) => <i class="lu-dot" style={{ background: LUDO[s]?.c }} />;

const ORD = ['1st', '2nd', '3rd', '4th'];
const COLOR = (s: number) => tr(['red', 'green', 'yellow', 'blue'][s], ['laal', 'hara', 'peela', 'neela'][s]);

/* ---------- last roll of each seat (the view only carries the latest) ---------- */
interface Rolls { dice: (number | null)[]; seq: (number | null)[]; last: number }
const rollMemo = new Map<string, Rolls>();
function rollsOf(t: TableView): Rolls {
  let m = rollMemo.get(t.id);
  if (!m) {
    m = { dice: [null, null, null, null], seq: [null, null, null, null], last: 0 };
    rollMemo.set(t.id, m);
    if (rollMemo.size > 6) rollMemo.delete(rollMemo.keys().next().value!);
  }
  const v = g(t);
  if (t.ev.k === 'roll' && typeof t.ev.seat === 'number' && m.seq[t.ev.seat] !== t.seq) {
    m.dice[t.ev.seat] = t.ev.dice as number;
    m.seq[t.ev.seat] = t.seq; m.last = t.seq + 1;
  } else if (v.last?.k === 'roll' && m.dice[v.last.seat] === null) {
    m.dice[v.last.seat] = v.last.dice;
  } else if (v.dice !== null && m.dice[v.turn] === null && v.phase === 'move') {
    m.dice[v.turn] = v.dice;
  }
  return m;
}

/* ---------- where things stand ---------- */
interface Spot { s: number; i: number; x: number; y: number; sc: number }

/** Board-unit point (engine orientation, continuous) for a finished token of a seat. */
function finishSpot(seat: number, n: number): [number, number] {
  const cen: [number, number][] = [[6.5, 7.5], [7.5, 6.5], [8.5, 7.5], [7.5, 8.5]];
  const [cx, cy] = cen[seat];
  const dx = 7.5 - cx, dy = 7.5 - cy; // towards the middle
  const px = -dy, py = dx; // along the triangle's base
  const off = [-0.42, 0.42, -0.14, 0.14][n] ?? 0;
  const back = n < 2 ? -0.12 : 0.12;
  return [cx + dx * back + px * off, cy + dy * back + py * off];
}

const STACK: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-0.2, -0.06], [0.2, 0.06]],
  3: [[-0.24, -0.14], [0.24, -0.14], [0, 0.18]],
  4: [[-0.25, -0.2], [0.25, -0.2], [-0.25, 0.2], [0.25, 0.2]],
};

function spots(v: LudoView, k: number): Spot[] {
  const out: Spot[] = [];
  const groups = new Map<string, { s: number; i: number }[]>();
  v.tokens.forEach((toks, s) => {
    if (!v.active[s]) return;
    let done = 0;
    toks.forEach((p, i) => {
      if (p >= FINISH) {
        const [x, y] = finishSpot(s, done++);
        const [X, Y] = turn(x, y, k);
        out.push({ s, i, x: X, y: Y, sc: 0.62 });
        return;
      }
      const [c, r] = squareOf(s, p, i);
      if (p < 0) {
        const [X, Y] = turn(c + 0.5, r + 0.5, k);
        out.push({ s, i, x: X, y: Y, sc: 1.12 });
        return;
      }
      const key = `${c},${r}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push({ s, i });
    });
  });
  for (const [key, list] of groups) {
    const [c, r] = key.split(',').map(Number);
    const offs = STACK[Math.min(4, list.length)];
    list.forEach((it, n) => {
      const [ox, oy] = list.length > 4 ? [((n % 3) - 1) * 0.24, (Math.floor(n / 3) - 0.5) * 0.24] : offs[n];
      const [X, Y] = turn(c + 0.5 + ox, r + 0.5 + oy, k);
      out.push({ s: it.s, i: it.i, x: X, y: Y, sc: list.length > 2 ? 0.7 : list.length > 1 ? 0.8 : 1 });
    });
  }
  return out;
}

/** Board-unit point (turned) where a move of mine ends. */
function targetOf(v: LudoView, m: LudoMove, k: number): [number, number] {
  if (m.to >= FINISH) {
    const done = v.tokens[v.seat].filter((p) => p >= FINISH).length;
    const [x, y] = finishSpot(v.seat, done);
    return turn(x, y, k);
  }
  const [c, r] = squareOf(v.seat, m.to, m.token);
  return turn(c + 0.5, r + 0.5, k);
}

/** a small die inside a sentence */
const D6 = ({ n }: { n: number }) => <span class="d6" aria-label={String(n)}>{Array.from({ length: 9 }, (_, i) => <i class={([[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]][n - 1] ?? []).includes(i) ? 'on' : ''} />)}</span>;

function story(t: TableView): Story | null {
  const v = g(t), e = v.last, k = t.ev.k; if (k === 'start') return v.variant === 'jaldi' ? { text: tr('One token each is already out', 'Sabki ek goti pehle se bahar hai'), why: tr('Bring any two home first to win', 'Koi do goti sabse pehle ghar pahunchao, jeet tumhari') } : { text: tr('Everyone has 4 tokens at home', 'Sabki 4 goti apne ghar mein hain'), why: v.noCut ? tr('Roll a 6 to bring one out. Nobody can be sent home here', '6 aane pe goti bahar aati hai. Yahan koi kisi ki goti nahi kaat sakta') : tr('Roll a 6 to bring one out, then race round to the middle', '6 aane pe goti bahar aati hai, phir ghoom ke beech mein pahunchna hai') };
  if (!e || (k !== 'roll' && k !== 'move')) return null; const s = e.seat, who = nameOf(t, s);
  if (e.k === 'roll') {
    const text = tr(<>{who} rolled <D6 n={e.dice} /></>, <>{ka(t, s)} paasa: <D6 n={e.dice} /></>);
    if (e.lost) return { seat: s, tone: 'bad', text, why: tr('A third 6 in a row: the turn is lost', 'Lagataar teesra 6: baari gayi') };
    if (e.pass) { const out = v.tokens[s].some((p) => p >= 0 && p < FINISH); return { seat: s, text, why: out ? tr('No token can move that far, so the turn passes', 'Koi goti itna nahi chal sakti, baari agle ki') : tr('Only a 6 brings a token out, so the turn passes', 'Goti sirf 6 pe bahar aati hai, baari agle ki') }; }
    return { seat: s, text, why: e.dice === 6 ? tr('A 6: one more roll after this move', '6 aaya: is chaal ke baad ek baar aur') : tr(`${vb(t, s, 'Choose', 'Chooses')} a token to move ${e.dice}`, `Ab ek goti ${e.dice} ghar chalegi`) };
  }
  const n = e.to - Math.max(0, e.from); const left = v.tokens[s].filter((p) => p < FINISH).length; const again = e.extra ? tr(`${vb(t, s, 'You roll', 'Rolls')} again`, `${ko(t, s)} ek baari aur`) : undefined;
  if (e.captured.length) { const c = e.captured[0].seat; return { seat: s, text: tr(`${who} moved ${n}`, `${ka(t, s, 'ki')} goti ${n} ghar chali`), then: { seat: s, tone: s === t.you ? 'win' : c === t.you ? 'bad' : 'ask', text: c === t.you ? tr(`${who} caught your token`, `${ne(t, s)} tumhari goti kaati`) : tr(`${who} caught ${nameOf(t, c)}'s token`, `${ne(t, s)} ${nameOf(t, c)} ki goti kaati`), why: tr(`It landed on the same square, so that token starts from home again. ${again ?? ''}`, `Usi khaane pe pahunchi, isliye woh goti wapas ghar se. ${again ?? ''}`), gains: [{ seat: s, good: true, text: tr('Caught one!', 'Goti kaati!') }, ...e.captured.map((x) => ({ seat: x.seat, good: false, text: tr('Back home', 'Wapas ghar') }))] } }; }
  if (e.home) return { seat: s, text: tr(`${who} moved ${n}`, `${ka(t, s, 'ki')} goti ${n} ghar chali`), then: { seat: s, tone: s === t.you ? 'win' : 'ask', text: e.seatDone ? tr(`${who} brought ${v.goal < 4 ? v.goal : 'all 4'} home: ${ORD[v.finished.indexOf(s)] ?? ''} place`, `${ka(t, s, 'ki')} ${v.goal < 4 ? v.goal : 'chaaron'} goti pahunch gayi: ${ORD[v.finished.indexOf(s)] ?? ''}`) : tr(`${who} brought a token home`, `${ka(t, s, 'ki')} ek goti manzil pe pahunchi`), why: e.seatDone ? undefined : tr(`${left} to go. ${again ?? ''}`, `${left} baaki. ${again ?? ''}`), gains: [{ seat: s, good: true, text: tr(`${4 - left} of 4 home`, `4 mein se ${4 - left} pahunchi`) }] } };
  return { seat: s, text: e.from < 0 ? tr(`${who} brought a token out`, `${ka(t, s, 'ki')} ek goti bahar aayi`) : tr(`${who} moved ${n}`, `${ka(t, s, 'ki')} goti ${n} ghar chali`), why: again ?? (e.to > LAST_TRACK && e.from <= LAST_TRACK ? tr('Safe now: this lane belongs to that colour only', 'Ab surakshit: is raaste pe koi kaat nahi sakta') : undefined) };
}

/** one move for each different from-to pair (tokens in the yard, or stacked, move the same way) */
function uniqueMoves(v: LudoView): LudoMove[] {
  const seen = new Set<string>();
  return v.moves.filter((m) => { const key = `${m.from},${m.to}`; if (seen.has(key)) return false; seen.add(key); return true; });
}

function moveLabel(m: LudoMove): { main: string; sub: string } {
  const go = tr(`${FINISH - m.to} to go`, `${FINISH - m.to} ghar baaki`);
  if (m.from < 0) return { main: tr('Bring out', 'Bahar laao'), sub: tr('onto your start', 'apni shuruaat pe') };
  if (m.to >= FINISH) return { main: tr('Finish', 'Pahunchao'), sub: tr('this token is home', 'manzil pe') };
  if (m.captures.length) return { main: tr('Catch it', 'Kaato'), sub: tr(`${m.captures.map((c) => COLOR(c.seat)).join(', ')} goes back`, `${m.captures.map((c) => COLOR(c.seat)).join(', ')} wapas ghar`) };
  if (m.from <= LAST_TRACK && m.to > LAST_TRACK) return { main: tr('Safe lane', 'Surakshit raasta'), sub: go };
  return { main: tr(`Move ${m.to - m.from}`, `${m.to - m.from} chalo`), sub: go };
}

/* ---------- the table: board, tokens, the die ---------- */
/** the squares a token walks over, in board units */
function walk(seat: number, token: number, from: number, to: number, k: number): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = []; for (let p = Math.max(0, from + 1); p <= to; p++) { const [c, r] = p >= FINISH ? [7, 7] : squareOf(seat, p, token); const [x, y] = turn(c + .5, r + .5, k); out.push(at(x, y)); } return out;
}
/** the middle of each yard */
const YARD: [number, number][] = [[3, 3], [12, 3], [12, 12], [3, 12]];

function Scene({ t, act, myTurn, geo }: BoardProps) {
  const v = g(t); const k = quarter(t); const rolls = rollsOf(t); const [sent, setSent] = useState(-1); const s3 = stage.value; useEffect(() => { s3?.table.turnBoard(k); }, [s3, k]);
  const canMove = myTurn && v.phase === 'move' && v.movable.length > 0 && sent !== t.seq; const movable = new Set(canMove ? v.movable : []); const canRoll = myTurn && v.canRoll && sent !== t.seq; const hot = hover.value; const uniq = canMove ? uniqueMoves(v) : []; const badged = new Set(uniq.length > 1 ? uniq.map((m) => m.token) : []);
  const move = (tok: number) => { if (!movable.has(tok)) return; setSent(t.seq); hover.value = null; sfx.click(); act({ t: 'move', token: tok }); };
  const P: Piece[] = []; const e = v.last; const moved = t.ev.k === 'move' && e?.k === 'move' ? e : null; const steps = moved ? Math.max(1, moved.to - Math.max(0, moved.from)) : 0; const list = spots(v, k);
  for (const p of list) {
    const q = at(p.x, p.y); const can = p.s === t.you && movable.has(p.i); let path = moved && moved.seat === p.s && moved.token === p.i && moved.from >= 0 ? walk(p.s, p.i, moved.from, moved.to, k) : undefined; if (path?.length) path = [...path.slice(0, -1), q];
    const hit = moved?.captured.some((c) => c.seat === p.s && c.token === p.i);
    P.push({ t: 'pawn', k: `lt${p.s}-${p.i}`, seat: p.s, at: { on: 'table', x: q.x, z: q.z, s: p.sc * (geo.tall ? 1.02 : .98) }, path, hot: can && (advice.value ? advice.value.card === p.i : hot === null || hot === p.i), tap: can ? () => move(p.i) : canMove && p.s === t.you ? () => refuse(cannot(v, p.i)) : undefined, delay: hit ? steps * .17 : 0, dur: hit ? .7 : .42, arc: hit ? .55 : .2 });
  }
  for (const m of uniq) { const [x, y] = targetOf(v, m, k); P.push({ t: 'mark', k: `mk${v.turns}-${m.token}-${v.dice}`, color: m.captures.length ? '#ff5a3c' : '#ffd35a', r: U * .54, hot: hot === m.token, at: { on: 'table', ...at(x, y) }, exit: null, dur: .2 }); }
  if (on('ludo', 'risk') && !t.over) for (const i of danger(v, t.you).keys()) { const p = list.find((x) => x.s === t.you && x.i === i); if (p) P.push({ t: 'mark', k: `risk${i}`, color: '#e0352b', r: U * .62, at: { on: 'table', ...at(p.x, p.y) }, exit: null, dur: .2 }); }
  if (on('ludo', 'safe')) for (const q of SAFE) { const [x, y] = turn(TRACK[q][0] + .5, TRACK[q][1] + .5, k); P.push({ t: 'mark', k: `safe${q}`, color: '#6fd3ff', r: U * .50, at: { on: 'table', ...at(x, y) }, exit: null, dur: .2 }); }
  // one die goes round: it lies in the yard of whoever rolls
  const roller = v.turn >= 0 ? v.turn : Math.max(0, t.you); const thrower = t.ev.k === 'roll' && typeof t.ev.seat === 'number' ? t.ev.seat : roller; const [dx, dy] = turn(...YARD[thrower], k);
  const roll = () => { if (!canRoll) return; setSent(t.seq); sfx.click(); act({ t: 'roll' }); };
  P.push({ t: 'die', k: 'die', n: rolls.dice[thrower] ?? v.dice ?? 6, roll: rolls.last || undefined, hot: canRoll, at: { on: 'table', ...at(dx, dy), s: geo.tall ? 1.35 : 1.2, yaw: 18 + thrower * 90 }, tap: canRoll ? roll : undefined, dur: .4, arc: .25 });
  usePieces(P);
  const spot = moved?.captured.length ? turn(squareOf(moved.seat, moved.to, moved.token)[0] + .5, squareOf(moved.seat, moved.to, moved.token)[1] + .5, k) : null;
  return (
    <>
      {[0, 1, 2, 3].map((s) => { if (!v.active[s]) return null; const place = v.finished.indexOf(s) >= 0 ? v.finished.indexOf(s) : t.over && t.result ? t.result.order.indexOf(s) : -1; if (place < 0) return null; const [x, y] = turn(...YARD[s], k); return <Pin at={{ on: 'table', ...at(x, y), y: .06 }} class="lu-place" key={`pl${s}`}><b>{ORD[place]}</b></Pin>; })}
      {list.filter((p) => p.s === t.you && badged.has(p.i)).map((p) => <Pin at={{ on: 'table', ...at(p.x, p.y), y: .27 }} class="lu-num" key={`n${p.i}`}><b>{p.i + 1}</b></Pin>)}
      {spot && <Flag at={{ on: 'table', ...at(spot[0], spot[1]), y: .3 }} key={`c${t.seq}`}>{moved!.captured[0].seat === t.you ? tr('Your token caught', 'Tumhari goti kati') : tr('Caught!', 'Kaati!')}</Flag>}
      {t.ev.k === 'roll' && <Pin at={{ on: 'table', ...at(dx, dy), y: .30 }} class="roll-tag" key={`r${t.seq}`}><b>{rolls.dice[thrower]}</b></Pin>}
    </>
  );
}
/** why a token of mine cannot move with this roll */
function cannot(v: LudoView, i: number): string { const p = v.tokens[v.seat][i], d = v.dice ?? 0; return p < 0 ? tr('This token needs a 6 to come out', 'Yeh goti sirf 6 pe bahar aayegi') : p >= FINISH ? tr('This token is already home', 'Yeh goti pahunch chuki hai') : p + d > FINISH ? tr(`It needs exactly ${FINISH - p} to reach home, you rolled ${d}`, `Ise pahunchne ko poora ${FINISH - p} chahiye, aaya hai ${d}`) : tr('This token cannot move now', 'Yeh goti abhi nahi chal sakti'); }

/* ---------- the dock: the roll button and your moves ---------- */
function Dock({ t, act, myTurn }: BoardProps) {
  const v = g(t); const [sent, setSent] = useState(-1); const me = t.you; const waiting = sent === t.seq; const done = v.finished.indexOf(me);
  if (t.over) return null;
  if (done >= 0) return <span class="hand-tag">{tr(<>You finished <b>{ORD[done]}</b>. The others play on</>, <>Tumhara number <b>{ORD[done]}</b>. Baaki khel rahe hain</>)}</span>;
  if (!myTurn) return null;
  if (v.canRoll) return <div class="act-row"><ActBtn kind="gold" disabled={waiting} onClick={() => { setSent(t.seq); act({ t: 'roll' }); }}><Lbl a={waiting ? tr('Rolling', 'Ghoom raha hai') : v.sixes || (v.last?.k === 'move' && v.last.seat === me && v.last.extra) ? tr('Roll again', 'Ek baar aur') : tr('Roll the die', 'Paasa phenko')} b={v.sixes === 2 ? tr('a third 6 loses the turn', 'teesra 6 aaya toh baari gayi') : tr('or tap the die', 'ya paase ko chhuo')} /></ActBtn></div>;
  const list = v.phase === 'move' ? uniqueMoves(v) : []; if (list.length < 2) return null;
  return (
    <div class="act-row lu-moves" role="group" aria-label={tr('Choose a token', 'Goti chuno')}>
      {list.map((m) => { const l = moveLabel(m); return (
        <button class={'btn act ' + (m.captures.length ? 'red' : m.to >= FINISH ? 'green' : 'gold')} disabled={waiting} onClick={() => { setSent(t.seq); hover.value = null; sfx.click(); act({ t: 'move', token: m.token }); }} onMouseEnter={() => { hover.value = m.token; }} onMouseLeave={() => { hover.value = null; }}><Lbl a={`${m.token + 1}. ${l.main}`} b={l.sub} /></button>
      ); })}
    </div>
  );
}

/* ---------- score sheet ---------- */
function Score({ t }: { t: TableView }) {
  const v = g(t);
  const order = [0, 1, 2, 3].filter((s) => v.active[s]);
  const placeOf = (s: number) => {
    const f = v.finished.indexOf(s);
    if (f >= 0) return ORD[f];
    const rest = order.filter((x) => !v.finished.includes(x)).sort((a, b) => totalProgress(v.tokens[b]) - totalProgress(v.tokens[a]) || a - b);
    return t.over ? ORD[v.finished.length + rest.indexOf(s)] : tr(`${ORD[v.finished.length + rest.indexOf(s)]} now`, `abhi ${ORD[v.finished.length + rest.indexOf(s)]}`);
  };
  return (
    <div class="score-scroll">
      <table class="score">
        <thead><tr><th>{tr('Player', 'Khiladi')}</th><th>{tr('Reached', 'Pahunchi')}</th><th>{tr('On the way', 'Raaste mein')}</th><th>{tr('At home', 'Ghar mein')}</th><th>{tr('Race', 'Safar')}</th><th>{tr('Place', 'Number')}</th></tr></thead>
        <tbody>
          {order.map((s) => {
            const toks = v.tokens[s];
            const home = toks.filter((p) => p >= FINISH).length;
            const yard = toks.filter((p) => p < 0).length;
            const pct = Math.round((totalProgress(toks) / (4 * (FINISH + 1))) * 100);
            return (
              <tr class={s === t.you ? 'me' : ''}>
                <td class="lu-pl"><Dot s={s} />{nameOf(t, s)}</td>
                <td>{home}</td><td>{4 - home - yard}</td><td>{yard}</td>
                <td><span class="lu-bar"><i style={{ width: pct + '%', background: LUDO[s].c }} /></span> {pct}%</td>
                <td><b>{placeOf(s)}</b></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p class="muted small">{tr(`Turn ${Math.min(v.turns + 1, v.maxTurns)} of at most ${v.maxTurns}. If the turns run out, places go by how far the tokens have come.`, `Baari ${Math.min(v.turns + 1, v.maxTurns)}, zyada se zyada ${v.maxTurns}. Baari khatam ho jaaye toh jo jitna aage, uska number utna upar.`)}</p>
    </div>
  );
}

export const ludoBoard: BoardDef = {
  Scene, Dock, Score, story,
  advise: (t, a) => {
    if (a.t === 'roll') return { text: tr('Roll the die', 'Paasa phenko') }; const v = g(t); const m = v.moves.find((x) => x.token === a.token); if (!m) return null; const l = moveLabel(m);
    return { card: m.token, text: m.captures.length ? tr(`Token ${m.token + 1}: catch the ${COLOR(m.captures[0].seat)} one`, `Goti ${m.token + 1} se ${COLOR(m.captures[0].seat)} ko kaato`) : m.from < 0 ? tr('Bring a new token out', 'Nayi goti bahar laao') : tr(`Token ${m.token + 1}: ${l.main.toLowerCase()}, ${l.sub}`, `Goti ${m.token + 1}: ${l.main}, ${l.sub}`) };
  },
  seatNote: (t, s, short) => {
    const v = g(t); if (!v.active[s]) return null; const dot = <Dot s={s} />; const f = v.finished.indexOf(s); if (f >= 0) return <>{dot}<b>{ORD[f]}</b></>; const home = v.tokens[s].filter((p) => p >= FINISH).length;
    return short ? <>{dot}<b>{home}</b>/{v.goal}</> : <>{dot}{tr(<><b>{home}</b> / {v.goal} home</>, <><b>{home}</b> / {v.goal} ghar</>)}</>;
  },
  react: (t, _prev, s, rel) => {
    const e = t.ev; if (typeof e.seat !== 'number') return; const d = s.dolls[rel(e.seat)]; const mid = s.world({ on: 'table', x: 0, z: 0 });
    if (e.k === 'roll') { d?.reach(mid, .5); if (e.dice === 6) setTimeout(() => d?.cheer(1), 820); s.dolls.forEach((x) => x?.lookAt(mid)); }
    else if (e.k === 'move') { d?.reach(mid, .6); const land = 170 * Math.max(1, Number(e.to) - Math.max(0, Number(e.from))) + 200; if (Array.isArray(e.captured) && e.captured.length) { const cs = e.captured as { seat: number }[]; setTimeout(() => { d?.cheer(1); cs.forEach((c) => s.dolls[rel(c.seat)]?.cheer(-1)); s.fx.petals(s.world({ on: 'table', x: 0, z: 0, y: .1 }), 26); sfx.pop(); setTimeout(() => sfx.collect(), 120); }, land); } else if (e.home) setTimeout(() => { d?.cheer(1); s.fx.petals(s.world({ on: 'table', x: 0, z: 0, y: .1 }), 40); sfx.coin(); }, land); }
  },
  hint: (t) => {
    const v = g(t);
    if (v.canRoll) return v.sixes === 2 ? tr('Two 6s in a row. Roll again, but a third 6 loses the turn', 'Do baar 6 aaya. Phir phenko, par teesra 6 aaya toh baari gayi') : v.sixes === 1 ? tr('You rolled a 6, so roll again', '6 aaya tha, ek baar aur phenko') : v.last?.k === 'move' && v.last.seat === t.you && v.last.extra ? tr('You earned another roll', 'Tumhe ek baari aur mili') : tr('Roll the die', 'Paasa phenko');
    if (v.phase === 'move' && v.moves.length) { const u = uniqueMoves(v); if (u.length === 1) return u[0].from < 0 ? tr('A 6! Tap a glowing token to bring it out', '6 aaya! Chamakti goti chhuo, bahar aayegi') : tr(`Tap the glowing token to move ${v.dice}`, `Chamakti goti chhuo, ${v.dice} ghar chalegi`); return u.some((m) => m.captures.length) ? tr(`Choose a token to move ${v.dice}. The red ring catches one`, `Kaun si goti ${v.dice} chale? Laal gola wali kisi ko kaategi`) : tr(`Choose a token to move ${v.dice}`, `Kaun si goti ${v.dice} ghar chale?`); }
    return null;
  },
  sound: (t) => { const e = t.ev; if (e.k === 'roll') { sfx.dice(); if (e.pass && e.seat === t.you) setTimeout(() => sfx.error(), 900); } else if (e.k === 'move') sfx.chip(); },
  resultLine: (t) => { const v = g(t); const home = v.tokens[t.you]?.filter((p) => p >= FINISH).length ?? 0; return tr(`You brought ${home} of ${v.goal} tokens home${v.turns >= v.maxTurns ? '. The turns ran out' : ''}`, `Tumhari ${v.goal} mein se ${home} goti pahunchi${v.turns >= v.maxTurns ? '. Baariyan khatam ho gayi' : ''}`); },
  rules: () => ({
    title: tr('How to play Ludo', 'Ludo kaise khelte hain'),
    lines: tr([
      'Goal: Be the first to bring all four of your tokens round the board and into the middle.',
      'Coming out: A token leaves home only when you roll a 6.',
      'Moving: Roll, then move one token that many squares, clockwise. If no token can move, the turn passes.',
      'Catching: Land on a square where someone has a single token and it goes back to its home. Two or more tokens of one colour together cannot be caught.',
      'Safe squares: Nobody can be caught on a star, on a start square or in the coloured lane.',
      'Another roll: You roll again after a 6, after catching a token and after bringing one home. A third 6 in a row loses the turn.',
      'The last steps: A token must reach the middle with the exact number.',
      'Places: The others are placed in the order they finish. When one player is left, or after 600 turns, places go by how far the tokens have come.',
      'Time: You have 30 seconds for each roll and move. When it runs out the computer plays for you.',
    ], [
      'Maqsad: Apni chaaron goti board ghuma ke sabse pehle beech mein pahunchao.',
      'Bahar aana: Goti ghar se sirf 6 pe nikalti hai.',
      'Chalna: Paasa phenko, phir ek goti utne ghar chalao. Koi goti na chal sake toh baari agle ki.',
      'Kaatna: Jis khaane pe kisi ki akeli goti hai wahan pahuncho, toh woh wapas ghar jaati hai. Ek hi color ki do ya zyada goti saath hon toh nahi kat-ti.',
      'Surakshit khaane: Star wale khaane, shuruaat wale khaane aur apne color ke raaste pe koi nahi kaat sakta.',
      'Ek baari aur: 6 aane pe, goti kaatne pe aur goti pahunchane pe phir se phenko. Lagataar teesra 6 aaya toh baari gayi.',
      'Aakhri kadam: Beech mein pahunchne ke liye poora utna hi number chahiye.',
      'Number: Baaki log jis kram mein pahunche wahi unka number. Ek hi bacha ho, ya 600 baari ho jaaye, toh jo jitna aage.',
      'Time: Har paase aur chaal ke liye 30 second. Time khatam toh computer chalega.',
    ]),
  }),
};
