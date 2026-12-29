/** A paraglider and the air it flies in. No drawing and no input here, so it can be tested. Metres, seconds, radians; heading h points to (cos h, 0, sin h). */
import * as THREE from 'three';
import { WING } from './defs';

export interface Sticks { /** -1 left .. 1 right */ turn: number; /** 0..1, both brakes */ brake: number; /** 0..1, speed bar */ bar: number }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), toward = (v: number, to: number, dt: number, tau: number) => v + (to - v) * (1 - Math.exp(-dt / tau));

export class Wing {
  pos = new THREE.Vector3(); h = 0; bank = 0; /** airspeed */ v = WING.trim; /** vertical speed over ground */ vy = 0; vel = new THREE.Vector3(); /** pitch of the canopy ahead (+) of or behind (-) the pilot */ surge = 0; stalled = 0; private deep = 0; private after = 0; /** seconds of full turn: after a while it becomes a spiral, the quick way down */ private wound = 0; t = 0;
  start(p: THREE.Vector3Like, h: number, v = WING.trim) { this.pos.set(p.x, p.y, p.z); this.h = h; this.v = v; this.bank = this.surge = this.vy = this.stalled = this.deep = this.after = this.wound = this.t = 0; this.vel.set(Math.cos(h) * v, 0, Math.sin(h) * v); }
  /** Metres a second it sinks in still air at airspeed v. Least near 8.4 m/s. */ static sink(v: number) { return WING.sink + .021 * (v - 8.4) ** 2; }
  step(dt: number, s: Sticks, air: THREE.Vector3Like) {
    this.t += dt; const was = this.v; if (this.stalled > 0) { // the canopy hangs there like washing: straight down, until the brakes are let go
      this.stalled += dt; this.v = toward(this.v, 2.2, dt, .5); this.vy = toward(this.vy, -WING.drop + air.y, dt, .45); this.bank = toward(this.bank, Math.sin(this.t * 3.1) * .3, dt, .4); this.surge = toward(this.surge, -.45, dt, .3); if (s.brake < .4 && this.stalled > .55) { this.stalled = 0; this.after = 1; } this.move(dt, air); return;
    }
    this.after = Math.max(0, this.after - dt); const want = WING.trim + s.bar * WING.bar - s.brake * WING.brake + this.after * 3.2, lean = clamp(s.turn, -1, 1) * (WING.bank * (1 - .35 * s.bar) + WING.spiral * clamp((this.wound - 2.4) / 1.6, 0, 1)); this.wound = Math.abs(s.turn) > .92 && s.brake < .5 ? this.wound + dt : Math.max(0, this.wound - dt * 3); this.v = toward(this.v, want, dt, want > this.v ? 1.1 : .75); this.bank = toward(this.bank, lean, dt, .5); this.h += 9.81 * Math.tan(this.bank) / Math.max(6.5, this.v) * dt; this.h = Math.atan2(Math.sin(this.h), Math.cos(this.h));
    // slowing down turns speed into height, speeding up costs height: that is what a flare is
    const swap = -(this.v - was) / dt * this.v / 9.81 * .72, sink = Wing.sink(this.v) / Math.cos(this.bank) ** 1.6 + WING.dive * clamp((this.wound - 2.4) / 1.6, 0, 1); this.vy = toward(this.vy, air.y - sink + clamp(swap, -4, 3.4), dt, .22); this.surge = toward(this.surge, clamp((this.v - was) / dt * .06 + s.bar * .1 - s.brake * .16, -.4, .35), dt, .35);
    this.deep = s.brake > .93 && this.v < WING.trim - WING.brake + .55 ? this.deep + dt : Math.max(0, this.deep - dt * 2); if (this.deep > WING.patience) { this.deep = 0; this.stalled = dt; } this.move(dt, air);
  }
  private move(dt: number, air: THREE.Vector3Like) { this.vel.set(Math.cos(this.h) * this.v + air.x, this.vy, Math.sin(this.h) * this.v + air.z); this.pos.addScaledVector(this.vel, dt); }
  /** Hits something upright: back off it with the canopy folded for a moment. */
  bump(nx: number, nz: number) { const c = Math.cos(this.h), s = Math.sin(this.h), k = c * nx + s * nz; if (k < 0) this.h = Math.atan2(s - 2 * k * nz, c - 2 * k * nx); this.v = 3; this.vy = Math.min(this.vy, -1.5); this.stalled = .01; this.vel.set(nx * 3, this.vy, nz * 3); }
}

export interface Thermal { x: number; z: number; r: number; /** m/s in the middle */ up: number; /** metres above ground where it ends */ top: number; /** metres above ground where it is at full strength, default 50 */ soon?: number }
export interface Sky { sun: number; weather: string; night: number; wind: { x: number; z: number } }
const CELL = 270, rnd = (a: number, b: number, n: number) => { const x = Math.sin(a * 127.1 + b * 269.5 + n * 91.7) * 43758.5453; return x - Math.floor(x); };
/** Rising air: always in the same places, stronger with the sun and over slopes. */
export class Air {
  private cache = new Map<number, Thermal | null>(); /** always there, e.g. in front of a launch */ readonly fixed: Thermal[] = [];
  constructor(private height: (x: number, z: number) => number) {}
  private slope(x: number, z: number) { const e = 12; return { x: (this.height(x + e, z) - this.height(x - e, z)) / (2 * e), z: (this.height(x, z + e) - this.height(x, z - e)) / (2 * e) }; }
  private cell(i: number, j: number): Thermal | null { const k = (i + 512) * 1024 + j + 512; let t = this.cache.get(k); if (t !== undefined) return t; const x = (i + .15 + .7 * rnd(i, j, 1)) * CELL, z = (j + .15 + .7 * rnd(i, j, 2)) * CELL, s = this.slope(x, z), steep = Math.min(1, Math.hypot(s.x, s.z) * 3.2); t = rnd(i, j, 3) < .42 + .5 * steep ? { x, z, r: 40 + rnd(i, j, 4) * 26, up: 2.7 + rnd(i, j, 5) * 1.5 + steep * 1.1, top: 300 + rnd(i, j, 6) * 220 } : null; this.cache.set(k, t); return t; }
  /** Thermals within r of a point. */ near(x: number, z: number, r: number, f: (t: Thermal) => void) { for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const t = this.cell(i, j); if (t && Math.hypot(t.x - x, t.z - z) < r + t.r) f(t); } for (const t of this.fixed) if (Math.hypot(t.x - x, t.z - z) < r + t.r) f(t); }
  /** How well the sun is working, 0..1. */ static warmth(s: Sky) { return (s.night > .6 ? .3 : clamp(.35 + s.sun * 1.4, .3, 1)) * (({ clear: 1, cloudy: .85, fog: .45, rain: .15 } as Record<string, number>)[s.weather] ?? 1); }
  /** Movement of the air at a point: wind that grows with height, lift where it meets a slope, thermals with a ring of sinking air. */
  at(p: THREE.Vector3Like, s: Sky, out: THREE.Vector3): THREE.Vector3 {
    const agl = Math.max(0, p.y - this.height(p.x, p.z)), grow = .55 + .75 * Math.min(1, agl / 90), g = this.slope(p.x, p.z); out.set(s.wind.x * grow, 0, s.wind.z * grow); out.y = clamp((s.wind.x * g.x + s.wind.z * g.z) * 3, -1.2, 3.4) * Math.exp(-agl / 95) * Math.min(1, .35 + agl / 12);
    const warm = Air.warmth(s); this.near(p.x, p.z, 90, t => { const k = agl / t.top; if (k > 1.15) return; const lean = agl * .22, dx = p.x - t.x - s.wind.x * lean * .35, dz = p.z - t.z - s.wind.z * lean * .35, q = Math.hypot(dx, dz) / (t.r * (1 + k * .5)); if (q > 1.7) return; const core = q < 1 ? 1 - q * q * .55 : .45 * (1 - (q - 1) * 3.2), low = Math.min(1, .15 + agl / (t.soon ?? 50)), high = k > .8 ? Math.max(0, 1 - (k - .8) / .35) : 1; out.y += (q < 1.31 ? core : Math.max(-.32, core)) * t.up * warm * low * high; }); return out;
  }
}
