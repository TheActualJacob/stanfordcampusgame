import type { Vehicle } from '../../core/types';
import { G } from '../../core/physics';
import { MASK } from '../../core/mapdata';
import type { Ctx } from '../context';
import { footprintGap } from '../geom';

export interface Spot { x: number; z: number }
/** Cell size in metres, cells across (the vehicle starts in the middle), and how many to look at before giving up. */
const CELL = 3, N = 121, MID = N >> 1, LIMIT = 3500;
const from = { x: 0, y: 0, z: 0 }, dir = { x: 1, y: 0, z: 0 };
// one search at a time shares these
const came = new Int32Array(N * N), cost = new Float32Array(N * N), closed = new Uint8Array(N * N), taken = new Uint8Array(N * N);
let busy: WayOut | null = null;

/**
 * For a vehicle that ended up in a courtyard or behind a building: finds the way to the closest road it can really reach, up to
 * 180 m away, as a few straight hops round walls, trees and standing vehicles. Meant for when plain driving has failed.
 * Spread over many calls of `step`, since looking everywhere at once would cost a frame.
 */
export class WayOut {
  /** Set when there is no way out at all, as opposed to none found nearby. */
  enclosed = false;
  private heap: number[] = []; private seen = 0; private x0: number; private z0: number; private hw: number; private good: Uint8Array;
  private constructor(private ctx: Ctx, v: Vehicle) {
    this.x0 = v.pos.x; this.z0 = v.pos.z; this.hw = v.spec.size[2] / 2 + 0.2; this.good = ctx.graph.good('car');
    came.fill(-1); cost.fill(Infinity); closed.fill(0); taken.fill(0);
    for (const o of ctx.g.vehicles.all) if (o !== v && Math.abs(o.speed) < 0.5) this.occupy(o);
    const start = MID * N + MID;
    cost[start] = 0; taken[start] = 0;
    this.heap.push(start);
  }
  /** Null while another vehicle's search is running: ask again a little later. */
  static begin(ctx: Ctx, v: Vehicle): WayOut | null { return busy ? null : (busy = new WayOut(ctx, v)); }
  end() { if (busy === this) busy = null; }

  private X(k: number) { return this.x0 + ((k % N) - MID) * CELL; }
  private Z(k: number) { return this.z0 + (((k / N) | 0) - MID) * CELL; }
  private occupy(o: Vehicle) {
    const r = Math.ceil((o.spec.size[0] / 2 + this.hw) / CELL), a = Math.round((o.pos.x - this.x0) / CELL) + MID, b = Math.round((o.pos.z - this.z0) / CELL) + MID;
    for (let j = Math.max(0, b - r); j <= Math.min(N - 1, b + r); j++) for (let i = Math.max(0, a - r); i <= Math.min(N - 1, a + r); i++) { const k = j * N + i; if (footprintGap(o, this.X(k), this.Z(k)) < this.hw + 0.1) taken[k] = 1; }
  }

  /** Look at some more cells. Undefined: not done yet. Null: no road can be reached. */
  step(cells: number): Spot[] | null | undefined {
    const { ctx, heap, good } = this, { map } = ctx.g;
    for (let c = 0; c < cells; c++) {
      if (!heap.length || this.seen++ > LIMIT) { this.enclosed = !heap.length; this.end(); return null; }
      let b = 0;
      for (let i = 1; i < heap.length; i++) if (cost[heap[i]] < cost[heap[b]]) b = i;
      const k = heap[b];
      heap[b] = heap[heap.length - 1]; heap.pop();
      if (closed[k]) continue;
      closed[k] = 1;
      const x = this.X(k), z = this.Z(k), start = came[k] < 0, road = !start && map.nearestEdge(x, z, MASK.drive, 9, e => !!(good[e.i * 2] || good[e.i * 2 + 1]) || ctx.graph.mall[e.i] === 1 /* better than nothing */);
      if (road && Math.hypot(road.x - x, road.z - z) < road.edge.w / 2) { const way = this.pull(k); this.end(); return way; }
      const i = k % N, j = (k / N) | 0;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const a = i + di, d = j + dj, q = d * N + a;
        if ((!di && !dj) || a < 0 || d < 0 || a >= N || d >= N || closed[q] || taken[q]) continue;
        const g = cost[k] + (di && dj ? 1.414 : 1);
        if (g >= cost[q] || !this.open(x, z, this.X(q), this.Z(q), start ? this.hw * 0.8 : this.hw)) continue;
        cost[q] = g; came[q] = k; heap.push(q);
      }
    }
    return undefined;
  }
  /** Is the strip between two points free of walls and trees, and not too steep? */
  private open(ax: number, az: number, bx: number, bz: number, hw: number): boolean {
    const { map, physics } = this.ctx.g, l = Math.hypot(bx - ax, bz - az), y = map.height(ax, az), rise = map.height(bx, bz) - y;
    if (l < 0.1) return true;
    if (Math.abs(rise) > l * 0.45) return false;
    const flat = Math.hypot(l, rise);
    dir.x = (bx - ax) / flat; dir.y = rise / flat; dir.z = (bz - az) / flat;
    from.x = ax; from.y = y + hw + 0.35; from.z = az;
    // the full width, not single rays: those slip between the pillars of an arcade
    return physics.spherecast(from, dir, hw, flat, G.STATIC | G.PROP) === null;
  }
  private vacant(ax: number, az: number, bx: number, bz: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5);
    for (let i = 1; i <= n; i++) if (taken[(Math.round((az + ((bz - az) * i) / n - this.z0) / CELL) + MID) * N + Math.round((ax + ((bx - ax) * i) / n - this.x0) / CELL) + MID]) return false;
    return true;
  }
  /** Straighten the chain of cells: skip every point that can be passed in a straight line. */
  private pull(end: number): Spot[] {
    const cells: Spot[] = [], out: Spot[] = [];
    for (let k = end; k >= 0; k = came[k]) cells.push({ x: this.X(k), z: this.Z(k) });
    cells.reverse();
    let a = 0;
    while (a < cells.length - 1) {
      let b = a + 1;
      while (b + 1 < cells.length && b - a < 9 && this.vacant(cells[a].x, cells[a].z, cells[b + 1].x, cells[b + 1].z) && this.open(cells[a].x, cells[a].z, cells[b + 1].x, cells[b + 1].z, this.hw + 0.3)) b++;
      out.push(cells[b]);
      a = b;
    }
    return out;
  }
}
