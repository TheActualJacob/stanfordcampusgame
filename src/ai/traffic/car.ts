import * as THREE from 'three';
import type { Character, Vehicle } from '../../core/types';
import { groups } from '../../core/physics';
import { EVADE, TRAFFIC } from '../config';
import type { Ctx } from '../context';
import { clamp, settled } from '../geom';
import type { Mode } from '../road/graph';
import type { RouteSource } from '../road/path';
import { CALM, HURRIED, RoadDriver, type Style } from './driver';
import { Wander } from './wander';

const aside = new THREE.Vector3();
/** A collision group of their own, for the solver only. */
const BIKES = 0x100;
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

  /** `route` for those who know where they are going; everybody else wanders. */
  constructor(readonly ctx: Ctx, readonly v: Vehicle, readonly mode: Mode, route?: RouteSource) {
    const r = ctx.rnd;
    this.calm = mode === 'car'
      ? { ...CALM, pace: 0.88 + r() * 0.24, headway: 1.05 + r() * 0.6, accel: 1.6 + r() * 0.9 }
      : { ...CALM, pace: 0.7 + r() * 0.35, cap: /scooter|ebike/.test(v.spec.cls) ? 6.5 : 5.5, headway: 0.8, accel: 1.8, latAccel: 2.2 };
    this.driver = new RoadDriver(ctx, v, mode, this.calm, route ?? new Wander(ctx, mode));
    this.think = r() / TRAFFIC.thinkHz;
    if (mode === 'bike' && v.spec.cls !== 'cart') this.slim(true); // a campus cart may use the paths, too
  }

  /** The driver is one of ours and in their seat (or the car is far enough away not to need one). */
  get drivable() { return this.mood === 'drive' || this.mood === 'flee' || this.mood === 'shaken'; }

  control(dt: number) { if (this.drivable) this.driver.control(dt); }

  update(dt: number) {
    const { ctx, v } = this, now = ctx.now, d = this.driver;
    if (this.mood === 'out' || this.mood === 'returning') { this.onFoot(); return; }
    if (this.person && !this.busy && this.person.vehicle !== v && v.occupants[0] !== this.person && ctx.g.characters.all.has(this.person)) { this.mood = 'returning'; this.until = now + 9; this.driver.halt = true; return; } // fell off: pick it up and carry on
    if (v.wrecked) { if (this.person && this.person.vehicle === v && !this.busy) this.stepOut(null, 1e9); return; }
    d.think(dt);
    if (this.asked) { d.halt = true; this.hand(); return; }
    if (this.mood === 'shaken') { d.halt = true; if (now > this.until && (Math.abs(v.speed) < 1 || now > this.until + 4)) this.settle(); } // come to rest first
    if (this.mood === 'flee' && now > this.until) { this.mood = 'drive'; d.style = this.calm; d.path.latAccel = this.calm.latAccel; }
    if (this.mode === 'bike' && d.leader?.char && d.gap < 4 && d.leader.speed < 0.4 && Math.abs(v.speed) < 2.2 && now > this.nextHonk && ctx.playerDistance(v.pos.x, v.pos.z) < 120) this.bell(d.leader.char);
    if (this.mode === 'car' && this.mood === 'drive' && ctx.sirens.length) this.giveWay();
    if (d.lost) this.rejoin(false);
    // boxed in for good: give up on this street and go back the way we came
    else if (d.idle > (this.mode === 'bike' ? 8 : 32) && d.holdup !== 'light' && d.holdup !== 'told' && now > this.nextTurn) { this.nextTurn = now + ctx.jitter(16, 24); this.rejoin(true); }
    // an impatient tap on the horn when something that should not be there is in the way
    if (this.mode === 'car' && d.blocked > 1.6 && now > this.nextHonk && ctx.playerDistance(v.pos.x, v.pos.z) < 70) this.grumble();
    else if (d.blocked < 0.1 && now > this.nextHonk + 6) this.taps = 0;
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
  /** A tap, another one, a long one, and then they have made their point: nobody leans on the horn for minutes, and two cars never honk at once. */
  private grumble() {
    const { ctx } = this, now = ctx.now;
    if (Math.abs(now - TrafficCar.lastHorn) < 1.6) { this.nextHonk = now + ctx.jitter(1, 2.5); return; }
    TrafficCar.lastHorn = now;
    this.horn = this.taps < 2 ? ctx.jitter(0.14, 0.26) : ctx.jitter(0.6, 0.95);
    this.nextHonk = now + (this.taps < 1 ? ctx.jitter(3.5, 6) : this.taps < 2 ? ctx.jitter(6, 10) : ctx.jitter(35, 60));
    this.taps++;
  }
  private taps = 0; private static lastHorn = -9;
  honk(seconds: number) { if (this.mode === 'car' && this.ctx.now > this.nextHonk) { this.horn = seconds; this.nextHonk = this.ctx.now + 2.5; } }

  /** Pick up the road again after being shoved off it. */
  private rejoin(turn: boolean) {
    const to = this.ctx.join(this.v, this.mode, this.driver.mask(), 40, turn);
    if (!to) { this.mood = 'gone'; return; }
    this.driver.start(to.d, to.s, 0);
    if (turn) { this.driver.turning = 12; this.driver.pilot.back(1.6, 0); } else this.driver.path.legs[0].lane = this.driver.laneAt(to.d);
  }

  /** Pull up, get out and leave the car to whoever asked. */
  askOut(done: (ok: boolean) => void) { if (this.asked || !this.person || this.person.vehicle !== this.v || !this.drivable) done(false); else this.asked = done; }
  private asked: ((ok: boolean) => void) | null = null;
  private hand() {
    const done = this.asked!, p = this.person!;
    if (Math.abs(this.v.speed) > 0.4 || !this.doorClear() || this.busy) return;
    this.busy = true; this.asked = null;
    settled(this.ctx.g.characters.alight(p), ok => { this.busy = false; done(ok); });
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
  /** On two wheels in the way of something: ride aside, or hop off when it is nearly there. */
  threatened(by: Vehicle, eta: number, to: { x: number; z: number } | null, hop: boolean) {
    if (!this.drivable || this.busy || !this.person || this.person.vehicle !== this.v) return;
    if (eta > EVADE.hopOff || !hop) { if (to) this.driver.swerve(to); return; }
    this.busy = true;
    this.mood = 'out';
    this.culprit = by.pos;
    this.until = this.ctx.now + this.ctx.jitter(4, 6);
    settled(this.ctx.g.characters.alight(this.person, { instant: true }), () => { this.busy = false; });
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
    if (near && this.person && this.person.vehicle === this.v && this.ctx.rnd() < 0.75 && Math.abs(this.v.speed) < 1 && this.doorClear()) this.stepOut(this.culprit, this.ctx.jitter(6, 10));
    else this.mood = 'drive';
  }

  /** Look before opening the door: nobody coming along that side? */
  private doorClear() { const p = this.v.doorPoint(0); return this.ctx.roadClear(p.x, p.z, 2, this.v.pos, this.v); }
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
    if (ctx.evading(c)) return;
    if (this.busy || c.down || c.vehicle) { if (c.vehicle === v && !this.busy) this.ride(); return; }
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
    if (d > 12 && ctx.now < this.until) { c.move((dx / d) * 1.7, (dz / d) * 1.7); return; } // from here on they find their own way round the car
    c.move(0, 0);
    this.busy = true;
    settled(ctx.g.characters.board(c, v, 0, { instant: ctx.now >= this.until }), ok => { this.busy = false; if (ok) this.ride(); else this.mood = 'gone'; });
  }

  /**
   * Cyclists in a crowd brush past each other. Bodies would hook into one another and never come free, so ours do not push each
   * other. Cars, people, walls and the player's own bike still do.
   */
  private slim(on: boolean) { const { body } = this.v; for (let i = 0; i < body.numColliders(); i++) body.collider(i).setSolverGroups(on ? groups(BIKES, 0xffff & ~BIKES) : 0xffffffff); }
  /** Back in the seat or on the saddle: on we go. */
  private ride() { this.mood = 'drive'; this.driver.halt = false; this.driver.blocked = 0; }
  /** A cyclist's bell: whoever stands in the way takes a step aside, away from our line. */
  private bell(c: Character) {
    const { v, ctx } = this, h = v.heading, r = (c.pos.z - v.pos.z) * Math.cos(h) - (c.pos.x - v.pos.x) * Math.sin(h), k = r >= 0 ? 1 : -1;
    this.nextHonk = ctx.now + ctx.jitter(2.5, 4);
    this.horn = 0.15;
    if (c.kind !== 'ped' || c.remote || c.down || c.vehicle || c.data.sits) return;
    c.dodge?.(aside.set(-Math.sin(h) * k, 0, Math.cos(h) * k), 'step');
  }

  dispose() { if (this.mode === 'bike' && this.v.spec.cls !== 'cart' && this.ctx.g.vehicles.all.has(this.v)) this.slim(false); this.asked?.(false); this.asked = null; this.driver.dispose(); }
}
