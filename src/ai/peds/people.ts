import { thrift } from '../../core/thrift';
import type * as THREE from 'three';
import { Cls, type RoadEdge } from '../../core/mapdata';
import type { Character } from '../../core/types';
import { HARMLESS, PEDS, SOCIAL } from '../config';
import type { Ctx } from '../context';
import { isDrive } from '../road/graph';
import { Ped, type Spot } from './ped';
import { Social } from './social';
import { Tours } from './tours';
import { FOOT_MASK } from './walker';

/** Height of a path with a level of its own: on a bridge, in an underpass or above one. */
function pathY(e: RoadEdge, s: number): number { const y = e.y!, c = e.cum; let i = 1; while (i < c.length - 1 && c[i] < s) i++; return y[i - 1] + (y[i] - y[i - 1]) * Math.max(0, Math.min(1, (s - c[i - 1]) / (c[i] - c[i - 1] || 1))); }

/** The crowd around the player: numbers, gatherings, and who notices what. */
export class People {
  readonly peds = new Map<Character, Ped>();
  readonly tours: Tours;
  readonly social: Social;
  private target = 0; private weights: { i: number; w: number }[] = []; private spots: Spot[] = []; private allSpots: Spot[] | null = null;
  private nextCensus = 0; private nextSpawn = 0; private fill = 0; /** few people close by: put the next ones there */ private empty = false; /** how many more may come */ private room = 0; private last = { x: 1e9, z: 1e9 }; private foreign = new WeakSet<Character>();

  constructor(readonly ctx: Ctx) {
    const ev = ctx.g.events;
    this.social = new Social(ctx, this.peds, (x, z, h) => this.make(x, z, h));
    this.tours = new Tours(ctx, (x, z, h) => this.make(x, z, h));
    ev.on('characterSpawn', c => { if (c.remote) this.foreign.add(c); });
    ev.on('characterRemove', c => { const p = this.peds.get(c); if (p) { p.dispose(); this.peds.delete(c); } });
    ev.on('knocked', e => this.alarm(e.char.pos.x, e.char.pos.z, 22, 0.55, e.char));
    ev.on('vehicleWrecked', e => this.alarm(e.vehicle.pos.x, e.vehicle.pos.z, 45, 1.1));
    ev.on('impact', e => { if (e.strength > 7) this.alarm(e.pos.x, e.pos.z, 20, 0.35); });
    ev.on('gadgetFired', e => { if (e.by.kind === 'player' && !HARMLESS.test(e.id)) this.alarm(e.from.x, e.from.z, 16, 0.5, e.by); });
  }

  private alarm(x: number, z: number, r: number, scare: number, except?: Character) {
    for (const p of this.peds.values()) if (p.c !== except && Math.hypot(p.c.pos.x - x, p.c.pos.z - z) < r) p.alarm(x, z, scare);
  }
  /** Make a loose character (an evicted driver, say) one of the crowd. */
  take(c: Character, scared: boolean) {
    if (this.peds.has(c) || c.kind === 'player' || c.remote) return;
    c.data.ai = 'ped';
    const p = new Ped(this.ctx, c), f = this.ctx.focus;
    p.social = this.social;
    this.peds.set(c, p);
    if (!p.rejoin()) p.settle('idleLook', 6);
    if (scared) { if (c.vehicle) p.after = () => p.complain(f.x, f.z, 4); else p.complain(f.x, f.z, 4); } // still climbing out: first things first
  }

  /** Stop directing somebody without removing them. */
  let(c: Character) { const p = this.peds.get(c); if (p) { this.social.forget(p); p.dispose(); this.peds.delete(c); c.face(null); c.stopAction(); } }

  private census() {
    const { ctx } = this, { graph, g } = ctx, f = ctx.focus, R = PEDS.spawnMax;
    let len = 0;
    this.weights.length = 0;
    for (const i of graph.malls) { // people walk along the sides of a mall as they do on any other path
      const e = g.map.edges[i], k = e.pts.length >> 2, d = Math.hypot(e.pts[k * 2] - f.x, e.pts[k * 2 + 1] - f.z), w = e.len * 1.6;
      if (d < R + e.len / 2 && e.len > 6) { len += w; this.weights.push({ i, w }); }
    }
    for (const e of g.map.edgeGrid.query(f.x - R, f.z - R, f.x + R, f.z + R)) {
      if (!(FOOT_MASK & (1 << e.cls)) || (e.tunnel && !e.low) || e.len < 4) continue;
      const k = e.pts.length >> 2, d = Math.hypot(e.pts[k * 2] - f.x, e.pts[k * 2 + 1] - f.z);
      if (d > R + e.len / 2 || graph.blocked(e.i)) continue;
      const w = e.len * (e.cls === Cls.Pedestrian ? 3 : e.cls === Cls.Residential ? (e.sidewalk && e.sidewalk !== 'no' && e.sidewalk !== 'separate' ? 0.5 : 0) : isDrive(e.cls) || e.cls === Cls.Crossing ? 0 : e.cls === Cls.Steps ? 0.3 : 1);
      if (w > 0) { len += w; this.weights.push({ i: e.i, w: w * (d < 50 ? 2.6 : d < 75 ? 1.5 : 0.7) }); } // most of them where the player is
    }
    const zone = ctx.zones.at(f.x, f.z), busy = ctx.zones.people(zone);
    let near = 0;
    for (const p of this.peds.values()) if (ctx.playerDistance(p.c.pos.x, p.c.pos.z) < 50) near++;
    this.empty = near < SOCIAL.near * Math.min(1, busy);
    this.target = Math.round(Math.min(PEDS.max, len * PEDS.perMetre * busy * (zone === 'downtown' ? 3 : 1.6)) * Math.min(1, busy + 0.25) * ctx.budget * g.ai.density.peds);
    if (ctx.riding) this.target = Math.max(Math.min(this.target, 30), this.target - ctx.riding); // some of them ride
    if (!this.allSpots) this.allSpots = collectSpots(ctx);
    this.spots = this.allSpots.filter(s => Math.hypot(s.x - f.x, s.z - f.z) < R);
  }
  private population(): number {
    const f = this.ctx.focus;
    let n = 0;
    for (const c of this.ctx.g.characters.all) if (c.kind === 'ped' && !c.vehicle && Math.hypot(c.pos.x - f.x, c.pos.z - f.z) < PEDS.keep) n++;
    return n;
  }

  update(dt: number) {
    const { ctx } = this, f = ctx.focus, { calm } = thrift(ctx.g);
    for (const p of this.peds.values()) {
      if (p.c.remote) { p.dispose(); this.peds.delete(p.c); this.foreign.add(p.c); continue; }
      if ((p.think -= dt) > 0) continue;
      const near = p.state === 'dive' || ctx.playerDistance(p.c.pos.x, p.c.pos.z) < Math.min(PEDS.nearRange, calm), step = near ? PEDS.thinkNear : PEDS.thinkFar;
      p.update(step);
      p.think = Math.max(0, p.think + step);
    }
    this.social.update(dt);
    if (ctx.now >= this.nextCensus || Math.hypot(f.x - this.last.x, f.z - this.last.z) > 70) { // at once after a jump: the old numbers do not hold here
      this.nextCensus = ctx.now + 1.7;
      if (Math.hypot(f.x - this.last.x, f.z - this.last.z) > 70) this.fill = 90;
      this.last = { x: f.x, z: f.z };
      this.census(); this.retire(); this.adopt(); this.tours.update();
    }
    if (!ctx.g.ai.enabled || ctx.g.interiors.current) return;
    if (this.fill > 0 || ctx.now >= this.nextSpawn) {
      this.nextSpawn = ctx.now + 0.18;
      const tries = this.fill > 0 ? 5 : 2;
      for (let i = 0; i < tries; i++) { this.room = this.target - this.population(); if (this.room <= 0) { this.fill = 0; break; } this.fill = Math.max(0, this.fill - 1); this.spawn(this.fill > 0); }
    }
  }

  // ── population ──
  private spawn(arriving: boolean): boolean {
    const { ctx } = this, { g, graph } = ctx, f = ctx.focus, min = arriving ? 10 : PEDS.spawnMin;
    const place = (x: number, z: number) => { const d = Math.hypot(x - f.x, z - f.z); return d > min && d < PEDS.spawnMax && ctx.obstacles.clear(x, z, 0.8) && (arriving || !ctx.visible(x, g.map.height(x, z), z, PEDS.visibleRange)) && !g.map.buildingAt(x, z); };
    if (ctx.rnd() < 0.14 && this.social.bench(place)) return true;
    if (this.empty && ctx.rnd() < 0.55 && this.social.lawn(place, this.room)) return true;
    if (this.spots.length && ctx.rnd() < 0.3) {
      const s = ctx.rnd.pick(this.spots), a = ctx.rnd() * 6.28, r = s.kind === 'bench' ? 0 : ctx.jitter(0.5, s.kind === 'plaza' ? 7 : 3.5), x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      if (s.kind === 'bench') return this.social.spawnSitting(s, place);
      if (!place(x, z) || g.map.onEdge(x, z)) return false;
      if (ctx.rnd() < 0.7) return this.social.gather(x, z, place, this.room);
      const p = this.make(x, z, s.heading ?? a);
      p.settle(ctx.rnd() < 0.5 ? 'phone' : s.kind === 'cafe' ? 'drink' : 'idleLook', ctx.jitter(12, 45));
      return true;
    }
    const w = ctx.pick(this.weights, q => q.w);
    if (!w) return false;
    const e = g.map.edges[w.i], s0 = ctx.jitter(0.05, 0.95) * e.len, m = graph.point(e.i * 2, s0, 0, { x: 0, z: 0 }), here = Math.cos(graph.heading(e.i * 2, s0) - Math.atan2(f.z - m.z, f.x - m.x)) > 0, d = e.i * 2 + (here === ctx.rnd() < 0.72 ? 0 : 1), s = d & 1 ? e.len - s0 : s0, // most of them come our way
       side = ctx.rnd() < 0.5 ? 1 : -1, off = isDrive(e.cls) ? side * (e.w / 2 + 0.95) : ctx.jitter(-0.3, 0.3) * e.w, q = graph.point(d, s, off, { x: 0, z: 0 });
    if (!place(q.x, q.z) || g.map.onEdge(q.x, q.z, 0b11_1111, 0)) return false; // never in the road
    // on campus by day, visitors are shown around
    if (!isDrive(e.cls) && !e.bridge && this.target > 24 && this.room > 8 && Math.hypot(q.x - f.x, q.z - f.z) > 50 && ctx.g.env.tod > 9 && ctx.g.env.tod < 18 && ctx.zones.at(f.x, f.z) !== 'downtown' && this.tours.spawn(q.x, q.z, graph.heading(d, s))) return true;
    const p = this.make(q.x, q.z, graph.heading(d, s), e.y ? g.physics.groundY(q.x, q.z, pathY(e, d & 1 ? e.len - s : s), 1) ?? undefined : g.map.height(q.x, q.z) + 0.05);
    p.walker.wander(d, s);
    // some people walk together
    if (ctx.rnd() < SOCIAL.pairs && p.pace < 2 && !isDrive(e.cls) && e.w > 1.7) this.social.together(p, (x, z) => !g.map.buildingAt(x, z) && !g.map.onEdge(x, z, 0b11_1111, 0));
    return true;
  }
  private make(x: number, z: number, heading: number, y?: number): Ped {
    const c = this.ctx.g.characters.spawn({ kind: 'ped', pos: { x, y, z }, heading });
    c.data.ai = 'ped';
    const p = new Ped(this.ctx, c);
    p.social = this.social;
    this.peds.set(c, p);
    return p;
  }
  private retire() {
    const { ctx } = this;
    let extra = this.population() - this.target - 8;
    for (const p of this.peds.values()) {
      const c = p.c, d = ctx.playerDistance(c.pos.x, c.pos.z);
      if (d > PEDS.keep || c.pos.y < ctx.g.map.height(c.pos.x, c.pos.z) - 6 || (d > 40 && (extra > 0 && !p.lead /* not out of the middle of a tour */ || p.walker.stuck > 7 || c.dead) && !ctx.visible(c.pos.x, c.pos.y, c.pos.z, 170))) { extra--; this.remove(c); }
      else if (c.dead && !ctx.visible(c.pos.x, c.pos.y, c.pos.z, 60)) this.remove(c);
    }
  }
  remove(c: Character) { const p = this.peds.get(c); if (p) { this.social.forget(p); p.dispose(); this.peds.delete(c); } this.ctx.g.characters.remove(c); }
  private adopt() {
    for (const c of this.ctx.g.characters.all) if (!c.remote && c.kind === 'ped' && !c.vehicle && !this.peds.has(c) && this.foreign.has(c)) { this.foreign.delete(c); this.take(c, false); }
  }
  clear(x: number, z: number, r: number) { for (const c of [...this.peds.keys()]) if (Math.hypot(c.pos.x - x, c.pos.z - z) < r) this.remove(c); }

  /** People close enough to notice something at p, nearest first. */
  around(p: THREE.Vector3, r: number): Ped[] {
    const out: { p: Ped; d: number }[] = [];
    for (const q of this.peds.values()) { if (!q.free) continue; const d = Math.hypot(q.c.pos.x - p.x, q.c.pos.z - p.z); if (d < r) out.push({ p: q, d }); }
    return out.sort((a, b) => a.d - b.d).map(o => o.p);
  }
}

/** Places where people stop: benches, cafe fronts, plazas and libraries. */
function collectSpots(ctx: Ctx): Spot[] {
  const { map } = ctx.g, out: Spot[] = [];
  for (const p of map.props) if (p.kind === 'bench') { const e = map.nearestEdge(p.x, p.z, FOOT_MASK, 32), h = p.dir !== undefined ? ((p.dir - 90) * Math.PI) / 180 : e ? Math.atan2(e.z - p.z, e.x - p.x) : 0; out.push({ x: p.x, z: p.z, kind: 'bench', heading: h }); }
  for (const p of map.pois) if (/cafe|fast_food|ice_cream|restaurant|bar$|library|bus_station|marketplace/.test(p.kind)) {
    // businesses are mapped inside their building: use the pavement outside
    const e = map.nearestEdge(p.x, p.z, FOOT_MASK, 32);
    if (e && !isDrive(e.edge.cls)) out.push({ x: e.x, z: e.z, kind: 'cafe' });
  }
  for (const a of map.areas) if (a.kind === 'plaza') { const x = (a.bbox[0] + a.bbox[2]) / 2, z = (a.bbox[1] + a.bbox[3]) / 2; if (!map.buildingAt(x, z)) out.push({ x, z, kind: 'plaza' }); }
  return out;
}
