import type { Khaas } from './core';
import { Bars, Empty, Nums, beats, on, autoCard, round } from './core';
import { Face } from './common';
import { fmt } from '../ui/bits';
import { tr } from '../i18n';
import { nameOf, nm, ka, list } from '../boards/say';
import { LUDO } from '../three/ludoart';
import { RCOLORS } from '../art/rangoli';
import { FINISH, LAST_TRACK, isSafe, totalProgress, trackIndex, type LudoView } from '../../../shared/src/games/ludo';
import { handPoints, rcard, type RangoliView } from '../../../shared/src/games/rangoli';
import type { TableView } from '../../../shared/src/protocol';

/* ================================================================== Ludo */

const lu = (t: TableView) => t.g as LudoView;
const rolls = (t: TableView, s?: number) => beats(t).filter((b) => b.e.k === 'roll' && (s === undefined || b.e.seat === s)).map((b) => ({ seat: Number(b.e.seat), n: Number(b.e.dice) }));
const cuts = (t: TableView) => beats(t).filter((b) => b.e.k === 'move').flatMap((b) => ((b.e.captured as { seat: number; token: number; from: number }[]) ?? []).map((c) => ({ by: Number(b.e.seat), who: c.seat, from: c.from })));
/** my tokens a rival could land on with one roll, and by how many */
export function danger(v: LudoView, seat: number): Map<number, number[]> {
  const out = new Map<number, number[]>(); if (v.noCut) return out;
  v.tokens[seat].forEach((p, i) => { if (p < 0 || p > LAST_TRACK) return; const at = trackIndex(seat, p); if (isSafe(at)) return; const by: number[] = []; v.tokens.forEach((toks, s) => { if (s === seat || !v.active[s] || v.finished.includes(s)) return; toks.forEach((q) => { for (let d = 1; d <= 6; d++) { const to = q < 0 ? (d === 6 ? 0 : -1) : q + d; if (to < 0 || to > LAST_TRACK) continue; if (trackIndex(s, to) === at && !by.includes(d)) by.push(d); } }); }); if (by.length) out.set(i, by.sort()); });
  return out;
}
const LuBar = ({ t, val, max, text }: { t: TableView; val: (s: number) => number; max?: number; text?: (s: number) => string }) => <Bars max={max} rows={lu(t).tokens.map((_, s) => s).filter((s) => lu(t).active[s]).map((s) => ({ name: nameOf(t, s), me: s === t.you, v: val(s), c: LUDO[s].c, text: text?.(s) }))} />;
function DiceBook({ t }: { t: TableView }) {
  const all = rolls(t); if (!all.length) return <Empty>{tr('Nobody has rolled yet.', 'Abhi kisi ne paasa nahi phenka.')}</Empty>; const seats = lu(t).tokens.map((_, s) => s).filter((s) => lu(t).active[s]);
  return <div class="kh-dice"><table><thead><tr><th />{[1, 2, 3, 4, 5, 6].map((n) => <th>{n}</th>)}<th>{tr('Average', 'Ausat')}</th></tr></thead><tbody>{seats.map((s) => { const r = rolls(t, s); return <tr class={s === t.you ? 'me' : ''}><td><i style={{ background: LUDO[s].c }} />{nameOf(t, s)}</td>{[1, 2, 3, 4, 5, 6].map((n) => <td class={n === 6 ? 'six' : ''}>{r.filter((x) => x.n === n).length}</td>)}<td>{r.length ? (r.reduce((a, x) => a + x.n, 0) / r.length).toFixed(1) : '·'}</td></tr>; })}</tbody></table><p class="small">{tr(`${all.length} rolls so far. Over many rolls every number comes about equally often.`, `Ab tak ${all.length} baar paasa phenka gaya. Bahut baar phenko toh har number lagbhag barabar aata hai.`)}</p></div>;
}
function Race({ t }: { t: TableView }) { const v = lu(t); const max = (FINISH + 1) * v.goal; const score = (s: number) => [...v.tokens[s]].sort((a, b) => b - a).slice(0, v.goal).reduce((a, p) => a + Math.max(0, p + 1), 0); void totalProgress; return <div><LuBar t={t} val={score} max={max} text={(s) => `${Math.round(score(s) / max * 100)}%`} /><p class="small">{tr('How much of the way home each colour has done.', 'Ghar tak ka kitna raasta kis color ne poora kiya.')}</p></div>; }
function CutBook({ t }: { t: TableView }) { const l = cuts(t); return l.length ? <ol class="kh-list">{[...l].reverse().map((c) => <li class={c.by === t.you ? 'me' : c.who === t.you ? 'bad' : ''}><b>{nameOf(t, c.by)}</b><span>{tr(`sent ${ka(t, c.who, 'ki').replace(/ ki$/, "'s").replace('Tumhari', 'your')} token home`, `ne ${ka(t, c.who, 'ki').replace('Tumhari', 'tumhari')} goti kaati`)}</span><small>{tr(`${c.from} squares lost`, `${c.from} ghar gaye`)}</small></li>)}</ol> : <Empty>{lu(t).noCut ? tr('Nobody can be sent home in this game.', 'Is game mein koi kisi ki goti nahi kaat sakta.') : tr('Nobody has been sent home yet.', 'Abhi tak kisi ki goti nahi kati.')}</Empty>; }
function Far({ t }: { t: TableView }) {
  const v = lu(t); const d = danger(v, t.you); return <div class="kh-lines">{v.tokens[t.you].map((p, i) => <div><b>{tr(`Token ${i + 1}`, `Goti ${i + 1}`)}</b><span>{p < 0 ? tr('At home. A 6 brings it out', 'Ghar mein. 6 aane pe niklegi') : p >= FINISH ? tr('Home and safe', 'Pahunch gayi') : <>{tr(`${FINISH - p} squares to go`, `${FINISH - p} ghar baaki`)}{p > LAST_TRACK ? tr('. In your lane, nobody can touch it', '. Apni gali mein, koi chhoo nahi sakta') : isSafe(trackIndex(t.you, p)) ? tr('. On a safe square', '. Surakshit ghar pe') : d.has(i) ? <em class="minus">{tr(`. In danger if a rival rolls ${list(d.get(i)!.map(String))}`, `. Khatra: kisi ka ${d.get(i)!.join(' ya ')} aaya toh kategi`)}</em> : tr('. No rival within six', '. Paas mein koi dushman nahi')}</>}</span></div>)}</div>;
}
export const canShake = typeof window !== 'undefined' && 'DeviceMotionEvent' in window && typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
/** the phone is shaken: rolls the die */
export function onShake(f: () => void): () => void { let last = 0, n = 0, at = 0; const h = (e: DeviceMotionEvent) => { const a = e.accelerationIncludingGravity; if (!a) return; const m = Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0); const now = Date.now(); if (Math.abs(m - last) > 9) { n = now - at < 500 ? n + 1 : 1; at = now; if (n >= 3) { n = 0; f(); } } last = m; }; window.addEventListener('devicemotion', h); return () => window.removeEventListener('devicemotion', h); }
export const luKhaas: Khaas = {
  extras: (t) => { const v = lu(t); return [
    { id: 'dice', ic: 'scroll', sec: 'look', kind: 'panel', label: tr('Dice book', 'Paase ka khaata'), note: tr('Who rolled what, how often', 'Kisko kaun sa number kitni baar aaya'), Panel: DiceBook },
    { id: 'race', ic: 'flag', sec: 'look', kind: 'panel', label: tr('Who is ahead?', 'Kaun kitna aage hai?'), note: tr('The way home in percent', 'Ghar tak ka raasta, percent mein'), Panel: Race },
    { id: 'cuts', ic: 'log', sec: 'look', kind: 'panel', label: tr('Who sent whom home', 'Kisne kiski goti kaati'), note: tr(`${cuts(t).length} so far`, `Ab tak ${cuts(t).length}`), Panel: CutBook },
    { id: 'far', ic: 'eye', sec: 'look', kind: 'panel', label: tr('My tokens, one by one', 'Meri chaaron goti ka haal'), note: tr('How far to go and what threatens them', 'Kitna door aur kisko khatra'), Panel: Far },
    ...(v.noCut ? [] : [{ id: 'risk', ic: 'shield', sec: 'show' as const, kind: 'toggle' as const, label: tr('Warn me of danger', 'Khatre mein ho toh batao'), note: tr('A red ring under a token a rival can reach', 'Jis goti ko dushman kaat sakta hai uske neeche laal gola') }]),
    { id: 'safe', ic: 'star', sec: 'show', kind: 'toggle', label: tr('Light up the safe squares', 'Surakshit ghar chamkein'), note: tr('Nobody can be sent home from these eight', 'In aath gharon pe goti nahi kat-ti') },
    { id: 'roll', ic: 'play', sec: 'auto', kind: 'toggle', label: tr('Roll for me', 'Paasa khud phenko'), note: tr('You only choose the token', 'Tum sirf goti chuno') },
    { id: 'single', ic: 'next', sec: 'auto', kind: 'toggle', label: tr('Move the only token that can go', 'Ek hi goti chal sakti ho toh khud chale'), note: tr('No tap needed when there is no choice', 'Jab chunne ko kuch na ho') },
    ...(canShake ? [{ id: 'shake', ic: 'shuffle', sec: 'auto' as const, kind: 'toggle' as const, label: tr('Shake to roll', 'Phone hilao, paasa phenko'), note: tr('Shake the phone on your turn', 'Apni baari pe phone ko hilao') }] : [])]; },
  auto: (t) => { const v = lu(t); if (v.canRoll && on('ludo', 'roll')) return { a: { t: 'roll' }, ms: 700 }; if (v.phase === 'move' && v.moves.length && on('ludo', 'single')) { const u = new Set(v.moves.map((m) => `${m.from}-${m.to}`)); if (u.size === 1) return { a: { t: 'move', token: v.moves[0].token }, ms: 650 }; } return null; },
  moments: () => { const mv = (t: TableView) => t.ev.k === 'move' && t.ev.seat === t.you; const cap = (t: TableView) => (t.ev.captured as { from: number }[]) ?? []; return [
    { id: 'two', name: tr('Two with one stone', 'Ek teer do nishaane'), note: tr('Send two tokens home in one move', 'Ek hi chaal mein do goti kaato'), hit: (t) => mv(t) && cap(t).length >= 2 },
    { id: 'late', name: tr('So close', 'Ghar ke darwaze pe'), note: tr('Catch a token that had 40 squares or more behind it', 'Aisi goti kaato jo 40 ya zyada ghar chal chuki ho'), hit: (t) => mv(t) && cap(t).some((c) => c.from >= 40) },
    { id: 'gate', name: tr('Right at the gate', 'Nikalte hi kaata'), note: tr('Come out of home and catch somebody at once', 'Ghar se nikalte hi kisi ki goti kaato'), hit: (t) => mv(t) && Number(t.ev.from) < 0 && cap(t).length > 0 },
    { id: 'three', name: tr('Three in one turn', 'Ek baari, teen kaam'), note: tr('Make three moves in a row without losing the turn', 'Baari gaye bina lagataar teen chaal chalo'), hit: (t) => { if (!mv(t)) return false; const l = beats(t).filter((b) => b.e.k === 'move').slice(-3); return l.length === 3 && l.every((b) => b.e.seat === t.you); } },
    { id: 'clean', name: tr('Never touched', 'Kisi ne chhua tak nahi'), note: tr('Win without losing a single token', 'Ek bhi goti kate bina jeeto'), hit: (t) => t.ev.k === 'end' && lu(t).finished[0] === t.you && !lu(t).noCut && !cuts(t).some((c) => c.who === t.you) },
    { id: 'back', name: tr('From the last place', 'Aakhri se pehla'), note: tr('Win after being last halfway through', 'Aadhe khel tak sabse peeche, phir bhi jeet'), hit: (t) => { if (t.ev.k !== 'end' || lu(t).finished[0] !== t.you) return false; const l = beats(t); const m = l[Math.floor(l.length / 2)]?.g as LudoView; if (!m) return false; const s = m.tokens.map((x) => x.reduce((a, p) => a + Math.max(0, p + 1), 0)); return s.every((x, i) => i === t.you || !m.active[i] || x > s[t.you]); } },
  ]; },
  records: () => [
    { id: 'cuts', label: tr('Tokens caught in one game', 'Ek game mein kaati goti'), val: (t) => cuts(t).filter((c) => c.by === t.you).length || null },
    { id: 'rolls', label: tr('Fastest win, in rolls', 'Sabse jaldi jeet, kitne paase mein'), low: true, val: (t) => (lu(t).finished[0] === t.you ? rolls(t, t.you).length : null) },
    { id: 'six', label: tr('Sixes in one game', 'Ek game mein 6'), val: (t) => rolls(t, t.you).filter((r) => r.n === 6).length || null },
    { id: 'home', label: tr('Tokens brought home', 'Ghar pahunchi goti'), val: (t) => lu(t).tokens[t.you].filter((p) => p >= FINISH).length },
  ],
  facts: (t, s) => { const v = lu(t); const r = rolls(t, s), c = cuts(t); return [[tr('Home', 'Pahunchi'), tr(`${v.tokens[s].filter((p) => p >= FINISH).length} of ${v.goal}`, `${v.goal} mein ${v.tokens[s].filter((p) => p >= FINISH).length}`)], [tr('Still in the yard', 'Ghar mein baithi'), v.tokens[s].filter((p) => p < 0).length], [tr('Sent others home', 'Doosron ki kaati'), c.filter((x) => x.by === s).length], [tr('Lost tokens', 'Apni kati'), c.filter((x) => x.who === s).length], [tr('Sixes rolled', '6 aaye'), tr(`${r.filter((x) => x.n === 6).length} in ${r.length} rolls`, `${r.length} mein ${r.filter((x) => x.n === 6).length}`)]]; },
};

/* ================================================================== Rangoli */

const rg = (t: TableView) => t.g as RangoliView; const ALL = Array.from({ length: 108 }, (_, i) => i);
/** cards that have come face up since the deal */
const shown = (t: TableView): number[] => round(t).flatMap((b) => (b.e.k === 'play' ? [Number(b.e.card)] : b.e.k === 'start' ? [Number(b.e.top ?? b.g.top)] : []));
const DO: Record<string, string> = { ruko: 'Ruko', ulta: 'Ulta', dolo: '+2', rang: 'Rang', rang4: '+4' };
export const rgOrder = (mode: string, hand: number[]): number[] => (mode === 'num' ? [...hand].sort((a, b) => { const x = rcard(a), y = rcard(b); const n = (c: typeof x) => (c.kind === 'num' ? c.num! : c.color < 0 ? 40 : 20 + 'ruko ulta dolo'.indexOf(c.kind)); return n(x) - n(y) || x.color - y.color; }) : hand);
/** the colour you hold most of, dear cards first when it is a tie */
export function bestColour(hand: number[]): number { let b = 0, w = -1; for (let c = 0; c < 4; c++) { const l = hand.filter((x) => rcard(x).color === c); const s = l.length * 100 + handPoints(l); if (s > w) { w = s; b = c; } } return b; }
function Colours({ t }: { t: TableView }) {
  const v = rg(t); const sh = shown(t); return <div class="kh-rg">{RCOLORS.map((c, i) => { const mine = v.hand.filter((x) => rcard(x).color === i).length, gone = sh.filter((x) => rcard(x).color === i).length; return <div style={{ '--c': c.main } as never}><b><i />{c.name}</b><span>{tr(`${mine} with you`, `${mine} tumhare paas`)}</span><span>{tr(`${gone} played`, `${gone} khele gaye`)}</span><em>{tr(`${Math.max(0, 25 - mine - gone)} hidden`, `${Math.max(0, 25 - mine - gone)} chhupe`)}</em></div>; })}<p class="small">{tr('A colour with few hidden cards is hard for the others to follow.', 'Jis color ke kam patte chhupe hain, usse doosre mushkil se match karenge.')}</p></div>;
}
function Tricky({ t }: { t: TableView }) {
  const v = rg(t); const known = [...v.hand, ...shown(t)]; const kinds = ['ruko', 'ulta', 'dolo', 'rang', 'rang4']; return <div><p>{tr('Cards that change the game, and how many are still hidden:', 'Khel palatne wale patte, aur kitne abhi chhupe hain:')}</p><Bars rows={kinds.map((k) => { const all = ALL.filter((c) => rcard(c).kind === k); const left = all.length - known.filter((c) => rcard(c).kind === k).length; return { name: DO[k], v: left, text: tr(`${left} of ${all.length}`, `${all.length} mein ${left}`) }; })} max={8} /><p class="small">{tr('Rang4 may be played any time, so with many hidden keep a low hand.', '+4 kabhi bhi chal sakta hai: zyada chhupe hon toh haath halka rakho.')}</p></div>;
}
function Close({ t }: { t: TableView }) { const v = rg(t); return <div><Bars max={Math.max(7, ...v.counts)} rows={v.counts.map((n, i) => ({ name: nameOf(t, i), me: i === t.you, v: n, c: n <= 2 ? '#c8372d' : undefined, text: n === 1 ? tr('last card!', 'aakhri patta!') : tr(`${n} cards`, `${n} patte`) }))} /><p>{v.dir === 1 ? tr('Play goes clockwise.', 'Khel ghadi ki taraf chal raha hai.') : tr('Play goes the other way round.', 'Khel ulti taraf chal raha hai.')} {v.turn >= 0 && tr(`After ${nm(t, v.turn)} comes ${nm(t, (v.turn + v.dir + v.counts.length) % v.counts.length)}.`, `${nameOf(t, v.turn)} ke baad ${nm(t, (v.turn + v.dir + v.counts.length) % v.counts.length)}.`)}</p></div>; }
function Weight({ t }: { t: TableView }) { const v = rg(t); const l = [...v.hand].sort((a, b) => rcard(b).points - rcard(a).points); return <div><Nums items={[[handPoints(v.hand), tr('points in your hand', 'point tumhare haath mein')], [v.hand.length, tr('cards', 'patte')]]} /><div class="kh-row wrap">{l.map((c) => <span class="kh-who"><Face g="rangoli" c={c} /><small>{rcard(c).points}</small></span>)}</div><p class="small">{tr('If somebody goes out first, the one with fewer points is placed higher. Throw dear cards early.', 'Koi pehle khatam kar de toh kam point wala upar aata hai. Mehnge patte jaldi khelo.')}</p></div>; }
export const rgKhaas: Khaas = {
  extras: (t) => { const v = rg(t); return [
    { id: 'colours', ic: 'eye', sec: 'look', kind: 'panel', label: tr('Colours still out', 'Kaun sa color kitna bacha'), note: tr('With you, played and hidden', 'Tumhare paas, khele gaye aur chhupe'), Panel: Colours },
    { id: 'tricky', ic: 'star', sec: 'look', kind: 'panel', label: tr('Trick cards left', 'Ruko, Ulta, +2, +4 kitne bache'), note: tr('What may still hit you', 'Kya kya abhi aa sakta hai'), Panel: Tricky },
    { id: 'close', ic: 'flag', sec: 'look', kind: 'panel', label: tr('Who is close to winning?', 'Kaun jeetne ke kareeb hai?'), note: tr('And who plays after whom', 'Aur kiske baad kiski baari'), Panel: Close },
    { id: 'weight', ic: 'scroll', sec: 'look', kind: 'panel', label: tr('Points in my hand', 'Mere haath ke point'), note: tr(`${handPoints(v.hand)} now`, `Abhi ${handPoints(v.hand)}`), Panel: Weight },
    { id: 'signs', ic: 'edit', sec: 'show', kind: 'toggle', label: tr('Write the colour on each card', 'Har patte pe color ka naam'), note: tr('K, M, P or G in the corner: helps if colours look alike', 'Kone mein K, M, P ya G: color milte julte dikhein toh aasaan') },
    { id: 'best', ic: 'bulb', sec: 'show', kind: 'toggle', def: true, label: tr('Point out my best colour', 'Mera sabse accha color batao'), note: tr('When you play a Rang card', 'Jab tum Rang khelo') },
    { id: 'sort', ic: 'sort', sec: 'show', kind: 'pick', def: 'col', label: tr('How my cards are laid', 'Mere patte kaise lagein'), opts: [['col', tr('By colour', 'Color se')], ['num', tr('By number', 'Number se')]] },
    { id: 'draw', ic: 'play', sec: 'auto', kind: 'toggle', label: tr('Draw for me when nothing fits', 'Kuch na chale toh khud uthao'), note: tr('No tap needed', 'Tap ki zaroorat nahi') },
    { id: 'drawn', ic: 'next', sec: 'auto', kind: 'toggle', label: tr('Play a drawn card that fits', 'Uthaya patta chale toh khud khelo'), note: tr('Rang cards still ask you for a colour', 'Rang ho toh color tumse poochhega') },
    { id: 'queue', ic: 'clock', sec: 'auto', kind: 'toggle', label: tr('Choose my next card early', 'Agla patta pehle se chuno'), note: tr('Tap a card while others play', 'Doosron ki baari mein patta chhuo') }]; },
  auto: (t) => { const v = rg(t); if (v.phase !== 'play') return null; const c = autoCard('rangoli', v.legal); if (c) return { a: rcard(c.card).color < 0 ? { t: 'play', card: c.card, color: bestColour(v.hand.filter((x) => x !== c.card)) } : { t: 'play', card: c.card }, ms: c.ms }; if (v.canPass && v.drawn !== null && v.legal.includes(v.drawn) && rcard(v.drawn).color >= 0 && on('rangoli', 'drawn')) return { a: { t: 'play', card: v.drawn }, ms: 700 }; if (v.canDraw && !v.legal.length && on('rangoli', 'draw')) return { a: { t: 'draw' }, ms: 700 }; return null; },
  moments: () => { const pl = (t: TableView) => t.ev.k === 'play' && t.ev.seat === t.you; const out = (t: TableView) => pl(t) && t.ev.out === true; return [
    { id: 'rich', name: tr('Left them holding', 'Sabke haath bhare'), note: tr('Win while everyone else has four cards or more', 'Jeeto jab baaki sabke paas chaar ya zyada patte hon'), hit: (t) => out(t) && rg(t).counts.every((n, i) => i === t.you || n >= 4) },
    { id: 'wild', name: tr('A Rang to finish', 'Rang se rangaai'), note: tr('Win with a Rang card as your last', 'Aakhri patta Rang khel ke jeeto'), hit: (t) => out(t) && rcard(Number(t.ev.card)).color < 0 },
    { id: 'four', name: tr('Four for you', 'Chaar tumhare'), note: tr('Give +4 to somebody on the last card', 'Aakhri patte wale ko +4 do'), hit: (t, p) => pl(t) && rcard(Number(t.ev.card)).kind === 'rang4' && !!p && (() => { const x = (t.ev.penalty as { seat: number } | undefined)?.seat; return x !== undefined && rg(p).counts[x] === 1; })() },
    { id: 'streak', name: tr('My turn again', 'Phir meri baari'), note: tr('Play three cards in a row before anyone else plays', 'Kisi aur ke khelne se pehle lagataar teen patte khelo'), hit: (t) => { if (!pl(t)) return false; const l = beats(t).filter((b) => b.e.k === 'play' || b.e.k === 'draw').slice(-3); return l.length === 3 && l.every((b) => b.e.k === 'play' && b.e.seat === t.you); } },
    { id: 'heap', name: tr('Not my problem', 'Dher aage badhao'), note: tr('In the pile-up game, pass on six cards or more', 'Dher wale khel mein chhe ya zyada patte aage badhao'), hit: (t) => pl(t) && Number(t.ev.pending ?? 0) >= 6 },
    { id: 'climb', name: tr('Down from ten', 'Dus se zero'), note: tr('Win after holding ten cards or more', 'Dus ya zyada patte hone ke baad bhi jeeto'), hit: (t) => out(t) && round(t).some((b) => b.g.counts[t.you] >= 10) },
  ]; },
  records: () => [
    { id: 'pts', label: tr('Points left to the others in a win', 'Jeet mein doosron ke paas bache point'), val: (t) => (rg(t).winner === t.you && rg(t).points ? rg(t).points!.reduce((a, b) => a + b, 0) : null) },
    { id: 'fast', label: tr('Fastest win, in your turns', 'Sabse jaldi jeet, kitni baari mein'), low: true, val: (t) => (rg(t).winner === t.you ? beats(t).filter((b) => b.e.k === 'play' && b.e.seat === t.you).length + beats(t).filter((b) => b.e.k === 'draw' && b.e.seat === t.you).length : null) },
    { id: 'made', label: tr('Cards you made others draw', 'Doosron se uthwaye patte'), val: (t) => beats(t).filter((b) => b.e.k === 'play' && b.e.seat === t.you).reduce((a, b) => a + ((b.e.penalty as { n: number } | undefined)?.n ?? 0), 0) || null },
    { id: 'most', label: tr('Most cards you held and still won', 'Itne patte the, phir bhi jeete'), val: (t) => (rg(t).winner === t.you ? Math.max(...beats(t).map((b) => b.g.counts?.[t.you] ?? 0)) : null) },
  ],
  facts: (t, s) => { const v = rg(t); const l = round(t).filter((b) => b.e.seat === s); const drew = l.filter((b) => b.e.k === 'draw' && Number(b.e.n) > 0); const lastC = drew.length ? drew[drew.length - 1].g.color : -1; return [[tr('Cards left', 'Bache patte'), v.counts[s]], [tr('Cards played', 'Khele patte'), l.filter((b) => b.e.k === 'play').length], [tr('Had to draw', 'Uthane pade'), tr(`${drew.length} times`, `${drew.length} baar`)], [tr('Last had no', 'Pichhli baar nahi tha'), lastC >= 0 ? <b class="rcol"><i style={{ background: RCOLORS[lastC].main }} />{RCOLORS[lastC].name}</b> : '·'], [tr('Gave others', 'Doosron ko diye'), tr(`${fmt(l.reduce((a, b) => a + ((b.e.penalty as { n: number } | undefined)?.n ?? 0), 0))} cards`, `${l.reduce((a, b) => a + ((b.e.penalty as { n: number } | undefined)?.n ?? 0), 0)} patte`)]]; },
};
