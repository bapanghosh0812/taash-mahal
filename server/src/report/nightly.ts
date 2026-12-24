import { CONFIG } from '../config';
import { forgetOldCounts, writeCounts } from '../count';
import { getSetting, setSetting } from '../db';
import { dayKey } from '../util';
import { dayReport, shift } from './data';
import { drawReport } from './draw';
import { reportMail } from './mail';

/** The daily report by mail: soon after midnight, for the day that just ended. */
const MIN = 60_000;
let busy = false, tryAt = 0;

export const reportPdf = async (day: string): Promise<Buffer> => { await writeCounts(); return drawReport(await dayReport(day)); };

/** Sends one day's report to the owner. `once` makes sure a repeated try never becomes a second mail. */
export async function sendReport(day: string, once?: string): Promise<void> {
  if (!CONFIG.reportTo || !CONFIG.mailKey) throw new Error('REPORT_TO and RESEND_API_KEY are not set on the server');
  await writeCounts();
  const r = await dayReport(day), { subject, text, html, file, inline } = reportMail(r);
  const res = await fetch(CONFIG.mailUrl, {
    method: 'POST', signal: AbortSignal.timeout(30_000),
    headers: { authorization: `Bearer ${CONFIG.mailKey}`, 'content-type': 'application/json', ...(once ? { 'idempotency-key': once } : {}) },
    body: JSON.stringify({ from: CONFIG.reportFrom, to: [CONFIG.reportTo], subject, text, html, attachments: [{ filename: file, content: drawReport(r).toString('base64'), content_type: 'application/pdf' }, inline] }),
  });
  if (res.ok) return;
  const why = (await res.text().catch(() => '')).slice(0, 300);
  // the same night's mail was already taken, only its answer got lost
  if (once && res.status === 409 && /invalid_idempotent_request/.test(why)) return;
  throw new Error(`mail service said ${res.status}: ${why}`);
}

/** Called every few seconds. Tries again every 10 minutes until the night's mail has gone. */
export async function nightlyTick(t = Date.now()): Promise<void> {
  if (busy || !CONFIG.reportTo || !CONFIG.mailKey || t < tryAt) return;
  const day = shift(dayKey(t), -1);
  // one minute after midnight, so that the last counts of the day are in
  if (dayKey(t - MIN) !== dayKey(t)) return;
  busy = true;
  try {
    const last = await getSetting<string>('report_sent', '');
    // the first night after switching it on: begin with the coming midnight
    if (!last) { await setSetting('report_sent', day); return; }
    if (last >= day) { tryAt = t + 20_000; return; }
    tryAt = t + 10 * MIN;
    await sendReport(day, `taash-mahal-report-${day}`);
    await setSetting('report_sent', day);
    console.log(`daily report for ${day} sent`);
    await forgetOldCounts();
  } finally { busy = false; }
}
