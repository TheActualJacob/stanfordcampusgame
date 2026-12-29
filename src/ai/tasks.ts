import type { AiApi, Character, Vehicle } from '../core/types';
import { MASK } from '../core/mapdata';
import type { Ctx } from './context';
import { FOOT_MASK, footCost, Walker } from './peds/walker';
import { BIKE_MASK } from './road/graph';
import { CALM, HURRIED, RoadDriver } from './traffic/driver';
import { isBike } from './traffic/traffic';

type Point = { x: number; z: number };
interface Drive { v: Vehicle; driver: RoadDriver; goal: () => Point; moving: boolean; last: Point; next: number; think: number; near: number; onArrive?: () => void; done: boolean; tries: number }
interface Walk { c: Character; w: Walker; dest: Point; speed: number; think: number; onArrive?: () => void; since: number }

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
    const t: Drive = { v, driver, goal: typeof dest === 'function' ? dest : () => dest, moving: typeof dest === 'function', last: { x: 1e9, z: 1e9 }, next: 0, think: 0, near: v.spec.size[0] / 2 + 6, onArrive: o.onArrive, done: false, tries: 0 };
    this.drives.set(v, t);
    return { stop: () => { if (this.drives.get(v) === t) this.endDrive(v); } };
  };
  walkTo: AiApi['walkTo'] = (c, dest, o = {}) => {
    this.releaseWalker(c);
    const w = new Walker(this.ctx, c), t: Walk = { c, w, dest, speed: o.run ? 4.6 : 1.6, think: 0, onArrive: o.onArrive, since: this.ctx.now };
    this.routeWalk(t);
    this.walks.set(c, t);
    return { stop: () => { if (this.walks.get(c) === t) { this.walks.delete(c); w.stop(); c.move(0, 0); } } };
  };
  private endDrive(v: Vehicle) { const t = this.drives.get(v); if (!t) return; this.drives.delete(v); t.driver.dispose(); }
  private routeWalk(t: Walk) {
    const { ctx } = this, p = t.c.pos, d = Math.hypot(t.dest.x - p.x, t.dest.z - p.z);
    const clear = d < 60 && ctx.clearSight(p.x, p.y + 0.9, p.z, t.dest.x, ctx.g.map.height(t.dest.x, t.dest.z) + 0.9, t.dest.z);
    const r = clear && d < 35 ? null : ctx.router.route(p, t.dest, { mask: FOOT_MASK, oneway: false, cost: footCost, maxNodes: 20000 });
    if (r && r.len < d * 6 + 120) t.w.follow(r, t.dest); else t.w.direct(t.dest);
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
        if (!t.done) { t.done = true; t.onArrive?.(); }
        continue;
      }
      if (t.done && d < t.near + 6) continue;
      t.done = false;
      if (ctx.now > t.next && (shifted > 12 || t.driver.lost || end || t.driver.path.n < 2)) {
        t.next = ctx.now + 0.8;
        const r = ctx.router.route(p, g, { mask: t.driver.mode === 'bike' ? BIKE_MASK : MASK.drive, oneway: t.driver.style.lawful, heading: t.v.heading, maxNodes: 30000, radius: 250 });
        if (r) { t.driver.follow(r); t.last = { x: g.x, z: g.z }; } else if (t.tries++ > 5) { this.endDrive(t.v); continue; }
      }
      if (t.driver.path.n > 1) t.driver.think(0.08);
    }
    for (const t of this.walks.values()) {
      if (t.c.remote || (t.think -= dt) > 0) continue;
      t.think = 0.1;
      if (t.c.dead || t.c.vehicle) { this.walks.delete(t.c); t.w.stop(); continue; }
      if (t.c.down) continue;
      t.w.update(0.1, t.speed);
      if (t.w.arrived || Math.hypot(t.dest.x - t.c.pos.x, t.dest.z - t.c.pos.z) < 0.9) { this.walks.delete(t.c); t.w.stop(); t.c.move(0, 0); t.onArrive?.(); } else if (t.w.stuck > 5) { t.w.stuck = 0; this.routeWalk(t); }
    }
  }
}
