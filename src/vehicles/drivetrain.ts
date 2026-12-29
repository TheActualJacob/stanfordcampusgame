/** Engine, automatic gearbox and the longitudinal solver that turns "0-60 in N seconds, top speed V" into power and drag. */
export type EngineKind = 'petrol' | 'diesel' | 'electric' | 'human';
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

const RAW: Record<EngineKind, (r: number) => number> = {
  petrol: r => 1 - 1.35 * (r - .66) * (r - .66),
  diesel: r => 1 - 1.05 * (r - .42) * (r - .42),
  electric: r => (r < .4 ? 1 : .4 / r),
  human: r => 1.15 - .8 * r,
};
const PEAK = Object.fromEntries(Object.entries(RAW).map(([k, f]) => { let m = 0; for (let r = .02; r <= 1; r += .02) m = Math.max(m, f(r) * r); return [k, m]; })) as Record<EngineKind, number>;
/** Torque against revs (0..1 of redline), scaled so that peak power = 1. Falls to zero just past the redline. */
export function torque(kind: EngineKind, r: number): number {
  if (r >= 1.06) return 0;
  const t = RAW[kind](clamp(r, 0, 1)) / PEAK[kind];
  return r > 1 ? t * (1.06 - r) / .06 : t;
}

export interface DriveSpec {
  kind: EngineKind; /** road speed at the redline of each gear, m/s */ gears: number[]; /** seconds without drive per change */ shift: number;
  /** W at the wheels */ power: number; /** N per (m/s)² */ drag: number; /** rolling resistance, fraction of weight */ roll: number; mass: number; /** top reversing speed */ reverse: number;
}
/** Gear speeds in geometric steps from `first` up to a little above the top speed. */
export function gearSpeeds(n: number, first: number, top: number): number[] {
  const last = top * 1.07; if (n <= 1) return [last];
  const q = Math.pow(last / first, 1 / (n - 1)); return Array.from({ length: n }, (_, i) => first * Math.pow(q, i));
}
const launchRevs = (kind: EngineKind) => (kind === 'electric' || kind === 'human' ? 0 : .38);

/** Stateful automatic transmission. `force()` is wheel force in newtons for the current speed and throttle. */
export class Drivetrain {
  gear = 1; /** 0..1 of redline, smoothed */ rpm = 0; private shiftT = 0; private hold = 0;
  constructor(public d: DriveSpec) {}
  reset(speed = 0) { this.shiftT = this.hold = 0; this.gear = speed < -.5 ? -1 : 1; if (speed > 0) while (this.gear < this.d.gears.length && speed > this.d.gears[this.gear - 1] * .85) this.gear++; }
  /**
   * @param speed forward speed m/s  @param throttle 0..1 in the direction of the gear  @param rev true = reverse
   * @param grounded driven wheels touch the ground  @param spin wheelspin 0..1  @param power power multiplier  @param over gear stretch (boost, engine upgrade)
   */
  force(dt: number, speed: number, throttle: number, rev: boolean, grounded: boolean, spin: number, power: number, over: number): number {
    const d = this.d, n = d.gears.length; this.hold -= dt;
    if (rev) this.gear = -1; else if (this.gear < 1) { this.gear = 1; this.shiftT = 0; }
    const v = Math.abs(speed), top = (rev ? Math.max(d.gears[0], d.reverse) : d.gears[this.gear - 1]) * over; let r = v / top;
    if (!rev && n > 1 && this.shiftT <= 0 && this.hold <= 0) {
      const up = .6 + .345 * throttle, lower = this.gear > 1 ? v / (d.gears[this.gear - 2] * over) : 9;
      if (r > 1.03 && this.gear < n) { while (this.gear < n && v / (d.gears[this.gear - 1] * over) > .95) this.gear++; this.shiftT = d.shift; this.hold = d.shift + .35; } // pushed past the redline: straight to the right gear
      else if (r > up && this.gear < n && grounded) { this.gear++; this.shiftT = d.shift; this.hold = d.shift + .35; }
      else if (lower < .52 + .34 * throttle) { this.gear--; this.shiftT = d.shift * .5; this.hold = d.shift + .25; }
      r = v / (d.gears[this.gear - 1] * over);
    }
    const idle = d.kind === 'electric' || d.kind === 'human' ? 0 : .11, launch = this.gear === 1 || rev ? launchRevs(d.kind) * throttle : 0;
    let f = 0, revs = Math.max(idle, r, launch) + spin * .45 * (1 - r);
    if (this.shiftT > 0) { this.shiftT -= dt; revs *= .8; } else if (throttle > 0) f = d.power * power * throttle * torque(d.kind, Math.max(r, launch)) / (d.gears[Math.max(0, this.gear - 1)] * over);
    if (rev) f = v < d.reverse ? -f * Math.min(1, (d.reverse - v) * .8) * .8 : 0;
    if (!grounded && throttle > 0) revs = Math.max(revs, .55 + .4 * throttle);
    this.rpm += (Math.min(1, revs) - this.rpm) * Math.min(1, dt * (revs > this.rpm ? 9 : 6)); return f;
  }
}

/** Standing start in one dimension with a traction limit; returns seconds to reach `to`, or 99. */
export function sprintTime(d: DriveSpec, to: number, traction: number, dt = 1 / 120): number {
  const t = new Drivetrain(d); let v = 0; for (let i = 1; i < 60 / dt; i++) { const f = Math.min(t.force(dt, v, 1, false, true, 0, 1, 1), traction * d.mass * 9.81) - d.drag * v * v - d.roll * d.mass * 9.81; v += f / d.mass * dt; if (v >= to) return i * dt; } return 99;
}
/** Drag that makes engine force and resistance balance exactly at the top speed. */
export function dragFor(d: DriveSpec, top: number): number { const n = d.gears.length, g = d.gears[n - 1]; return Math.max(.02, (d.power * torque(d.kind, top / g) / g - d.roll * d.mass * 9.81) / (top * top)); }
/**
 * Finds the least power whose standing start takes `seconds` to `to`; drag follows from the top speed. Time is not monotonic in power (drag grows
 * with it, and traction caps the launch), so this climbs from below and settles for the quickest reachable time if the target is impossible.
 */
export function solvePower(d: DriveSpec, top: number, to: number, seconds: number, traction: number): void {
  const time = (p: number) => { d.power = p; d.drag = dragFor(d, top); return sprintTime(d, to, traction, 1 / 60); };
  let best = 99, at = d.mass, prev = d.mass; for (let p = d.mass; p < d.mass * 600; prev = p, p *= 1.07) { const t = time(p); if (t < best) { best = t; at = p; } if (t <= seconds) { let lo = prev, hi = p; for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; time(m) > seconds ? (lo = m) : (hi = m); } time(hi); return; } if (best < 90 && t > best + 1.5) break; }
  time(at);
}
