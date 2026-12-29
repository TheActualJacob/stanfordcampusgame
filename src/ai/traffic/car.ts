import type { Character, Vehicle } from '../../core/types';
import { TRAFFIC } from '../config';
import type { Ctx } from '../context';
import { clamp, settled } from '../geom';
import type { Mode } from '../road/graph';
import { CALM, HURRIED, RoadDriver, type Style } from './driver';
import { Wander } from './wander';

export type Mood = 'drive' | 'shaken' | 'out' | 'returning' | 'flee' | 'gone';

/** One ambient motorist or cyclist: a RoadDriver plus a person with opinions. */
export class TrafficCar {
  readonly driver: RoadDriver;
  readonly calm: Style;
  person: Character | null = null;
  mood: Mood = 'drive';
  private until = 0; private horn = 0; private nextHonk = 0; private nextTurn = 0; private busy = false;
  /** Whoever wronged them. */
  private culprit: { x: number; z: number } | null = null;
  think = 0;

  constructor(readonly ctx: Ctx, readonly v: Vehicle, readonly mode: Mode) {
    const r = ctx.rnd;
    this.calm = mode === 'car'
      ? { ...CALM, pace: 0.88 + r() * 0.24, headway: 1.05 + r() * 0.6, accel: 1.6 + r() * 0.9 }
      : { ...CALM, pace: 0.7 + r() * 0.35, cap: /scooter|ebike/.test(v.spec.cls) ? 6.5 : 5.5, headway: 0.8, accel: 1.3, latAccel: 2.2 };
    this.driver = new RoadDriver(ctx, v, mode, this.calm, new Wander(ctx, mode));
    this.think = r() / TRAFFIC.thinkHz;
  }

  /** The driver is one of ours and in their seat (or the car is far enough away not to need one). */
  get drivable() { return this.mood === 'drive' || this.mood === 'flee' || this.mood === 'shaken'; }

  control(dt: number) { if (this.drivable) this.driver.control(dt); }

  update(dt: number) {
    const { ctx, v } = this, now = ctx.now, d = this.driver;
    if (this.mood === 'out' || this.mood === 'returning') { this.onFoot(); return; }
    if (v.wrecked) { if (this.person && this.person.vehicle === v && !this.busy) this.stepOut(null, 1e9); return; }
    d.think(dt);
    if (this.mood === 'shaken') { d.halt = true; if (now > this.until) this.settle(); }
    if (this.mood === 'flee' && now > this.until) { this.mood = 'drive'; d.style = this.calm; d.path.latAccel = this.calm.latAccel; }
    if (this.mode === 'car' && this.mood === 'drive' && ctx.sirens.length) this.giveWay();
    if (d.lost) this.rejoin(false);
    // boxed in for good: give up on this street and go back the way we came
    else if (d.idle > 32 && d.holdup !== 'light' && d.holdup !== 'told' && now > this.nextTurn) { this.nextTurn = now + ctx.jitter(16, 24); this.rejoin(true); }
    // an impatient tap on the horn when something that should not be there is in the way
    if (this.mode === 'car' && d.blocked > 1.6 && now > this.nextHonk && ctx.playerDistance(v.pos.x, v.pos.z) < 70) { this.horn = ctx.jitter(0.25, 0.9); this.nextHonk = now + ctx.jitter(3, 9); }
    if (this.horn > 0) { this.horn -= dt; v.controls.horn = this.horn > 0; }
  }

  /** Pull over for emergency vehicles closing in from behind or ahead. */
  private giveWay() {
    const p = this.v.pos;
    for (const u of this.ctx.sirens) {
      const dx = p.x - u.pos.x, dz = p.z - u.pos.z, d = Math.hypot(dx, dz);
      if (u !== this.v && d < 55 && (dx * u.vel.x + dz * u.vel.z) / (d || 1) > 5) { this.driver.pullOver = 1.6; return; }
    }
  }
  honk(seconds: number) { if (this.mode === 'car' && this.ctx.now > this.nextHonk) { this.horn = seconds; this.nextHonk = this.ctx.now + 2.5; } }

  /** Pick up the road again after being shoved off it. */
  private rejoin(turn: boolean) {
    const { ctx, v } = this, g = ctx.graph, good = g.good(this.mode), hit = ctx.g.map.nearestEdge(v.pos.x, v.pos.z, this.driver.mask(), 40, e => !!(good[e.i * 2] || good[e.i * 2 + 1]));
    if (!hit) { this.mood = 'gone'; return; }
    const along = Math.cos(hit.heading - v.heading) >= 0 !== turn, e = hit.edge.i * 2, fwd = good[e] && (along || !good[e + 1]), d = fwd ? e : e + 1;
    this.driver.start(d, fwd ? hit.s : hit.edge.len - hit.s, 0);
    if (turn) { this.driver.turning = 12; this.driver.pilot.back(1.6, 0); } else this.driver.path.legs[0].lane = this.driver.laneAt(d);
  }

  /** Something hit the car. */
  bumped(strength: number, by: { x: number; z: number } | null, hostile: boolean) {
    if (!this.drivable) return;
    this.culprit = by;
    if (hostile) { this.panic(12); return; }
    this.mood = 'shaken';
    this.until = this.ctx.now + clamp(0.8 + strength * 0.12, 0.8, 2.2);
    this.honk(0.7);
  }
  /** Step on it and ignore the rules for a while. */
  panic(seconds: number) {
    if (!this.drivable) return;
    this.mood = 'flee';
    this.until = this.ctx.now + seconds;
    this.driver.style = this.mode === 'car' ? { ...HURRIED, cap: 24, lawful: false } : { ...HURRIED, cap: 9 };
    this.driver.halt = false;
  }
  private settle() {
    this.driver.halt = false;
    const near = this.culprit && this.ctx.playerDistance(this.v.pos.x, this.v.pos.z) < 40;
    if (near && this.person && this.person.vehicle === this.v && this.ctx.rnd() < 0.75 && Math.abs(this.v.speed) < 1) this.stepOut(this.culprit, this.ctx.jitter(6, 10));
    else this.mood = 'drive';
  }

  private stepOut(at: { x: number; z: number } | null, seconds: number) {
    const c = this.person!;
    this.busy = true;
    this.mood = 'out';
    this.culprit = at;
    this.until = this.ctx.now + seconds;
    settled(this.ctx.g.characters.alight(c), () => { this.busy = false; });
  }
  private onFoot() {
    const { ctx, v } = this, c = this.person;
    if (!c || c.remote || !ctx.g.characters.all.has(c)) { this.mood = 'gone'; return; }
    if (this.busy || c.down || c.vehicle) { if (c.vehicle === v && !this.busy) this.mood = 'drive'; return; }
    if (this.mood === 'out') {
      const t = this.culprit;
      if (t) {
        const dx = t.x - c.pos.x, dz = t.z - c.pos.z, d = Math.hypot(dx, dz) || 1;
        c.face(Math.atan2(dz, dx));
        if (d > 3.2 && d < 14) c.move((dx / d) * 1.4, (dz / d) * 1.4); else { c.move(0, 0); if (!c.action) c.play(ctx.rnd() < 0.5 ? 'yell' : 'point'); }
      } else c.move(0, 0);
      if (ctx.now > this.until && !v.wrecked) { this.mood = 'returning'; this.until = ctx.now + 9; c.stopAction(); c.face(null); }
      return;
    }
    // walk back to the door and drive off
    if (v.occupants[0] && v.occupants[0] !== c) { this.mood = 'gone'; return; }
    const p = v.doorPoint(0), dx = p.x - c.pos.x, dz = p.z - c.pos.z, d = Math.hypot(dx, dz);
    if (d > 1.4 && ctx.now < this.until) { c.move((dx / d) * 1.7, (dz / d) * 1.7); return; }
    c.move(0, 0);
    this.busy = true;
    settled(ctx.g.characters.board(c, v, 0, { instant: ctx.now >= this.until }), ok => { this.busy = false; if (ok) { this.mood = 'drive'; this.driver.blocked = 0; } else this.mood = 'gone'; });
  }

  dispose() { this.driver.dispose(); }
}
