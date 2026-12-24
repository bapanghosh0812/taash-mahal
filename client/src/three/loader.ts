import * as THREE from 'three';

/** Reads the packed place geometry made by the art tools (one gzip file: header, JSON, typed arrays). */
export interface Group { name: string; lo: number[]; sc: number[]; n: number; pos: [number, number]; uv?: [number, number]; idx: [number, number]; i32: boolean; col?: [number, number]; nrm?: [number, number]; at?: number[]; anim?: Record<string, any> }
export interface Lamp { p: number[]; r: number; i: number; glow: number; col: string; kind: string }
export interface PlaceMeta { name: string; groups: Group[]; lamps: Lamp[]; marks: Record<string, any>; water: any[]; sun: number[]; lr: number[] }

declare const __TEXT_PACKS__: boolean;
const now = () => performance.now();
const MOST = 6, STUCK = 6000; let beside = 0;
async function pull(url: string, signal: AbortSignal, moved: () => void): Promise<ArrayBuffer> {
  const r = await fetch(url, { signal }); if (!r.ok) throw new Error(`${url}: ${r.status}`); moved();
  if (!r.body) return r.arrayBuffer();
  const rd = r.body.getReader(); const parts: Uint8Array[] = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; moved(); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out.buffer;
}
/** A portal's file server can hang or break off while a file is new to it. A file that breaks off is asked for again, one that
 *  stands still is asked for once more beside the first ask, and the first whole one wins. */
export function fetchBytes(url: string): Promise<ArrayBuffer> {
  if (__TEXT_PACKS__ && url.endsWith('.bin')) return fetch(url.replace(/bin$/, 'txt')).then(async (q) => { if (!q.ok) throw new Error(`${url}: ${q.status}`); const t = atob(await q.text()); const u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u.buffer; });
  const asks: { c: AbortController; at: number; live: boolean }[] = []; let watch = 0, over = false;
  return new Promise<ArrayBuffer>((yes, no) => {
    const live = () => asks.some((a) => a.live);
    const go = (extra = false) => {
      const n = asks.length, a = { c: new AbortController(), at: now(), live: true }; asks.push(a); if (extra) beside++;
      pull(n ? `${url}?again=${n}` : url, a.c.signal, () => { a.at = now(); }).then((b) => { over = true; yes(b); }, (e) => {
        a.live = false; if (over || live()) return; if (asks.length < MOST) setTimeout(() => { if (!over && !live()) go(); }, 300 * 2 ** n); else no(e);
      }).finally(() => { if (extra) beside--; });
    };
    go(); watch = window.setInterval(() => {
      const t = now(), idle = Math.min(...asks.filter((a) => a.live).map((a) => t - a.at)); if (idle === Infinity) return;
      if (idle > STUCK && asks.length < MOST && beside < 4) go(true);
      for (const a of asks) if (a.live && t - a.at > STUCK * 2) a.c.abort();   // its place goes to another file
    }, 1000);
  }).finally(() => { over = true; clearInterval(watch); for (const a of asks) a.c.abort(); });
}
/** a picture for the 3D table, whole and unpacked */
export async function picture(url: string): Promise<HTMLImageElement> {
  const im = new Image(); im.decoding = 'async';
  if (__TEXT_PACKS__ || /^(data|blob):/.test(url)) { im.src = url; await im.decode(); return im; }
  const b = URL.createObjectURL(new Blob([await fetchBytes(url)], { type: 'image/webp' })); im.src = b;
  try { await im.decode(); } finally { URL.revokeObjectURL(b); }
  return im;
}
/** The pictures of the page itself: one that breaks off or hangs is asked for again, and shows nothing until it is whole. */
export function mendPictures(): void {
  if (__TEXT_PACKS__) return;
  const seen = new WeakMap<HTMLImageElement, { u: string; n: number; t: number }>();
  const of = (im: HTMLImageElement) => { const u = im.src.replace(/\?again=\d+$/, ''); let o = seen.get(im); if (!o || o.u !== u) { o = { u, n: 0, t: now() }; seen.set(im, o); } return o; };
  const more = (im: HTMLImageElement) => { const o = of(im); if (o.n >= 4 || !/^http/.test(o.u)) return; const n = ++o.n; o.t = now(); setTimeout(() => { if (im.isConnected && seen.get(im) === o && of(im) === o) im.src = `${o.u}?again=${n}`; }, 300 * n); };
  document.addEventListener('error', (e) => { if (e.target instanceof HTMLImageElement) { e.target.setAttribute('data-gone', ''); more(e.target); } }, true);
  document.addEventListener('load', (e) => { if (e.target instanceof HTMLImageElement) e.target.removeAttribute('data-gone'); }, true);
  setInterval(() => { if (document.hidden) return; const w = innerWidth, h = innerHeight; for (const im of Array.from(document.images)) { if (im.complete) continue; const r = im.getBoundingClientRect(); const out = !r.width || r.right < 0 || r.bottom < 0 || r.left > w || r.top > h; const o = of(im); if (now() - o.t > (out ? 16000 : 8000) && !(out && o.n > 1)) more(im); } }, 2000);
}

export async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const u = new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return buf; // the host already unpacked it
  if ('DecompressionStream' in window) return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const { gunzipSync } = await import('fflate');
  return gunzipSync(u).buffer as ArrayBuffer;
}

export function parsePack(buf: ArrayBuffer): { meta: any; geo: (g: Group) => THREE.BufferGeometry } {
  const dv = new DataView(buf); const jl = dv.getUint32(4, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl)));
  const base = 8 + jl;
  const geo = (g: Group) => {
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(buf, base + g.pos[0], g.pos[1]), 4, true));
    if (g.uv) b.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, base + g.uv[0], g.uv[1]), 2, true));
    if (g.col) b.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(buf, base + g.col[0], g.col[1]), 4, true));
    if (g.nrm) b.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, base + g.nrm[0], g.nrm[1]), 4, true));
    b.setIndex(new THREE.BufferAttribute(g.i32 ? new Uint32Array(buf, base + g.idx[0], g.idx[1]) : new Uint16Array(buf, base + g.idx[0], g.idx[1]), 1));
    b.boundingSphere = new THREE.Sphere(new THREE.Vector3(.5, .5, .5), 1);
    return b;
  };
  return { meta, geo };
}
