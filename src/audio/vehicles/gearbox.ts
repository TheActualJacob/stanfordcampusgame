/** Turns whatever the vehicle system reports into believable revs. Uses its rpm and gear when they mean something, otherwise simulates an automatic gearbox from speed. */
import type { VehicleClass } from '../../core/types';

const GEARS: Partial<Record<VehicleClass, number>> = { compact: 5, sedan: 6, sports: 6, suv: 6, pickup: 5, van: 5, truck: 7, bus: 5, police: 6, fire: 6, motorcycle: 6 };
export interface GearInput { speed: number; rpm: number; gear: number; throttle: number; topSpeed: number; cls: VehicleClass; remote: boolean }
export class Gearbox {
  rpm = 0; load = 0; gear = 1; /** true for one update after a gear change */ shifted = false; private cut = 0; private trusted = false; private lastGear = -99;
  /** Top speed of a gear as a share of vehicle top speed. */
  static ratio(g: number, n: number) { return Math.pow(g / n, 1.25); }
  update(i: GearInput, dt: number) {
    this.shifted = false; const n = GEARS[i.cls] ?? 1, v = Math.abs(i.speed); if (i.gear > 1 || (v > 2 && Math.abs(i.rpm - v / Math.max(4, i.topSpeed)) > .15)) this.trusted = true; if (i.remote) this.trusted = false;
    let target: number, load = Math.min(1, Math.abs(i.throttle));
    if (i.remote && !load && v > 2) load = .35; // throttle is not always replicated
    if (this.trusted) { target = i.rpm; if (i.gear !== this.lastGear) { if (this.lastGear !== -99 && i.gear > 0 && this.lastGear > 0) { this.shifted = true; this.cut = .14; } this.lastGear = i.gear; } this.gear = i.gear; }
    else {
      const top = Math.max(4, i.topSpeed), frac = v / top, at = (g: number) => frac / Gearbox.ratio(g, n); let g = Math.min(n, Math.max(1, this.gear)); const up = .5 + .42 * load, down = .24 + .2 * load;
      if (g < n && at(g) > up) g++; else if (g > 1 && at(g) < down && at(g - 1) < up - .06) g--; if (g !== this.gear && this.cut <= 0) { this.gear = g; this.shifted = true; this.cut = .22; }
      target = Math.min(1, at(this.gear)); if (v < 3 && load > .1) target = Math.max(target, .22 * load); // clutch slip off the line
    }
    if (this.cut > 0) { this.cut -= dt; load *= .25; }
    const k = 1 - Math.exp(-dt * 14); this.rpm += (Math.max(0, Math.min(1.02, target)) - this.rpm) * k; this.load += (load - this.load) * (1 - Math.exp(-dt * 11));
  }
}
