/** Listener maths: distance, pan, air absorption, doppler. Pure, so it can be tested in Node. */
import { clamp, clamp01 } from '../dsp/core';

export interface Listener { x: number; y: number; z: number; /** right and forward vectors, unit length */ rx: number; ry: number; rz: number; fx: number; fy: number; fz: number; vx: number; vy: number; vz: number }
export const makeListener = (): Listener => ({ x: 0, y: 0, z: 0, rx: 1, ry: 0, rz: 0, fx: 0, fy: 0, fz: -1, vx: 0, vy: 0, vz: 0 });
export interface Heard { gain: number; pan: number; /** low-pass cutoff in Hz */ cutoff: number; dist: number; /** pitch factor */ doppler: number }
export const makeHeard = (): Heard => ({ gain: 1, pan: 0, cutoff: 20000, dist: 0, doppler: 1 });

/** Inverse-distance roll-off beyond ref, faded to exactly zero at max. */
export function attenuate(d: number, ref: number, max: number): number {
  if (d >= max) return 0; const g = d <= ref ? 1 : ref / (ref + 1.15 * (d - ref)), edge = max * .7;
  return d > edge ? g * (1 - (d - edge) / (max - edge)) : g;
}
const SOUND_SPEED = 343;
/** occlusion: 0 clear .. 1 fully behind a building. */
export function hear(L: Listener, x: number, y: number, z: number, ref: number, max: number, occlusion: number, out: Heard, vx = 0, vy = 0, vz = 0): Heard {
  const dx = x - L.x, dy = y - L.y, dz = z - L.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz), inv = d > .01 ? 1 / d : 0;
  const side = (dx * L.rx + dy * L.ry + dz * L.rz) * inv, front = (dx * L.fx + dy * L.fy + dz * L.fz) * inv, near = clamp01(d / 3);
  out.dist = d; out.gain = attenuate(d, ref, max) * (1 - .55 * occlusion); out.pan = clamp(side * near * .85, -1, 1);
  // Air absorption, plus a little dulling behind the head, plus occlusion.
  out.cutoff = clamp((20000 / (1 + d / 90)) * (front < 0 ? 1 + .35 * front * near : 1) * Math.pow(.09, occlusion), 250, 20000);
  const closing = ((L.vx - vx) * dx + (L.vy - vy) * dy + (L.vz - vz) * dz) * inv; // > 0 when the gap shrinks
  out.doppler = clamp(1 + closing / SOUND_SPEED, .7, 1.4); return out;
}
