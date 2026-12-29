import type { Vehicle } from '../../core/types';
import { clamp, wrap } from '../geom';

/**
 * Turns "drive through that point at this speed" into pedal and wheel inputs. It assumes nothing about the vehicle model:
 * the path curvature produced by full lock is measured per vehicle type and speed while driving, so any physics works.
 */
const BUCKETS = [2, 4, 6.5, 9.5, 13, 18, 25, 34];
export const learned = new Map<string, Float32Array>();
const table = (v: Vehicle) => {
  let t = learned.get(v.spec.id);
  if (!t) {
    const reach = clamp(4.6 / Math.max(1.6, v.spec.size[0]), 0.45, 1.5);
    learned.set(v.spec.id, (t = Float32Array.from(BUCKETS, s => clamp((0.24 * reach) / (1 + s / 9), 0.03, 0.4))));
  }
  return t;
};
const bucket = (s: number) => { let i = 0; while (i < BUCKETS.length - 1 && s > BUCKETS[i]) i++; return i; };

export class Pilot {
  /** Speed the pedals are working towards. */
  private ref = 0;
  private lastHeading: number;
  private yaw = 0;
  private steer = 0;
  /** Seconds spent asking to move without moving. */
  stuck = 0;
  /** Seconds left of an automatic back-out manoeuvre. */
  reversing = 0;
  private reverseSteer = 0;

  constructor(readonly v: Vehicle) { this.lastHeading = v.heading; this.ref = v.speed; }

  /** Curvature of the arc we are steering, 1/m, positive to the right. */
  get curve() { return this.steer * table(this.v)[bucket(Math.abs(this.v.speed))]; }
  /** Aim at a world point. */
  aim(tx: number, tz: number, dt: number) {
    const v = this.v, dx = tx - v.pos.x, dz = tz - v.pos.z, ld = Math.max(1.5, Math.hypot(dx, dz)), a = wrap(Math.atan2(dz, dx) - v.heading);
    this.bend(Math.abs(a) > 1.75 ? Math.sign(a) * 9 : (2 * Math.sin(a)) / ld, dt); // target behind: full lock
  }
  /** Drive a given curvature, 1/m, positive to the right. */
  bend(curve: number, dt: number) {
    const v = this.v, sp = Math.abs(v.speed);
    const yaw = wrap(v.heading - this.lastHeading) / dt;
    this.lastHeading = v.heading;
    this.yaw += (yaw - this.yaw) * 0.3;
    const t = table(v), b = bucket(sp);
    if (sp > 1.5 && Math.abs(this.steer) > 0.18 && Math.abs(v.slip) < 0.35 && v.grounded) {
      const k = clamp(this.yaw / v.speed / this.steer, 0.015, 0.5);
      t[b] += (k - t[b]) * 0.015;
    }
    const want = curve / t[b] + clamp(curve * v.speed - this.yaw, -1, 1) * 0.12;
    const rate = (sp > 14 ? 2.6 : 5) * dt;
    this.steer += clamp(clamp(want, -1, 1) - this.steer, -rate, rate);
    v.controls.steer = this.steer;
  }

  /** Follow an acceleration request; `hold` keeps the vehicle still. */
  pedals(accel: number, hold: boolean, dt: number) {
    const v = this.v, c = v.controls;
    if (this.reversing > 0) { this.backOut(dt); return; }
    if (hold && Math.abs(v.speed) < 0.6) {
      c.throttle = 0; c.brake = 0; c.handbrake = true; this.ref = 0; this.stuck = 0;
      return;
    }
    c.handbrake = false;
    this.ref = clamp(this.ref + accel * dt, v.speed - 1.4, v.speed + 1.4);
    if (this.ref < 0) this.ref = 0;
    const err = this.ref - v.speed, u = accel > 0 ? accel / 7 + err * 0.42 : accel / 13 + err * 0.42;
    if (v.speed < -0.3 && accel > 0) { c.throttle = 0.7; c.brake = 0; }
    else if (u >= 0) { c.throttle = Math.min(1, u); c.brake = 0; }
    else { c.throttle = 0; c.brake = v.speed > 0.4 ? Math.min(1, -u) : 0; }
    this.stuck = accel > 0.4 && Math.abs(v.speed) < 0.45 ? this.stuck + dt : Math.max(0, this.stuck - dt * 3);
  }
  /** Back away for a moment, turning the nose towards `side`. */
  back(seconds: number, side: number) { this.reversing = seconds; this.reverseSteer = side; this.stuck = 0; }
  private backOut(dt: number) {
    const c = this.v.controls;
    this.reversing -= dt; this.ref = 0; this.steer = this.reverseSteer;
    c.handbrake = false; c.throttle = 0; c.brake = this.v.speed > -3.2 ? 0.7 : 0; c.steer = this.reverseSteer;
    if (this.reversing <= 0) { c.brake = 0; this.steer = 0; }
  }
  release() { Object.assign(this.v.controls, { throttle: 0, brake: 0, steer: 0, handbrake: true, horn: false, boost: false }); }
}
