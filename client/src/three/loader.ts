import * as THREE from 'three';

/** Reads the packed place geometry made by the art tools (one gzip file: header, JSON, typed arrays). */
export interface Group { name: string; lo: number[]; sc: number[]; n: number; pos: [number, number]; uv?: [number, number]; idx: [number, number]; i32: boolean; col?: [number, number]; nrm?: [number, number]; at?: number[]; anim?: Record<string, any> }
export interface Lamp { p: number[]; r: number; i: number; glow: number; col: string; kind: string }
export interface PlaceMeta { name: string; groups: Group[]; lamps: Lamp[]; marks: Record<string, any>; water: any[]; sun: number[]; lr: number[] }

declare const __TEXT_PACKS__: boolean;
export async function fetchBytes(url: string, onProgress?: (got: number, total: number) => void): Promise<ArrayBuffer> {
  if (__TEXT_PACKS__ && url.endsWith('.bin')) { const q = await fetch(url.replace(/bin$/, 'txt')); if (!q.ok) throw new Error(`${url}: ${q.status}`); const t = atob(await q.text()); const u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u.buffer; }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const total = Number(r.headers.get('content-length') || 0);
  if (!r.body || !onProgress) return r.arrayBuffer();
  const rd = r.body.getReader(); const parts: Uint8Array[] = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress(got, total); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out.buffer;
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

/** weak phones get the pictures at half size */
export async function loadImage(url: string, max = 4096): Promise<HTMLImageElement | HTMLCanvasElement> {
  const im = new Image(); im.decoding = 'async'; im.src = url; await im.decode(); if (im.naturalWidth <= max) return im;
  const c = document.createElement('canvas'); c.width = max; c.height = Math.round(im.naturalHeight / im.naturalWidth * max); const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c;
}
