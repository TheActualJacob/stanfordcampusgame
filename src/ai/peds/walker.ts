import { Cls } from '../../core/mapdata';
import type { Character } from '../../core/types';
import type { Ctx } from '../context';
import { clamp, wrap } from '../geom';
import { directed, isDrive, reverse } from '../road/graph';
import type { Junction } from '../road/junctions';
import type { Route } from '../road/router';

/** Paths people use, plus quiet streets where they keep to the side. */
export const FOOT_MASK = (1 << Cls.Cycleway) | (1 << Cls.Footway) | (1 << Cls.Sidewalk) | (1 << Cls.Crossing) | (1 << Cls.Path) | (1 << Cls.Steps) | (1 << Cls.Pedestrian) | (1 << Cls.Residential) | (1 << Cls.Service) | (1 << Cls.ParkingAisle) | (1 << Cls.Tertiary);
export const footCost = (cls: number) => (cls === Cls.Tertiary ? 2.2 : cls === Cls.Residential || cls === Cls.Service || cls === Cls.ParkingAisle ? 1.25 : cls === Cls.Steps ? 1.2 : 1);

interface Crossing { /** wait here, and it is behind us here */ s0: number; s1: number; node: number; j: Junction | null; heading: number; x: number; z: number; half: number; go: boolean; wait: number }

/** Walks a character along the path network: keeps right, waits for traffic and lights, steps around people and parked cars. */
export class Walker {
  private x: number[] = []; private z: number[] = []; private s: number[] = [];
  private crossings: Crossing[] = [];
  private d = -1; private side = 1; private bias: number; private at = 0; private hint = 1;
  private plan: number[] | null = null; private endS = 0; private dest: { x: number; z: number } | null = null; private ended = false;
  private px = 0; private pz = 0; private slow = 0; private sidestep = 0; private stepX = 0; private stepZ = 0;
  /** Times we failed to make progress; the owner may give up on us. */
  stuck = 0;
  waiting = false;
  arrived = false;
  /** Metres walked before the last change of plan. */
  private before = 0;
  /** Parts of the plan that were checked for walls, and whether it makes sense to go on checking. */
  private checked = 0; private checking = true;
  /** Stretches that lead round something: no cutting corners there. */
  private tight: { s0: number; s1: number }[] = [];
  /** Metres of the route behind us. */
  get done() { return this.before + this.at; }
  /** The path a few metres further on. */
  ahead(m: number) { this.sample(this.at + m); return this.look; }
  private buf: number[] = [];

  constructor(readonly ctx: Ctx, readonly c: Character) { this.bias = 0.12 + ctx.rnd() * 0.3; }

  /** Wander from arc length s on directed edge d. */
  wander(d: number, s: number) { this.reset(); ({ d, s } = this.ctx.passages.turn(d, s)); this.side = this.sideOf(d); this.lay(d, s, 1e9); }
  /** Follow a route, then walk straight to `dest`. */
  follow(r: Route, dest: { x: number; z: number }) {
    this.reset();
    this.plan = r.d.slice(1); this.checked = 0; this.checking = true; this.endS = r.s1; this.dest = dest;
    this.side = this.sideOf(r.d[0]);
    this.lay(r.d[0], r.s0, r.d.length === 1 ? r.s1 : 1e9);
    if (r.d.length === 1) this.finish();
  }
  /** Straight line, no network. */
  direct(dest: { x: number; z: number }) { this.reset(); this.dest = dest; this.finish(); }
  private reset() {
    this.before = 0; this.tight = [];
    this.x = [this.c.pos.x]; this.z = [this.c.pos.z]; this.s = [0]; this.crossings = []; this.plan = null; this.dest = null; this.ended = this.arrived = this.waiting = false; this.at = 0; this.hint = 1; this.stuck = 0; this.slow = 0; this.px = this.c.pos.x; this.pz = this.c.pos.z;
  }
  private finish() { if (this.dest) this.add(this.dest.x, this.dest.z); this.ended = true; }
  private sideOf(d: number) { const e = this.ctx.graph.edge(d), h = this.ctx.g.map.project(e, this.c.pos.x, this.c.pos.z), a = h.heading + (d & 1 ? Math.PI : 0); return -(this.c.pos.x - h.x) * Math.sin(a) + (this.c.pos.z - h.z) * Math.cos(a) >= 0 ? 1 : -1; }

  private add(x: number, z: number) {
    const n = this.x.length, l = Math.hypot(x - this.x[n - 1], z - this.z[n - 1]);
    if (l < 0.2) return;
    // walking beside the middle of a path makes the line fold back a little at a sharp corner, and people pace to and fro in the fold
    if (n > 1 && l < 1.8 && (x - this.x[n - 1]) * (this.x[n - 1] - this.x[n - 2]) + (z - this.z[n - 1]) * (this.z[n - 1] - this.z[n - 2]) < 0) {
      const mx = (x + this.x[n - 1]) / 2, mz = (z + this.z[n - 1]) / 2;
      this.x[n - 1] = mx; this.z[n - 1] = mz; this.s[n - 1] = this.s[n - 2] + Math.hypot(mx - this.x[n - 2], mz - this.z[n - 2]);
      return;
    }
    this.x.push(x); this.z.push(z); this.s.push(this.s[n - 1] + l);
  }
  private offset(d: number): number {
    const e = this.ctx.graph.edge(d);
    if (this.ctx.graph.mall[e.i]) return this.side * Math.max(1, e.w / 2 - 0.8); // on it, along the edge: the middle belongs to the bicycles
    return isDrive(e.cls) ? this.side * (e.w / 2 + (e.cls === Cls.Residential ? 0.95 : 0.7)) : this.ctx.passages.offset(d, Math.min(1.3, e.w * this.bias));
  }
  private lay(d: number, s0: number, s1: number) {
    const { graph } = this.ctx, e = graph.edge(d), off = this.offset(d), p = { x: 0, z: 0 }, rev = d & 1, end = Math.min(e.len, s1), k = e.cum.length;
    const drive = isDrive(e.cls), ease = drive ? Math.min(2, e.len * 0.3) : 0; // stay out of the junction box on street corners
    let last = Math.max(s0, ease);
    graph.point(d, last, off, p);
    this.add(p.x, p.z);
    const rounds = this.ctx.passages.rounds(e.i);
    let q = rev ? rounds.length - 1 : 0;
    const bend = (s: number) => { // leave the path for a moment where something stands in it
      for (let r = rounds[q]; r; r = rounds[(q += rev ? -1 : 1)]) {
        const a = rev ? e.len - r.hi : r.lo, b = rev ? e.len - r.lo : r.hi;
        if (a > s || b > end) return;
        if (b < last + 0.3) continue;
        const from = Math.max(a, last), s0 = this.s[this.s.length - 1];
        for (let i = 0; i < r.pts.length; i++) { const t = r.pts[rev ? r.pts.length - 1 - i : i]; if (a >= last || i) this.add(t.x, t.z); }
        last = Math.max(from, b);
        this.tight.push({ s0, s1: this.s[this.s.length - 1] });
      }
    };
    for (let i = 0; i < k; i++) { const s = rev ? e.len - e.cum[k - 1 - i] : e.cum[i]; bend(s); if (s > last + 0.5 && s < end - 0.5 - ease) { graph.point(d, s, off, p); this.add(p.x, p.z); last = s; } }
    bend(end);
    graph.point(d, Math.max(last, end - ease), off, p);
    this.add(p.x, p.z);
    this.d = d;
  }
  /** Look at the rest of the plan, one path at a time, and find another way as soon as there is a wall in it. */
  private inspect() {
    const { plan, dest, ctx } = this;
    if (!plan || !dest || !this.checking) return;
    if (this.checked >= plan.length) { this.checking = false; return; }
    const i = this.checked, d = plan[i];
    if (ctx.passages.walls(d >> 1) === undefined) return; // nothing loaded there yet
    if (!ctx.passages.ahead(d, 0, i === plan.length - 1 ? this.endS : Infinity)) { this.checked++; return; }
    const r = ctx.passages.route(this.c.pos, dest, { mask: FOOT_MASK, oneway: false, cost: footCost, maxNodes: 20000 }), done = this.done;
    if (r) { this.stop(); this.follow(r, dest); this.before = done; } else this.checking = false; // no other way: go as far as it goes
  }
  /** Append the next edge, noting any street we have to cross on the way. */
  private extend(): boolean {
    const { ctx } = this, { graph } = ctx, last = this.d;
    let d = -1;
    if (this.plan) { if (!this.plan.length) { this.finish(); return false; } d = this.plan.shift()!; this.checked = Math.max(0, this.checked - 1); } else d = this.choose(last);
    if (d < 0) { this.ended = true; return false; }
    const node = graph.to(last), here = this.s[this.s.length - 1], a = graph.edge(last), b = graph.edge(d);
    if (isDrive(b.cls) && !isDrive(a.cls)) { const h = graph.headStart[d], n = ctx.g.map.nodes[node], q = this.x.length - 1; this.side = -(this.x[Math.max(0, q - 1)] - n.x) * Math.sin(h) + (this.z[Math.max(0, q - 1)] - n.z) * Math.cos(h) >= 0 ? 1 : -1; }
    if (graph.degree(node) > 0) {
      const n = ctx.g.map.nodes[node];
      if (!isDrive(a.cls)) this.cross(node, here, n.x, n.z, graph.headEnd[last]);
      else if (graph.degree(node) > 2 && Math.abs(wrap(graph.headStart[d] - graph.headEnd[last])) < 0.8) this.cross(node, here, this.x[this.x.length - 1], this.z[this.z.length - 1], graph.headEnd[last]);
    }
    const final = this.plan && !this.plan.length;
    this.lay(d, 0, final ? this.endS : 1e9);
    if (final) this.finish();
    return true;
  }
  private cross(node: number, s: number, x: number, z: number, along: number) {
    const { graph } = this.ctx, n = graph.map.nodes[node];
    // the carriageway most square to our walking direction is the one being crossed
    let half = 0, heading = 0, best = 0.4;
    for (const q of n.edges) { const e = graph.map.edges[q]; if (!isDrive(e.cls)) continue; const h = graph.headStart[directed(q, e.a === node)], k = Math.abs(Math.sin(h - along)); if (k > best) { best = k; heading = h; half = e.w / 2; } }
    if (!half) return;
    this.crossings.push({ s0: s - half - 0.7, s1: s + half + 0.3, node, j: this.ctx.junctions.signalNear(x, z), heading, x, z, half, go: false, wait: 0 });
  }
  private choose(last: number): number {
    const { graph, rnd } = this.ctx, list = graph.successors(last, FOOT_MASK, this.buf).filter(q => !this.ctx.passages.walls(q >> 1)), from = graph.edge(last);
    const d = this.ctx.pick(list, d => {
      const e = graph.edge(d), a = Math.abs(wrap(graph.headStart[d] - graph.headEnd[last]));
      if (graph.blocked(e.i) || (e.tunnel && !e.low) || (e.private && e.cls !== Cls.Sidewalk)) return 0;
      let k = a < 0.6 ? 3 : a < 1.9 ? 1.2 : 0.25;
      if (isDrive(e.cls)) { if (e.cls === Cls.Residential) k *= isDrive(from.cls) ? 0.8 : e.sidewalk && e.sidewalk !== 'no' && e.sidewalk !== 'separate' ? 0.5 : 0.12; else k *= isDrive(from.cls) ? 0.15 : 0.03; }
      else if (isDrive(from.cls)) k *= 4;
      if (e.cls === Cls.Cycleway) k *= 0.5;
      if (graph.mall[e.i]) k *= 6;
      if (e.cls === Cls.Steps) k *= 0.5;
      if (e.cls === Cls.Pedestrian) k *= 1.6;
      return k;
    });
    if (d !== null) return d;
    void rnd;
    return reverse(last); // turn round at a dead end
  }

  private look = { x: 0, z: 0 };
  /** One decision: returns the desired velocity through c.move(). */
  update(dt: number, speed: number) {
    this.inspect();
    const { ctx, c } = this, { x: X, z: Z, s: S } = this;
    let guard = 0;
    while (!this.ended && S[S.length - 1] < this.at + 26 && guard++ < 6) if (!this.extend()) break;
    this.project();
    if (this.hint > 24) { const k = this.hint - 6; X.splice(0, k); Z.splice(0, k); S.splice(0, k); this.hint -= k; }
    while (this.crossings.length && this.crossings[0].s1 < this.at) { ctx.zebras.leave(this.crossings[0].node, c); this.crossings.shift(); }
    const total = S[S.length - 1];
    if (this.ended && this.at > total - 0.7) { this.arrived = true; c.move(0, 0); return; }

    this.waiting = false;
    let before: Crossing | null = null;
    for (const q of this.crossings) {
      if (q.s0 > this.at + 1.2) break;
      if (this.at > q.s0 + 1) { ctx.zebras.use(q.node, c, ctx.now + 1.5); q.go = true; before = q; continue; }
      // still in the road from the crossing before this one: no place to stand and wait for a light
      const caught: boolean = !!before && this.at < before.s1 && before.go;
      if (q.go || (caught ? (q.wait += dt) > 2.5 || ctx.roadClear(q.x, q.z, 1, this.c.pos) : this.mayCross(q, dt, speed))) { q.go = true; ctx.zebras.use(q.node, c, ctx.now + 2); before = q; continue; }
      this.waiting = true;
      break;
    }
    if (this.waiting) { c.move(0, 0); c.face(Math.atan2(this.crossings[0].z - c.pos.z, this.crossings[0].x - c.pos.x)); this.slow = 0; this.px = c.pos.x; this.pz = c.pos.z; return; }
    c.face(null);
    while (this.tight.length && this.tight[0].s1 < this.at) this.tight.shift();
    this.sample(this.at + (this.tight.length && this.tight[0].s0 < this.at + 2.5 ? 0.9 : clamp(speed * 0.7, 1, 2.6)));
    let dx = this.look.x - c.pos.x, dz = this.look.z - c.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    if (this.sidestep > 0) { this.sidestep -= dt; dx = this.stepX; dz = this.stepZ; }
    const v = steer(ctx, c, dx, dz, speed);
    c.move(v.x, v.z);
    this.progress(dt, speed, dx, dz);
  }
  private mayCross(q: Crossing, dt: number, speed: number): boolean {
    const { ctx } = this, need = (2 * q.half) / speed;
    q.wait += dt;
    if (q.j?.plan) return ctx.junctions.walk(q.j, q.heading, ctx.g.net.now(), Math.min(need * 0.7, 5)) && ctx.roadClear(q.x, q.z, 0.8, this.c.pos);
    if (q.half < 3.2) return ctx.roadClear(q.x, q.z, 1.3, this.c.pos) || q.wait > 8;
    // announce ourselves so drivers give way, then go when the road is clear or they have stopped
    if (q.wait > 0.6) ctx.zebras.use(q.node, this.c, ctx.now + 1);
    return ctx.roadClear(q.x, q.z, need * 0.55 + 0.9, this.c.pos) || (q.wait > 14 && ctx.roadClear(q.x, q.z, 0.9, this.c.pos));
  }
  private progress(dt: number, speed: number, dx: number, dz: number) {
    const { c, ctx } = this;
    // judged over a second: somebody sliding back and forth along a bumper is moving but getting nowhere
    if (c.down || this.sidestep > 0) { this.slow = 0; this.px = c.pos.x; this.pz = c.pos.z; return; }
    if ((this.slow += dt) < 0.9) return;
    const moved = Math.hypot(c.pos.x - this.px, c.pos.z - this.pz), want = speed * this.slow;
    this.slow = 0; this.px = c.pos.x; this.pz = c.pos.z;
    if (moved < want * 0.3) {
      this.stuck++;
      const k = ctx.rnd() < 0.5 ? 1 : -1;
      this.stepX = -dz * k * 0.8 - dx * 0.5; this.stepZ = dx * k * 0.8 - dz * 0.5; this.sidestep = 0.6 + ctx.rnd() * 0.6;
      if (this.stuck % 4 === 0 && !this.plan && this.d >= 0) { const d = reverse(this.d), hit = ctx.g.map.project(ctx.graph.edge(d), c.pos.x, c.pos.z), n = this.stuck; this.wander(d, d & 1 ? ctx.graph.edge(d).len - hit.s : hit.s); this.stuck = n; }
    } else if (moved > want * 0.7) this.stuck = Math.max(0, this.stuck - 0.15);
  }
  private project() {
    const { x: X, z: Z, s: S } = this, px = this.c.pos.x, pz = this.c.pos.z;
    let best = 1e9, bi = this.hint, bs = this.at;
    for (let i = Math.max(1, this.hint - 1), e = Math.min(X.length, this.hint + 6); i < e; i++) {
      const ax = X[i - 1], az = Z[i - 1], dx = X[i] - ax, dz = Z[i] - az, t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), d = (px - ax - dx * t) ** 2 + (pz - az - dz * t) ** 2;
      if (d < best - 0.01) { best = d; bi = i; bs = S[i - 1] + (S[i] - S[i - 1]) * t; }
    }
    this.hint = Math.max(1, bi); this.at = bs;
  }
  private sample(s: number) {
    const { x: X, z: Z, s: S } = this, n = X.length;
    let i = Math.max(1, Math.min(this.hint, n - 1));
    while (i < n - 1 && S[i] < s) i++;
    if (n < 2) { this.look.x = X[0]; this.look.z = Z[0]; return; }
    const t = clamp((s - S[i - 1]) / (S[i] - S[i - 1] || 1), 0, 1);
    this.look.x = X[i - 1] + (X[i] - X[i - 1]) * t; this.look.z = Z[i - 1] + (Z[i] - Z[i - 1]) * t;
  }
  stop() { for (const q of this.crossings) this.ctx.zebras.leave(q.node, this.c); this.crossings = []; }
}

const out = { x: 0, z: 0 };
/** Bend a desired direction around people and vehicles. */
export function steer(ctx: Ctx, c: Character, dx: number, dz: number, speed: number): { x: number; z: number } {
  let px = 0, pz = 0, brake = 1;
  for (const o of ctx.obstacles.near(c.pos.x, c.pos.z, 5)) {
    if (o.char === c || Math.abs(o.y - c.pos.y) > 2.2) continue;
    const rx = o.x - c.pos.x, rz = o.z - c.pos.z;
    if (o.char) {
      const d = Math.hypot(rx, rz) || 0.01;
      if (d > 2.4) { // coming towards us: keep to the right early, as everybody does, and nobody has to squeeze past
        if (o.speed < 0.4 || d > 5) continue;
        const vx = o.vx - c.vel.x, vz = o.vz - c.vel.z, v2 = vx * vx + vz * vz, t = v2 > 0.2 ? -(rx * vx + rz * vz) / v2 : -1;
        if (t < 0.2 || t > 2.6 || o.vx * dx + o.vz * dz > 0) continue;
        const mx = rx + vx * t, mz = rz + vz * t, miss = Math.hypot(mx, mz), pass = -mx * dz + mz * dx; // + = it passes on our right
        if (miss < 0.85) { const k = (0.85 - miss) * (pass > 0.35 ? -0.8 : 0.8), s = Math.sign(k) * 0.9; if (!ctx.g.map.buildingAt(c.pos.x - dz * s, c.pos.z + dx * s)) { px += -dz * k; pz += dx * k; } } // not in an arcade, where there is a wall
        continue;
      }
      const ahead = rx * dx + rz * dz, side = -rx * dz + rz * dx; // + = to our right
      if (d < 0.75) { px -= (rx / d) * (0.75 - d) * 2.4; pz -= (rz / d) * (0.75 - d) * 2.4; }
      if (ahead > 0 && Math.abs(side) < 0.75) { const k = ((side > 0.12 ? -1 : 1) * (0.75 - Math.abs(side)) * (2.6 - ahead)) / 1.8; px += -dz * k; pz += dx * k; if (ahead < 0.8 && o.speed < 0.3) brake = 0.6; }
      continue;
    }
    // vehicle: work with the nearest point of its footprint
    const u = clamp(-(rx * o.cos + rz * o.sin), -o.hl, o.hl), w = clamp(rx * o.sin - rz * o.cos, -o.hw, o.hw), qx = o.x + o.cos * u - o.sin * w, qz = o.z + o.sin * u + o.cos * w;
    let nx = c.pos.x - qx, nz = c.pos.z - qz;
    const d = Math.hypot(nx, nz);
    if (d > 1.5) continue;
    if (d < 0.05) { nx = -rx; nz = -rz; }
    const l = Math.hypot(nx, nz) || 1, k = (1.5 - d) / 1.1;
    nx /= l; nz /= l;
    // slide along the bodywork on whichever side leads onwards
    const facing = -(dx * nx + dz * nz);
    if (facing > 0) { let tx = -nz, tz = nx; if (tx * dx + tz * dz < (tx * rx + tz * rz) * -0.02) { tx = -tx; tz = -tz; } px += (tx * facing + nx * facing) * k * 1.3; pz += (tz * facing + nz * facing) * k * 1.3; }
  }
  let x = dx + px, z = dz + pz;
  const l = Math.hypot(x, z) || 1;
  x /= l; z /= l;
  out.x = x * speed * brake; out.z = z * speed * brake;
  return out;
}
