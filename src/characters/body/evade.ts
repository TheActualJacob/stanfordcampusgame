/**
 * Jumping clear of things and being bowled over, without anybody getting hurt (docs/PLAY.md). The body follows a set path with the matching
 * clip on top; near a moving car one rule beats the path: slide sideways off its bumper until you are beside it, never under it.
 */
import type { Game, Vehicle } from '../../core/types';
import type { Person } from '../person';

/** step: hop aside. dive: leap, shoulder roll, up. front / back: bowled over head first / backwards, up again. */
export type How = 'step' | 'dive' | 'front' | 'back';
export interface Evade { how: How; t: number; /** unit direction */ x: number; z: number; /** heading to turn to */ to: number; /** side of the car to leave by, once decided */ side: number }
export const SECS: Record<How, number> = { step: .44, dive: 1.3, front: 1.5, back: 1.46 };

const ease = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Speed along the path (m/s) at time t; matches what the clips do with hands and feet on the ground. */
const PACE: Record<How, (t: number) => number> = {
  step: t => 5 * ease(t / .05) * (1 - ease((t - .2) / .24)), dive: t => 5.1 * ease(t / .07) * (1 - ease((t - .42) / .16)) + 2.5 * ease((t - .42) / .16) * (1 - ease((t - .72) / .3)),
  front: t => 4.8 * ease(t / .05) * (1 - ease((t - .36) / .16)) + 2.6 * ease((t - .36) / .16) * (1 - ease((t - .95) / .3)), back: t => 4.6 * ease(t / .05) * (1 - ease((t - .3) / .4)),
};
export function start(how: How, x: number, z: number, heading: number): Evade { const go = Math.atan2(z, x); return { how, t: 0, x, z, to: how === 'step' ? heading : how === 'back' ? wrap(go + Math.PI) : go, side: 0 }; }

/** Sets this step's velocity and heading. Returns false once it is over. */
export function advance(g: Game, c: Person, e: Evade, dt: number): boolean {
  e.t += dt; if (e.t >= SECS[e.how]) return false; const m = c.m, v = PACE[e.how](e.t); m.vx = e.x * v; m.vz = e.z * v; m.wx = m.wz = 0; if (e.how !== 'step') { const turn = wrap(e.to - c.heading) * Math.min(1, dt * 19); c.heading = wrap(c.heading + turn); m.yaw = 0; } clear(g, c, e, dt); return true;
}
/** Which car is about to touch, or touching, this person? Local position: ahead along its motion, z to its right. */
export function threat(g: Game, x: number, y: number, z: number, not: Person | null, look: number): { v: Vehicle; ahead: number; z: number; hx: number; hz: number; sp: number; dir: number } | null {
  let best = null, near = 1e9; for (const v of g.vehicles.all) {
    const sp = Math.hypot(v.vel.x, v.vel.z); if (sp < 1 || (not && v.occupants.includes(not))) continue; const [l, h, w] = v.spec.size, dx = x - v.pos.x, dz = z - v.pos.z, reach = l + 2 + sp * look; if (dx * dx + dz * dz > reach * reach || Math.abs(y - v.pos.y) > h + 1) continue;
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading), dir = v.vel.x * ch + v.vel.z * sh < 0 ? -1 : 1, ahead = (dx * ch + dz * sh) * dir, side = -dx * sh + dz * ch, hx = l / 2 + .4, hz = w / 2 + .42; if (Math.abs(side) >= hz || ahead < -hx || ahead > hx + sp * look) continue; if (ahead < near) { near = ahead; best = { v, ahead, z: side, hx, hz, sp, dir }; }
  }
  return best;
}
function clear(g: Game, c: Person, e: Evade, dt: number) {
  const q = threat(g, c.pos.x, c.pos.y, c.pos.z, c, .32); if (!q) return; const rx = -Math.sin(q.v.heading), rz = Math.cos(q.v.heading), touching = q.ahead < q.hx;
  if (!e.side) { const want = e.x * rx + e.z * rz; e.side = touching && Math.abs(q.z) > .35 ? Math.sign(q.z) : Math.abs(want) > .2 ? Math.sign(want) : Math.sign(q.z) || 1; }
  // sideways as fast as needed; a body on the bumper is carried along with the car until it has slid off
  const out = Math.max(0, e.side * -q.z + q.hz), lat = Math.min(10, Math.max(5.5, out / .16), out / dt) * e.side, along = touching ? (q.ahead > 0 ? q.sp + (q.hx - q.ahead) * 6 : 0) * q.dir : c.m.vx * rz - c.m.vz * rx; c.m.vx = rx * lat + rz * along; c.m.vz = rz * lat - rx * along;
}
/** Direction in which somebody hit by `vel` flies: off to the side of the car, if a car it is. */
export function thrown(g: Game, c: Person, vx: number, vz: number): { x: number; z: number } {
  const q = threat(g, c.pos.x, c.pos.y, c.pos.z, c, .3), l = Math.hypot(vx, vz); if (q) { const rx = -Math.sin(q.v.heading), rz = Math.cos(q.v.heading), lean = vx * rx + vz * rz, s = Math.abs(q.z) > .3 ? Math.sign(q.z) : Math.sign(lean) || (c.id & 1 ? 1 : -1), x = rx * s + rz * q.dir * .3, z = rz * s - rx * q.dir * .3, n = Math.hypot(x, z); return { x: x / n, z: z / n }; }
  return l > .3 ? { x: vx / l, z: vz / l } : { x: -Math.cos(c.heading), z: -Math.sin(c.heading) };
}
