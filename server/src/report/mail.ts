import { MAIL_HEAD } from './assets';
import type { Report } from './data';
import { brief, clock, longDay, num, shortDay, span } from './draw';

/**
 * The mail around the PDF: the day's main numbers, so that a look at the phone is enough.
 * Built for Gmail: tables, colours written on every element, no style sheet, no web fonts, no links and nothing loaded from outside.
 * Gmail turns colours around in dark mode and cannot be told not to, so everything that matters is plain text on a flat colour.
 * Only the name of the game is part of the picture, which stays as it is.
 */
const C = { back: '#efe5d0', paper: '#fffaf0', tile: '#f7ecd6', ink: '#2a170d', soft: '#6b5442', line: '#eadfca', lac: '#8c1d17', brass: '#d9a441', cream: '#fff2d6', blue: '#3c63b8', pale: '#a3b4dc' };
const SANS = "font-family:Roboto,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const table = (inner: string, style = '', bg = '') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${bg ? ` bgcolor="${bg}"` : ''} style="width:100%;border-collapse:separate;border-spacing:0;${bg ? `background-color:${bg};` : ''}${style}">${inner}</table>`;
const say = (s: string, size: number, color: string, more = '') => `<div style="${SANS};font-size:${size}px;line-height:${Math.round(size * 1.4)}px;color:${color};${more}">${s}</div>`;
/** short enough for half a phone's width */
const short = (sec: number) => (sec >= 3600 ? brief(sec) : span(sec));
const head = (s: string) => say(s, 17, C.ink, 'font-weight:700;padding-bottom:10px');
// 5.36% is where the name stands in the head picture, which grows and shrinks with the mail; 22px is for a mail app that takes no percentage
const block = (inner: string, pad = '26px 22px 0') => `<tr><td style="padding:${pad};padding-left:5.36%;padding-right:5.36%">${inner}</td></tr>`;

export interface ReportMail { subject: string; text: string; html: string; file: string; inline: { filename: string; content: string; content_id: string; content_type: string } }

export function reportMail(r: Report, sample = false): ReportMail {
  const known = r.days[12]?.n !== null, diff = r.people - r.peopleBefore, year = r.day.slice(0, 4);
  const games = r.games.filter((g) => g.seconds > 0).slice(0, 4), done = r.tables.reduce((a, t) => a + t.n, 0);
  const top = r.hours.indexOf(Math.max(...r.hours)), busy = r.hours[top] ? `${clock(top)} se ${clock((top + 1) % 24)}` : '';
  const than = !known ? 'Ginti ka pehla din' : diff === 0 ? 'Pichhle din jitne hi' : `Pichhle din se ${num(Math.abs(diff))} ${diff > 0 ? 'zyada' : 'kam'} (tab\u00a0${num(r.peopleBefore)}\u00a0the)`;
  const each = span(r.people ? r.seconds / r.people : 0);
  const tag = sample ? 'NAMOONA: ' : '';
  const subject = tag + (r.people ? `Taash Mahal report, ${shortDay(r.day)}: ${num(r.people)} log, ${span(r.seconds)}` : `Taash Mahal report, ${shortDay(r.day)}: koi nahi aaya`);
  const peek = r.people ? `Har ek ka ausat ${each}.${games[0] ? ` Sabse zyada chala ${games[0].name}.` : ''}` : 'Is din game ke page pe koi nahi aaya.';

  const tile = (right: boolean, k: string, v: string, s: string) => `<td width="50%" valign="top" style="width:50%;padding:${right ? '0 0 8px 4px' : '0 4px 8px 0'}">${table(`<tr><td style="padding:12px 14px 13px;border-radius:10px">${say(k, 13, C.soft)}${say(v, 20, C.ink, 'font-weight:700;padding:2px 0 1px')}${say(s || '&nbsp;', 13, C.soft)}</td></tr>`, 'border-radius:10px', C.tile)}</td>`;
  const tiles = table(`<tr>${tile(false, 'Kul samay', short(r.seconds), known ? `pichhle din ${short(r.secondsBefore)}` : '')}${tile(true, 'Har ek ka ausat', short(r.people ? r.seconds / r.people : 0), `${(r.visits / Math.max(1, r.people)).toFixed(1)} baar khola`)}</tr>`
    + `<tr>${tile(false, 'Pehli baar aaye', num(r.fresh), `aane walon ka ${Math.round((r.fresh / Math.max(1, r.people)) * 100)}%`)}${tile(true, 'Poore khele game', num(done), 'practice bhi jod ke')}</tr>`);

  const max = Math.max(1, ...r.days.map((d) => d.n ?? 0));
  // the table shares its width out among the days by itself: a width or padding on the cells would push the last day off the edge
  const bars = table(`<tr>${r.days.map((d, i) => {
    const last = i === r.days.length - 1, h = d.n ? Math.max(3, Math.round((d.n / max) * 92)) : 0;
    return `<td height="114" valign="bottom" align="center" style="height:114px;padding:0;vertical-align:bottom">${last && (d.n ?? 0) < 10_000 ? say(num(d.n ?? 0), 13, C.ink, 'font-weight:700;padding-bottom:3px;white-space:nowrap') : ''}${h ? `<div style="height:${h}px;line-height:${h}px;margin:0 2px;font-size:0;background-color:${last ? C.blue : C.pale};border-radius:3px 3px 0 0">&nbsp;</div>` : ''}</td>`;
  }).join('')}</tr>`, `table-layout:fixed;border-bottom:1px solid ${C.soft}`)
    + table(`<tr><td align="left" style="padding-top:5px">${say(shortDay(r.days[0]?.day ?? r.day), 13, C.soft)}</td><td align="right" style="text-align:right;padding-top:5px">${say(shortDay(r.day), 13, C.soft)}</td></tr>`);

  const most = games[0]?.seconds ?? 1;
  const list = table(games.map((g) => `<tr><td style="padding:0 0 12px">${table(`<tr><td>${say(esc(g.name), 15, C.ink, 'font-weight:700')}</td><td align="right" style="text-align:right;white-space:nowrap">${say(`${esc(brief(g.seconds))} &middot; ${num(g.people)} log`, 15, C.ink)}</td></tr>`)}`
    + `<table role="presentation" width="${Math.max(2, Math.round((g.seconds / most) * 100))}%" cellpadding="0" cellspacing="0" border="0" style="width:${Math.max(2, Math.round((g.seconds / most) * 100))}%;border-spacing:0;margin-top:5px"><tr><td height="6" style="height:6px;line-height:6px;font-size:0;background-color:${C.blue};border-radius:3px">&nbsp;</td></tr></table></td></tr>`).join(''));

  const rows = [
    `<tr><td style="background-color:${C.lac};font-size:26px;line-height:32px;font-weight:700;color:${C.cream}"><img src="cid:head" width="560" alt="Taash Mahal" style="display:block;width:100%;height:auto;border:0;font-family:Georgia,serif"></td></tr>`,
    block(say(`Roz ki report &middot; ${longDay(r.day)}`, 15, C.soft), '18px 22px 0'),
    ...(sample ? [block(say('NAMOONA: sab number banawati hain', 14, C.lac, 'font-weight:700'), '4px 22px 0')] : []),
    block(`<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle">${say(num(r.people), 54, C.ink, 'font-weight:700;line-height:56px;letter-spacing:-1px')}</td><td valign="middle" style="padding-left:14px">${say(r.people === 1 ? 'aadmi aaya' : 'log aaye', 19, C.ink, 'font-weight:700')}${say(than, 14, C.soft)}</td></tr></table>`, '12px 22px 0'),
    ...(r.people ? [
      block(tiles, '18px 22px 0'),
      block(head('Pichhle 14 din, roz kitne log') + bars, '18px 22px 0'),
      ...(games.length ? [block(head('Sabse zyada chale') + list)] : []),
      ...(busy ? [block(say(`Sabse zyada bheed <b>${busy}</b> ke beech rahi, <b>${num(r.hours[top])}&nbsp;log</b>.`, 15, C.ink), '8px 22px 0')] : []),
    ] : [block(say('Is din game ke page pe koi nahi aaya.', 16, C.ink), '18px 22px 0')]),
    block(table(`<tr><td style="padding:14px 16px;border-left:3px solid ${C.brass}">${say(r.people ? 'Poori report PDF mein hai' : 'PDF saath mein hai', 15, C.ink, 'font-weight:700')}${r.people ? say('Har game ka hisaab, kis samay kitne log, phone ya computer, aur log kahan se aaye.', 14, C.soft, 'padding-top:2px') : ''}</td></tr>`, '', C.tile), '24px 22px 0'),
    block(say('Yeh email har raat 12 ke baad game ka server khud bhejta hai. Ismein sirf game ke apne page ki ginti hai, portals ki nahi. Kisi khiladi ka naam ya number ismein nahi hota.', 13, C.soft, `border-top:1px solid ${C.line};padding-top:14px`), '24px 22px 26px'),
  ];
  const html = `<!doctype html><html lang="hi-Latn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(subject)}</title></head>`
    + `<body style="margin:0;padding:0;background-color:${C.back}"><div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${C.back}">${esc(peek)}${'&#8199;&#847; '.repeat(40)}</div>`
    + table(`<tr><td align="center" style="padding:0 0 20px">${table(rows.join(''), 'max-width:560px;margin:0 auto;text-align:left', C.paper)}</td></tr>`, '', C.back) + '</body></html>';

  const text = [
    ...(sample ? ['NAMOONA: sab number banawati hain', ''] : []),
    `Taash Mahal, roz ki report`, `${longDay(r.day)}, raat 12 se raat 12 tak`, '',
    ...(r.people ? [
      `Log aaye: ${num(r.people)}`, than, `Kul samay: ${span(r.seconds)}`, `Har ek ka ausat: ${each}`, `Pehli baar aaye: ${num(r.fresh)}`, `Poore khele game: ${num(done)}`,
      ...(games.length ? ['', 'Sabse zyada chale:', ...games.map((g) => `- ${g.name}: ${span(g.seconds)}, ${num(g.people)} log`)] : []),
      ...(busy ? ['', `Sabse zyada bheed ${busy} ke beech rahi, ${num(r.hours[top])} log.`] : []),
    ] : ['Is din game ke page pe koi nahi aaya.']),
    '', r.people ? 'Poori report PDF mein hai.' : 'PDF saath mein hai.', '', 'Yeh email har raat 12 ke baad game ka server khud bhejta hai.',
  ].join('\n');
  return { subject, text, html, file: `Taash Mahal report ${shortDay(r.day)} ${year}.pdf`, inline: { filename: 'taash-mahal.jpg', content: MAIL_HEAD.jpeg, content_id: 'head', content_type: 'image/jpeg' } };
}
