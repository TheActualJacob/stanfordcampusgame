/** Small solid things: tumbling debris (simulated here, a few bounces) and blobs that stick to surfaces or moving vehicles. */
import * as THREE from 'three';
import type { Game } from '../core/types';
import type { StickKind } from './contract';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), dq = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), C = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), inv = new THREE.Matrix4();
/** Rough lump with shared vertices moved together, so the mesh stays closed. */
function lump(detail: number, jitter: number, seed: number, flatShade: boolean) { let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail); const p = g.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const h = Math.sin(v.x * 12.9 + seed) * 43.7 + Math.sin(v.y * 78.2 + v.z * 37.7 + seed) * 23.1, r = h - Math.floor(h); v.multiplyScalar(1 + (r - .5) * jitter); p.setXYZ(i, v.x, v.y, v.z); } if (flatShade) g.computeVertexNormals(); else { const n = g.getAttribute('normal') as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); } } return g; }

const CAP = 140;
export class Debris {
  readonly mesh: THREE.InstancedMesh; private p = new Float32Array(CAP * 3); private v = new Float32Array(CAP * 3); private w = new Float32Array(CAP * 3); private q = new Float32Array(CAP * 4); private s = new Float32Array(CAP * 3); private t = new Float32Array(CAP); private floor = new Float32Array(CAP); private next = 0; n = 0;
  constructor(private g: Game) { const m = new THREE.MeshStandardMaterial({ roughness: .55, metalness: .15 }); m.name = 'fx:debris'; this.mesh = new THREE.InstancedMesh(lump(0, .9, 3, true), m, CAP); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < CAP; i++) { this.mesh.setMatrixAt(i, ZERO); this.mesh.setColorAt(i, C.set(0xffffff)); } this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false; }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, r: number, g: number, b: number, floor: number, flat = .4) {
    const i = this.next, o = i * 3; this.next = (i + 1) % CAP; this.p[o] = x; this.p[o + 1] = y; this.p[o + 2] = z; this.v[o] = vx; this.v[o + 1] = vy; this.v[o + 2] = vz; for (let k = 0; k < 3; k++) this.w[o + k] = (Math.random() - .5) * 26; this.q.set([0, 0, 0, 1], i * 4); this.s[o] = size * (.6 + Math.random()); this.s[o + 1] = size * flat * (.4 + Math.random()); this.s[o + 2] = size * (.5 + Math.random() * .7); this.t[i] = 7 + Math.random() * 5; this.floor[i] = floor; this.mesh.setColorAt(i, C.setRGB(r, g, b)); this.mesh.instanceColor!.needsUpdate = true;
  }
  update(dt: number) {
    let live = 0; for (let i = 0; i < CAP; i++) {
      if (this.t[i] <= 0) continue; const o = i * 3, t = (this.t[i] -= dt); if (t <= 0) { this.mesh.setMatrixAt(i, ZERO); this.mesh.instanceMatrix.needsUpdate = true; continue; } live++; const still = Math.abs(this.v[o]) + Math.abs(this.v[o + 1]) + Math.abs(this.v[o + 2]) < .05; if (still && t > .5) continue; const r = this.s[o + 1];
      if (!still) { this.v[o + 1] -= 9.8 * dt; const k = Math.exp(-.25 * dt); this.v[o] *= k; this.v[o + 2] *= k; for (let q = 0; q < 3; q++) this.p[o + q] += this.v[o + q] * dt; const f = this.floor[i] + r * .8; if (this.p[o + 1] < f) { this.p[o + 1] = f; const hit = -this.v[o + 1]; this.v[o + 1] = hit > .9 ? hit * .34 : 0; this.v[o] *= .62; this.v[o + 2] *= .62; for (let q = 0; q < 3; q++) this.w[o + q] *= hit > .9 ? .7 : .2; if (hit < .9 && Math.hypot(this.v[o], this.v[o + 2]) < .3) this.v[o] = this.v[o + 2] = 0; }
        Q.fromArray(this.q, i * 4); dq.set(this.w[o] * dt * .5, this.w[o + 1] * dt * .5, this.w[o + 2] * dt * .5, 0).multiply(Q); Q.set(Q.x + dq.x, Q.y + dq.y, Q.z + dq.z, Q.w + dq.w).normalize(); Q.toArray(this.q, i * 4); }
      const e = Math.min(1, t * 2); this.mesh.setMatrixAt(i, M.compose(P.fromArray(this.p, o), Q.fromArray(this.q, i * 4), S.set(this.s[o] * e, this.s[o + 1] * e, this.s[o + 2] * e))); this.mesh.instanceMatrix.needsUpdate = true;
    } this.n = live; this.mesh.visible = live > 0;
  }
}

const BLOBS = 170; interface Blob { on: boolean; to: THREE.Object3D | null; m: THREE.Matrix4; size: number; flat: number; born: number; life: number; still: boolean; drip: number }
export class Sticky {
  readonly mesh: THREE.InstancedMesh; private list: Blob[] = Array.from({ length: BLOBS }, () => ({ on: false, to: null, m: new THREE.Matrix4(), size: 1, flat: 1, born: 0, life: 1, still: false, drip: 0 })); private next = 0; private gloss: THREE.InstancedBufferAttribute; n = 0;
  constructor(private now: { value: number }) {
    const geo = lump(1, .22, 9, false); this.gloss = new THREE.InstancedBufferAttribute(new Float32Array(BLOBS), 1); geo.setAttribute('gloss', this.gloss); const m = new THREE.MeshStandardMaterial({ roughness: .85 }); m.name = 'fx:sticky'; m.customProgramCacheKey = () => 'fx:sticky';
    m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float gloss; varying float vGloss; varying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGloss = gloss; vAt = position * 3.1 + instanceMatrix[3].xyz * 7.;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGloss; varying vec3 vAt; float bH(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); } float bub(vec3 p) { vec3 i = floor(p), f = fract(p); float m = 1.; for (int a = -1; a < 2; a++) for (int b = -1; b < 2; b++) for (int c = -1; c < 2; c++) { vec3 g = vec3(float(a), float(b), float(c)); vec3 o = vec3(bH(i + g), bH(i + g + 7.1), bH(i + g + 13.7)); m = min(m, length(g + o - f)); } return m; }')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.9, .14, vGloss);')
        // foam is a mass of bubbles: pits between them, and light leaking through from the far side
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nfloat bb = 0.; if (vGloss < .5) { bb = bub(vAt * 2.6) * .6 + bub(vAt * 6.) * .4; vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition); float hx = dFdx(bb), hy = dFdy(bb); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1); normal = normalize(abs(det) * normal + sign(det) * (hx * r1 + hy * r2) * .035); }')
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nif (vGloss < .5) { reflectedLight.indirectDiffuse *= 1.08 - bb * .45; reflectedLight.directDiffuse *= 1.1 - bb * .4; }'); };
    this.mesh = new THREE.InstancedMesh(geo, m, BLOBS); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < BLOBS; i++) { this.mesh.setMatrixAt(i, ZERO); this.mesh.setColorAt(i, C.set(0xffffff)); } this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
  }
  add(kind: StickKind, pos: THREE.Vector3, normal: THREE.Vector3, size: number, color: number | undefined, life: number, to: THREE.Object3D | null) {
    const i = this.next, b = this.list[i]; this.next = (i + 1) % BLOBS; b.on = true; b.to = to; b.size = size; b.flat = kind === 'foam' ? .62 : .16; b.born = this.now.value; b.life = life; b.still = false; b.drip = kind === 'foam' ? .05 : .12; Q.setFromUnitVectors(Z, S.copy(normal).normalize()); dq.setFromAxisAngle(Z, Math.random() * 6.28); b.m.compose(pos, Q.multiply(dq), S.set(1, 1, 1)); if (to) { to.updateWorldMatrix(true, false); b.m.premultiply(inv.copy(to.matrixWorld).invert()); }
    this.mesh.setColorAt(i, kind === 'foam' ? C.setHex(color ?? 0xf1f2ee) : C.setHex(color ?? 0x9fb6bf)); this.mesh.instanceColor!.needsUpdate = true; this.gloss.setX(i, kind === 'foam' ? 0 : 1); this.gloss.needsUpdate = true;
  }
  /** Wash everything off an object (repair, removal). */
  shed(o: THREE.Object3D) { for (const b of this.list) if (b.on && b.to === o) { b.life = Math.min(b.life, this.now.value - b.born + .4); b.still = false; } }
  update() {
    let live = 0; const now = this.now.value; for (let i = 0; i < BLOBS; i++) {
      const b = this.list[i]; if (!b.on) continue; const t = now - b.born, left = b.life - t; if (left <= 0 || (b.to && !b.to.parent)) { b.on = false; b.to = null; this.mesh.setMatrixAt(i, ZERO); this.mesh.instanceMatrix.needsUpdate = true; continue; } live++; if (!b.to && t > .5 && left > 3) { if (b.still) continue; b.still = true; } else b.still = false;
      const pop = t < .3 ? .35 + .65 * Math.sin(Math.min(1, t / .22) * 1.57) + .12 * Math.sin(t / .3 * 3.14) : 1, e = pop * Math.min(1, left / 3), k = b.size * (.4 + .6 * e); M.copy(b.m); if (b.to) M.premultiply(b.to.matrixWorld); M.scale(S.set(k, k, b.size * b.flat * e)); this.mesh.setMatrixAt(i, M); this.mesh.instanceMatrix.needsUpdate = true;
    } this.n = live; this.mesh.visible = live > 0;
  }
}
