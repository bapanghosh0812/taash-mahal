import * as THREE from 'three';
import { fetchBytes, gunzip } from './loader';

/** A player at the table. They were photographed under twelve separate lights, layer by layer, with the depth of every point;
 *  here the pictures are lit again by the place they sit in and move on the bones they were posed with. */
interface SG { name: string; bind: number; n: number; lo: number[]; sc: number[]; pos: number[]; uv: number[]; ji: number[]; jw: number[]; idx: number[] }
interface Over { name: string; on: string; src: number[]; at: number[] }
interface PMeta { /** 2: photographed with the gentler smile */ v?: number; size: number[]; gain: number; suns: number[][]; es: number; el: number; groups: SG[]; over: Over[]; binds: number[][][]; bones: [string, number, number, number, number][]; fing: Record<string, number[]>; tips: Record<string, number[]>; palm: Record<string, number[]>; eye: number[] }
interface PData { meta: PMeta; geo: Map<string, THREE.BufferGeometry>; look: THREE.Texture; rel: THREE.Texture }
const cache = new Map<string, Promise<PData>>(); const VIEWS = [0, -26, 26].map((d) => d * Math.PI / 180);

async function tex(url: string, k: number, color: boolean): Promise<THREE.Texture> {
  const im = new Image(); im.src = url; await im.decode(); let src: any = im; if (k < 1) src = await createImageBitmap(im, { resizeWidth: Math.round(im.naturalWidth * k), resizeHeight: Math.round(im.naturalHeight * k), resizeQuality: 'high', premultiplyAlpha: 'none' }).catch(() => im);
  const t = new THREE.Texture(src); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
}
/** a lap of gathered cloth must stay under the table top, which lies just below the resting wrist */
function tuck(p: Float32Array, m: PMeta) { const w = m.binds[0][m.bones.findIndex((b) => b[0] === 'wrist.R')]; const y = w[5] - .115; for (let i = 0; i < p.length; i += 3) { const k = clamp((p[i + 2] - .15) / .07, 0, 1); if (k > 0 && p[i + 1] > y && p[i + 1] < w[5] + .11) p[i + 1] += (y - p[i + 1]) * k * clamp((w[5] + .11 - p[i + 1]) / .05, 0, 1); } }
async function loadData(base: string, max: number): Promise<PData> {
  const k = Math.min(1, max / 1024); const [raw, look, rel] = await Promise.all([fetchBytes(base + '.bin').then(gunzip), tex(base + '-t.webp', k, true), tex(base + '-r.webp', k, false)]); const jl = new DataView(raw).getUint32(4, true); const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, jl))) as PMeta; const o = 8 + jl; const geo = new Map<string, THREE.BufferGeometry>();
  for (const g of meta.groups) {
    const b = new THREE.BufferGeometry(); const q = new Uint16Array(raw, o + g.pos[0], g.pos[1]), p = new Float32Array(g.n * 3); for (let i = 0; i < g.n; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = g.lo[k] + q[i * 3 + k] / 65535 * g.sc[k]; if (g.name === 'body') tuck(p, meta); b.setAttribute('position', new THREE.BufferAttribute(p, 3));
    b.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(raw, o + g.uv[0], g.uv[1]), 2, true)); b.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(raw, o + g.ji[0], g.ji[1]), 4)); b.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(raw, o + g.jw[0], g.jw[1]), 4, true)); b.setIndex(new THREE.BufferAttribute(new Uint16Array(raw, o + g.idx[0], g.idx[1]), 1)); b.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .3, .1), 1.4); geo.set(g.name, b);
  }
  return { meta, geo, look, rel };
}
export function personData(base: string, max = 1024): Promise<PData> { const k = base + '@' + max; let p = cache.get(k); if (!p) { p = loadData(base, max); p.catch(() => cache.delete(k)); cache.set(k, p); } return p; }

/** the light a person sits in, said in the person's own directions */
export interface Lit { env: (yaw: number) => number[][]; sun: { dir: THREE.Vector3; c: number[] } | null; lamp: number[] }
/** the table top's own space: gathered cloth never shows above it */
export const TABLE_SPACE = { value: new THREE.Matrix4() };
/** the outline of the table: half its straight side, its radius along x and z, and how round it is (2 an oval, 8 nearly a box) */
export const TABLE_SHAPE = { value: new THREE.Vector4(0, 1.3, 1.3, 2) };
const VERT = /* glsl */`
#include <common>
#include <skinning_pars_vertex>
varying vec2 vUv;varying vec3 vT;uniform mat4 uTab;
void main(){vUv=uv;
#include <skinbase_vertex>
#include <begin_vertex>
#include <skinning_vertex>
#include <project_vertex>
vT=(uTab*modelMatrix*vec4(transformed,1.)).xyz;
}`;
const FRAG = /* glsl */`
#include <common>
varying vec2 vUv;varying vec3 vT;uniform float uCut;uniform vec4 uTS;uniform sampler2D tT,tR;uniform vec3 uL[12];uniform vec4 uS0,uA0,uS1,uA1;uniform float uK0,uK1,uGain,uFade;uniform vec2 uHalf;
struct P{vec4 c;vec3 a,b,d,e;};
P get(vec2 u){P p;p.c=texture2D(tT,u);vec2 h=clamp(u*.5,uHalf,.5-uHalf);p.a=texture2D(tR,h).rgb;p.b=texture2D(tR,h+vec2(.5,0.)).rgb;p.d=texture2D(tR,h+vec2(0.,.5)).rgb;p.e=texture2D(tR,h+.5).rgb;return p;}
void lay(inout P p,vec4 s,vec4 a,float k){if(k<=.002)return;vec2 q=(vUv-a.xy)/a.zw;if(q.x<=0.||q.y<=0.||q.x>=1.||q.y>=1.)return;vec2 e=smoothstep(vec2(0.),vec2(.14),q)*smoothstep(vec2(0.),vec2(.14),1.-q);float f=e.x*e.y*k;P o=get(s.xy+q*s.zw);p.c=mix(p.c,o.c,f);p.a=mix(p.a,o.a,f);p.b=mix(p.b,o.b,f);p.d=mix(p.d,o.d,f);p.e=mix(p.e,o.e,f);}
void main(){if(uCut>.5&&vT.y<.13){vec2 q=abs(vec2(max(abs(vT.x)-uTS.x,0.),vT.z)/uTS.yz);if(pow(q.x,uTS.w)+pow(q.y,uTS.w)<1.)discard;}P p=get(vUv);lay(p,uS1,uA1,uK1);lay(p,uS0,uA0,uK0);if(p.c.a*uFade<.004)discard;
vec3 a=p.a*p.a,b=p.b*p.b,d=p.d*p.d,e=p.e*p.e;float s=dot(a+b+d+e,vec3(1.));
vec3 l=(uL[0]*a.x+uL[1]*a.y+uL[2]*a.z+uL[3]*b.x+uL[4]*b.y+uL[5]*b.z+uL[6]*d.x+uL[7]*d.y+uL[8]*d.z+uL[9]*e.x+uL[10]*e.y+uL[11]*e.z)/max(s,.05);
gl_FragColor=vec4(p.c.rgb/uGain*l,p.c.a*uFade);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
// ---- the body in motion ----
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), eu = new THREE.Euler();
const ONE = new THREE.Quaternion(); const ease = (x: number) => x * x * (3 - 2 * x); const clamp = THREE.MathUtils.clamp;
export interface Reach { t: number; d: number; to: THREE.Vector3 | null; kind: string }
export class Person {
  readonly root = new THREE.Group(); readonly fan = new THREE.Object3D(); private rig = new THREE.Group(); private bones: THREE.Bone[] = []; private bind: THREE.Vector3[] = []; private ix: Record<string, number> = {}; private par: number[] = []; private data: PData | null = null; private sh = new Map<string, { o: THREE.SkinnedMesh; m: THREE.ShaderMaterial }>(); private skels: THREE.Skeleton[] = []; private L = Array.from({ length: 12 }, () => new THREE.Vector3(.3, .3, .3)); private view = 0; private was = -1; private vk = 1; private lit: Lit | null = null; private litYaw = 99;
  private blinkT = 1 + Math.random() * 3; private look = new THREE.Vector2(); private want = new THREE.Vector2(); private eyes = new THREE.Vector2(); private sac = new THREE.Vector2(); private sacT = 1; private ph = Math.random() * 9; private act: Reach | null = null; private joy = 0; private sad = 0; private hold = 0; holding = false; dead = false; id = -1; private gk = 0; private gest = { k: '', t: 0, d: 1 }; private idleT = 4 + Math.random() * 8; mor = [0, 0, 0, 0, 0]; private wq: THREE.Quaternion[] = []; private wp: THREE.Vector3[] = []; private loc: THREE.Quaternion[][] = [];
  /** where the camera is, set by the stage every frame */
  readonly cam = new THREE.Vector3(0, 2.2, 3.3);
  constructor(readonly shadows: boolean, readonly max = 1024) { this.root.add(this.rig); this.rig.add(this.fan); }
  async load(id: number, base: string): Promise<void> {
    if (id === this.id) return; this.id = id; const d = await personData(`${base}p${id}`, this.max); if (this.dead || this.id !== id) return; this.clear(); this.data = d; const m = d.meta;
    this.gentle = (m.v ?? 1) >= 2; m.bones.forEach(([n, p, x, y, z], i) => { const b = new THREE.Bone(); b.name = n; this.ix[n] = i; this.par[i] = p; this.bind[i] = new THREE.Vector3(x, y, z); if (p < 0) b.position.set(x, y, z); else b.position.copy(this.bind[i]).sub(this.bind[p]); this.bones[i] = b; this.wq[i] = new THREE.Quaternion(); this.wp[i] = this.bind[i].clone(); if (p >= 0) this.bones[p].add(b); else this.rig.add(b); });
    this.skels = m.binds.map((q) => new THREE.Skeleton(this.bones, q.map((v) => new THREE.Matrix4().compose(new THREE.Vector3(v[4], v[5], v[6]), new THREE.Quaternion(v[1], v[2], v[3], v[0]), new THREE.Vector3(1, 1, 1)).invert())));
    this.loc = m.binds.map((q) => q.map((v, i) => { const wq = new THREE.Quaternion(v[1], v[2], v[3], v[0]), p = this.par[i]; return p < 0 ? wq : new THREE.Quaternion(-q[p][1], -q[p][2], -q[p][3], q[p][0]).multiply(wq); }));
    const half = new THREE.Vector2(1 / m.size[0], 1 / m.size[1]); const order: Record<string, number> = { chair: -1, body: 0, head0: 2, head1: 2, head2: 2, armR: 5, reachR: 5, armL: 6, restL: 6 };
    for (const g of m.groups) { const u: Record<string, THREE.IUniform> = { tT: { value: d.look }, tR: { value: d.rel }, uL: { value: this.L }, uGain: { value: m.gain }, uFade: { value: 1 }, uHalf: { value: half }, uK0: { value: 0 }, uK1: { value: 0 }, uTab: TABLE_SPACE, uTS: TABLE_SHAPE, uCut: { value: g.name === 'body' || g.name === 'chair' ? 1 : 0 } }; for (const k of ['uS0', 'uA0', 'uS1', 'uA1']) u[k] = { value: new THREE.Vector4() };
      const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide }); const o = new THREE.SkinnedMesh(d.geo.get(g.name)!, mat); o.bind(this.skels[g.bind], new THREE.Matrix4()); o.frustumCulled = false; o.renderOrder = 20 + (order[g.name] ?? 1); o.castShadow = this.shadows; if (this.shadows) { const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: d.look, alphaTest: .5, side: THREE.DoubleSide }); o.customDepthMaterial = dm; } this.rig.add(o); this.sh.set(g.name, { o, m: mat }); }
    this.litYaw = 99; this.update(.016, 0);
  }
  private clear() { for (const { o, m } of this.sh.values()) { o.removeFromParent(); m.dispose(); o.customDepthMaterial?.dispose(); } this.sh.clear(); if (this.bones[0]) this.bones[0].removeFromParent(); this.bones = []; this.skels.forEach((s) => s.dispose()); this.skels = []; }
  /** puts the person in the light of the place */
  light(l: Lit) { this.lit = l; this.litYaw = 99; }
  private relight() {
    const l = this.lit, d = this.data; if (!l || !d) return; const yaw = this.root.rotation.y; if (Math.abs(yaw - this.litYaw) < .01) return; this.litYaw = yaw; const e = l.env(yaw); for (let i = 0; i < 5; i++) this.L[i].fromArray(e[i]); const m = d.meta; for (let i = 5; i < 12; i++) this.L[i].set(0, 0, 0);
    if (l.sun) { const v = l.sun.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw); const w = m.suns.map(([a, h]) => { const ar = a * Math.PI / 180, hr = h * Math.PI / 180; const c = clamp(v.x * Math.sin(ar) * Math.cos(hr) + v.y * Math.sin(hr) + v.z * Math.cos(ar) * Math.cos(hr), -1, 1); return Math.max(0, 1 - Math.acos(c) / .95) ** 2 + 1e-4; }); const t = w.reduce((a, b) => a + b, 0); w.forEach((x, i) => this.L[5 + i].fromArray(l.sun!.c).multiplyScalar(x / t / m.es)); }
    this.L[11].fromArray(l.lamp).multiplyScalar(1 / m.el);
  }
  private over(mesh: string, slot: 0 | 1, name: string, k: number) { const s = this.sh.get(mesh); if (!s) return; const u = s.m.uniforms; u['uK' + slot].value = k; if (k <= .002) return; const o = this.data!.meta.over.find((q) => q.name === name && q.on === mesh); if (!o) { u['uK' + slot].value = 0; return; } u['uS' + slot].value.fromArray(o.src); u['uA' + slot].value.fromArray(o.at); }
  private show(n: string, k: number) { const s = this.sh.get(n); if (!s) return; s.o.visible = k > .002; s.m.uniforms.uFade.value = k; s.o.castShadow = this.shadows && k > .5; }
  get ready() { return !!this.data; }
  /** where the resting wrist lies in the person's own space, so that tall and short people reach the same table edge */
  get lap(): [number, number] { const b = this.data?.meta.binds[0]?.[this.ix['wrist.R']]; return b ? [b[5], b[6]] : [.284, .369]; }
  /** where the eyes are, in the person's own space */
  eyePoint(o = new THREE.Vector3()) { return this.data ? o.fromArray(this.data.meta.eye) : o.set(0, .75, .2); }
  lookAt(w: THREE.Vector3 | null) { if (!w) { this.want.set(0, 0); return; } const v = this.root.worldToLocal(w.clone()).sub(this.eyePoint(va)); this.want.set(clamp(Math.atan2(v.x, v.z), -.66, .66), clamp(-Math.atan2(v.y, Math.hypot(v.x, v.z)), -.35, .44)); }
  reach(to: THREE.Vector3 | null, d = .6, kind = 'throw') { this.act = { t: 0, d, to: to ? this.root.worldToLocal(to.clone()) : null, kind }; }
  cheer(k: number) { if (k > 0) this.joy = 2.6; else this.sad = 2.4; }
  gesture(k: string, d = 2.2) { this.gest = { k, t: 0, d }; }
  private set(n: string, x: number, y: number, z: number) { const b = this.bones[this.ix[n]]; if (b) b.quaternion.setFromEuler(eu.set(x, y, z, 'YXZ')); }
  private chain(i: number) { const p = this.par[i]; if (p < 0) { this.wq[i].copy(this.bones[i].quaternion); this.wp[i].copy(this.bones[i].position); return; } this.wq[i].copy(this.wq[p]).multiply(this.bones[i].quaternion); this.wp[i].copy(this.bones[i].position).applyQuaternion(this.wq[p]).add(this.wp[p]); }
  private chainOf(n: string) { const l: number[] = []; for (let i = this.ix[n]; i >= 0; i = this.par[i]) l.unshift(i); l.forEach((i) => this.chain(i)); }
  /** two-bone reach: the wrist goes to t, the elbow stays on its own side; turn is added to the hand, in the person's space */
  private ik(s: '.L' | '.R', t: THREE.Vector3, pole: THREE.Vector3, turn: THREE.Quaternion | null, tw = 1) {
    const U = this.ix['upperarm01' + s], L = this.ix['lowerarm01' + s], L2 = this.ix['lowerarm02' + s], H = this.ix['wrist' + s]; this.chainOf('clavicle' + s); const pq = this.wq[this.par[U]]; this.chain(U); const S = this.wp[U]; const u0 = va.copy(this.bind[L]).sub(this.bind[U]), l0 = vb.copy(this.bind[H]).sub(this.bind[L]); const a = u0.length(), b = l0.length(); const d = vc.copy(t).sub(S); const D = clamp(d.length(), .08, (a + b) * .985); d.normalize();
    const ca = clamp((a * a + D * D - b * b) / (2 * a * D), -1, 1); const po = new THREE.Vector3().copy(pole).sub(S); po.addScaledVector(d, -po.dot(d)).normalize(); const E = new THREE.Vector3().copy(S).addScaledVector(d, a * ca).addScaledVector(po, a * Math.sqrt(1 - ca * ca)); const T = new THREE.Vector3().copy(S).addScaledVector(d, D);
    // bend plane first, so sleeves do not twist
    const n0 = new THREE.Vector3().crossVectors(u0, l0).normalize(), n1 = new THREE.Vector3().crossVectors(new THREE.Vector3().copy(E).sub(S), new THREE.Vector3().copy(T).sub(E)).normalize(); const qU = basis(u0, n0, new THREE.Vector3().copy(E).sub(S), n1); const qL = basis(l0, n0, new THREE.Vector3().copy(T).sub(E), n1);
    this.bones[U].quaternion.copy(qa.copy(pq).invert()).multiply(qU); this.bones[L].quaternion.copy(qa.copy(qU).invert()).multiply(qL); const qH = turn ? new THREE.Quaternion().copy(turn) : qL.clone(); const mid = new THREE.Quaternion().copy(qL).slerp(qH, .0); this.bones[L2].quaternion.copy(qa.copy(qL).invert()).multiply(mid); this.bones[H].quaternion.copy(qa.copy(mid).invert()).multiply(qH); void tw; this.wq[H].copy(qH); this.wp[H].copy(T);
  }
  /** a small extra bend of one finger joint */
  private nudge(i: number, v: number) { const ax = this.data!.meta.fing[i]; if (ax) this.bones[i].quaternion.multiply(qa.setFromAxisAngle(va.set(ax[0], ax[1], ax[2]), v)); }
  update(dt: number, t: number) {
    if (!this.data) return; const w = this.wrist; const k = 1 - Math.exp(-dt * 5); this.look.lerp(this.want, k); this.joy = Math.max(0, this.joy - dt); this.sad = Math.max(0, this.sad - dt); const jn = ease(Math.min(1, this.joy * 1.6)), sd = ease(Math.min(1, this.sad * 1.4)); this.hold += ((this.holding ? 1 : 0) - this.hold) * (1 - Math.exp(-dt * 6)); const h = this.hold; const ph = this.ph;
    const br = Math.sin(t * 1.55 + ph); let a = 0, tap = 0; const A = this.act; if (A) { A.t += dt; const x = A.t / A.d; a = x >= 1 ? 0 : x < .42 ? ease(x / .42) : 1 - ease((x - .42) / .58); if (A.kind === 'tap') tap = a; if (x >= 1) this.act = null; }
    const g = this.gest; if (g.k) { g.t += dt; if (g.t > g.d) g.k = ''; } this.gk += ((g.k && g.t < g.d - .45 ? 1 : 0) - this.gk) * (1 - Math.exp(-dt * 5));
    const far = A?.to ? clamp((Math.hypot(A.to.x, A.to.z) - .42) / .5, 0, 1) : .5; const lean = a * (.06 + .20 * far); const sway = Math.sin(t * .47 + ph) * .016; const beat = Math.sin(t * 9 + ph);
    this.set('root', 0, 0, 0); this.set('spine03', lean - jn * .05 + sd * .10 + br * .004, this.look.x * .10 + (A?.to ? clamp(A.to.x, -.5, .5) * .25 * a : 0), sway + jn * beat * .02); this.set('spine01', lean * .5 - jn * .04 + sd * .08 + br * .010, this.look.x * .08, -sway * .4); const lx = this.look.x, ly = this.look.y; this.set('neck01', ly * .30 + sd * .16 - lean * .5 - jn * .06, lx * .28, -sway * .6); this.set('head', ly * .42 + sd * .16 - lean * .45 - jn * .06 + Math.sin(t * .8 + ph * 2) * .012 + (jn > .1 ? Math.sin(t * 9) * .03 * jn : 0), lx * .42 + Math.sin(t * .37 + ph) * .03, Math.sin(t * .61 + ph) * .022 + sd * .05 + lx * -.05);
    // eyes lead the head, and jump now and then
    this.sacT -= dt; if (this.sacT < 0) { this.sacT = .5 + Math.random() * 2.2; this.sac.set((Math.random() - .5) * .12, (Math.random() - .5) * .06); } this.eyes.x += (clamp((this.want.x - lx) * .8 + lx * .16 + this.sac.x, -.55, .55) - this.eyes.x) * (1 - Math.exp(-dt * 22)); this.eyes.y += (clamp((this.want.y - ly) * .8 + ly * .22 + this.sac.y + sd * .15, -.24, .30) - this.eyes.y) * (1 - Math.exp(-dt * 22)); this.set('eye.L', this.eyes.y, this.eyes.x - .02, 0); this.set('eye.R', this.eyes.y, this.eyes.x + .02, 0);
    this.set('clavicle.L', 0, 0, br * .008 + jn * .06); this.set('clavicle.R', 0, 0, -br * .008 - jn * .06);
    // right arm: resting, taking a card from the fan and laying it on the table, tapping, rising in joy
    const R0 = this.bind[this.ix['wrist.R']], L0 = this.bind[this.ix['wrist.L']], RB = this.data.meta.binds[this.data.meta.binds.length - 1], LB = this.data.meta.binds[this.data.meta.binds.length - 2], tg = w.t.copy(R0), pole = w.p.copy(this.bind[this.ix['lowerarm01.R']]); let turn: THREE.Quaternion | null = null; tg.y += br * .002; tg.x += Math.sin(t * .5 + ph) * .004; pole.y -= .25; pole.x -= .12; w.q.identity();
    const nb = this.data.meta.binds.length, rq = (q: number[], o: THREE.Quaternion) => o.set(q[1], q[2], q[3], q[0]), wi = this.ix['wrist.R'], ei = this.ix['lowerarm01.R'], wl0 = this.ix['wrist.L'], el0 = this.ix['lowerarm01.L']; let out = 0;
    if (A && a > 0) { const to = A.to ?? w.v.set(0, R0.y, R0.z + .2); const x = A.t / A.d; out = tap ? a * .25 : a; const reachP = w.v2.set(RB[wi][4] + clamp(to.x - RB[wi][4], -.30, .34) * .75, RB[wi][5] + .035 * Math.sin(Math.PI * Math.min(1, x * 1.6)), RB[wi][6] + clamp(to.z - .10 - RB[wi][6], -.10, .16)); if (tap) { tg.y += .022 * a * Math.max(0, Math.sin(A.t * 20)); } else { tg.lerp(reachP, a); tg.y += .06 * Math.sin(Math.PI * Math.min(1, x * 1.6)); pole.lerp(w.v.set(RB[ei][4], RB[ei][5] - .1, RB[ei][6]), a); w.q.slerp(rq(RB[wi], qb), a); turn = w.q; } }
    if (jn > 0) { tg.y += jn * (.05 + beat * .018); tg.z -= .03 * jn; }
    if (sd > 0) tg.y -= .006 * sd; this.ik('.R', tg, pole, turn ?? w.q); for (let f = 1; f <= 5; f++) for (let k = 1; k < 4; k++) { const b = this.ix[`finger${f}-${k}.R`]; this.bones[b].quaternion.slerpQuaternions(ONE, this.loc[nb - 1][b], tap ? 0 : out); if (f > 1) this.nudge(b, Math.sin(t * .9 + f + ph) * .015 + (tap && f < 4 ? .16 * a * Math.max(0, Math.sin(A!.t * 20 + f)) : 0) + jn * .12); }
    // left arm: the fan of cards, or resting on the table when there is none
    const tl = w.t.copy(L0), pl = w.p.copy(this.bind[el0]), r = 1 - h; pl.y -= .25; pl.x += .12; w.q.identity(); if (r > .001) { tl.lerp(w.v2.set(LB[wl0][4], LB[wl0][5], LB[wl0][6]), r); pl.lerp(w.v2.set(LB[el0][4], LB[el0][5] - .1, LB[el0][6]), r); w.q.slerp(rq(LB[wl0], qb), r); } tl.y += br * .003 * h + jn * .03 * h; tl.x += Math.sin(t * .6 + ph) * .003; w.q.multiply(qb.setFromEuler(eu.set(Math.sin(t * .7 + ph) * .012 * h, 0, Math.sin(t * .5 + ph) * .012 * h))); this.ik('.L', tl, pl, w.q); for (let f = 1; f <= 5; f++) for (let k = 1; k < 4; k++) { const b = this.ix[`finger${f}-${k}.L`]; this.bones[b].quaternion.slerpQuaternions(ONE, this.loc[nb - 2][b], r); }
    // which photograph stands for each part just now
    this.show('reachR', ease(clamp((out - .30) / .30, 0, 1))); this.show('armR', out > .62 ? 0 : 1); this.show('restL', ease(clamp((r - .35) / .3, 0, 1))); this.show('armL', r > .66 ? 0 : 1);
    // the fan of cards rides the left hand
    const wl = this.ix['wrist.L']; this.fan.position.copy(this.wp[wl]); this.fan.quaternion.copy(this.wq[wl]);
    // face
    this.blinkT -= dt; if (this.blinkT < -.16) this.blinkT = Math.random() < .15 ? .12 : 1.6 + Math.random() * 4.2; const bl = this.blinkT < 0 ? Math.sin(Math.PI * clamp(-this.blinkT / .16, 0, 1)) : 0; this.idleT -= dt; if (this.idleT < 0) { this.idleT = 5 + Math.random() * 9; this.mood = Math.random() < .5 ? 1 : Math.random() < .5 ? 3 : 4; this.moodT = 1.6; } this.moodT = Math.max(0, this.moodT - dt); const mk = ease(clamp(Math.min(this.moodT, 1.6 - this.moodT) * 3, 0, 1)) * .45; const M = this.mor; const tgt = [Math.max(bl, clamp(ly * .16 + this.eyes.y * .30, 0, .13), sd * .30, jn * .22), .16 + jn * .9 + (this.mood === 1 ? mk : 0) - sd * .3, sd * .95, jn * .5 + (this.mood === 3 ? mk : 0), (this.mood === 4 ? mk : 0) + (turnK(this) ? .25 : 0)]; for (let i = 0; i < 5; i++) M[i] = i === 0 ? tgt[0] : M[i] + (Math.max(0, tgt[i]) - M[i]) * k; 
    // the head was photographed from three sides: the nearest one is shown, and one melts into the next
    const cv = va.copy(this.cam); this.root.worldToLocal(cv); const rel = lx * .70 + this.look.x * .18 - Math.atan2(cv.x, cv.z - .1); let best = this.view; for (let i = 0; i < 3; i++) if (Math.abs(rel - VIEWS[i]) + .06 < Math.abs(rel - VIEWS[best])) best = i; if (best !== this.view && this.vk >= 1) { this.was = this.view; this.view = best; this.vk = 0; } this.vk = Math.min(1, this.vk + dt * 6);
    for (let i = 0; i < 3; i++) { const on = i === this.view ? this.vk : i === this.was && this.vk < 1 ? 1 : 0; const nm = 'head' + i; this.show(nm, on); const q = this.sh.get(nm); if (!q || !on) continue; q.o.renderOrder = 20 + (i === this.view ? 3 : 2); const g = i ? '' : this.eyes.y > .29 ? 'gazeD' : this.eyes.x > .20 ? 'gazeL' : this.eyes.x < -.20 ? 'gazeR' : ''; if (bl > .02) this.over(nm, 0, 'closed' + i, Math.min(1, bl * 1.25)); else this.over(nm, 0, g + i, g ? 1 : 0); const sm = M[1] - .12, sa = M[2]; this.over(nm, 1, (sa > sm && !i ? 'sad' : 'smile') + i, clamp(Math.max(sm * 1.15, i ? 0 : sa), 0, this.gentle ? 1 : i ? .45 : .7)); }
    this.relight();
  }
  /** people photographed since the smile was made gentler */ private gentle = true; thinking = false; private mood = 0; private moodT = 0; private wrist = { t: new THREE.Vector3(), p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(), v2: new THREE.Vector3() };
  dispose() { this.dead = true; this.clear(); this.root.removeFromParent(); }
}
const turnK = (p: Person) => p.thinking;
function basis(d0: THREE.Vector3, n0: THREE.Vector3, d1: THREE.Vector3, n1: THREE.Vector3): THREE.Quaternion {
  const m = (d: THREE.Vector3, n: THREE.Vector3) => { const x = d.clone().normalize(), y = n.clone().addScaledVector(x, -n.dot(x)).normalize(), z = new THREE.Vector3().crossVectors(x, y); return new THREE.Matrix4().makeBasis(x, y, z); }; const a = m(d0, n0), b = m(d1, n1); return new THREE.Quaternion().setFromRotationMatrix(b.multiply(a.transpose()));
}

