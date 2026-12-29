/** Pool of short-lived glows drawn by glowMaterial: fire, blasts and flashes brighten what is around them without adding lights to the scene. */
import * as THREE from 'three';
import type { Game } from '../core/types';
const CAP = 12, C = new THREE.Color();
interface Glow { x: number; y: number; z: number; r: number; g: number; b: number; R: number; k: number; t: number; life: number; held: boolean; seed: number }
export class Glows {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; private list: Glow[] = Array.from({ length: CAP }, () => ({ x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, R: 0, k: 0, t: 1, life: 0, held: false, seed: Math.random() * 9 })); private at = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); private col = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); n = 0;
  constructor(private g: Game, m: THREE.Material) { const s = new THREE.IcosahedronGeometry(1, 1), q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', s.getAttribute('position')); q.setAttribute('glowAt', this.at.setUsage(THREE.DynamicDrawUsage)); q.setAttribute('glowCol', this.col.setUsage(THREE.DynamicDrawUsage)); q.instanceCount = 0; this.mesh = new THREE.Mesh(q, m); this.mesh.frustumCulled = false; this.mesh.visible = false; }
  private slot(): Glow { let best = this.list[0], w = 1e9; for (const g of this.list) { if (g.t >= g.life && !g.held) return g; const left = g.held ? 1e6 : (g.life - g.t) * g.R * g.k; if (left < w) { w = left; best = g; } } best.held = false; return best; }
  add(p: THREE.Vector3, color: number, radius: number, strength: number, seconds: number) { const q = this.slot(); C.setHex(color); q.x = p.x; q.y = p.y; q.z = p.z; q.r = C.r; q.g = C.g; q.b = C.b; q.R = radius; q.k = strength; q.t = 0; q.life = seconds; q.held = false; }
  /** A glow that follows a fire until released. */
  hold(p: THREE.Vector3, color: number, radius: number, strength: number) { this.add(p, color, radius, strength, 1); const q = this.slotOf(p); q.held = true; return q; }
  private slotOf(p: THREE.Vector3) { return this.list.find(q => q.t === 0 && q.x === p.x && q.z === p.z) ?? this.list[0]; }
  update(dt: number) {
    let n = 0; const now = this.g.time.now, dark = 1 + this.g.env.night * 11, cam = this.g.camera.position, A = this.at.array as Float32Array, B = this.col.array as Float32Array;
    for (const q of this.list) { if (!q.held) { if (q.t >= q.life) continue; q.t += dt; } if (Math.hypot(q.x - cam.x, q.z - cam.z) > 220) continue; const u = q.held ? 0 : Math.min(1, q.t / q.life), k = q.k * (1 - u) * (1 - u) * (q.held ? .78 + .22 * Math.sin(now * 11 + q.seed) * Math.sin(now * 17.3 + q.seed * 3) : 1) * dark, o = n++ * 4; A[o] = q.x; A[o + 1] = q.y; A[o + 2] = q.z; A[o + 3] = q.R; B[o] = q.r; B[o + 1] = q.g; B[o + 2] = q.b; B[o + 3] = k; }
    this.n = n; this.mesh.visible = n > 0; this.mesh.geometry.instanceCount = n; if (n) this.at.needsUpdate = this.col.needsUpdate = true;
  }
}
export type HeldGlow = ReturnType<Glows['hold']>;
