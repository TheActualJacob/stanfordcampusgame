/** Stunt bookkeeping for driven vehicles: airtime, drifts and near misses, with thresholds that ignore ordinary driving. */
import type { Game, Vehicle } from '../core/types';
import type { VehicleImpl } from './vehicle';
export const AIR = { seconds: .7, metres: 6 }, DRIFT = { angle: .21, speed: 7, seconds: .8, grace: .45 }, NEAR = { speed: 11, closing: 8, gap: .95, clear: 2.6, cooldown: 4 };

export class Score {
  private air = 0; private ax = 0; private az = 0; private drift = 0; private driftT = 0; private quiet = 0; private near = new Map<Vehicle, number>(); private crashT = 9;
  constructor(private g: Game, private v: VehicleImpl) {}
  reset() { this.air = this.drift = this.driftT = this.quiet = 0; this.near.clear(); }
  crash() { this.crashT = 0; this.drift = this.driftT = 0; this.near.clear(); }
  step(dt: number) {
    const v = this.v; this.crashT += dt; if (!v.driver || v.remote) { if (this.air || this.driftT) this.reset(); return; }
    const air = v.airTime; if (air > 0) { if (!this.air) { this.ax = v.pos.x; this.az = v.pos.z; } this.air = air; } else if (this.air) { const d = Math.hypot(v.pos.x - this.ax, v.pos.z - this.az); if (this.air >= AIR.seconds && d >= AIR.metres && !v.fallen) this.g.events.emit('airtime', { vehicle: v, seconds: this.air, distance: d }); this.air = 0; }
    const sp = v.vel.length(), beta = Math.abs(Math.atan2(v.sideSpeed, Math.abs(v.speed))); if (v.grounded && sp > DRIFT.speed && beta > DRIFT.angle && v.speed > 0) { this.driftT += dt; this.drift += beta * sp * 10 * dt; this.quiet = 0; } else if (this.driftT && (this.quiet += dt) > DRIFT.grace) { if (this.driftT >= DRIFT.seconds && this.crashT > this.driftT) this.g.events.emit('drift', { vehicle: v, score: Math.round(this.drift) }); this.drift = this.driftT = this.quiet = 0; }
    if (v.driver.kind === 'player' && (sp > NEAR.speed || this.near.size)) this.nearMisses(sp);
  }
  private nearMisses(sp: number) {
    const v = this.v, now = this.g.time.now; for (const [o, t] of this.near) if (t < now) this.near.delete(o);
    for (const o of this.g.vehicles.all) { if (o === v || o.pos.distanceToSquared(v.pos) > 200) continue; const seen = this.near.get(o), gap = v.gapTo(o); if (gap < NEAR.gap && sp > NEAR.speed && seen === undefined && this.crashT > .8) { const rx = v.vel.x - o.vel.x, rz = v.vel.z - o.vel.z; if (Math.hypot(rx, rz) > NEAR.closing) this.near.set(o, now + 1.5); } // armed: must come clear without touching
      else if (seen !== undefined && seen < now + 1.5 && gap > NEAR.clear) { if (this.crashT > .8) this.g.events.emit('nearMiss', { vehicle: v }); this.near.set(o, now + NEAR.cooldown + 1.5); } }
  }
}
