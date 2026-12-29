import { Cls, type PropPoint } from '../../core/mapdata';
import { hash2, rng } from '../../core/rng';
import type { Vehicle } from '../../core/types';
import { TRAFFIC } from '../config';
import type { Ctx } from '../context';
import { isDrive } from '../road/graph';
import { isBike } from './traffic';

interface Slot { id: string; x: number; z: number; h: number; bike: boolean; /** 0..1: low ranks fill first */ rank: number; street: boolean; /** along the ring around the Oval */ ring?: boolean }
const CELL = 128;
/** Footprint samples of a parked car: along, across. */
const CORNERS = [[2.6, 1], [2.6, -1], [0, 1], [0, -1], [-2.6, 1], [-2.6, -1]] as const;

/**
 * Parked cars and bikes. Slots come purely from the map, so every client agrees on where they are and what stands in them;
 * vehicles get the net id `park:<slot>`, which lets a second client recognise a slot another player already filled.
 */
export class Parking {
  private cells = new Map<number, Slot[]>();
  /** Parts of a new area still to be worked out, one per frame: all of them at once would be a stutter. */
  private missing: [number, number][] = []; private racks: PropPoint[] | null = null;
  private live = new Map<string, Vehicle>();
  /** Slots emptied by the player, and when. */
  private taken = new Map<string, number>();
  /** Free slots nearby, nearest first; those around the Oval by themselves. */
  private around: Slot[] = []; private arrived = 0;
  private near: Slot[] = []; private next = 0; private nextScan = 0; private last = { x: 1e9, z: 1e9 }; private fill = 0;
  constructor(private ctx: Ctx, private onTaken: (v: Vehicle) => void) {
    const ev = ctx.g.events;
    ev.on('vehicleEnter', e => this.release(e.vehicle));
    ev.on('vehicleRemove', v => { const id = v.data.slot as string | undefined; if (id && this.live.get(id) === v) this.live.delete(id); });
  }
  private release(v: Vehicle) { const id = v.data.slot as string | undefined; if (!id || this.live.get(id) !== v) return; this.live.delete(id); this.taken.set(id, this.ctx.now); this.onTaken(v); }

  update() {
    const { ctx } = this, { g } = ctx, f = ctx.focus;
    if (this.missing.length) {
      this.cell(...this.missing.pop()!);
      if (this.missing.length) return;
      this.scan(); // complete now
    }
    if (ctx.now >= this.nextScan) {
      this.nextScan = ctx.now + 1.3;
      if (Math.hypot(f.x - this.last.x, f.z - this.last.z) > 90) { this.fill = 60; this.arrived = ctx.now + 2; }
      this.last = { x: f.x, z: f.z };
      this.scan();
      if (this.missing.length) return;
    }
    if (!g.ai.enabled || g.interiors.current || (this.fill <= 0 && ctx.now < this.next)) return;
    this.next = ctx.now + 0.2;
    this.oval();
    let cars = 0, bikes = 0;
    for (const v of g.vehicles.all) if (v.role === 'parked' && Math.hypot(v.pos.x - f.x, v.pos.z - f.z) < TRAFFIC.parkedKeep) isBike(v) ? bikes++ : cars++;
    const k = ctx.budget * g.ai.density.traffic, maxCars = TRAFFIC.maxParked * k, maxBikes = TRAFFIC.maxParkedBikes * k;
    for (let i = this.fill > 0 ? 4 : 1; i > 0; i--) {
      this.fill--;
      const s = this.near.find(q => (q.bike ? bikes < maxBikes : cars < maxCars) && !this.live.has(q.id) && !this.taken.has(q.id));
      if (!s) { this.fill = 0; return; }
      this.near.splice(this.near.indexOf(s), 1);
      if (this.fill <= 0 && ctx.visible(s.x, g.map.height(s.x, s.z), s.z, TRAFFIC.parkedSpawn)) continue;
      if (Math.hypot(s.x - f.x, s.z - f.z) < 9 || !ctx.obstacles.clear(s.x, s.z, s.bike ? 0.5 : 2.2)) continue;
      const net = 'park:' + s.id, there = g.vehicles.byNetId(net);
      if (there) { this.live.set(s.id, there); there.data.slot = s.id; continue; }
      const v = g.vehicles.spawn(this.model(s), { x: s.x, z: s.z, y: g.map.height(s.x, s.z) + 0.05 }, s.h, { role: 'parked', netId: net });
      v.data.ai = 'parked'; v.data.slot = s.id;
      this.live.set(s.id, v);
      s.bike ? bikes++ : cars++;
    }
  }
  private model(s: Slot): string {
    const r = rng(s.id), { g } = this.ctx;
    for (let i = 0; i < 25; i++) { const id = g.vehicles.pick('parked', r), c = g.vehicles.specs[id]; if (!c) break; const two = /bicycle|ebike|scooter|skateboard/.test(c.cls); if (two === s.bike && c.size[0] < 6 && !(c.cls === 'cart' && s.street)) return id; }
    return s.bike ? 'bicycle' : 'sedan';
  }
  /** Some racks are mapped on the edge of a platform or a terrace, and a bicycle put there on the ground would pop up on top of it. */
  private flat(s: Slot): boolean {
    const { map, physics } = this.ctx.g, y = (map as { top?(x: number, z: number): number }).top?.(s.x, s.z) ?? map.height(s.x, s.z);
    const c = Math.cos(s.h), q = Math.sin(s.h);
    return [[0, 0], [0.8, 0.3], [0.8, -0.3], [-0.8, 0.3], [-0.8, -0.3], [0, 0.35], [0, -0.35]].every(([u, w]) => Math.abs((physics.groundY(s.x + c * u - q * w, s.z + q * u + c * w, y + 2.2, 0) ?? y) - y) < 0.4);
  }
  /** The row of cars along the outer side of the ring around the Oval. One may see far there, so they also appear in view if it is far enough away. */
  private oval() {
    const { ctx } = this, { g } = ctx, f = ctx.focus;
    if (!this.around.length) return;
    let n = 0;
    for (const v of this.live.values()) if (v.data.ring) n++;
    const most = TRAFFIC.ring.most * ctx.budget * g.ai.density.traffic;
    // a new place: all at once, whether in view or not. Later one at a time
    const arriving = ctx.now < this.arrived;
    let left = arriving ? 10 : 1;
    for (const s of this.around) {
      if (n >= most || !left) return;
      if (this.live.has(s.id) || this.taken.has(s.id)) continue;
      const d = Math.hypot(s.x - f.x, s.z - f.z), y = g.map.height(s.x, s.z);
      if (d < 9 || (!arriving && d < TRAFFIC.ring.seen && ctx.visible(s.x, y, s.z, TRAFFIC.ring.seen)) || !ctx.obstacles.clear(s.x, s.z, 2.2)) continue;
      const net = 'park:' + s.id, v = g.vehicles.byNetId(net) ?? g.vehicles.spawn(this.model(s), { x: s.x, z: s.z, y: y + 0.05 }, s.h, { role: 'parked', netId: net });
      if (!v.remote) v.data.ai = 'parked';
      v.data.slot = s.id; v.data.ring = true;
      this.live.set(s.id, v);
      n++; left--;
    }
  }
  private scan() {
    const { ctx } = this, f = ctx.focus, R = TRAFFIC.parkedSpawn, tod = ctx.g.env.tod, day = tod > 8 && tod < 18.5;
    for (const [id, v] of this.live) {
      const d = ctx.playerDistance(v.pos.x, v.pos.z);
      if (v.remote || v.role !== 'parked') { this.live.delete(id); if (!v.remote) { this.taken.set(id, ctx.now); this.onTaken(v); } } else if (d > (v.data.ring ? TRAFFIC.ring.keep : TRAFFIC.parkedKeep)) { this.live.delete(id); ctx.g.vehicles.remove(v); }
    }
    for (const [id, t] of this.taken) if (ctx.now - t > 240) this.taken.delete(id);
    const list: { s: Slot; d: number }[] = [];
    this.missing.length = 0;
    for (let i = Math.floor((f.x - R) / CELL); i <= Math.floor((f.x + R) / CELL); i++) for (let j = Math.floor((f.z - R) / CELL); j <= Math.floor((f.z + R) / CELL); j++) {
      const c = this.cells.get((i + 512) * 1024 + j + 512);
      if (!c) { this.missing.push([i, j]); continue; }
      for (const s of c) {
        const d = Math.hypot(s.x - f.x, s.z - f.z);
        if (d < (s.ring ? TRAFFIC.ring.spawn : R) && s.rank < (s.ring ? (day ? TRAFFIC.ring.day : TRAFFIC.ring.night) : s.bike ? (day ? 0.9 : 0.45) : s.street ? (day ? 0.32 : 0.5) : day ? 0.62 : 0.16) && (!s.bike || this.flat(s))) list.push({ s, d });
      }
    }
    list.sort((a, b) => a.d - b.d);
    this.near = list.filter(q => !q.s.ring).map(q => q.s);
    this.around = list.filter(q => q.s.ring).map(q => q.s);
  }

  private cell(i: number, j: number): Slot[] {
    const k = (i + 512) * 1024 + j + 512;
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = this.build(i * CELL, j * CELL)));
    return c;
  }
  private build(x0: number, z0: number): Slot[] {
    const { ctx } = this, { graph } = ctx, { map } = ctx.g, out: Slot[] = [], x1 = x0 + CELL, z1 = z0 + CELL, p = { x: 0, z: 0 };
    const add = (x: number, z: number, h: number, bike: boolean, street: boolean, gap: number, ring = false) => {
      if (x < x0 || x >= x1 || z < z0 || z >= z1 || !map.inWorld(x, z, 40) || map.buildingAt(x, z)) return;
      if (!bike) { const c = Math.cos(h) * 1.9, s = Math.sin(h) * 1.9; if (map.buildingAt(x + c, z + s) || map.buildingAt(x - c, z - s)) return; }
      for (const o of out) if ((o.x - x) ** 2 + (o.z - z) ** 2 < gap * gap) return;
      out.push({ id: `${Math.round(x * 5)}_${Math.round(z * 5)}`, x, z, h, bike, street, rank: (hash2(x, z) % 997) / 997, ...(ring && { ring }) });
    };
    /** Same for the ring around the Oval, whose parts follow one another. */
    const offRing = (x: number, z: number, h: number) => {
      const c = Math.cos(h), q = Math.sin(h);
      for (const e of map.edgeGrid.query(x - 6, z - 6, x + 6, z + 6)) if (isDrive(e.cls) && !graph.ring[e.i]) for (const [u, w] of CORNERS) if (map.project(e, x + c * u - q * w, z + q * u + c * w).dist < Math.min(e.w / 2, 9) + 0.3) return false;
      return true;
    };
    /** The whole car stays out of the lanes of every street and aisle except the one it is parked along. */
    const offRoad = (x: number, z: number, h: number, own: number) => {
      const c = Math.cos(h), q = Math.sin(h);
      for (const e of map.edgeGrid.query(x - 6, z - 6, x + 6, z + 6)) {
        if (e.i === own || !isDrive(e.cls)) continue;
        const need = Math.min(e.w / 2, e.cls >= Cls.Service ? 2.7 : 9) + 0.1;
        for (const [u, w] of CORNERS) if (map.project(e, x + c * u - q * w, z + q * u + c * w).dist < need) return false;
      }
      return true;
    };
    for (const e of map.edgeGrid.query(x0, z0, x1, z1)) {
      if (graph.mall[e.i]) continue;
      if (graph.ring[e.i]) { // one row along the outer kerb, which is on the right, clear of paths that cross
        const d = e.i * 2 + (e.oneway < 0 ? 1 : 0), ends = (d & 1 ? [e.b, e.a] : [e.a, e.b]).map(n => (graph.degree(n) > 2 ? 10 : 3.2));
        for (let s = ends[0]; s < e.len - ends[1]; s += 6.4) {
          graph.point(d, s, e.w / 2 - 0.92, p);
          const h = graph.heading(d, s), c = Math.cos(h), q = Math.sin(h);
          const crossed = map.edgeGrid.query(p.x - 5, p.z - 5, p.x + 5, p.z + 5);
          let free = true;
          for (const o of crossed) if (!isDrive(o.cls)) { const m = map.project(o, p.x, p.z); if (m.dist < 3.6 && Math.abs(Math.cos(m.heading) * q - Math.sin(m.heading) * c) > 0.5) { free = false; break; } }
          if (free && offRing(p.x, p.z, h)) add(p.x, p.z, h, false, true, 5.6, true);
        }
        continue;
      }
      if (e.cls === Cls.Residential && !e.oneway && e.w >= 8.5 && e.len > 14 && !e.bridge) {
        const ends = [e.a, e.b].map(n => (graph.degree(n) > 2 ? 10 : 4.5));
        for (const side of [0, 1]) for (let s = side ? ends[1] : ends[0]; s < e.len - (side ? ends[0] : ends[1]); s += 6.4) { graph.point(e.i * 2 + side, s, e.w / 2 - 0.82, p); const h = graph.heading(e.i * 2 + side, s); if (offRoad(p.x, p.z, h, e.i)) add(p.x, p.z, h, false, true, 5.6); }
      } else if (e.cls === Cls.ParkingAisle && e.len > 8) {
        for (const side of [0, 1]) for (let s = 4; s < e.len - 4; s += 2.75) {
          graph.point(e.i * 2 + side, s, Math.max(e.w / 2, 2.7) + 2.7, p);
          const h = graph.heading(e.i * 2 + side, s) + (hash2(p.x, p.z) & 1 ? Math.PI / 2 : -Math.PI / 2);
          if (map.areasAt(p.x, p.z).some(a => a.kind === 'parking') && offRoad(p.x, p.z, h, -1)) add(p.x, p.z, h, false, false, 2.6);
        }
      }
    }
    for (const a of map.areaGrid.query(x0, z0, x1, z1)) {
      if (a.kind !== 'stall') continue;
      const r = a.rings[0];
      let li = 0, long = 0, cx = 0, cz = 0;
      const n = r.length / 2 - 1;
      for (let i = 0; i < n; i++) { cx += r[i * 2] / n; cz += r[i * 2 + 1] / n; const l = Math.hypot(r[i * 2 + 2] - r[i * 2], r[i * 2 + 3] - r[i * 2 + 1]); if (l > long) { long = l; li = i; } }
      const h = Math.atan2(r[li * 2 + 3] - r[li * 2 + 1], r[li * 2 + 2] - r[li * 2]), ux = Math.cos(h), uz = Math.sin(h);
      let lo = 1e9, hi = -1e9;
      for (let i = 0; i < n; i++) { const w = -(r[i * 2] - cx) * uz + (r[i * 2 + 1] - cz) * ux; lo = Math.min(lo, w); hi = Math.max(hi, w); }
      const depth = hi - lo, across = depth > 3.8, step = across && long > 7.8 ? 2.75 : long > 9 ? 6.2 : long, count = Math.max(1, Math.floor(long / step));
      for (let i = 0; i < count; i++) { const t = (i + 0.5 - count / 2) * step; const x = cx + ux * t, z = cz + uz * t, q = across && long > 7.8 ? h + Math.PI / 2 : h; if (offRoad(x, z, q, -1)) add(x, z, q, false, false, 2.3); }
    }
    this.racks ??= map.props.filter(q => q.kind === 'bicycle_parking');
    for (const q of this.racks) if (q.x >= x0 && q.x < x1 && q.z >= z0 && q.z < z1) {
      const h = q.dir !== undefined ? ((q.dir - 90) * Math.PI) / 180 : (hash2(q.x, q.z) % 314) / 100, n = 2 + (hash2(q.z, q.x) % 4);
      for (let i = 0; i < n; i++) { const t = (i - (n - 1) / 2) * 0.75; add(q.x - Math.sin(h) * t, q.z + Math.cos(h) * t, h, true, false, 0.6); }
    }
    return out;
  }
  clear(x: number, z: number, r: number) { for (const [id, v] of [...this.live]) if (!v.remote && Math.hypot(v.pos.x - x, v.pos.z - z) < r) { this.live.delete(id); this.taken.set(id, this.ctx.now); this.ctx.g.vehicles.remove(v); } }
  get count() { return this.live.size; }
}
