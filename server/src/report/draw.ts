import { BOLD, COVER, TEXT, TITLE } from './assets';
import { Pdf, textWidth, wrap, type TextStyle } from './pdf';
import type { Report } from './data';

/** Draws the daily report (Hinglish, half-A4 pages: large enough to read on a phone without zooming). */
const C = { paper: '#fffaf0', ink: '#2a170d', soft: '#6b5442', grid: '#eadfca', base: '#cdbb99', lac: '#8c1d17', brass: '#d9a441', cream: '#fff2d6', blue: '#3c63b8', pale: '#b9c6e2', gold: '#c9820c', green: '#1d7a4b' };
const W = 420, H = 595, L = 28, R = W - 28, IN = R - L;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'July', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dt = (day: string) => new Date(Date.parse(day));
export const longDay = (day: string) => `${DAYS[dt(day).getUTCDay()]}, ${dt(day).getUTCDate()} ${MON[dt(day).getUTCMonth()]} ${dt(day).getUTCFullYear()}`;
export const shortDay = (day: string) => `${dt(day).getUTCDate()} ${MON[dt(day).getUTCMonth()]}`;
export const num = (v: number) => v.toLocaleString('en-IN');
export function span(sec: number): string {
  if (sec > 0 && sec < 60) return `${Math.round(sec)} second`;
  const m = Math.round(sec / 60), h = Math.floor(m / 60);
  return h ? `${num(h)} ${h === 1 ? 'ghanta' : 'ghante'}${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}
export const brief = (sec: number) => { const m = Math.round(sec / 60); return m >= 6000 ? `${num(Math.floor(m / 60))}h` : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : sec > 0 && m === 0 ? '< 1m' : `${m}m`; };
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const clock = (h: number) => (h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`);
const FROM: Record<string, string> = {
  direct: 'Seedha link ya bookmark', invite: 'Dost ke table link se', google: 'Google', bing: 'Bing', search: 'Doosre search', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp',
  youtube: 'YouTube', telegram: 'Telegram', x: 'X (Twitter)', reddit: 'Reddit', github: 'GitHub', ai: 'ChatGPT jaise AI', other: 'Koi aur website',
};
const TABLE: Record<Report['tables'][number]['kind'], string> = { public: 'Coin table', private: 'Doston ki private table', tourney: 'Tournament', solo: 'Solitaire', practice: 'Free practice' };

const T = (size: number, color = C.ink, align?: TextStyle['align']): TextStyle => ({ font: TEXT, size, color, align });
const B = (size: number, color = C.ink, align?: TextStyle['align']): TextStyle => ({ font: BOLD, size, color, align });

/** clean steps for an axis: at most 4 lines, whole numbers */
function ticks(max: number): number[] {
  const raw = Math.max(1, max) / 3, p = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((x) => x * p).find((x) => x >= raw)!);
  const out = [0]; while (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out.length > 1 ? out : [0, 1];
}

export function drawReport(r: Report, sample = false): Buffer {
  const d = new Pdf(W, H);
  let y = 0;
  const page = () => { d.page(); d.box(0, 0, W, H, C.paper); y = 34; };
  const head = (s: string, sub?: string) => { d.text(L, y + 11, s, B(13.5)); if (sub) d.text(L, y + 25, sub, T(9.2, C.soft)); y += sub ? 36 : 22; };
  const para = (s: string, st = T(9.6, C.soft), lead = 13.5) => { for (const l of wrap(s, st.font, st.size, IN)) { d.text(L, y + 9, l, st); y += lead; } };

  /** Columns from one baseline. Only the marked ones carry a number; the axis says the rest. */
  const columns = (vals: (number | null)[], h: number, o: { thick: number; tone: (i: number) => string; say: number[]; under: (i: number) => string | null }) => {
    const top = y + 14, bot = top + h, x0 = L + 24, w = R - x0;
    const tk = ticks(Math.max(0, ...vals.map((v) => v ?? 0))), max = tk[tk.length - 1];
    const Y = (v: number) => bot - (v / max) * h;
    for (const t of tk) { if (t) d.line(x0, Y(t), R, Y(t), C.grid); d.text(x0 - 6, Y(t) + 3, num(t), T(8, C.soft, 'right')); }
    const slot = w / vals.length, thick = Math.min(o.thick, slot - 2);
    vals.forEach((v, i) => {
      const x = x0 + slot * i + (slot - thick) / 2, mid = x0 + slot * (i + .5);
      if (v) d.box(x, Y(v), thick, bot - Y(v), o.tone(i), [3, 3, 0, 0]);
      if (v !== null && o.say.includes(i)) d.text(mid, Y(v) - 4, num(v), B(9.6, C.ink, 'center'));
      const u = o.under(i); if (u) d.text(mid, bot + 11, u, T(8, C.soft, 'center'));
    });
    d.line(x0, bot, R, bot, C.base, .8);
    y = bot + 20;
  };
  /** Rows of name, bar and number. */
  const bars = (rows: { name: string; v: number }[], names: number) => {
    const max = Math.max(1, ...rows.map((x) => x.v)), x0 = L + names, w = R - 34 - x0;
    for (const x of rows) {
      d.text(L, y + 10, x.name, T(10));
      d.box(x0, y + 2.5, Math.max(x.v ? 2 : 0, (x.v / max) * w), 9, C.blue, [0, 3, 3, 0]);
      d.text(x0 + (x.v / max) * w + 6, y + 10, num(x.v), B(9.6));
      y += 17;
    }
    d.line(x0, y - rows.length * 17, x0, y - 2, C.base, .8);
    y += 8;
  };
  /** One whole split into parts, with the shares printed inside. */
  const split = (parts: { name: string; v: number; color: string }[]) => {
    const all = parts.reduce((a, p) => a + p.v, 0); if (!all) return;
    const shown = parts.filter((p) => p.v > 0), room = IN - 2 * (shown.length - 1);
    let x = L;
    for (const p of shown) {
      const w = (p.v / all) * room, say = `${pct(p.v, all)}%`;
      d.box(x, y, w, 24, p.color, 4);
      if (textWidth(say, BOLD, 10.5) + 14 < w) d.text(x + 8, y + 15.8, say, B(10.5, '#ffffff'));
      x += w + 2;
    }
    y += 34; x = L;
    for (const p of parts) { d.box(x, y, 8, 8, p.color, 2); x += 12 + d.text(x + 12, y + 7.6, `${p.name}: ${num(p.v)}`, T(9.6)) + 16; }
    y += 24;
  };
  const facts = (rows: [string, string][]) => { for (const [k, v] of rows) { d.text(L, y + 10, k, T(10)); d.text(R, y + 10, v, B(10, C.ink, 'right')); d.line(L, y + 17, R, y + 17, C.grid); y += 21; } y += 6; };

  /* ---------- page 1: the day at a glance ---------- */
  page();
  d.picture(COVER, 0, 0, W, 128);
  d.box(0, 126, W, 2.5, C.brass);
  d.box(0, 128.5, W, 50, C.lac);
  d.text(L, 161, 'Taash Mahal', { font: TITLE, size: 25, color: C.cream });
  d.text(R, 151, longDay(r.day), B(11, C.cream, 'right'));
  d.text(R, 166, 'Raat 12 se raat 12 tak', T(9.4, '#f0cfa0', 'right'));
  y = 198;
  const big = d.text(L, y + 40, num(r.people), B(54));
  d.text(L + big + 12, y + 22, r.people === 1 ? 'aadmi aaya' : 'log aaye', B(15));
  const known = r.days[12].n !== null, diff = r.people - r.peopleBefore;
  const than = !known ? 'Ginti ka pehla din' : diff === 0 ? 'Pichhle din jitne hi' : `Pichhle din se ${num(Math.abs(diff))} ${diff > 0 ? 'zyada' : 'kam'}`;
  const full = known && diff ? `${than} (tab ${num(r.peopleBefore)} the)` : than;
  d.text(L + big + 12, y + 38, L + big + 12 + textWidth(full, TEXT, 10.2) <= R ? full : than, T(10.2, C.soft));
  y += 58;
  const tiles: [string, string, string][] = [
    ['Kul samay', span(r.seconds), known ? `pichhle din ${span(r.secondsBefore)}` : ''],
    ['Har ek ka ausat', span(r.people ? r.seconds / r.people : 0), r.people ? `${(r.visits / r.people).toFixed(1)} baar khola` : ''],
    ['Pehli baar aaye', num(r.fresh), r.people ? `aane walon ka ${pct(r.fresh, r.people)}%` : ''],
    ['Poore khele game', num(r.tables.reduce((a, t) => a + t.n, 0)), 'practice bhi jod ke'],
  ];
  const tw = (IN - 10) / 2;
  tiles.forEach(([k, v, s], i) => {
    const x = L + (i % 2) * (tw + 10), ty = y + Math.floor(i / 2) * 60;
    d.box(x, ty, tw, 52, '#f7ecd6', 6);
    d.text(x + 11, ty + 15, k, T(9.4, C.soft)); d.text(x + 11, ty + 32, v, B(15)); if (s) d.text(x + 11, ty + 45, s, T(8.6, C.soft));
  });
  y += 134;
  if (r.days.some((x) => x.n)) {
    const best = r.days.reduce((a, x, i) => ((x.n ?? -1) > (r.days[a].n ?? -1) ? i : a), 0);
    head('Pichhle 14 din, roz kitne log');
    columns(r.days.map((x) => x.n), 100, { thick: 15, tone: (i) => (i === 13 ? C.blue : C.pale), say: best === 13 ? [13] : best === 12 ? [13] : [best, 13], under: (i) => (i % 2 ? shortDay(r.days[i].day) : null) });
  } else para('Is din game ke page pe koi nahi aaya. Baaki panne tab bharenge jab log aayenge.', T(11), 16);

  if (r.people) {
    /* ---------- page 2: games ---------- */
    page();
    head('Kaunsa game kitna chala', 'Upar wala sabse zyada der khela gaya. Patti uska samay dikhati hai.');
    const col = [L + 196, L + 258, L + 312, R];
    ['Log', 'Samay', 'Poore', 'Chhode'].forEach((s, i) => d.text(col[i], y + 8, s, T(8.8, C.soft, 'right')));
    y += 13; d.line(L, y, R, y, C.base, .8);
    const most = Math.max(1, ...r.games.map((g) => g.seconds));
    for (const g of r.games) {
      const fin = g.done + g.practice, st = g.seconds || fin || g.left ? C.ink : C.soft;
      d.text(L, y + 13, g.name, B(10.6, st));
      d.box(L, y + 18, (g.seconds / most) * 150, 4, C.blue, [0, 2, 2, 0]);
      [num(g.people), brief(g.seconds), num(fin), num(g.left)].forEach((s, i) => d.text(col[i], y + 16, s, i === 1 ? B(10.4, st, 'right') : T(10.4, st, 'right')));
      y += 28; d.line(L, y, R, y, C.grid);
    }
    y += 8;
    para(`Poore: khatam tak khele gaye. Chhode: khatam hone se pehle table se chale gaye. ${r.lobbySeconds ? `Game chunne, dukaan aur baaki pannon pe ${span(r.lobbySeconds)} gaye.` : ''}`, T(9, C.soft), 12.5);
    y += 12;
    head('Kis tarah ki table pe');
    facts([...r.tables.map((t): [string, string] => [TABLE[t.kind], `${num(t.n)} game poore`]), ['Table jahan 2 ya zyada asli log saath the', num(r.together)]]);

    /* ---------- page 3: people ---------- */
    page();
    const top = r.hours.indexOf(Math.max(...r.hours));
    head('Kis samay kitne log the', r.hours[top] ? `Sabse zyada bheed ${clock(top)} se ${clock((top + 1) % 24)} ke beech, ${num(r.hours[top])} log.` : undefined);
    columns(r.hours, 92, { thick: 10, tone: (i) => (i === top ? C.blue : C.pale), say: r.hours[top] ? [top] : [], under: (i) => (i % 4 === 0 ? clock(i) : null) });
    y += 8;
    head('Log kitni der ruke');
    bars(['1 min se kam', '1 se 5 min', '5 se 15 min', '15 se 30 min', '30 min se 1 ghanta', '1 ghante se zyada'].map((name, i) => ({ name, v: r.stay[i] })), 112);
    head('Phone ya computer');
    split([{ name: 'Phone', v: r.device.phone, color: C.blue }, { name: 'Tablet', v: r.device.tablet, color: C.gold }, { name: 'Computer', v: r.device.computer, color: C.green }]);
    head('Naye log wapas aaye ya nahi');
    const back = (n: number, of: number, when: string) => (of ? `${when} pehli baar aaye ${num(of)} mein se ${num(n)} (${pct(n, of)}%) is din phir aaye.` : `${when} koi naya nahi aaya tha.`);
    para(back(r.back.back1, r.back.fresh1, 'Ek din pehle'), T(10.4), 15);
    if (r.days[6].n !== null) para(back(r.back.back7, r.back.fresh7, '7 din pehle'), T(10.4), 15);

    /* ---------- page 4: where from, and the rest ---------- */
    page();
    head('Kahan se aaye', 'Kitni baar game khula, aur kis jagah se.');
    const few = r.came.slice(0, 6), rest = r.came.slice(6).reduce((a, x) => a + x.n, 0);
    bars([...few.map((x) => ({ name: FROM[x.from] ?? x.from, v: x.n })), ...(rest ? [{ name: 'Baaki sab', v: rest }] : [])], 142);
    head('Baaki hisaab');
    facts([
      ['Ek saath sabse zyada online', `${num(r.peak)} log`],
      ['Dukaan se kharida', r.shop.n ? `${num(r.shop.n)} cheezein, ${num(r.shop.coins)} coin` : 'Kuch nahi'],
      ...(r.shop.top.length ? [['Sabse zyada biki', r.shop.top.map((x) => x.name).join(', ')] as [string, string]] : []),
      ['Roz ki gullak kholi', `${num(r.daily)} baar`], ['Mission poore kiye', num(r.missions)], ['Coin khatam, phir se liye', `${num(r.refills)} baar`],
      ...r.cups.map((c): [string, string] => [c.title, c.status === 'cancelled' ? `Radd, sirf ${num(c.entries)} log aaye` : `${num(c.entries)} log khele`]),
      ['Cheating ka shak', r.flags ? `${num(r.flags)} baar, admin page pe dekho` : 'Kahin nahi'],
      ['Server chala', r.up >= 1430 ? 'Poora din' : `${span(r.up * 60)}, baaki samay band tha`],
    ]);
  }
  const how = 'Ginti kaise hoti hai: ek phone ya computer ek aadmi gina jaata hai. Samay tabhi ginta hai jab game screen pe khula ho aur 2 minute ke andar kuch dabaya gaya ho. Kisi ka naam, number ya jagah is report mein nahi hai. GamePix, Y8, Poki aur CrazyGames ke khiladi ismein nahi hain, unki ginti unke apne dashboard mein dikhti hai.';
  const lines = wrap(how, TEXT, 8.6, IN).length * 12;
  if (y + lines > H - 44) page();
  y = Math.max(y + 6, H - 44 - lines);
  para(how, T(8.6, C.soft), 12);

  const all = d.count;
  for (let i = 0; i < all; i++) d.on(i, () => {
    d.line(L, H - 30, R, H - 30, C.grid);
    d.text(L, H - 18, sample ? 'NAMOONA: sab number banawati hain, asli nahi' : `Taash Mahal, ${longDay(r.day)}`, sample ? B(9, C.lac) : T(8.6, C.soft));
    d.text(R, H - 18, `${i + 1} / ${all}`, T(8.6, C.soft, 'right'));
    if (sample) d.stamp('NAMOONA', BOLD, 92, C.lac, .07);
  });
  return d.build(`Taash Mahal ki report, ${shortDay(r.day)}`);
}
