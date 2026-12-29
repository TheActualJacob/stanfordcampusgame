/**
 * How a golf disc flies. Lift and drag grow with the square of the airspeed and depend on the angle between the disc and the air. The spin keeps
 * it stable, but leans it over slowly: to the right while it is faster than it was made for (turn), to the left as it slows down (fade). Together
 * with the angle it leaves the hand at, that gives every curve there is. Right hand, backhand.
 */
import * as THREE from 'three';

export interface DiscKind { id: string; name: string; color: number; /** fastest throw, m/s */ launch: number; /** airspeed it was made for */ speed: number; glide: number; drag: number; /** lean per second when too fast / too slow, radians */ turn: number; fade: number; /** extra upward angle of a throw, radians */ loft: number }
export const DISCS: DiscKind[] = [
  { id: 'driver', name: 'Driver', color: 0xff6a2a, launch: 28.5, speed: 24.5, glide: 1.04, drag: .054, turn: .42, fade: .62, loft: .1 },
  { id: 'midrange', name: 'Midrange', color: 0x18b5a8, launch: 23, speed: 19.5, glide: 1.14, drag: .07, turn: .24, fade: .36, loft: .12 },
  { id: 'putter', name: 'Putter', color: 0xff4f93, launch: 16.5, speed: 13.5, glide: 1.3, drag: .1, turn: .1, fade: .2, loft: .13 },
];
/** ½ · air density · area / mass, 1/m. */ const K = .5 * 1.2 * .0346 / .175, G = 9.81;
const u = new THREE.Vector3(), L = new THREE.Vector3(), R = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), smooth = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Flight {
  pos = new THREE.Vector3(); vel = new THREE.Vector3(); /** upward axis of the disc */ n = new THREE.Vector3(0, 1, 0); t = 0; kind = DISCS[0];
  /** `power` 0..1, `heading` and `pitch` of the arm, `bank` > 0 leans left (hyzer), < 0 right. */
  launch(k: DiscKind, from: THREE.Vector3, heading: number, pitch: number, power: number, bank: number): this {
    const p = Math.max(-.5, Math.min(1.2, pitch + k.loft)), v = speedOf(k, power), c = Math.cos(p); this.kind = k; this.t = 0; this.pos.copy(from); this.vel.set(Math.cos(heading) * c * v, Math.sin(p) * v, Math.sin(heading) * c * v);
    R.set(-Math.sin(heading), 0, Math.cos(heading)); this.n.set(-Math.cos(heading) * Math.sin(p), c, -Math.sin(heading) * Math.sin(p)).multiplyScalar(Math.cos(bank)).addScaledVector(R, -Math.sin(bank)).normalize(); return this;
  }
  /** One step through the air. `wind` in m/s. */
  step(dt: number, wind: THREE.Vector3Like) {
    const d = this.kind, v = this.vel, n = this.n; this.t += dt; u.set(v.x - wind.x, v.y - wind.y, v.z - wind.z); const V = u.length(); if (V < .05) { v.y -= G * dt; this.pos.addScaledVector(v, dt); return; } u.divideScalar(V);
    const a = Math.asin(Math.max(-1, Math.min(1, -u.dot(n)))), s = Math.max(-.7, Math.min(.7, a)), cl = d.glide * (.11 + 1.55 * s), cd = d.drag + 1.85 * (s + .02) ** 2, q = K * V * V; L.copy(n).addScaledVector(u, -n.dot(u)).normalize(); v.addScaledVector(L, q * cl * dt).addScaledVector(u, -q * cd * dt); v.y -= G * dt;
    const p = V / d.speed, lean = d.turn * smooth(p, .86, 1.14) - d.fade * (1 - smooth(p, .4, .9)); R.crossVectors(u, UP); const l = R.length(); if (l > .05) n.addScaledVector(R.divideScalar(l), lean * dt).normalize(); this.pos.addScaledVector(v, dt);
  }
}
export const speedOf = (k: DiscKind, power: number) => k.launch * (.4 + .6 * Math.min(1, Math.max(0, power)));
/** Where a throw would go over given ground. Fills `out` with points about `every` seconds apart; returns how many. */
export function preview(f: Flight, wind: THREE.Vector3Like, floor: (x: number, z: number) => number, out: THREE.Vector3[], every: number): number { let n = 0, next = 0; for (let t = 0; t < 9 && n < out.length; t += 1 / 30) { if (t >= next) { out[n++].copy(f.pos); next += every; } f.step(1 / 30, wind); if (f.pos.y < floor(f.pos.x, f.pos.z)) { if (n < out.length) out[n++].copy(f.pos); break; } } return n; }

/** A basket catches what meets the chains slowly enough, or drops into the tray. Heights above its foot, metres. */
export const BASKET = { chains: [.84, 1.34], reach: .3, tray: [.6, .84], rim: .34, pole: .03 };
/** What happens to a disc passing from a to b near a basket standing at `at`. */
export function basket(a: THREE.Vector3, b: THREE.Vector3, at: THREE.Vector3Like, speed: number): 'in' | 'out' | null {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz, t = l2 > 1e-9 ? Math.min(1, Math.max(0, ((at.x - a.x) * dx + (at.z - a.z) * dz) / l2)) : 0, x = a.x + dx * t - at.x, z = a.z + dz * t - at.z, off = Math.hypot(x, z), y = a.y + (b.y - a.y) * t - at.y; if (off > BASKET.rim) return null;
  if (y > BASKET.chains[0] && y < BASKET.chains[1]) return off > BASKET.reach ? null : speed < (off < .16 ? 21 : 15) ? 'in' : 'out'; if (y > BASKET.tray[0] && y <= BASKET.tray[1]) return b.y < a.y && speed < 9 && off < BASKET.rim - .06 ? 'in' : 'out'; return null;
}
