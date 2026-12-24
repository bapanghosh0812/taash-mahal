import * as THREE from 'three';
import type { GameId } from '../../../shared/src/games/types';
import { ITEM } from '../../../shared/src/cosmetics';
import { loadPack } from './pack';
import { picture } from './loader';
import { paintFelt } from './felt';
import { ludoBoardCanvas } from './ludoart';
import { FRAME } from './frame';

const texs = new Map<string, THREE.Texture>();
/** close-up surfaces that repeat: wool, wood, linen */
export function surf(name: string, color = false): THREE.Texture {
  let t = texs.get(name); if (t) return t; const b = import.meta.env.BASE_URL; const one = document.createElement('canvas'); one.width = one.height = 1; const c = one.getContext('2d')!; c.fillStyle = color ? '#6b3f22' : 'rgb(128,128,128)'; c.fillRect(0, 0, 1, 1); t = new THREE.Texture(one); t.needsUpdate = true; const T = t; void picture(`${b.endsWith('/') ? b : b + '/'}tex/${name}.webp`).then((img) => { T.dispose(); T.image = img; T.needsUpdate = true; }).catch(() => {}); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; texs.set(name, t); return t;
}

/** The table of one game. The cloth colour and the rim follow what the player wears from the shop. */
export class TableModel {
  readonly top = new THREE.Group(); readonly body = new THREE.Group(); private spin = new THREE.Group(); private spinB = new THREE.Group(); outline: [number, number][] = [];
  private rim = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .5, clearcoat: .75, clearcoatRoughness: .16 }); private accent = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .32, envMapIntensity: .9 }); private metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .92, roughness: .27, envMapIntensity: 1.3 }); private leg = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .55, clearcoat: .5, clearcoatRoughness: .2 });
  readonly cloth = new THREE.MeshStandardMaterial({ roughness: .96, metalness: 0 }); private key = ''; private meshes = new Map<string, THREE.Mesh>(); private clothMesh?: THREE.Mesh; private uRim = { value: new THREE.Vector4(1, 1, 1, 0) }; private uWood = { value: surf('teak', true) }; private uWoodN = { value: surf('teak-n') }; private felty = { value: 1 }; game: GameId | null = null;
  constructor(private r: THREE.WebGLRenderer) {
    for (const m of [this.rim, this.leg]) { m.onBeforeCompile = (s) => { s.uniforms.uRim = this.uRim; s.uniforms.tW = this.uWood; s.uniforms.tWN = this.uWoodN;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aw; varying vec2 vAw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAw = aw;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAw; uniform vec4 uRim; uniform sampler2D tW, tWN;' + FRAME)
        .replace('#include <color_fragment>', 'vec3 vc=vColor.rgb;float ao=clamp(max(vc.r,max(vc.g,vc.b))*2.6,0.,1.);if(uRim.w>0.)diffuseColor.rgb*=uRim.rgb*(.35+.65*clamp(max(vc.r,max(vc.g,vc.b))*uRim.w,0.,1.));else diffuseColor.rgb*=texture2D(tW,vAw).rgb*1.25*(.30+.70*ao);')
        .replace('#include <normal_fragment_maps>', 'if(uRim.w<=0.){vec3 q=texture2D(tWN,vAw).rgb*2.-1.;q.xy*=.55;normal=normalize(skFrame(-vViewPosition,normal,vAw)*normalize(q));}')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness;'); }; m.customProgramCacheKey = () => 'lacquer'; }
    this.cloth.onBeforeCompile = (s) => { s.uniforms.tF = { value: surf('felt') }; s.uniforms.uF = this.felty; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tF; uniform float uF; vec3 fN;' + FRAME)
      .replace('#include <map_fragment>', '#include <map_fragment>\nfN=texture2D(tF,vMapUv*11.).rgb;vec3 fB=texture2D(tF,vMapUv*2.3+.37).rgb;diffuseColor.rgb*=mix(1.,(.70+.60*fN.b)*(.88+.24*fB.b),uF);')
      .replace('#include <normal_fragment_maps>', 'if(uF>0.){vec3 q=vec3(fN.xy*2.-1.,0.);q.xy*=.8;q.z=sqrt(max(.1,1.-dot(q.xy,q.xy)));normal=normalize(skFrame(-vViewPosition,normal,vMapUv*11.)*q);}')
      .replace('#include <opaque_fragment>', 'float fz=pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.5);outgoingLight+=uF*fz*.55*(reflectedLight.indirectDiffuse+reflectedLight.directDiffuse*.4);\n#include <opaque_fragment>'); }; this.cloth.customProgramCacheKey = () => 'baize';
  }
  /** long tables stand lengthwise on a phone */
  turnTable(deg: number) { this.spin.rotation.y = this.spinB.rotation.y = deg * Math.PI / 180; this.spinB.visible = this.game !== "solitaire"; if (!this.spin.parent) { this.top.add(this.spin); this.body.add(this.spinB); } }
  async load(game: GameId, table: string, base: string, size = 1024): Promise<void> {
    const it = ITEM[table] ?? ITEM['table.green.teak']; const felt = String(it.p.felt), rim = String(it.p.rim); const key = [game, felt, rim, it.p.special ?? '', size].join('|'); if (key === this.key) return; this.key = key;
    const pk = await loadPack(`${base}${game}.bin`); if (this.key !== key) return;
    if (this.game !== game) {
      this.game = game; for (const m of this.meshes.values()) m.removeFromParent(); this.meshes.clear(); this.outline = pk.meta.outline;
      for (const [n, m, to] of [['rim', this.rim, this.spin], ['inlay', this.metal, this.spin], ['accent', this.accent, this.spin], ['body', this.leg, this.spinB]] as const) { let g = pk.geo.get(n); if (!g) continue; if (n === 'rim' || n === 'body') g = grain(g, this.outline, n === 'body'); const o = new THREE.Mesh(g, m); o.castShadow = n === 'body' || n === 'rim'; o.receiveShadow = true; to.add(o); this.meshes.set(n, o); }
      this.clothMesh?.geometry.dispose(); this.clothMesh?.removeFromParent();
      const sh = new THREE.Shape(this.outline.map(([x, z]) => new THREE.Vector2(x, -z))); const g = new THREE.ShapeGeometry(sh, 1); g.rotateX(-Math.PI / 2); const o = new THREE.Mesh(g, this.cloth); o.receiveShadow = true; o.position.y = -.001; this.spin.add(o); this.clothMesh = o;
    }
    const mx = pk.geo.get('rim')!.getAttribute('color').array as Uint8Array; let mm = 1; for (let i = 0; i < mx.length; i += 4) mm = Math.max(mm, mx[i], mx[i + 1], mx[i + 2]); mm /= 255;
    const C = new THREE.Color(); if (rim === 'teak') this.uRim.value.set(1, 1, 1, 0); else { C.set(rim === 'gold' ? '#4d2015' : '#ece5d8'); this.uRim.value.set(C.r, C.g, C.b, 1 / mm); } this.uWood.value = surf(rim === 'gold' ? 'rosewood' : 'teak', true); this.uWoodN.value = surf(rim === 'gold' ? 'rosewood-n' : 'teak-n'); if (rim === 'gold') this.uRim.value.set(1, 1, 1, 0); this.rim.roughness = rim === 'marble' ? .22 : .5; this.metal.color.set(rim === 'gold' ? '#fff2cc' : '#ffffff');
    let cv: HTMLCanvasElement, span: number; if (game === 'ludo') { cv = ludoBoardCanvas(size, felt); span = 2.2; } else ({ cv, span } = paintFelt({ game, felt, outline: this.outline, special: it.p.special as string, size }));
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, this.r.capabilities.getMaxAnisotropy()); this.cloth.map?.dispose(); this.cloth.map = t; this.cloth.needsUpdate = true; const hard = game === 'rangoli' || game === 'ludo'; this.felty.value = hard ? 0 : 1; this.cloth.roughness = hard ? .5 : .96;
    this.span = span; this.lay();
  }
  private span = 1; private turns = 0;
  /** quarter turns of what is painted on the cloth (the Ludo board: your yard lies at your left hand) */
  turnBoard(k: number) { k = ((k % 4) + 4) % 4; if (k === this.turns) return; this.turns = k; if (this.clothMesh) this.lay(); }
  private lay() {
    const uv = this.clothMesh!.geometry.getAttribute('uv') as THREE.BufferAttribute, p = this.clothMesh!.geometry.getAttribute('position');
    for (let i = 0; i < uv.count; i++) { let a = p.getX(i) / this.span, b = p.getZ(i) / this.span; for (let j = 0; j < this.turns; j++) { const n = -a; a = b; b = n; } uv.setXY(i, a + .5, .5 - b); } uv.needsUpdate = true;
  }
}

/** lays the grain of the wood along the edge of the table: distance round it, and distance across */
function grain(g0: THREE.BufferGeometry, line: [number, number][], legs: boolean): THREE.BufferGeometry {
  const g = g0.index ? g0.toNonIndexed() : g0.clone(); const p = g.getAttribute('position'); const n = line.length, cum = [0]; for (let i = 0; i < n; i++) { const a = line[i], b = line[(i + 1) % n]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const T = cum[n], rep = Math.max(1, Math.round(T / 1.15)), w = new Float32Array(p.count * 2);
  for (let v = 0; v < p.count; v++) {
    const x = p.getX(v), y = p.getY(v), z = p.getZ(v); if (legs) { w[v * 2] = y / .9; w[v * 2 + 1] = Math.atan2(z, x) * .22 + Math.hypot(x, z) * .6; continue; } let bd = 1e9, bs = 0, bo = 0;
    for (let i = 0; i < n; i++) { const a = line[i], b = line[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1e-9; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2)); const ex = x - a[0] - t * dx, ez = z - a[1] - t * dz, d = ex * ex + ez * ez; if (d < bd) { bd = d; bs = cum[i] + t * Math.sqrt(L2); bo = Math.sqrt(d); } }
    w[v * 2] = bs / T * rep; w[v * 2 + 1] = (bo - y * .8) / .52 + .31;
  }
  for (let t = 0; t < p.count; t += 3) { const a = w[t * 2]; for (let k = 1; k < 3; k++) { const d = w[(t + k) * 2] - a; if (d > rep / 2) w[(t + k) * 2] -= rep; else if (d < -rep / 2) w[(t + k) * 2] += rep; } }
  g.setAttribute('aw', new THREE.BufferAttribute(w, 2)); return g;
}
