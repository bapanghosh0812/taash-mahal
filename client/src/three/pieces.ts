import { view } from './view';
import * as THREE from 'three';
import { CARD_H, CARD_W, CardSet, MAX } from './cards';
import { CELL_BACK } from './deck';
import { CHIP_H, ChipSet, chipBreak, dieTurn, makeButton, makeDie, makePawn, makeWay } from './props';

/** Where a thing is. Table: metres on the cloth. Screen: CSS pixels, for the cards in your hand. Seat: in a player's hands. */
export type At =
  | { on: 'table'; x: number; z: number; y?: number; yaw?: number; up?: boolean; prop?: number; s?: number; bend?: number }
  | { on: 'screen'; x: number; y: number; h: number; rot?: number; up?: boolean; z?: number; lean?: number; bend?: number; turn?: number }
  | { on: 'seat'; seat: number; i?: number; n?: number; s?: number; up?: boolean };
interface Base { k: string; at: At; from?: At; exit?: At | null; delay?: number; dur?: number; arc?: number; tap?: () => void; drag?: boolean; pad?: number; s?: number; hold?: number }
export interface CardP extends Base { t: 'card'; c: number; dim?: number; glow?: number; gc?: string; cover?: number; slant?: number }
export interface ChipsP extends Base { t: 'chips'; amount: number; dim?: number; max?: number }
export interface PawnP extends Base { t: 'pawn'; seat: number; path?: { x: number; z: number }[]; lift?: number; hot?: boolean }
export interface DieP extends Base { t: 'die'; n: number; roll?: number; hot?: boolean }
export interface BtnP extends Base { t: 'btn'; label: string }
/** an unseen area that can be tapped or dropped on; w and d in metres (table) or pixels (screen) */
export interface ZoneP extends Base { t: 'zone'; w: number; d: number }
/** a ring of light lying on the table: where a move would end, or (with `way`) a rangoli that turns the way play goes */
export interface MarkP extends Base { t: 'mark'; color: string; r: number; hot?: boolean; way?: 1 | -1 }
export type Piece = CardP | ChipsP | PawnP | DieP | BtnP | ZoneP | MarkP;

export interface Pose { p: THREE.Vector3; q: THREE.Quaternion; s: number; b: number }
export const pose = (): Pose => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1, b: 0 });
export interface Space { camera: THREE.PerspectiveCamera; W: number; H: number; top: THREE.Object3D; seat: (rel: number) => { m: THREE.Matrix4; me: boolean } | null }

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1); const RAD = Math.PI / 180;
const FLAT = new THREE.Quaternion().setFromAxisAngle(X, -Math.PI / 2), OVER = new THREE.Quaternion().setFromAxisAngle(Y, Math.PI);
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), m1 = new THREE.Matrix4();
const HAND_Z = 1.15;
/** on a phone the table is moved up on the screen (see phoneLook); what the player holds stays where it was put */
const shiftY = (c: THREE.PerspectiveCamera) => (view.phone ? -c.projectionMatrix.elements[9] : 0);

export function resolve(at: At, sp: Space, out: Pose, flat: boolean): Pose {
  out.b = 0;
  if (at.on === 'table') {
    const s = at.s ?? 1; out.s = s; out.b = at.bend ?? 0; const pr = (at.prop ?? 0) * RAD;
    out.p.set(at.x, (at.y ?? 0) + (flat ? .0022 + Math.sin(Math.abs(pr)) * CARD_H * s * .5 : 0), at.z);
    out.q.setFromAxisAngle(Y, -(at.yaw ?? 0) * RAD);
    if (pr) out.q.premultiply(q1.setFromAxisAngle(X, pr));
    if (flat) { out.q.multiply(FLAT); if (at.up === false) out.q.multiply(OVER); }
    out.p.applyMatrix4(sp.top.matrixWorld); out.q.premultiply(sp.top.getWorldQuaternion(q2)); return out;
  }
  if (at.on === 'screen') {
    const c = sp.camera; const zc = HAND_Z - (at.z ?? 0) * .0036; const t = Math.tan(c.fov * RAD / 2) * zc; out.p.set((at.x / sp.W * 2 - 1) * t * c.aspect, (1 - at.y / sp.H * 2 - shiftY(c)) * t, -zc);
    out.s = at.h / sp.H * 2 * t / CARD_H; out.b = at.bend ?? 0; out.q.setFromAxisAngle(Z, -(at.rot ?? 0) * RAD); if (at.lean) out.q.multiply(q1.setFromAxisAngle(X, at.lean * RAD)); if (at.turn) out.q.multiply(q1.setFromAxisAngle(Y, at.turn * RAD)); if (at.up === false) out.q.multiply(OVER);
    if (!flat) out.q.multiply(q1.setFromAxisAngle(X, 28 * RAD));
    out.p.applyMatrix4(c.matrixWorld); out.q.premultiply(c.getWorldQuaternion(q2)); return out;
  }
  const st = sp.seat(at.seat); if (!st) { out.p.set(0, 1, 0); out.q.identity(); out.s = .5; return out; }
  if (st.me) return resolve({ on: 'screen', x: sp.W / 2, y: sp.H * 1.12, h: sp.H * .16, up: at.up }, sp, out, flat);
  // held in the left hand: st.m is the hand's own frame, in the person's metres
  const n = at.n ?? 1, i = at.i ?? 0; const step = Math.min(.17, 1.25 / Math.max(1, n)); const a = (i - (n - 1) / 2) * step; const s = at.s ?? .35; const r = .098;
  out.p.set(-.046 + Math.sin(a) * r, .052 + Math.cos(a) * r, -.018 + i * .0010 - Math.cos(a) * .022); out.q.setFromAxisAngle(X, -.26).multiply(q1.setFromAxisAngle(Z, -a)); if (at.up !== true) out.q.multiply(OVER); out.b = .02;
  out.p.applyMatrix4(st.m); out.q.premultiply(q2.setFromRotationMatrix(m1.extractRotation(st.m))); out.s = s * v2.setFromMatrixScale(st.m).x; return out;
}
const same = (a: At, b: At): boolean => { if (a.on !== b.on) return false; const p = a as any, q = b as any; for (const k of new Set([...Object.keys(p), ...Object.keys(q)])) if ((p[k] ?? 0) !== (q[k] ?? 0)) return false; return true; };
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3); const inOut = (x: number) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

interface Item { p: Piece; a: Pose; cur: Pose; t: number; dur: number; delay: number; arc: number; moving: boolean; dead: boolean; obj?: THREE.Object3D; chips?: number[]; roll?: number; rq?: THREE.Quaternion; spin?: THREE.Vector3; path?: THREE.Vector3[]; lift: number; born: number; fromScale: number; hotK: number; order: number }

export class Pieces {
  readonly root = new THREE.Group(); readonly cards: CardSet; readonly chips = new ChipSet(); private items = new Map<string, Item>(); private gone: Item[] = []; private tgt = pose(); private col = new THREE.Color(); time = 0; hover: string | null = null; private n = 0;
  drag: { keys: string[]; x: number; y: number; h: number } | null = null; onLand?: (p: Piece) => void;
  constructor(low: boolean) { this.cards = new CardSet(low); this.root.add(this.cards.mesh, this.chips.mesh); }

  /** Shows this list: new things fly in from `from`, changed ones move, missing ones leave to their `exit`. */
  set(list: Piece[], sp: Space, instant = false): void {
    const seen = new Set<string>(); let n = 0;
    for (const p of list) {
      if (seen.has(p.k)) continue; seen.add(p.k); const flat = p.t === 'card'; let it = this.items.get(p.k);
      if (!it) {
        it = { p, a: pose(), cur: pose(), t: 0, dur: 0, delay: 0, arc: 0, moving: false, dead: false, lift: 0, born: this.time, fromScale: 1, hotK: 0, order: n }; this.items.set(p.k, it); this.make(it);
        if (p.from && !instant) { resolve(p.from, sp, it.a, flat); this.start(it, p); } else { resolve(p.at, sp, it.a, flat); if (!instant && p.t !== 'zone') { it.fromScale = 0; this.start(it, { ...p, dur: p.dur ?? .26, arc: 0 }); } }
        this.copy(it.cur, it.a);
      } else {
        const old = it.p; it.p = p; const moved = !same(old.at, p.at);
        if (p.t === 'chips' && old.t === 'chips' && p.amount !== old.amount) it.chips = undefined;
        if (p.t === 'die' && old.t === 'die' && p.roll !== old.roll && !instant) this.roll(it, p.n);
        else if (p.t === 'die' && old.t === 'die' && p.n !== old.n) { it.roll = undefined; }
        if (instant) { it.moving = false; } else if (moved) { this.copy(it.a, it.cur); const tiny = old.at.on === 'screen' && p.at.on === 'screen'; if (p.t === 'pawn' && p.path?.length) { it.path = p.path.map((q) => new THREE.Vector3(q.x, 0, q.z)); this.start(it, { ...p, dur: p.path.length * .17, arc: 0 }); } else this.start(it, tiny ? { ...p, dur: p.dur ?? .24, arc: 0, delay: p.delay ?? 0 } : p); }
      }
      it.order = n++;
    }
    for (const [k, it] of this.items) if (!seen.has(k)) {
      this.items.delete(k); const ex = it.p.exit;
      if (instant || ex === null || it.p.t === 'zone') { this.kill(it); continue; }
      it.dead = true; this.copy(it.a, it.cur); if (ex) it.p = { ...it.p, at: ex } as Piece; this.start(it, { ...it.p, dur: ex ? it.p.dur : .2, delay: 0, arc: ex ? it.p.arc : 0 }); this.gone.push(it);
    }
  }
  private copy(a: Pose, b: Pose) { a.p.copy(b.p); a.q.copy(b.q); a.s = b.s; a.b = b.b; }
  private start(it: Item, p: { dur?: number; delay?: number; arc?: number }) { it.t = 0; it.dur = p.dur ?? .46; it.delay = p.delay ?? 0; it.arc = p.arc ?? .2; it.moving = true; }
  private make(it: Item) { const p = it.p; if (p.t === 'pawn') it.obj = makePawn(p.seat); else if (p.t === 'die') it.obj = makeDie(); else if (p.t === 'btn') it.obj = makeButton(p.label); else if (p.t === 'mark') { it.obj = p.way ? makeWay(p.r) : new THREE.Mesh(new THREE.RingGeometry(p.r * .74, p.r, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: p.color, transparent: true, depthWrite: false, toneMapped: false })); it.obj.renderOrder = 2; } if (it.obj) this.root.add(it.obj); }
  private kill(it: Item) { if (it.obj) { it.obj.removeFromParent(); it.obj.traverse((o: any) => { if (o.isMesh && it.p.t !== 'pawn') { o.geometry.dispose(); for (const m of [].concat(o.material)) { (m as any).map?.dispose(); (m as any).dispose(); } } }); } }
  private roll(it: Item, n: number) { void n; it.roll = 0; it.spin = new THREE.Vector3(6 + Math.random() * 3, 3 + Math.random() * 3, 5 + Math.random() * 3); }
  get busy(): boolean { for (const it of this.items.values()) if (it.moving || (it.roll !== undefined && it.roll < 1)) return true; return this.gone.length > 0; }
  clear() { for (const it of [...this.items.values(), ...this.gone]) this.kill(it); this.items.clear(); this.gone = []; }

  update(dt: number, sp: Space): void {
    this.time += dt; const cs = this.cards, ch = this.chips; let nc = 0, nk = 0; cs.uniforms.uTime.value = this.time;
    const all: Item[] = [...this.items.values(), ...this.gone]; const M = m1, sc = new THREE.Vector3(); const keep: Item[] = [];
    for (const it of all) {
      const p = it.p; if (p.t === 'zone') continue; const flat = p.t === 'card'; const T = resolve(p.at, sp, this.tgt, flat); let k = 1, arcY = 0;
      const di = this.drag ? this.drag.keys.indexOf(p.k) : -1;
      if (di >= 0 && this.drag) { const d = this.drag; resolve({ on: 'screen', x: d.x + di * d.h * .17, y: d.y + di * d.h * .02, h: d.h, z: 30 + di, rot: 2 + di * 2, lean: -8 }, sp, T, flat); const f = 1 - Math.exp(-dt * 26); it.cur.p.lerp(T.p, f); it.cur.q.slerp(T.q, f); it.cur.s += (T.s - it.cur.s) * f; it.moving = false; this.copy(it.a, it.cur); }
      else {
        if (it.moving) {
          if (it.delay > 0) { it.delay -= dt; k = 0; } else { it.t += dt; k = Math.min(1, it.t / Math.max(.001, it.dur)); }
          if (k >= 1) { it.moving = false; it.fromScale = 1; it.path = undefined; if (it.dead) { this.kill(it); this.onLand?.(p); continue; } this.onLand?.(p); }
        }
        if (it.path && it.moving) { // hop square by square
          const pts = it.path; const f = Math.min(pts.length - 1e-4, k * pts.length); const i = Math.floor(f), u = f - i; const a = i ? v1.copy(pts[i - 1]).applyMatrix4(sp.top.matrixWorld) : v1.copy(it.a.p); const b = v2.copy(pts[i]).applyMatrix4(sp.top.matrixWorld); it.cur.p.lerpVectors(a, b, inOut(u)); it.cur.p.y += Math.sin(u * Math.PI) * .075; it.cur.q.copy(T.q); it.cur.s = T.s;
        } else if (it.moving) {
          const e = it.arc ? inOut(k) * .35 + easeOut(k) * .65 : easeOut(k); it.cur.p.lerpVectors(it.a.p, T.p, e); arcY = Math.sin(Math.PI * Math.min(1, e)) * it.arc * Math.min(1.2, it.a.p.distanceTo(T.p) * .9 + .15); it.cur.p.y += arcY; it.cur.q.slerpQuaternions(it.a.q, T.q, Math.min(1, e * 1.12)); it.cur.s = it.a.s + (T.s - it.a.s) * e; if (it.fromScale === 0) it.cur.s = T.s * (.6 + .4 * e); it.cur.b = T.b + Math.sin(Math.PI * k) * (it.arc ? .045 : 0);
          if (it.dead) it.cur.s *= 1 - Math.pow(k, 6);
        } else { it.cur.p.copy(T.p); it.cur.q.copy(T.q); it.cur.s = T.s; it.cur.b = T.b; }
      }
      const c = it.cur;
      if (p.t === 'card') {
        if (nc >= MAX) continue; const hot = this.hover === p.k && p.at.on === 'screen' ? 1 : 0; it.hotK += (hot - it.hotK) * (1 - Math.exp(-dt * 16));
        if (it.hotK > .003) { v1.set(0, CARD_H * .085 * it.hotK * c.s, .012 * it.hotK).applyQuaternion(c.q); c.p.add(v1); }
        cs.mesh.setMatrixAt(nc, M.compose(c.p, c.q, sc.setScalar(c.s))); const cell = p.c < 0 ? CELL_BACK + 1 : p.c; const fade = it.fromScale === 0 && it.moving ? 0 : 0; void fade;
        cs.a.setXYZW(nc, cell, c.b, p.dim ?? 0, p.glow ?? 0); this.col.set(p.gc ?? '#ffc95c'); cs.b.setXYZW(nc, this.col.r, this.col.g, this.col.b, p.at.on === 'screen' || di >= 0 ? .80 : p.at.on === 'seat' ? .06 : .26); cs.c.setXYZW(nc, it.moving && it.arc ? 0 : p.cover ?? 0, p.slant ?? 0, 0, 0); nc++;
        if (it.hotK > .003 && !it.moving) c.p.sub(v1.set(0, CARD_H * .085 * it.hotK * c.s, .012 * it.hotK).applyQuaternion(c.q));
      } else if (p.t === 'chips') {
        it.chips ??= chipBreak(p.amount, p.max ?? 8); const up = v1.set(0, 1, 0).applyQuaternion(c.q).multiplyScalar(CHIP_H * c.s);
        it.chips.forEach((ty, i) => { if (nk >= ChipSet.MAX) return; const j = Math.sin(i * 91.7 + it.order) * .0035; const drop = it.moving && it.arc ? Math.max(0, Math.sin(Math.PI * k)) * i * .012 : 0; v2.copy(c.p).addScaledVector(up, i).add(sc.set(j, drop, Math.cos(i * 47.3) * .0035)); q1.setFromAxisAngle(Y, i * 1.3 + it.order).premultiply(c.q); ch.mesh.setMatrixAt(nk, M.compose(v2, q1, sc.setScalar(c.s))); ch.a.setXY(nk, ty, p.dim ?? 0); nk++; });
      } else if (it.obj) {
        const o = it.obj; o.position.copy(c.p); o.quaternion.copy(c.q); let s = c.s;
        if (p.t === 'pawn') { it.lift += ((p.hot ? 1 : 0) - it.lift) * (1 - Math.exp(-dt * 9)); const b = it.lift * (.018 + .018 * Math.abs(Math.sin(this.time * 4.4 + it.order))); o.position.y += b; if (it.path && it.moving) o.rotateY(k * 3); const m = o.userData.lac as THREE.MeshStandardMaterial; m.emissive.copy(m.color).multiplyScalar(it.lift * (.25 + .2 * Math.sin(this.time * 5))); s *= 1 + it.lift * .08; }
        if (p.t === 'die') {
          s *= .15; const fin = dieTurn(p.n); if (it.roll !== undefined && it.roll < 1) { it.roll = Math.min(1, it.roll + dt / .82); const x = 1 - it.roll; const b = Math.abs(Math.cos(it.roll * Math.PI * 2.5)) * x * .34; o.position.y += b; v1.copy(it.spin!).multiplyScalar(x * x * 1.6); q1.setFromEuler(new THREE.Euler(v1.x, v1.y, v1.z)); o.quaternion.multiply(q1).multiply(fin); v2.set(.22 * x, 0, .12 * x); o.position.add(v2); } else o.quaternion.multiply(fin);
          it.lift += ((p.hot ? 1 : 0) - it.lift) * (1 - Math.exp(-dt * 9)); o.position.y += .075 * c.s + it.lift * (.02 + .016 * Math.sin(this.time * 4.2)); if (it.lift > .01) o.rotateOnWorldAxis(Y, Math.sin(this.time * 2.1) * .16 * it.lift);
        }
        if (p.t === 'btn') { o.position.y += .009; }
        if (p.t === 'mark' && p.way) { o.position.y += .003; const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial; this.col.set(p.color); m.color.lerp(this.col, 1 - Math.exp(-dt * 5)); it.lift += (p.way - it.lift) * (1 - Math.exp(-dt * 4)); it.hotK += dt * it.lift * .32; o.rotateY(-it.hotK); o.scale.x *= it.lift < 0 ? -1 : 1; m.opacity = .30 + .70 * Math.abs(it.lift); o.scale.set(s * (it.lift < 0 ? -1 : 1), s, s); continue; }
        if (p.t === 'mark') { o.position.y += .004; const w = .5 + .5 * Math.sin(this.time * 5 + it.order); s *= 1 + (p.hot ? .16 : .06) * w; ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (p.hot ? .95 : .62) + .2 * w; }
        o.scale.setScalar(s);
      }
      if (it.dead) keep.push(it);
    }
    this.gone = keep; cs.mesh.count = nc; ch.mesh.count = nk; for (const a of [cs.mesh.instanceMatrix, cs.a, cs.b, cs.c]) a.needsUpdate = true; if (nk) { ch.mesh.instanceMatrix.needsUpdate = true; ch.a.needsUpdate = true; } this.n = nc;
  }
  get count() { return this.n; }
  poseOf(k: string): Pose | null { return this.items.get(k)?.cur ?? null; }

  /** nearest thing under the pointer that can be tapped or dragged */
  /** everything a tap would act on now */
  tappable(): (Piece & { tap: () => void })[] { return [...this.items.values()].map((i) => i.p).filter((p) => p.tap && !((p as CardP).dim)) as (Piece & { tap: () => void })[]; }
  pick(ray: THREE.Ray, sp: Space, touch: boolean, filter?: (p: Piece) => boolean): Piece | null {
    let best: Piece | null = null, bt = 1e9; const inv = new THREE.Matrix4(), r = new THREE.Ray(), T = pose();
    for (const it of this.items.values()) {
      const p = it.p; if (filter ? !filter(p) : !p.tap && !p.drag) continue; let t = 1e9;
      if (p.t === 'card') { inv.compose(it.cur.p, it.cur.q, v1.setScalar(it.cur.s)).invert(); r.copy(ray).applyMatrix4(inv); if (Math.abs(r.direction.z) < 1e-6) continue; const u = -r.origin.z / r.direction.z; if (u < 0) continue; const x = r.origin.x + r.direction.x * u, y = r.origin.y + r.direction.y * u; const pad = (p.pad ?? 0) + (touch ? .012 : 0) + (p.at.on === 'screen' ? .03 : 0); if (Math.abs(x) > CARD_W / 2 + pad || y > CARD_H / 2 + pad || y < -CARD_H / 2 - pad - (p.at.on === 'screen' ? .2 : 0)) continue; v1.set(x, y, 0).applyMatrix4(inv.invert()); t = v1.distanceTo(ray.origin) + (Math.abs(x) > CARD_W / 2 || y > CARD_H / 2 ? .02 : 0); }
      else if (p.t === 'zone') { resolve(p.at, sp, T, false); if (p.at.on === 'screen') { const c = sp.camera; v1.copy(ray.direction).applyQuaternion(q1.copy(c.getWorldQuaternion(q2)).invert()); const h = Math.tan(c.fov * RAD / 2) * -v1.z; const x = (v1.x / (h * c.aspect) + 1) / 2 * sp.W, y = (1 - v1.y / h - shiftY(c)) / 2 * sp.H; if (Math.abs(x - p.at.x) > p.w / 2 || Math.abs(y - p.at.y) > p.d / 2) continue; t = 1.6; } else { inv.compose(T.p, T.q, v1.setScalar(1)).invert(); r.copy(ray).applyMatrix4(inv); const u = -r.origin.y / r.direction.y; if (!(u > 0)) continue; const x = r.origin.x + r.direction.x * u, z = r.origin.z + r.direction.z * u; if (Math.abs(x) > p.w / 2 || Math.abs(z) > p.d / 2) continue; t = u + .05; } }
      else { v1.copy(it.cur.p); v1.y += p.t === 'pawn' ? .08 : .05; const rad = p.t === 'pawn' ? .085 * it.cur.s + (touch ? .02 : 0) : .13; const d = ray.distanceToPoint(v1); if (d > rad) continue; t = v1.distanceTo(ray.origin) - .2 + d; }
      if (t < bt) { bt = t; best = p; }
    }
    return best;
  }
}
