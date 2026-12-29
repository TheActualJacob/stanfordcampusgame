import { SHUTTLE } from '../config';
import type { Ctx } from '../context';
import type { TrafficCar } from './car';

/** Shuttles pull up at the mapped bus stops, wait a moment, longer when the player is standing there, and go on. */
export class Stops {
  private all: { x: number; z: number }[] | null = null;
  private visits = new WeakMap<TrafficCar, { i: number; since: number; done: Map<number, number>; next: number }>();
  constructor(private ctx: Ctx) {}

  update(c: TrafficCar) {
    const { ctx } = this, { v, driver } = c, now = ctx.now;
    let q = this.visits.get(c);
    if (!q) this.visits.set(c, (q = { i: -1, since: 0, done: new Map(), next: 0 }));
    if (c.mood !== 'drive') { driver.dwell = null; q.i = -1; return; }
    if (q.i >= 0) {
      if (driver.dwell === null) { q.i = -1; return; } // driven past it
      if (Math.abs(v.speed) > 0.5 || driver.dwell - driver.s > 4) { q.since = now; return; }
      const p = ctx.g.player, near = !p.vehicle && p.char && Math.hypot(p.pos.x - v.pos.x, p.pos.z - v.pos.z) < 12;
      if (now - q.since > (near ? SHUTTLE.dwellForPlayer : SHUTTLE.dwell)) { q.done.set(q.i, now); q.i = -1; driver.dwell = null; }
      return;
    }
    if (now < q.next) return;
    q.next = now + 0.4;
    this.all ??= ctx.g.map.props.filter(p => p.kind === 'bus_stop').map(p => ({ x: p.x, z: p.z }));
    for (let i = 0; i < this.all.length; i++) {
      const s = this.all[i];
      if (Math.abs(s.x - v.pos.x) > 60 || Math.abs(s.z - v.pos.z) > 60 || now - (q.done.get(i) ?? -999) < 90) continue;
      const at = driver.passes(s.x, s.z, SHUTTLE.reach);
      if (at === null || at - driver.s < 8 + (v.speed * v.speed) / 4) continue;
      driver.dwell = at; q.i = i; q.since = now;
      return;
    }
  }
}
