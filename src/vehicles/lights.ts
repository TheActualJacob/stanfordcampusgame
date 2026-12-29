/** Which lamps are lit this frame. Pure state: the model draws it, audio and AI may read it from `vehicle.lights`. */
import type { VehicleImpl } from './vehicle';
export class Lighting {
  private turn = 0; private turnT = 0; private clock = 0;
  constructor(private v: VehicleImpl) { this.clock = (v.id * .37) % 1; }
  update(dt: number, night: number, wet: number) {
    const v = this.v, L = v.lights, c = v.controls, p = v.parts; this.clock += dt; const live = v.driver !== null || v.busy || v.remote, dead = v.wrecked, sp = v.speed;
    L.head = !dead && (v.headlights === 'on' || (v.headlights === 'auto' && live && (night > .3 || wet > .55))) && !(p.lamps.fl && p.lamps.fr);
    L.reverse = !dead && live && v.gear < 0 && sp < .2 && v.throttle > 0; L.brake = !dead && live && (v.braking || c.handbrake);
    let side: number = 0; const hazard = v.indicator === 'hazard' || (v.alarm > 0) || (!dead && v.health < .22 && Math.abs(sp) < 1 && live);
    if (v.indicator === 'left') side = -1; else if (v.indicator === 'right') side = 1; else if (v.indicator === 'auto') { // sustained steering at town speed
      const s = live && Math.abs(sp) < 13 && Math.abs(c.steer) > .3 ? Math.sign(c.steer) : 0; if (s && s === this.turn) this.turnT = Math.min(1.1, this.turnT + dt); else if (this.turnT > 0) this.turnT -= dt; else this.turn = s; if (this.turnT > .35) side = this.turn; }
    const on = this.clock % .72 < .4; L.left = !dead && on && (hazard || side < 0); L.right = !dead && on && (hazard || side > 0); L.siren = v.siren && !dead ? (this.clock % .5 < .25 ? 1 : 2) : 0;
    if (v.alarm > 0) { v.alarm = Math.max(0, v.alarm - dt); c.horn = v.alarm > 0 && !v.driver && this.clock % .8 < .4; }
  }
}
