import { signal } from '@preact/signals';

/** Two languages: English, and Hindi written the way people type it (Roman letters). */
export type Lang = 'en' | 'hi';
const KEY = 'tm_lang';
function first(): Lang {
  try { const s = localStorage.getItem(KEY); if (s === 'en' || s === 'hi') return s; } catch { /* private mode */ }
  try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone; if (z === 'Asia/Kolkata' || z === 'Asia/Calcutta') return 'hi'; } catch { /* old browser */ }
  return (navigator.languages ?? [navigator.language]).some((l) => /^hi\b/i.test(l)) ? 'hi' : 'en';
}
export const lang = signal<Lang>(first());
export function setLang(l: Lang): void { lang.value = l; document.documentElement.lang = l === 'hi' ? 'hi-Latn' : 'en'; try { localStorage.setItem(KEY, l); } catch { /* private mode */ } }
/** English and Hinglish side by side, so a text is never changed in one language only. */
export const tr = <T, U = T>(en: T, hi: U): T | U => (lang.value === 'hi' ? hi : en);
