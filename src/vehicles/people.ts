/**
 * Vehicles and people (docs/PLAY.md, rules 1 and 2). Nobody is ever run over: the vehicle gives way.
 * About a third of a second before the bumper arrives, a person in its path goes sideways at walking to jogging speed, and the vehicle is slowed so
 * that it cannot get there before they are clear. If they do not move, it stops in front of them. People take no damage and are never pushed up or forward.
 * With the ai system running, everybody but the players is moved by ai/peds/evade.ts, which looks further ahead and answers for the consequences (goodwill,
 * trouble). For them the vehicle brakes and gives them a last chance to jump; it pushes only if nothing else has happened by the time it gets there.
 * Bodies do not collide physically: a pedestrian is kinematic and would stop a bus dead.
 */
import * as THREE from 'three';
import type { Character, Game } from '../core/types';
import { ROLL, type VehicleImpl } from './vehicle';

const smooth = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Sideways speed people are given, m/s. */ export const ASIDE = { min: 2, max: 3 };
/** Seconds ahead: a third of a second in town, half at speed. */ const look = (v: number) => .35 + .17 * smooth((v - 8) / 14);
const LOOK_AIR = .85, WIDTH = .32, WIDTH_DOWN = .6, WIDTH_ROLL = .4, /** together with WIDTH just under .42: that far beside a vehicle people stop getting out of its way (characters/body/evade.ts) */ SPARE = .08, HARD = 45, GENTLE = 2.4, NUDGE = .8, /** m/s per step while there is room */ JERK = 2;
/** Somebody on the move because of a vehicle. */
interface Aside { v: VehicleImpl; dx: number; dz: number; speed: number; /** seconds since */ t: number; /** jumped by themselves */ jumped: boolean; gap: number; walking: boolean; /** the vehicle keeps below this closing speed until they are clear, m/s */ most: number; /** and below this speed for a moment in any case */ top: number; /** already slowed in this step */ eased: boolean; /** where they were */ x0: number; z0: number }
const dir = new THREE.Vector3();

export class People {
  private moving = new Map<Character, Aside>(); private last = new WeakMap<Character, number>(); private exits = new WeakMap<Character, { v: unknown; until: number }>();
  constructor(private g: Game) { g.events.on('vehicleExit', e => { this.exits.set(e.char, { v: e.vehicle, until: g.time.now + .8 }); }); g.events.on('characterRemove', c => { this.moving.delete(c); }); }

  /** After the vehicles have worked out their speed for this step and before the physics engine moves them. */
  step(dt: number, vehicles: Iterable<VehicleImpl>) {
    const people = this.g.characters.all; if (!people.size) return; for (const [c, a] of this.moving) this.follow(c, a, dt);
    for (const v of vehicles) if (!v.asleep && !v.removed) this.around(v, people);
  }
  private around(v: VehicleImpl, people: Set<Character>) {
    const lv = v.remote ? v.vel : v.body.linvel(), sp = Math.hypot(lv.x, lv.z); if (sp < .05) return; const air = !v.grounded && !v.fallen && v.airTime > .05, now = this.g.time.now;
    const [l, h, w] = v.spec.size, hx = l / 2, hz = (v.fallen ? Math.max(w, h) : w) / 2, reach = hx + 2 + sp * (air ? LOOK_AIR : look(sp)), ch = Math.cos(v.heading), sh = Math.sin(v.heading); let r = 0, turning = false;
    for (const c of people) {
      const dx = c.pos.x - v.pos.x, dz = c.pos.z - v.pos.z; if (dx * dx + dz * dz > reach * reach || c.vehicle || !people.has(c)) continue; const dy = c.pos.y - v.pos.y, x = dx * ch + dz * sh, z = -dx * sh + dz * ch;
      if (dy > Math.max(.35, h * .8) || dy > .45 && Math.abs(x) < hx && Math.abs(z) < hz) continue; // above it, or standing on it
      const out = this.exits.get(c); if (out && out.v === v && now < out.until) continue; if (!turning) { turning = true; r = v.remote ? 0 : -v.body.angvel().y; }
      if (air && dy < -.9) { this.below(v, c, x, z, lv, hx, hz, ch, sh, dy); continue; } if (dy < -1.6) continue;
      this.meet(v, c, x, z, lv, r, hx, hz, ch, sh);
    }
  }
  /** One person near one vehicle, in the vehicle's frame: x forward, z right, r = turn rate of the heading. */
  private meet(v: VehicleImpl, c: Character, x: number, z: number, lv: { x: number; z: number }, r: number, hx: number, hz: number, ch: number, sh: number) {
    const now = v.remote ? lv : v.body.linvel(), u = now.x * ch + now.z * sh, w = -now.x * sh + now.z * ch, pu = c.vel.x * ch + c.vel.z * sh, pw = -c.vel.x * sh + c.vel.z * ch, wide = c.down ? WIDTH_DOWN : WIDTH, gx = Math.abs(x) - hx - wide, gz = Math.abs(z) - hz - wide, a = this.moving.get(c), pushed = !!a && a.v === v && a.t < 1;
    if (gx >= gz) { // ahead or behind
      const s = Math.sign(x) || 1, own = s * (u - r * z), closing = own - s * pu; if (own < .05 || closing <= 0 || gx > closing * look(closing) + .35) return;
      const arrive = Math.max(0, gx) / closing, drift = pw - w - r * s * (Math.abs(x) + hx) / 2, zp = z + drift * arrive, clear = hz + wide + SPARE; if (Math.abs(zp) >= clear && Math.abs(z) >= hz + wide) return;
      const side = pushed ? Math.sign(-a!.dx * sh + a!.dz * ch) || 1 : this.freeSide(c, Math.abs(zp) > .12 ? Math.sign(zp) : z >= 0 ? 1 : -1, ch, sh), going = side * (pw - w - r * x);
      const moved = pushed || this.aside(v, c, side, closing, gx, ch, sh); if (v.remote || v.removed) return; const aim = this.moving.get(c), rolling = aim && !aim.walking && !aim.jumped && aim.t < 1, need = hz + (rolling ? WIDTH_ROLL : SPARE + wide) - side * z; // tucked up in a roll they take less room than lying flat; more than they give would stop the vehicle for nothing
      const speed = aim && aim.v === v && aim.t < .2 ? Math.max(aim.speed, going) : aim && aim.v === v && aim.t < 1 ? Math.max(going, ((c.pos.x - aim.x0) * aim.dx + (c.pos.z - aim.z0) * aim.dz) / aim.t * .8) : going; // then believe only what is measured, on average
      let most = need <= 0 ? closing : speed > 1 ? Math.max(0, gx) / (need / speed) : Math.sqrt(2 * HARD * Math.max(0, gx - .04)); if (aim && aim.v === v && need > 0) most = Math.min(most, aim.most); if (gx > 1.5) most = Math.max(most, closing - (aim?.v === v && aim.eased ? 0 : JERK));
      if (most >= closing) return; const next = Math.max(0, s * pu + most); if (next >= own) return; const du = s * (next - own); v.giveWay(now.x + ch * du, now.z + sh * du, 1); return;
    }
    // beside it: when the vehicle itself slides or swings that way. Somebody who walks into the side of a passing vehicle steps back.
    const s = Math.sign(z) || 1, own = s * (w + r * x), closing = own - s * pw; if (gz < -.04 && Math.abs(x) < hx && Math.abs(u) > .8 && !pushed) this.aside(v, c, s, 1, gz, ch, sh); if (v.removed) return; if (own < .02 || closing <= 0 || gz > closing * .2 + .1 || Math.abs(x) > hx + wide) return;
    if (!pushed && own > NUDGE) this.aside(v, c, s, closing, gz, ch, sh); if (v.remote || v.removed) return; const next = Math.max(0, s * pw + Math.max(0, gz) / .15); if (next >= own) return;
    const k = next / own, dw = w * (k - 1); v.giveWay(now.x - sh * dw, now.z + ch * dw, k);
  }
  /** A flying vehicle about to come down on somebody: out of the way early. */
  private below(v: VehicleImpl, c: Character, x: number, z: number, lv: { x: number; y: number; z: number }, hx: number, hz: number, ch: number, sh: number, dy: number) {
    const t = (lv.y + Math.sqrt(Math.max(0, lv.y * lv.y - 19.62 * dy))) / 9.81; if (t > LOOK_AIR || this.moving.has(c)) return; const u = lv.x * ch + lv.z * sh, w = -lv.x * sh + lv.z * ch, xl = x - u * t, zl = z - w * t; if (Math.abs(xl) > hx + .8 || Math.abs(zl) > hz + .5) return;
    this.aside(v, c, this.freeSide(c, zl >= 0 ? 1 : -1, ch, sh), Math.hypot(lv.x, lv.z), 9, ch, sh);
  }
  /** The side they are on, unless a wall is there. */
  private freeSide(c: Character, side: number, ch: number, sh: number) { const P = this.g.physics, o = { x: c.pos.x, y: c.pos.y + .7, z: c.pos.z }, wall = (s: number) => !!P.raycast(o, { x: -sh * s, y: 0, z: ch * s }, 1.3, 2); return wall(side) && !wall(-side) ? -side : side; }

  /** Get somebody moving sideways; `gap` = distance left, m. True if they are on their way. */
  private aside(v: VehicleImpl, c: Character, side: number, closing: number, gap: number, ch: number, sh: number): boolean {
    const g = this.g, now = g.time.now; if (c.remote || c.dead || c.down || now - (this.last.get(c) ?? -9) < .9) return false;
    const touching = gap < .35, walking = closing < GENTLE, theirs = !walking && gap > .02 && gap < 9 && c.kind !== 'player' && c.kind !== 'remote' && g.systems.has('ai'); // led by ai/peds/evade.ts: a last chance to jump, no push yet
    const lv = v.remote ? v.vel : v.body.linvel(), speed = ASIDE.min + (ASIDE.max - ASIDE.min) * smooth((closing - 3) / 12), a: Aside = { v, dx: -sh * side, dz: ch * side, speed, t: 0, jumped: false, gap: 9, walking, most: closing * NUDGE, top: Math.hypot(lv.x, lv.z) * NUDGE, eased: false, x0: c.pos.x, z0: c.pos.z }; dir.set(a.dx, 0, a.dz);
    if (!touching || walking || theirs) a.jumped = c.dodge?.(dir.clone(), closing > 6 ? 'dive' : 'step') ?? false; if (theirs && !a.jumped) return false; this.last.set(c, now);
    if (!a.jumped && touching && !walking) { g.events.emit('impact', { a: v.tag, b: { kind: 'character', ref: c }, pos: new THREE.Vector3(c.pos.x, c.pos.y + .9, c.pos.z), strength: closing }); if (!g.characters.all.has(c) || v.removed) return false; } // a listener may have cleared either of them away
    if (!a.jumped && !walking) c.knock(new THREE.Vector3(a.dx * speed, 0, a.dz * speed), ROLL); if (!g.characters.all.has(c)) return false;
    this.moving.set(c, a); if (!a.jumped) { c.move(a.dx * speed, a.dz * speed); if (touching && !walking && !v.remote && v.isTwo && closing > v.rig.tune.throwAt * 1.5 && v.driver) v.throwRiders(v.vel.clone()); } return true;
  }
  /** Keep them going until they are clear of the vehicle, then let go. */
  private follow(c: Character, a: Aside, dt: number) {
    a.t += dt; a.eased = false; if (a.t < .35 && !a.walking && !a.v.remote && !a.v.removed) { const l = a.v.body.linvel(), sp = Math.hypot(l.x, l.z), k = Math.max(a.top, sp - JERK) / sp; if (k < 1) { a.v.giveWay(l.x * k, l.z * k); a.eased = true; } } // slows down even if they are gone in a flash
    const gap = a.v.removed ? 9 : a.v.distanceTo(c.pos.x, c.pos.z) - WIDTH; a.gap = Math.min(a.gap, Math.max(0, gap)); const x = c.pos.x - a.v.pos.x, z = c.pos.z - a.v.pos.z, off = Math.abs(x * a.dx + z * a.dz) - a.v.spec.size[2] / 2 - (a.walking || a.jumped ? WIDTH : WIDTH_DOWN), done = c.vehicle || c.dead || a.v.removed || a.t > 1.1 || off > SPARE + .1;
    if (!done) { if (!a.jumped) c.move(a.dx * a.speed, a.dz * a.speed); return; }
    if (a.t > .1 && !a.jumped && !c.vehicle && a.speed) { a.speed = 0; c.move(0, 0); } if (a.t < 1.1 && !c.vehicle && !c.dead && !a.v.removed) return; // wait until it has passed to know how close it was
    this.moving.delete(c); if (a.jumped) this.g.events.emit('dodged', { char: c, vehicle: a.v, gap: a.gap });
  }
}
