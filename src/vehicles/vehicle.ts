/** One vehicle: implements the core `Vehicle` contract and ties body, simulation, damage, lights, effects and model together. */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { G, type Tag } from '../core/physics';
import { thrift } from '../core/thrift';
import type { Character, Game, Vehicle, VehicleControls, VehicleNetState, VehicleRole, VehicleSpec } from '../core/types';
import { makeBody } from './body';
import { Breakdown } from './breakdown';
import { CarSim } from './car';
import type { Indicator, VehicleLights } from './contract';
import type { Touch } from './crash';
import { CycleSim } from './cycle';
import { Damage, freshParts, type Handicap } from './damage';
import { Drivetrain } from './drivetrain';
import { Effects } from './effects';
import { Lighting } from './lights';
import { buildModel, type VehicleModel } from './model';
import { Recovery, findSpot, floorAt, isClear, restPose } from './recovery';
import { RemoteSim, validState } from './remote';
import { Score } from './score';
import { DOOR_X, RIGS } from './specs';
import type { Rig } from './tuning';
import { applyUpgrades, type Mods } from './upgrades';
import { Wheel, type Contacts } from './wheels';

/** Distances from the focus: beyond MID wheels re-use each ground plane for a second step; beyond FAR also fewer substeps and no effects. */ export const MID = 55, FAR = 120;
/** Simulation detail: 0 full, 1 mid, 2 far. */ export type Lod = 0 | 1 | 2;
/** Seconds on the ground after coming off a bike or being nudged aside: up again within two (docs/PLAY.md). */ export const ROLL = 1.6;
const STILL = .12, SETTLE = .45, BOOST_DRAIN = 1 / 4.5, BOOST_FILL = 1 / 13, INDICATORS: Indicator[] = ['auto', 'left', 'right', 'hazard'];
const T3 = { x: 0, y: 0, z: 0 }, Q4 = { x: 0, y: 0, z: 0, w: 1 }, tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tq = new THREE.Quaternion(), clamp01 = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);
/** Pedal feel: the first half does more than half the work, full is full. */ const pedal = (x: number) => 1 - Math.pow(1 - clamp01(x), 1.45);
/** What the pedals mean this step once direction, parking and boost are worked out. */
export interface Pedals { throttle: number; brake: number; hand: boolean; reverse: boolean; /** hold still like a parked car */ hold: boolean; /** gear stretch */ over: number; power: number }
export interface Shared { g: Game; contacts: Contacts; onRemoved(v: VehicleImpl): void }

export class VehicleImpl implements Vehicle {
  readonly rig: Rig; readonly model: VehicleModel; readonly object: THREE.Object3D; readonly body: RAPIER.RigidBody; readonly collider: RAPIER.Collider; /** solid only while `fallen` */ readonly lying: RAPIER.Collider | null; readonly tag: Tag; private down = false;
  readonly pos = new THREE.Vector3(); readonly quat = new THREE.Quaternion(); readonly vel = new THREE.Vector3(); private prevPos = new THREE.Vector3(); private prevQuat = new THREE.Quaternion();
  heading = 0; speed = 0; sideSpeed = 0; upY = 1; grounded = true; slip = 0; throttle = 0; braking = false;
  controls: VehicleControls = { throttle: 0, brake: 0, steer: 0, handbrake: false, horn: false, boost: false }; occupants: (Character | null)[];
  health = 1; wrecked = false; siren = false; headlights: 'auto' | 'on' | 'off' = 'auto'; locked: boolean; upgraded: Record<string, number> = {}; remote = false; data: Record<string, any> = {};
  // extras (contract.ts)
  readonly parts; readonly lights: VehicleLights = { head: false, brake: false, reverse: false, left: false, right: false, siren: 0 }; readonly wheels: Wheel[]; readonly wheelbase: number;
  indicator: Indicator = 'auto'; lean = 0; steerAngle = 0; steerLimit = .6; boostCharge = 1; stride = 0; removed = false; alarm = 0;
  // simulation state shared with the modules around it
  readonly mods: Mods = { power: 1, over: 1, brake: 1, grip: 1, armour: 1 }; readonly handicap: Handicap = { power: 1, brake: 1, drag: 1, pull: 0 }; readonly expected = { x: 0, y: 0, z: 0 }; readonly crash = new THREE.Vector3(); readonly preCrash = new THREE.Vector3(); readonly touch: Touch = { other: undefined, handle: -1, force: 0 };
  drive: Drivetrain; damages: Damage; breakdown: Breakdown; score: Score; readonly sway = { x: 0, y: 0, z: 0 }; private swayV = { x: 0, y: 0, z: 0 }; private ccd = false; private bed: RAPIER.Collider[] = []; private bedOn = true; private kept = false; /** time of the last crash that shook people */ shaken = -9; asleep = false; misfire = 0; immune = 0; crashPaid = 0; sinceHit = 9; crashAge = 0; lastImpact = -9; lastHitBy: unknown; focusDist = 0; /** seconds since the rider left and nobody else took the controls; 0 = not abandoned */ abandoned = 0; private hadDriver = false; readonly isTwo: boolean;
  private sim: CarSim | CycleSim; private net: RemoteSim; private lighting: Lighting; private fx: Effects; private recovery: Recovery; private still = 0; private posed = false; private wasHealth = 1; private wasUp = ''; private rev = false; private revT = 0; private ped: Pedals = { throttle: 0, brake: 0, hand: false, reverse: false, hold: false, over: 1, power: 1 }; private wetT = 0; private wade = 0;
  private readonly g: Game;

  constructor(private s: Shared, readonly id: number, readonly spec: VehicleSpec, public netId: string, public color: number, public role: VehicleRole, locked: boolean, at: THREE.Vector3, rot: THREE.Quaternion, heading: number) {
    const g = (this.g = s.g), rig = (this.rig = RIGS[spec.id]), T = rig.tune; this.isTwo = T.kind !== 'car'; this.locked = locked; this.occupants = spec.seats.map(() => null); this.heading = heading;
    const { body, col, lying, bed } = makeBody(g, spec, rig, at, rot); this.body = body; this.collider = col; this.lying = lying; this.tag = { kind: 'vehicle', ref: this, name: spec.id }; g.physics.tag(col, this.tag); if (lying) g.physics.tag(lying, this.tag); this.bed = bed; for (const c of bed) g.physics.tag(c, this.tag);
    this.wheels = this.isTwo ? T.axle.map((x, i) => new Wheel(x, 0, T.radius, i === 0, `v${id}w${i}`)) : [0, 1, 2, 3].map(i => new Wheel(T.axle[i >> 1], i & 1 ? T.track : -T.track, T.radius, i < 2, `v${id}w${i}`)); this.wheelbase = rig.wheelbase; this.parts = freshParts(this.wheels.length);
    this.drive = new Drivetrain(rig.drive); this.damages = new Damage(g, this); this.breakdown = new Breakdown(g, this); this.score = new Score(g, this); this.lighting = new Lighting(this); this.fx = new Effects(g, this); this.sim = this.isTwo ? new CycleSim(this, s.contacts) : new CarSim(this, s.contacts); this.net = new RemoteSim(this, s.contacts);
    this.model = buildModel(spec, rig, color); this.object = this.model.root; this.object.name = `vehicle:${spec.id}`; this.pos.copy(at); this.quat.copy(rot); this.prevPos.copy(at); this.prevQuat.copy(rot); this.recovery = new Recovery(g, this); this.object.position.copy(at); this.object.quaternion.copy(rot); g.scene.add(this.object);
  }

  // ── contract: simple state
  get driver() { return this.occupants[0]; } set driver(c) { this.occupants[0] = c; }
  get rpm() { return this.drive.rpm; } get gear() { return this.drive.gear; }
  get fallen() { return this.down; }
  /** Lying down swaps the raised riding hull for the real outline; a board's riding hull is mostly its rider, so that one goes. */
  set fallen(f) { if (f === this.down || this.removed) return; this.down = f; this.lying?.setEnabled(f); if (this.spec.size[1] < .3) this.collider.setEnabled(!f); }
  get airTime() { return this.sim.airTime; }
  /** Someone (or an AI without a body) is working the pedals. */
  get busy() { const c = this.controls; return c.throttle > .01 || c.brake > .01 || Math.abs(c.steer) > .01 || !!c.handbrake; }

  // ── per step
  /** Turns raw controls into forces' inputs: brake becomes reverse after a stop, empty vehicles park themselves. */
  pedals(dt: number, speed: number): Pedals {
    const c = this.controls, p = this.ped, abs = Math.abs(speed), manned = !!this.driver || this.busy, th = this.wrecked ? 0 : pedal(c.throttle), br = pedal(c.brake), hand = !!c.handbrake;
    if (this.rev) { if (th > .05 || br < .05 || hand) { if (speed > -.8 || th > .05) this.rev = false; } } else if (br > .12 && th < .05 && !hand && speed < .3 && !this.wrecked) { if ((this.revT += dt) > .2) this.rev = true; } else this.revT = 0;
    p.reverse = this.rev; p.hand = hand && abs > .4; p.throttle = this.rev ? br : th; p.brake = this.rev ? 0 : br; if (!this.rev && speed < -1 && th > 0) { p.brake = Math.max(br, th); p.throttle = 0; }
    if (this.wrecked) p.brake = Math.max(p.brake, .25);
    if (!manned) p.brake = abs < 1.5 ? .6 : .22;
    p.hold = (p.throttle < .04 && abs < .7) || (hand && abs < .5);
    const boost = c.boost && th > 0 && !this.rev && this.boostCharge > (p.power > 1 ? 0 : .12); this.boostCharge = Math.max(0, Math.min(1, this.boostCharge + dt * (boost ? -BOOST_DRAIN : BOOST_FILL))); p.over = boost ? 1.12 : 1; p.power = boost ? 1.4 : 1;
    if (this.misfire > 0) { this.misfire -= dt; p.power = .05; } this.throttle = p.throttle; this.braking = !this.rev && (br > .03 || hand) || (this.rev && th > .03); return p;
  }
  expect(x: number, y: number, z: number) { this.expected.x = x; this.expected.y = y; this.expected.z = z; }
  ignoreImpacts(seconds: number) { this.immune = Math.max(this.immune, seconds); }

  fixed(dt: number) {
    const f = this.g.focus, p = this.pos; this.focusDist = Math.hypot(f.x - p.x, f.z - p.z); if (this.immune > 0) this.immune -= dt; if (this.health !== this.wasHealth) { this.wasHealth = this.health = clamp01(this.health); if (!this.health) this.damages.wreck(this.lastHitBy); else this.damages.refresh(); }
    if (this.bed.length) this.openBed(); this.breakdown.fixed(dt); if (this.removed) return; this.settleSway(dt); if (this.remote) { this.net.step(dt, this.focusDist < 90); return; }
    if (this.asleep) { if (!this.driver && !this.busy && !this.parts.fire && this.body.isSleeping()) return; this.wake(); }
    this.whoDrives(dt); this.checkUpgrades(); if (this.spec.load) this.guardAgainstTunnels(); const [mid, far] = thrift(this.g).wheels, lod: Lod = this.focusDist < mid || this.driver?.kind === 'player' ? 0 : this.focusDist < far ? 1 : 2; this.sim.step(dt, lod, this.g.env.wet); this.damages.step(dt); if (lod < 2) this.fx.step(dt, this.focusDist);
  }
  /** Load areas are solid near the player, and always on vehicles that players or missions use: their cargo has to stay put while nobody looks. */
  private openBed() {
    this.kept ||= this.role === 'player' || this.role === 'mission' || this.driver?.kind === 'player' || !!this.data.cargo; const on = this.kept || this.focusDist < (this.bedOn ? 75 : 60); if (on === this.bedOn) return; this.bedOn = on; for (const c of this.bed) c.setEnabled(on);
  }
  /**
   * Continuous collision detection holds a body back at its first contact of a step. With cargo touching a thin bed wall it would freeze the vehicle while the
   * cargo flies on, so carriers use it only where they could really jump through something: fast for their length, with an obstacle close ahead.
   */
  private guardAgainstTunnels() {
    const v = this.vel, sp = Math.hypot(v.x, v.z), fast = sp / 60 > this.spec.size[0] * .22, on = fast && !!this.g.physics.raycast(tmp.set(this.pos.x, this.pos.y + .7, this.pos.z), tmp2.set(v.x / sp, 0, v.z / sp), this.spec.size[0] / 2 + sp * .06 + .5, G.STATIC | G.VEHICLE, this.body); if (on !== this.ccd) this.body.enableCcd((this.ccd = on));
  }
  /** Nobody keeps their foot on the pedal after leaving. AI may drive on without a body (distant traffic): then its next inputs show that. */
  private whoDrives(dt: number) {
    const driven = !!this.driver; if (driven !== this.hadDriver) { this.hadDriver = driven; if (!driven) Object.assign(this.controls, { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false }); this.abandoned = driven ? 0 : dt; }
    else if (this.abandoned) this.abandoned = driven || this.busy ? 0 : this.abandoned + dt;
  }
  postFixed(dt: number) {
    if (this.asleep) { if (this.body.isSleeping()) { if (!this.posed) { this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat); } return; } this.asleep = false; this.still = 0; } // struck while parked: `expected` stays zero, so the blow counts
    this.posed = false; this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat); this.readBody(); if (this.remote) { this.touch.force = 0; return; }
    this.recovery.step(dt); this.water(dt); this.score.step(dt); if (!this.driver && !this.busy) this.trySleep(dt); else this.still = 0;
  }
  private readBody() {
    const b = this.body; b.translation(T3); this.pos.set(T3.x, T3.y, T3.z); b.rotation(Q4); this.quat.set(Q4.x, Q4.y, Q4.z, Q4.w); if (!this.remote) { b.linvel(T3); this.vel.set(T3.x, T3.y, T3.z); }
    const { x, y, z, w } = Q4, fx = 1 - 2 * (y * y + z * z), fy = 2 * (x * y + w * z), fz = 2 * (x * z - w * y); if (Math.abs(fx) + Math.abs(fz) > 1e-3) this.heading = Math.atan2(fz, fx); this.upY = 1 - 2 * (x * x + z * z); const v = this.vel; this.speed = v.x * fx + v.y * fy + v.z * fz; this.sideSpeed = -v.x * Math.sin(this.heading) + v.z * Math.cos(this.heading);
  }
  private wake() { this.asleep = false; this.still = 0; this.readBody(); this.expect(this.vel.x, this.vel.y, this.vel.z); }
  private trySleep(dt: number) { const v = this.vel; this.still = v.x * v.x + v.y * v.y + v.z * v.z < STILL * STILL ? this.still + dt : 0; if (this.still > SETTLE && !this.parts.fire && (this.fallen || this.wheels.some(w => w.onGround) || this.still > 2)) this.rest(); }
  /** Park: the physics engine stops simulating it until something touches it. */
  private rest() { T3.x = T3.y = T3.z = 0; this.body.setLinvel(T3, false); this.body.setAngvel(T3, false); this.body.sleep(); this.asleep = true; this.vel.set(0, 0, 0); this.speed = this.sideSpeed = this.slip = this.throttle = 0; this.braking = false; this.expect(0, 0, 0); for (const w of this.wheels) { w.slip = w.skid = w.spin = 0; } this.drive.rpm = 0; }
  private checkUpgrades() { const u = this.upgraded, k = `${u.engine ?? 0}${u.brakes ?? 0}${u.tyres ?? 0}${u.armour ?? 0}`; if (k !== this.wasUp) { this.wasUp = k; applyUpgrades(u, this.mods); } }
  private water(dt: number) {
    if ((this.wetT -= dt) <= 0) { this.wetT = .15 + (this.id % 7) * .01; const w = this.g.ground.waterAt(this.pos.x, this.pos.z), was = this.wade; this.wade = w && w.depth > .1 && this.pos.y < w.y ? w.y - this.pos.y : 0; if (this.wade > .15 && !was && this.vel.length() > 3) this.g.fx.burst('splash', this.pos, { count: 20, scale: Math.min(2, this.spec.size[0] / 3) }); }
    if (this.wade <= .1) return; const h = this.spec.size[1], deep = Math.min(1, this.wade / h), k = Math.exp(-deep * 2.6 * dt); this.body.linvel(T3); T3.x *= k; T3.z *= k; this.body.setLinvel(T3, true); if (this.wade > h * .75 && !this.isTwo && !this.wrecked) this.damages.lose(dt * .09, undefined, undefined, false); if (this.isTwo && this.wade > .7 && this.driver) this.throwRiders(this.vel);
  }
  /** A blow of `d` m/s (world): the people inside swing the other way. */
  throwAbout(d: THREE.Vector3) { const l = tmp.copy(d).applyQuaternion(tq.copy(this.quat).invert()), s = this.swayV; s.x = Math.max(-4, Math.min(4, s.x - l.x)); s.y = Math.max(-1.5, Math.min(1.5, s.y - l.y * .5)); s.z = Math.max(-4, Math.min(4, s.z - l.z)); }
  private settleSway(dt: number) { const p = this.sway, s = this.swayV; if (!p.x && !p.y && !p.z && !s.x && !s.y && !s.z) return; let e = 0; for (const k of ['x', 'y', 'z'] as const) { s[k] += (-196 * p[k] - 9 * s[k]) * dt; p[k] += s[k] * dt; e += Math.abs(p[k]) + Math.abs(s[k]) * .05; } if (e < .002) p.x = p.y = p.z = s.x = s.y = s.z = 0; }
  /** Change the planar speed without it counting as a crash: braking for people. `turn` scales the yaw rate. */
  giveWay(x: number, z: number, turn = 1) { if (this.asleep || this.remote) return; this.body.linvel(T3); T3.x = x; T3.z = z; this.body.setLinvel(T3, true); this.expect(T3.x, T3.y, T3.z); if (turn < 1) { this.body.angvel(T3); T3.y *= turn; this.body.setAngvel(T3, true); } }
  /** Lose a fraction of momentum (hitting something light). */
  slowBy(k: number) { if (this.asleep || this.remote) return; this.body.linvel(T3); T3.x *= k; T3.z *= k; this.body.setLinvel(T3, true); this.vel.set(T3.x, T3.y, T3.z); this.expect(T3.x, T3.y, T3.z); }

  // ── per frame
  update(dt: number, alpha: number) {
    const o = this.object, near = this.focusDist < 240; if (this.lift > 0) { this.lift = Math.max(0, this.lift - dt / .36); this.posed = false; } if (!this.posed) { if (this.asleep) { o.position.copy(this.pos); o.quaternion.copy(this.quat); this.posed = true; } else { o.position.lerpVectors(this.prevPos, this.pos, alpha); o.quaternion.slerpQuaternions(this.prevQuat, this.quat, alpha); } if (this.lift > 0) { const k = this.lift * this.lift * (3 - 2 * this.lift); o.position.lerp(this.liftP, k); o.quaternion.slerp(this.liftQ, k); } }
    this.breakdown.update(this.focusDist); if (!near) { if (this.parts.smoke || this.fx.busy) this.fx.update(this.focusDist); return; } this.lighting.update(dt, this.g.env.night, this.g.env.wet); this.fx.update(this.focusDist); if (this.focusDist < thrift(this.g).models) this.model.update(this, dt); else if ((this.g.time.frame + this.id) % 3 === 0) this.model.update(this, dt * 3);
  }

  // ── contract: actions
  setRemote(r: boolean) {
    if (this.removed || r === this.remote) return; const R = this.g.physics.R; if (r) { if (this.asleep) this.asleep = false; this.readBody(); this.net.begin(); this.remote = true; this.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true); this.fallen = this.isTwo && this.upY < .5; this.score.reset(); return; }
    this.remote = false; this.body.setBodyType(R.RigidBodyType.Dynamic, true); const v = this.vel, w = this.net.angular; this.body.setLinvel(v, true); this.body.setAngvel(w, true); this.sim.reset(); this.drive.reset(this.speed); this.fallen = this.isTwo && this.upY < .5; this.asleep = false; this.still = 0; this.expect(v.x, v.y, v.z); this.recovery.reset(); this.ignoreImpacts(.15);
  }
  getNet(): VehicleNetState {
    const c = this.controls, p = this.pos, q = this.quat, v = this.vel; if (this.asleep || this.removed) T3.x = T3.y = T3.z = 0; else this.body.angvel(T3);
    return { p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w], v: [v.x, v.y, v.z], w: [T3.x, T3.y, T3.z], s: c.steer || 0, t: clamp01(c.throttle), b: clamp01(c.brake), h: this.health, f: +this.siren | (+!!c.horn << 1) | ((this.headlights === 'on' ? 1 : this.headlights === 'off' ? 2 : 0) << 2) | (+!!c.handbrake << 4) | (+!!c.boost << 5) | (Math.max(0, INDICATORS.indexOf(this.indicator)) << 6) };
  }
  applyNet(n: VehicleNetState, snap = false) {
    if (this.removed || !validState(n)) return; const c = this.controls, f = n.f | 0; c.steer = Math.max(-1, Math.min(1, n.s)); c.throttle = clamp01(n.t); c.brake = clamp01(n.b); c.horn = !!(f & 2); c.handbrake = !!(f & 16); c.boost = !!(f & 32); this.siren = !!(f & 1); this.headlights = (['auto', 'on', 'off', 'auto'] as const)[(f >> 2) & 3]; this.indicator = INDICATORS[(f >> 6) & 3]; this.throttle = c.throttle; this.braking = c.brake > .03 && this.speed > 0; this.damages.fromNet(n.h); this.wasHealth = this.health;
    if (this.remote) { if (this.net.target(n, snap)) { this.jumpRender(tmp.fromArray(n.p), tq.fromArray(n.q).normalize()); this.body.setTranslation(this.pos, true); this.body.setRotation(this.quat, true); } return; }
    this.place(tmp.fromArray(n.p), tq.fromArray(n.q).normalize()); this.vel.fromArray(n.v); this.body.setLinvel(this.vel, true); T3.x = n.w[0]; T3.y = n.w[1]; T3.z = n.w[2]; this.body.setAngvel(T3, true); this.expect(this.vel.x, this.vel.y, this.vel.z);
  }
  setColor(c: number) { this.color = c; this.model.setColor(c); }
  upgrade(kind: string, level: number) { this.upgraded[kind] = Math.max(0, Math.min(3, Math.round(level) || 0)); this.checkUpgrades(); }
  setDoor(seat: number, open: number) { this.doorAt = this.g.time.now; this.model.setDoor(seat, clamp01(open)); } /** when a door last moved, game time */ doorAt = -9;
  damage(amount: number, at?: THREE.Vector3, by?: unknown) { if (this.removed || !Number.isFinite(amount)) return; this.damages.lose(amount, at, by, false); this.wasHealth = this.health; }
  repair() { if (this.removed) return; this.damages.repair(); this.wasHealth = 1; this.fx.stop(); }
  flip() { if (this.removed || this.remote) return; this.recovery.flip(); }
  teleport(p: THREE.Vector3, heading: number) { if (this.removed || !Number.isFinite(p.x + p.y + p.z + heading)) return; const q = new THREE.Quaternion(), at = restPose(this.g, this.rig, p.x, p.y, p.z, heading, new THREE.Vector3(), q); at.y = Math.max(p.y, at.y) + .02; this.place(at, q); }
  /** Exact pose, standing still, no interpolation streak. */
  place(p: THREE.Vector3, q: THREE.Quaternion) {
    if (this.removed) return; this.body.setTranslation(p, true); this.body.setRotation(q, true); T3.x = T3.y = T3.z = 0; this.body.setLinvel(T3, true); this.body.setAngvel(T3, true); this.vel.set(0, 0, 0); this.asleep = false; this.still = 0; this.fallen = false; this.rev = false; this.sim.reset(); this.drive.reset(); this.score.reset(); this.recovery.reset(); this.expect(0, 0, 0); this.touch.force = 0; this.ignoreImpacts(.25); this.jumpRender(p, q); this.net.jump(this.pos, this.quat);
  }
  private jumpRender(p: THREE.Vector3, q: THREE.Quaternion) { this.pos.copy(p); this.quat.copy(q); this.prevPos.copy(p); this.prevQuat.copy(q); this.object.position.copy(p); this.object.quaternion.copy(q); this.posed = false; const f = tmp2.set(1, 0, 0).applyQuaternion(q); this.heading = Math.atan2(f.z, f.x); this.upY = 1 - 2 * (q.x * q.x + q.z * q.z); this.speed = this.sideSpeed = 0; }
  /** Spawned parked on level or sloping ground: nothing to settle, so sleep at once. */
  parkNow() { this.rest(); }

  doorPoint(seat: number, out = new THREE.Vector3()): THREE.Vector3 {
    const s = this.spec.seats[seat] ?? this.spec.seats[0], w = this.spec.size[2] / 2 + .55, x = DOOR_X[this.spec.id] ?? s.pos[0], c = Math.cos(this.heading), h = Math.sin(this.heading), l = this.spec.size[0] / 2 + .6;
    // own side first, then the other, then behind and in front
    for (let i = 0; i < 4; i++) { const px = i < 2 ? x : i === 2 ? -l : l, pz = i < 2 ? s.side * w * (i ? -1 : 1) : 0, X = this.pos.x + c * px - h * pz, Z = this.pos.z + h * px + c * pz; out.set(X, this.pos.y, Z); if (this.removed) return out; const y = floorAt(this.g, X, Z, this.pos.y); if (Math.abs(y - this.pos.y) > 1.8 && i < 3) continue; out.y = y; if (this.reachable(X, y, Z)) return out; }
    const pz = s.side * w; out.set(this.pos.x + c * x - h * pz, 0, this.pos.z + h * x + c * pz); out.y = floorAt(this.g, out.x, out.z, this.pos.y); return out;
  }
  private reachable(x: number, y: number, z: number) { const o = tmp.set(this.pos.x, this.pos.y + .9, this.pos.z), d = tmp2.set(x, y + .9, z).sub(o), n = d.length(); return !this.g.physics.raycast(o, d.divideScalar(n), n + .25, G.STATIC | G.VEHICLE, this.body); }

  // ── two-wheelers
  /** Tip over and tumble freely. */
  topple() { if (!this.isTwo || this.fallen || this.removed || this.remote) return; this.fallen = true; if (this.asleep) this.wake(); this.body.angvel(T3); const s = this.lean >= 0 ? 1 : -1; T3.x += Math.cos(this.heading) * 2.2 * s; T3.z += Math.sin(this.heading) * 2.2 * s; this.body.setAngvel(T3, true); }
  /** Riders come off and roll away with part of the speed they had before the crash. Nobody is injured. */
  throwRiders(vel: THREE.Vector3) {
    const flat = Math.hypot(vel.x, vel.z), k = Math.min(.7, 8 / Math.max(.1, flat)), out = new THREE.Vector3(vel.x * k, Math.min(2.4, Math.max(0, vel.y) + .9 + flat * .06), vel.z * k);
    for (const c of [...this.occupants]) { if (!c || c.remote) continue; void this.g.characters.alight(c, { instant: true }).then(() => { if (c.vehicle || c.dead || !this.g.characters.all.has(c)) return; c.knock(out.clone(), ROLL); }); } this.topple();
  }
  /** Back on its wheels (somebody got on). */
  standUp() { if (!this.fallen) return; const p = new THREE.Vector3(), q = new THREE.Quaternion(); this.liftQ.copy(this.object.quaternion); this.liftP.copy(this.object.position); this.lift = 1; restPose(this.g, this.rig, this.pos.x, this.pos.y, this.pos.z, this.heading, p, q); if (!isClear(this.g, this, p, q)) findSpot(this.g, this, this.pos.x, this.pos.y, this.pos.z, this.heading, p, q); this.place(p, q); }
  /** Being picked up is seen, not only done: 1 → 0 while the drawn bike swings up from where it lay. */ /** Draw it swinging up from this pose for a moment. */ riseFrom(p: THREE.Vector3, q: THREE.Quaternion) { this.liftP.copy(p); this.liftQ.copy(q); this.lift = 1; } private lift = 0; private liftQ = new THREE.Quaternion(); private liftP = new THREE.Vector3();

  // ── queries
  /** Horizontal distance from a point to the body outline. */
  distanceTo(x: number, z: number) { const c = Math.cos(this.heading), s = Math.sin(this.heading), dx = x - this.pos.x, dz = z - this.pos.z, a = Math.max(0, Math.abs(dx * c + dz * s) - this.spec.size[0] / 2), b = Math.max(0, Math.abs(-dx * s + dz * c) - this.spec.size[2] / 2); return Math.sqrt(a * a + b * b); }
  /** Approximate gap between two outlines, from corners and side midpoints both ways. */
  gapTo(o: Vehicle): number { const f = (a: VehicleImpl | Vehicle, b: VehicleImpl) => { const c = Math.cos(a.heading), s = Math.sin(a.heading), l = a.spec.size[0] / 2, w = a.spec.size[2] / 2; let m = 99; for (const i of [-1, 0, 1]) for (const j of [-1, 1]) m = Math.min(m, b.distanceTo(a.pos.x + c * l * i - s * w * j, a.pos.z + s * l * i + c * w * j)); return m; }; return Math.min(f(o, this), f(this, o as VehicleImpl)); }

  dispose() { this.fx.stop(); this.breakdown.stop(); this.removed = true; this.g.scene.remove(this.object); this.model.dispose(); this.g.physics.removeBody(this.body); this.s.onRemoved(this); }
}
