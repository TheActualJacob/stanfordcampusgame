/** Getting in and out of vehicles: walk round to the door, open it, climb in. Steps run in fixed time; the pose comes from anim/seat.ts. */
import * as THREE from 'three';
import { G } from '../core/physics';
import type { Game, Vehicle } from '../core/types';
import { SEAT_DROP } from './anim/seat';
import type { Person } from './person';

export interface Trip { v: Vehicle; seat: number; phase: 'walk' | 'in' | 'brake' | 'out'; t: number; force: boolean; done(ok: boolean): void; stuck: number; via: number }
const p = new THREE.Vector3(), q = new THREE.Vector3(), l = new THREE.Vector3(), iq = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), LOCK = 'boarding';
/** World point → vehicle space. */ const local = (v: Vehicle, w: THREE.Vector3, o: THREE.Vector3) => o.copy(w).sub(v.pos).applyQuaternion(iq.copy(v.quat).invert());
const two = (v: Vehicle, seat: number) => /bike|moto|stand/.test(v.spec.seats[seat].pose);

/** Some car models have no separate doors yet: people fade out in front of them instead of walking through the metal. */
const shut = (v: Vehicle, i: number) => { const m = (v as unknown as { model?: { asset?: { doors?: unknown[] } } }).model; return v.spec.seats[i].pose === 'car' && !!m?.asset && !m.asset.doors?.[i]; };
const ghost = (e: number) => Math.max(0, Math.min(1, e < .6 ? (.5 - e) / .22 : (e - .82) / .16));

export class Boarding {
  constructor(private g: Game, /** play animations; off in tests and on servers */ readonly live: boolean) {}
  private lock(c: Person, on: boolean) { if (c.kind === 'player') this.g.player?.[on ? 'lock' : 'unlock']?.(LOCK); }

  async board(c: Person, v: Vehicle, seat: number, o: { instant?: boolean; force?: boolean } = {}): Promise<boolean> {
    if (v.occupants[seat] === c) return true; if (c.trip) this.cancel(c); const sitting = v.occupants[seat]; if (sitting && !o.force) return false; if (c.dead || !v.spec.seats[seat] || (v as { removed?: boolean }).removed) return false;
    if (o.instant || !this.live || c.remote || c.down) { if (sitting) await this.alight(sitting as Person, { instant: true, bail: true }); if (c.vehicle) await this.alight(c, { instant: true }); const near = this.live && c.remote && c.tier < 2 && c.pos.distanceTo(v.doorPoint(seat, p)) < 3; this.sit(c, v, seat, near); this.seated(c); return true; }
    if (c.vehicle) await this.alight(c, { instant: true }); return new Promise(done => { c.trip = { v, seat, phase: 'walk', t: 0, force: !!o.force, done, stuck: 0, via: 0 }; });
  }
  async alight(c: Person, o: { instant?: boolean; bail?: boolean } = {}): Promise<boolean> {
    const v = c.vehicle; if (!v) return false; if (c.trip) this.cancel(c); if (o.instant || o.bail || !this.live || c.remote || !v.object.parent) { this.leave(c, !!o.bail, false); return true; }
    return new Promise(done => { c.trip = { v, seat: c.seat, phase: 'brake', t: 0, force: false, done, stuck: 0, via: 0 }; this.lock(c, true); });
  }
  /** Stop whatever is going on; someone half way in or out ends up outside. */
  cancel(c: Person) { const t = c.trip; if (!t) return; c.trip = null; c.fade = 1; c.m.wx = c.m.wz = 0; this.lock(c, false); if (t.phase === 'in') { t.v.setDoor?.(t.seat, 0); if (c.vehicle) this.leave(c, false, true); } else if (t.phase === 'out') { t.v.setDoor?.(t.seat, 0); if (c.vehicle) this.leave(c, false, false); } t.done(false); }

  /** Attach to the seat. */
  private sit(c: Person, v: Vehicle, seat: number, animate: boolean) { v.occupants[seat] = c; c.vehicle = v; c.seat = seat; c.enter = animate ? 0 : 1; c.crouching = false; const s = v.spec.seats[seat]; local(v, v.doorPoint(seat, p), c.door); c.door.y = Math.max(-.6, Math.min(.6, c.door.y)); v.object.add(c.object); c.object.position.set(s.pos[0], s.pos[1] - SEAT_DROP, s.pos[2]); c.object.rotation.set(0, 0, 0); c.col.setEnabled(false); c.m.ride = null; c.stopAction(); }
  private seated(c: Person) { this.g.events.emit('vehicleEnter', { vehicle: c.vehicle!, char: c, seat: c.seat }); }
  private leave(c: Person, bail: boolean, silent: boolean) {
    const v = c.vehicle!, seat = c.seat; v.occupants[seat] = null; const at = this.exit(v, seat); c.vehicle = null; c.enter = 1; this.g.scene.add(c.object); c.object.quaternion.identity(); c.object.scale.setScalar(1); c.col.setEnabled(true); c.teleport(at, v.heading); if (bail) { c.vel.set(0, 0, 0); c.knock(v.vel.clone(), 2); } if (!silent) this.g.events.emit('vehicleExit', { vehicle: v, char: c, seat });
  }
  /** A free place to stand: the seat's own door, else the other side, the back, the front or the roof. */
  private exit(v: Vehicle, seat: number): THREE.Vector3 {
    const { physics } = this.g, [len, h, w] = v.spec.size, s = v.spec.seats[seat], door = v.doorPoint(seat, new THREE.Vector3()), x = s.pos[0], side = Math.sign(local(v, door, l).z) || s.side, spots: [number, number][] = [[x - .7, -side * (w / 2 + .5)], [-len / 2 - .6, 0], [len / 2 + .6, 0]], from = q.copy(v.pos); from.y += Math.max(.9, h * .55);
    const free = (t: THREE.Vector3) => { const y = physics.groundY(t.x, t.z, v.pos.y + 1, .6); if (y === null || Math.abs(y - v.pos.y) > 1.8) return false; t.y = y + .03; const d = p.set(t.x - from.x, y + .95 - from.y, t.z - from.z), n = d.length(); return n < .05 || physics.spherecast(from, d.divideScalar(n), .24, n, G.GROUND | G.STATIC, v.body) === null; };
    if (free(door)) return door; for (const [a, b] of spots) { const t = new THREE.Vector3(a, 0, b).applyAxisAngle(UP, -v.heading).add(v.pos); if (free(t)) return t; } return new THREE.Vector3(v.pos.x, v.pos.y + h + .1, v.pos.z);
  }

  step(c: Person, dt: number) {
    const t = c.trip; if (!t) { if (c.vehicle && c.enter < 1) c.enter = Math.min(1, c.enter + dt / 1.1); return; } const { v } = t; t.t += dt;
    if ((v as { removed?: boolean }).removed || c.dead || c.down || v.wrecked && t.phase === 'walk') { this.cancel(c); return; }
    if (t.phase === 'walk') { this.walk(c, t, dt); return; }
    if (t.phase === 'brake') { if (Math.abs(v.speed) < 1.1 || t.t > 3.5) { const at = this.exit(v, t.seat), d = v.doorPoint(t.seat, p); if (at.distanceTo(d) > .7) { this.finish(c, t); this.leave(c, false, false); t.done(true); return; } local(v, at, c.door); t.phase = 'out'; t.t = 0; v.setDoor?.(t.seat, 1); c.enter = 1; } return; }
    if (shut(v, t.seat)) c.fade = ghost(c.enter);
    const T = two(v, t.seat) ? .75 : v.spec.cls === 'cart' ? .85 : 1.15;
    if (t.phase === 'in') { c.enter = Math.min(1, Math.max(0, t.t - .12) / T); if (c.enter > .86) v.setDoor?.(t.seat, 0); if (c.enter >= 1) { this.finish(c, t); this.seated(c); t.done(true); } }
    else { c.enter = Math.max(0, 1 - Math.max(0, t.t - .1) / (T * .92)); if (c.enter <= 0) { this.finish(c, t); v.setDoor?.(t.seat, 0); this.leave(c, false, false); t.done(true); } }
  }
  private finish(c: Person, t: Trip) { c.fade = 1; if (c.trip === t) c.trip = null; this.lock(c, false); }
  /** Walk to the door, round the nearer end when it is on the far side. */
  private walk(c: Person, t: Trip, dt: number) {
    const { v } = t, m = c.m, door = v.doorPoint(t.seat, p), sp = Math.hypot(v.vel.x, v.vel.z), hl = v.spec.size[0] / 2 + .45, hw = v.spec.size[2] / 2 + .3; const d0 = Math.hypot(door.x - c.pos.x, door.z - c.pos.z); if (d0 > 14 || t.t > 7 || (sp > 5 && t.t > 1.5)) { if (d0 < 2.2 && sp < 5) this.arrive(c, t); else this.cancel(c); return; }
    local(v, door, l); const dx = l.x, dz = l.z; local(v, c.pos, l); let gx = dx, gz = dz; if (Math.sign(l.z) !== Math.sign(dz) && Math.abs(l.z) > .15 && Math.abs(l.x) < hl + .2) { gx = (t.via ||= l.x + dx > -.2 ? 1 : -1) * (hl + .25); gz = l.z > 0 ? Math.max(l.z, hw) : Math.min(l.z, -hw); if (Math.abs(l.x) > hl) gz = Math.sign(dz) * hw; } else if (Math.abs(l.z) < hw && Math.abs(l.x) < hl && Math.sign(l.z) === Math.sign(dz)) gx = l.x;
    q.set(gx, 0, gz).applyQuaternion(v.quat).add(v.pos); const ex = q.x - c.pos.x, ez = q.z - c.pos.z, e = Math.hypot(ex, ez), speed = Math.min(c.kind === 'player' ? 3.8 : 2.2, .9 + e * 2.4); if (d0 < .42 || (d0 < .9 && t.stuck > .35)) { this.arrive(c, t); return; }
    m.wx = ex / (e || 1) * speed + v.vel.x; m.wz = ez / (e || 1) * speed + v.vel.z; t.stuck = Math.hypot(m.rx, m.rz) < .35 ? t.stuck + dt : 0; if (t.stuck > .9) { t.via = -t.via || 1; if (t.stuck > 1.6) { if (d0 < 3) this.arrive(c, t); else this.cancel(c); } }
  }
  private arrive(c: Person, t: Trip) {
    const { v, seat } = t, old = v.occupants[seat] as Person | null; c.m.wx = c.m.wz = 0;
    if (old && old !== c) { if (!t.force) { this.cancel(c); return; } if (old.trip) this.cancel(old); if (old.vehicle) { this.leave(old, false, false); const s = v.spec.seats[seat].side; q.set(-.25, 0, s).applyQuaternion(v.quat); old.teleport(p.copy(old.pos).addScaledVector(q, .7), v.heading); old.knock(q.multiplyScalar(2.4).setY(1.3), 1.9); } }
    const turn = Math.atan2(Math.sin(c.heading - v.heading), Math.cos(c.heading - v.heading)); this.sit(c, v, seat, true); c.anim?.enterFrom(turn); this.lock(c, true); v.setDoor?.(seat, 1); t.phase = 'in'; t.t = 0;
  }
}
