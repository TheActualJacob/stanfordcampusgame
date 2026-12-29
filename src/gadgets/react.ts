/** What happens to people, vehicles and walls. People get wet, sticky, slippery or startled and a small push; nobody falls down and nobody is hurt (docs/PLAY.md). */
import * as THREE from 'three';
import { G, type Tag } from '../core/physics';
import type { Character, CharacterAction, Game, Vehicle } from '../core/types';
import { REACT } from './defs';
import type { Pinned } from './shots';

const v = new THREE.Vector3(), w = new THREE.Vector3(), n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), wet = 0xa9bcc4, R = Math.random, pick = <T>(l: readonly T[]) => l[(R() * l.length) | 0];
const GLITTER = [0xf5c542, 0xff5fa2, 0x5fd4ff, 0xb8ff6a, 0xd9b3ff], CROSS: CharacterAction[] = ['annoyed', 'shrug', 'point'], AMUSED: CharacterAction[] = ['laugh'], STARTLED: CharacterAction[] = ['scared'];
export class React {
  private blamed = new Map<unknown, number>(); private pushes: { c: Character; x: number; z: number; k: number; t: number }[] = []; private moods: { c: Character; t: number; a: CharacterAction[] }[] = [];
  constructor(private g: Game, private pin: (p: Pinned) => void) {}
  private blame(c: Character, by: Character) { if (by !== this.g.player.char || c === by) return; const now = this.g.time.now; if (now - (this.blamed.get(c) ?? -9) < 2.5) return; if (this.blamed.size > 60) this.blamed.clear(); this.blamed.set(c, now); this.g.wanted.report(c.kind === 'cop' ? 'hitCop' : 'gadgetPed', c.pos, c.kind === 'cop' ? .6 : 1); }
  /** Plays the first of these the characters system knows. The player keeps the hands free while aiming. */
  private play(c: Character, moods: readonly CharacterAction[], speed = 1) { if (c.remote || c.down || c.dead || c.vehicle || (c === this.g.player.char && c.action === 'aim')) return; for (const a of moods) { c.play(a, { hold: false, speed }); if (c.action === a) return; } }
  private mood(c: Character, t: number, a: CharacterAction[]) { for (const m of this.moods) if (m.c === c) { m.t = t; m.a = a; return; } if (this.moods.length < 40) this.moods.push({ c, t, a }); }
  /** A step's worth of push along (x, z), never into a wall, off a ledge or into the road's far side. Each machine moves the people it simulates. */
  nudge(c: Character, x: number, z: number, sp: number) {
    const l = Math.hypot(x, z); if (c.remote || c.down || c.dead || c.vehicle || c.swimming || !(l > 1e-3) || !(sp > 0)) return; x /= l; z /= l; const P = this.g.physics, far = sp / 5, h = P.raycast({ x: c.pos.x, y: c.pos.y + .6, z: c.pos.z }, { x, y: 0, z }, far + .4, G.STATIC | G.VEHICLE | G.PROP), room = h ? h.dist - .4 : far; if (room < .04) return;
    const go = Math.min(far, room), y = P.groundY(c.pos.x + x * go, c.pos.z + z * go, c.pos.y + .5, .3); if (y !== null && Math.abs(y - c.pos.y) > .45) return; const v0 = sp * go / far; for (const p of this.pushes) if (p.c === c) { p.x = x; p.z = z; p.k = Math.max(p.k, v0); p.t = 0; return; } this.pushes.push({ c, x, z, k: v0, t: 0 });
  }
  /** One person touched by a gadget: blame, push, startled now, cross or amused a moment later. */
  private touch(c: Character, by: Character, x: number, z: number, sp: number, then: CharacterAction[] = R() < .35 ? AMUSED : CROSS, now: readonly CharacterAction[] = STARTLED) { this.blame(c, by); if (c.down || c.dead) return; this.nudge(c, x, z, sp); this.play(c, now, 1.4); this.mood(c, .75, then); }
  /** Water or lather that stays on somebody for a while. */
  private soak(c: Character, at: THREE.Vector3 | null, count: number, kind: 'water' | 'foam' | 'paint', color: () => number | undefined, life: number) { for (let i = 0; i < count; i++) { if (at) w.copy(at).add(n.set(R() - .5, R() - .5, R() - .5).multiplyScalar(.24)); else w.copy(c.pos).add(n.set((R() - .5) * .32, .5 + R() * 1.1, (R() - .5) * .32)); this.g.fx.stick?.({ kind, pos: w, normal: UP, size: kind === 'foam' ? .04 + R() * .05 : .02 + R() * .03, color: color(), life, to: c.object }); } }
  /** Changes the speed of a vehicle by about dv for an ordinary car, a little more for light ones. */
  shove(c: Vehicle, dir: THREE.Vector3, dv: number, spin = 0) { if (c.remote || c.removed) return; const m = Math.max(20, c.body.mass()), k = Math.min(1.6, Math.sqrt(1500 / m)) * m; c.body.wakeUp(); c.body.applyImpulse({ x: dir.x * dv * k, y: Math.max(0, dir.y) * dv * k, z: dir.z * dv * k }, true); if (spin) c.body.applyTorqueImpulse({ x: 0, y: spin * m * c.spec.size[0] * .32, z: 0 }, true); }
  private blind = new Set<Vehicle>();
  private blindfold(c: Vehicle, secs: number) { c.data.blinded = Math.max(c.data.blinded ?? 0, this.g.time.now + secs); this.blind.add(c); }
  fixed(dt: number) {
    for (let i = this.pushes.length - 1; i >= 0; i--) { const p = this.pushes[i], c = p.c; p.t += dt; if (p.t > .7 || c.down || c.vehicle || c.remote || !this.g.characters.all.has(c)) { this.pushes.splice(i, 1); continue; } const s = p.k * Math.exp(-5 * p.t) * dt; c.pos.x += p.x * s; c.pos.z += p.z * s; }
    for (let i = this.moods.length - 1; i >= 0; i--) { const m = this.moods[i]; if ((m.t -= dt) > 0) continue; this.moods.splice(i, 1); if (this.g.characters.all.has(m.c)) this.play(m.c, m.a); }
    // Drivers who cannot see lift off and wander a little. A push on the body, because the traffic system owns their pedals.
    for (const c of this.blind) { if (c.removed || this.g.time.now > c.data.blinded) { this.blind.delete(c); continue; } const s = Math.abs(c.speed); if (c.remote || !c.driver || c.driver === this.g.player.char || s < 2.5 || !c.grounded) continue; const m = c.body.mass(), v = c.body.linvel(), k = 1 - .45 * dt, t = this.g.time.now * 2.6 + c.id; c.body.applyTorqueImpulse({ x: 0, y: Math.sin(t) * m * c.spec.size[0] ** 2 * .2 * Math.min(1, s / 12) * dt * 6, z: 0 }, true); c.body.setLinvel({ x: v.x * k, y: v.y, z: v.z * k }, true); }
  }
  /** Blobs across the windscreen of a vehicle. */
  cover(c: Vehicle, kind: 'foam' | 'water', count: number, color?: number) { const [L, H, W] = c.spec.size; if (H < 1.2) return; for (let i = 0; i < count; i++) { v.set(L * .5 + .6, H * 1.02, (R() - .5) * W * .7).applyQuaternion(c.quat).add(c.pos); w.set(L * .06 + R() * L * .14, H * (.66 + R() * .2), (R() - .5) * W * .72).applyQuaternion(c.quat).add(c.pos).sub(v).normalize(); const h = this.g.physics.raycast(v, w, L, G.VEHICLE); if (h && h.tag?.ref === c) this.g.fx.stick?.({ kind, pos: h.point, normal: h.normal, size: kind === 'foam' ? .1 + R() * .13 : .04 + R() * .07, color, life: kind === 'foam' ? 16 : 9, to: c.object }); } this.blindfold(c, kind === 'foam' ? 6 : 3); }
  hit(id: string, pos: THREE.Vector3, target: unknown, by: Character) { this.g.events.emit('gadgetHit', { id, pos: pos.clone(), target, by }); }

  balloon(at: THREE.Vector3, normal: THREE.Vector3, dir: THREE.Vector3, tag: Tag | undefined, by: Character, color: number) {
    const g = this.g; v.copy(normal).multiplyScalar(1.6).addScaledVector(dir, 1.4).setY(Math.max(1.4, normal.y * 3)); g.fx.burst('splash', at, { dir: v, count: 24, scale: .95 }); g.fx.burst('paint', at, { dir: w.copy(dir).multiplyScalar(2), count: 3, scale: .4, color }); const o = tag?.ref;
    if (tag?.kind === 'character' || tag?.kind === 'ragdoll') { this.soak(o, at, 7, 'water', () => wet, 7); this.touch(o, by, dir.x, dir.z, REACT.push.balloon); } else if (tag?.kind === 'vehicle') { this.shove(o, dir, REACT.car.balloon); if (Math.abs(normal.y) < .9) this.cover(o, 'water', 7, wet); }
    else if (normal.y > .5) g.fx.decal('puddle', at, normal, .9 + R() * .4); if (tag?.kind !== 'character') this.near(at, 1.5, c => { if (c === by) return; this.soak(c, null, 3, 'water', () => wet, 5); this.touch(c, by, c.pos.x - at.x, c.pos.z - at.z, .3); }); this.hit('balloon', at, tag, by);
  }
  shirt(at: THREE.Vector3, normal: THREE.Vector3, vel: THREE.Vector3, tag: Tag | undefined, by: Character, color: number) {
    const g = this.g, dir = w.copy(vel).normalize().clone(), o = tag?.ref; g.fx.burst('dust', at, { count: 2, scale: .25, color: 0xd8d2c6 });
    if (tag?.kind === 'character' || tag?.kind === 'ragdoll') { const secs = 2.6; this.pin({ model: 'shirtOpen', color, to: o.bone('head'), who: o, until: g.time.now + secs, at: at.clone(), normal: normal.clone() }); this.touch(o, by, dir.x, dir.z, REACT.push.shirt); /* off with it, and then: a free T-shirt */ this.mood(o, secs, R() < .5 ? AMUSED : CROSS); }
    else { this.pin({ model: 'shirtOpen', color, to: tag?.kind === 'vehicle' ? o.object : null, who: null, until: g.time.now + (tag?.kind === 'vehicle' ? 7 : 14), at: at.clone(), normal: normal.clone() }); if (tag?.kind === 'vehicle') { this.shove(o, dir, REACT.car.shirt); this.blindfold(o, 4); } } this.hit('tshirt-cannon', at, tag, by);
  }
  ball(at: THREE.Vector3, vel: THREE.Vector3, tag: Tag, by: Character) {
    const o = tag.ref; if (tag.kind === 'character') { const now = this.g.time.now, c = o as Character; if (now - (c.data.balls ?? -9) > 1.2) this.touch(c, by, vel.x, vel.z, REACT.push.ball); c.data.balls = now; } else if (tag.kind === 'vehicle' && vel.lengthSq() > 144) this.shove(o, v.copy(vel).normalize(), REACT.car.ball); this.hit('tennis-launcher', at, tag, by);
  }
  disc(at: THREE.Vector3, vel: THREE.Vector3, tag: Tag, by: Character) { this.touch(tag.ref, by, vel.x, vel.z, REACT.push.frisbee); this.hit('frisbee', at, tag, by); }
  /** Something thrown by hand bounced off somebody. */ bump(c: Character, vel: THREE.Vector3, by: Character) { this.touch(c, by, vel.x, vel.z, .5); }
  glitter(at: THREE.Vector3, by: Character) {
    const g = this.g; for (let i = 0; i < 5; i++) g.fx.burst('confetti', at, { count: 34, scale: 1.05, color: i ? GLITTER[i] : undefined }); g.fx.burst('dust', at, { count: 9, scale: .9, dir: v.set(0, 2.2, 0), color: 0xe9b6dd }); g.fx.flash?.(at, 0xffc8f0, 6, .4, .3); g.fx.shake(.16, at); g.fx.decal('paint', at, UP, 2.4, 0xd86fc0);
    this.near(at, REACT.glitterRadius, (c, d) => { this.soak(c, null, 6, 'paint', () => pick(GLITTER), 24); this.touch(c, by, c.pos.x - at.x, c.pos.z - at.z, d < 2.6 ? REACT.push.glitter : 0, R() < .7 ? AMUSED : CROSS); this.hit('glitter-bomb', c.pos, c, by); });
    for (const c of g.vehicles.all) if (c.pos.distanceTo(at) < REACT.glitterRadius + c.spec.size[0] * .4) { this.cover(c, 'water', 12, pick(GLITTER)); this.shove(c, v.copy(c.pos).sub(at).setY(0).normalize(), REACT.car.glitter); this.hit('glitter-bomb', c.pos, c, by); } this.hit('glitter-bomb', at, undefined, by);
  }
  /** The bottle lands and empties itself, upwards. */
  fizz(at: THREE.Vector3, normal: THREE.Vector3, by: Character) {
    // the bottle drops to the ground first, a step back from whatever it bumped into: fountains come out of lawns, not out of people
    const g = this.g, side = v.copy(normal).setY(0), p = at.clone(); if (side.lengthSq() > .1) p.addScaledVector(side.normalize(), .7); else p.addScaledVector(normal, .1); const y = g.physics.groundY(p.x, p.z, p.y + .1, .3); if (y !== null && y > p.y - 12) p.y = y + .12; at = p.clone(); g.fx.burst('explosion', p, { scale: .8, color: 0x6b3f22 }); g.fx.decal('puddle', at, UP, 3.2, 0x1c0d06);
    for (let i = 0; i < 9; i++) { v.set(R() - .5, -.2 - R(), R() - .5).normalize(); const h = g.physics.raycast(p, v, 3.2, G.GROUND | G.STATIC); if (h) g.fx.stick?.({ kind: 'foam', pos: h.point, normal: h.normal, size: .08 + R() * .16, life: 14, color: 0xf4efe6 }); }
    this.near(at, REACT.fizzRadius, (c, d) => { const k = 1 - d / REACT.fizzRadius; if (k > .25) this.soak(c, null, Math.round(12 * k), 'foam', () => 0xf4efe6, 10); const x = c.pos.x - at.x, z = c.pos.z - at.z; this.touch(c, by, x, z, REACT.push.fizz * (.3 + .7 * k)); if (d > 2 && c !== g.player.char && !c.remote) c.dodge?.(v.set(x, 0, z).normalize().clone(), 'step'); this.hit('fizz-rocket', c.pos, c, by); });
    for (const c of g.vehicles.all) { const d = Math.max(0, c.pos.distanceTo(at) - c.spec.size[0] * .35); if (d > REACT.fizzRadius) continue; const k = 1 - d / REACT.fizzRadius; v.copy(c.pos).sub(at).setY(0).normalize().setY(.3); this.shove(c, v, REACT.car.fizz * k, (R() - .5) * .8 * k); this.cover(c, 'foam', Math.round(8 * k), 0xf4efe6); this.hit('fizz-rocket', c.pos, c, by); } this.hit('fizz-rocket', at, undefined, by);
  }
  /** One step of the foam jet, about ten times a second. */
  foam(from: THREE.Vector3, dir: THREE.Vector3, by: Character, dt: number) {
    const g = this.g; v.copy(dir); v.y -= .035; v.x += (R() - .5) * .11; v.y += (R() - .5) * .16; v.z += (R() - .5) * .11; v.normalize(); const h = g.physics.raycast(from, v, 9); if (!h || h.tag?.ref === by) return; const t = h.tag, o = t?.ref, size = .07 + R() * .12 + h.dist * .008; g.fx.stick?.({ kind: 'foam', pos: h.point.addScaledVector(h.normal, -size * .15), normal: h.normal, size, life: t?.kind === 'vehicle' ? 18 : 12, to: t?.kind === 'vehicle' || t?.kind === 'character' ? o.object : undefined });
    if (t?.kind === 'character') { const c = o as Character, s = (c.data.foam ??= { n: 0, t: 0 }) as { n: number; t: number }; if (g.time.now - s.t > 1.5) s.n = 0; s.t = g.time.now; s.n += dt; this.blame(c, by); if (s.n > REACT.foamSlip && !c.down) { s.n = -2; this.slide(c, dir.x, dir.z, 2.2); this.hit('foam', h.point, t, by); } }
    else if (t?.kind === 'vehicle') { const c = o as Vehicle, p = w.copy(h.point).sub(c.pos); p.applyQuaternion(c.quat.clone().invert()); if (p.y > c.spec.size[1] * .55 && p.x > -.2) this.blindfold(c, 5); if (!c.remote && c.parts?.fire) { c.data.doused = (c.data.doused ?? 0) + dt; if (c.data.doused > 1.4) { c.data.doused = 0; c.parts.fire = false; if (c.health < .2) c.health = .2; g.fx.burst('steam', h.point, { count: 14, scale: 1.6 }); } } if (R() < .12) this.hit('foam', h.point, t, by); }
  }
  horn(from: THREE.Vector3, dir: THREE.Vector3, by: Character) { const g = this.g, a = Math.atan2(dir.z, dir.x); g.fx.air?.(v.copy(from).addScaledVector(dir, .1), w.copy(dir).multiplyScalar(8), .6); this.near(from, REACT.hornRange, (c, d) => { if (c === by) return; const x = c.pos.x - from.x, z = c.pos.z - from.z, off = Math.abs(Math.atan2(Math.sin(Math.atan2(z, x) - a), Math.cos(Math.atan2(z, x) - a))); if (off > REACT.hornCone && d > 2) return; this.touch(c, by, x, z, d < 3.2 ? REACT.push.horn : 0, CROSS); this.hit('airhorn', c.pos, c, by); }); }
  /** Feet go one way, arms the other, and somehow they stay up. */
  private slide(c: Character, x: number, z: number, sp: number) { if (c.down || c.dead) return; this.nudge(c, x, z, sp); this.play(c, STARTLED, 1.7); this.mood(c, 1.1, R() < .4 ? AMUSED : CROSS); }
  slip(c: Character, by: Character) { this.blame(c, by); this.g.fx.burst('stars', w.copy(c.pos).setY(c.pos.y + .3), { count: 4, scale: .7 }); this.slide(c, c.vel.x, c.vel.z, REACT.slide); this.hit('banana', c.pos, c, by); }
  /** Light vehicles wobble too, but nobody comes off. */
  skid(c: Vehicle, by: Character) { const side = R() < .5 ? -1 : 1, s = Math.abs(c.speed), light = c.spec.mass < 400; this.shove(c, v.set(-Math.sin(c.heading) * side, 0, Math.cos(c.heading) * side), Math.min(1.4, .3 + s * .06) * (light ? .4 : 1), REACT.peelSpin * side * Math.min(1.3, .4 + s / 16) * (light ? .35 : 1)); this.blindfold(c, light ? 1.2 : .8); this.hit('banana', c.pos, c, by); }
  near(at: THREE.Vector3, r: number, f: (c: Character, d: number) => void) { for (const c of [...this.g.characters.all]) { if (c.vehicle || c.dead) continue; const d = Math.hypot(c.pos.x - at.x, c.pos.y + .9 - at.y, c.pos.z - at.z); if (d < r) f(c, d); } }
}
