/** The Character every other system sees. Holds state; movement, ragdolls, boarding and drawing live in their own modules. */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { G, groups } from '../core/physics';
import type { Character, CharacterAction, CharacterKind, CharacterNetState, Vehicle } from '../core/types';
import { ACTS, LENGTH } from './anim/actions';
import { Animator, type Drive } from './anim/animator';
import { HALF, RADIUS, SKIN, SWIM_DEPTH } from './body/motor';
import { SECS, start, thrown, type Evade, type How } from './body/evade';
import { Ragdoll } from './body/ragdoll';
import { seatScale } from './anim/seat';
import type { Trip } from './boarding';
import { hash, lookOf, traits, type Look } from './looks';
import { Body } from './rig/pose';
import { B, REST, type Rest } from './rig/skeleton';
import type { Cast } from './cast';

export type BoneName = 'head' | 'handR' | 'handL' | 'hips' | 'spine';
/** Bone, and its resting place for when nothing is animated. */
const HANDLES: Record<BoneName, [number, number, number, number]> = { head: [B.head, 0, 1.6, 0], handR: [B.handR, .08, .82, .3], handL: [B.handL, .08, .82, -.3], hips: [B.pelvis, 0, .93, 0], spine: [B.chest, 0, 1.3, 0] };
const FLAG = { down: 1, dead: 2, grounded: 4, crouch: 8, swim: 16, vault: 32, climb: 64 }, SOLID = G.GROUND | G.STATIC | G.PROP | G.VEHICLE, v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), m0 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), dye = new THREE.Color(), standing = new Map<Rest, Body>();
const rigid = (r: Rest) => { let b = standing.get(r); if (!b) { b = new Body(); b.q.set(r.q); b.p.set(r.p); standing.set(r, b); } return b; };

export class Person implements Character {
  object = new THREE.Group(); pos = new THREE.Vector3(); prev = new THREE.Vector3(); heading = 0; vel = new THREE.Vector3(); grounded = true; health = 100; stamina = 1; down = false; dead = false;
  vehicle: Vehicle | null = null; seat = 0; swimming = false; action: CharacterAction | null = null; aimPitch = 0; remote = false; data: Record<string, any> = {}; name: string; kind: CharacterKind; netId: string; id: number; look: string;
  /** movement state, see body/motor.ts */ m = { wx: 0, wz: 0, vx: 0, vz: 0, vy: 0, rx: 0, rz: 0, face: null as number | null, air: 0, rest: 0, water: NaN, /** in a swimming pool, see Motor.pool; how far the body has got to its surface, and when */ pool: false, float: 0, floatAt: 0, blocked: .3, look: 0, slope: 0, /** seconds left of a step up */ lift: 0, ride: null as Vehicle | null, yaw: 0, /** where and since how many steps they have been getting nowhere, see Motor.jammed */ jam: { x: 0, y: 0, z: 0, wx: 0, wz: 0, n: 0 } };
  body: RAPIER.RigidBody; col: RAPIER.Collider; anim: Animator | null = null; doll: Ragdoll | null = null; trip: Trip | null = null; crouching = false; /** climbing in: 0 → 1 */ enter = 1; door = new THREE.Vector3(); /** heading beside the door, relative to the vehicle's */ turn = 0;
  /** drawing: slot in the crowd textures, level of detail, time since the pose was last worked out */ slot = -1; tier = 2; stale = 0; shown = false; model: Look; rest: Rest; scale = 1; build = 0; tints = new Float32Array(16); seed: number; fade = 1; stepY = 0;
  /** jumping clear or tumbling, see body/evade.ts */ evade: Evade | null = null; /** a person at a keyboard, here or elsewhere */ get isPlayer() { return this.kind === 'player' || this.kind === 'remote'; }
  private timer = 0; private riseT = 0; private actT = 0; private seq = 0; private gazeAt: THREE.Vector3 | null = null; /** what the head turns to on its own */ glance: THREE.Vector3 | null = null; private handles = new Map<BoneName, THREE.Object3D>(); private headingPrev = 0;
  readonly drive: Drive = { x: 0, y: 0, z: 0, h: 0, vf: 0, vr: 0, vy: 0, yawRate: 0, grounded: true, crouch: false, swimming: false, air: 0, aimPitch: 0, look: null, scale: 1, vehicle: null, seat: 0, enter: 1, fit: 1, door: this.door, turn: 0, loose: false };

  constructor(private cast: Cast, id: number, o: { kind: CharacterKind; x: number; y: number; z: number; heading: number; look: string; name: string; netId: string }) {
    const { physics } = cast.g, R = physics.R; this.id = id; this.kind = o.kind; this.netId = o.netId; this.name = o.name; this.look = o.look; this.heading = this.headingPrev = o.heading; this.pos.set(o.x, o.y, o.z); this.prev.copy(this.pos); this.seed = hash(o.netId);
    this.body = physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(o.x, o.y, o.z)); this.col = physics.world.createCollider(R.ColliderDesc.capsule(HALF, RADIUS).setTranslation(0, HALF + RADIUS + SKIN, 0).setCollisionGroups(groups(G.CHARACTER)), this.body); physics.tag(this.col, { kind: 'character', ref: this });
    this.object.name = 'character'; this.model = lookOf(o.look); this.rest = REST.m; this.dress(o.look);
  }

  // ── contract
  move(vx: number, vz: number) { if (this.trip) return; /* boarding steers; g.characters.quit() ends it */ this.m.wx = vx || 0; this.m.wz = vz || 0; }
  face(h: number | null) { this.m.face = h; }
  jump() { if ((!this.grounded && !this.swimming) || this.down || this.vehicle || this.trip) return; this.crouching = false; this.cast.motor.jump(this); this.cast.g.events.emit('jump', { char: this }); }
  crouch(on: boolean) { this.crouching = on && !this.vehicle && !this.swimming; }
  play(a: CharacterAction, o: { hold?: boolean; speed?: number } = {}) { if (this.down || this.evade) return; if (a === 'dive' || a === 'tumble') { if (!this.remote) this.dodge(v0.set(Math.cos(this.heading), 0, Math.sin(this.heading))); return; } const d = ACTS[a]; if (!d) return; this.action = a; this.seq = (this.seq + 1) & 255; this.actT = o.hold ?? d.hold ? Infinity : (LENGTH[a] ?? 2) / (o.speed ?? 1); this.anim?.play(a, o.hold, o.speed ?? 1); }
  stopAction() { if (this.action) this.seq = (this.seq + 1) & 255; this.action = null; this.anim?.stop(); }
  lookAt(p: THREE.Vector3 | null) { this.gazeAt = p; }
  knock(vel: THREE.Vector3, seconds = 3) {
    if (this.vehicle) void this.cast.boarding.alight(this, { instant: true }); if (this.trip) this.cast.boarding.cancel(this); if (!this.isPlayer) { this.tumble(vel); return; } this.evade = null; const again = this.down, h = v0.copy(vel).clampLength(0, 26); this.down = true; this.riseT = 0; this.timer = Math.max(this.timer, Math.max(.5, seconds - .9)); this.action = null; this.anim?.stop();
    if (this.doll) this.doll.push(v1.copy(h).multiplyScalar(again ? .7 : 1)); else this.limp(h, this.vel); this.grounded = false; this.cast.g.events.emit('knocked', { char: this, vel });
  }
  dodge(dir: THREE.Vector3, how: 'step' | 'dive' = 'dive'): boolean {
    const l = Math.hypot(dir.x, dir.z); if (l < 1e-3 || this.remote || this.down || this.dead || this.vehicle || this.trip || this.evade || this.swimming || !this.grounded || this.data.climb || this.anim?.risingNow) return false;
    // a wall right there? a little to either side then
    const P = this.cast.g.physics, need = how === 'step' ? 1.1 : 2.1; let x = dir.x / l, z = dir.z / l, room = 0; for (const a of [0, .55, -.55, 1.05, -1.05]) { const c = Math.cos(a), s = Math.sin(a), ux = (dir.x * c - dir.z * s) / l, uz = (dir.x * s + dir.z * c) / l, d = P.raycast(v0.set(this.pos.x, this.pos.y + .6, this.pos.z), v1.set(ux, 0, uz), need + .4, G.STATIC)?.dist ?? 9; if (d > room + .2) { room = d; x = ux; z = uz; } if (d > need) break; }
    this.launch(room < 1.2 ? 'step' : how, x, z); return true;
  }
  private launch(how: How, x: number, z: number) { this.evade = start(how, x, z, this.heading); this.crouching = false; this.m.face = null; this.m.ride = null; this.stopAction(); if (how !== 'step') { this.action = how === 'dive' ? 'dive' : 'tumble'; this.actT = SECS[how]; this.seq = (this.seq + 1) & 255; } this.anim?.stunt(how); }
  /** Bowled over: off to the side, over and up again. For everybody but players; nobody is ever left lying there. */
  private tumble(vel: THREE.Vector3) {
    if (this.evade && this.down) return; const d = thrown(this.cast.g, this, vel.x, vel.z), late = this.evade?.how === 'dive' && this.evade.t < .7; this.down = true; this.timer = 0; this.riseT = 0;
    if (!late) this.launch(d.x * Math.cos(this.heading) + d.z * Math.sin(this.heading) < -.25 ? 'back' : 'front', d.x, d.z); this.cast.g.events.emit('knocked', { char: this, vel });
  }
  /** Back on the feet after a dodge or a tumble. */
  recovered() { const e = this.evade; this.evade = null; if (!e) return; const m = this.m; if (this.data.dizzy && !this.down) { /* straight from the roll into sitting there */ this.stopAction(); this.anim?.endStunt(); } m.wx = m.wz = 0; m.vx *= .3; m.vz *= .3; m.blocked = .4; if (this.down && !this.dead) { this.down = false; if (!this.swimming) { this.play('annoyed'); this.actT += this.anim?.dust() ?? 0; } } }

  /** Only players run out of breath. They sit down where they are and catch it; nobody passes out. Everybody else is just shaken for a moment. */
  hurt(amount: number, by: Character | Vehicle | null = null, dir?: THREE.Vector3) {
    if (this.dead || !(amount > 0)) return; this.health = Math.max(this.isPlayer ? 0 : 1, this.health - amount); const { events } = this.cast.g; if (dir && this.anim && !this.down) { const c = Math.cos(this.heading), s = Math.sin(this.heading), l = Math.hypot(dir.x, dir.z) || 1; this.anim.flinch((dir.x * c + dir.z * s) / l, (-dir.x * s + dir.z * c) / l); }
    events.emit('hurt', { char: this, amount, by: by ?? undefined } as never); if (this.health > 0) return; this.dead = this.down = true; this.timer = 1.2; this.riseT = 0; this.evade = null; this.stopAction(); if (this.vehicle) { events.emit('ko', { char: this, by: by ?? undefined } as never); return; } if (this.trip) this.cast.boarding.cancel(this); events.emit('ko', { char: this, by: by ?? undefined } as never);
  }
  private edge: { x: number; z: number; top: number } | null = null;
  /** The edge the player system found in front of us, for hands and feet to hold on to. */
  private ledge(h: number) { const P = this.cast.g.physics, c = Math.cos(h), s = Math.sin(h), { x, y, z } = this.pos; let d = 9; for (const up of [.38, .8, 1.25, 1.7]) d = Math.min(d, P.raycast(v0.set(x, y + up, z), v1.set(c, 0, s), 1.7, SOLID)?.dist ?? 9); if (d > 8) d = .5; const top = P.raycast(v0.set(x + c * (d + .12), y + 2.5, z + s * (d + .12)), v1.set(0, -1, 0), 2.6, SOLID); return { x: x + c * d, z: z + s * d, top: top ? top.point.y : y + .9 }; }
  teleport(p: THREE.Vector3Like, heading?: number) {
    if (this.evade) { this.evade = null; if (!this.dead) this.down = false; this.action = null; }
    // climbing arrives here as one small move per step: no reason to start the pose afresh
    if (this.data.climb && !this.doll && !this.vehicle) { this.edge ??= this.ledge(heading ?? this.heading); this.prev.copy(this.pos); this.headingPrev = this.heading; if (heading !== undefined) this.heading = heading; const m = this.m; this.pos.set(p.x, p.y, p.z); m.vx = m.vz = m.vy = m.rx = m.rz = m.air = m.lift = 0; m.ride = null; m.blocked = .5; m.rest = 0; this.vel.set(0, 0, 0); this.grounded = true; this.stepY = 0; this.follow(); return; }
    const far = this.pos.distanceToSquared(p) > .04; this.pos.set(p.x, p.y, p.z); this.prev.copy(this.pos); if (heading !== undefined) this.heading = heading; this.headingPrev = this.heading; const m = this.m; m.vx = m.vz = m.vy = m.rx = m.rz = m.air = m.lift = 0; m.ride = null; m.blocked = .5; m.rest = 0; this.vel.set(0, 0, 0); this.grounded = true; this.swimming = false; this.stepY = 0; this.body.setTranslation(this.pos, true);
    if (far) this.cast.g.physics.world.propagateModifiedBodyPositionsToColliders(); // or the next step is worked out from the old place: people were thrown out of the car they had just left, and the car dipped
    if (this.doll) { this.drop(); this.anim?.snap(); } else if (!this.vehicle) this.anim?.snap(); this.stale = 9; if (!this.vehicle) { this.object.position.copy(this.pos); this.object.rotation.set(0, -this.heading, 0); }
  }
  bone(name: BoneName): THREE.Object3D { let h = this.handles.get(name); if (!h) { h = new THREE.Object3D(); h.name = name; const [, x, y, z] = HANDLES[name]; h.position.set(x, y, z); this.object.add(h); this.handles.set(name, h); this.stale = 9; if (this.anim) this.attach(name, h); } return h; }
  setRemote(r: boolean) { if (this.remote === r) return; this.remote = r; const m = this.m; m.wx = m.wz = 0; m.vx = r ? 0 : this.vel.x; m.vz = r ? 0 : this.vel.z; m.vy = 0; m.blocked = 1; if (this.trip) this.cast.boarding.cancel(this); }
  getNet(): CharacterNetState { return { p: [this.pos.x, this.pos.y, this.pos.z], h: this.heading, v: [this.vel.x, this.vel.y, this.vel.z], f: (this.down ? FLAG.down : 0) | (this.dead ? FLAG.dead : 0) | (this.grounded ? FLAG.grounded : 0) | (this.crouching ? FLAG.crouch : 0) | (this.swimming ? FLAG.swim : 0) | (this.data.climb ? (this.data.climb.kind === 'vault' ? FLAG.vault : FLAG.climb) : 0), a: this.trip && this.trip.phase !== 'walk' && !this.vehicle ? 'enterCar' : this.action ?? '', n: this.seq, hp: this.health, ap: this.aimPitch }; }
  /** Remote people: the network layer already interpolates, so this just takes the state over. */
  applyNet(s: CharacterNetState, snap?: boolean) {
    const m = this.m, f = s.f; if (snap) this.teleport({ x: s.p[0], y: s.p[1], z: s.p[2] }, s.h); this.pos.set(s.p[0], s.p[1], s.p[2]); this.vel.set(s.v[0], s.v[1], s.v[2]); m.yaw = Math.atan2(Math.sin(s.h - this.heading), Math.cos(s.h - this.heading)) * 60; this.heading = s.h; m.rx = s.v[0]; m.rz = s.v[2]; m.vy = s.v[1]; this.health = s.hp; this.aimPitch = s.ap; this.grounded = !!(f & FLAG.grounded); this.crouching = !!(f & FLAG.crouch); this.swimming = !!(f & FLAG.swim); m.air = this.grounded ? 0 : m.air + 1 / 60; this.dead = !!(f & FLAG.dead);
    if (f & (FLAG.vault | FLAG.climb)) { const c = (this.data.climb ??= { kind: f & FLAG.vault ? 'vault' : 'climb', t: 0 }); c.t = Math.min(1, c.t + 1 / 60 / (c.kind === 'vault' ? .57 : .7)); } else if (this.data.climb) delete this.data.climb;
    const down = !!(f & FLAG.down); if (down && !this.down && !this.vehicle && !this.isPlayer) { this.down = true; this.anim?.stunt('front'); } else if (!down && this.down && !this.isPlayer) this.down = false; else if (down && !this.down && !this.vehicle && this.dead) this.down = true; else if (down && !this.down && !this.vehicle) { this.down = true; this.timer = 1e9; this.riseT = 0; this.limp(v0.set(0, 0, 0), this.vel); } else if (!down && this.down) { if (this.doll) this.getUp(); this.down = false; }
    if (s.n !== this.seq) { if (s.a === 'dive' || s.a === 'tumble') { this.action = s.a; this.anim?.stunt(s.a === 'dive' ? 'dive' : 'front'); } else if (s.a && s.a in ACTS) { this.play(s.a as CharacterAction); if (this.down) this.action = s.a as CharacterAction; } else this.stopAction(); this.seq = s.n; } this.follow();
  }
  setLook(l: string) { if (l !== this.look) { this.look = l; this.dress(l); } }
  shirt(c: number | null) { if (c !== this.dye) { this.dye = c; this.dress(this.look); } } private dye: number | null = null;

  // ── inside
  private dress(l: string) { this.model = lookOf(l); const t = traits(this.model, this.kind === 'player' || this.kind === 'npc' ? .42 : this.seed); this.tints = t.tints; if (this.dye !== null) { dye.setHex(this.dye).toArray(t.tints, 0); t.tints[3] = 1; } this.scale = this.kind === 'player' ? 1 : t.scale; this.build = this.kind === 'player' ? 0 : t.build; this.rest = this.cast.restOf(this.model.base); this.anim?.setRest(this.rest); this.stale = 9; this.cast.dressed(this); }
  /** The near model arrived with its exact skeleton. */ refit() { const r = this.cast.restOf(this.model.base); if (r !== this.rest) { this.rest = r; this.anim?.setRest(r); } }
  follow() { this.body.setNextKinematicTranslation(this.pos); }
  landed(speed: number) { this.anim?.land(speed); }
  /** Go limp. Too far away, or too many already: a plain fall. */
  private limp(push: THREE.Vector3, carry: THREE.Vector3) {
    this.col.setEnabled(false); const g = this.cast.g, near = this.pos.distanceTo(g.focus) < 90; if (!near) { this.m.vx = push.x * .5; this.m.vz = push.z * .5; this.col.setEnabled(true); this.anim?.fall(); return; } this.cast.roomForDoll();
    const pose = this.anim && this.anim.body.p[1] > .3 ? this.anim.body : rigid(this.rest); this.doll = new Ragdoll(g, this.rest, pose, this.pos.x, this.pos.y, this.pos.z, this.heading, push, v1.set(carry.x, Math.max(-6, carry.y), carry.z).clampLength(0, 16), this); this.prev.copy(this.pos);
  }
  private drop() { this.doll?.dispose(); this.doll = null; if (!this.vehicle) this.col.setEnabled(true); }
  /** Stop simulating, keep lying as it is. */ freeze() { this.pose(); this.drop(); this.col.setEnabled(false); }
  private pose() { if (this.doll && this.anim) { this.doll.write(this.anim.body, this.pos.x, this.pos.y, this.pos.z, this.heading); this.anim.caught(); } }
  /** From lying to standing: turn the root to match the body, then let the get-up clip take over. */
  private getUp() {
    const spent = this.dead;
    if (this.doll) { const a = this.doll.attitude(), h = a.side === 'back' ? a.head + Math.PI : a.head, hips = this.doll.hips(v0), off = a.side === 'back' ? .22 : .25, x = hips.x + Math.cos(h) * off, z = hips.z + Math.sin(h) * off, y = this.cast.g.physics.groundY(x, z, hips.y + .3, .4) ?? this.pos.y; if (!this.remote) { this.pos.set(x, Math.abs(y - hips.y) < 1.2 ? y : hips.y - .15, z); this.heading = Math.atan2(Math.sin(h), Math.cos(h)); } this.prev.copy(this.pos); this.headingPrev = this.heading; this.pose(); this.drop(); if (spent) this.anim?.sitUp(); else this.anim?.rise(a.side); }
    else { this.col.setEnabled(true); if (spent) this.anim?.sitUp(); else this.anim?.rise('back'); } const m = this.m; m.vx = m.vz = m.vy = 0; m.wx = m.wz = 0; m.blocked = 1; this.grounded = true; this.vel.set(0, 0, 0); this.body.setTranslation(this.pos, true);
  }

  /** Before physics. */
  step(dt: number, near: boolean) {
    if (this.data.climb) { this.edge ??= this.ledge(this.heading); this.m.rest = 0; this.follow(); return; } this.edge = null; this.prev.copy(this.pos); this.headingPrev = this.heading; this.cast.boarding.step(this, dt); if (this.action && (this.actT -= dt) <= 0 && !this.remote) { this.action = null; this.seq = (this.seq + 1) & 255; }
    // somebody else moves this person for a while (paraglider): they write pos, heading and vel after us in the same step
    if (this.data.carried && !this.vehicle && !this.doll && !this.down && !this.remote) { const m = this.m; this.evade = null; this.swimming = this.grounded = m.pool = false; m.ride = null; m.vy = m.lift = m.rest = m.slope = 0; m.air += dt; m.vx = m.rx = this.vel.x; m.vz = m.rz = this.vel.z; m.yaw = 0; this.follow(); return; }
    const v = this.vehicle; if (v) { this.evade = null; this.pos.copy(v.pos); this.heading = v.heading; this.vel.copy(v.vel); this.follow(); return; }
    // someone outside decided this person is fine again (respawn, missions)
    if (!this.down && (this.doll || this.anim?.lying) && !this.riseT) { this.getUp(); this.riseT = .3; } if (this.remote) { if (this.riseT) this.riseT = Math.max(0, this.riseT - dt); if (this.dead && this.doll && this.doll.still > .2) this.getUp(); return; }
    if (this.down && !this.evade) { if (this.riseT > 0) { if ((this.riseT -= dt) <= 0) { this.riseT = 0; this.down = false; } } else if (!this.dead) { this.timer -= dt; const limp = this.doll; if (this.timer <= 0 && (!limp || limp.still > .2 || this.timer < -2.5)) { this.timer = 0; this.getUp(); this.riseT = Animator.RISE.back * .82; } } else if (this.doll && ((this.timer -= dt) < -1.5 || this.timer < 0 && this.doll.still > .2)) this.getUp(); if (this.doll) return; const k = Math.exp(-3 * dt); this.m.vx *= k; this.m.vz *= k; this.m.wx = this.m.wz = 0; if (this.anim?.lying) return; } else if (this.riseT) this.riseT = Math.max(0, this.riseT - dt);
    const y = this.pos.y, was = this.grounded; this.cast.motor.step(this, dt, near); if (was && this.grounded && this.tier < 2) { const jump = this.pos.y - y - this.m.slope * dt; if (Math.abs(jump) > .035 && Math.abs(jump) < .6) this.stepY -= jump; } this.stepY *= Math.exp(-11 * dt);
  }
  /** After physics: a limp body drags its character along. */
  settle(dt: number) {
    const d = this.doll; if (!d) return; if (!d.guard()) { this.drop(); return; } d.hips(v0); d.velocity(this.vel); if (this.remote) { const k = 1 - Math.exp(-2 * dt); if (v1.copy(this.pos).sub(v0).setY(0).length() > 1.2) d.push(v1.multiplyScalar(k)); return; }
    this.pos.x = v0.x; this.pos.z = v0.z; const y = this.cast.g.physics.groundY(v0.x, v0.z, v0.y, .25); this.pos.y = y !== null && v0.y - y < .9 ? y : v0.y - .15; this.grounded = v0.y - this.pos.y < .5; this.follow();
  }

  /** Where to draw this frame, and everything the animator wants to know. */
  place(alpha: number) {
    const d = this.drive, m = this.m, v = this.vehicle; d.vehicle = v; d.seat = this.seat; d.enter = v ? this.enter : 1; d.scale = this.scale; d.aimPitch = this.aimPitch; d.crouch = this.crouching; d.held = !!this.data.held; d.spent = (this.dead || !!this.data.dizzy) && !this.doll && this.grounded && !this.swimming && !v; d.look = this.gazeAt ?? this.glance; if (v) { const u = this.enter; d.turn = this.turn; d.fit = this.scale + (seatScale(v, this.seat) - this.scale) * u * u * (3 - 2 * u); this.object.scale.setScalar(d.fit); this.object.updateWorldMatrix(true, false); const e = this.object.matrixWorld.elements; d.x = e[12]; d.y = e[13]; d.z = e[14]; d.h = v.heading; return; }
    const o = this.object; o.position.lerpVectors(this.prev, this.pos, alpha); o.position.y += this.stepY; const h = this.headingPrev + Math.atan2(Math.sin(this.heading - this.headingPrev), Math.cos(this.heading - this.headingPrev)) * alpha; o.rotation.set(0, -h, 0); d.x = o.position.x; d.y = o.position.y; d.z = o.position.z; this.float(d);
    const c = Math.cos(h), s = Math.sin(h); d.h = h; d.vf = m.rx * c + m.rz * s; d.vr = -m.rx * s + m.rz * c; d.vy = m.vy; d.yawRate = m.yaw; d.grounded = this.grounded; d.swimming = this.swimming; d.air = m.air; d.loose = !!m.ride || this.swimming; const k = this.data.climb, w = this.edge; d.climb = k && w ? { kind: k.kind, t: k.t, x: ((w.x - d.x) * c + (w.z - d.z) * s) / this.scale, y: (w.top - d.y) / this.scale } : null;
  }
  /** Swimmers are drawn at the surface, whatever their feet stand on. */
  private float(d: Drive) {
    const m = this.m, g = this.cast.g; if (!this.swimming && !m.float) return; if (this.swimming && this.remote) { const w = g.ground.waterAt(this.pos.x, this.pos.z); m.pool = !!w && this.cast.motor.pool(this, w.y); m.water = w ? w.y : NaN; }
    const inside = this.swimming && m.pool, k = 1 - Math.exp(-9 * Math.min(.1, Math.max(0, g.time.now - m.floatAt))); m.floatAt = g.time.now; m.float = inside ? m.float + (1 - m.float) * k : m.float * (1 - k); if (m.float < .01) m.float = 0;
    if (this.swimming && !m.pool) d.y += SWIM_DEPTH + .02; else if (Number.isFinite(m.water)) d.y += (m.water + .02 - d.y) * m.float; else m.float = 0;
  }
  /** Placement rows of the instance texture, relative to the crowd's origin. */
  matrix(out: Float32Array, at: number, o: THREE.Vector3) {
    if (this.vehicle) { this.object.updateWorldMatrix(true, false); m0.copy(this.object.matrixWorld); } else m0.compose(v0.set(this.drive.x, this.drive.y, this.drive.z), q0.setFromAxisAngle(UP, -this.drive.h), v1.setScalar(this.scale)); const e = m0.elements;
    out[at] = e[0]; out[at + 1] = e[4]; out[at + 2] = e[8]; out[at + 3] = e[12] - o.x; out[at + 4] = e[1]; out[at + 5] = e[5]; out[at + 6] = e[9]; out[at + 7] = e[13] - o.y; out[at + 8] = e[2]; out[at + 9] = e[6]; out[at + 10] = e[10]; out[at + 11] = e[14] - o.z;
  }
  updateDoll() { if (this.doll && this.anim) { this.doll.write(this.anim.body, this.drive.x, this.drive.y, this.drive.z, this.drive.h); if (!this.anim.lying) this.anim.caught(); } }
  attachAll() { for (const [n, h] of this.handles) this.attach(n, h); }
  /** Hands: +X along the fingers, +Y towards the thumb. Everything else keeps the character's axes. */
  private attach(name: BoneName, h: THREE.Object3D) {
    const b = this.anim!.body, i = HANDLES[name][0], s = this.vehicle ? 1 : this.scale, r = this.rest; h.position.fromArray(b.p, i * 3).multiplyScalar(s); if (this.swimming || this.m.float > 0) h.position.y += this.drive.y - this.object.position.y; q0.fromArray(b.q, i * 4).multiply(q1.fromArray(r.q, i * 4).invert());
    if (name === 'handR' || name === 'handL') { const S = name === 'handR' ? 'R' : 'L', f = v0.fromArray(r.p, B['m0' + S] * 3).sub(v1.fromArray(r.p, i * 3)).normalize(), t = v1.fromArray(r.p, B['i0' + S] * 3).sub(new THREE.Vector3().fromArray(r.p, B['p0' + S] * 3)).normalize(), z = new THREE.Vector3().crossVectors(f, t).normalize(); t.crossVectors(z, f); q0.multiply(q1.setFromRotationMatrix(m0.makeBasis(f, t, z))); } h.quaternion.copy(q0);
  }
  dispose() { if (this.trip) this.cast.boarding.cancel(this); this.doll?.dispose(); this.doll = null; this.object.removeFromParent(); this.cast.g.physics.removeBody(this.body); }
}
