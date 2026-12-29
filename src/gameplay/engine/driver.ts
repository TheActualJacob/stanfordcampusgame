/**
 * Gets an AI vehicle or person to a place, whatever state the AI system is in. Asks g.ai first; if nothing moves, a small
 * built-in path follower takes over, and if that is stuck where the player cannot see, the vehicle is set down further along
 * its route. Missions therefore never hang on a jammed car.
 */
import * as THREE from 'three';
import { MASK } from '../../core/mapdata';
import type { Character, Game, Vehicle } from '../../core/types';
import { angDiff, dist, headingTo, type XZ } from '../places';
import { Polyline } from '../routes';

export type Dest = XZ | (() => XZ);
export interface DriveOpts { speed?: number; aggressive?: boolean; /** arrival radius */ r?: number; onArrive?(): void; /** keep rolling at the end instead of braking */ roll?: boolean; /** follow exactly this line, for a turn in the middle of the road that traffic would never make */ line?: Polyline }
const at = (d: Dest): XZ => (typeof d === 'function' ? d() : d);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const TAKEOVER = 2.5, HOP = 7;

export class Driver {
  arrived = false; stopped = false; /** True while the built-in follower is steering. */ manual = false;
  private ai: { stop(): void } | null = null; private line: Polyline | null = null; private s = 0; private lineEnd: XZ = { x: 0, z: 0 };
  private still = 0; private last: XZ; private clock = 0; private replan = 0;
  constructor(private g: Game, readonly v: Vehicle, private dest: Dest, private o: DriveOpts = {}) { this.last = { x: v.pos.x, z: v.pos.z }; if (o.line) this.manual = true; else this.ask(); }
  get speed() { return this.o.speed ?? 13; }
  /** New target and/or speed without a stop in between. */
  go(dest: Dest, o: DriveOpts = {}) { this.dest = dest; this.o = { ...this.o, ...o }; this.arrived = false; this.line = null; this.replan = 0; if (!this.manual) this.ask(); }
  private ask() { this.ai?.stop(); this.ai = this.g.ai.driveTo(this.v, this.dest, { speed: this.speed, aggressive: this.o.aggressive }); }
  stop(brake = true) { if (this.stopped) return; this.stopped = true; this.ai?.stop(); this.ai = null; if (this.g.vehicles.all.has(this.v)) Object.assign(this.v.controls, { throttle: 0, brake: brake && this.v.speed > 0.5 ? 1 : 0, steer: 0, boost: false, handbrake: brake }); }

  update(dt: number) {
    if (this.stopped || this.v.wrecked || !this.g.vehicles.all.has(this.v)) return; const v = this.v, to = at(this.dest), d = dist(v.pos, to);
    if (d < (this.o.r ?? 12)) { if (!this.arrived) { this.arrived = true; if (!this.o.roll) { this.ai?.stop(); this.ai = null; Object.assign(v.controls, { throttle: 0, brake: v.speed > 0.5 ? 1 : 0, steer: 0 }); } this.o.onArrive?.(); } if (!this.o.roll) { v.controls.throttle = 0; v.controls.brake = v.speed > 0.5 ? 1 : 0; } return; }
    if (this.arrived && !this.o.roll) { this.arrived = false; if (!this.manual) this.ask(); }
    if ((this.clock += dt) >= 0.5) { const moved = dist(v.pos, this.last); this.still = moved < 0.6 ? this.still + this.clock : Math.max(0, this.still - this.clock * 2); this.last = { x: v.pos.x, z: v.pos.z }; this.clock = 0; }
    if (!this.manual && this.still > TAKEOVER) { this.manual = true; this.still = 0; this.ai?.stop(); this.ai = null; }
    else if (this.manual && this.still > HOP) { this.still = 0; this.hop(dist(this.g.player.pos, v.pos) > 60 ? 30 : 10); }
    if (this.manual) this.follow(dt, to);
  }
  private plan(to: XZ) { if (this.o.line) { const at = this.o.line.project(this.v.pos.x, this.v.pos.z, Math.max(0, this.s - 20), this.s + 90); /* near where it was: on a loop the end lies beside the start */ this.line = this.o.line; this.s = at.s; this.lineEnd = { x: to.x, z: to.z }; this.replan = 1.5; return; } const p = this.g.map.findPath(this.v.pos, to, MASK.drive, { oneway: false }), end = to; const pts = p ? [this.v.pos.x, this.v.pos.z, ...p.pts, end.x, end.z] : [this.v.pos.x, this.v.pos.z, end.x, end.z]; this.line = new Polyline(pts); this.s = 0; this.lineEnd = { x: to.x, z: to.z }; this.replan = 1.5; }
  private follow(dt: number, to: XZ) {
    const v = this.v; this.replan -= dt; if (!this.line || (this.replan <= 0 && dist(this.lineEnd, to) > 20)) this.plan(to);
    const L = this.line!, q = L.project(v.pos.x, v.pos.z, this.s - 6, this.s + 45); this.s = Math.max(this.s, q.s); if (q.dist > 35 && this.replan <= 0) return this.plan(to);
    const sp = Math.max(0, v.speed), look = L.at(this.s + 5 + sp * 0.45), err = angDiff(v.heading, headingTo(v.pos, look)), h0 = L.at(this.s + 2).heading, bend = Math.max(Math.abs(angDiff(h0, L.at(this.s + 8 + sp * 0.7).heading)), Math.abs(angDiff(h0, L.at(this.s + 8 + sp * 1.4).heading)) * 0.8);
    const want = Math.min(this.speed, this.v.spec.topSpeed, bend > 0.25 ? Math.max(5, 17 - bend * 9) : 99, this.o.roll ? 99 : 4 + (L.len - this.s) * 0.45), c = v.controls;
    c.steer = clamp(err * 1.7, -1, 1); c.handbrake = false; c.boost = false; if (Math.abs(err) > 2 && sp < 2) { c.throttle = 0; c.brake = 1; c.steer = -c.steer; return; } // reverse out of a dead end
    if (sp < want) { c.throttle = clamp((want - sp) / 3, 0.25, 1); c.brake = 0; } else { c.throttle = 0; c.brake = sp > want + 2 ? clamp((sp - want) / 6, 0, 1) : 0; }
  }
  /** Set the vehicle down further along its route. */
  hop(ahead: number) { const to = at(this.dest); this.plan(to); if (this.o.line) ahead += this.s; const p = this.line!.at(Math.min(this.line!.len, ahead)); this.v.teleport(new THREE.Vector3(p.x, this.g.map.height(p.x, p.z) + 0.3, p.z), p.heading); this.s = Math.min(this.line!.len, ahead); this.last = { x: p.x, z: p.z }; }
}

export class Walker {
  arrived = false; stopped = false; private ai: { stop(): void } | null; private line: Polyline | null = null; private s = 0; private manual = false; private still = 0; private clock = 0; private last: XZ;
  constructor(private g: Game, readonly c: Character, private dest: Dest, private o: { run?: boolean; r?: number; /** across open ground instead of along the paths */ straight?: boolean; onArrive?(): void } = {}) { this.last = { x: c.pos.x, z: c.pos.z }; this.manual = !!o.straight; this.ai = o.straight ? null : g.ai.walkTo(c, at(dest), { run: o.run }); }
  /** Seconds left of walking around something, and to which side. */ private around = 0; private side = 1;
  stop() { if (this.stopped) return; this.stopped = true; this.ai?.stop(); this.ai = null; if (this.g.characters.all.has(this.c) && !this.c.vehicle) this.c.move(0, 0); }
  update(dt: number) {
    const c = this.c; if (this.stopped || this.arrived || c.dead || c.vehicle || !this.g.characters.all.has(c)) return; const to = at(this.dest);
    if (dist(c.pos, to) < (this.o.r ?? 1.6)) { this.arrived = true; this.ai?.stop(); this.ai = null; c.move(0, 0); this.o.onArrive?.(); return; } if (c.down) return;
    if ((this.clock += dt) >= 0.5) { const m = dist(c.pos, this.last); this.still = m < 0.25 ? this.still + this.clock : 0; this.last = { x: c.pos.x, z: c.pos.z }; this.clock = 0; }
    if (!this.manual && this.still > 1.4) { this.manual = true; this.still = 0; this.ai?.stop(); this.ai = null; }
    if (!this.manual) return;
    if (!this.line) { const p = !this.o.straight && dist(c.pos, to) > 12 ? this.g.map.findPath(c.pos, to, MASK.all, { oneway: false }) : null; this.line = new Polyline([c.pos.x, c.pos.z, ...(p ? p.pts : []), to.x, to.z]); this.s = 0; }
    this.s = Math.max(this.s, this.line.project(c.pos.x, c.pos.z, this.s - 2, this.s + 8).s); if (this.o.straight) { if (this.around > 0 && (this.around -= dt) <= 0) this.line = null; else if (this.around <= 0 && this.still > 0.9) { this.around = 1.3; this.side = -this.side; } } const q = this.line?.at(this.s + 1.6) ?? to, h = headingTo(c.pos, q) + (this.around > 0 ? this.side * 1.25 : 0), sp = this.o.run ? 5.2 : 1.6; c.move(Math.cos(h) * sp, Math.sin(h) * sp);
    if (this.still > 5 && this.line) { const p = this.line.at(this.s + 4); c.teleport(new THREE.Vector3(p.x, this.g.map.height(p.x, p.z) + 0.1, p.z)); this.s += 4; this.still = 0; this.last = p; }
  }
}
