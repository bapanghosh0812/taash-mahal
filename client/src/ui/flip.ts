/**
 * Moves keyed elements between two renders with flying copies in a flat top layer, so cards
 * and chips travel smoothly from hand to table, table to winner, deck to hand, in every game.
 */
export interface Snap { rect: DOMRect; html: string; cls: string }

export function snapshot(root: HTMLElement): Map<string, Snap> {
  const m = new Map<string, Snap>();
  root.querySelectorAll<HTMLElement>('[data-k]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    m.set(el.dataset.k!, { rect: r, html: el.outerHTML, cls: el.className });
  });
  return m;
}

function layer(): HTMLElement {
  let l = document.getElementById('fly-layer');
  if (!l) { l = document.createElement('div'); l.id = 'fly-layer'; document.body.appendChild(l); }
  return l;
}

function clone(html: string, r: DOMRect): HTMLElement {
  const w = document.createElement('div');
  w.className = 'fly';
  w.innerHTML = html;
  const inner = w.firstElementChild as HTMLElement | null;
  if (inner) { inner.style.cssText += ';position:static;transform:none;animation:none;margin:0;width:100%;height:100%;left:auto;top:auto'; inner.removeAttribute('data-k'); }
  Object.assign(w.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  layer().appendChild(w);
  return w;
}

const centerOf = (el: Element | null): { x: number; y: number } | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/** Flies everything that moved since `before`; resolves when the flights end. Returns how long it took. */
export async function flip(root: HTMLElement, before: Map<string, Snap>, exitSeat: number | null, ms = 300): Promise<number> {
  const jobs: Promise<unknown>[] = [];
  const seen = new Set<string>();
  const avatarOf = (seat: number) => centerOf(root.querySelector(`[data-seat="${seat}"] .avatar`));
  let delay = 0;
  root.querySelectorAll<HTMLElement>('[data-k]').forEach((el) => {
    const k = el.dataset.k!;
    seen.add(k);
    const to = el.getBoundingClientRect();
    if (to.width === 0) return;
    const old = before.get(k);
    let from: { x: number; y: number; w: number; h: number } | null = null;
    if (old) {
      if (Math.abs(old.rect.left - to.left) < 2 && Math.abs(old.rect.top - to.top) < 2 && Math.abs(old.rect.width - to.width) < 2) return;
      from = { x: old.rect.left, y: old.rect.top, w: old.rect.width, h: old.rect.height };
    } else if (el.dataset.from) {
      const src = el.dataset.from;
      const c = src === 'deck' ? centerOf(root.querySelector('.deal-origin')) : src.startsWith('seat:') ? avatarOf(Number(src.slice(5))) : centerOf(root.querySelector(src));
      if (!c) return;
      from = { x: c.x - to.width * 0.3, y: c.y - to.height * 0.3, w: to.width * 0.6, h: to.height * 0.6 };
    } else return;
    const d = el.dataset.from === 'deck' ? (delay += 40) : 0;
    const fly = clone(old?.html ?? el.outerHTML, to);
    el.style.visibility = 'hidden';
    const sx = from.w / to.width, sy = from.h / to.height;
    const a = fly.animate([
      { transform: `translate(${from.x - to.left}px, ${from.y - to.top}px) scale(${sx}, ${sy})`, opacity: old ? 1 : 0.2 },
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
    ], { duration: ms, delay: d, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'backwards' });
    jobs.push(a.finished.catch(() => {}).then(() => { fly.remove(); el.style.visibility = ''; }));
  });
  if (exitSeat !== null && exitSeat >= 0) {
    const target = avatarOf(exitSeat);
    let i = 0;
    for (const [k, s] of before) {
      if (seen.has(k) || !target) continue;
      const fly = clone(s.html, s.rect);
      const dx = target.x - (s.rect.left + s.rect.width / 2), dy = target.y - (s.rect.top + s.rect.height / 2);
      const a = fly.animate([
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(.3) rotate(${(i++ % 4 - 1.5) * 14}deg)`, opacity: 0.1 },
      ], { duration: ms + 120, delay: i * 30, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' });
      jobs.push(a.finished.catch(() => {}).then(() => fly.remove()));
    }
  }
  const t0 = performance.now();
  await Promise.all(jobs);
  return performance.now() - t0;
}
