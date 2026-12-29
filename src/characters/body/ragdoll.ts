/** Eleven rigid parts with joints. Every part's frame equals the skeleton's rest frame turned, so poses convert both ways without tables. */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { G, groups } from '../../core/physics';
import type { Game } from '../../core/types';
import type { Body } from '../rig/pose';
import { B, BODY, BONES, PARENT, type Rest } from '../rig/skeleton';

interface PartDef { bone: number; /** end of the shape */ to: number | null; r: number; mass: number; parent: number; hinge?: 1 | -1 }
const P = (bone: string, to: string | null, r: number, mass: number, parent: number, hinge?: 1 | -1): PartDef => ({ bone: B[bone], to: to ? B[to] : null, r, mass, parent, hinge });
const PARTS: PartDef[] = [P('pelvis', null, .125, 13, -1), P('spine1', 'neck', .135, 24, 0), P('head', null, .105, 5, 1), P('armL', 'foreL', .048, 2.4, 1), P('foreL', 'handL', .042, 2, 3, 1), P('armR', 'foreR', .048, 2.4, 1), P('foreR', 'handR', .042, 2, 5, 1), P('thighL', 'calfL', .075, 8, 0), P('calfL', 'footL', .055, 5, 7, -1), P('thighR', 'calfR', .075, 8, 0), P('calfR', 'footR', .055, 5, 9, -1)];
/** Which part moves each bone. */
const OWNER = Array.from({ length: BONES }, (_, b) => { for (let x = b; x >= 0; x = PARENT[x]) { const i = PARTS.findIndex(p => p.bone === x); if (i >= 0) return i; } return 0; });
const v = new THREE.Vector3(), a = new THREE.Vector3(), b2 = new THREE.Vector3(), q = new THREE.Quaternion(), qr = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

/** Muscle tone of the ball joints: how fast they pull straight (1/s), how much they damp, and the bend (rad) after which they stiffen. */
const TIE = { spine: { rate: 6, damp: 7, max: .75 }, head: { rate: 5, damp: 6, max: .7 }, hip: { rate: 2.6, damp: 3, max: 1.55 }, arm: { rate: 1.4, damp: 2, max: 2.1 } }, qa = new THREE.Quaternion(), qb = new THREE.Quaternion();

export class Ragdoll {
  bodies: RAPIER.RigidBody[] = []; private centre: THREE.Vector3[] = []; private ties: { a: number; b: number; rate: number; damp: number; max: number }[] = []; age = 0; still = 0;
  /** body: current pose in model space; root: where the model stands. */
  constructor(private g: Game, private rest: Rest, pose: Body, x: number, y: number, z: number, h: number, vel: THREE.Vector3, carry: THREE.Vector3, ref: unknown) {
    const R = g.physics.R, w = g.physics.world, rp = rest.p, turn = q.setFromAxisAngle(Y, -h).clone(), gr = groups(G.RAGDOLL, G.GROUND | G.STATIC | G.VEHICLE | G.PROP), at = (i: number, o = a) => o.fromArray(rp, i * 3);
    for (const [i, p] of PARTS.entries()) {
      const s = at(p.bone).clone(), e = p.to === null ? s.clone().add(v.set(p.bone === B.head ? .02 : 0, p.bone === B.head ? .1 : .0, 0)) : at(p.to, b2).clone(), c = i === 0 ? s.clone() : p.bone === B.head ? e.clone() : s.clone().add(e).multiplyScalar(.5), half = Math.max(0, s.distanceTo(e) / 2 - (i === 1 ? .05 : .01)); this.centre.push(c);
      // skin rotation of this bone: pose × inverse rest
      qr.fromArray(rest.q, p.bone * 4).invert(); const rot = new THREE.Quaternion().fromArray(pose.q, p.bone * 4).multiply(qr), pos = c.clone().sub(s).applyQuaternion(rot).add(v.fromArray(pose.p, p.bone * 3)); pos.applyQuaternion(turn); rot.premultiply(turn);
      const body = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x + pos.x, y + pos.y + .02, z + pos.z).setRotation(rot).setLinearDamping(.12).setAngularDamping(1.6).setCcdEnabled(i < 3).setCanSleep(true));
      const d = i === 0 ? R.ColliderDesc.capsule(.075, p.r).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }) : p.bone === B.head ? R.ColliderDesc.ball(p.r) : R.ColliderDesc.capsule(half, p.r).setRotation(new THREE.Quaternion().setFromUnitVectors(Y, e.clone().sub(s).normalize()));
      g.physics.tag(w.createCollider(d.setMass(p.mass).setFriction(.85).setRestitution(.05).setCollisionGroups(gr), body), { kind: 'ragdoll', ref });
      // the push hits the hips and chest hardest, so the body folds and tumbles instead of sliding off like a board
      const high = 1 + (c.y - .95) * .28; body.setLinvel({ x: carry.x + vel.x * high, y: carry.y + vel.y * (i < 3 ? 1.05 : .9), z: carry.z + vel.z * high }, true); this.bodies.push(body);
      if (p.parent >= 0) {
        const o = this.centre[p.parent], a1 = s.clone().sub(o), a2 = s.clone().sub(c); if (p.hinge) { const dir = e.clone().sub(s).normalize(), ax = dir.clone().cross(X).multiplyScalar(p.hinge).normalize(), j = w.createImpulseJoint(R.JointData.revolute(a1, a2, ax), this.bodies[p.parent], body, true) as RAPIER.RevoluteImpulseJoint; j.setLimits(-.02, p.hinge > 0 ? 2.45 : 2.3); j.configureMotorPosition(.25, 2.2, .9); j.setContactsEnabled(false); }
        else { w.createImpulseJoint(R.JointData.spherical(a1, a2), this.bodies[p.parent], body, true).setContactsEnabled(false); this.ties.push({ a: p.parent, b: i, ...(i === 1 ? TIE.spine : i === 2 ? TIE.head : p.bone === B.thighL || p.bone === B.thighR ? TIE.hip : TIE.arm) }); }
      }
    }
  }
  get speed() { let s = 0; for (const i of [0, 1, 7, 9]) { const u = this.bodies[i].linvel(); s = Math.max(s, Math.hypot(u.x, u.y, u.z)); } return s; }
  hips(o: THREE.Vector3) { const t = this.bodies[0].translation(); return o.set(t.x, t.y, t.z); } velocity(o: THREE.Vector3) { const t = this.bodies[0].linvel(); return o.set(t.x, t.y, t.z); }
  /** Lying on the back (chest up) or the front, and the direction from head to feet. */
  attitude() { const r = this.bodies[1].rotation(); v.copy(X).applyQuaternion(q.set(r.x, r.y, r.z, r.w)); const up = v.y, h = this.bodies[2].translation(), p = this.bodies[0].translation(); return { side: up > 0 ? ('back' as const) : ('front' as const), head: Math.atan2(h.z - p.z, h.x - p.x) }; }
  /** Springs of the ball joints, worked out on velocities so they cannot blow up. */
  tone(dt: number) {
    for (const t of this.ties) {
      const A = this.bodies[t.a], C = this.bodies[t.b]; if (C.isSleeping()) continue; const ra = A.rotation(), rc = C.rotation(); qa.set(ra.x, ra.y, ra.z, ra.w); qb.set(rc.x, rc.y, rc.z, rc.w).multiply(qa.invert()); if (qb.w < 0) qb.set(-qb.x, -qb.y, -qb.z, -qb.w); const s = Math.hypot(qb.x, qb.y, qb.z), ang = 2 * Math.atan2(s, qb.w), over = Math.max(0, ang - t.max), k = s > 1e-4 ? (ang * t.rate * t.rate + over * 220) / s : 0;
      const wa = A.angvel(), wc = C.angvel(), d = Math.min(.5, (t.damp + (over > 0 ? 14 : 0)) * dt), f = (x: number, a: number, c: number) => Math.max(-6, Math.min(6, -x * k * dt - (c - a) * d)), x = f(qb.x, wa.x, wc.x), y = f(qb.y, wa.y, wc.y), z = f(qb.z, wa.z, wc.z), m = PARTS[t.b].mass, M = PARTS[t.a].mass, u = M / (m + M), n = u - 1;
      C.setAngvel({ x: wc.x + x * u, y: wc.y + y * u, z: wc.z + z * u }, false); A.setAngvel({ x: wa.x + x * n, y: wa.y + y * n, z: wa.z + z * n }, false);
    }
  }
  push(vel: THREE.Vector3) { for (const b of this.bodies) { const u = b.linvel(); b.setLinvel({ x: u.x + vel.x, y: u.y + vel.y, z: u.z + vel.z }, true); } this.still = 0; }
  /** Pose in model space of a root at (x, y, z, heading), uniformly scaled people included by the caller. */
  write(out: Body, x: number, y: number, z: number, h: number) {
    const inv = q.setFromAxisAngle(Y, h).clone(), rest = this.rest, rot = this.bodies.map(b => { const r = b.rotation(); return new THREE.Quaternion(r.x, r.y, r.z, r.w).premultiply(inv); }), t = this.bodies[0].translation(); v.set(t.x - x, t.y - y, t.z - z).applyQuaternion(inv); out.p[0] = v.x; out.p[1] = v.y; out.p[2] = v.z; const mid = rot[0].clone().slerp(rot[1], .5);
    for (let b = 0; b < BODY; b++) { const S = b === B.spine ? mid : rot[OWNER[b]]; qr.fromArray(rest.q, b * 4).premultiply(S).toArray(out.q, b * 4); const p = PARENT[b]; if (p < 0) continue; const T = p === B.spine ? mid : rot[OWNER[p]]; a.fromArray(rest.p, b * 3).sub(b2.fromArray(rest.p, p * 3)).applyQuaternion(T); out.p[b * 3] = out.p[p * 3] + a.x; out.p[b * 3 + 1] = out.p[p * 3 + 1] + a.y; out.p[b * 3 + 2] = out.p[p * 3 + 2] + a.z; }
  }
  /** Never let a limp body slip under the terrain. */
  guard() { this.age += 1 / 60; this.tone(1 / 60); for (const b of this.bodies) { const t = b.translation(); if (!Number.isFinite(t.x + t.y + t.z)) return false; const h = this.g.map.height(t.x, t.z); if (t.y < h - .6) { const y = this.g.physics.groundY(t.x, t.z, t.y + 2, 0) ?? h; if (y > t.y) { b.setTranslation({ x: t.x, y: y + .15, z: t.z }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); } } } this.still = this.speed < .35 ? this.still + 1 / 60 : 0; return true; }
  dispose() { for (const b of this.bodies) this.g.physics.removeBody(b); this.bodies.length = 0; }
}
