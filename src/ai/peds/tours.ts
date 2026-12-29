import type { Vector3 } from 'three';
import { isQuiet } from '../../core/quiet';
import { TOURS } from '../config';
import { act } from '../contract';
import type { Ctx } from '../context';
import type { Route } from '../road/router';
import { clamp } from '../geom';
import type { Ped } from './ped';
import { FOOT_MASK, footCost, steer } from './walker';

interface Tour { guide: Ped; visitors: Ped[]; /** where the guide walked, newest last */ trail: { x: number; z: number }[]; stop: { x: number; z: number } | null; /** talking until */ talk: number; seen: Set<number>; lost: number; /** passages that turned out to be closed */ shut: Set<number> }

/** Visitors being shown around campus: a guide who walks from sight to sight and explains, and a loose group behind. The player may tag along. */
export class Tours {
  readonly list: Tour[] = [];
  private sights: { x: number; z: number }[] | null = null; private next = 0;
  constructor(private ctx: Ctx, private recruit: (x: number, z: number, heading: number) => Ped) {}

  /** Is this spot in the middle of a group on the move or listening? */
  with(p: Vector3): boolean {
    for (const t of this.list) {
      let n = 0, near = false;
      for (const v of [t.guide, ...t.visitors]) { const d = Math.hypot(v.c.pos.x - p.x, v.c.pos.z - p.z); if (d < TOURS.join) near = true; if (d < TOURS.join * 2.5) n++; }
      if (near && n >= 4) return true;
    }
    return false;
  }

  /** Start one on a footpath the player is not looking at. */
  spawn(x: number, z: number, heading: number): boolean {
    if (this.list.length >= TOURS.max || this.ctx.now < this.next || !this.around(x, z, new Set()).length) return false;
    this.next = this.ctx.now + TOURS.every;
    const guide = this.recruit(x, z, heading), t: Tour = { guide, visitors: [], trail: [{ x, z }], stop: null, talk: 0, seen: new Set(), lost: 0, shut: new Set() };
    guide.lead = dt => this.guide(t, dt);
    for (let i = 0; i < TOURS.size; i++) {
      const b = 1.4 + i * 0.45, s = i % 2 ? 0.7 : -0.7, v = this.recruit(x - Math.cos(heading) * b - Math.sin(heading) * s, z - Math.sin(heading) * b + Math.cos(heading) * s, heading);
      v.lead = dt => this.follow(t, v, i, dt);
      t.visitors.push(v);
    }
    this.list.push(t);
    return true;
  }
  update() {
    const all = this.ctx.g.characters.all;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const t = this.list[i];
      t.visitors = t.visitors.filter(v => all.has(v.c) && v.lead);
      if (all.has(t.guide.c) && t.visitors.length > 2) continue;
      for (const v of [t.guide, ...t.visitors]) { v.lead = null; if (all.has(v.c) && v.state === 'walk') v.rejoin(); }
      this.list.splice(i, 1);
    }
  }

  private guide(t: Tour, dt: number) {
    const { ctx } = this, { c, walker: w } = t.guide, now = ctx.now, tail = t.trail[t.trail.length - 1];
    if (Math.hypot(c.pos.x - tail.x, c.pos.z - tail.z) > 0.6) { t.trail.push({ x: c.pos.x, z: c.pos.z }); if (t.trail.length > 40) t.trail.shift(); }
    if (now < t.talk) { c.move(0, 0); if (!c.action) c.play(ctx.rnd() < 0.5 ? 'talk' : 'point'); return; }
    if (t.stop && (w.arrived || Math.hypot(t.stop.x - c.pos.x, t.stop.z - c.pos.z) < 5)) { // here we are
      t.stop = null; w.stop();
      const v = t.visitors[0].c.pos;
      c.stopAction(); c.face(Math.atan2(v.z - c.pos.z, v.x - c.pos.x));
      t.talk = now + ctx.jitter(TOURS.talk[0], TOURS.talk[1]);
      return;
    }
    if (!t.stop || w.stuck > 3) {
      if (t.stop) for (const m of [1, 4, 8]) { const a = w.ahead(m), e = ctx.g.map.nearestEdge(a.x, a.z, FOOT_MASK, 5); if (e) t.shut.add(e.edge.i); }
      const next = this.choose(t);
      if (next === undefined || t.lost++ > 9) { t.guide.lead = null; t.visitors.length = 0; t.guide.rejoin(); return; }
      if (!next) { c.move(0, 0); return; } // no way to any of those: look further in a moment
      const { q, r } = next;
      t.stop = q; c.stopAction(); c.face(null);
      w.follow(r, q);
    }
    // wait for stragglers
    const last = t.visitors[t.visitors.length - 1].c.pos, gap = Math.hypot(last.x - c.pos.x, last.z - c.pos.z);
    w.update(dt, gap > 11 ? 0.5 : TOURS.pace);
  }
  private follow(t: Tour, v: Ped, i: number, dt: number) {
    const { ctx } = this, { c } = v, g = t.guide.c.pos;
    if (Math.hypot(g.x - c.pos.x, g.z - c.pos.z) > 20) { v.lead = null; v.rejoin(); return; } // lost them
    let x: number, z: number;
    if (ctx.now < t.talk) { // a half circle in front of the guide
      const a = t.guide.c.heading + ((i + 0.5) / t.visitors.length - 0.5) * 2.4, r = 2.3 + (i % 2) * 0.8;
      x = g.x + Math.cos(a) * r; z = g.z + Math.sin(a) * r;
    } else {
      const k = Math.max(0, t.trail.length - 3 - Math.floor(i * 0.8)), p = t.trail[k], q = t.trail[Math.min(t.trail.length - 1, k + 1)], l = Math.hypot(q.x - p.x, q.z - p.z) || 1, s = i % 2 ? 0.7 : -0.7;
      x = p.x - ((q.z - p.z) / l) * s; z = p.z + ((q.x - p.x) / l) * s;
    }
    const dx = x - c.pos.x, dz = z - c.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.45) { c.move(0, 0); if (ctx.now < t.talk) { c.face(Math.atan2(g.z - c.pos.z, g.x - c.pos.x)); if (!c.action && ctx.rnd() < 0.02) c.play(ctx.rnd() < 0.5 ? act('photo') : 'idleLook'); } return; }
    if (c.action) c.stopAction();
    c.face(null);
    const u = steer(ctx, c, dx / d, dz / d, clamp(d * 1.1, 0.5, 2.6));
    c.move(u.x, u.z);
    void dt;
  }
  /** The next thing worth seeing, by the way there and not as the crow flies. Null if none of the nearest can be reached, undefined if there are no more. */
  private choose(t: Tour): { q: { x: number; z: number }; r: Route } | null | undefined {
    const { ctx } = this, p = t.guide.c.pos, list = this.around(p.x, p.z, t.seen).slice(0, 4);
    if (!list.length) return undefined;
    let best: { i: number; q: { x: number; z: number }; r: Route } | null = null;
    for (const i of list) {
      const q = this.sights![i], r = ctx.passages.route(p, q, { mask: FOOT_MASK, oneway: false, cost: footCost, maxNodes: 6000, avoid: t.shut });
      if (!r) t.seen.add(i); else if (!best || r.len < best.r.len) best = { i, q, r };
    }
    if (best) t.seen.add(best.i);
    return best;
  }
  /** Things worth seeing around here, nearest first: not seen yet, and not one of the quiet places. */
  private around(x: number, z: number, seen: Set<number>): number[] {
    const { map } = this.ctx.g;
    this.sights ??= [...map.props.filter(p => /artwork|fountain/.test(p.kind)), ...map.pois.filter(p => /monument|attraction|gallery|theatre|library|museum|building/.test(p.kind))].filter(p => !isQuiet(p.x, p.z, 15)).map(p => { const e = map.nearestEdge(p.x, p.z, FOOT_MASK, 40); return e && !map.buildingAt(e.x, e.z) && { x: e.x, z: e.z }; }).filter(p => !!p) as { x: number; z: number }[];
    const out: { i: number; d: number }[] = [];
    for (let i = 0; i < this.sights.length; i++) { const d = Math.hypot(this.sights[i].x - x, this.sights[i].z - z); if (d > 25 && d < 190 && !seen.has(i)) out.push({ i, d }); }
    return out.sort((a, b) => a.d - b.d).map(q => q.i);
  }
}
