import * as THREE from 'three';
import { COLS, ROWS, makeSheet, type Sheet } from './deck';
import { surf } from './tablemodel';
import { FRAME } from './frame';

/** All cards on screen in one draw call: thin, slightly bendable sheets with a paper face, gold foil and an edge. */
export const CARD_W = .30, CARD_H = .42;
const TH = .0032;

function cardGeometry(nx: number, ny: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], part: number[] = [], idx: number[] = [];
  const R = .020, w = CARD_W / 2, h = CARD_H / 2;
  const xs = (n: number, half: number) => { const a: number[] = []; for (let i = 0; i <= n; i++) a.push(i / n); const e = R / (half * 2); a.splice(1, 0, e * .3, e); a.splice(a.length - 1, 0, 1 - e, 1 - e * .3); return a; };
  const U = xs(nx, w), V = xs(ny, h);
  for (const side of [0, 1]) {
    const o = pos.length / 3;
    for (const v of V) for (const u of U) { let x = (u * 2 - 1) * w, y = (v * 2 - 1) * h; const cx = w - R, cy = h - R; if (Math.abs(x) > cx && Math.abs(y) > cy) { const dx = Math.abs(x) - cx, dy = Math.abs(y) - cy, m = Math.max(dx, dy), l = Math.hypot(dx, dy) || 1; x = Math.sign(x) * (cx + dx / l * m); y = Math.sign(y) * (cy + dy / l * m); } pos.push(x, y, side ? -TH / 2 : TH / 2); nor.push(0, 0, side ? -1 : 1); uv.push(side ? 1 - (x / w + 1) / 2 : (x / w + 1) / 2, (y / h + 1) / 2); part.push(side); }
    const W = U.length; for (let j = 0; j < V.length - 1; j++) for (let i = 0; i < W - 1; i++) { const a = o + j * W + i, b = a + 1, c = a + W + 1, d = a + W; side ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); }
  }
  // edge
  const W = U.length, H = V.length, ring: number[] = []; for (let i = 0; i < W; i++) ring.push(i); for (let j = 1; j < H; j++) ring.push(j * W + W - 1); for (let i = W - 2; i >= 0; i--) ring.push((H - 1) * W + i); for (let j = H - 2; j > 0; j--) ring.push(j * W);
  const o = pos.length / 3; ring.forEach((r) => { const x = pos[r * 3], y = pos[r * 3 + 1], l = Math.hypot(x / w, y / h) || 1; for (const z of [TH / 2, -TH / 2]) { pos.push(x, y, z); nor.push(x / w / l, y / h / l, 0); uv.push(.5, .5); part.push(2); } });
  for (let i = 0; i < ring.length; i++) { const a = o + i * 2, b = o + ((i + 1) % ring.length) * 2; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1)); g.setIndex(idx); return g;
}

export const MAX = 168;
export class CardSet {
  readonly mesh: THREE.InstancedMesh;
  readonly a: THREE.InstancedBufferAttribute; // face cell, bend, dim, glow
  readonly b: THREE.InstancedBufferAttribute; // glow colour, own light
  readonly c: THREE.InstancedBufferAttribute; // where the next card covers this one (u at the middle, slant), flash, spare
  private map = new THREE.Texture(); private foil = new THREE.Texture(); private key = '';
  readonly uniforms = { tFoil: { value: this.foil }, uTime: { value: 0 }, uOwn: { value: 1.05 }, tL: { value: surf('linen') } };
  constructor(low: boolean) {
    const g = cardGeometry(low ? 2 : 4, low ? 4 : 6);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.c = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.c.setUsage(THREE.DynamicDrawUsage); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.setAttribute('iC', this.c);
    const m = new THREE.MeshStandardMaterial({ roughness: .72, metalness: 0, map: this.map });
    const VS = `attribute float part;attribute vec4 iA,iB,iC;varying vec4 vA,vB,vCv;varying float vPart;varying vec2 vC;\n`;
    const bend = `float bn=iA.y;float bq=position.y/${(CARD_H / 2).toFixed(3)};transformed.z+=bn*(bq*bq-.33);`;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = VS + s.vertexShader.replace('#include <uv_vertex>', `vA=iA;vB=iB;vCv=iC;vPart=part;vC=uv;float cell=part<.5?iA.x:part<1.5?54.:55.;vMapUv=(vec2(mod(cell,${COLS}.),floor(cell/${COLS}.))+vec2(uv.x,1.-uv.y)*.996+.002)/vec2(${COLS}.,${ROWS}.);`).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n{float bq0=position.y/${(CARD_H / 2).toFixed(3)};objectNormal.y-=objectNormal.z*2.*iA.y*bq0/${(CARD_H / 2).toFixed(3)};}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${bend}`);
      s.fragmentShader = `uniform sampler2D tFoil,tL;uniform float uTime,uOwn;varying vec4 vA,vB,vCv;varying float vPart;varying vec2 vC;\n` + s.fragmentShader
        .replace('#include <common>', '#include <common>' + FRAME)
        .replace('#include <normal_fragment_maps>', `if(vPart<1.5){vec2 q=(texture2D(tL,vC*vec2(5.,7.)).rg*2.-1.)*.28;normal=normalize(skFrame(-vViewPosition,normal,vC*vec2(5.,7.))*vec3(q,1.));}`)
        .replace('#include <map_fragment>', `#include <map_fragment>\nfloat fo=vPart<1.5?texture2D(tFoil,vMapUv).r:0.;diffuseColor.rgb*=mix(1.,.42,vA.z);if(vCv.x>0.){float ed=vCv.x+(vC.y-.5)*vCv.y-vC.x;diffuseColor.rgb*=1.-.38*smoothstep(.20,.0,ed)*step(-.02,ed);}`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor=mix(roughness,.24,fo);`)
        .replace('#include <metalnessmap_fragment>', `float metalnessFactor=fo*.92;`)
        .replace('#include <opaque_fragment>', `
          outgoingLight=mix(outgoingLight,diffuseColor.rgb*(uOwn+fo*.3)+outgoingLight*.14,vB.w);
          outgoingLight+=vCv.z*vec3(1.,.9,.6)*.3;
          if(vA.w>0.){vec2 q=min(vC,1.-vC)*vec2(${CARD_W},${CARD_H});float e=min(q.x,q.y);float pulse=.90+.10*sin(uTime*2.);float gk=vA.w*pulse;outgoingLight=mix(outgoingLight,vB.rgb*.95,clamp(min(gk*1.6,1.)*smoothstep(.022,.013,e)+gk*smoothstep(.095,.0,e)*.36,0.,1.));}
          #include <opaque_fragment>`);
    };
    this.mesh = new THREE.InstancedMesh(g, m, MAX); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.count = 0; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.onBeforeCompile = (s) => { s.vertexShader = `attribute vec4 iA;\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${bend}`); }; this.mesh.customDepthMaterial = dm;
  }
  dress(deck: 'std' | 'rang', face: string, back: string, w: number, r: THREE.WebGLRenderer): void {
    const k = [deck, face, back, w].join('|'); if (k === this.key) return; this.key = k;
    const s: Sheet = makeSheet(deck, face, back, w);
    for (const [t, im, srgb] of [[this.map, s.col, true], [this.foil, s.foil, false]] as const) { t.dispose(); t.image = im; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); t.needsUpdate = true; r.initTexture(t); }
  }
}
