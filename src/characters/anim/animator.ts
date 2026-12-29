/**
 * One person's motion. Every frame: pick clips from what the body is doing, blend them, then fix the result in space
 * (feet on the ground, hands on things, eyes on targets). Distant people get fewer bones, fewer frames and no fixing.
 */
import * as THREE from 'three';
import type { CharacterAction, Vehicle } from '../../core/types';
import type { Clip, ClipBank } from '../rig/pack';
import { arc, axis, Body, Bridge, face, fk, matrices, matricesCore, mix, Pose, R, reach, sample, settle, shift, spin, turn, unfk } from '../rig/pose';
import { ALL, B, BODY, CORE, END, SIDE, type Rest } from '../rig/skeleton';
import { ACTS, DUST, MASK, type Act, type Pose as ActPose } from './actions';
import { SECS, type How } from '../body/evade';
import { climbPose, type ClimbState } from './climb';
import { catchBreath, gesture } from './gestures';
import { grip, seatPose, type Ride } from './seat';

/** Rough thickness around some joints, to keep somebody who rolls on top of the ground. */
const HULL = ([['head', .17], ['chest', .13], ['pelvis', .12], ['handL', .04], ['handR', .04], ['footL', .08], ['footR', .08], ['calfL', .06], ['calfR', .06], ['foreL', .04], ['foreR', .04]] as const).map(([n, r]) => [B[n], r] as const);
/** What the animator needs to know about its person, filled in by the character every frame. */
export interface Drive {
  /** out of breath: sits on the ground until somebody helps them up */ spent?: boolean;
  /** drawn feet position and heading */ x: number; y: number; z: number; h: number; /** velocity over the ground: along and to the right of the heading */ vf: number; vr: number; vy: number; yawRate: number;
  grounded: boolean; crouch: boolean; swimming: boolean; /** seconds off the ground */ air: number; aimPitch: number; look: THREE.Vector3 | null; scale: number;
  vehicle: Vehicle | null; seat: number; /** 0 beside the door → 1 seated; between = climbing in or out */ enter: number; /** size of a seated person, see seatScale */ fit: number; /** where they stand beside it, in vehicle space, and which way they face there relative to it */ door: THREE.Vector3; turn?: number;
  /** standing on something that moves or has no reliable floor */ loose: boolean; /** a gadget in the right hand */ held?: boolean; /** vaulting or climbing */ climb?: ClimbState | null;
}
export interface World { floor(x: number, y: number, z: number): number; step(foot: number, run: boolean): void }
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), ease = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
const tmp = new Pose(), walkP = new Pose(), CROUCH_SPEED = .71;
interface Gait { clip: Clip; speed: number; stride: number }
const ladder = (bank: ClipBank, sex: 'm' | 'f', names: string[]): Gait[] => names.map(n => { const clip = bank.get(n, sex); return { clip, speed: clip.speed, stride: clip.speed * clip.sec }; });
interface Foot { on: boolean; x: number; z: number; /** drawn offset from the animated place */ ox: number; oz: number; oy: number; ground: number; swing: number; sx: number; sz: number }
const foot = (): Foot => ({ on: false, x: 0, z: 0, ox: 0, oz: 0, oy: 0, ground: NaN, swing: 0, sx: 0, sz: 0 });

export class Animator {
  readonly body = new Body(); readonly pose = new Pose(); private last = new Pose(); private bridge = new Bridge();
  private walks: Gait[]; private runs: Gait[]; private phase: number; private gait = 0; private runW = 0; private runs_ = false; private moveW = 0; private crouchW = 0; private warp = 0; private back = false;
  private mode = ''; private modeT = 0; private idle: Clip; private idleT: number; private fidget: Clip | null = null; private fidgetT = 0; private nextFidget: number;
  private act: Act | null = null; private actName: CharacterAction | null = null; private actClip: Clip | null = null; private actT = 0; private actW = 0; private actHold = false; private actRate = 1; private combo = 0; private leaving = false;
  private feet = [foot(), foot()]; private sink = 0; private dip = 0; private dipV = 0; private leanF = 0; private leanR = 0; private pvf = 0; private headYaw = 0; private headPitch = 0; private blinkT: number; private blink = 0; private eyeX = 0; private eyeY = 0; private eyeT = 0; private mouth = 0; time = 0; private planted = 3;
  /** on two wheels or a board, see seat.ts */ readonly ride: Ride = { down: 1, kick: 0, squat: 0, of: null };
  /** lying: the pose comes from a ragdoll or stays as it is */ lying = false; private rising: 'back' | 'front' | null = null;
  constructor(public rest: Rest, readonly bank: ClipBank, public seed: number) {
    const s = rest.sex, r = (n: number) => { const x = Math.sin(seed * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); }; this.walks = ladder(bank, s, ['stroll', r(1) < .5 ? 'walk' : 'walk2', 'brisk']); this.runs = ladder(bank, s, ['jog', 'run', 'fast']);
    this.idle = bank.get(['idle1', 'idle2', 'idle3'][Math.floor(r(2) * 3)], s); this.idleT = r(3) * this.idle.sec; this.phase = r(4); this.nextFidget = 4 + r(5) * 14; this.blinkT = r(6) * 4; this.time = r(7) * 100;
    sample(this.pose, this.idle, this.idleT, 1, ALL, true); settle(this.pose, ALL); fk(rest, this.pose, this.body, ALL); face(rest, this.body); this.last.copy(this.pose);
  }
  setRest(rest: Rest) { if (rest.sex !== this.rest.sex) { this.walks = ladder(this.bank, rest.sex, ['stroll', 'walk', 'brisk']); this.runs = ladder(this.bank, rest.sex, ['jog', 'run', 'fast']); this.idle = this.bank.get('idle1', rest.sex); } this.rest = rest; }

  // ── actions
  play(a: CharacterAction, hold: boolean | undefined, speed: number) {
    const d = ACTS[a]; if (a === 'enterCar' || a === 'exitCar') return; const again = this.actName === a && this.actW > .1; this.next = null; this.act = d; this.actName = a; this.actRate = (d.rate ?? 1) * speed; this.actHold = hold ?? !!d.hold; this.leaving = false; if (this.fidget) { this.fidget = null; this.bridge.jump(.3); }
    this.actClip = d.clips ? this.bank.get(d.clips[Math.floor((this.seed * 7.3) % 1 * d.clips.length)], this.rest.sex) : null; this.actT = d.from ?? 0; if (a === 'talk' || a === 'dance' || a === 'phone' || a === 'sit') this.actT = (this.seed * 13.7 % 1) * (this.actClip?.sec ?? 0); if (again) this.bridge.jump(.12);
  }
  stop() { this.leaving = true; }
  /** Name of the prop in the right hand, if any, and how far it is out. */ get prop() { return this.act?.prop && this.actW > .35 ? this.act.prop : null; }
  /** Is a one-shot action over? */ get done() { return !this.act; }
  private stepAction(dt: number) {
    const a = this.act; if (!a) { this.actW = 0; return; } this.actT += dt * this.actRate; const end = a.clips ? a.to ?? this.actClip!.sec : a.sec ?? 1e9, out = a.out ?? .25;
    if (!this.actHold && !(a.hold && this.actClip?.loop && this.actT < 4) && this.actT > end - out * this.actRate) this.leaving = true; this.actW = clamp(this.actW + dt * (this.leaving ? -1 / out : 1 / (a.in ?? .2)), 0, 1); if (this.leaving && this.actW <= 0) { const n = this.next; this.act = null; this.actName = null; this.actClip = null; if (n) this.play(n, undefined, 1); }
  }

  // ── falling over and getting up
  /** Take over the pose of a ragdoll (model space already written to `body`). */ caught() { unfk(this.rest, this.body, this.pose, ALL); this.last.copy(this.pose); this.lying = true; this.mode = 'lying'; this.act = null; this.actW = 0; }
  rise(side: 'back' | 'front') { this.lying = this.falling = false; this.rising = side; this.mode = 'rise'; this.modeT = 0; this.last.copy(this.pose); this.bridge.jump(side === 'back' ? .5 : .8); this.feet[0].on = this.feet[1].on = false; }
  /** Too out of breath to stand: from lying to sitting. */ sitUp() { this.lying = this.falling = false; this.rising = null; this.last.copy(this.pose); this.bridge.jump(.6); this.feet[0].on = this.feet[1].on = false; }
  get risingNow() { return this.rising !== null; }
  static readonly RISE = { back: 1.45, front: 1.5 };
  /** Clip fall for people too far away to deserve a ragdoll. */ fall() { this.lying = false; this.falling = true; this.mode = 'fall'; this.modeT = 0; this.bridge.jump(.15); this.act = null; this.actW = 0; } private falling = false;
  /** Knocked off balance without falling; f/r = direction of the blow relative to the heading. */ flinch(f: number, r: number) { this.jolt = 1; this.joltF = f; this.joltR = r; } private jolt = 0; private joltF = 0; private joltR = 0;
  /** Starting to climb in: the root is now the seat and faces along the vehicle. Carry the pose over: `turn` = heading before, relative to the vehicle, x y z = where the feet stand relative to the new root. */
  enterFrom(turn: number, x: number, y: number, z: number) { const q = this.pose.q, p = this.pose.p, h = this.rest.hip, s = Math.sin(-turn / 2), c = Math.cos(turn / 2), X = q[0], Y = q[1], Z = q[2], W = q[3], C = Math.cos(turn), S = Math.sin(turn), a = p[0], b = p[2]; q[0] = c * X + s * Z; q[1] = c * Y + s * W; q[2] = c * Z - s * X; q[3] = c * W - s * Y; p[0] = a * C - b * S + x / h; p[1] += y / h; p[2] = a * S + b * C + z / h; this.bridge.cancel(); this.mode = 'seat'; this.modeT = 0; this.bridge.jump(.18); }
  /** Climbed out: the root is back under the feet. They stand as the climb left them, and whatever comes next blends in. */
  stepOut() { const P = this.pose; sample(P, this.bank.get('idle1', this.rest.sex), this.time, 1, ALL, true); settle(P, ALL); this.last.copy(P); this.mode = 'seat'; this.modeT = 0; }
  /** Leap clear, or get bowled over: the whole body follows a clip, body/evade.ts moves it. */
  stunt(how: How) { if (how === 'step') { this.dipV -= 1.5; this.jolt = .8; this.joltF = -.4; this.joltR = 0; return; } this.how = how; this.mode = 'stunt'; this.modeT = 0; this.act = null; this.actName = null; this.actW = 0; this.fidget = null; this.lying = this.falling = false; this.rising = null; this.bridge.jump(.1); this.feet[0].on = this.feet[1].on = false; } private how: How | null = null;
  private poseStunt(bones: readonly number[], dt: number) {
    const P = this.pose, t = this.modeT, how = this.how!, roll = this.bank.get('roll'), turn = (at: number) => { if (t >= at && t - dt < at) this.bridge.jump(.13); };
    if (how === 'back') { turn(.4); if (t < .4) sample(P, this.bank.get('knock'), .03 + t * 1.15, 1, bones, true); else sample(P, this.bank.get('rise'), .1 + (t - .4) * 1.34, 1, bones, true); }
    else if (how === 'front') { turn(.66); sample(P, roll, t < .66 ? .06 + t * 1.12 : .47 + (t - .66) * 1.05, 1, bones, true); } else sample(P, roll, .05 + t * 1.04, 1, bones, true);
    if (t > SECS[how] + (this.remoteT ? .1 : 0)) { this.how = null; this.bridge.jump(.24); }
  } private remoteT = 0;
  /** Brush the dirt off first, then do what was asked last. Returns how long that takes. */ dust(): number { const n = this.actName; if (n) this.act = DUST; this.actName = null; this.actClip = this.bank.get('dust', this.rest.sex); this.actT = 0; this.actRate = DUST.rate!; this.actHold = this.leaving = false; this.next = n; this.fidget = null; return this.actClip.sec / DUST.rate! - .1; } private next: CharacterAction | null = null;
  land(speed: number) { this.dipV -= clamp(speed * .32, 0, 2.6); }
  /** Cut a dive or roll short; whatever comes next blends in. */ endStunt() { this.how = null; }
  /** Forget continuity: teleported or first shown. */ snap() { this.bridge.cancel(); this.how = null; this.falling = this.lying = false; this.rising = null; this.mode = ''; this.replant(); }
  /** Forget where the feet stood: they were not looked after while this person was far away. */ replant() { for (const f of this.feet) { f.on = false; f.ox = f.oy = f.oz = 0; f.ground = NaN; f.swing = 0; } this.sink = this.dip = this.dipV = 0; }

  update(dt: number, d: Drive, tier: number, w: World) {
    this.time += dt; const bones = tier === 0 ? ALL : CORE, rest = this.rest, pose = this.pose; this.stepAction(dt); if (this.lying) { if (tier === 0) face(rest, this.body); return; }
    this.last.copy(pose); const mode = d.spent && !d.vehicle && !this.how ? 'spent' : this.how && !d.vehicle ? 'stunt' : this.falling ? 'fall' : this.rising ? 'rise' : d.vehicle ? 'seat' : d.climb ? 'climb' : d.swimming ? 'swim' : !d.grounded && d.air > .12 ? 'air' : 'ground'; if (mode !== this.mode) { if (this.mode) this.bridge.jump(mode === 'climb' ? .12 : mode === 'air' ? .14 : mode === 'ground' && this.mode === 'air' ? .16 : mode === 'seat' || this.mode === 'seat' ? .25 : .35); if (mode === 'ground' && this.mode && this.mode !== 'air') this.replant(); const up = this.mode === 'spent' && mode === 'ground'; this.mode = mode; this.modeT = 0; if (up) { this.rising = 'back'; this.mode = 'rise'; this.modeT = .5; } } this.modeT += dt;
    if (mode === 'seat') { seatPose(this, d, dt, bones); this.finish(dt, d, tier, w, bones, true); return; }
    if (mode === 'climb') { climbPose(this, d.climb!, dt, bones); this.finish(dt, d, tier, w, bones, false); return; }
    if (mode === 'spent') { sample(pose, this.bank.get('rise'), .6, 1, bones, true); settle(pose, bones); this.bridged(dt, bones); fk(rest, pose, this.body, bones); this.finish(dt, d, tier, w, bones, false); return; }
    const speed = Math.hypot(d.vf, d.vr), s = speed / (rest.hip * d.scale);
    if (mode === 'stunt') this.poseStunt(bones, dt); else if (mode === 'rise') this.poseRise(bones); else if (mode === 'fall') sample(pose, this.bank.get('death'), Math.min(2.35, this.modeT * 1.6), 1, bones, true); else if (mode === 'swim') { const m = ease((speed - .2) / .8); sample(pose, this.bank.get('tread'), this.time, 1 - m, bones, true); sample(pose, this.bank.get('swim'), this.time * clamp(.7 + speed * .25, .7, 1.4), m, bones, false); }
    else if (mode === 'air') { const j = this.bank.get('jump'), a = this.bank.get('air'), u = ease((this.modeT - .5) / .5), run = this.runs[1].clip; if (this.modeT <= dt) this.leap = s > 2.2 ? this.flight(run) : -1; const w = this.leap >= 0 ? 1 - ease((this.modeT - .5) / .4) : 0; sample(pose, j, .42 + this.modeT * 1.1, (1 - u) * (1 - w), bones, true); if (u > 0) sample(pose, a, this.modeT, u * (1 - w), bones, false); if (w > 0) { this.phase = (this.leap + this.modeT * .14) % 1; sample(pose, run, this.phase * run.sec, w, bones, false); } }
    else this.poseGround(dt, d, s, bones, w);
    settle(pose, bones); if (this.act && this.actW > 0) this.layer(bones, mode === 'ground' ? 1 - this.moveW : this.actName === 'glide' ? 1 : 0); if (this.bridge.busy) this.bridge.apply(pose, this.last, dt, bones);
    fk(rest, pose, this.body, bones); if (mode === 'stunt') { const P = this.body.p; let low = 0; for (const [b, r] of HULL) low = Math.min(low, P[b * 3 + 1] - r); if (low < 0) shift(this.body, 0, -low, 0); } this.finish(dt, d, tier, w, bones, false);
  }

  /** Is a jump between two poses still being hidden? */ get blending() { return this.bridge.busy; }
  /** Soften the change into a pose. */ bridged(dt: number, bones: readonly number[]) { if (this.bridge.busy) this.bridge.apply(this.pose, this.last, dt, bones); }

  /** Jumping at a run is one long stride: where in the running clip both feet are off the ground, from the step we are in. The clip goes on from there on landing. */
  private leap = -1; private flight(c: Clip) { const F = c.feet, n = F.length; for (let i = 0; i < n; i++) { const k = (Math.floor(this.phase * n) + i) % n; if (!+F[k]) return k / n; } return this.phase; }
  private poseGround(dt: number, d: Drive, s: number, bones: readonly number[], w: World) {
    // direction: legs follow the movement, the upper body keeps facing the heading
    const ang = s > .12 ? Math.atan2(d.vr, d.vf) : 0; if (s > .12) { const b = Math.abs(ang) > (this.back ? 1.6 : 1.85); if (b !== this.back) { this.back = b; this.bridge.jump(.2); } } else this.back = false; this.warp = damp(this.warp, wrap(this.back ? ang - Math.sign(ang) * Math.PI : ang) * (s > .12 ? 1 : 0), 12, dt);
    this.gait = damp(this.gait, s, 11, dt); const g = this.gait; this.moveW = damp(this.moveW, s > .1 ? ease((g - .06) / .3) : 0, s > .1 ? 14 : 9, dt); if (this.moveW < .004) this.moveW = 0;
    this.runs_ = this.runs_ ? g > 1.95 : g > 2.2; this.runW = damp(this.runW, this.runs_ ? 1 : 0, 9, dt); if (this.runW < .01) this.runW = 0; else if (this.runW > .99) this.runW = 1; this.crouchW = damp(this.crouchW, d.crouch ? 1 : 0, 8, dt); if (this.crouchW < .01) this.crouchW = 0;
    const P = this.pose, c = this.crouchW, m = this.moveW, before = this.phase; let stride = 0;
    if (m > 0) {
      let first = true, total = 0; const put = (list: Gait[], w: number) => { if (w <= 0) return; let i = 0; while (i < list.length - 2 && g > list[i + 1].speed) i++; const a = list[i], b = list[i + 1], u = clamp((g - a.speed) / (b.speed - a.speed), 0, 1); for (const [q, k] of [[a, 1 - u], [b, u]] as const) if (k > .02) { sample(walkP, q.clip, this.phase * q.clip.sec, k * w, bones, first); first = false; stride += q.stride * k * w; total += k * w; } };
      put(this.walks, (1 - this.runW) * (1 - c)); put(this.runs, this.runW * (1 - c)); if (c > 0) { const q = this.bank.get('sneak'); sample(walkP, q, this.phase * q.sec, c, bones, first); stride += CROUCH_SPEED * q.sec * c; total += c; } settle(walkP, bones); stride /= total || 1;
      this.phase += (this.back ? -1 : 1) * dt * clamp(g / Math.max(.3, stride), 0, 2.1); this.phase -= Math.floor(this.phase);
      const lead = this.runW > .5 ? this.runs[1].clip : this.walks[1].clip, F = lead.feet, at = (p: number) => +F[Math.min(F.length - 1, Math.floor(p * F.length))]; this.planted = at(this.phase); const was = at(before), hit = this.planted & ~was; if (m > .5 && hit) w.step(hit & 1 ? 0 : 1, this.runW > .5);
    } else this.planted = 3;
    // standing: breathing, shifting weight, now and then something to do with the hands
    if (m < 1) {
      this.idleT += dt; let idle = this.idle, t = this.idleT;
      if (this.fidget) { this.fidgetT += dt; idle = this.fidget; t = this.fidgetT; if (t > idle.sec - .1 || m > .3) { this.fidget = null; this.bridge.jump(.55); } }
      else if (m === 0 && !this.act && c === 0 && (this.nextFidget -= dt) < 0) { const f = this.rest.sex === 'f' ? ['look1', 'look2', 'hair', 'leg', 'folded'] : ['look1', 'look2', 'scratch', 'stretch', 'folded'], r = Math.sin(this.time * 91.7) * 43758; this.fidget = this.bank.get(f[Math.floor((r - Math.floor(r)) * f.length)], this.rest.sex); this.fidgetT = 0; this.nextFidget = 7 + (r * 7 - Math.floor(r * 7)) * 16; this.bridge.jump(.6); }
      sample(P, idle, t, 1 - c, bones, true); if (c > 0) sample(P, this.bank.get('crouch'), this.time, c, bones, false); settle(P, bones); if (m > 0) mix(P, walkP, m, bones, null, m);
    } else { for (let k = 0; k < bones.length; k++) { const o = bones[k] * 4; P.q[o] = walkP.q[o]; P.q[o + 1] = walkP.q[o + 1]; P.q[o + 2] = walkP.q[o + 2]; P.q[o + 3] = walkP.q[o + 3]; } P.p.set(walkP.p); }
  }
  private poseRise(bones: readonly number[]) {
    const P = this.pose, t = this.modeT; if (this.rising === 'back') { const c = this.bank.get('rise'), u = ease((t - 1.15) / .3); sample(P, c, t * 1.08, 1 - u, bones, true); if (u > 0) sample(P, this.idle, this.idleT, u, bones, false); } else { const u = ease((t - .75) / .65); sample(P, this.bank.get('crouch'), this.time, 1 - u, bones, true); if (u > 0) sample(P, this.idle, this.idleT, u, bones, false); }
    if (t > Animator.RISE[this.rising!]) { this.rising = null; }
  }
  /** Blend the current action over the base pose. `still` = 1 lets the legs take part. */
  private layer(bones: readonly number[], still: number) {
    const a = this.act!, w = ease(this.actW), c = this.actClip; if (!c) { if (a.pose === 'scared' && still > 0) { sample(tmp, this.bank.get('crouch'), this.time * 1.6, 1, bones, true); settle(tmp, bones); mix(this.pose, tmp, w * still * .8, bones, null, w * still * .8); } return; }
    const pitch = this.aimP; if (this.actName === 'aim' || this.actName === 'shoot') { const k = clamp(pitch / .8, -1, 1), b = this.actName === 'shoot' ? c : this.bank.get('aim'); sample(tmp, b, this.actT, 1 - Math.abs(k), bones, true); if (Math.abs(k) > .02) sample(tmp, this.bank.get(k > 0 ? 'aimUp' : 'aimDown'), .1, Math.abs(k), bones, false); } else sample(tmp, c, this.actT, 1, bones, true); settle(tmp, bones);
    const legs = a.legs ? w * still : 0, m = MASK[a.mask ?? 'upper']; if (legs > 0) mix(this.pose, tmp, legs, bones, a.mask === 'right' ? m : null, a.mask ? 0 : legs); mix(this.pose, tmp, legs > 0 ? w * (1 - legs) / (1 - legs * w + 1e-6) + (still < .5 ? w * (1 - still) : 0) : w, bones, m, 0);
  }
  private aimP = 0;

  /** Everything done in model space after the clips. */
  private finish(dt: number, d: Drive, tier: number, w: World, bones: readonly number[], seated: boolean) {
    const o = this.body, rest = this.rest, P = o.p; this.aimP = d.aimPitch;
    if (!seated) {
      const ground = this.mode === 'ground';
      if (ground && Math.abs(this.warp) > .01) { const y = this.warp * this.moveW; axis(0, 1, 0, -y); spin(o, B.pelvis); axis(0, 1, 0, y * .55); spin(o, B.spine1); axis(0, 1, 0, y * .45); spin(o, B.chest); }
      const acc = dt > 0 ? clamp((d.vf - this.pvf) / dt, -14, 14) : 0; this.pvf = d.vf; this.leanF = damp(this.leanF, ground ? acc * .011 : 0, 7, dt); this.leanR = damp(this.leanR, ground ? clamp(Math.atan(d.vf * d.yawRate / 9.81) * .55, -.3, .3) : 0, 7, dt);
      if (Math.abs(this.leanF) + Math.abs(this.leanR) > .004) { axis(0, 0, 1, -this.leanF); spin(o, B.pelvis); axis(1, 0, 0, this.leanR); spin(o, B.pelvis); }
      this.dipV += (-this.dip * 190 - this.dipV * 19) * Math.min(dt, .04); this.dip = clamp(this.dip + this.dipV * Math.min(dt, .04), -.34, .04);
      if (this.jolt > 0) { this.jolt = Math.max(0, this.jolt - dt * 2.6); const j = Math.sin(this.jolt * this.jolt * Math.PI) * .34; axis(this.joltR, 0, -this.joltF, j); spin(o, B.spine1); axis(this.joltR, 0, -this.joltF, j * .6); spin(o, B.neck); }
      if (this.act?.pose && this.actW > 0) this.codePose(this.act.pose, ease(this.actW), d);
      if (this.mode === 'spent') { const o_ = ease(this.modeT / .55); if (o_ > .02) catchBreath(o, this.modeT, rest); }
      if (tier === 0 && ground) this.plant(dt, d, w); else if (Math.abs(this.dip) > .002 && ground) shift(o, 0, this.dip * .5, 0);
      if (this.mode === 'swim' || this.mode === 'climb') this.feet[0].on = this.feet[1].on = false;
    }
    if (tier < 2) this.gaze(dt, d, seated); if (tier === 0) { face(rest, o); { this.expression(dt); if (d.held && !seated) grip(o, 1, .62); }; } void P; void bones;
  }

  private codePose(k: ActPose, w: number, d: Drive) {
    const o = this.body, P = o.p, S = SIDE, sh = (i: number) => P[S[i].arm * 3 + 1]; if (k !== 'kick' && k !== 'point' && k !== 'handsup' && k !== 'scared') { gesture(o, k, this.actT, w, this.time + this.seed * 9); return; }
    if (k === 'kick') {
      const t = this.actT / .8, up = ease(t / .3), out = ease((t - .28) / .16) * (1 - ease((t - .55) / .25)), down = 1 - ease((t - .62) / .36); axis(0, 0, 1, .22 * up * down); spin(o, B.pelvis); const L = S[1], h = P[L.thigh * 3 + 1], x = P[L.thigh * 3] + .26 + out * (this.rest.thigh + this.rest.calf - .3), y = h - .42 + .06 * out;
      reach(o, L.thigh, L.calf, L.foot, x, y, P[L.thigh * 3 + 2] - .04, 1, .7, .1, up * down * w); axis(0, 0, 1, .7 * out * w * down); spin(o, L.foot); const F = S[0]; reach(o, F.thigh, F.calf, F.foot, P[F.foot * 3] + .0, this.rest.ankle + .0, P[F.foot * 3 + 2], 1, 0, -.1, w);
    } else if (k === 'point') { const a = S[1], y = sh(1) + .02 + Math.sin(d.aimPitch) * .4; reach(o, a.arm, a.fore, a.hand, P[a.arm * 3] + .56, y, P[a.arm * 3 + 2] - .1, -.1, -1, .5, w, false); for (const f of [B.m0R, B.r0R, B.p0R]) for (let j = 0; j < 3; j++) this.curl(f + j, 1.25 * w, 1); axis(0, 1, 0, .12 * w); spin(o, B.chest); }
    else if (k === 'handsup') { const sway = Math.sin(this.time * 2.1) * .015; for (const a of S) { reach(o, a.arm, a.fore, a.hand, P[B.head * 3] + .1, P[B.head * 3 + 1] + .2 + sway, a.z * .33, .2, -.4, a.z, w, false); } }
    else { const m = 1 - this.moveW; axis(0, 0, 1, -.35 * w * m - .12 * w); spin(o, B.spine1); const s = Math.sin(this.time * 31) * .006; for (const a of S) reach(o, a.arm, a.fore, a.hand, P[B.head * 3] + .07 + s, P[B.head * 3 + 1] + .13 + a.z * .015, P[B.head * 3 + 2] + a.z * .075, .9, -.35, a.z * .75, w, false); }
  }
  /** Bend a finger bone towards the palm. */
  private curl(b: number, angle: number, _side: number) { const o = this.body, q = b * 4, x = o.q[q], y = o.q[q + 1], z = o.q[q + 2], w = o.q[q + 3]; axis(2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y), angle); spin(o, b, Math.min(BODY, b + 3 - ((b - 10) % 19 % 3))); }

  /**
   * Feet. While a foot is down it is held where it landed, so nothing slides; when that gets too far from the clip it either lifts and steps (standing)
   * or lets go (moving). Both feet follow the real ground and the hips drop to reach the lower one.
   */
  private plant(dt: number, d: Drive, w: World) {
    const o = this.body, P = o.p, C = Math.cos(d.h) * d.scale, S = Math.sin(d.h) * d.scale, still = this.moveW < .3, full = this.act?.legs && this.actW > .3 && still || this.act?.pose === 'kick'; let low = 0;
    const T = [0, 1].map(i => {
      const L = SIDE[i], f = this.feet[i], A = L.foot * 3, ax = P[A], az = P[A + 2], wx = d.x + ax * C - az * S, wz = d.z + ax * S + az * C; // where the clip puts the ankle
      const down = !d.loose && (still ? !full || P[A + 1] < this.rest.ankle + .04 : !!(this.planted & (1 << i)));
      if (down && !f.on && f.swing <= 0) { f.on = true; f.x = wx + f.ox; f.z = wz + f.oz; }
      if (f.on) { let ex = f.x - wx, ez = f.z - wz; const e = Math.hypot(ex, ez); if (still && e > .13 && this.feet[1 - i].swing <= 0) { f.on = false; f.swing = 1; f.sx = ex; f.sz = ez; } else if (e > (still ? .45 : .2)) { const k = (still ? .45 : .2) / e; ex *= k; ez *= k; f.x = wx + ex; f.z = wz + ez; } f.ox = ex; f.oz = ez; if (!down) f.on = false; }
      if (f.swing > 0) { f.swing = Math.max(0, f.swing - dt / .3); const u = ease(f.swing); f.ox = f.sx * u; f.oz = f.sz * u; } else if (!f.on) { const k = Math.exp(-13 * dt); f.ox *= k; f.oz *= k; }
      const lift = f.swing > 0 ? Math.sin(f.swing * Math.PI) * .07 : 0; let g = d.loose ? d.y : w.floor(wx + f.ox, d.y, wz + f.oz); if (!(Math.abs(g - d.y) < .55)) g = d.y; f.ground = Number.isNaN(f.ground) ? g : damp(f.ground, g, 22, dt); const rise = (f.ground - d.y) / d.scale; if (rise < low) low = rise;
      // back to model space
      const X = f.ox / d.scale / d.scale, Z = f.oz / d.scale / d.scale; return { L, x: ax + X * C + Z * S, z: az - X * S + Z * C, y: P[A + 1] + rise + lift, slope: rise, f };
    });
    this.sink = damp(this.sink, low, 14, dt); const drop = this.sink + this.dip; if (Math.abs(drop) > .0005) shift(o, 0, drop, 0);
    for (const t of T) {
      const { L } = t, k = L.calf * 3, a = L.thigh * 3, c = L.foot * 3, px = P[k] - (P[a] + P[c]) / 2, pz = P[k + 2] - (P[a + 2] + P[c + 2]) / 2, len = Math.hypot(px, pz) || 1; reach(o, L.thigh, L.calf, L.foot, t.x, t.y, t.z, px / len + .35, .15, pz / len + L.z * .03);
      // sole follows the slope under it
      if (!d.loose && t.f.on) { const wx = d.x + P[c] * C - P[c + 2] * S, wz = d.z + P[c] * S + P[c + 2] * C, e = .14, gx = w.floor(wx + e * C, d.y, wz + e * S), pitch = clamp((gx - t.f.ground) / e, -.55, .55); if (Math.abs(pitch) > .03 && Math.abs(gx - d.y) < .5) { axis(0, 0, 1, Math.atan(pitch) * .85); spin(o, L.foot); } }
    }
  }

  private gaze(dt: number, d: Drive, seated: boolean) {
    const o = this.body, P = o.p, h = B.head * 3; let yaw = 0, pitch = 0; const act = this.act && this.actW > .4, own = act && !this.act!.mouth;
    if (d.look && !own && !seated) { const dx = d.look.x - d.x, dz = d.look.z - d.z, dy = (d.look.y - d.y) / d.scale - P[h + 1] - .08, flat = Math.hypot(dx, dz); if (flat > .3) { yaw = wrap(Math.atan2(dz, dx) - d.h); pitch = Math.atan2(dy, flat); if (Math.abs(yaw) > 1.9) yaw = pitch = 0; } } else if (seated && d.vehicle) { yaw = clamp((d.vehicle.controls?.steer ?? 0) * .35, -.4, .4); if (d.look) { const e = d.vehicle.heading; yaw = clamp(wrap(Math.atan2(d.look.z - d.z, d.look.x - d.x) - e), -1.2, 1.2); } }
    yaw = clamp(yaw, -1.25, 1.25); pitch = clamp(pitch, -.6, .55); if (this.actName === 'aim') pitch = 0; this.headYaw = damp(this.headYaw, yaw, 6, dt); this.headPitch = damp(this.headPitch, pitch, 6, dt); if (Math.abs(this.headYaw) + Math.abs(this.headPitch) < .01) return;
    const y = this.headYaw, p = this.headPitch; for (const [b, k] of [[B.chest, .15], [B.neck, .35], [B.head, .5]] as const) { axis(0, 1, 0, -y * k); spin(o, b); if (Math.abs(p) > .01) { axis(Math.sin(-y) * -1, 0, Math.cos(y), p * k); spin(o, b); } }
  }
  private expression(dt: number) {
    const o = this.body, q = B.head * 4, r = this.rest.q; // sideways axis of the head in model space
    const X = -r[q], Y = -r[q + 1], Z = -r[q + 2], W = r[q + 3], a = o.q[q], b = o.q[q + 1], c = o.q[q + 2], e = o.q[q + 3], x = e * X + a * W + b * Z - c * Y, y = e * Y - a * Z + b * W + c * X, z = e * Z + a * Y - b * X + c * W, w = e * W - a * X - b * Y - c * Z, sx = 2 * (x * z + w * y), sy = 2 * (y * z - w * x), sz = 1 - 2 * (x * x + y * y), ux = 2 * (x * y - w * z), uy = 1 - 2 * (x * x + z * z), uz = 2 * (y * z + w * x);
    const one = (i: number, ang: number) => { axis(sx, sy, sz, ang); turn(o, i, R[0], R[1], R[2], R[3], i + 1); };
    this.blinkT -= dt; if (this.blinkT < 0) { this.blinkT = 1.6 + (Math.sin(this.time * 77.7) * .5 + .5) * 4.4; this.blink = 1; } if (this.blink > 0) this.blink = Math.max(0, this.blink - dt / .17); const shut = Math.sin(this.blink * Math.PI), lid = -.1 - shut * .52; for (const i of [B.lidL, B.lidR]) one(i, lid); for (const i of [B.lowL, B.lowR]) one(i, shut * .08);
    this.eyeT -= dt; if (this.eyeT < 0) { const n = Math.sin(this.time * 51.3) * 4375.5, m = n - Math.floor(n); this.eyeT = .5 + m * 2.2; this.eyeX = (m - .5) * .3; this.eyeY = (n * 7 - Math.floor(n * 7) - .6) * .12; } for (const i of [B.eyeL, B.eyeR]) { axis(ux, uy, uz, this.eyeX); turn(o, i, R[0], R[1], R[2], R[3], i + 1); one(i, this.eyeY); }
    const t = this.time * 9, talk = this.act?.mouth ? this.actW * this.act.mouth * clamp(.35 + Math.sin(t) * .4 + Math.sin(t * 1.73 + 1) * .35 + Math.sin(this.time * 1.3) * .3, 0, 1) : 0; this.mouth = damp(this.mouth, talk, 24, dt); if (this.mouth > .01) one(B.jaw, -this.mouth * .2);
  }
  write(out: Float32Array, at: number, tier: number) { if (tier === 0) matrices(this.rest, this.body, out, at); else matricesCore(this.rest, this.body, out, at, CORE); }
}
void arc; void END;
