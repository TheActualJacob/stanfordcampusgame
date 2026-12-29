/** One living animal: a body, a place, and whatever its kind does with its time. Subclasses decide; this keeps feet, senses and escape in order. */
import type { Game } from '../core/types';
import { rng, type Rng } from '../core/rng';
import type { Land } from './land'; import type { AnimalModel } from './models'; import { Skeleton, type Pose } from './pose'; import { QuadAnim, type Stand } from './quad'; import { BirdAnim } from './bird'; import type { Alarm, Senses } from './senses'; import type { Species } from './species';
export interface Ctx { g: Game; land: Land; senses: Senses; now: number; /** a voice at the animal, held back when many call at once */ voice(c: Critter, id: string, volume?: number, rate?: number): void; splash(x: number, y: number, z: number, k: number): void; model(id: string): AnimalModel | undefined; skeleton(id: string): Skeleton; all: Critter[] }
export interface Group { id: string; sp: Species; x: number; z: number; r: number; members: Critter[]; seed: number; /** when it may look for a new place */ next: number; mode: number; data: any }
let count = 0; export const TAU = Math.PI * 2; export const angle = (d: number) => d - Math.round(d / TAU) * TAU; export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export abstract class Critter {
  readonly id = ++count; readonly S: Stand = { x: 0, y: 0, z: 0, fx: 1, fy: 0, fz: 0, ux: 0, uy: 1, uz: 0, speed: 0 }; h = 0; readonly rnd: Rng; state = ''; t = 0; row = -1; dist = 1e9; seen = false; lod = 0; readonly model: AnimalModel; readonly pose: Pose; gone = false; /** time since its body was last solved */ stale = 0; /** 0 invisible .. 1 while it appears */ fade = 0; alarm: Alarm = { t: null as any, level: 0, dist: 1e9 }; private ask: number; goal = { x: 0, z: 0, v: 0, on: false }; size = 1; floorY = 0; /** its own way of being called up: named animals, lost dogs */ tag = ''; private hold = 0;
  constructor(readonly c: Ctx, readonly sp: Species, readonly group: Group, readonly seed: number, readonly anim: QuadAnim | BirdAnim) { this.rnd = rng(seed); this.model = c.model(sp.model ?? sp.id)!; this.pose = anim.pose; this.ask = this.rnd() * .15; this.size = anim.size = 1 + (this.rnd() - .5) * (sp.vary ?? .12); }
  readonly foot = (x: number, z: number, y: number, o: Float64Array, i: number) => { o[i + 1] = this.c.land.foot(x, z, y); };
  put(x: number, y: number, z: number, h: number) { const S = this.S; S.x = x; S.y = y; S.z = z; this.face(h); S.speed = 0; this.floorY = y; this.anim.reset(); }
  /** Stand level, looking along h. */
  face(h: number) { const S = this.S; this.h = h; S.fx = Math.cos(h); S.fy = 0; S.fz = Math.sin(h); S.ux = 0; S.uy = 1; S.uz = 0; }
  /** Lie the body along the slope. */
  slope(k = 1) { const S = this.S, m = this.c.g.map, e = .7 * (this.model.info.reach ?? 1), a = (m.height(S.x + e, S.z) - m.height(S.x - e, S.z)) / (2 * e) * k, b = (m.height(S.x, S.z + e) - m.height(S.x, S.z - e)) / (2 * e) * k, l = 1 / Math.hypot(a, 1, b); S.ux = -a * l; S.uy = l; S.uz = -b * l; const c = Math.cos(this.h), s = Math.sin(this.h), d = c * S.ux + s * S.uz; let fx = c - S.ux * d, fy = -S.uy * d, fz = s - S.uz * d; const q = Math.hypot(fx, fy, fz) || 1; fx /= q; fy /= q; fz /= q; S.fx = fx; S.fy = fy; S.fz = fz; }
  to(x: number, z: number, v: number) { this.goal.x = x; this.goal.z = z; this.goal.v = v; this.goal.on = true; }
  stop() { this.goal.on = false; }
  /** Walks towards the goal. True once it is there. `turn` is the fastest turn in rad/s, more when slow. */
  walk(dt: number, turn: number, accel: number, near = .06): boolean {
    const S = this.S, G = this.goal; let want = 0, there = false; if (G.on) { const dx = G.x - S.x, dz = G.z - S.z, d = Math.hypot(dx, dz), e = angle(Math.atan2(dz, dx) - this.h), w = turn * (1 + 1.2 / (1 + S.speed)); this.h += clamp(e, -w * dt, w * dt); const brake = Math.sqrt(2 * accel * Math.max(0, d - near * .5)); want = Math.abs(e) > 1.1 ? Math.min(G.v * .25, d * 2) : Math.min(G.v, brake); if (d < near + S.speed * dt) { there = true; G.on = false; want = 0; } }
    S.speed += clamp(want - S.speed, -accel * 2 * dt, accel * dt); if (S.speed > .001) { S.x += Math.cos(this.h) * S.speed * dt; S.z += Math.sin(this.h) * S.speed * dt; } else S.speed = 0; this.settle(dt); return there;
  }
  /** Follows the ground softly. */
  settle(dt: number) { const S = this.S, y = this.c.land.foot(S.x, S.z, S.y); this.floorY = y; S.y += (y - S.y) * (1 - Math.exp(-dt * (Math.abs(y - S.y) > .4 ? 8 : 16))); }
  /** Looks around for danger a few times a second. */
  listen(dt: number, near = this.sp.near, room = this.sp.room ?? 2): number { if ((this.ask -= dt) <= 0) { this.ask = .1 + this.rnd() * .06; const a = this.c.senses.worst(this.S.x, this.S.y, this.S.z, near, room); this.alarm.level = a.level; this.alarm.dist = a.dist; this.alarm.t = a.t; } return this.alarm.level; }
  /** The last word: nothing with wheels ever reaches an animal. Moves it aside in time, however late it noticed. Returns true while it had to. */
  escape(dt: number, r: number): boolean {
    const S = this.S; let any = false; for (const t of this.c.senses.cars) {
      const dx = S.x - t.x, dz = S.z - t.z; if (dx * dx + dz * dz > (t.half + r + 3 + t.speed * 1.1) ** 2 || S.y > t.y + t.tall + .6) continue; const a = dx * t.cx + dz * t.cz, b = dx * -t.cz + dz * t.cx, side = b >= 0 ? 1 : -1, need = t.wide + r + .45 - Math.abs(b); if (need <= 0 || a < -t.half - r - .2) continue; const time = Math.max(0, a - t.half - r) / Math.max(.5, t.speed); if (time > 1 && a > 0) continue;
      const v = Math.min(need / Math.max(.03, time * .8), time < .05 ? 40 : 11), m = Math.min(need, v * dt); S.x += -t.cz * side * m; S.z += t.cx * side * m; any = true; this.hold = .25;
    } if ((this.hold -= dt) > 0) any = true; return any;
  }
  /** Which way is away, as a unit vector: aside of a car's path, straight away from anything else. */
  away(o: { x: number; z: number }) { const t = this.alarm.t, S = this.S; let dx = S.x - t.x, dz = S.z - t.z; if (t.kind === 'car' && t.speed > 1) { const s = dx * -t.cz + dz * t.cx >= 0 ? 1 : -1; dx = -t.cz * s + t.cx * .35; dz = t.cx * s + t.cz * .35; } const l = Math.hypot(dx, dz) || 1; o.x = dx / l; o.z = dz / l; return o; }
  /** Moves in the world; the body follows in solve(). */
  abstract live(dt: number): void;
  /** Turns the state into a body. */
  solve(dt: number, ox: number, oy: number, oz: number) { this.anim.update(dt, this.S, this.S.uy > .8 ? this.foot : null, ox, oy, oz); }
  /** Head of the animal, for photos and prompts. */
  get y() { return this.S.y + this.sp.size[0] * this.size; }
  leave() {}
}
export const quadOf = (c: Ctx, sp: Species) => new QuadAnim(c.skeleton(sp.model ?? sp.id), sp.gait), birdOf = (c: Ctx, sp: Species) => new BirdAnim(c.skeleton(sp.model ?? sp.id), sp.bird!, c.model(sp.model ?? sp.id)!.info);
