/**
 * Moving on foot. People near the player use Rapier's character controller (steps, slopes, walls, light props, moving vehicles);
 * everybody else walks on a height that is looked up a few times a second, and switches to the controller when something is in the way.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { G, groups } from '../../core/physics';
import type { Game, Vehicle } from '../../core/types';
import type { Person } from '../person';
import { advance } from './evade';

export const RADIUS = .3, HALF = .58, /** gap the controller keeps to things */ SKIN = .03, SWIM_DEPTH = 1.25;
const GRAVITY = 14, JUMP = 5, SOLID = G.GROUND | G.STATIC | G.VEHICLE | G.PROP, DOWN = { x: 0, y: -1, z: 0 }, OVER = { x: 0, y: 1, z: 0 }, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Motor {
  private kcc!: RAPIER.KinematicCharacterController; private flags: number; private solid = groups(0xffff, SOLID); /** how many people used the full controller in the last step */ full = 0;
  constructor(private g: Game) { this.flags = g.physics.R.QueryFilterFlags.EXCLUDE_SENSORS; }
  init() { const k = (this.kcc = this.g.physics.world.createCharacterController(SKIN)); k.enableAutostep(.42, .18, true); k.enableSnapToGround(.4); k.setMaxSlopeClimbAngle(.95); k.setMinSlopeSlideAngle(1.05); k.setApplyImpulsesToDynamicBodies(true); k.setCharacterMass(55); k.setSlideEnabled(true); }

  step(c: Person, dt: number, near: boolean) {
    if (c.data.sits && !c.evade && !c.down && this.sits(c, dt)) return;
    const m = c.m; if (c.evade) { if (!c.swimming) this.water(c, true); if (c.swimming || (c.data.dizzy && !c.down && c.evade.t > .6) || !advance(this.g, c, c.evade, dt)) c.recovered(); else { this.full++; this.controller(c, dt); this.guard(c); c.follow(); return; } }
    // wanted velocity, limited by what the person can do right now
    let wx = m.wx, wz = m.wz, max = c.crouching ? 1.6 : 9; if (c.swimming) max = 2.4; if (c.anim?.risingNow) max = 0; const l = Math.hypot(wx, wz); if (l > max) { wx *= max / l; wz *= max / l; }
    const grip = c.grounded ? (l > .1 ? 26 : 34) : c.swimming ? 5 : 5.5, dx = wx - m.vx, dz = wz - m.vz, d = Math.hypot(dx, dz), k = d > 0 ? Math.min(1, grip * dt / d) : 0; m.vx += dx * k; m.vz += dz * k; if (!c.swimming) this.water(c, near); else this.swim(c, dt);
    // heading: towards face(), else where it is going; turning takes time
    const goal = m.face ?? (l > .2 ? Math.atan2(wz, wx) : c.heading), diff = wrap(goal - c.heading), rate = m.face !== null ? 14 : 5 + Math.min(1, Math.abs(diff)) * 6, turn = diff * Math.min(1, rate * dt); c.heading += turn; m.yaw = turn / dt;
    const idle = l < .01 && Math.abs(m.vx) + Math.abs(m.vz) < .01 && c.grounded && !m.ride; if (idle && !(near && c.kind === 'player') && m.rest++ > 20 && m.rest % 30) { c.vel.set(0, 0, 0); return; } if (!idle) m.rest = 0;
    if (!near && c.grounded && m.blocked <= 0 && !c.swimming && !m.ride) this.cheap(c, dt); else { m.blocked -= dt; if (this.jammed(c)) { c.vel.set(0, 0, 0); m.rx = m.rz = 0; return; } this.full++; this.controller(c, dt); } this.guard(c); c.follow();
  }

  /**
   * Somebody who wants to walk and has not moved for 0.4 s, wedged between things: another try only every eighth step, until they move or want to go elsewhere.
   * Rapier's controller is slowest just then. One such person took a quarter of the time downtown, for as long as they stood there. Never for players.
   */
  private jammed(c: Person): boolean {
    const m = c.m, j = m.jam; if (c.isPlayer || m.ride || c.swimming || m.lift > 0) { j.n = 0; return false; }
    const p = c.pos, dx = p.x - j.x, dy = p.y - j.y, dz = p.z - j.z; if (dx * dx + dy * dy + dz * dz > .0036 || Math.abs(m.wx - j.wx) + Math.abs(m.wz - j.wz) > .5) { j.x = p.x; j.y = p.y; j.z = p.z; j.wx = m.wx; j.wz = m.wz; j.n = 0; return false; }
    return ++j.n > 24 && j.n % 8 !== 0;
  }

  /** On a bench: held in place, because the bench is solid. Getting up and sitting down is a step of half a metre. Returns false once they stand. */
  private sits(c: Person, dt: number): boolean {
    const s = c.data.sits as { x: number; z: number; h: number; t: number; to: number }, m = c.m; s.t = s.to ? Math.min(1, s.t + dt / .6) : Math.max(0, s.t - dt / .5); const k = .5 * (1 - s.t * s.t * (3 - 2 * s.t)), turn = wrap(s.h - c.heading), r = turn * Math.min(1, dt * 12);
    c.pos.x = s.x + Math.cos(s.h) * k; c.pos.z = s.z + Math.sin(s.h) * k; c.heading += r; m.yaw = r / dt; m.vx = m.vz = m.rx = m.rz = m.vy = 0; m.blocked = .5; m.rest = 0; c.vel.set(0, 0, 0); c.grounded = true; if (!s.to && !s.t) delete c.data.sits; c.follow(); return true;
  }
  /** Swimming starts where the water is too deep to stand; the body floats with its feet SWIM_DEPTH below the surface. */
  private water(c: Person, near: boolean) { if (!near && c.m.rest > 5) return; if ((c.id + this.g.time.frame) % 6) return; const w = this.g.ground.waterAt(c.pos.x, c.pos.z); c.m.water = w ? w.y : NaN; if (w && w.depth > SWIM_DEPTH + .1 && c.pos.y < w.y + (this.pool(c, w.y) ? .1 : .05 - SWIM_DEPTH)) { c.swimming = true; c.m.pool = this.pool(c, w.y); if (c.m.vy < -3) this.g.fx.burst('splash', new THREE.Vector3(c.pos.x, w.y, c.pos.z), { scale: Math.min(2, -c.m.vy * .15) }); } }
  /** The terrain has no hole under a swimming pool: there the body stays on the ground and only the drawn person floats at the surface (see Person.place). */
  pool(c: Person, y: number) { return y - this.g.map.height(c.pos.x, c.pos.z) < SWIM_DEPTH - .1; }
  private swim(c: Person, dt: number) { const w = this.g.ground.waterAt(c.pos.x, c.pos.z), m = c.m; if (!w || w.depth < SWIM_DEPTH - .08) { c.swimming = m.pool = false; return; } m.water = w.y; if (m.pool) m.vy = -1.2; else m.vy += ((w.y - SWIM_DEPTH - c.pos.y) * 16 - m.vy * 5) * dt; }

  private controller(c: Person, dt: number) {
    const g = this.g, m = c.m, w = g.physics.world, k = this.kcc, was = c.grounded, fall = m.vy; const up = m.lift > 0; if (up) { m.lift -= dt; k.disableSnapToGround(); m.vy = 0; } else if (!c.swimming) m.vy = c.grounded && m.vy <= 0 ? -1.2 : m.vy - GRAVITY * dt; if (m.vy < -45) m.vy = -45;
    let px = 0, py = 0, pz = 0; if (m.ride) { const v = m.ride as Vehicle; if ((v as { removed?: boolean }).removed || Math.abs(v.vel.x) + Math.abs(v.vel.z) > 60) m.ride = null; /* before touching its body: asking a removed one stops the whole physics engine */ else { const a = v.body.angvel(), rx = c.pos.x - v.pos.x, rz = c.pos.z - v.pos.z; px = v.vel.x + a.y * rz; pz = v.vel.z - a.y * rx; py = Math.max(0, v.vel.y); c.heading -= a.y * dt; } }
    k.computeColliderMovement(c.col, { x: (m.vx + px) * dt, y: (m.vy + py) * dt, z: (m.vz + pz) * dt }, this.flags, this.solid); const o = k.computedMovement(); c.grounded = (up || k.computedGrounded()) && !c.swimming; if (up) k.enableSnapToGround(.4);
    if (c.grounded) { if (!was && fall < -1.5) { g.events.emit('land', { char: c, speed: -fall }); c.landed(-fall); } m.vy = Math.min(0, m.vy); m.air = 0; } else { m.air += dt; if (m.vy > 0 && o.y < m.vy * dt * .3) m.vy = 0; }
    c.pos.x += o.x; c.pos.y += o.y; c.pos.z += o.z; const vx = o.x / dt - px, vz = o.z / dt - pz; c.vel.set(o.x / dt, o.y / dt, o.z / dt); m.rx = vx; m.rz = vz;
    // walls take speed away, so nobody runs on the spot
    const want = Math.hypot(m.vx, m.vz), got = Math.hypot(vx, vz); if (want > .3 && got < want * .8 && c.grounded && this.stepUp(c)) return; if (want > .5 && got < want * .8) { const s = Math.max(got / want, .15); m.vx *= 1 - (1 - s) * .5; m.vz *= 1 - (1 - s) * .5; }
    if (c.grounded && (c.kind === 'player' || !(g.time.frame + c.id & 3) || m.ride)) { const hit = this.down(c.pos.x, c.pos.y + .3, c.pos.z, .62, groups(0xffff, G.GROUND | G.STATIC | G.VEHICLE), c.body), tag = hit && g.physics.tagOf(hit.collider); m.ride = tag?.kind === 'vehicle' ? tag.ref : null; } else if (!c.grounded && m.ride && m.air > .25) { m.vx += px; m.vz += pz; m.ride = null; }
  }
  /** Kerbs and stairs. Rapier's own stepping gives up below a brisk walk, so: something in the way, a floor on top of it, room above it? Then up, and stay up until the feet are over the edge. */
  private stepUp(c: Person): boolean {
    const m = c.m, l = Math.hypot(m.wx, m.wz); if (l < .3 || m.vy > .5) return false; const ux = m.wx / l, uz = m.wz / l, reach = RADIUS + .09, w = this.g.physics.world, h = this.down(c.pos.x + ux * reach, c.pos.y + .52, c.pos.z + uz * reach, .5, groups(0xffff, G.GROUND | G.STATIC | G.VEHICLE), c.body); if (!h) return false; const rise = .52 - h.timeOfImpact; if (rise < .04 || rise > .44) return false;
    this.ahead.x = ux; this.ahead.z = uz; for (const y of [.3, 1.15]) if (w.castRay(this.ray(c.pos.x, c.pos.y + rise + y, c.pos.z, this.ahead), reach + .12, true, this.flags, this.solid, undefined, c.body)) return false;
    if (w.castRay(this.ray(c.pos.x, c.pos.y + 1.2, c.pos.z, OVER), .6 + rise, true, this.flags, this.solid, undefined, c.body)) return false; c.pos.y += rise + .012; m.lift = Math.min(.32, .3 / l); return true;
  }
  /** Ray straight down. Rapier's heightfield has hairline gaps along its grid lines, so a miss counts only if a ray 3 mm away misses too. */
  private down(x: number, y: number, z: number, max: number, filter: number, not?: RAPIER.RigidBody) { const w = this.g.physics.world; return w.castRay(this.ray(x, y, z), max, true, this.flags, filter, undefined, not) ?? w.castRay(this.ray(x + .0031, y, z + .0023), max, true, this.flags, filter, undefined, not); }
  private _ray: RAPIER.Ray | null = null; private ray(x: number, y: number, z: number, d = DOWN) { const r = (this._ray ??= new this.g.physics.R.Ray({ x: 0, y: 0, z: 0 }, DOWN)); r.origin.x = x; r.origin.y = y; r.origin.z = z; r.dir = d; return r; }
  private ahead = { x: 1, y: 0, z: 0 };
  /** Look half a second ahead for the floor and for walls, walk in between. */
  private cheap(c: Person, dt: number) {
    const m = c.m, w = this.g.physics.world, sp = Math.hypot(m.vx, m.vz); if (sp > .05) { m.look -= dt; if (m.look <= 0) { m.look = .22 + (c.id % 7) * .008; const t = .25, nx = c.pos.x + m.vx * t, nz = c.pos.z + m.vz * t, h = this.down(nx, c.pos.y + .9, nz, 3, groups(0xffff, G.GROUND | G.STATIC)); const y = h ? c.pos.y + .9 - h.timeOfImpact : this.g.map.height(nx, nz); if (Math.abs(y - c.pos.y) > .5) { m.blocked = 1; m.look = 0; return; } m.slope = (y - c.pos.y) / t; this.ahead.x = m.vx / sp; this.ahead.z = m.vz / sp; const wall = w.castRay(this.ray(c.pos.x, c.pos.y + .75, c.pos.z, this.ahead), .45 + sp * .3, true, this.flags, this.solid); if (wall) { m.blocked = 1.2; m.look = 0; /* look again before walking on, or the next quarter second leads through the wall */ return; } } } else m.slope = 0;
    c.pos.x += m.vx * dt; c.pos.z += m.vz * dt; c.pos.y += m.slope * dt; m.rx = m.vx; m.rz = m.vz; m.vy = 0; c.vel.set(m.vx, m.slope, m.vz);
  }
  /** Nobody ever drops out of the world. */
  private guard(c: Person) {
    const g = this.g, p = c.pos; if (!Number.isFinite(p.x + p.y + p.z)) { p.copy(c.prev); c.m.vx = c.m.vz = c.m.vy = 0; } const h = g.map.height(p.x, p.z); if (p.y >= h - 1.2) return; const y = g.physics.groundY(p.x, p.z, p.y + 1.5, 0); if (y !== null && y > p.y - 8) { if (y > p.y + .05) p.y = y; return; } p.y = h; c.m.vy = 0; c.grounded = true;
  }
  jump(c: Person) { const m = c.m; m.vy = c.swimming ? 3 : JUMP; c.grounded = false; m.air = .13; m.blocked = Math.max(m.blocked, .5); }
  /** Bodies push each other apart softly. */
  static separate(list: Person[]) {
    for (let i = 0; i < list.length; i++) { const a = list[i]; if (a.down || a.vehicle) continue; for (let j = i + 1; j < list.length; j++) { const b = list[j]; if (b.down || b.vehicle) continue; const dx = b.pos.x - a.pos.x; if (dx > .5 || dx < -.5) continue; const dz = b.pos.z - a.pos.z, d2 = dx * dx + dz * dz; if (d2 > .22 || d2 < 1e-6 || Math.abs(a.pos.y - b.pos.y) > 1.5) continue; const d = Math.sqrt(d2), k = (.47 - d) * 5 / d, fa = a.remote ? 0 : b.remote || b.kind === 'player' ? 1 : a.kind === 'player' ? .25 : .5; a.m.vx -= dx * k * fa; a.m.vz -= dz * k * fa; const fb = b.remote ? 0 : a.remote || a.kind === 'player' ? 1 : b.kind === 'player' ? .25 : .5; b.m.vx += dx * k * fb; b.m.vz += dz * k * fb; } }
  }
}
