import type { ComponentChildren, JSX } from 'preact';
import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import * as THREE from 'three';
import { Stage, warm, type Quality } from './stage';
import type { At, Piece } from './pieces';
import { settings } from '../store';
import { phoneOf, view } from './view';

/** Joins the 3D stage and the flat interface: one canvas behind the app, HTML pinned to points of the scene. */
export const stage = signal<Stage | null>(null);
export const stageError = signal('');
if (import.meta.env.DEV || import.meta.env.VITE_TEST) { (globalThis as any).tm = { stage }; void import('../store').then((q) => { (globalThis as any).tmGo = (v: any) => { q.screen.value = v; }; (globalThis as any).tm.store = q; }); }
const finger = matchMedia('(pointer: coarse)').matches;
const shape = (W: number, H: number) => { const phone = phoneOf(W, H, finger); view.phone = phone; document.documentElement.classList.toggle('ph', phone); return { W, H, tall: W / H < .8, low: H < 480, phone }; };
export const box = signal(shape(innerWidth, innerHeight));

export interface DropInfo { piece: Piece; target: Piece | null; x: number; y: number }
export interface Input { onDrop?: (d: DropInfo) => void; onDrag?: (d: DropInfo) => void; onEmpty?: () => void; dragKeys?: (p: Piece) => string[]; dragHeight?: number }
let input: Input = {};

function guess(): Quality {
  const n = navigator as unknown as { deviceMemory?: number; hardwareConcurrency?: number }; const mem = n.deviceMemory ?? 4, cores = n.hardwareConcurrency ?? 4; const touch = matchMedia('(pointer: coarse)').matches;
  if (mem <= 2 || cores <= 2) return 'low'; if (touch) return mem >= 6 && cores >= 8 ? 'high' : 'mid'; return mem >= 8 && cores >= 6 ? 'high' : 'mid';
}

export function StageHost(): JSX.Element {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = cv.current!; let s: Stage;
    try { const q = settings.value.quality; s = new Stage(c, q === 'auto' ? guess() : q); s.auto = q === 'auto'; } catch (e) { console.warn(e); stageError.value = 'This device could not open the 3D view. Turn on hardware acceleration (WebGL) in the browser, or try another browser.'; return; }
    s.reduce = settings.value.reduceMotion; const light = () => s.setCardLight(settings.value.cards === 'bright' ? 1.7 : settings.value.cards === 'dark' ? 1.6 : 1.05); light();
    const fit = () => { const r = c.parentElement!.getBoundingClientRect(); shape(Math.round(r.width || innerWidth), Math.round(r.height || innerHeight)); s.resize(); const W = s.W, H = s.H; if (W !== box.value.W || H !== box.value.H) box.value = shape(W, H); }; fit();
    const ro = new ResizeObserver(fit); ro.observe(c.parentElement!); void warm().then(() => { stage.value = s; s.start(); });
    /* pointer: tap, hover, drag */
    let down: { id: number; x: number; y: number; p: Piece | null; on: boolean; touch: boolean } | null = null; const at = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
    const target = (x: number, y: number, touch: boolean) => { const d = s.pieces.drag; return s.pickAt(x, y, touch, (p) => (p.t === 'zone' || !!p.drag || !!p.tap) && !(d?.keys.includes(p.k))); };
    const pd = (e: PointerEvent) => { if (e.button > 0) return; const [x, y] = at(e); const touch = e.pointerType !== 'mouse'; const p = s.pickAt(x, y, touch); down = { id: e.pointerId, x, y, p, on: false, touch }; if (p && touch) s.pieces.hover = p.k; try { c.setPointerCapture(e.pointerId); } catch { /* optional */ } };
    const pm = (e: PointerEvent) => {
      const [x, y] = at(e);
      if (down && down.id === e.pointerId) { if (!down.on && down.p?.drag && Math.hypot(x - down.x, y - down.y) > 8) { down.on = true; const keys = input.dragKeys?.(down.p) ?? [down.p.k]; s.pieces.drag = { keys, x, y, h: input.dragHeight ?? s.H * .2 }; s.pieces.hover = null; } if (down.on && s.pieces.drag) { s.pieces.drag.x = x; s.pieces.drag.y = y; input.onDrag?.({ piece: down.p!, target: target(x, y, down.touch), x, y }); } return; }
      if (e.pointerType === 'mouse') { const p = s.pickAt(x, y, false); s.pieces.hover = p?.k ?? null; c.style.cursor = p ? (p.drag ? 'grab' : 'pointer') : ''; }
    };
    const pu = (e: PointerEvent) => {
      const d = down; if (!d || d.id !== e.pointerId) return; down = null; const [x, y] = at(e); if (d.touch) s.pieces.hover = null;
      if (d.on) { const t = target(x, y, d.touch); s.pieces.drag = null; input.onDrop?.({ piece: d.p!, target: t, x, y }); return; }
      if (e.type === 'pointercancel') return; if (Math.hypot(x - d.x, y - d.y) > 24) return; if (d.p?.tap) d.p.tap(); else if (!d.p) input.onEmpty?.();
    };
    c.addEventListener('pointerdown', pd); c.addEventListener('pointermove', pm); c.addEventListener('pointerup', pu); c.addEventListener('pointercancel', pu); c.addEventListener('pointerleave', () => { if (!down) s.pieces.hover = null; });
    const stop = settings.subscribe((v) => { s.reduce = v.reduceMotion; light(); });
    return () => { ro.disconnect(); stop(); s.stop(); };
  }, []);
  return <div class="stage-host" aria-hidden="true"><canvas ref={cv} /></div>;
}

/** Puts a list of things on the table (or in the hand) and keeps it in step with the view. */
export function usePieces(list: Piece[], inp: Input = {}): void {
  const s = stage.value; useLayoutEffect(() => { input = inp; }); useLayoutEffect(() => { s?.show(list, !s.running); });
}
export function clearPieces(): void { stage.peek()?.pieces.clear(); input = {}; }

/** An HTML element that stays over a point of the scene. */
export function Pin({ at, head, dx = 0, dy = 0, lift = 0, class: cls = '', children, ax = .5, ay = 1, style, minY = 0 }: { at?: At; head?: number; dx?: number; dy?: number; lift?: number; class?: string; children?: ComponentChildren; ax?: number; ay?: number; style?: JSX.CSSProperties; minY?: number }) {
  const el = useRef<HTMLDivElement>(null); const s = stage.value; const ref = useRef({ at, head, lift }); ref.current = { at, head, lift };
  useLayoutEffect(() => { if (!s || !el.current) return; const up = new THREE.Vector3(); return s.anchor(el.current, () => { const r = ref.current; const p = r.head !== undefined ? s.head(r.head) : r.at ? s.world(r.at) : null; if (p && r.lift) p.add(up.set(0, r.lift, 0)); return p; }, minY); }, [s, minY]);
  return <div class={'pin ' + cls} ref={el}><div class="pin-in" style={{ ...style, transform: `translate(${-ax * 100}%, ${-ay * 100}%) translate(${dx}px, ${dy}px) translate(var(--nx, 0px), var(--ny, 0px))` }}>{children}</div></div>;
}

/** Name plates never lie on each other or run off the screen: a few times a second any two that touch are moved apart by the shortest way. */
export function useApart(sel: string, dep: unknown) {
  const run = useRef<() => void>(() => {}); useLayoutEffect(() => run.current(), [dep]);
  useEffect(() => {
    const go = () => {
      const els = [...document.querySelectorAll<HTMLElement>(sel)]; if (els.length < 1) return; const W = innerWidth, off = els.map((e) => [parseFloat(e.style.getPropertyValue('--nx')) || 0, parseFloat(e.style.getPropertyValue('--ny')) || 0]);
      const r = els.map((e, i) => { const q = e.getBoundingClientRect(); return { l: q.left - off[i][0], t: q.top - off[i][1], w: q.width, h: q.height, x: 0, y: 0 }; }); const inside = (a: typeof r[0]) => { a.x = Math.min(Math.max(a.x, 5 - a.l), W - 5 - a.w - a.l); };
      r.forEach(inside);
      for (let k = 0; k < 6; k++) for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
        const a = r[i], b = r[j]; if (!a.w || !b.w) continue; const cx = (b.l + b.x + b.w / 2) - (a.l + a.x + a.w / 2), cy = (b.t + b.y + b.h / 2) - (a.t + a.y + a.h / 2); const ox = (a.w + b.w) / 2 + 4 - Math.abs(cx), oy = (a.h + b.h) / 2 + 4 - Math.abs(cy); if (ox <= 0 || oy <= 0) continue;
        if (oy < ox) { const low = cy > 0 ? b : a; low.y += oy; } else { const s = cx > 0 ? 1 : -1; a.x -= s * ox / 2; b.x += s * ox / 2; } inside(a); inside(b);
      }
      els.forEach((e, i) => { if (Math.abs(r[i].x - off[i][0]) > 1 || Math.abs(r[i].y - off[i][1]) > 1) { e.style.setProperty('--nx', Math.round(r[i].x) + 'px'); e.style.setProperty('--ny', Math.round(r[i].y) + 'px'); } });
    };
    run.current = go; const i = setInterval(go, 350); go(); return () => clearInterval(i);
  }, [sel]);
}
