import { platform } from './platform';

/** Which site this visit came from: only its name, never the page or anything after it. The server keeps one of a few fixed words. */
export function cameFrom(): string | undefined {
  if (platform.id !== 'web') return undefined;
  const p = new URLSearchParams(location.search);
  if (p.get('table')) return 'invite';
  // a link we shared ourselves can say where, for example ?utm_source=instagram
  const tag = p.get('utm_source');
  if (tag && /^[a-z.]{1,40}$/i.test(tag)) return tag.includes('.') ? tag : tag + '.com';
  try { const h = new URL(document.referrer).hostname; return h === location.hostname ? undefined : h; } catch { return undefined; }
}
