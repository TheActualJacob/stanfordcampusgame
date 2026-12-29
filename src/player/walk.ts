/** On foot: weight. The stick asks for a direction and a pace; speed builds up, turns swing wide at a sprint, a reversal plants a foot first. */
import * as THREE from 'three';
import type { Character, Game } from '../core/types';
import { Climb } from './climb';
import { MOVE } from './tune';
import { clamp, ease, wrap } from './math';

export interface WalkInput { x: number; y: number; yaw: number; sprint: boolean; crouch: boolean; jump: boolean; aiming: boolean; on: boolean }
export class Walk {
  /** Direction of travel and pace. */ dir = 0; speed = 0; crouched = false; sprinting = false; private spent = false; private idle = 0; private want = 0; private hold = 0; private fall = 0; private wasDown = false; private wasGround = true; private float = 0; readonly climb: Climb; landed: ((speed: number) => void) | null = null;
  constructor(private g: Game) { this.climb = new Climb(g); }
  reset(h: number) { this.dir = h; this.tumble = null; if (this.g.player?.char) this.g.player.char.data.dizzy = false; this.speed = 0; this.want = 0; this.fall = 0; this.wasGround = true; if (this.climb.active) this.climb.active = null; }
  update(c: Character, i: WalkInput, dt: number) {
    if (dt <= 0) return; if (this.climb.active) { if (this.climb.update(c, dt)) { this.speed = Math.max(this.speed, 2.2); c.move(Math.cos(this.dir) * this.speed, Math.sin(this.dir) * this.speed); } this.breathe(c, false, dt); return; }
    if (c.down || c.dead) { this.speed = 0; this.wasDown = true; this.fall = 0; this.wasGround = true; return; } if (this.wasDown) { this.wasDown = false; this.dir = c.heading; }
    if (this.tumbling(c, i, dt)) { this.breathe(c, false, dt); return; } const swim = this.water(c, dt), m = Math.min(1, Math.hypot(i.x, i.y)), to = m > .05 ? wrap(i.yaw + Math.atan2(i.x, i.y)) : this.dir, crouch = i.crouch && !swim; if (crouch !== this.crouched) { this.crouched = crouch; c.crouch(crouch); }
    // pace
    const run = i.sprint && m > .3 && !i.aiming && !crouch, pace = m <= .05 ? 0 : swim ? (run && !this.spent ? MOVE.swimFast : MOVE.swim) : crouch ? MOVE.crouch : i.aiming ? MOVE.aim * m : run ? (this.spent ? MOVE.tired : MOVE.sprint) : m < .55 ? MOVE.walk * (.4 + m) : MOVE.jog * m; this.sprinting = run && !this.spent && this.speed > MOVE.jog;
    let off = wrap(to - this.dir); const air = !c.grounded && !swim; let target = pace;
    if (m > .05) { if (i.aiming || this.speed < .7) { this.dir = to; off = 0; } else if (Math.abs(off) > 2.1 && this.speed > 2.6) target = 0; // plant, then go the other way
      else { const k = clamp((this.speed - 1.5) / 5, 0, 1), rate = air ? 1.6 : MOVE.turnSlow + (MOVE.turnFast - MOVE.turnSlow) * k; this.dir = wrap(this.dir + clamp(off, -rate * dt, rate * dt)); target *= 1 - .3 * clamp(Math.abs(off) / 1.6, 0, 1) * k; } }
    const up = target > this.speed, a = air ? MOVE.air : up ? (this.speed > MOVE.jog - .4 ? MOVE.sprintAccel : MOVE.accel) : MOVE.brake * (swim ? .25 : 1); this.speed += clamp(target - this.speed, -a * dt, a * dt); if (this.speed < .03) this.speed = 0;
    // running into a wall takes the pace off
    const real = Math.hypot(c.vel.x, c.vel.z); if (!air && this.speed > 2.5 && real < this.speed * .35 && this.hold <= 0) this.speed = Math.max(real + 1.2, this.speed - 40 * dt); if (this.hold > 0) this.hold -= dt; if (!up && this.speed < .5) this.hold = .25;
    c.move(Math.cos(this.dir) * this.speed, Math.sin(this.dir) * this.speed); if (i.aiming) c.face(i.yaw); else if (!this.facing) c.face(null);
    // jump, or go over what is in the way
    if (i.jump && i.on) this.want = MOVE.jumpBuffer; else this.want -= dt; const face = m > .05 ? to : c.heading; if (this.want > 0 && !swim) { const l = this.climb.probe(c, face, this.speed, true); if (l && (l.kind !== 'climb' || c.stamina > .12)) { this.want = 0; if (l.kind === 'climb') c.stamina = Math.max(0, c.stamina - .12); this.dir = face; this.climb.start(c, l, face); return; } if (c.grounded) { this.want = 0; c.jump(); c.stamina = Math.max(0, c.stamina - MOVE.jumpCost); this.idle = 0; } } else if (this.sprinting && c.grounded && Math.abs(off) < .5) { const l = this.climb.probe(c, this.dir, this.speed, false); if (l && l.kind === 'vault') { this.climb.start(c, l, this.dir); return; } }
    this.breathe(c, this.sprinting || (swim && run), dt); this.drop(c, swim);
  }
  /** A long fall: over in a roll, then sit there dizzy for a moment. Never limp. Moving gets the player up early. */
  private tumble: { t: number; hard: boolean; rolled: boolean } | null = null; /** 0..1, for the camera */ get dizzy() { const u = this.tumble; return u?.rolled ? clamp((u.t - .1) * 3, 0, 1) * clamp((MOVE.dizzy - u.t) * 2, 0, 1) : 0; }
  /** Thrown off the feet by something other than a fall. */ topple(c: Character, h: number, hard: boolean) { this.dir = h; this.speed = 1; this.roll(c, hard); }
  private roll(c: Character, hard: boolean) { const h = this.speed > .6 ? this.dir : c.heading; this.tumble = { t: 0, hard, rolled: false }; c.data.dizzy = false; if (c.dodge) c.dodge(new THREE.Vector3(Math.cos(h), 0, Math.sin(h)), 'dive'); else c.play('tumble', { hold: false }); this.speed = 0; }
  /** True while the roll or the dizziness has the body. */
  private tumbling(c: Character, i: WalkInput, dt: number): boolean {
    const u = this.tumble; if (!u) return false; const end = () => { this.tumble = null; c.data.dizzy = false; this.dir = c.heading; this.wasGround = c.grounded; this.fall = 0; return false; }; if (c.down || c.dead || c.vehicle || c.swimming) return end(); u.t += dt;
    if (!u.rolled) { if (u.hard && u.t > .7) c.data.dizzy = true; if (u.t > .25 && c.action !== 'dive' && c.action !== 'tumble' || u.t > 1.7) { if (!u.hard) return end(); u.rolled = true; u.t = 0; c.data.dizzy = true; c.move(0, 0); this.next = 0; } return true; }
    c.move(0, 0); if (u.t > this.next) { this.next = u.t + .42; this.g.fx.burst('stars', new THREE.Vector3(c.pos.x, c.pos.y + .98, c.pos.z), { count: 4, scale: .75 }); } return u.t > MOVE.dizzy || (u.t > .7 && i.on && (i.jump || Math.hypot(i.x, i.y) > .3)) ? end() : true;
  }
  private next = 0;
  /** Someone else decides where the body faces (gadgets used from the hip, high fives). */ facing = false;
  private breathe(c: Character, hard: boolean, dt: number) { if (hard) { this.idle = 0; c.stamina = Math.max(0, c.stamina - dt / MOVE.breath); if (c.stamina <= 0) this.spent = true; } else if ((this.idle += dt) > MOVE.rest) c.stamina = Math.min(1, c.stamina + dt / MOVE.refill); if (this.spent && c.stamina > .28) this.spent = false; }
  private drop(c: Character, swim: boolean) { if (!c.grounded) this.fall = Math.max(this.fall, -c.vel.y); else { if (!this.wasGround && this.fall > 1.5 && !swim) { const v = this.fall; this.landed?.(v); if (v > MOVE.hurtFall) { c.hurt(Math.min(100, (v - MOVE.hurtFall + 1) * 7)); if (!c.dead) this.roll(c, v > MOVE.knockFall); } else if (v > 6.5) this.speed *= .45; } this.fall = 0; } if (swim) this.fall = 0; this.wasGround = c.grounded; }
  /** True while swimming. If the characters system does not float people, keep the body at the surface here. */
  private water(c: Character, dt: number): boolean {
    const w = this.g.ground.waterAt(c.pos.x, c.pos.z), deep = !!w && w.depth > 1.35 && c.pos.y < w.y - 1.05; if (c.swimming && this.float <= .4) return true; if (!deep) { if (this.float > 0) { this.float = 0; c.swimming = false; } return false; }
    if ((this.float += dt) <= .4) return true; c.swimming = true; const y = w!.y - 1.32 + Math.sin(this.g.time.now * 1.7) * .03; c.teleport(new THREE.Vector3(c.pos.x, c.pos.y + (y - c.pos.y) * ease(dt, .25), c.pos.z)); return true;
  }
}
