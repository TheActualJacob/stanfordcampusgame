import type * as THREE from 'three';
import { Cls } from '../../core/mapdata';
import type { Character, Vehicle } from '../../core/types';
import { PEDS } from '../config';
import type { Ctx } from '../context';
import { isDrive } from '../road/graph';
import { RoadDriver } from '../traffic/driver';
import { Ped, type Spot } from './ped';
import { FOOT_MASK } from './walker';

/** The crowd around the player: numbers, gatherings, and who notices what. */
export class People {
  readonly peds = new Map<Character, Ped>();
  private target = 0; private weights: { i: number; w: number }[] = []; private spots: Spot[] = []; private allSpots: Spot[] | null = null;
  private nextCensus = 0; private nextSpawn = 0; private nextThreat = 0; private fill = 0; private last = { x: 1e9, z: 1e9 }; private foreign = new WeakSet<Character>(); private struck = new Map<Character, number>();

  constructor(readonly ctx: Ctx) {
    const ev = ctx.g.events;
    ev.on('characterSpawn', c => { if (c.remote) this.foreign.add(c); });
    ev.on('characterRemove', c => { const p = this.peds.get(c); if (p) { p.dispose(); this.peds.delete(c); } });
    ev.on('knocked', e => this.alarm(e.char.pos.x, e.char.pos.z, 22, 0.55, e.char));
    ev.on('vehicleWrecked', e => this.alarm(e.vehicle.pos.x, e.vehicle.pos.z, 45, 1.1));
    ev.on('impact', e => { if (e.strength > 7) this.alarm(e.pos.x, e.pos.z, 20, 0.35); });
    ev.on('gadgetFired', e => { if (e.by.kind === 'player') this.alarm(e.from.x, e.from.z, 16, 0.5, e.by); });
  }

  private alarm(x: number, z: number, r: number, scare: number, except?: Character) {
    for (const p of this.peds.values()) if (p.c !== except && Math.hypot(p.c.pos.x - x, p.c.pos.z - z) < r) p.alarm(x, z, scare);
  }
  /** Make a loose character (an evicted driver, say) one of the crowd. */
  take(c: Character, scared: boolean) {
    if (this.peds.has(c) || c.kind === 'player' || c.remote) return;
    c.data.ai = 'ped';
    const p = new Ped(this.ctx, c), f = this.ctx.focus;
    this.peds.set(c, p);
    if (!p.rejoin()) p.settle('idleLook', 6);
    if (scared) { if (p.nerve > 0.5) p.complain(f.x, f.z, 4); else p.flee(f.x, f.z, 6); }
  }

  /** Stop directing somebody without removing them. */
  let(c: Character) { const p = this.peds.get(c); if (p) { p.dispose(); this.peds.delete(c); c.face(null); c.stopAction(); } }

  private census() {
    const { ctx } = this, { graph, g } = ctx, f = ctx.focus, R = PEDS.spawnMax;
    let len = 0;
    this.weights.length = 0;
    for (const e of g.map.edgeGrid.query(f.x - R, f.z - R, f.x + R, f.z + R)) {
      if (!(FOOT_MASK & (1 << e.cls)) || e.tunnel || e.len < 4) continue;
      const k = e.pts.length >> 2, d = Math.hypot(e.pts[k * 2] - f.x, e.pts[k * 2 + 1] - f.z);
      if (d > R + e.len / 2 || graph.blocked(e.i)) continue;
      const w = e.len * (e.cls === Cls.Pedestrian ? 3 : e.cls === Cls.Residential ? (e.sidewalk && e.sidewalk !== 'no' && e.sidewalk !== 'separate' ? 0.5 : 0) : isDrive(e.cls) || e.cls === Cls.Crossing ? 0 : e.cls === Cls.Steps ? 0.3 : 1);
      if (w > 0) { len += w; this.weights.push({ i: e.i, w }); }
    }
    const zone = ctx.zones.at(f.x, f.z), busy = ctx.zones.people(zone);
    this.target = Math.round(Math.min(PEDS.max, len * PEDS.perMetre * busy * (zone === 'downtown' ? 3 : 1.6)) * Math.min(1, busy + 0.25) * ctx.budget * g.ai.density.peds);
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
    const { ctx } = this, f = ctx.focus;
    for (const p of this.peds.values()) {
      if (p.c.remote) { p.dispose(); this.peds.delete(p.c); this.foreign.add(p.c); continue; }
      if ((p.think -= dt) > 0) continue;
      const near = p.state === 'dive' || ctx.playerDistance(p.c.pos.x, p.c.pos.z) < PEDS.nearRange, step = near ? PEDS.thinkNear : PEDS.thinkFar;
      p.update(step);
      p.think = Math.max(0, p.think + step);
    }
    if ((this.nextThreat -= dt) <= 0) { this.nextThreat = 0.1; this.threats(); }
    if (ctx.now >= this.nextCensus) {
      this.nextCensus = ctx.now + 1.7;
      if (Math.hypot(f.x - this.last.x, f.z - this.last.z) > 70) this.fill = 90;
      this.last = { x: f.x, z: f.z };
      this.census(); this.retire(); this.adopt();
    }
    if (!ctx.g.ai.enabled || ctx.g.interiors.current) return;
    if (this.fill > 0 || ctx.now >= this.nextSpawn) {
      this.nextSpawn = ctx.now + 0.18;
      const tries = this.fill > 0 ? 5 : 2;
      for (let i = 0; i < tries; i++) { if (this.population() >= this.target) { this.fill = 0; break; } this.fill = Math.max(0, this.fill - 1); this.spawn(this.fill > 0); }
    }
  }

  // ── cars about to hit people ──
  private threats() {
    const { ctx } = this, list = ctx.obstacles;
    for (const v of ctx.g.vehicles.all) {
      const sp = Math.hypot(v.vel.x, v.vel.z);
      if (sp < 1.6 || ctx.playerDistance(v.pos.x, v.pos.z) > 130) continue;
      const d = RoadDriver.of.get(v), lawful = d?.style.lawful && d.mode === 'car';
      const ux = v.vel.x / sp, uz = v.vel.z / sp, hl = v.spec.size[0] / 2, hw = v.spec.size[2] / 2, small = v.spec.size[2] < 0.9, reach = sp * 1.15 + 1;
      for (const o of list.near(v.pos.x + ux * reach * 0.5, v.pos.z + uz * reach * 0.5, reach * 0.5 + hl + 2)) {
        const c = o.char;
        if (!c || Math.abs(o.y - v.pos.y) > 2.5) continue;
        const rx = o.x - v.pos.x, rz = o.z - v.pos.z, along = rx * ux + rz * uz, side = -rx * uz + rz * ux, p = this.peds.get(c);
        if (p && !lawful && !small && sp > PEDS.diveSpeed && along > hl * 0.5 && along - hl < sp * 1.05 && Math.abs(side) < hw + 1.15 && p.free) {
          // reaction time: the bold leave it late, and nobody is perfect at close range
          const eta = (along - hl) / sp;
          if (eta < 0.95 - p.nerve * 0.35 && (eta > 0.22 || ctx.rnd() < 0.25)) { p.dive(v.vel.x, v.vel.z, side >= 0 ? 1 : -1); if (v.driver?.kind === 'player') ctx.g.events.emit('nearMiss', { vehicle: v }); }
        }
        // fallback if the characters system has not already knocked them over
        if (c.kind !== 'player' && !c.remote && !c.down && sp > (small ? 4 : 3) && !lawful) {
          const h = v.heading, fx = rx * Math.cos(h) + rz * Math.sin(h), fz = -rx * Math.sin(h) + rz * Math.cos(h);
          if (Math.abs(fx) < hl + 0.35 && Math.abs(fz) < hw + 0.3) {
            const n = (this.struck.get(c) ?? 0) + 1;
            this.struck.set(c, n);
            if (n >= 2) { this.struck.delete(c); c.knock(v.vel.clone().multiplyScalar(0.55).setY(Math.min(4.5, 1.5 + sp * 0.18)), Math.min(5, 2 + sp * 0.12)); this.onStruck?.(c, v, sp); }
          } else this.struck.delete(c);
        }
      }
    }
  }
  /** A vehicle knocked somebody down and nobody else reported it. */
  onStruck: ((c: Character, v: Vehicle, speed: number) => void) | null = null;

  // ── population ──
  private spawn(arriving: boolean): boolean {
    const { ctx } = this, { g, graph } = ctx, f = ctx.focus, min = arriving ? 10 : PEDS.spawnMin;
    const place = (x: number, z: number) => { const d = Math.hypot(x - f.x, z - f.z); return d > min && d < PEDS.spawnMax && ctx.obstacles.clear(x, z, 0.8) && (arriving || !ctx.visible(x, g.map.height(x, z), z, PEDS.visibleRange)) && !g.map.buildingAt(x, z); };
    if (this.spots.length && ctx.rnd() < 0.3) {
      const s = ctx.rnd.pick(this.spots), a = ctx.rnd() * 6.28, r = s.kind === 'bench' ? 0 : ctx.jitter(0.5, s.kind === 'plaza' ? 7 : 3.5), x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      if (!place(x, z) || g.map.onEdge(x, z)) return false;
      const p = this.make(x, z, s.heading ?? a);
      if (s.kind === 'bench') p.settle('sit', ctx.jitter(30, 120), s.heading);
      else if (ctx.rnd() < 0.7 && place(x + 1.1, z)) p.chat(this.make(x + 1.1, z, Math.PI), ctx.jitter(20, 70));
      else p.settle(ctx.rnd() < 0.5 ? 'phone' : s.kind === 'cafe' ? 'drink' : 'idleLook', ctx.jitter(12, 45));
      return true;
    }
    const w = ctx.pick(this.weights, q => q.w);
    if (!w) return false;
    const e = g.map.edges[w.i], d = e.i * 2 + (ctx.rnd() < 0.5 ? 1 : 0), s = ctx.jitter(0.05, 0.95) * e.len, side = ctx.rnd() < 0.5 ? 1 : -1, off = isDrive(e.cls) ? side * (e.w / 2 + 0.95) : ctx.jitter(-0.3, 0.3) * e.w, q = graph.point(d, s, off, { x: 0, z: 0 });
    if (!place(q.x, q.z)) return false;
    const p = this.make(q.x, q.z, graph.heading(d, s), e.bridge ? undefined : g.map.height(q.x, q.z) + 0.05);
    p.walker.wander(d, s);
    // some people walk together
    if (ctx.rnd() < 0.18) { const o = graph.point(d, Math.min(e.len, s + 0.9), off, { x: 0, z: 0 }), m = this.make(o.x + 0.3, o.z + 0.3, p.c.heading); m.walker.wander(d, s); }
    return true;
  }
  private make(x: number, z: number, heading: number, y?: number): Ped {
    const c = this.ctx.g.characters.spawn({ kind: 'ped', pos: { x, y, z }, heading });
    c.data.ai = 'ped';
    const p = new Ped(this.ctx, c);
    this.peds.set(c, p);
    return p;
  }
  private retire() {
    const { ctx } = this;
    let extra = this.population() - this.target - 8;
    for (const p of this.peds.values()) {
      const c = p.c, d = ctx.playerDistance(c.pos.x, c.pos.z);
      if (d > PEDS.keep || c.pos.y < ctx.g.map.height(c.pos.x, c.pos.z) - 6 || (d > 40 && (extra > 0 || p.walker.stuck > 7 || c.dead) && !ctx.visible(c.pos.x, c.pos.y, c.pos.z, 170))) { extra--; this.remove(c); }
      else if (c.dead && !ctx.visible(c.pos.x, c.pos.y, c.pos.z, 60)) this.remove(c);
    }
  }
  remove(c: Character) { const p = this.peds.get(c); if (p) { p.dispose(); this.peds.delete(c); } this.struck.delete(c); this.ctx.g.characters.remove(c); }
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
