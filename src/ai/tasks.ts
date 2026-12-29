import type { AiApi, Character, Vehicle } from '../core/types';
import { MASK } from '../core/mapdata';
import type { Ctx } from './context';
import { FOOT_MASK, footCost, Walker } from './peds/walker';
import { BIKE_MASK } from './road/graph';
import { CALM, HURRIED, RoadDriver } from './traffic/driver';
import { isBike } from './traffic/traffic';

type Point = { x: number; z: number };
interface Drive { v: Vehicle; driver: RoadDriver; goal: () => Point; moving: boolean; last: Point; next: number; think: number; near: number; onArrive?: () => void; done: boolean; tries: number; /** where and since when we have been getting nowhere */ x: number; z: number; since: number; fails: number; avoid: Set<number> }
interface Walk { c: Character; w: Walker; dest: Point; speed: number; think: number; onArrive?: () => void; /** furthest along the route so far, and since when */ best: number; since: number; fails: number; /** distance to go at the last failure */ left: number; avoid: Set<number> }

/** Scripted journeys for missions, taxis and races: g.ai.driveTo and g.ai.walkTo. */
export class Tasks {
  private drives = new Map<Vehicle, Drive>();
  private walks = new Map<Character, Walk>();
  constructor(private ctx: Ctx, private release: (v: Vehicle) => void, private releaseWalker: (c: Character) => void) {
    ctx.g.events.on('vehicleRemove', v => this.endDrive(v));
    ctx.g.events.on('characterRemove', c => this.walks.delete(c));
  }

  driveTo: AiApi['driveTo'] = (v, dest, o = {}) => {
    this.endDrive(v);
    this.release(v); // ambient traffic lets go of the wheel first
    const base = o.aggressive ? HURRIED : CALM, cap = o.speed ?? (o.aggressive ? 30 : 40);
    const driver = new RoadDriver(this.ctx, v, isBike(v) ? 'bike' : 'car', { ...base, cap, pace: o.speed ? Math.max(base.pace, 2.2) : base.pace }, { next: () => -1 });
    if (o.speed && driver.mode === 'bike') driver.style.pace = Math.max(1, o.speed / 6);
    const t: Drive = { v, driver, goal: typeof dest === 'function' ? dest : () => dest, moving: typeof dest === 'function', last: { x: 1e9, z: 1e9 }, next: 0, think: 0, near: v.spec.size[0] / 2 + 6, onArrive: o.onArrive, done: false, tries: 0, x: v.pos.x, z: v.pos.z, since: this.ctx.now, fails: 0, avoid: new Set() };
    this.drives.set(v, t);
    return { stop: () => { if (this.drives.get(v) === t) this.endDrive(v); } };
  };
  walkTo: AiApi['walkTo'] = (c, dest, o = {}) => {
    this.releaseWalker(c);
    const w = new Walker(this.ctx, c), t: Walk = { c, w, dest, speed: o.run ? 4.6 : 1.6, think: 0, onArrive: o.onArrive, best: 0, since: this.ctx.now, fails: 0, left: Infinity, avoid: new Set() };
    this.routeWalk(t);
    this.walks.set(c, t);
    return { stop: () => { if (this.walks.get(c) === t) { this.walks.delete(c); w.stop(); c.move(0, 0); } } };
  };
  private endDrive(v: Vehicle) { const t = this.drives.get(v); if (!t) return; this.drives.delete(v); t.driver.dispose(); }
  private routeWalk(t: Walk) {
    const { ctx } = this, p = t.c.pos, d = Math.hypot(t.dest.x - p.x, t.dest.z - p.z);
    const clear = d < 60 && ctx.clearSight(p.x, p.y + 0.9, p.z, t.dest.x, ctx.g.map.height(t.dest.x, t.dest.z) + 0.9, t.dest.z);
    const r = clear && d < 35 && !t.fails ? null : ctx.passages.route(p, t.dest, { mask: FOOT_MASK, oneway: false, cost: footCost, maxNodes: 20000, avoid: t.avoid }) ?? ctx.router.route(p, t.dest, { mask: FOOT_MASK, oneway: false, cost: footCost, maxNodes: 20000, avoid: t.avoid }); // walled in: at least go as near as the paths lead
    t.best = 0; t.since = ctx.now;
    if (r && r.len < d * 6 + 120) t.w.follow(r, t.dest); else t.w.direct(t.dest);
  }

  /** Back out and replan when a car gets nowhere: first get past what is in the way, then look for another road, for as long as it takes. */
  private unstick(t: Drive) {
    const { ctx } = this, { v, driver } = t, p = v.pos, moved = Math.hypot(p.x - t.x, p.z - t.z);
    if (moved > 8 || driver.halt) { t.x = p.x; t.z = p.z; t.since = ctx.now; if (t.fails && moved > 8 && --t.fails <= 0) t.avoid.clear(); return; }
    const patience = !driver.style.lawful ? 6 : driver.holdup === 'none' || driver.holdup === 'blocked' ? 14 : 50; // the law-abiding wait for lights and queues
    if (ctx.now - t.since < patience) return;
    t.since = ctx.now;
    t.fails += 2; // two stretches of open road make up for one failure
    driver.force();
    if (t.fails % 4) return;
    for (const m of [2, 9]) { const q = driver.ahead(m), e = ctx.g.map.nearestEdge(q.x, q.z, MASK.drive, 12); if (e) t.avoid.add(e.edge.i); }
    t.last.x = 1e9; t.next = 0;
  }
  /** Same for people: pacing up and down in front of a wall is no progress. False if there is no other way. */
  private reroute(t: Walk): boolean {
    const { ctx } = this;
    const left = Math.hypot(t.dest.x - t.c.pos.x, t.dest.z - t.c.pos.z);
    if (left < t.left - 25) t.fails = 0; // getting there, one obstacle at a time
    t.left = left;
    if (++t.fails > 2) return false;
    for (const m of [1, 4, 8]) { const q = t.w.ahead(m), e = ctx.g.map.nearestEdge(q.x, q.z, FOOT_MASK, 5); if (e) t.avoid.add(e.edge.i); }
    this.routeWalk(t);
    return true;
  }

  has(v: Vehicle) { return this.drives.has(v); }
  fixed(dt: number) { for (const t of this.drives.values()) if (!t.v.remote && !t.v.wrecked) { if (t.done) t.driver.pilot.pedals(0, true, dt); else t.driver.control(dt); } }

  update(dt: number) {
    const { ctx } = this;
    for (const t of this.drives.values()) {
      if (t.v.remote || t.v.wrecked || (t.think -= dt) > 0) continue;
      t.think = 0.08;
      const g = t.goal(), p = t.v.pos, d = Math.hypot(g.x - p.x, g.z - p.z), shifted = Math.hypot(g.x - t.last.x, g.z - t.last.z), end = t.driver.path.ended && t.driver.arrived;
      if (d < t.near || (end && d < 45)) {
        if (!t.moving) { this.drives.delete(t.v); t.driver.dispose(); t.v.controls.handbrake = true; t.onArrive?.(); continue; }
        t.since = ctx.now;
        if (!t.done) { t.done = true; t.onArrive?.(); }
        continue;
      }
      if (t.done && d < t.near + 6) { t.since = ctx.now; continue; }
      t.done = false;
      if (ctx.now > t.next && (shifted > 12 || t.driver.lost || end || t.driver.path.n < 2)) {
        t.next = ctx.now + 0.8;
        const r = ctx.router.route(p, g, { mask: t.driver.mode === 'bike' ? BIKE_MASK : MASK.drive, oneway: t.driver.style.lawful, ...(!t.driver.style.lawful && { mall: 1.3 }) /* in a hurry even over the Mall */, heading: t.v.heading, maxNodes: 30000, radius: 250, avoid: t.avoid });
        if (r) { t.tries = 0; t.driver.follow(r); t.last = { x: g.x, z: g.z }; } else if (t.tries++ > 5) { this.endDrive(t.v); continue; }
      }
      if (t.driver.path.n > 1) { t.driver.think(0.08); this.unstick(t); }
    }
    for (const t of this.walks.values()) {
      if (t.c.remote || (t.think -= dt) > 0) continue;
      t.think = 0.1;
      if (t.c.dead || t.c.vehicle) { this.walks.delete(t.c); t.w.stop(); continue; }
      if (t.c.down || ctx.evading(t.c)) { t.since = ctx.now; continue; }
      t.w.update(0.1, t.speed);
      if (t.w.arrived || Math.hypot(t.dest.x - t.c.pos.x, t.dest.z - t.c.pos.z) < 0.9) { this.walks.delete(t.c); t.w.stop(); t.c.move(0, 0); t.onArrive?.(); continue; }
      if (t.w.done > t.best + 1 || t.w.waiting) { if (t.w.done > t.best + 1) t.best = t.w.done; t.since = ctx.now; }
      else if (ctx.now - t.since > 6 && !this.reroute(t)) { this.walks.delete(t.c); t.w.stop(); t.c.move(0, 0); t.c.face(null); } // no way through: stand still and leave it to the caller
    }
  }
}
