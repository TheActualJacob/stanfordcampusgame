import type { Character, Game, Vehicle } from '../core/types';

/** A moving or parked thing others must not hit, refreshed from live entities. */
export interface Body2 { x: number; z: number; y: number; vx: number; vz: number; speed: number; cos: number; sin: number; hl: number; hw: number; vehicle: Vehicle | null; char: Character | null; next: number }

/** Up to this height difference things always share a level. Beyond it they do only if both are on the ground or both are on a bridge. */
const LEVEL = 2.2;
const CELL = 16, SIZE = 64, MASK = SIZE - 1;
/**
 * Allocation-free spatial hash over every vehicle and every character on foot near the player. Rebuilt 30 times a second and
 * shared by traffic, pedestrians and police, so nobody walks the global sets.
 */
export class Obstacles {
  readonly list: Body2[] = [];
  count = 0;
  private head = new Int32Array(SIZE * SIZE).fill(-1);
  /** Results of the last query; valid until the next one. */
  readonly found: Body2[] = [];

  constructor(private g: Game) {}

  rebuild() {
    this.head.fill(-1);
    this.count = 0;
    for (const v of this.g.vehicles.all) {
      const o = this.slot(), h = v.heading;
      o.x = v.pos.x; o.y = v.pos.y; o.z = v.pos.z; o.vx = v.vel.x; o.vz = v.vel.z; o.speed = Math.hypot(v.vel.x, v.vel.z);
      o.cos = Math.cos(h); o.sin = Math.sin(h); o.hl = v.spec.size[0] / 2; o.hw = v.spec.size[2] / 2; o.vehicle = v; o.char = null;
      this.link(o);
    }
    for (const c of this.g.characters.all) {
      if (c.vehicle) continue;
      const o = this.slot(), h = c.heading;
      o.x = c.pos.x; o.y = c.pos.y; o.z = c.pos.z; o.vx = c.vel.x; o.vz = c.vel.z; o.speed = Math.hypot(c.vel.x, c.vel.z);
      o.cos = Math.cos(h); o.sin = Math.sin(h); o.hl = o.hw = 0.32; o.vehicle = null; o.char = c;
      this.link(o);
    }
  }
  private slot(): Body2 { return (this.list[this.count] ??= { x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, cos: 1, sin: 0, hl: 0, hw: 0, vehicle: null, char: null, next: -1 }); }
  private cell(i: number, j: number) { return (i & MASK) * SIZE + (j & MASK); }
  private link(o: Body2) { const k = this.cell(Math.floor(o.x / CELL), Math.floor(o.z / CELL)); o.next = this.head[k]; this.head[k] = this.count++; }

  /** Up on a bridge rather than on the terrain? */
  private raised(p: { x: number; y: number; z: number }) { const { map } = this.g; return p.y - map.height(p.x, p.z) > 1.8 && (!map.cutAt(p.x, p.z) || p.y > map.over(p.x, p.z) - 1.2); } // in an underpass the paths lie higher than the road, but still below the ground
  /**
   * Everything whose centre lies within r of (x, z). With `from`, only what is on the same level as that position, so traffic on a
   * bridge and under it ignore each other. Reuses one array: copy if you need to keep it.
   */
  near(x: number, z: number, r: number, from?: { x: number; y: number; z: number }): Body2[] {
    const up = !!from && this.raised(from);
    const out = this.found; let n = 0;
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL), r2 = r * r;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = this.head[this.cell(i, j)]; k >= 0; k = this.list[k].next) {
      const o = this.list[k], dx = o.x - x, dz = o.z - z;
      if (dx * dx + dz * dz <= r2 && (!from || Math.abs(o.y - from.y) < LEVEL || this.raised(o) === up)) out[n++] = o;
    }
    out.length = n;
    return out;
  }
  /** Is a rectangle clear of vehicles and people? */
  clear(x: number, z: number, r: number, ignore?: Vehicle | null): boolean {
    for (const o of this.near(x, z, r + 6)) if (o.vehicle !== ignore || !ignore) if (Math.hypot(o.x - x, o.z - z) < r + (o.vehicle ? o.hl * 0.8 : 0.3)) return false;
    return true;
  }
}
