/** Kinematic follower for vehicles simulated elsewhere: dead reckoning between snapshots, errors blended out, large jumps snapped. */
import * as THREE from 'three';
import type { VehicleNetState } from '../core/types';
import type { VehicleImpl } from './vehicle';
import type { Contacts } from './wheels';

const SNAP = 7, COAST = .3, BLEND = 5, q1 = new THREE.Quaternion(), ax = new THREE.Vector3(), E = { x: 0, y: 0, z: 0 }, EQ = { x: 0, y: 0, z: 0, w: 1 };
const finite = (a: readonly number[], n: number, lim: number) => { if (!a || a.length < n) return false; for (let i = 0; i < n; i++) if (!Number.isFinite(a[i]) || Math.abs(a[i]) > lim) return false; return true; };
export const validState = (s: VehicleNetState) => !!s && finite(s.p, 3, 2e4) && finite(s.q, 4, 1.01) && finite(s.v, 3, 250) && finite(s.w, 3, 60) && [s.s, s.t, s.b, s.f, s.h].every(Number.isFinite) && Math.abs(Math.hypot(...s.q) - 1) < .2;

export class RemoteSim {
  private p = new THREE.Vector3(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private w = new THREE.Vector3(); private err = new THREE.Vector3(); private errQ = new THREE.Quaternion();
  /** pose handed to the physics engine */ private at = new THREE.Vector3(); private rot = new THREE.Quaternion(); private age = 0; private coast = COAST; private steer = 0;
  constructor(private o: VehicleImpl, private contacts: Contacts) {}
  /** Take over from the local pose. */
  begin() { const o = this.o; this.p.copy(o.pos); this.at.copy(o.pos); this.q.copy(o.quat); this.rot.copy(o.quat); this.v.copy(o.vel); const w = o.body.angvel(); this.w.set(w.x, w.y, w.z); this.err.set(0, 0, 0); this.errQ.identity(); this.age = 0; }
  /** Put the target somewhere else at once. */
  jump(p: THREE.Vector3, q: THREE.Quaternion) { this.p.copy(p); this.at.copy(p); this.q.copy(q); this.rot.copy(q); this.v.set(0, 0, 0); this.w.set(0, 0, 0); this.err.set(0, 0, 0); this.errQ.identity(); this.age = 0; }
  target(s: VehicleNetState, snap: boolean) {
    this.coast = Math.max(.12, Math.min(COAST, this.coast * .8 + (this.age + .1) * .2)); this.p.fromArray(s.p); this.q.set(s.q[0], s.q[1], s.q[2], s.q[3]).normalize(); this.v.fromArray(s.v); this.w.fromArray(s.w); this.age = 0; this.steer = s.s;
    this.err.subVectors(this.at, this.p); if (snap || this.err.length() > SNAP + this.v.length() * .15) { this.err.set(0, 0, 0); this.errQ.identity(); this.at.copy(this.p); this.rot.copy(this.q); return true; }
    this.errQ.copy(this.q).invert().premultiply(this.rot); return false; // rot = errQ * q
  }
  step(dt: number, near: boolean) {
    const o = this.o; this.age += dt; const live = this.age <= this.coast, k = Math.exp(-(BLEND + Math.max(0, this.err.length() - 1) * 3) * dt); if (live) { this.p.addScaledVector(this.v, dt); const w = this.w.length(); if (w > 1e-3) this.q.premultiply(q1.setFromAxisAngle(ax.copy(this.w).divideScalar(w), w * dt)); } else { this.v.multiplyScalar(.9); this.w.multiplyScalar(.85); }
    this.err.multiplyScalar(k); this.errQ.slerp(q1.identity(), 1 - k); this.at.copy(this.p).add(this.err); this.rot.multiplyQuaternions(this.errQ, this.q);
    const b = o.body, moving = live || this.err.lengthSq() > 1e-6 || this.v.lengthSq() > 1e-4; if (b.isSleeping()) { if (!moving) { o.vel.set(0, 0, 0); return; } b.wakeUp(); }
    E.x = this.at.x; E.y = this.at.y; E.z = this.at.z; b.setNextKinematicTranslation(E); EQ.x = this.rot.x; EQ.y = this.rot.y; EQ.z = this.rot.z; EQ.w = this.rot.w; b.setNextKinematicRotation(EQ);
    o.vel.copy(this.v); this.view(dt, near);
  }
  get angular() { return this.w; }
  /** Wheels, revs and slip rebuilt locally so remote vehicles look and sound alive. */
  private view(dt: number, near: boolean) {
    const o = this.o, rig = o.rig, T = rig.tune, sp = o.speed, abs = Math.abs(sp), top = rig.top; o.steerAngle = this.steer * rig.lock / (1 + abs / 12); let on = 0;
    for (let i = 0; i < o.wheels.length; i++) { const w = o.wheels[i]; w.steer = w.front ? o.steerAngle : 0; w.spin = sp / w.radius; w.roll = (w.roll + w.spin * dt) % (Math.PI * 2);
      if (near) { ax.set(w.x, top, w.z).applyQuaternion(this.rot).add(this.at); this.contacts.cast(w, ax.x, ax.y, ax.z, 0, -1, 0, top + rig.sag + .1, 3, o.id + i); w.onGround = w.has; w.y += (Math.max(-rig.sag, Math.min(T.bump, w.has ? top - w.d : -rig.sag)) - w.y) * .4; if (w.has) on++; } else { w.onGround = true; w.y = 0; on++; } }
    o.grounded = on > 0; const side = Math.abs(o.sideSpeed); o.slip = o.grounded && abs + side > 3 ? Math.max(0, Math.min(1, (side / Math.max(3, abs) / rig.tanPeak - .9) / 2)) : 0; for (const w of o.wheels) w.slip = w.onGround ? o.slip : 0;
    o.drive.force(dt, sp, Math.max(.02, o.controls.throttle), sp < -.5, true, 0, 1, 1); if (o.isTwo) o.lean = Math.atan2(-(2 * (this.rot.y * this.rot.z - this.rot.w * this.rot.x)), 1 - 2 * (this.rot.x ** 2 + this.rot.z ** 2));
  }
}
