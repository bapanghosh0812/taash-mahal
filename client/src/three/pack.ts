import * as THREE from 'three';
import { fetchBytes, gunzip, parsePack, type Group } from './loader';

/** Models painted per vertex (dolls, hands, tables): full-size positions, linear colours, true normals. */
export interface Pack { meta: any; geo: Map<string, THREE.BufferGeometry> }
const cache = new Map<string, Promise<Pack>>();
export function loadPack(url: string): Promise<Pack> {
  let p = cache.get(url);
  if (!p) { p = fetchBytes(url).then(gunzip).then(unpack); p.catch(() => cache.delete(url)); cache.set(url, p); }
  return p;
}
const LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c < .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); });
function unpack(buf: ArrayBuffer): Pack {
  const { meta, geo } = parsePack(buf); const out = new Map<string, THREE.BufferGeometry>();
  for (const g of meta.groups as Group[]) {
    const b = geo(g); const p4 = b.getAttribute('position').array as Uint16Array, c4 = b.getAttribute('color').array as Uint8Array, n4 = b.getAttribute('normal').array as Int8Array; const n = g.n;
    const p = new Float32Array(n * 3), c = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { p[i * 3 + k] = g.lo[k] + p4[i * 4 + k] / 65535 * g.sc[k]; c[i * 4 + k] = Math.round(LIN[c4[i * 4 + k]] * 255 + .3); } c[i * 4 + 3] = c4[i * 4 + 3]; }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(p, 3)); o.setAttribute('normal', new THREE.BufferAttribute(n4, 4, true)); o.setAttribute('color', new THREE.BufferAttribute(c, 4, true)); o.setIndex(b.index); o.computeBoundingSphere(); out.set(g.name, o);
  }
  return { meta, geo: out };
}
