import { Cls } from '../../core/mapdata';
import { CLASSES } from '../config';
import type { Ctx } from '../context';
import { clamp, smooth } from '../geom';
import { BIKE_MASK } from '../road/graph';
import type { RouteSource } from '../road/path';
import { Wander } from './wander';

interface Place { x: number; z: number; home: boolean }
/** One way through campus, with points every few metres to find where it passes the player. */
interface Flow { d: number[]; /** metres along the way where each part begins */ at: number[]; s0: number; len: number; homeward: boolean; x: Float32Array; z: Float32Array }
/** Where a group of riders comes in. */
export interface Start { d: number; s: number; way: number[]; /** direct distance to the player */ r: number }

/** Distance between the points of a flow, m. */
const DOT = 12;

/** How much of a rush there is at this hour, 0 to 1: classes begin on the hour, and everybody sets off about ten minutes before. */
export function rush(tod: number): number {
  const h = Math.floor(tod), m = (tod - h) * 60;
  if (h >= CLASSES.first && h <= CLASSES.last && m > CLASSES.from) return smooth((m - CLASSES.from) / 3);
  if (h > CLASSES.first && h <= CLASSES.last + 1 && m < CLASSES.until) return 1 - smooth((m - 2) / (CLASSES.until - 2));
  return 0;
}

/** Follows a way to its end and rides on wherever the road leads from there, or from where somebody was pushed off it. */
class Commute implements RouteSource {
  private then: Wander;
  constructor(ctx: Ctx, private way: number[]) { this.then = new Wander(ctx, 'bike'); }
  next(last: number): number { const i = this.way.indexOf(last); return i >= 0 && i + 1 < this.way.length ? this.way[i + 1] : this.then.next(last); }
}

/**
 * The stream of bicycles between classes: from the dorms to the Quad, White Plaza and the engineering quad, between those, and home
 * again later in the day. The ways are worked out once, a few milliseconds at a time, and only the ones that pass the player are used.
 */
export class Classes {
  private places: Place[] | null = null; private pairs: [Place, Place][] = []; private flows: Flow[] = [];
  private near: { f: Flow; /** metres along it at the closest point */ s: number; w: number }[] = []; private seen = { x: 1e9, z: 1e9, n: 0 }; private wait = 0;
  constructor(private ctx: Ctx) {}

  /** 0 to 1, and 0 where no way passes. */
  get rush(): number { const { env } = this.ctx.g; return this.near.length ? rush(env.tod) * (env.weather === 'rain' ? 0.5 : 1) : 0; }

  /** Once per frame: work out one more way now and then. */
  tick() {
    if (this.places && !this.pairs.length || this.wait-- > 0) return;
    this.wait = 3;
    if (!this.places) { this.places = this.gather(); this.pairs = this.match(this.places); return; }
    const [a, b] = this.pairs.pop()!, f = this.flow(a, b);
    if (f) this.flows.push(f);
  }
  /** Which ways pass the player? */
  update() {
    const f = this.ctx.focus;
    if (Math.hypot(f.x - this.seen.x, f.z - this.seen.z) < 30 && this.seen.n === this.flows.length) return;
    this.seen = { x: f.x, z: f.z, n: this.flows.length };
    this.near = [];
    for (const q of this.flows) {
      if (q.d.some(d => this.ctx.graph.walls.has(d >> 1))) continue; // not known when the way was made
      let best = 1e9, k = 0;
      for (let i = 0; i < q.x.length; i++) { const d = Math.hypot(q.x[i] - f.x, q.z[i] - f.z); if (d < best) { best = d; k = i; } }
      if (best < CLASSES.reach) this.near.push({ f: q, s: k * DOT, w: 1.15 - best / CLASSES.reach });
    }
  }
  /** A spot on one of those ways from which riders will soon pass the player. With `arriving` they may already be close, or past. */
  start(arriving: boolean): Start | null {
    const { ctx } = this, { graph } = ctx, tod = ctx.g.env.tod, home = 0.12 + 0.76 * smooth((tod - 9) / 7.5), p = ctx.focus;
    const n = ctx.pick(this.near, q => q.w * (q.f.homeward ? home : 1 - home));
    if (!n) return null;
    const s = n.s - (arriving ? ctx.jitter(-50, 110) : ctx.jitter(55, 150));
    if (s < 4 || s > n.f.len - 8) return null;
    let i = n.f.d.length - 1;
    while (i > 0 && n.f.at[i] > s) i--;
    const d = n.f.d[i], on = s - n.f.at[i] + (i ? 0 : n.f.s0), len = graph.edge(d).len;
    if (on < 1 || on > len - 1.5) return null;
    const q = graph.point(d, on, 0, { x: 0, z: 0 });
    return { d, s: on, way: n.f.d, r: Math.hypot(q.x - p.x, q.z - p.z) };
  }
  route(way: number[]): RouteSource { return new Commute(this.ctx, way); }

  // ── the map ──
  private gather(): Place[] {
    const { map } = this.ctx.g, out: Place[] = [], homes = new Map<string, { x: number; z: number; n: number }>();
    const find = (re: RegExp) => map.pois.find(p => re.test(p.name ?? '')) ?? (b => b && { x: b.cx, z: b.cz })(map.buildings.find(b => re.test(b.name ?? '')));
    // the Quad, the engineering quad, White Plaza, and lecture halls between them
    for (const q of [{ x: 0, z: 0 }, find(/^Jen-Hsun Huang|Huang Engineering/), find(/^White Memorial Fountain|^The Claw/), find(/Hewlett Teaching/), find(/^Green Library/)]) if (q) out.push({ x: q.x, z: q.z, home: false });
    for (const b of map.buildings) {
      if (b.use !== 'dorm' || b.part || Math.hypot(b.cx, b.cz) > CLASSES.far) continue;
      const k = `${Math.round(b.cx / 170)},${Math.round(b.cz / 170)}`, h = homes.get(k) ?? { x: 0, z: 0, n: 0 };
      h.x += b.cx; h.z += b.cz; h.n++; homes.set(k, h);
    }
    for (const h of homes.values()) out.push({ x: h.x / h.n, z: h.z / h.n, home: true });
    return out;
  }
  private match(all: Place[]): [Place, Place][] {
    const out: [Place, Place][] = [];
    for (const a of all) for (const b of all) if (a !== b && !(a.home && b.home) && Math.hypot(a.x - b.x, a.z - b.z) > 180) out.push([a, b]);
    // in no particular order, so that every part of campus soon has some
    for (let i = out.length - 1; i > 0; i--) { const j = this.ctx.rnd.int(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }
  private flow(a: Place, b: Place): Flow | null {
    const { ctx } = this, { graph } = ctx, good = graph.good('bike'), r = ctx.router.route(a, b, { mask: BIKE_MASK, oneway: true, maxNodes: 9000, cost: comfort });
    if (!r || r.len < 150 || r.len > Math.hypot(a.x - b.x, a.z - b.z) * 2.6 + 200) return null;
    // the ends may be dead ends; in between there must be no wall and no private yard
    const list = r.d.slice();
    while (list.length && !good[list[0]]) { list.shift(); r.s0 = 0; }
    while (list.length && !good[list[list.length - 1]]) list.pop();
    if (list.length < 3 || list.some(d => !good[d])) return null;
    const at: number[] = []; let len = 0;
    for (let i = 0; i < list.length; i++) { at.push(len); len += graph.edge(list[i]).len - (i ? 0 : r.s0); }
    const n = Math.floor(len / DOT) + 1, x = new Float32Array(n), z = new Float32Array(n), p = { x: 0, z: 0 };
    for (let i = 0, k = 0; i < n; i++) { const s = i * DOT; while (k < list.length - 1 && at[k + 1] <= s) k++; graph.point(list[k], s - at[k] + (k ? 0 : r.s0), 0, p); x[i] = p.x; z[i] = p.z; }
    return { d: list, at, s0: r.s0, len, homeward: b.home, x, z };
  }
}
/** What cyclists like: malls and cycle paths, then quiet streets. */
const comfort = (cls: number) => (cls === Cls.Cycleway || cls === Cls.Pedestrian ? 0.85 : cls === Cls.Residential || cls === Cls.Crossing ? 1 : cls === Cls.Service ? 1.3 : cls === Cls.Tertiary ? 1.25 : 3);
/** Riders in a group, mostly one or two. */
export const groupSize = (ctx: Ctx) => { const r = ctx.rnd(); return r < 0.35 ? 1 : r < 0.68 ? 2 : r < 0.88 ? 3 : clamp(4, 1, CLASSES.group); };
