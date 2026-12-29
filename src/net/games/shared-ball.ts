/**
 * A physics ball that belongs to one player at a time. The owner simulates it, everybody else plays it back.
 *
 * Ownership is the same last-writer-wins register as for vehicles: (epoch, owner), higher epoch first, then lower id. It
 * travels with every position, so all computers agree again after at most one packet. It moves in three ways: the owner
 * hands the ball to whoever will reach it next, a player who touches it takes it, and the host picks it up when its
 * owner has gone silent.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { G, groups } from '../../core/physics';
import type { Vehicle, VehicleNetState } from '../../core/types';
import { BitReader, BitWriter } from '../bits';
import { PLAYER_ID } from '../code';
import { readState, writeVehicle } from '../codec';
import type { Context } from '../context';
import { asCharacter, wins } from '../entities';
import { VehiclePlayback } from '../playback';
import { Msg } from '../wire';

export const BALL = {
  radius: 1.5, mass: 38, bounce: .62, maxSpeed: 26, /** m/s per second lost while rolling */ drag: .22,
  /** ms: nobody else gets it so soon after it changed hands or was touched */ hold: 300, /** taken over by the host after this silence */ silent: 900,
  /** s: how much sooner somebody else must get there; the owner sees them late, so they get a head start */ margin: -.1, /** a player takes the ball this long before touching it */ anticipate: .12,
  /** 1/s: how fast the picture settles after a handover. Below 1 / delay, or the ball would seem to roll backwards */ settle: 3.2, /** m per step that the picture may move beyond its speed */ jolt: .12,
};
const enum Kind { State, Give }
/** Flag in a state: the ball was put here, do not blend. */ const PLACED = 1;
const tmp = new THREE.Vector3(), err = new THREE.Vector3(), near = new THREE.Vector3(), q = new THREE.Quaternion();

export class SharedBall {
  readonly pos = new THREE.Vector3(); readonly quat = new THREE.Quaternion(); readonly vel = new THREE.Vector3(); readonly prev = new THREE.Vector3(); readonly prevQuat = new THREE.Quaternion();
  owner = ''; epoch = 0; /** Held in place, e.g. before the kick-off. */ still = false; /** Last player who touched it, as far as we saw. */ lastTouch = '';
  /** Keeps it on the field: may change `pos` and `vel` of a ball that is ours. */ contain: (b: SharedBall) => void = () => {};
  /** What the picture is ahead of or behind the simulation; it fades. */ readonly offset = new THREE.Vector3(); /** Where the picture was last. */ private shown = new THREE.Vector3(); private shownAt = false; private blend = false; /** Whose positions are in the buffer. */ private heardFrom = ''; private placedAt = -1e9;
  private body: RAPIER.RigidBody; private collider: RAPIER.Collider; private playback = new VehiclePlayback(); private changedAt = -1e9; private touchedAt = -1e9; private heardAt: number; private sendAt = 0; private w = new BitWriter(); private spin = { x: 0, y: 0, z: 0 };

  constructor(private c: Context, /** tells one ball from another */ private tag: number, private players: () => Iterable<string>, x: number, y: number, z: number) {
    const P = c.g.physics, R = P.R; this.heardAt = c.now(); this.pos.set(x, y, z); this.prev.copy(this.pos);
    this.body = P.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z).setAngularDamping(.5).setCcdEnabled(true));
    this.collider = P.world.createCollider(R.ColliderDesc.ball(BALL.radius).setMass(BALL.mass).setRestitution(BALL.bounce).setFriction(.6).setCollisionGroups(groups(G.PROP)).setSensor(true), this.body); P.tag(this.collider, { kind: 'prop', name: 'ball', ref: this });
  }
  get mine() { return this.owner === this.c.selfId; }
  dispose() { this.c.g.physics.removeBody(this.body); }

  // ───────────── ownership ─────────────
  private setOwner(owner: string, epoch: number) {
    const was = this.owner; this.epoch = epoch; this.heardAt = this.changedAt = this.c.now(); if (owner === was) return; const R = this.c.g.physics.R; this.owner = owner;
    if (this.mine) { this.collider.setSensor(false); this.body.setBodyType(R.RigidBodyType.Dynamic, true); this.put(); }
    else { // from now on `pos` is the picture itself, so nothing may be lost in between
      this.blend = true; if (was === this.c.selfId) { this.pos.add(this.offset); this.prev.add(this.offset); } if (was === this.c.selfId || !was) { if (!was) this.playback.push(this.c.now(), this.state()); this.collider.setSensor(true); this.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true); } }
  }
  /** Write our position and speed into the physics engine. */
  private put() { this.body.setTranslation(this.pos, true); this.body.setRotation(this.quat, true); this.body.setLinvel(this.vel, true); this.body.setAngvel(this.spin, true); }
  /** It is ours now, without asking. */
  take() { if (this.mine) return; this.offset.set(0, 0, 0); /* it is where we see it */ this.setOwner(this.c.selfId, this.epoch + 1); this.send(); }
  private give(id: string) { this.playback.push(this.c.now(), this.state()); this.w.reset().uint(Msg.Ball, 8).uint(this.tag, 8).uint(Kind.Give, 8).uint(this.epoch + 1, 32).str(id, 8); writeVehicle(this.w, this.state()); const m = this.w.finish(); for (const p of this.c.session.readyIds) this.c.send(p, m); this.setOwner(id, this.epoch + 1); }
  /** Host: put it somewhere, at rest. */
  place(x: number, y: number, z: number) { this.pos.set(x, y, z); this.prev.copy(this.pos); this.vel.set(0, 0, 0); this.spin = { x: 0, y: 0, z: 0 }; this.offset.set(0, 0, 0); this.shownAt = false; this.lastTouch = ''; const mine = this.mine; this.setOwner(this.c.selfId, this.epoch + 1); if (mine) this.put(); this.placedAt = this.c.now(); this.send(true); }

  private state(): VehicleNetState { const p = this.pos, r = this.quat, v = this.vel, s = this.spin; return { p: [p.x, p.y, p.z], q: [r.x, r.y, r.z, r.w], v: [v.x, v.y, v.z], w: [s.x, s.y, s.z], s: 0, t: 0, b: 0, f: this.c.now() - this.placedAt < 400 ? PLACED : 0, h: 1 }; }
  private send(reliable = false) {
    this.w.reset().uint(Msg.Ball, 8).uint(this.tag, 8).uint(Kind.State, 8).uint(this.epoch, 32).uint(this.c.now() >>> 0, 32); writeVehicle(this.w, this.state()); const m = this.w.finish(), inside = new Set(this.players());
    for (const id of this.c.session.readyIds) if (inside.has(id) || this.c.distance(id, this.pos.x, this.pos.z) < 250) this.c.send(id, m, reliable);
  }
  receive(from: string, m: Uint8Array) {
    const r = new BitReader(m, 1), tag = r.uint(8), kind = r.uint(8), epoch = r.uint(32); if (tag !== this.tag || epoch > this.epoch + 500) return; let ours = from === this.c.session.hostId; for (const id of this.players()) if (id === from) ours = true; if (!ours) return;
    if (kind === Kind.Give) {
      const to = r.str(), s = readState(r); if (!r.ok || s.kind !== 'v' || !PLAYER_ID.test(to)) return this.c.mesh.punish(from, 2); if (!wins(epoch, to, this.epoch, this.owner)) return; // whoever sends it: if somebody refused, not everybody would end with the same owner
      // Start from where the ball really is by now, a little ahead of what we saw, and let the picture catch up.
      if (to === this.c.selfId) { const dt = Math.min(.3, (this.c.mesh.links.get(from)?.rtt ?? 100) / 2000), shown = tmp.copy(this.pos); if (this.mine) shown.add(this.offset); this.pos.fromArray(s.s.p); this.vel.fromArray(s.s.v); this.pos.addScaledVector(this.vel, dt); this.vel.y -= 9.81 * dt; this.floor(); this.contain(this); this.offset.copy(shown).sub(this.pos).clampLength(0, 40); } return this.setOwner(to, epoch);
    }
    const t = r.uint(32), s = readState(r); if (!r.ok || s.kind !== 'v') return this.c.mesh.punish(from, 2); if (from !== this.owner || epoch !== this.epoch) { const silent = !this.mine && epoch >= this.epoch && this.c.now() - this.heardAt > BALL.silent; if (!silent && !wins(epoch, from, this.epoch, this.owner)) return; this.setOwner(from, epoch); }
    this.heardAt = this.c.now(); if (s.s.f & PLACED && tmp.fromArray(s.s.p).distanceTo(this.pos) > 2) { this.playback = new VehiclePlayback(); this.offset.set(0, 0, 0); this.pos.copy(tmp); this.prev.copy(tmp); this.blend = this.shownAt = false; }
    const at = this.c.mesh.links.get(from)?.timeline.receive(t, this.heardAt) ?? this.heardAt;
    // Two owners' positions do not make one path. The new one's gets a past of its own, straight back along its speed, and the picture blends over.
    if (from !== this.heardFrom) { this.heardFrom = from; this.playback = new VehiclePlayback(); this.blend = true; const { p, v } = s.s; if (!(s.s.f & PLACED)) for (const k of [450, 300, 150]) this.playback.push(at - k, { ...s.s, p: [p[0] - v[0] * k / 1000, p[1], p[2] - v[2] * k / 1000] }); }
    this.playback.push(at, s.s);
  }

  // ───────────── who reaches it first ─────────────
  /** Seconds until this player touches the ball, going on as they do now. */
  private eta(id: string): number {
    const e = this.c.avatars.get(id), p = id === this.c.selfId ? this.c.me : e?.ref ? asCharacter(e) : null; if (!p) return Infinity; const o = p.vehicle ?? p, gap = this.gap(p.vehicle, o.pos); if (gap <= 0) return 0;
    tmp.copy(this.pos).sub(o.pos).setY(0).normalize(); const closing = (o.vel.x - this.vel.x) * tmp.x + (o.vel.z - this.vel.z) * tmp.z; return closing > .5 ? gap / closing : 5 + gap;
  }
  /** Metres between the ball and a vehicle's outline or a person. */
  private gap(v: Vehicle | null, at: THREE.Vector3): number { if (v) this.closest(v, near); else near.set(at.x, Math.min(at.y + 1.7, Math.max(at.y, this.pos.y)), at.z); return near.distanceTo(this.pos) - BALL.radius - (v ? 0 : .3); }
  private closest(v: Vehicle, out: THREE.Vector3) { const [l, h, w] = v.spec.size; q.copy(v.quat).invert(); out.copy(this.pos).sub(v.pos).applyQuaternion(q); out.set(Math.max(-l / 2, Math.min(l / 2, out.x)), Math.max(0, Math.min(h, out.y)), Math.max(-w / 2, Math.min(w / 2, out.z))).applyQuaternion(v.quat).add(v.pos); return out; }

  // ───────────── 60 Hz ─────────────
  fixed(dt: number) {
    const now = this.c.now(), me = this.c.selfId; this.prev.copy(this.pos); this.prevQuat.copy(this.quat); let plays = false; for (const id of this.players()) if (id === me) plays = true;
    if (!this.mine) {
      if (this.owner) { const s = this.playback.sample(now, dt, this.c.mesh.links.get(this.owner)?.timeline.jitter ?? 20); tmp.fromArray(s.p); if (this.blend || this.playback.snap) { this.offset.copy(this.pos).sub(tmp).clampLength(0, 40); this.blend = this.playback.snap = false; } this.offset.multiplyScalar(Math.exp(-dt * (BALL.settle + this.offset.length() * .4))); this.vel.fromArray(s.v); this.smooth(tmp, dt); this.pos.copy(tmp).add(this.offset); this.quat.fromArray(s.q); [this.spin.x, this.spin.y, this.spin.z] = s.w; }
      this.body.setNextKinematicTranslation(this.pos); this.body.setNextKinematicRotation(this.quat);
      if (this.c.session.isHost && (!this.owner || !this.c.session.isReady(this.owner) || (now - this.heardAt > BALL.silent && !this.c.session.asleep))) return this.take();
      if (plays && !this.still && now - this.changedAt > BALL.hold && this.eta(me) < BALL.anticipate) { this.lastTouch = me; this.touchedAt = now; this.take(); } return;
    }
    this.offset.multiplyScalar(Math.exp(-dt * BALL.settle * 2)); this.read(); if (this.still) { this.vel.set(0, 0, 0); this.spin = { x: 0, y: 0, z: 0 }; this.pos.copy(this.prev); this.put(); }
    else {
      const sp = this.vel.length(), slow = sp < 1.2 ? 1.6 : BALL.drag; this.vel.x *= Math.exp(-slow * dt); this.vel.z *= Math.exp(-slow * dt); if (sp > BALL.maxSpeed) this.vel.multiplyScalar(BALL.maxSpeed / sp);
      for (const id of this.players()) if (this.eta(id) <= .03) { this.lastTouch = id; if (id === me) this.touchedAt = now; else this.pushed(id); }
      this.contain(this); this.floor(.6); this.put(); this.smooth(this.pos, dt);
      if (now - this.changedAt > BALL.hold && now - this.touchedAt > BALL.hold) { const own = plays ? this.eta(me) : Infinity; let to = '', best = Infinity; for (const id of this.players()) if (id !== me && this.c.awake(id) && this.c.session.isReady(id)) { const t = this.eta(id); if (t < best || (t === best && id < to)) { best = t; to = id; } } if (to && best < 2.5 && best + BALL.margin < own) this.give(to); }
    }
    if (now >= this.sendAt) { const n = this.c.session.readyIds.size; this.sendAt = now + (this.vel.lengthSq() < .01 ? 250 : n > 5 ? 66 : 50); if (this.mine) { if (this.heardFrom !== me) { this.heardFrom = me; this.playback = new VehiclePlayback(); } this.playback.push(now, this.state()); this.send(); } }
  }
  /** The picture never moves much more than its speed explains; what is missing fades in. Collisions and handovers stay soft that way. */
  private smooth(at: THREE.Vector3, dt: number) {
    if (this.shownAt) { err.copy(at).add(this.offset).sub(this.shown).addScaledVector(this.vel, -dt); const l = err.length(); if (l > BALL.jolt) this.offset.addScaledVector(err, BALL.jolt / l - 1).clampLength(0, 40); } this.shown.copy(at).add(this.offset); this.shownAt = true;
  }
  /** Never below the ground. */
  private floor(slack = 0) { const y = this.c.g.map.height(this.pos.x, this.pos.z) + BALL.radius; if (!(this.pos.y >= y - slack)) { this.pos.y = y + .02; if (!(this.vel.y > 0)) this.vel.y = 0; } }
  /** Another player's cart next to ours is no solid object here (see gentle.ts), so its push is worked out by hand. */
  private pushed(id: string) {
    const e = this.c.avatars.get(id), v = e?.ref ? asCharacter(e).vehicle : null; if (!v || !v.body.numColliders() || !v.body.collider(0).isSensor()) return; this.closest(v, near); tmp.copy(this.pos).sub(near); const d = tmp.length(); if (d > BALL.radius || d < 1e-3) return; tmp.divideScalar(d);
    this.pos.addScaledVector(tmp, Math.min(.12, BALL.radius - d)); const into = (this.vel.x - v.vel.x) * tmp.x + (this.vel.y - v.vel.y) * tmp.y + (this.vel.z - v.vel.z) * tmp.z; if (into < 0) this.vel.addScaledVector(tmp, -into * (1 + BALL.bounce));
  }
  private read() { const p = this.body.translation(), r = this.body.rotation(), v = this.body.linvel(), w = this.body.angvel(); this.pos.set(p.x, p.y, p.z); this.quat.set(r.x, r.y, r.z, r.w); this.vel.set(v.x, v.y, v.z); this.spin = { x: w.x, y: w.y, z: w.z }; }
}
