import * as THREE from 'three';
import { view } from './view';

/** A photographed place: one wide picture for each time of day, laid over simple ground and distance so it moves
 *  rightly when the camera does, with the light of the same place for everything that is live. */
export interface PlateMood { envMax: number; K: number; sun: number[]; dir: number[]; over: number[]; glow: number; /** the light all round, as a small picture */ e: string }
export interface PlateMeta { eye: number[]; lon: number[]; lat: number[]; moods: Record<string, PlateMood>; lamps: { p: number[]; glow: number; kind: string }[]; w: number; ph?: number; /** where water, leaves and lamps are */ m: string }
/** which cut of the picture: full width, the upright phone's piece at the same sharpness, or a light one for weak machines */
export type Cut = '' | '-p' | '-s';
interface Shot { map: THREE.Texture; env: THREE.WebGLRenderTarget; m: PlateMood; soft: Float32Array; cut: Cut }
const FLOOR = .0, WALL = 10.5;

async function image(url: string): Promise<HTMLImageElement> { const im = new Image(); im.decoding = 'async'; im.src = url; await im.decode(); return im; }
async function json<T>(url: string): Promise<T> { const r = await fetch(url); if (!r.ok) throw new Error('place not found'); return r.json() as Promise<T>; }

export class Plate {
  readonly root = new THREE.Group(); meta!: PlateMeta; private shots = new Map<string, Promise<Shot>>(); private live = new Map<string, Shot>(); private mat!: THREE.ShaderMaterial; private halo!: THREE.ShaderMaterial; private trash: { dispose(): void }[] = []; private mix = 1; private shown!: Shot; now = ''; dead = false;
  private constructor(readonly id: string, readonly base: string, private readonly r: THREE.WebGLRenderer, private readonly pm: THREE.PMREMGenerator, private cut: Cut) {}

  static async load(id: string, mood: string, base: string, r: THREE.WebGLRenderer, pm: THREE.PMREMGenerator, cut: Cut, onP?: (f: number) => void): Promise<Plate> {
    const p = new Plate(id, base, r, pm, cut); const meta = await json<PlateMeta>(`${base}${id}.json`), mask = await image(meta.m); onP?.(.2); p.meta = meta; const tm = new THREE.Texture(mask); tm.flipY = false; tm.colorSpace = THREE.NoColorSpace; tm.generateMipmaps = false; tm.minFilter = THREE.LinearFilter; tm.needsUpdate = true; p.trash.push(tm);
    const s = await p.shot(mood); onP?.(.95); p.make(tm, s); p.now = mood; p.shown = s; return p;
  }
  /** the picture and light of one time of day */
  private shot(mood: string): Promise<Shot> {
    const cut = this.cut, key = mood + cut; let q = this.shots.get(key); if (q) return q; const m = this.meta.moods[mood] ?? Object.values(this.meta.moods)[0];
    q = (async () => {
      const [im, ei] = await Promise.all([image(`${this.base}${this.id}-${mood}${cut}.webp`), image(m.e)]);
      const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true;
      const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(ei, 0, 0, 128, 64); const d = x.getImageData(0, 0, 128, 64).data; const f = new Float32Array(128 * 64 * 4), lg = Math.log2(1 + m.envMax * m.K);
      for (let y = 0; y < 64; y++) for (let i = 0; i < 128; i++) { const a = (y * 128 + i) * 4, b = ((63 - y) * 128 + i) * 4; for (let k = 0; k < 3; k++) f[b + k] = (Math.pow(2, d[a + k] / 255 * lg) - 1) / m.K; f[b + 3] = 1; }
      const h = new Uint16Array(f.length); for (let i = 0; i < f.length; i++) h[i] = THREE.DataUtils.toHalfFloat(Math.min(60000, f[i])); const e = new THREE.DataTexture(h, 128, 64, THREE.RGBAFormat, THREE.HalfFloatType); e.mapping = THREE.EquirectangularReflectionMapping; e.minFilter = e.magFilter = THREE.LinearFilter; e.wrapS = THREE.RepeatWrapping; e.needsUpdate = true;
      const env = this.pm.fromEquirectangular(e); e.dispose(); const soft = new Float32Array(32 * 16 * 3); for (let y = 0; y < 64; y++) for (let i = 0; i < 128; i++) for (let k = 0; k < 3; k++) soft[((y >> 2) * 32 + (i >> 2)) * 3 + k] += f[(y * 128 + i) * 4 + k] / 16; const s = { map: t, env, m, soft, cut }; if (this.dead) { t.dispose(); env.dispose(); } else { this.live.set(key, s); this.r.initTexture(t); } return s;
    })(); q.catch(() => this.shots.delete(key)); this.shots.set(key, q); return q;
  }
  /** how far this cut reaches to each side */
  private side(s: Shot): THREE.Vector2 { const R = Math.PI / 180, p = this.meta.ph; return s.cut === '-p' && p ? new THREE.Vector2(-p * R, p * R) : new THREE.Vector2(this.meta.lon[0] * R, this.meta.lon[1] * R); }
  /** takes another cut of the same picture, as when a phone is turned on its side */
  async use(cut: Cut): Promise<void> {
    if (cut === this.cut) return; this.cut = cut; const s = await this.shot(this.now); if (this.dead || this.cut !== cut || s === this.shown) return; const u = this.mat.uniforms; u.tA.value = u.tB.value = s.map; u.uLA.value = u.uLB.value = this.side(s); this.mix = 1; this.shown = s; this.tidy(0);
  }
  /** lets go of pictures that are no longer on screen */
  private tidy(keep: number) { const u = this.mat.uniforms; for (const [k, v] of this.live) if (this.live.size > keep + 1 && v !== this.shown && v.map !== u.tA.value) { v.map.dispose(); v.env.dispose(); this.live.delete(k); this.shots.delete(k); } }
  private make(mask: THREE.Texture, s: Shot) {
    const { eye, lon, lat } = this.meta; const R = Math.PI / 180;
    this.mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, toneMapped: false, uniforms: { tA: { value: s.map }, tB: { value: s.map }, tM: { value: mask }, uMix: { value: 1 }, uT: { value: 0 }, uEye: { value: new THREE.Vector3(...(eye as [number, number, number])) }, uLon: { value: new THREE.Vector2(lon[0] * R, lon[1] * R) }, uLA: { value: this.side(s) }, uLB: { value: this.side(s) }, uLat: { value: new THREE.Vector2(lat[0] * R, lat[1] * R) }, uWind: { value: 1 }, uGlow: { value: s.m.glow }, uCalm: { value: view.phone ? 1 : 0 } },
      vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: /* glsl */`varying vec3 vW;uniform sampler2D tA,tB,tM;uniform float uMix,uT,uWind,uGlow,uCalm;uniform vec3 uEye;uniform vec2 uLon,uLat,uLA,uLB;vec2 cutTo(vec2 u,vec2 L){float lo=mix(uLon.x,uLon.y,u.x);return vec2(clamp((lo-L.x)/(L.y-L.x),.001,.999),u.y);}
        void main(){vec3 d=normalize(vW-uEye);float lo=atan(d.x,-d.z),la=asin(clamp(d.y,-1.,1.));vec2 uv=vec2((lo-uLon.x)/(uLon.y-uLon.x),(uLat.y-la)/(uLat.y-uLat.x));uv.y=uv.y>1.?2.-uv.y:uv.y;vec2 g=uv;uv=clamp(uv,.001,.999);
          vec3 m=texture2D(tM,uv).rgb;float g1=sin(uT*1.05+lo*9.+la*4.)*.6+sin(uT*2.2+lo*31.-la*17.)*.3+sin(uT*4.3+lo*70.)*.12;
          vec2 o=vec2(g1*.00105,sin(uT*1.6+lo*22.)*.0005)*m.r*uWind+vec2(sin(uT*1.3+la*160.+lo*30.),sin(uT*1.9+la*220.-lo*40.)*.7)*.0011*m.g;uv+=o;
          vec2 dx=dFdx(g),dy=dFdy(g);float W=uLon.y-uLon.x;vec2 kb=vec2(W/(uLB.y-uLB.x),1.),ka=vec2(W/(uLA.y-uLA.x),1.);vec3 c=textureGrad(tB,cutTo(uv,uLB),dx*kb,dy*kb).rgb;if(uMix<.999)c=mix(textureGrad(tA,cutTo(uv,uLA),dx*ka,dy*ka).rgb,c,uMix);
          float fk=sin(uT*7.3+floor(lo*26.)*2.4)*sin(uT*3.1+floor(lo*26.)*5.1);c*=1.+m.b*.10*fk*min(1.,uGlow);
          c=mix(c,dot(c,vec3(.27,.6,.13))*vec3(1.12,.95,.78),.30*uCalm)*(1.-.42*uCalm);
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }` });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(WALL, 72).rotateX(-Math.PI / 2), this.mat); floor.position.y = FLOOR; const wall = new THREE.Mesh(new THREE.CylinderGeometry(WALL, WALL, 24, 72, 1, true), this.mat); wall.position.y = 12; const dome = new THREE.Mesh(new THREE.CircleGeometry(WALL, 48).rotateX(Math.PI / 2), this.mat); dome.position.y = 24;
    for (const o of [floor, wall, dome]) { o.frustumCulled = false; o.renderOrder = -5; this.root.add(o); this.trash.push(o.geometry); } this.trash.push(this.mat);
    // flames that breathe
    const L = this.meta.lamps.filter((l) => l.glow > .2).slice(0, 80), n = L.length, pos = new Float32Array(n * 3), sz = new Float32Array(n * 2); L.forEach((l, i) => { pos.set(l.p, i * 3); sz[i * 2] = l.glow * (l.kind === 'flame' ? .55 : .42); sz[i * 2 + 1] = (i * .618) % 1; });
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(pos, 3)); b.setAttribute('gs', new THREE.BufferAttribute(sz, 2));
    this.halo = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { uT: this.mat.uniforms.uT, uH: { value: 800 }, uK: { value: s.m.glow } },
      vertexShader: 'attribute vec2 gs;varying float vF;uniform float uT,uH;void main(){vF=.5+.5*sin(uT*6.+gs.y*40.)*sin(uT*2.7+gs.y*17.);vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;gl_PointSize=min(300.,gs.x*2.*uH*projectionMatrix[1][1]*.5/-v.z);}',
      fragmentShader: `varying float vF;uniform float uK;void main(){float d=length(gl_PointCoord-.5)*2.;float a=max(0.,1.-d);gl_FragColor=vec4(vec3(1.,.42,.12)*a*a*a*vF*uK*.22,1.);
        #include <colorspace_fragment>
        }` });
    const pts = new THREE.Points(b, this.halo); pts.frustumCulled = false; pts.renderOrder = -4; this.root.add(pts); this.trash.push(b, this.halo);
  }
  get light(): PlateMood { return this.shown.m; }
  get env(): THREE.Texture { return this.shown.env.texture; }
  /** the light coming from above, ahead, left, right and below-behind of someone who faces yaw */
  faces(yaw: number): number[][] {
    const s = this.shown.soft, out = Array.from({ length: 6 }, () => [0, 0, 0]), W = [0, 0, 0, 0, 0, 0], c = Math.cos(yaw), n = Math.sin(yaw);
    for (let y = 0; y < 16; y++) { const el = (y + .5) / 16 * Math.PI - Math.PI / 2, ce = Math.cos(el), dy = Math.sin(el); for (let i = 0; i < 32; i++) { const ph = (i + .5) / 32 * 2 * Math.PI - Math.PI, wx = ce * Math.cos(ph), wz = ce * Math.sin(ph), x = wx * c - wz * n, z = wx * n + wz * c; const ax = Math.abs(x), ay = Math.abs(dy), az = Math.abs(z); const k = ay >= ax && ay >= az ? (dy > 0 ? 0 : 4) : ax >= az ? (x > 0 ? 2 : 3) : z > 0 ? 1 : 5; W[k] += ce; for (let q = 0; q < 3; q++) out[k][q] += ce * s[(y * 32 + i) * 3 + q]; } }
    out.forEach((o, k) => o.forEach((v, q) => { o[q] = v / Math.max(1e-6, W[k]); })); return [out[0], out[1], out[2], out[3], out[4].map((v, q) => v * .6 + out[5][q] * .4)];
  }
  /** fades to another time of day; resolves once its picture is in */
  async mood(mood: string, now = false): Promise<void> {
    if (mood === this.now) return; const s = await this.shot(mood); if (this.dead) return; const u = this.mat.uniforms; u.tA.value = u.tB.value; u.uLA.value = u.uLB.value; u.tB.value = s.map; u.uLB.value = this.side(s); this.mix = now ? 1 : 0; this.now = mood; this.shown = s; u.uGlow.value = s.m.glow; this.halo.uniforms.uK.value = s.m.glow;
    this.tidy(2);
  }
  update(t: number, dt: number, h: number) { const u = this.mat.uniforms; u.uT.value = t; u.uCalm.value = view.phone ? 1 : 0; if (this.mix < 1) this.mix = Math.min(1, this.mix + dt / 1.2); u.uMix.value = this.mix * this.mix * (3 - 2 * this.mix); this.halo.uniforms.uH.value = h; }
  dispose() { this.dead = true; for (const s of this.live.values()) { s.map.dispose(); s.env.dispose(); } for (const t of this.trash) t.dispose(); this.root.removeFromParent(); }
}
