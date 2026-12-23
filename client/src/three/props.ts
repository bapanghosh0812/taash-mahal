import * as THREE from 'three';
import { LUDO } from './ludoart';

/** Chips, dice and pawns. */
export const CHIP_R = .060, CHIP_H = .0165;
export const CHIPS = [ // ring colour, inlay, face
  { v: 1, a: '#efe6d2', b: '#a53a2c', t: '1' }, { v: 5, a: '#c23a2b', b: '#f4e6c4', t: '5' }, { v: 25, a: '#1f7a4c', b: '#f4e6c4', t: '25' }, { v: 100, a: '#1e2f6e', b: '#e9bc5a', t: '100' }, { v: 500, a: '#7a2358', b: '#f2c869', t: '500' }, { v: 1000, a: '#e0951f', b: '#5a1712', t: '1K' }, { v: 5000, a: '#1b1613', b: '#e9bc5a', t: '5K' }, { v: 25000, a: '#0e7a80', b: '#fbe3a4', t: '25K' }, { v: 100000, a: '#d9a63c', b: '#7c1420', t: '1L' },
];
export function chipBreak(amount: number, max = 9): number[] { const out: number[] = []; let left = Math.round(amount); for (let i = CHIPS.length - 1; i >= 0 && out.length < max; i--) while (left >= CHIPS[i].v && out.length < max) { out.push(i); left -= CHIPS[i].v; } return out; }

export class ChipSet {
  readonly mesh: THREE.InstancedMesh; readonly a: THREE.InstancedBufferAttribute; static MAX = 260;
  constructor() {
    const pts = [[0, 0], [.90, 0], [1, .12], [1, .88], [.90, 1], [.70, 1], [.68, .93], [0, .93]].map(([x, y]) => new THREE.Vector2(x * CHIP_R, y * CHIP_H)); const g = new THREE.LatheGeometry(pts, 28); const p = g.getAttribute('position');
    const part = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)) / CHIP_R; part.set([p.getX(i) / CHIP_R, p.getZ(i) / CHIP_R, p.getY(i) / CHIP_H > .9 && r < .95 ? 1 : 0], i * 3); } g.setAttribute('pt', new THREE.BufferAttribute(part, 3));
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(ChipSet.MAX * 2), 2); this.a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iC', this.a);
    // faces
    const N = CHIPS.length, S = 128; const cv = document.createElement('canvas'); cv.width = S * N; cv.height = S; const c = cv.getContext('2d')!; CHIPS.forEach((h, i) => { const x = i * S + S / 2, y = S / 2; c.fillStyle = h.a; c.fillRect(i * S, 0, S, S); c.fillStyle = h.b; for (let q = 0; q < 8; q++) { c.save(); c.translate(x, y); c.rotate(q / 8 * Math.PI * 2); c.fillRect(-S * .055, -S * .5, S * .11, S * .15); c.restore(); } c.strokeStyle = h.b; c.lineWidth = S * .02; c.beginPath(); c.arc(x, y, S * .345, 0, 7); c.stroke(); c.fillStyle = h.b; c.beginPath(); c.arc(x, y, S * .30, 0, 7); c.fill(); c.fillStyle = h.a; c.font = `${h.t.length > 2 ? S * .24 : S * .32}px "Rozha One",serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(h.t, x, y + S * .02); });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4;
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: .38, metalness: 0 });
    m.onBeforeCompile = (s) => {
      s.vertexShader = `attribute vec3 pt;attribute vec2 iC;varying vec3 vPt;varying float vK;varying float vDim;\n` + s.vertexShader.replace('#include <uv_vertex>', `vPt=pt;vK=iC.x;vDim=iC.y;vMapUv=vec2(0.);`);
      s.fragmentShader = `varying vec3 vPt;varying float vK;varying float vDim;\n` + s.fragmentShader.replace('#include <map_fragment>', `vec2 q=vPt.xy;if(vPt.z<.5)q=normalize(vPt.xy)*.97;vec4 tx=texture2D(map,vec2((vK+.5+q.x*.498)/${N}.,.5+q.y*.498));diffuseColor.rgb*=tx.rgb*(1.-vDim*.5);`);
    };
    this.mesh = new THREE.InstancedMesh(g, m, ChipSet.MAX); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
}

/** rounded cube with drilled pips; +y is the side facing up for the identity turn (1) */
const PIP: Record<number, [number, number][]> = { 1: [[0, 0]], 2: [[-.5, -.5], [.5, .5]], 3: [[-.55, -.55], [0, 0], [.55, .55]], 4: [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]], 5: [[-.55, -.55], [.55, -.55], [-.55, .55], [.55, .55], [0, 0]], 6: [[-.5, -.6], [-.5, 0], [-.5, .6], [.5, -.6], [.5, 0], [.5, .6]] };
export function dieTurn(n: number): THREE.Quaternion { const e = new THREE.Euler(); if (n === 6) e.set(Math.PI, 0, 0); else if (n === 2) e.set(-Math.PI / 2, 0, 0); else if (n === 5) e.set(Math.PI / 2, 0, 0); else if (n === 3) e.set(0, 0, Math.PI / 2); else if (n === 4) e.set(0, 0, -Math.PI / 2); return new THREE.Quaternion().setFromEuler(e); }
export function makeDie(size = .15): THREE.Mesh {
  const S = 128; const cv = document.createElement('canvas'); cv.width = S * 6; cv.height = S; const c = cv.getContext('2d')!;
  for (let f = 0; f < 6; f++) { const n = f + 1; c.fillStyle = '#f6ecd6'; c.fillRect(f * S, 0, S, S); for (const [x, y] of PIP[n]) { const px = f * S + S / 2 + x * S * .42, py = S / 2 + y * S * .42, r = n === 1 ? S * .13 : S * .085; const g = c.createRadialGradient(px, py - r * .3, r * .1, px, py, r); const col = n === 1 ? ['#7c1412', '#c8352b'] : ['#0e0a08', '#3a241a']; g.addColorStop(0, col[0]); g.addColorStop(1, col[1]); c.fillStyle = g; c.beginPath(); c.arc(px, py, r, 0, 7); c.fill(); } }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const g = new THREE.BoxGeometry(1, 1, 1, 7, 7, 7); const p = g.getAttribute('position'), uv = g.getAttribute('uv'), nn = g.getAttribute('normal'); const R = .20;
  // sides in BoxGeometry order: +x -x +y -y +z -z
  const face = [3, 4, 1, 6, 2, 5]; const per = 64; const v = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); q.set(THREE.MathUtils.clamp(v.x, -.5 + R, .5 - R), THREE.MathUtils.clamp(v.y, -.5 + R, .5 - R), THREE.MathUtils.clamp(v.z, -.5 + R, .5 - R)); const d = v.clone().sub(q).normalize(); v.copy(q).addScaledVector(d, R); p.setXYZ(i, v.x, v.y, v.z); nn.setXYZ(i, d.x, d.y, d.z); uv.setXY(i, (face[Math.floor(i / per)] - 1 + .01 + uv.getX(i) * .98) / 6, uv.getY(i)); }
  const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: .26, envMapIntensity: 1.1 })); o.scale.setScalar(size); o.castShadow = o.receiveShadow = true; return o;
}

let pawnG: THREE.BufferGeometry[] | null = null;
/** a turned pawn with a turban-like top, in one of the four lac colours */
export function makePawn(seat: number): THREE.Group {
  if (!pawnG) {
    const L = (a: [number, number][], s = 24) => new THREE.LatheGeometry(a.map(([x, y]) => new THREE.Vector2(x, y)), s);
    pawnG = [L([[0, 0], [.056, 0], [.060, .008], [.058, .018], [.046, .026], [.036, .036], [.028, .060], [.022, .086], [.024, .092]]), L([[.024, .090], [.037, .094], [.039, .100], [.035, .106], [.022, .109]]), L([[.020, .108], [.034, .116], [.041, .131], [.039, .146], [.029, .158], [.014, .164], [0, .165]]), L([[0, .160], [.013, .163], [.014, .169], [.008, .176], [0, .181]], 14)];
  }
  const T = LUDO[seat]; const lac = new THREE.MeshStandardMaterial({ color: T.c, roughness: .22, envMapIntensity: 1.15 }); const br = new THREE.MeshStandardMaterial({ color: '#e0ab4c', metalness: .92, roughness: .25, envMapIntensity: 1.3 }); const g = new THREE.Group();
  pawnG.forEach((x, i) => { const o = new THREE.Mesh(x, i % 2 ? br : lac); o.castShadow = true; g.add(o); }); g.userData.lac = lac; return g;
}
/** small brass disc with a D, or a token with any word */
export function makeButton(label: string, r = .062, col = '#e9c06a', ink = '#5a1712'): THREE.Mesh {
  const S = 128; const cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d')!; c.fillStyle = col; c.fillRect(0, 0, S, S); c.strokeStyle = ink; c.lineWidth = 5; c.beginPath(); c.arc(S / 2, S / 2, S * .40, 0, 7); c.stroke(); c.fillStyle = ink; c.font = `${S * .5}px "Rozha One",serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(label, S / 2, S * .53);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const side = new THREE.MeshStandardMaterial({ color: col, metalness: .85, roughness: .3 }); const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .018, 32), [side, new THREE.MeshStandardMaterial({ map: t, metalness: .55, roughness: .35 }), side]); o.castShadow = o.receiveShadow = true; return o;
}

/** a ring of powder petals leaning the way play goes, laid round the played cards */
export function makeWay(r: number): THREE.Mesh {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d')!; c.translate(S / 2, S / 2); const R = S * .485; const rnd = (() => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
  c.fillStyle = '#fff'; for (let i = 0; i < 12; i++) { c.save(); c.rotate(i / 12 * Math.PI * 2); c.beginPath(); c.moveTo(-R * .20, -R * .80); c.quadraticCurveTo(-R * .02, -R * .99, R * .22, -R * .90); c.quadraticCurveTo(R * .06, -R * .84, R * .02, -R * .74); c.quadraticCurveTo(-R * .06, -R * .78, -R * .20, -R * .80); c.fill(); c.beginPath(); c.arc(R * .245, -R * .80, R * .026, 0, 7); c.fill(); c.restore(); }
  c.lineWidth = R * .014; c.strokeStyle = '#fff'; c.beginPath(); c.arc(0, 0, R * .69, 0, 7); c.stroke(); for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; c.beginPath(); c.arc(Math.cos(a) * R * .655, Math.sin(a) * R * .655, R * .010, 0, 7); c.fill(); }
  // powder: grains taken out and thrown about
  c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 5200; i++) { const a = rnd() * 6.283, q = R * (.62 + rnd() * .4); c.globalAlpha = .25 + rnd() * .5; c.fillRect(Math.cos(a) * q, Math.sin(a) * q, 1 + rnd() * 1.6, 1 + rnd() * 1.6); } c.globalCompositeOperation = 'source-over'; for (let i = 0; i < 1500; i++) { const a = rnd() * 6.283, q = R * (.62 + rnd() * .38); c.globalAlpha = .2 + rnd() * .35; c.fillRect(Math.cos(a) * q, Math.sin(a) * q, 1.3, 1.3); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
}
