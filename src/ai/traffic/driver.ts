import { TRAFFIC } from '../config';
import type { Ctx } from '../context';
import type { Body2 } from '../obstacles';
import type { Character, Vehicle } from '../../core/types';
import { clamp, wrap } from '../geom';
import { maskOf, type Mode } from '../road/graph';
import type { Claim, Junction } from '../road/junctions';
import { LanePath, type Gate, type RouteSource, type Zebra } from '../road/path';
import type { Route } from '../road/router';
import { bodyGap, wallGap } from './feelers';
import { WayOut, type Spot } from './offroad';
import { Pilot } from './pilot';

export interface Style {
  /** Multiplier on road limits. */ pace: number; /** Absolute cap, m/s. */ cap: number; accel: number; brake: number; headway: number;
  /** Obeys lights, signs and right of way. */ lawful: boolean; latAccel: number;
}
export const CALM: Style = { pace: 1, cap: 40, accel: 1.9, brake: 2.6, headway: 1.35, lawful: true, latAccel: TRAFFIC.latAccel };
export const HURRIED: Style = { pace: 1.6, cap: 40, accel: 4.5, brake: 6, headway: 0.55, lawful: false, latAccel: TRAFFIC.latAccelAggressive };

/** Why the vehicle is not moving at full speed. */
export type Holdup = 'none' | 'leader' | 'light' | 'sign' | 'yield' | 'zebra' | 'blocked' | 'end' | 'told';

/** Cyclists: seconds the other half has to stay free before they overtake, and when they give up and go back. */
const OVERTAKE = 5, TUCK_IN = 2.8;
const ahead = { i: 1, s: 0, lat: 0 };
const at = { i: 1, s: 0, lat: 0 }, spot = { x: 0, z: 0, h: 0 }, lamp = { light: 'green' as 'green' | 'yellow' | 'red', left: 0 };

/** Lane-level driver: follows a LanePath with car-following, junction right of way and obstacle avoidance. Used by traffic, cyclists, police and missions. */
export class RoadDriver {
  /** Live drivers by vehicle, so cars can tell a queue from an obstruction. */
  static readonly of = new Map<Vehicle, RoadDriver>();
  readonly path: LanePath;
  readonly pilot: Pilot;
  /** Arc length of the vehicle centre on the path, and its offset to the right of it. */
  s = 0; lateral = 0;
  holdup: Holdup = 'none';
  leader: Body2 | null = null; gap = 1e9;
  /** Seconds held up by something that is not normal traffic. */
  blocked = 0;
  /** Seconds since the vehicle last made real progress. */
  idle = 0;
  /** Set by the owner: come to a stop here and stay. */
  halt = false;
  /** Stop with the middle of the vehicle at this arc length (a bus stop) until told otherwise. */
  dwell: number | null = null;
  lost = false;
  /** Seconds left of making room at the kerb for somebody in a hurry. */
  pullOver = 0;
  /** Seconds during which facing the wrong way is fine, because we are turning round. */
  turning = 0;
  /** Sideways shift applied to dodge something, metres to the right. */
  nudge = 0;
  /** Angle between the path and the way we face, 0 to π. */
  private skew = 0;
  /** Off the road with walls between us and it: drive these hops first. */
  private trail: Spot[] | null = null; private search: WayOut | null = null; private hopBy = 0; private walled = 0; private trapped = 0; private searched = -1e9;
  /** Cyclists: distance kept to somebody riding beside us, metres to the right. */
  private shy = 0;
  /** On the way back behind somebody we could not pass, until then. */
  private tuck = 0;
  private nudgeTo = 0; private hint = 1; private accel = 0; private offTrack = 0; private claims: { j: Junction; c: Claim; g: Gate }[] = []; private jam = 1e9; private backs = 0; private seg = { x: 0, z: 0 };

  constructor(readonly ctx: Ctx, readonly v: Vehicle, readonly mode: Mode, public style: Style, route: RouteSource) {
    this.path = new LanePath(ctx.graph, ctx.junctions, mode, route);
    this.path.latAccel = style.latAccel;
    this.pilot = new Pilot(v);
    RoadDriver.of.set(v, this);
  }
  dispose() { this.search?.end(); this.releaseAll(); if (RoadDriver.of.get(this.v) === this) { RoadDriver.of.delete(this.v); if (!this.v.remote && this.ctx.g.vehicles.all.has(this.v)) this.pilot.release(); } }

  /** Begin at arc length s of directed edge d. */
  start(d: number, s: number, lane: number) {
    this.releaseAll();
    this.path.latAccel = this.style.latAccel;
    this.path.reset(d, s, lane);
    this.path.grow(60);
    this.s = 0; this.hint = 1; this.lost = false; this.dwell = null; this.offTrack = 0; this.blocked = 0; this.idle = 0; this.nudge = this.nudgeTo = 0;
    const p = this.path.project(this.v.pos.x, this.v.pos.z, 1, at);
    this.s = p.s; this.hint = p.i;
  }
  /** Follow a finite route from the router. */
  follow(r: Route) {
    let i = 0;
    const list = r.d;
    this.path.endAt = { d: list[list.length - 1], s: r.s1 };
    this.path.reset(list[0], r.s0, this.laneAt(list[0]), { next: () => (++i < list.length ? list[i] : -1) });
    this.start(list[0], r.s0, this.laneAt(list[0]));
    this.path.sample(this.s, this.hint, 0, spot);
    if (Math.abs(wrap(spot.h - this.v.heading)) > 1.2) this.turning = 12;
  }
  /** Lane of d whose centre is closest to the vehicle. */
  laneAt(d: number): number {
    const g = this.ctx.graph, n = g.lanes(d), e = g.edge(d), h = g.map.project(e, this.v.pos.x, this.v.pos.z), rev = d & 1, a = h.heading + (rev ? Math.PI : 0), lat = -(this.v.pos.x - h.x) * Math.sin(a) + (this.v.pos.z - h.z) * Math.cos(a);
    let best = 0, bd = 1e9;
    for (let k = 0; k < n; k++) { const q = Math.abs(g.offset(d, k, this.mode) - lat); if (q < bd) { bd = q; best = k; } }
    return best;
  }
  /** Arc length at which the path ahead passes within `reach` of a point on its right-hand side, or null. */
  passes(x: number, z: number, reach: number): number | null {
    const p = this.path;
    let best = reach, at: number | null = null;
    for (let i = this.hint + 1; i < p.n; i++) {
      const dx = x - p.x[i], dz = z - p.z[i], d = Math.hypot(dx, dz), ux = p.x[i] - p.x[i - 1], uz = p.z[i] - p.z[i - 1];
      if (d < best && dz * ux - dx * uz > 0) { best = d; at = p.s[i]; }
    }
    return at;
  }
  /** The path a few metres further on. */
  ahead(m: number) { this.path.sample(this.s + m, this.hint, 0, spot); return spot; }
  get arrived() { return this.path.ended && this.s > this.path.length - this.v.spec.size[0] * 0.5 - 2.5; }

  // ── every fixed step: cheap tracking and control ──
  control(dt: number) {
    const v = this.v, p = this.path;
    p.project(v.pos.x, v.pos.z, this.hint, at);
    this.hint = at.i; this.s = at.s; this.lateral = at.lat;
    const rate = (0.7 + Math.abs(v.speed) * 0.13) * (this.ctx.now < this.tuck ? 1.9 : 1) * dt;
    this.nudge += clamp(this.nudgeTo + this.shy - this.nudge, -rate, rate);
    if (this.trail) this.pilot.aim(this.trail[0].x, this.trail[0].z, dt); else this.steer(dt);
    this.pilot.pedals(this.accel, this.accel < 0.05 && (this.halt || this.holdup !== 'none'), dt);
    this.idle = Math.abs(v.speed) > 0.7 ? 0 : this.idle + dt;
  }

  /**
   * Hold the line: the path's own curvature a moment ahead, plus feedback that lets the offset e decay like a critically damped
   * spring over the length L (e'' = -2e'/L - e/L²). Aiming at a point ahead instead would cut every tight corner.
   */
  private steer(dt: number) {
    const v = this.v, p = this.path, sp = Math.max(0, v.speed), e = this.lateral - this.nudge, back = clamp(v.spec.size[0] * 0.3, 0.3, 1.8);
    p.sample(this.s - 0.9, this.hint, 0, spot);
    const x0 = spot.x, z0 = spot.z;
    p.sample(this.s + 0.9, this.hint, 0, spot);
    const here = Math.atan2(spot.z - z0, spot.x - x0);
    // which way we are actually travelling: the middle of a turning car moves at an angle to its nose
    const course = sp > 2 && v.grounded ? Math.atan2(v.vel.z, v.vel.x) : v.heading, off = wrap(here - course);
    if (Math.abs(off) > 1 || Math.abs(e) > 3.5 || sp < 0.3 || (this.mode === 'bike' && sp < 3.2 && Math.abs(e) > 0.4)) { // far out: head for a point on the path
      p.sample(this.s + clamp(back * 2 + 1.1 + sp * 0.5, 2, 17), this.hint, this.nudge, spot);
      this.pilot.aim(spot.x, spot.z, dt);
      return;
    }
    const L = clamp(2 + sp * 0.5, 2.4, 13), lead = this.s + sp * 0.1, w = clamp(1.2 + sp * 0.12, 1.4, 3.5), k = clamp(wrap(p.headingNear(lead + w, this.hint) - p.headingNear(lead - w, this.hint)) / (2 * w), -0.45, 0.45);
    this.pilot.bend(k + (2 / L) * Math.sin(off) - clamp(e, -L * 0.6, L * 0.6) / (L * L), dt);
  }

  // ── a few times a second: perception and decisions ──
  think(dt: number) {
    const v = this.v, p = this.path, st = this.style, sp = Math.max(0, v.speed), hl = v.spec.size[0] / 2;
    p.grow(this.s + Math.max(this.mode === 'bike' ? 84 : 48, sp * 6)); // whoever overtakes has to see far
    const cut = p.trim(this.s);
    this.hint = Math.max(1, this.hint - cut);
    if (cut) p.project(v.pos.x, v.pos.z, this.hint, at), (this.hint = at.i), (this.s = at.s);
    this.track(dt);
    this.releasePassed();

    const front = this.s + hl;
    let v0 = this.targetSpeed(sp), a = sp > v0 ? Math.max(-st.brake * 2, (v0 - sp) * 1.6) : st.accel * (1 - (sp / Math.max(0.5, v0)) ** 4);
    this.holdup = 'none';
    const stopAt = (d: number, why: Holdup) => { const q = this.follow1(sp, 0, d + TRAFFIC.minGap - 0.4); if (q < a) { a = q; if (d < 12 || q < -0.3) this.holdup = why; } };

    this.scan(sp, front);
    if (this.leader) { const l = this.leader, q = this.follow1(sp, this.leadSpeed, this.gap); if (q < a) { a = q; if (this.gap < 14 && Math.abs(this.leadSpeed) < 3) this.holdup = st.lawful && this.queued(l) ? 'leader' : 'blocked'; } }
    const tucking = this.ctx.now < this.tuck;
    if (tucking && (!this.leader || this.gap > 2.2 && !this.leader.char) && sp < 2.4) a = Math.max(a, 1.4); // never stop out there
    if (this.mode === 'bike' && !tucking && this.lateral > -0.6 && this.clash()) { a = Math.min(a, sp > 0.3 ? -4.5 : 0); this.holdup = 'yield'; }
    if (this.mode === 'bike' && this.elbows() && !tucking) a = Math.min(a, sp > 1.6 ? -1.2 : 0.8);
    this.walls(sp, stopAt);
    if (p.ended) stopAt(p.length - front, 'end');
    if (st.lawful) for (const z of p.zebras) {
      const d = z.s - 2.3 - front;
      if (d < -1.5) continue;
      if (d > 45) break;
      if ((sp * sp) / (2 * Math.max(0.3, d)) < 5 && this.yieldAt(z)) { if (sp < 0.5) z.wait += dt; stopAt(d, 'zebra'); break; }
    }
    if (st.lawful) this.merge(front, dt, stopAt);
    this.gates(sp, front, dt, stopAt);
    if (this.dwell !== null) { if (this.s > this.dwell + 6) this.dwell = null; else stopAt(Math.max(0, this.dwell - this.s), 'told'); }
    if (this.halt || (this.v.data.hail ?? 0) > this.ctx.g.time.now) { a = Math.min(a, sp > 0.2 ? -3.5 : 0); this.holdup = 'told'; } // told to, or somebody is at the door
    this.accel = clamp(a, -9, st.accel);

    this.blocked = this.holdup === 'blocked' ? this.blocked + dt : Math.max(0, this.blocked - dt * 2);
    if (this.pullOver > 0) this.makeRoom(dt); else this.dodge(sp);
    if (this.pilot.stuck > 2.2) {
      this.backs++;
      this.pilot.back(1.3 + (this.backs % 3) * 0.5, this.lateral - this.nudge > 0 ? 0.6 : -0.6);
      if (this.backs > 4) { this.lost = true; this.backs = 0; }
    } else if (sp > 4) this.backs = 0;
  }

  /** Off our line or turning round, there may be a wall in the way: stop short of it, then back away and try again. */
  private walls(sp: number, stopAt: (d: number, why: Holdup) => void) {
    const { trail, v } = this, out = Math.abs(this.lateral - this.nudge);
    if (this.search) { // stand still while thinking about it
      const way = this.search.step(40);
      if (way === undefined) { stopAt(0, 'blocked'); return; }
      if (this.search.enclosed) this.trapped = this.ctx.now + 12; // closed in on all sides: wait, then look again
      this.search = null; this.trail = way; this.hopBy = this.ctx.now + 14;
    }
    if (this.ctx.now < this.trapped) { stopAt(0, 'blocked'); return; }
    if (trail) {
      const hop = trail[0], left = Math.hypot(hop.x - v.pos.x, hop.z - v.pos.z);
      if (left < 2 + v.spec.size[0] / 4) { trail.shift(); this.hopBy = this.ctx.now + 14; }
      if (!trail.length || this.ctx.now > this.hopBy || left > 45 /* somebody moved us */) { this.trail = null; this.lost = true; }
    } else if (out < 1.6) { this.walled = 0; if (this.skew < 0.45) return; }
    if (trail || out > (this.mode === 'bike' || !this.style.lawful ? 3 : 1.6)) {
      // people and cars where there is no lane: wait a moment, then creep past, and back off when nose to nose
      const { gap, side } = bodyGap(this.ctx, v, sp + 4, this.pilot.curve);
      if (gap < (this.blocked > 2.5 ? 0.8 : 1e9)) stopAt(gap, 'blocked');
      if (gap < 0.8 && this.blocked > 4 && sp < 0.3 && this.pilot.reversing <= 0 && this.backOut(1.4, -side)) this.blocked = 0;
    }
    if (this.pilot.reversing > 0) return;
    const gap = wallGap(this.ctx, this.v, (sp * sp) / (2 * this.style.brake) + sp * 0.5 + 3);
    if (gap === Infinity) return;
    stopAt(Math.max(0, gap - 0.6), 'blocked');
    if (gap > 2.6 || sp > 0.6) return;
    this.backOut(1.9);
    if (++this.walled > 1 && out > 3) this.detour();
  }
  /** Leave the path for a moment to get out of somebody's way. */
  swerve(to: Spot) { this.trail = [to]; this.hopBy = this.ctx.now + 1.3; }
  private detour() {
    this.walled = 0;
    if (this.mode !== 'car' || this.search || this.ctx.now - this.searched < 8) return;
    this.search = WayOut.begin(this.ctx, this.v);
    if (this.search) this.searched = this.ctx.now;
  }
  /** Reverse for a moment with the wheels turned so that the nose swings towards the path, or to `side` (positive right). False if there is no room. */
  backOut(seconds: number, side = 0): boolean {
    const v = this.v;
    if (!this.rearClear() || wallGap(this.ctx, v, 2.5, true) < 1.2) return false;
    if (this.trail) { spot.x = this.trail[0].x; spot.z = this.trail[0].z; } else this.path.sample(this.s + 5, this.hint, this.nudge, spot);
    const a = this.trail || this.skew > 1.2 || Math.abs(this.lateral) > 2 ? wrap(Math.atan2(spot.z - v.pos.z, spot.x - v.pos.x) - v.heading) : wrap(spot.h - v.heading);
    this.pilot.back(seconds, side ? -Math.sign(side) : Math.abs(a) < 0.15 ? 0 : -Math.sign(a) * clamp(Math.abs(a) * 1.5, 0.3, 1));
    return true;
  }
  /** Stuck for longer than makes sense: stop queueing politely and get past whatever it is. */
  force() { if (this.search || this.ctx.now < this.trapped) return; this.blocked = Math.max(this.blocked, 10); this.nudgeTo = 0; this.backOut(1.8); if (Math.abs(this.lateral) > 3) this.detour(); }

  /** Does anybody at this crossing still need us to wait? Not those already past our lane, nor those who just stand there. */
  private yieldAt(z: Zebra): boolean {
    const hw = this.v.spec.size[2] / 2;
    this.path.sample(z.s, this.hint, 0, spot);
    const px = spot.x, pz = spot.z;
    return this.ctx.zebras.busy(z.node, this.ctx.now, who => {
      if (who === this) return false;
      const b = who instanceof RoadDriver ? who.v : (who as Character), rx = b.pos.x - px, rz = b.pos.z - pz, d = Math.hypot(rx, rz), v = Math.hypot(b.vel.x, b.vel.z);
      if (d < hw + 1) return true;
      return v > 0.3 ? (rx * b.vel.x + rz * b.vel.z) / (d * v) < 0.35 : z.wait < 4;
    });
  }
  /** Cyclists: look before riding from a path onto a street. */
  private merge(front: number, dt: number, stopAt: (d: number, why: Holdup) => void) {
    for (const m of this.path.merges) {
      if (m.clear || m.s < this.s) continue;
      const n = this.ctx.g.map.nodes[m.node], half = this.ctx.graph.roadHalf(m.node), d = m.s - half - 0.5 - front;
      if (d > 14) return;
      if (d < 9) this.ctx.zebras.use(m.node, this, this.ctx.now + 1.2);
      m.wait += dt;
      if (d < 5 && (this.ctx.roadClear(n.x, n.z, 1.6 + half / 2.5, this.v.pos, this.v) || m.wait > 25)) { m.clear = true; this.ctx.zebras.use(m.node, this, this.ctx.now + 2.5 + half / 2); continue; }
      stopAt(Math.max(0, d), 'yield');
      return;
    }
  }

  /** Notice when we have been pushed off the road or spun around. */
  private track(dt: number) {
    this.path.sample(this.s, this.hint, 0, spot);
    this.skew = Math.abs(wrap(spot.h - this.v.heading));
    const off = Math.abs(this.lateral - this.nudge) > (this.mode === 'bike' ? 2.4 : 5.5) || (this.turning <= 0 && this.skew > 1.9 && this.pilot.reversing <= 0);
    // waiting for a light or a gap, even askew, is not being lost: a new path would start the waiting all over
    if (Math.abs(this.v.speed) < 0.4 && this.holdup !== 'none' && this.holdup !== 'blocked') return;
    this.turning -= dt;
    this.offTrack = off ? this.offTrack + dt : 0;
    if (this.offTrack > 1.2 && !this.trail) this.lost = true;
  }
  private targetSpeed(sp: number): number {
    const p = this.path, st = this.style, b = st.brake, fast = st.pace;
    let best = Math.min(st.cap, this.v.spec.topSpeed * 0.95), reach = (sp * sp) / (2 * b) + sp * 1.2 + 8;
    for (let i = this.hint; i < p.n; i++) {
      const d = Math.max(0, p.s[i] - this.s);
      if (d > reach) break;
      const lim = p.v[i] < 6 && !st.lawful ? p.v[i] * 1.15 : p.v[i] * fast;
      const u = Math.sqrt(lim * lim + 2 * b * d);
      if (u < best) best = u;
    }
    // facing elsewhere or away from our line: no speed until we are back on it, whatever the hurry
    const astray = Math.abs(this.lateral - this.nudge) - 1.6;
    if (this.trail) best = Math.min(best, 4.5);
    else if (this.skew > 0.7) best = Math.min(best, this.skew > 1.2 ? 3.4 : 5.5);
    else if (astray > 0) best = Math.min(best, Math.max(4.5, 11 - astray * 1.6));
    if (this.pullOver > 0) best = Math.min(best, 2.6);
    if (this.mode === 'bike' && this.lateral < -0.7 && this.nudge > -0.4) best = Math.min(best, 3); // swung wide after a turn: gently back to our half
    if (this.mode === 'bike' && this.blocked > 3) best = Math.min(best, 1.6); // squeezing through at walking pace
    if (Math.abs(this.nudgeTo) > 0.6 && st.lawful) best = Math.min(best, 7.5);
    return best;
  }
  /** Intelligent driver model interaction with something `gap` ahead moving at `vl`. */
  private follow1(v: number, vl: number, gap: number): number {
    const st = this.style;
    if (gap < 0.35) return v > 0.1 ? -9 : 0;
    const want = (this.mode === 'bike' ? 0.65 : TRAFFIC.minGap) + Math.max(0, v * st.headway + (v * (v - vl)) / (2 * Math.sqrt(st.accel * st.brake)));
    const a = st.accel * (1 - (want / gap) ** 2);
    return a > 0 ? a : Math.max(-9, a);
  }

  private leadSpeed = 0;
  /** Distance along my path, from my centre, to an obstacle overlapping the corridor shifted by `off`; Infinity if none. */
  private scan(sp: number, front: number) {
    this.leader = null; this.gap = 1e9; this.leadSpeed = 0; this.jam = 1e9;
    const p = this.path, reach = Math.max(16, sp * 3.6 + 12), hw = this.v.spec.size[2] / 2;
    p.sample(this.s + reach / 2, this.hint, 0, spot);
    for (const o of this.ctx.obstacles.near(spot.x, spot.z, reach / 2 + 8, this.v.pos)) {
      if (o.vehicle === this.v) continue;
      const h = this.overlap(o, sp, front, reach, hw, this.nudge);
      if (h < 0) continue;
      if (o.vehicle && o.speed < 1.5) this.jam = Math.min(this.jam, h + front);
      // the most demanding obstacle, not simply the nearest: a slow one further on can matter more
      if (this.follow1(sp, this.along, h) < (this.leader ? this.follow1(sp, this.leadSpeed, this.gap) : 1e9)) { this.leader = o; this.gap = h; this.leadSpeed = this.along; }
    }
  }
  private along = 0;
  /** Bumper gap to o if it is, or is about to be, in my corridor; -1 otherwise. Sets `along` to its speed along my path. */
  private overlap(o: Body2, sp: number, front: number, reach: number, hw: number, off: number): number {
    const p = this.path, me = this.s;
    let best = 1e9, bs = 0, bl = 0, bi = -1;
    for (let i = this.hint; i < p.n && p.s[i - 1] < me + reach; i++) {
      const ax = p.x[i - 1], az = p.z[i - 1], dx = p.x[i] - ax, dz = p.z[i] - az, l2 = dx * dx + dz * dz || 1e-6, t = clamp(((o.x - ax) * dx + (o.z - az) * dz) / l2, 0, 1), ex = o.x - ax - dx * t, ez = o.z - az - dz * t, d = ex * ex + ez * ez;
      if (d < best) { best = d; bi = i; bs = p.s[i - 1] + (p.s[i] - p.s[i - 1]) * t; bl = (dx * ez - dz * ex) / Math.sqrt(l2); }
    }
    if (bi < 0 || bs <= me + 0.4) return -1;
    const l = p.s[bi] - p.s[bi - 1] || 1, tx = (p.x[bi] - p.x[bi - 1]) / l, tz = (p.z[bi] - p.z[bi - 1]) / l;
    const c = Math.abs(o.cos * tx + o.sin * tz), n = Math.abs(o.cos * tz - o.sin * tx), eL = o.hl * c + o.hw * n, eW = o.hl * n + o.hw * c, va = o.vx * tx + o.vz * tz, vl = -o.vx * tz + o.vz * tx;
    this.along = va;
    const gap = bs - eL - front, lat = bl - off;
    // cars coming the other way are allowed to pass closely; people get more room
    let need = hw + eW + (o.char ? 0.55 : va < -0.8 ? 0 : o.speed < 0.4 ? 0.12 : 0.28);
    const mine = o.vehicle ? RoadDriver.of.get(o.vehicle) : undefined, agile = this.mode === 'bike';
    // among cyclists the longer it takes the closer they squeeze past each other, or a ring of them would wait for ever
    if (agile && mine?.mode === 'bike' && this.ctx.now < this.tuck) return -1; // slipping in beside them
    if (agile && mine?.mode === 'bike') need -= Math.min(0.42, Math.max(0, this.blocked - 1) * 0.09);
    if (Math.abs(lat) < need) {
      // cyclists slip through behind somebody who will have crossed by then
      if (agile && o.char && gap > 0.9 && Math.abs(vl) > 0.5 && Math.abs(lat + vl * clamp(gap / Math.max(sp, 2.2), 0, 1.5)) > need + 0.25) return -1;
      // side by side with another of ours (lanes merging): whoever is ahead goes first, and only one of us waits
      if (mine && mine.style.lawful && gap < 0.5) {
        const lead = bs + eL - front;
        if (lead < -0.4 || (mine.leader?.vehicle === this.v && mine.gap < 1 && this.v.id < o.vehicle!.id)) return -1;
      }
      return Math.max(0, gap);
    }
    // people and vehicles we do not control: look where they are heading
    if ((o.char || !mine || !mine.style.lawful) && Math.abs(vl) > 0.5) {
      const t = clamp(gap / Math.max(sp, 2.5), 0, agile ? 1.5 : o.char ? 2.4 : 2), l2 = lat + vl * t;
      if (o.char) need += agile ? 0.22 : 0.3;
      if (lat * l2 < 0 || Math.abs(l2) < need) return Math.max(0, gap);
    }
    return -1;
  }
  /** Is that vehicle just waiting its turn like everybody else? */
  private queued(o: Body2): boolean {
    let v = o.vehicle, hops = 0;
    while (v && hops++ < 12) {
      const d = RoadDriver.of.get(v);
      if (!d) return false;
      if (d.leader?.vehicle === this.v) return false; // nose to nose: each would wait for the other for ever
      if (d.holdup === 'leader' && d.leader?.vehicle) { v = d.leader.vehicle; continue; }
      return d.holdup !== 'told' && d.holdup !== 'blocked' && d.holdup !== 'end' && !d.lost;
    }
    return hops >= 12;
  }

  // ── going around things ──
  private dodge(sp: number) {
    const p = this.path, hw = this.v.spec.size[2] / 2;
    // out in the other half when somebody comes: back behind the one we wanted to pass, and keep rolling
    if (this.mode === 'bike' && (this.nudge < -0.4 || this.nudgeTo < -0.4) && this.oncoming(Math.min(this.nudge, this.nudgeTo), sp, TUCK_IN)) { this.nudgeTo = 0; this.tuck = this.ctx.now + 1.6; return; }
    if (this.ctx.now < this.tuck) return;
    if (this.mode === 'bike' && this.nudgeTo === 0 && this.lateral < -0.6 && this.oncoming(this.lateral, sp, TUCK_IN)) { this.tuck = this.ctx.now + 0.8; return; }
    if (this.nudgeTo !== 0) {
      if (this.free(0, hw, 9 + sp * 1.2, true) && !(this.mode === 'bike' && this.beside(0, sp))) this.nudgeTo = 0;
      else if (!this.free(this.nudgeTo, hw, 8 + sp, false) && this.blocked > TRAFFIC.blockedSwerve) this.nudgeTo = 0;
      return;
    }
    const o = this.leader;
    if (!o || this.gap > 26) return;
    // nose to nose with a person who cannot get round us: give them some air
    if (o.char && this.gap < 0.7 && this.blocked > 4 && sp < 0.3 && this.pilot.reversing <= 0 && this.rearClear()) { this.blocked = 0; this.pilot.back(0.9, 0); return; }
    const slow = o.vehicle && /bicycle|ebike|scooter|skateboard|cart/.test(o.vehicle.spec.cls) && o.speed < this.style.cap && (this.mode === 'bike' ? o.speed < Math.min(p.v[this.hint] * this.style.pace, this.style.cap) * 0.8 : o.speed < p.v[this.hint] * 0.62) && this.leadSpeed > 0.5
      || o.char && this.mode === 'bike' && this.gap < 5 + sp * 1.4 && this.leadSpeed < Math.max(sp, 2) * 0.75; // cyclists weave round people on foot without stopping first
    if (!slow && this.blocked < (this.style.lawful ? TRAFFIC.blockedSwerve : 0.25)) return;
    const d = p.edgeAt(this.s);
    if (d < 0) return;
    const e = this.ctx.graph.edge(d), lane = p.offset(d, Math.min(this.path.legs[0]?.lane ?? 0, this.ctx.graph.lanes(d) - 1)), half = e.w / 2, wide = o.hl * Math.abs(o.sin * Math.cos(this.v.heading) - o.cos * Math.sin(this.v.heading)) + o.hw;
    p.project(o.x, o.z, this.hint + 2, at);
    // room to the left edge and to the right edge (a little over the kerb when we have waited long enough)
    const spare = this.blocked > 9 ? 2.6 : this.blocked > 5 ? 1.2 : 0, left = -(lane + half) + hw - spare, right = half - lane - hw + 0.4 + spare;
    const room = o.char ? 0.85 : 0.55;
    for (const off of [at.lat - wide - hw - room, at.lat + wide + hw + room]) {
      if (off < left || off > right || (this.mode === 'bike' && (this.beside(off, sp) || (off < 0 && this.oncoming(off, sp, OVERTAKE))))) continue;
      if (!this.free(off, hw, this.gap + o.hl * 2 + 10, false)) continue;
      this.nudgeTo = off;
      // too close to steer round it from here: back up a little first
      if (this.gap < Math.abs(off) * 1.1 + 0.6 && sp < 0.5 && this.rearClear()) this.pilot.back(1.4, 0);
      return;
    }
  }
  /** Keep an arm's length from whoever rides beside us. True for the one of the two who should drop back a little. */
  private elbows(): boolean {
    const { v } = this, c = Math.cos(v.heading), s = Math.sin(v.heading), l = v.spec.size[0] / 2;
    let push = 0, back = false;
    for (const o of this.ctx.obstacles.near(v.pos.x + c * 17, v.pos.z + s * 17, 24, v.pos)) {
      if (!o.vehicle || o.vehicle === v || o.hw > 0.6) continue;
      const rx = o.x - v.pos.x, rz = o.z - v.pos.z, along = rx * c + rz * s, side = rz * c - rx * s, room = 0.95 - Math.abs(side);
      // somebody is coming towards us on our line: both keep right, and for the player in good time and with more room
      if (along > 0 && (o.cos * c + o.sin * s < -0.5 || along > 7)) {
        const ours = RoadDriver.of.has(o.vehicle), wide = ours ? 1 : 1.6, closing = Math.max(0, v.speed + o.speed);
        this.path.project(o.x, o.z, this.hint, ahead, 60); // where they are beside our way, bends included
        if (ahead.s - this.s > l + o.hl + Math.max(6, closing * (ours ? 1.2 : 2.8))) continue;
        this.path.sample(ahead.s, ahead.i, 0, spot);
        if (o.cos * Math.cos(spot.h) + o.sin * Math.sin(spot.h) > -0.6 || ahead.lat < -wide || ahead.lat > 1) continue;
        push = Math.max(push, ahead.lat + wide);
        continue;
      }
      if (Math.abs(along) > l + o.hl + 0.4 || room <= 0) continue;
      push += side > 0 ? -room : room;
      if (room > 0.2 && (Math.abs(along) < 0.15 ? v.id > o.vehicle.id : along > 0)) back = true;
    }
    this.shy = clamp(push, -0.8, 1.5);
    return back;
  }
  /** About to meet the player, or anybody else we do not steer, on two wheels? Whoever of us can brakes. */
  private clash(): boolean {
    const { v } = this;
    for (const o of this.ctx.obstacles.near(v.pos.x, v.pos.z, 15, v.pos)) {
      if (!o.vehicle || o.vehicle === v || o.hw > 0.6 || o.speed < 1 || RoadDriver.of.has(o.vehicle)) continue;
      const rx = o.x - v.pos.x, rz = o.z - v.pos.z, vx = o.vx - v.vel.x, vz = o.vz - v.vel.z, v2 = vx * vx + vz * vz, t = v2 > 0.5 ? -(rx * vx + rz * vz) / v2 : -1;
      if (t < 0.05 || t > 1.9 || rx * Math.cos(v.heading) + rz * Math.sin(v.heading) < 0) continue; // whoever comes from behind passes us by themselves
      if (Math.hypot(rx + vx * t, rz + vz * t) < 1.15) return true;
    }
    return false;
  }
  /** Will somebody who comes towards us need the line shifted by `off` within `seconds`? Everybody counts, the player above all, moving or standing. */
  private oncoming(off: number, sp: number, seconds: number): boolean {
    const p = this.path, me = this.s, hw = this.v.spec.size[2] / 2, far = (sp + 10) * seconds + 8;
    p.sample(me + far / 2, this.hint, 0, spot);
    for (const o of this.ctx.obstacles.near(spot.x, spot.z, far / 2 + 6, this.v.pos)) {
      if (!o.vehicle || o.vehicle === this.v) continue;
      p.project(o.x, o.z, this.hint, ahead, 90);
      const d = ahead.s - me;
      if (d < 0.5 || d > far) continue;
      p.sample(ahead.s, ahead.i, 0, spot);
      const c = Math.cos(spot.h), s = Math.sin(spot.h), va = o.vx * c + o.vz * s, vl = o.vz * c - o.vx * s;
      if (va > -0.5 && o.cos * c + o.sin * s > -0.5) continue; // same way as we
      const t = d / Math.max(1, sp - va), lat = ahead.lat + clamp(vl * t, -1.5, 1.5) * 0.5;
      if (d < (sp + Math.max(0, -va)) * seconds + 5 && Math.min(ahead.lat, lat) < off + hw + o.hw + 0.7 + 2.2 && Math.max(ahead.lat, lat) > off - hw - o.hw - 0.7) return true;
    }
    return false;
  }
  /** A look over the shoulder: is somebody next to us, or about to be, on the way to the line shifted by `off`? */
  private beside(off: number, sp: number): boolean {
    const { v } = this, c = Math.cos(v.heading), s = Math.sin(v.heading), to = off - this.lateral, l = v.spec.size[0] / 2;
    for (const o of this.ctx.obstacles.near(v.pos.x - c * 2, v.pos.z - s * 2, 11, v.pos)) {
      if (o.vehicle === v || o === this.leader) continue;
      const rx = o.x - v.pos.x, rz = o.z - v.pos.z, along = rx * c + rz * s, side = rz * c - rx * s, fast = o.vx * c + o.vz * s - sp, w = o.hw + v.spec.size[2] / 2 + 0.35;
      if (along > l + o.hl + 0.4 || along < -(l + o.hl + 0.6 + Math.max(0, fast) * 1.6)) continue;
      if (side > Math.min(0, to) - w && side < Math.max(0, to) + w) return true;
    }
    return false;
  }
  /** Drift to the kerb, unless something stands there or we are in a junction. */
  private makeRoom(dt: number) {
    this.pullOver -= dt;
    const p = this.path, d = p.edgeAt(this.s), hw = this.v.spec.size[2] / 2;
    if (d < 0 || p.gates.some(g => g.start < this.s + 9 && g.end > this.s - 4)) { this.nudgeTo = 0; return; }
    const g = this.ctx.graph, off = clamp(g.edge(d).w / 2 - g.offset(d, Math.min(p.legs[0]?.lane ?? 0, g.lanes(d) - 1), this.mode) - hw - 0.15, 0, 1.6);
    this.nudgeTo = this.pullOver > 0 && this.free(off, hw, 12, true) ? off : 0;
  }
  private rearClear(): boolean {
    const v = this.v, c = Math.cos(v.heading), s = Math.sin(v.heading), hl = v.spec.size[0] / 2;
    for (const o of this.ctx.obstacles.near(v.pos.x - c * (hl + 2.5), v.pos.z - s * (hl + 2.5), 6, v.pos)) {
      if (o.vehicle === v) continue;
      const rx = o.x - v.pos.x, rz = o.z - v.pos.z, along = -(rx * c + rz * s) - hl - o.hl, side = Math.abs(-rx * s + rz * c);
      if (along > -1 && along < 4 && side < v.spec.size[2] / 2 + o.hw + 0.3) return false;
    }
    return true;
  }
  /** Would the corridor shifted by `off` be free for `len` metres, including of oncoming traffic? */
  private free(off: number, hw: number, len: number, behind: boolean): boolean {
    const p = this.path, front = this.s + this.v.spec.size[0] / 2, reach = Math.max(len, off < -0.5 ? (this.mode === 'bike' ? 26 : 55) : 0) + 4;
    p.sample(this.s + reach / 2, this.hint, 0, spot);
    const list = this.ctx.obstacles.near(spot.x, spot.z, reach / 2 + 8, this.v.pos);
    for (const o of list) {
      if (o.vehicle === this.v) continue;
      const h = this.overlap(o, 6, front, reach, hw + 0.1, off);
      if (h >= 0 && (h < len || (this.along < -1 && !(o.char && this.mode === 'bike')))) return false;
      if (behind && o.vehicle && Math.hypot(o.x - this.v.pos.x, o.z - this.v.pos.z) < o.hl + this.v.spec.size[0] / 2 + 0.6) return false;
    }
    return true;
  }

  // ── junctions ──
  private gates(sp: number, front: number, dt: number, stopAt: (d: number, why: Holdup) => void) {
    const st = this.style;
    for (const g of this.path.gates) {
      if (g.end < this.s) continue;
      const d = g.stop - front;
      // still standing at the line (held up at the crossing, say) counts as not having gone yet
      if (g.cleared) { if (!st.lawful || d < (sp < 1 ? -1 : 0.3) || !this.turnedRed(g, sp, Math.max(0.2, d))) continue; this.revoke(g); }
      if (!st.lawful) { g.cleared = true; continue; }
      if (d < -5) { this.claim(g); continue; } // already over the line: get out of the way
      const braking = (sp * sp) / (2 * st.brake);
      if (d > braking * 1.25 + sp * 1.4 + 9) return;
      const rule = g.j.approaches.get(g.approach)?.rule ?? 'yield';
      let why: Holdup = 'yield', ok = true;
      if (rule === 'signal') {
        this.ctx.junctions.light(g.j, g.j.approaches.get(g.approach)!.phase, this.ctx.g.net.now(), lamp);
        const canStop = (sp * sp) / (2 * Math.max(0.2, d)) < 3.4, patient = g.turn < 0 && g.wait > 6 && d < 3.5 && lamp.left > 1.3;
        if (lamp.light === 'red' || (lamp.light === 'yellow' && canStop && !patient)) { ok = false; why = 'light'; }
      } else if (rule === 'stop' && !g.stopped) {
        if (sp < 0.35 && d < 3.2) g.stopped = true;
        ok = false; why = 'sign';
      }
      if (ok && rule !== 'main' && rule !== 'signal' && d > 5 + sp) ok = false; // give way from the line, not from afar
      if (sp < 0.5 && d < 5) g.wait += why === 'light' ? 0 : dt;
      if (ok) ok = this.mayEnter(g, sp, rule);
      if (ok) { this.claim(g); continue; }
      stopAt(d, why);
      return;
    }
  }
  /** The light changed after we were waved through but before we got there. */
  private turnedRed(g: Gate, sp: number, d: number): boolean {
    if (!g.j.plan) return false;
    this.ctx.junctions.light(g.j, g.j.approaches.get(g.approach)?.phase ?? 0, this.ctx.g.net.now(), lamp);
    return lamp.light !== 'green' && (sp * sp) / (2 * d) < (lamp.light === 'red' ? 7 : 3.4);
  }
  private revoke(g: Gate) { g.cleared = false; const i = this.claims.findIndex(q => q.g === g); if (i >= 0) this.release(i); }
  private claim(g: Gate) {
    g.cleared = true;
    const me = this, hl = this.v.spec.size[0] / 2;
    const c: Claim = { owner: this, approach: g.approach, pts: g.pts, len: g.end - g.start, halfW: this.v.spec.size[2] / 2, rear: () => me.s - hl - 0.6 - g.start, speed: () => Math.abs(me.v.speed), since: this.ctx.now, rank: 0 };
    g.j.claims.push(c);
    this.claims.push({ j: g.j, c, g });
  }
  private mayEnter(g: Gate, sp: number, rule: string): boolean {
    const len = this.v.spec.size[0], hw = this.v.spec.size[2] / 2, j = g.j;
    // never stop inside the box
    if (this.jam > g.stop && this.jam < g.end + len + 2.2 && g.wait < 22) return false;
    for (const c of j.claims) {
      if (c.owner === this) continue;
      if (c.approach === g.approach) continue; // same queue: ordinary following applies
      if (g.wait > 11 && c.speed() < 0.3 && this.ctx.now - c.since > 6) continue; // they are stuck, squeeze by
      if (conflict(g.pts, c, hw)) return false;
    }
    if (g.wait > 16) return true;
    // vehicles we do not control: assume they carry on as they are
    for (const o of this.ctx.obstacles.near(j.x, j.z, 48, this.v.pos)) {
      if (!o.vehicle || o.vehicle === this.v || o.speed < 1.5) continue;
      const d = RoadDriver.of.get(o.vehicle);
      if (d && d.style.lawful) continue;
      const rx = o.x - this.v.pos.x, rz = o.z - this.v.pos.z, ahead = rx * Math.cos(this.v.heading) + rz * Math.sin(this.v.heading);
      if (ahead < 0 && Math.cos(Math.atan2(o.vz, o.vx) - this.v.heading) > 0.6) continue; // behind us, same way
      for (let t = 0.4; t <= 3.2; t += 0.4) {
        const x = o.x + o.vx * t, z = o.z + o.vz * t;
        for (let i = 0; i < g.pts.length; i += 2) if ((g.pts[i] - x) ** 2 + (g.pts[i + 1] - z) ** 2 < (hw + o.hw + 0.9) ** 2) return false;
      }
    }
    return rule === 'main' || sp < 60;
  }
  private releasePassed() {
    for (let i = this.claims.length - 1; i >= 0; i--) { const q = this.claims[i]; if (q.c.rear() > q.c.len || q.g.start > this.s + 90) this.release(i); }
  }
  private release(i: number) { const q = this.claims[i], k = q.j.claims.indexOf(q.c); if (k >= 0) q.j.claims.splice(k, 1); this.claims.splice(i, 1); }
  private releaseAll() { while (this.claims.length) this.release(this.claims.length - 1); }

  mask() { return maskOf(this.mode); }
}

/** Do my curve and the part of theirs they have not yet cleared come too close? */
function conflict(mine: Float32Array, c: Claim, hw: number): boolean {
  const need = (hw + c.halfW + 0.45) ** 2, rear = c.rear(), p = c.pts;
  let run = 0;
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, l = Math.hypot(dx, dz);
    run += l;
    if (run < rear) continue;
    for (let k = 0; k < mine.length; k += 2) {
      const t = clamp(((mine[k] - ax) * dx + (mine[k + 1] - az) * dz) / (l * l || 1e-6), 0, 1), ex = mine[k] - ax - dx * t, ez = mine[k + 1] - az - dz * t;
      if (ex * ex + ez * ez < need) return true;
    }
  }
  return false;
}
