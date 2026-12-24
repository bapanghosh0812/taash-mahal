import * as THREE from 'three';
import type { GameId } from '../../../shared/src/games/types';
import { installTone } from './tone';
import { Plate, type Cut } from './plate';
import { moodOf, type Mood } from './moods';
import { TableModel } from './tablemodel';
import { figures } from '../../../shared/src/cast';
import { Person, TABLE_SHAPE, TABLE_SPACE, type Lit } from './person';
import { Fx } from './fx';
import { Pieces, pose, resolve, type At, type Piece, type Space } from './pieces';
import { PLACES } from './places';
import { frameFor, seatAt, view, type Frame } from './view';
import { loadDeckArt } from './deck';

/** shown when another place's pictures cannot be fetched, so a weak network never stops a game */
const HOME = PLACES[0].id;
/** The one 3D scene behind the whole app: the place, the table, the players and everything that lies on the table. */
/** outline of each table with its rail, for keeping clothes out of the wood */
const SHAPES: Record<GameId, [number, number, number, number]> = { callbreak: [0, 1.32, 1.32, 2], rangoli: [0, 1.32, 1.32, 2], twentynine: [0, 1.34, 1.34, 2], teenpatti: [0, 1.34, 1.34, 2], rummy: [0, 1.60, 1.19, 2], poker: [.52, 1.155, 1.155, 2], ludo: [0, 1.26, 1.26, 8], solitaire: [0, 1.78, 1.14, 8] };
export type Quality = 'high' | 'mid' | 'low';
export const TABLE_Y = .89;
export const PLACE_OF: Record<GameId, string> = { callbreak: 'bishnupur', twentynine: 'kolkata', rummy: 'alleppey', poker: 'mumbai', teenpatti: 'jaipur', ludo: 'khuri', rangoli: 'varanasi', solitaire: 'darjeeling' };
export interface SeatSpec { avatar: number }
interface Anchor { el: HTMLElement; at: () => THREE.Vector3 | null; x: number; y: number; v: boolean; min: number }
const BASE = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : import.meta.env.BASE_URL + '/';
const RAD = Math.PI / 180;
/** how many people there are to play with */
/** the height of the table's top in a person's own metres, where the resting hand lies */
/** how far the resting wrist lies above the table top */
const REST = .041, REST_Z = .369;

export class Stage {
  readonly r: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(45, 1, .08, 320); W = 1; H = 1;
  place: Plate | null = null; private placeId = ''; private cache = new Map<string, Plate>(); private moodAsk = 0; mood: Mood = moodOf('shaam');
  readonly tg = new THREE.Group(); readonly table: TableModel; readonly pieces: Pieces; readonly fx = new Fx(); dolls: (Person | null)[] = []; private lit: Lit | null = null; private dollRoot = new THREE.Group();
  private sun = new THREE.DirectionalLight('#fff', 2); private lamp = new THREE.PointLight('#ffb060', 0, 0, 2); private pool: THREE.Mesh; private poolT = new THREE.Vector4(0, 0, 0, 0); private blob: THREE.Texture; private blobs: THREE.Mesh[] = [];
  frame: Frame = frameFor(null, 16, 9); private fr: Frame = { ...this.frame }; private cam = { yaw: 0, dep: 0, dist: 1, ey: 0, fov: 0, sx: 0, sy: 0 }; private camT = { yaw: 0, dep: 0, dist: 1, ey: 0, fov: 0, sx: 0, sy: 0 }; private par = new THREE.Vector2(); private parT = new THREE.Vector2(); private snap = true;
  game: GameId | null = null; n = 4; low = false; quality: Quality; auto = true; dpr = 1; shadowsOn = true; reduce = false; private anchors = new Set<Anchor>(); private last = 0; t = 0; private ms: number[] = []; private skip = false; private pm: THREE.PMREMGenerator; running = false; lost = false; onTap?: (p: Piece | null) => void; onFrame?: (dt: number) => void; touch = matchMedia('(pointer: coarse)').matches; visibleTable = true; frames = 0; manual = false;
  readonly space: Space;

  constructor(readonly canvas: HTMLCanvasElement, q: Quality) {
    installTone(); this.quality = q; this.low = q === 'low';
    this.r = new THREE.WebGLRenderer({ canvas, antialias: q !== 'low' || devicePixelRatio < 1.5, alpha: false, powerPreference: 'high-performance', stencil: false }); this.r.toneMapping = THREE.CustomToneMapping; this.r.shadowMap.enabled = q !== 'low'; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.setClearColor('#1a1210');
    this.pm = new THREE.PMREMGenerator(this.r);
    this.table = new TableModel(this.r); this.pieces = new Pieces(this.low); this.tg.position.y = TABLE_Y; this.tg.add(this.table.body, this.table.top); this.fx.scale = q === 'low' ? .5 : 1;
    this.sun.castShadow = q !== 'low'; const s = this.sun.shadow; s.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024); const c = s.camera; c.left = -2.5; c.right = 2.5; c.top = 2.3; c.bottom = -2.1; c.near = 1; c.far = 13; s.bias = -.0006; s.normalBias = .012; s.radius = 3.2;
    this.blob = blobTexture(); this.pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.blob, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: '#ffcf7a', opacity: 0, toneMapped: false })); this.pool.position.y = .0015; this.pool.renderOrder = 2; this.table.top.add(this.pool);
    this.scene.add(this.tg, this.dollRoot, this.pieces.root, this.fx.root, this.sun, this.sun.target, this.lamp); this.lamp.position.set(0, 3.25, .25);
    this.space = { camera: this.camera, W: 1, H: 1, top: this.table.top, seat: (rel) => { if (rel === 0) return { m: this.camera.matrixWorld, me: true }; const d = this.dolls[rel]; return d ? { m: d.fan.matrixWorld, me: false } : null; } };
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.lightUp(); });
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.parT.set(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1); }, { passive: true });
    this.resize();
  }

  resize(): void {
    const b = this.canvas.parentElement?.getBoundingClientRect(); this.W = Math.max(1, Math.round(b?.width || innerWidth)); this.H = Math.max(1, Math.round(b?.height || innerHeight)); const cap = this.quality === 'high' ? 2 : this.quality === 'mid' ? 1.6 : 1.15; if (!this.manualDpr) this.dpr = Math.min(devicePixelRatio || 1, cap); this.r.setPixelRatio(this.dpr); this.r.setSize(this.W, this.H, false); this.space.W = this.W; this.space.H = this.H; this.camera.aspect = this.W / this.H; this.reframe(true); void this.place?.use(this.cut()).catch(() => {});
  }
  private manualDpr = false;
  private reframe(now = false) { this.frame = frameFor(this.game, this.W, this.H); if (now) { this.fr = { ...this.frame }; this.snap = true; } this.seatDolls(); }

  /** shows a place; the picture for the present time of day is loaded with it */
  async setPlace(id: string, onP?: (f: number) => void): Promise<void> {
    if (this.placeId === id && this.place) return; this.placeId = id; const want = this.mood.id; let p = this.cache.get(id);
    if (!p) { const get = (n: string, c: Cut) => Plate.load(n, want, BASE + 'plates/', this.r, this.pm, c, onP); p = await get(id, this.cut()).catch(() => get(id, '-s')).catch((e) => { if (id === HOME) throw e; return this.cache.get(HOME) ?? get(HOME, this.cut()); }); this.cache.set(id, p); if (this.cache.size > (this.low ? 1 : 2)) for (const [k, v] of this.cache) if (k !== id && k !== this.placeId) { v.dispose(); this.cache.delete(k); break; } }
    if (this.placeId !== id) return; if (this.place !== p) { if (this.place) this.scene.remove(this.place.root); this.place = p; this.scene.add(p.root); this.snap = true; } await p.use(this.cut()); await p.mood(this.mood.id, true); this.lightUp();
  }
  setMood(id: string, now = false): void { const m = moodOf(id); if (m === this.mood && !now) return; this.mood = m; const n = ++this.moodAsk; void this.place?.mood(m.id, now).then(() => { if (n === this.moodAsk) this.lightUp(); }).catch(() => {}); }
  /** the live table takes its light from the same place: the whole surroundings, one sun or lamp that throws shadows, and the lamp above */
  private lightUp() {
    const p = this.place; if (!p) return; const L = p.light, m = this.mood, day = Math.max(...L.sun) > .8; const V = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]); const lamp = Math.max(...L.over);
    const d = day ? V(L.dir).normalize() : new THREE.Vector3(-.22, .94, .28).normalize(); d.y = Math.max(d.y, .42); d.normalize(); this.sun.position.copy(d.multiplyScalar(6)).add(new THREE.Vector3(0, TABLE_Y, 0)); this.sun.target.position.set(0, TABLE_Y, -.1);
    const c = day ? L.sun : L.over.map((x) => x / 5.6); const k = Math.max(...c, 1e-3); this.sun.color.setRGB(c[0] / k, c[1] / k, c[2] / k, THREE.LinearSRGBColorSpace); this.sun.intensity = k; const q = Math.max(lamp, 1e-3); this.lamp.color.setRGB(L.over[0] / q, L.over[1] / q, L.over[2] / q, THREE.LinearSRGBColorSpace); this.lamp.intensity = day ? lamp : 0;
    const fill = day ? 1 : 1.55;   // after dark a photographer would open the lens a little for faces
    this.lit = { env: (y) => p.faces(y).map((f) => f.map((x) => x * fill)), sun: day ? { dir: V(L.dir).normalize(), c: L.sun } : null, lamp: L.over.map((x) => x / 5.6 * (day ? .8 : 1.15)) }; this.dolls.forEach((q) => q?.light(this.lit!)); this.scene.environment = p.env; this.scene.environmentIntensity = day ? 1 : 1.45; this.sun.shadow.intensity = day ? .60 : .50; this.sun.shadow.radius = day ? 3.2 : 8; this.fx.setPlace(null, day); this.fx.fireworks = m.id === 'jashn' ? 1 : 0; this.fx.ambientPetals = view.phone ? 0 : m.id === 'jashn' ? 1.6 : m.id === 'subah' ? .5 : .25;
  }
  async setTable(game: GameId, item: string): Promise<void> { const ch = this.game !== game; this.game = game; TABLE_SHAPE.value.set(...SHAPES[game]); if (ch) this.reframe(true); await this.table.load(game, item, BASE + 'tables/', this.low ? 768 : 1024); }
  setDeck(kind: 'std' | 'rang', face: string, back: string) { const w = this.low ? 128 : this.quality === 'high' ? 200 : 160; this.pieces.cards.dress(kind, face, back, w, this.r); }
  /** how strongly the player's own cards shine by themselves */
  setCardLight(v: number) { this.pieces.cards.uniforms.uOwn.value = v; }
  /** puts a doll in each other seat; index 0 is the player and stays empty */
  async setSeats(list: (SeatSpec | null)[]): Promise<void> {
    this.n = list.length; while (this.dolls.length > list.length) this.dolls.pop()?.dispose(); const w: Promise<void>[] = [];
    const who = figures(list.map((s, i) => (i && s ? s.avatar : null)));
    list.forEach((s, i) => { if (!i || !s) { this.dolls[i]?.dispose(); this.dolls[i] = null; return; } let d = this.dolls[i]; if (!d) { d = new Person(!this.low, this.low ? 512 : 1024); this.dolls[i] = d; this.dollRoot.add(d.root); if (this.lit) d.light(this.lit); } w.push(d.load(who[i]!, BASE + 'people/')); });
    this.seatDolls(); await Promise.all(w); this.seatDolls();
  }
  private seatDolls() {
    const tan = Math.tan(this.fr.tilt * RAD); while (this.blobs.length < this.dolls.length) { const o = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.blob, transparent: true, depthWrite: false, color: '#000', opacity: .5, blending: THREE.NormalBlending })); (o.material as THREE.MeshBasicMaterial).map = null; (o.material as THREE.MeshBasicMaterial).alphaMap = this.blob; o.renderOrder = 1; this.scene.add(o); this.blobs.push(o); }
    this.dolls.forEach((d, i) => { const b = this.blobs[i]; if (!d) { if (b) b.visible = false; return; } const s = seatAt(this.game ?? 'callbreak', this.n, i, this.W, this.H); const [ly, lz] = d.lap, fw = (REST_Z - lz) * s.s; d.root.position.set(s.x + Math.sin(s.yaw) * fw, TABLE_Y - (ly - REST) * s.s + Math.max(-.05, -s.z * tan * .74) + s.y, s.z + Math.cos(s.yaw) * fw); d.root.rotation.y = s.yaw; d.root.scale.setScalar(s.s); d.root.updateMatrixWorld(true); b.visible = true; b.position.set(s.x, .125, s.z); });
  }
  /** lights the cloth in front of whoever is to act; -1 for nobody */
  setTurn(rel: number, lookers = true) {
    this.turnRel = rel; if (rel < 0 || this.n < 2) { this.poolT.w = 0; } else { const s = seatAt(this.game ?? 'callbreak', this.n, rel, this.W, this.H); const l = Math.hypot(s.x, s.z) || 1; const R = rel === 0 ? .72 : .80; this.poolT.set(s.x / l * R, s.z / l * R, .95, rel === 0 ? .34 : .30); }
    if (lookers) this.dolls.forEach((d, i) => { if (!d) return; if (rel === i) d.lookAt(this.world({ on: 'table', x: 0, z: 0 })); else if (rel === 0) d.lookAt(this.camera.position); else if (rel > 0 && this.dolls[rel]) d.lookAt(this.dolls[rel]!.root.localToWorld(this.dolls[rel]!.eyePoint())); else d.lookAt(null); });
  }
  turnRel = -1;
  world(at: At): THREE.Vector3 { return resolve(at, this.space, pose(), false).p.clone(); }
  head(rel: number): THREE.Vector3 | null { const d = this.dolls[rel]; return d ? d.root.localToWorld(d.eyePoint().add(new THREE.Vector3(0, .15, -.05))) : null; }

  /** cards, chips and tokens now on show */
  show(list: Piece[], instant = false) { this.camUpdate(0); this.scene.updateMatrixWorld(); const hold = new Set<number>(); for (const p of list) if (p.at.on === 'seat') hold.add(p.at.seat); this.dolls.forEach((d, i) => { if (d) d.holding = hold.has(i); }); this.pieces.set(list, this.space, instant || this.reduce); }
  settled(max = 1600): Promise<void> { const t0 = performance.now(); return new Promise((ok) => { const f = () => { if (!this.pieces.busy || performance.now() - t0 > max || document.hidden || !this.running) ok(); else requestAnimationFrame(f); }; f(); }); }

  /** the cut of the place's picture that this screen needs */
  private cut(): Cut { return this.quality === 'low' ? '-s' : this.W / this.H < .8 ? '-p' : ''; }
  /** a different look at the same place, for the lobby: turned, higher, closer */
  look(c: Partial<Stage['camT']>, now = false) { Object.assign(this.camT, { yaw: 0, dep: 0, dist: 1, ey: 0, fov: 0, sx: 0, sy: 0 }, c); if (now) Object.assign(this.cam, this.camT); }

  private camUpdate(dt: number) {
    const k = this.snap ? 1 : 1 - Math.exp(-dt * 3.2); this.snap = false; for (const q of Object.keys(this.fr) as (keyof Frame)[]) this.fr[q] += (this.frame[q] - this.fr[q]) * k; const kc = 1 - Math.exp(-dt * 2.2); for (const q of ['yaw', 'dep', 'dist', 'ey', 'fov', 'sx', 'sy'] as const) this.cam[q] += (this.camT[q] - this.cam[q]) * kc;
    this.par.lerp(this.parT, 1 - Math.exp(-dt * 3)); const f = this.fr, c = this.cam; const calm = this.reduce ? 0 : 1; const yaw = c.yaw + (this.par.x * .035 + Math.sin(this.t * .23) * .008) * calm, dep = (f.dep + c.dep) * RAD + (-this.par.y * .014 + Math.sin(this.t * .31) * .004) * calm; const D = f.D * c.dist;
    const cam = this.camera; cam.fov = f.fov + c.fov; cam.position.set(Math.sin(yaw) * Math.cos(dep) * D, TABLE_Y + Math.sin(dep) * D, Math.cos(yaw) * Math.cos(dep) * D); cam.rotation.set(-(f.elev + c.ey) * RAD, yaw, 0, 'YXZ'); cam.updateProjectionMatrix(); if (c.sx || c.sy) { cam.projectionMatrix.elements[8] = -c.sx; cam.projectionMatrix.elements[9] = -c.sy; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); } cam.updateMatrixWorld();
    const top = this.table.top; this.table.turnTable(this.frame.turn); top.rotation.x = f.tilt * RAD; top.scale.set(f.ts, f.ts, f.ts * f.tz); const b = this.table.body; b.matrixAutoUpdate = false; const s = f.ts; b.matrix.set(s, 0, 0, 0, 0, s, -Math.tan(f.tilt * RAD) * s, 0, 0, 0, s * f.tz * Math.cos(f.tilt * RAD), 0, 0, 0, 0, 1); b.matrixWorldNeedsUpdate = true; top.updateMatrixWorld(); TABLE_SPACE.value.copy(top.matrixWorld).invert();
  }

  /** people waiting at the table glance at each other, the cards or the player */
  idle() { const l = this.dolls.filter(Boolean) as Person[]; if (!l.length) return; const d = l[Math.floor(Math.random() * l.length)]; const r = Math.random(); if (r < .3) d.lookAt(this.camera.position); else if (r < .6) { const o = l[Math.floor(Math.random() * l.length)]; d.lookAt(o === d ? null : o.root.localToWorld(o.eyePoint())); } else if (r < .8) d.lookAt(this.world({ on: 'table', x: 0, z: 0 })); else d.reach(null, 1.1, 'tap'); }
  start() { if (this.running) return; this.running = true; this.last = performance.now(); if (this.manual) return; const loop = (now: number) => { if (!this.running) return; requestAnimationFrame(loop); if (document.hidden || this.lost) { this.last = now; return; } const raw = now - this.last; const idle = this.touch && !this.pieces.busy && !this.pieces.drag; if (raw < Math.max(this.gap, idle ? (view.phone ? 38 : 27) : 7)) return; this.last = now; this.tick(Math.min(this.gap ? raw / 1000 : .05, raw / 1000), raw, idle); }; requestAnimationFrame(loop); }
  stop() { this.running = false; }

  /** least time between two frames, for saving power */
  gap = 0;
  tick(dt: number, raw = 16, idle = false): void {
    this.t += dt; this.frames++;
    this.camUpdate(dt); this.scene.updateMatrixWorld(); this.place?.update(this.t, dt, this.H * this.dpr); this.dolls.forEach((d) => { if (d) { d.cam.copy(this.camera.position); d.update(dt, this.t); } }); this.pieces.update(dt, this.space); this.fx.update(dt, this.t, this.H * this.dpr); this.onFrame?.(dt);
    const pm = this.pool.material as THREE.MeshBasicMaterial, kp = 1 - Math.exp(-dt * 6); this.pool.position.x += (this.poolT.x - this.pool.position.x) * kp; this.pool.position.z += (this.poolT.y - this.pool.position.z) * kp; this.pool.scale.setScalar(this.poolT.z || .9); pm.opacity += (this.poolT.w * (.94 + .06 * Math.sin(this.t * 1.8)) - pm.opacity) * kp;
    // on a phone the shadows are drawn every second frame while cards move and every fourth while people only sit
    const sh = this.r.shadowMap; sh.autoUpdate = !view.phone; if (view.phone && this.frames % (this.pieces.busy ? 2 : 4) === 0) sh.needsUpdate = true;
    this.r.render(this.scene, this.camera); this.placeAnchors(); if (this.auto && !idle) this.govern(raw);
  }
  /** keeps the game smooth: fewer pixels first, then no moving shadows */
  private govern(raw: number) { this.ms.push(raw); if (this.ms.length < 70) return; const a = [...this.ms].sort((x, y) => x - y)[35]; this.ms = []; if (this.skip) { this.skip = false; return; } if (a > 23 && this.dpr > .8) { this.manualDpr = true; this.dpr = Math.max(.75, this.dpr * .84); this.r.setPixelRatio(this.dpr); this.r.setSize(this.W, this.H, false); this.skip = true; } else if (a > 30 && this.sun.castShadow) { this.sun.castShadow = false; this.skip = true; } }

  /** keeps an HTML element over a point of the scene */
  anchor(el: HTMLElement, at: () => THREE.Vector3 | null, min = 0): () => void { const a: Anchor = { el, at, x: -1e4, y: -1e4, v: true, min }; this.anchors.add(a); this.place1(a); return () => this.anchors.delete(a); }
  private place1(a: Anchor) { const p = a.at(); if (!p) { if (a.v) { a.v = false; a.el.style.visibility = 'hidden'; } return; } if (!a.v) { a.v = true; a.el.style.visibility = ''; } p.project(this.camera); let x = (p.x + 1) / 2 * this.W, y = (1 - p.y) / 2 * this.H; if (a.min) { y = Math.max(a.min, y); x = Math.max(74, Math.min(this.W - 74, x)); } if (Math.abs(x - a.x) + Math.abs(y - a.y) < .25) return; a.x = x; a.y = y; a.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`; }
  private placeAnchors() { for (const a of this.anchors) this.place1(a); }
  px(p: THREE.Vector3): { x: number; y: number } { const q = p.clone().project(this.camera); return { x: (q.x + 1) / 2 * this.W, y: (1 - q.y) / 2 * this.H }; }

  private rc = new THREE.Raycaster();
  rayAt(x: number, y: number): THREE.Ray { this.rc.setFromCamera(new THREE.Vector2(x / this.W * 2 - 1, 1 - y / this.H * 2), this.camera); return this.rc.ray; }
  pickAt(x: number, y: number, touch: boolean, filter?: (p: Piece) => boolean): Piece | null { return this.pieces.pick(this.rayAt(x, y).clone(), this.space, touch, filter); }
  /** where a pointer meets the cloth, in table metres */
  cloth(x: number, y: number): { x: number; z: number } | null { const inv = this.table.top.matrixWorld.clone().invert(); const r = this.rayAt(x, y).clone().applyMatrix4(inv); const u = -r.origin.y / r.direction.y; return u > 0 ? { x: r.origin.x + r.direction.x * u, z: r.origin.z + r.direction.z * u } : null; }
}
function blobTexture() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; const g = x.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, '#fff'); g.addColorStop(.4, '#8a8a8a'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); return t; }

export async function warm(): Promise<void> { await Promise.all([loadDeckArt(BASE), (document as any).fonts?.load('40px "Rozha One"')]); }
