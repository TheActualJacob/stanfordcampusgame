/** Skid marks, tyre smoke, dust, spray, engine smoke and fire through g.fx. Only for vehicles near the focus. */
import * as THREE from 'three';
import type { FxApi, Game } from '../core/types';
import { SURFACES } from './tyres';
import type { VehicleImpl } from './vehicle';
const P = new THREE.Vector3(), N = new THREE.Vector3(), D = new THREE.Vector3(), RANGE = 150;
type Emitter = ReturnType<FxApi['emitter']>;

export class Effects {
  private smoke: Emitter | null = null; private fire: Emitter | null = null; private puff = 0; private wreckT = 0;
  constructor(private g: Game, private v: VehicleImpl) {}
  /** Per fixed step while awake: skid segments and bursts. */
  step(dt: number, dist: number) {
    if (dist > RANGE) return; const v = this.v, fx = this.g.fx, sp = Math.hypot(v.vel.x, v.vel.z); this.puff -= dt; if (sp < 1.2 && !v.wheels.some(w => w.skid > .3)) return; let burst = this.puff <= 0;
    for (const w of v.wheels) {
      if (!w.onGround) continue; const s = SURFACES[w.surface], k = Math.max(w.slip, w.skid);
      if (k > .22 && s.marks > 0) { P.set(w.px, w.py + .01, w.pz); N.set(w.nx, w.ny, w.nz); fx.skid(w.skidKey, P, N, v.rig.tune.tyre, Math.min(1, k * s.marks * Math.min(1.3, w.load / Math.max(1, w.front ? v.rig.loadF : v.rig.loadR)))); }
      if (!burst) continue; const loose = s.fx === 'dust' || s.fx === 'splash'; if (loose ? sp > 5 || k > .3 : k > .4) { burst = false; this.puff = loose ? .11 : .07; P.set(w.px, w.py + .1, w.pz); D.set(-v.vel.x * .12, .8, -v.vel.z * .12); fx.burst(s.fx!, P, { dir: D, count: 2 + ((k * 3) | 0), scale: loose ? .5 + Math.min(1, sp / 20) : .5 + k * .8 }); }
      else if (this.g.env.wet > .45 && sp > 8 && !w.front) { burst = false; this.puff = .16; P.set(w.px, w.py + .08, w.pz); D.set(-v.vel.x * .15, 1, -v.vel.z * .15); fx.burst('splash', P, { dir: D, count: 2, scale: Math.min(1, sp / 25) * .7 }); }
    }
  }
  /** Per frame: long-lived emitters follow the bonnet. */
  update(dt: number, dist: number) {
    const v = this.v, p = v.parts; this.wreckT = v.wrecked ? this.wreckT + dt : 0; const near = dist < RANGE && !v.removed, smoke = near && p.smoke > .12 && this.wreckT < 40, fire = near && (p.fire || (v.wrecked && p.smoke > 0 && this.wreckT < 14));
    if (!smoke && !fire && !this.smoke && !this.fire) return; P.set(v.spec.size[0] * (v.isTwo ? .1 : .32), v.spec.size[1] * .62, 0).applyQuaternion(v.object.quaternion).add(v.object.position);
    if (smoke) { this.smoke ??= this.g.fx.emitter('smoke', P, { rate: 6, scale: 1, color: 0x3a3a3a }); this.smoke.pos.copy(P); this.smoke.rate = 4 + p.smoke * 14; } else if (this.smoke) { this.smoke.stop(); this.smoke = null; }
    if (fire) { this.fire ??= this.g.fx.emitter('fire', P, { rate: 14, scale: 1 }); this.fire.pos.copy(P); } else if (this.fire) { this.fire.stop(); this.fire = null; }
  }
  stop() { this.smoke?.stop(); this.fire?.stop(); this.smoke = this.fire = null; }
}
