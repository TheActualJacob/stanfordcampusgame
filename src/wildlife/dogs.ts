/** Dogs: on a lead beside somebody who walks by, sniffing, sitting, saying hello; and dogs that have lost their people and follow a kind stranger. */
import * as THREE from 'three';
import type { Character } from '../core/types'; import { hash, rng } from '../core/rng'; import type { LostDog } from './contract';
import { Critter, angle, clamp, quadOf, TAU, type Ctx, type Group } from './critter';
import { DOG } from './postures'; import type { QuadAnim } from './quad'; import { SPECIES, type Species } from './species'; 
export const BREEDS = ['retriever', 'collie', 'terrier', 'corgi'] as const; const NAMES = ['Biscuit', 'Maple', 'Pepper', 'Olive', 'Waffles', 'Hazel', 'Scout', 'Juniper', 'Pickle', 'Mochi', 'Clover', 'Bean', 'Poppy', 'Tater', 'Ziggy', 'Noodle'];
/** Length of a lead, m. */ export const LEAD = 1.7; const o2 = { x: 0, z: 0 };
type Act = keyof typeof DOG;
export class Dog extends Critter {
  declare readonly anim: QuadAnim; owner: Character | null = null; name: string; private act: Act = 'stand'; private left = 0; private sit = 0; side = this.rnd() < .7 ? 1 : -1; private look = 0; greeted = 0; private yaw = 0; private pull = 0; private restless = 4 + this.rnd() * 14; /** lost dogs */ stray: 'waiting' | 'following' | 'home' | null = null; trust = 0; place: { x: number; z: number } | null = null; private trail: number[] = []; /** nothing between it and the player */ private clear = true; private bored = 0; private barkT = 3 + this.rnd() * 20; joy = 0;
  constructor(c: Ctx, sp: Species, g: Group, seed: number) { super(c, sp, g, seed, quadOf(c, sp)); this.name = NAMES[seed % NAMES.length]; }
  begin() { this.set('stand', 1); }
  private set(p: Act, s: number) { if (p !== this.act || s) { this.act = p; this.left = s; this.anim.pose_(DOG[p]); } }
  private gait() { const v = this.S.speed; this.anim.pose_(v > 1.9 ? DOG.run : DOG.look); this.act = 'look'; }
  bark() { this.c.voice(this, 'dog.bark', .9, this.sp.id === 'terrier' || this.sp.id === 'corgi' ? 1.35 : 1); this.joy = 1.2; }
  /** The player's hand on its head. */
  pet() { this.joy = 4; this.greeted++; if (this.stray === 'waiting') this.stray = 'following'; this.set(this.sp.id === 'retriever' || this.rnd() < .5 ? 'sit' : 'happy', 3.5); this.stop(); }
  live(dt: number) {
    const { c, S, rnd } = this, me = c.g.player.char; this.t += dt; this.left -= dt; this.listen(dt, .5); this.joy = Math.max(0, this.joy - dt); this.barkT -= dt;
    const dx = me ? me.pos.x - S.x : 99, dz = me ? me.pos.z - S.z : 99, dm = me && !me.vehicle ? Math.hypot(dx, dz) : 99, calm = me ? Math.hypot(me.vel.x, me.vel.z) < 2.4 : true, face = Math.atan2(dz, dx); let wag = this.joy > 0 ? .5 : 0, yaw = 0;
    if (this.stray) wag = Math.max(wag, this.strayed(dt, dm, dx, dz)); else if (this.owner) wag = Math.max(wag, this.walkies(dt, dm, calm, dx, dz));
    if (dm < 5 && this.act !== 'sniff') { yaw = clamp(angle(face - this.h), -1.3, 1.3); if (dm < 3) wag = Math.max(wag, .35 + (dm < 1.8 ? .15 : 0)); }
    if (this.joy > 0 && this.act !== 'sit' && this.act !== 'lie' && S.speed < .3) this.anim.pose_(DOG.happy); this.look += (yaw - this.look) * (1 - Math.exp(-dt * 6)); this.anim.wag += (wag - this.anim.wag) * (1 - Math.exp(-dt * 5)); this.anim.wagRate = this.joy > 0 ? 1.35 : 1; const pant = S.speed > 2 || this.joy > 0 || c.g.env.tod > 12 && c.g.env.tod < 17; this.anim.extra({ yaw: this.look, jaw: pant && this.act !== 'sniff' ? .16 + Math.sin(this.t * 17) * .05 : 0, bend2: this.anim.wag > .3 ? Math.sin(this.t * 19.5) * .012 : 0, ...(this.act === 'sniff' ? { head: Math.sin(this.t * 21) * .05, yaw: Math.sin(this.t * 1.9) * .3 } : {}) }); this.anim.shake = this.act === 'shake' ? Math.min(1, this.left * 2) : 0;
    this.tell(dm); this.walk(dt, 6.5, 6, .12); this.face(this.h); this.slope(.9);
  }
  /** Beside the owner, on the lead. Returns how much it wags. */
  private walkies(dt: number, dm: number, calm: boolean, dx: number, dz: number): number {
    const { S, rnd } = this, o = this.owner!, sp = Math.hypot(o.vel.x, o.vel.z), oh = sp > .3 ? Math.atan2(o.vel.z, o.vel.x) : o.heading, cx = Math.cos(oh), cz = Math.sin(oh), dO = Math.hypot(o.pos.x - S.x, o.pos.z - S.z); this.pull = dO; let wag = .08;
    if (dO > 14) { this.put(o.pos.x - cx * .8, o.pos.y, o.pos.z - cz * .8, oh); return 0; } this.restless -= dt; const greet = dm < 3 && calm;
    if (sp < .25) { this.sit += dt; } else this.sit = 0;
    // say hello as far as the lead allows
    if (greet && dm > .95 && this.act !== 'sit') { const k = Math.min(1, (LEAD - .25) / Math.max(.01, Math.hypot(S.x + dx - o.pos.x, S.z + dz - o.pos.z))), tx = o.pos.x + (S.x + dx - o.pos.x) * k, tz = o.pos.z + (S.z + dz - o.pos.z) * k; if (sp < .6 && Math.hypot(tx - S.x, tz - S.z) > .35) { this.to(tx - dx / dm * .5, tz - dz / dm * .5, 1.1); this.gait(); return .5; } }
    if (this.act === 'sniff' && this.left > 0 && dO < LEAD + .1) { return .12; }
    const bx = o.pos.x + cx * .25 - cz * .52 * this.side, bz = o.pos.z + cz * .25 + cx * .52 * this.side, d = Math.hypot(bx - S.x, bz - S.z);
    if (sp > .25 || d > .9) { // keep up; stop for a good smell now and then
      if (this.restless < 0 && dO < 1.1 && sp < 2) { this.restless = 7 + rnd() * 18; this.stop(); this.set('sniff', .9 + rnd() * 1.5); return .15; } const ahead = sp * .35, want = clamp(sp + (d - .1) * 1.6 * Math.sign((bx - S.x) * cx + (bz - S.z) * cz || 1), .4, 7.5); this.to(bx + cx * ahead, bz + cz * ahead, d > LEAD ? Math.max(want, sp * 1.35 + 1) : want); this.goal.v = Math.max(sp * .8, want); this.gait(); return .1; }
    this.stop(); if (this.sit > 1.6 && this.left < 0) { const u = rnd(); if (u < .5) this.set('sit', 4 + rnd() * 9); else if (u < .72) this.set('sniff', 1 + rnd() * 2); else if (u < .8) this.set('shake', .9); else if (this.sit > 14 && u < .95) this.set('lie', 8 + rnd() * 20); else this.set('look', 2 + rnd() * 3); } else if (this.left < 0 && this.act === 'sniff') this.set('look', 1); return wag;
  }
  /** On its own. Waits, watches, and comes along once it trusts you. */
  private strayed(dt: number, dm: number, dx: number, dz: number): number {
    const { c, S, rnd } = this, me = c.g.player.char, car = c.g.player.vehicle; if (this.stray === 'home') { const p = this.place!; if (Math.hypot(p.x - S.x, p.z - S.z) > 1) { this.to(p.x, p.z, 4.5); this.gait(); } else { this.stop(); if (this.left < 0) this.set(rnd() < .6 ? 'happy' : 'sit', 3 + rnd() * 4); } return .55; }
    if (this.stray === 'waiting') { this.stop(); this.trust = 0; if (dm < 9 && this.act !== 'sit' && this.left < 0) this.set('sit', 6); else if (this.left < 0) { const u = rnd(); this.set(u < .4 ? 'sit' : u < .65 ? 'lie' : u < .8 ? 'sniff' : 'look', 4 + rnd() * 7); } if (this.barkT < 0) { this.barkT = 9 + rnd() * 16; if (dm < 60) c.voice(this, 'dog.bark', .7, 1.2); } if (dm < 14 && Math.abs(angle(Math.atan2(dz, dx) - this.h)) > .9 && dm > 2.5) { this.h += clamp(angle(Math.atan2(dz, dx) - this.h), -2.5 * dt, 2.5 * dt); } return dm < 8 ? .45 : 0; }
    // following: straight if the way is clear, else along the player's own steps
    const px = car ? car.pos.x : me.pos.x, pz = car ? car.pos.z : me.pos.z, d = Math.hypot(px - S.x, pz - S.z), T = this.trail, n = T.length; if (!n || Math.hypot(px - T[n - 2], pz - T[n - 1]) > .8) { T.push(px, pz); if (n > 160) T.splice(0, 2); }
    if (d > 45) { this.stray = 'waiting'; this.trail.length = 0; this.stop(); this.bark(); return 0; } this.trust += dt; const near = car ? 3.6 : 1.5; if (d < near) { this.stop(); T.length = 0; this.bored += dt; if (this.left < 0) { if (this.bored > 2.5) this.set(rnd() < .55 ? 'sit' : rnd() < .5 ? 'bow' : 'look', 2.5 + rnd() * 4); else this.set('look', .5); } return .4; }
    this.bored = 0; if (this.act === 'sit' && this.left > 1.2) this.left = .3; let gx = px, gz = pz; if (T.length > 4 && ((c.g.time.frame + this.id) % 12 === 0)) this.clear = c.land.path(S.x, S.z, px, pz, false); if (this.clear === false) { while (T.length > 2 && Math.hypot(T[0] - S.x, T[1] - S.z) < .9) T.splice(0, 2); gx = T[0]; gz = T[1]; } const l = Math.hypot(gx - S.x, gz - S.z) || 1, back = this.clear === false ? 0 : near * .7; this.to(gx - (gx - S.x) / l * back, gz - (gz - S.z) / l * back, clamp(1 + (d - near) * 1.15, 1.2, 8.6)); this.gait(); return .25;
  }
  /** What the owner may know about the dog: read by src/ai/peds/social.ts, which makes people wait and look down. */
  private tell(dm: number) { const o = this.owner; if (!o) return; const d = (o.data.dog ??= { x: 0, z: 0, side: 1, sniff: false, greet: false, lead: LEAD }); d.x = this.S.x; d.z = this.S.z; d.side = this.side; d.sniff = this.act === 'sniff' && this.left > 0; d.greet = this.joy > 1.2 && dm < 2.6; }
  leave() { if (this.owner) delete this.owner.data.dog; this.owner = null; }
}
/** Gives some of the people who walk by a dog. The same person has the same dog on every machine, because the choice hangs on the shared id. */
export class Walkers {
  readonly dogs = new Map<Character, Dog>(); private t = 0; private group: Group; most = 4; share = .11;
  constructor(private c: Ctx, private born: (d: Critter) => void, private bye: (d: Critter) => void) { this.group = { id: 'dogs', sp: SPECIES.retriever, x: 0, z: 0, r: 0, members: [], seed: 1, next: 0, mode: 0, data: {} }; }
  update(dt: number) {
    const { c } = this, g = c.g, f = g.focus; for (const [o, d] of this.dogs) if (!g.characters.all.has(o) || o.vehicle || Math.hypot(o.pos.x - f.x, o.pos.z - f.z) > 120) { this.dogs.delete(o); this.bye(d); }
    if ((this.t -= dt) > 0) return; this.t = .4; if (this.dogs.size >= this.most) return; const hours = SPECIES.retriever.hours(g.env.tod) * (1 - .6 * g.env.wet);
    for (const o of g.characters.all) { if (o.kind !== 'ped' || o.vehicle || o.down || this.dogs.has(o)) continue; const h = hash('dog' + (o.netId || o.id)) / 4294967296; if (h > this.share * hours) continue; const d = Math.hypot(o.pos.x - f.x, o.pos.z - f.z); if (d > 95 || (d < 34 && g.time.now > 12)) continue; const seed = hash('breed' + (o.netId || o.id)), id = BREEDS[seed % BREEDS.length], dog = new Dog(c, SPECIES[id], this.group, seed); dog.owner = o; dog.put(o.pos.x - Math.cos(o.heading) * .6, o.pos.y, o.pos.z - Math.sin(o.heading) * .6, o.heading); dog.begin(); this.dogs.set(o, dog); this.born(dog); if (this.dogs.size >= this.most) return; }
  }
  /** Where the lead is held and where it is clipped on. False when there is none to draw. */
  ends(o: Character, d: Dog, a: THREE.Vector3, _b: THREE.Vector3): boolean { const h = o.bone(d.side > 0 ? 'handR' : 'handL'); if (!h) return false; h.updateWorldMatrix(true, false); a.setFromMatrixPosition(h.matrixWorld); if (Math.hypot(a.x - o.pos.x, a.z - o.pos.z) > 1.6) return false; return true; }
}
export function lost(c: Ctx, o: { x: number; z: number; name?: string; breed?: string }, born: (d: Critter) => void, bye: (d: Critter) => void): { api: LostDog; dog: Dog } {
  const id = o.breed && SPECIES[o.breed] ? o.breed : BREEDS[hash(`${o.x}${o.z}`) % BREEDS.length], g: Group = { id: 'lost', sp: SPECIES[id], x: o.x, z: o.z, r: 3, members: [], seed: 7, next: 0, mode: 0, data: {} }, d = new Dog(c, SPECIES[id], g, hash(`lost${o.x},${o.z}`)); if (o.name) d.name = o.name; d.tag = 'lost'; d.stray = 'waiting'; d.put(o.x, c.land.foot(o.x, o.z, c.g.map.height(o.x, o.z)), o.z, rng(hash(`${o.x}`))() * TAU); d.begin(); g.members.push(d); born(d);
  return { dog: d, api: { name: d.name, breed: d.sp.name, get pos() { return new THREE.Vector3(d.S.x, d.y, d.S.z); }, get state() { return d.stray ?? 'waiting'; }, get trust() { return d.trust; }, follow() { d.stray = 'following'; d.joy = 2; }, stay() { d.stray = 'waiting'; }, home(p) { d.place = { x: p.x, z: p.z }; d.stray = 'home'; d.joy = 3; }, bark() { d.bark(); }, remove() { bye(d); } } };
}
