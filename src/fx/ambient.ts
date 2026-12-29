/** Small life around moving vehicles that nobody asks for: exhaust, leaves lifted by the draught, steam from a hot wet bonnet. */
import * as THREE from 'three';
import type { Game, Vehicle } from '../core/types';
import type { Recipes } from './recipes';
interface Memo { puff: number; leaf: number; last: number }
const P = new THREE.Vector3(), D = new THREE.Vector3(), F = new THREE.Vector3();

export class Ambient {
  private memo = new WeakMap<Vehicle, Memo>(); private trees: Map<number, number> | null = null;
  constructor(private g: Game, private r: Recipes) {}
  private key(x: number, z: number) { return (Math.floor(x / 10) + 512) * 2048 + Math.floor(z / 10) + 512; }
  /** Leaf tile from the kind of tree standing near a point, or -1. */
  private litter(x: number, z: number): number {
    if (!this.trees) { this.trees = new Map(); const t = this.g.map.trees; for (let i = 0; i < t.count; i++) { const leaf = t.type[i] === 1 ? 5 : t.type[i] === 3 ? 2 : t.type[i] === 2 ? 0 : t.type[i] >= 4 ? -1 : 4; if (leaf >= 0) for (const [a, b] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6]]) this.trees.set(this.key(t.x[i] + a, t.z[i] + b), leaf); } } return this.trees.get(this.key(x, z)) ?? -1;
  }
  update(dt: number) {
    const { g, r } = this, f = g.focus; for (const v of g.vehicles.all) {
      const dx = v.pos.x - f.x, dz = v.pos.z - f.z, d2 = dx * dx + dz * dz; if (d2 > 6400) continue; const sp = Math.hypot(v.vel.x, v.vel.z), driven = !!v.driver || v.throttle > .02; if (!driven && sp < 3) continue; let m = this.memo.get(v); if (!m) this.memo.set(v, (m = { puff: 0, leaf: 0, last: 0 })); const [l, , w] = v.spec.size, tags = v.spec.tags;
      // exhaust: thin, easiest to see when the car pulls away, on cold mornings and in the rain
      if ((tags.includes('petrol') || tags.includes('diesel')) && !v.wrecked && d2 < 2500 && sp < 16) { const heavy = tags.includes('diesel') ? 2 : 1, cold = 1 + g.env.night * .8 + g.env.wet * .6; if ((m.puff -= dt * (1.2 + v.throttle * 9 * heavy)) <= 0) { m.puff = .5; P.set(-l / 2 - .06, .3, w * .3).applyQuaternion(v.object.quaternion).add(v.object.position); F.set(-1, .12, 0).applyQuaternion(v.object.quaternion).multiplyScalar(1 + v.throttle * 1.5).addScaledVector(v.vel, .55); r.exhaust(P, F, (.05 + v.throttle * .07 * heavy) * cold, heavy > 1 ? .3 : .55, .6 + v.throttle * .5 * heavy); } }
      if (sp > 6 && v.grounded && w > .8) { m.leaf += sp * dt * .16; if (m.leaf > 1) { m.leaf = 0; const side = Math.random() < .5 ? -1 : 1; P.set(-l * .45, .06, side * w * .45).applyQuaternion(v.object.quaternion).add(v.object.position); const leaf = this.litter(P.x, P.z), s = leaf < 0 ? g.ground.surfaceAt(P.x, P.z) : 'asphalt', tile = leaf >= 0 ? leaf : s === 'grass' ? 5 : -1; if (tile >= 0) { D.copy(v.vel).multiplyScalar(.32); r.emit('leaves', P, D, leaf >= 0 ? 3 : 1, Math.min(1.1, .5 + sp / 40), tile, false); } } }
    }
  }
}
