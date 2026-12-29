/** Birds of lawns, plazas, trees and roofs: they feed on the ground, sit about, talk, and leave together when something comes. */
import { Critter, angle, birdOf, clamp, type Ctx, type Group, TAU } from './critter';
import type { BirdAnim } from './bird'; import { Flight } from './flight'; import type { Perch } from './land'; import { BIRD } from './postures'; import type { Species } from './species';
export interface Nest { perches: Perch[]; /** open ground to feed on */ spots: [number, number][]; /** what is needed to find the rest of the perches once somebody moves in */ lazy?: { x: number; z: number; tall: string[]; seed: number }; done?: boolean; flowers?: [number, number][] }
const o2 = { x: 0, z: 0 };
export class Bird extends Critter {
  declare readonly anim: BirdAnim; readonly fly: Flight; perch: Perch | null = null; private act = 'look'; private left = 0; private yaw = 0; private tick = 0; private stay = 0; private turnTo: number | null = null; pecks = 0; private bumped = 0;
  constructor(c: Ctx, sp: Species, g: Group, seed: number) { super(c, sp, g, seed, birdOf(c, sp)); this.fly = new Flight(sp.flight!, this.anim as BirdAnim, sp.aloft as Record<string, number>); this.stay = 6 + this.rnd() * 40; this.tick = this.rnd() * 20; }
  get nest(): Nest { return this.group.data; }
  private stand(p: keyof typeof BIRD, extra: Record<string, number> = {}) { const b: Record<string, number> = { ...BIRD[p] }, s = this.sp.stance as Record<string, number> | undefined; if (s) for (const k in s) b[k] = (b[k] ?? 0) + s[k] * (p === 'peck' && k === 'pitch' ? .35 : 1); for (const k in extra) b[k] = (b[k] ?? 0) + extra[k]; this.anim.pose_(b); }
  /** Put somewhere at the start: on a perch if it likes them. */
  begin() { const p = this.pickPerch(), w = this.sp.ground ?? .6, s = this.pickSpot(); if (p && (this.rnd() > w || !s)) { this.sit(p); this.state = 'perch'; } else if (s) { this.put(s[0], this.c.land.foot(s[0], s[1], this.c.g.map.height(s[0], s[1])), s[1], this.rnd() * TAU); this.state = 'ground'; } else { this.gone = true; return; } this.stand('stand'); }
  private sit(p: Perch) { this.free(); this.perch = p; this.c.land.taken.add(p.key); this.put(p.x, p.y, p.z, this.across(p)); }
  /** Birds sit across a wire or branch and look out from a ledge. */
  private across(p: Perch) { return p.along === null ? this.rnd() * TAU : p.along + (this.rnd() < .5 ? 1 : -1) * Math.PI / 2 + (this.rnd() - .5) * .3; }
  private free() { if (this.perch) { this.c.land.taken.delete(this.perch.key); this.perch = null; } }
  leave() { this.free(); }
  /** Ground it will walk on: open land, or the shallows for a wader. */
  private okay(x: number, z: number, road = .8) { if (!this.sp.wades) return this.c.land.free(x, z, road); const w = this.c.g.ground.waterAt(x, z); return w ? w.depth < .42 && w.depth > .03 : this.c.land.free(x, z, 1) && Math.hypot(x - this.group.x, z - this.group.z) < this.group.r; }
  private safe(x: number, z: number, k = 1.6) { return this.c.senses.worst(x, this.c.g.map.height(x, z), z, this.sp.near * k, this.sp.room ?? 2).level < .75; }
  private pickPerch(far = 0): Perch | null { const N = this.nest.perches, like = this.sp.perch!; let best: Perch | null = null, bs = 0; for (let i = 0; i < 9; i++) { const p = N[Math.floor(this.rnd() * N.length)]; if (!p || this.c.land.taken.has(p.key)) continue; const w = like[p.kind as keyof typeof like] ?? 0; if (!w || (far && Math.hypot(p.x - this.S.x, p.z - this.S.z) < far) || !this.safe(p.x, p.z, p.y - this.c.g.map.height(p.x, p.z) > 5 ? .3 : 1)) continue; const s = w * (.4 + this.rnd()); if (s > bs) { bs = s; best = p; } } return best; }
  private pickSpot(): [number, number] | null { const g = this.group, A = this.nest.spots; for (let i = 0; i < 7; i++) { if (!A.length) return null; const near = this.sp.flock ? g : null, s = A[Math.floor(this.rnd() * A.length)]; let x = s[0], z = s[1]; if (near) { const a = this.rnd() * TAU, r = Math.sqrt(this.rnd()) * g.r; x = g.x + Math.cos(a) * r; z = g.z + Math.sin(a) * r; } if (this.okay(x, z) && this.safe(x, z)) return [x, z]; } return null; }
  /** Up and away. `wait` spreads a flock's departure over a moment. */
  off(wait: number, dx: number, dz: number, scared: boolean) {
    if (this.state === 'fly') return; this.stop(); this.free(); this.state = 'fly'; const f = this.fly, S = this.S, g = this.group; f.start(S, wait, dx, dz); f.way = []; f.to = null; f.hurry = scared ? 1.12 : 1; if (scared && this.rnd() < .5) this.c.voice(this, this.sp.call ?? '', .7);
    if (scared && this.sp.flock) { // round once or twice together, then down again or up onto something
      const a0 = Math.atan2(dz, dx), R = 13 + (g.seed % 9), n = 3 + (g.seed % 3), dir = g.data.turn ?? 1, H = this.up(S.x, S.z, g.x, g.z) + 8 + (g.seed % 5); for (let i = 0; i < n; i++) { const a = a0 + dir * i * 1.35; f.way.push([g.x + dx * 14 + Math.cos(a) * R + (this.rnd() - .5) * 4.5, H + (this.rnd() - .5) * 2.6 - (i ? 0 : 3), g.z + dz * 14 + Math.sin(a) * R + (this.rnd() - .5) * 4.5]); }
    } else if (scared) f.way.push([S.x + dx * 11, S.y + 4 + this.rnd() * 3, S.z + dz * 11]);
    f.done = () => this.down(scared);
    if (!f.way.length) this.down(scared);
  }
  private up(ax: number, az: number, bx: number, bz: number) { return Math.max(this.c.land.over(ax, az, bx, bz), this.c.g.map.height(ax, az)); }
  /** Chooses where to come down. Called on the way; if nothing is safe it circles on. */
  private down(scared: boolean) {
    const f = this.fly; if (!f.on || f.to) return; let p = this.rnd() < (scared ? .75 : 1 - (this.sp.ground ?? .6)) ? this.pickPerch(scared ? 9 : 0) : null; const s = p ? null : this.pickSpot(); if (!p && !s) p = this.pickPerch(); let x: number, y: number, z: number, h: number | null = null;
    if (p) { this.perch = p; this.c.land.taken.add(p.key); x = p.x; y = p.y; z = p.z; const a = this.across(p); h = p.along === null ? null : Math.cos(a - Math.atan2(z - f.z, x - f.x)) > 0 ? a : a + Math.PI; } else if (s) { [x, z] = s; y = this.c.land.foot(x, z, this.c.g.map.height(x, z)); } else { const a = this.rnd() * TAU; f.way.push([f.x + Math.cos(a) * 25, this.up(f.x, f.z, f.x + Math.cos(a) * 25, f.z + Math.sin(a) * 25) + 10, f.z + Math.sin(a) * 25]); return; }
    const top = this.up(f.x, f.z, x, z), d = Math.hypot(x - f.x, z - f.z); if (d > 14 && top > Math.min(f.y, y) - .5) f.way.push([(f.x * .35 + x * .65), Math.max(top + 1.2, y + 1.5), (f.z * .35 + z * .65)]); f.to = { x, y, z, h };
  }
  live(dt: number) {
    const { c, S, sp, group: g } = this; this.t += dt; const lv = this.listen(dt);
    if (this.state === 'fly') { const f = this.fly, gy = c.g.map.height(f.x || S.x, f.z || S.z); f.update(dt, S, gy); if (f.on && f.to && f.stage === 1 && !this.perch && !this.safe(f.to.x, f.to.z, 1.2)) { f.to = null; } if (!f.on) { this.h = f.heading; this.state = this.perch ? 'perch' : 'ground'; this.act = 'look'; this.left = .5 + this.rnd(); this.stay = this.perch ? 10 + this.rnd() * 45 : 25 + this.rnd() * 50; this.stand('alert'); this.floorY = S.y; } return; }
    // something is coming
    const high = this.perch && S.y - c.g.map.height(S.x, S.z) > 4; if (lv >= 1 && !(high && this.alarm.t.kind !== 'noise')) { const a = this.away(o2), dx = a.x, dz = a.z;
      if (sp.runs && this.state === 'ground' && this.alarm.t.kind === 'foot' && lv < 1.9) { for (const m of g.members as Bird[]) if (m.state === 'ground' && (m === this || !m.goal.on || m.goal.v < 2)) { const q = 9 + m.rnd() * 6, x = m.S.x + (dx + (m.rnd() - .5) * .5) * q, z = m.S.z + (dz + (m.rnd() - .5) * .5) * q; if (c.land.free(x, z)) { m.act = 'walk'; m.left = 5; m.to(x, z, sp.runs * (.85 + m.rnd() * .3)); m.stand('stand', { n1: -.25, n2: -.2, pitch: -.06 }); } } g.x += dx * 6; g.z += dz * 6; return; }
      this.off(this.rnd() * .06, dx, dz, true); if (sp.flock) for (const m of g.members as Bird[]) if (m !== this && m.state === 'ground' || (m !== this && m.state === 'perch' && this.rnd() < .4)) { const d = Math.hypot(m.S.x - S.x, m.S.z - S.z); m.off(.05 + d * .045 + m.rnd() * .22, dx + (m.rnd() - .5) * .5, dz + (m.rnd() - .5) * .5, true); } return; }
    if (this.pressed && this.state === 'ground') { const a = this.away(o2); this.off(0, a.x, a.z, true); return; }
    if ((this.stay -= dt) < 0 && lv < .6) { // time for a change
      this.stay = 20 + this.rnd() * 60; const sp2 = this.perch ? this.pickSpot() : null; if (sp.flock && g.next > c.now) { /* the flock is not ready */ } else if (this.rnd() < .7) { const a = this.rnd() * TAU; this.off(0, Math.cos(a), Math.sin(a), false); return; } void sp2;
    }
    this.left -= dt; const k = this.act, r = this.rnd;
    if (this.state === 'perch') {
      if (this.turnTo !== null) { const e = angle(this.turnTo - this.h); this.h += clamp(e, -7 * dt, 7 * dt); this.face(this.h); if (Math.abs(e) < .02) this.turnTo = null; } S.speed = 0;
      if (this.left < 0) { const u = r(); this.yaw = 0; if (u < .5) { this.act = 'look'; this.yaw = (r() - .5) * 2.2; this.left = .5 + r() * 2.2; this.stand(lv > .5 ? 'alert' : 'stand'); } else if (u < .66) { this.act = 'preen'; this.left = 2 + r() * 4; this.yaw = 0; } else if (u < .74) { this.act = 'rest'; this.left = 4 + r() * 8; this.stand('rest'); } else if (u < .84) { this.act = 'call'; this.left = 1.1; this.stand('call'); c.voice(this, sp.call ?? '', .8); } else if (u < .9) { this.act = 'look'; this.left = .6; if (this.perch!.along !== null) this.turnTo = this.h + Math.PI; else this.turnTo = this.h + (r() - .5) * 2.5; } else { this.act = 'look'; this.left = 1; this.anim.shake = 1; this.stand('stand', { puff: 1.5 }); } if (this.act !== 'preen' && this.anim.shake && u < .9) this.anim.shake = 0; this.anim.extra({ yaw: this.yaw }); }
      if (this.act === 'preen') this.preen(); if (this.act === 'call') this.anim.extra({ jaw: Math.max(0, Math.sin(this.t * 17)) * .25 - .25 }); if (this.perch!.kind === 'wire' || this.perch!.kind === 'top') { const w = c.g.env.uniforms.uWind.value, a = Math.min(.05, Math.hypot(w.x, w.z) * .006); this.anim.extra({ yaw: this.yaw, lean: Math.sin(this.t * 1.9 + this.id) * a * 3, tail: -Math.sin(this.t * 1.9 + this.id) * a * 5 }); } return;
    }
    // on the ground
    const calm = lv < .55, slow = sp.slow ?? 1; if (this.left < 0 || (k === 'walk' && !this.goal.on)) {
      this.anim.shake = 0; const u = r(); this.yaw = 0; if (k === 'walk' || k === 'peck' && this.pecks > 0) { if (sp.id === 'robin' && k === 'walk' && u < .7) { this.act = 'listen'; this.left = .7 + r() * 1.2; this.stand('alert', { roll: (r() < .5 ? 1 : -1) * .5 }); } else if (calm) { if (k !== 'peck') this.pecks = 1 + Math.floor(r() * (sp.pecks ?? 4)); this.pecks--; this.act = 'peck'; this.left = .3 + r() * .2; } else { this.act = 'look'; this.left = .5; this.stand('alert'); } }
      else if (k === 'listen') { this.act = 'peck'; this.pecks = 1 + Math.floor(r() * 2); this.left = .5; } else if (!calm || u < .22) { this.act = 'look'; this.yaw = (r() - .5) * 1.9; this.left = (.35 + r() * 1.4) * slow ** 1.6; this.stand(sp.wades ? 'stand' : 'alert'); } else if (u < .3) { this.act = 'preen'; this.left = 1.6 + r() * 2.5; } else if (u < .335) { this.act = 'call'; this.left = 1; this.stand('call'); c.voice(this, sp.call ?? '', .75); }
      else { const d = .25 + r() ** 1.6 * (sp.step ?? 2), back = Math.hypot(S.x - g.x, S.z - g.z) > g.r, a = back ? Math.atan2(g.z - S.z, g.x - S.x) + (r() - .5) : this.h + (r() - .5) * 2.6, x = S.x + Math.cos(a) * d, z = S.z + Math.sin(a) * d; if (this.okay(x, z, 1) && c.land.path(S.x, S.z, x, z, sp.wades)) { this.act = 'walk'; this.left = 6 * slow; this.to(x, z, (sp.pace ?? .35) * (.8 + r() * .5) * (calm ? 1 : 1.7)); this.stand('stand'); } else { this.act = 'look'; this.left = .4; this.h += r() - .5; if (++this.bumped > 6) { this.bumped = 0; this.stay = 0; } } }
      this.anim.extra({ yaw: this.yaw });
    }
    if (this.act === 'peck') { const f = this.left; if (f < .16) this.stand('look'); else this.stand('peck'); } else if (this.act === 'preen') this.preen();
    // edge away from somebody who comes too close
    if (lv > .62 && !this.goal.on && this.alarm.t.kind === 'foot') { const a = this.away(o2), x = S.x + a.x * .9, z = S.z + a.z * .9; if (this.okay(x, z, .3)) { this.act = 'walk'; this.left = 3; this.to(x, z, (sp.pace ?? .35) * 1.8); this.stand('alert'); } }
    const moving = this.goal.on || S.speed > .01; this.walk(dt, sp.flock ? 5 : 8, 5, .04); if (moving) this.face(this.h); else if (Math.abs(angle(Math.atan2(S.fz, S.fx) - this.h)) > .01) this.face(this.h);
  }
  protected lift(d: number) { this.S.y += d; if (this.state === 'fly') { this.fly.y = this.S.y; this.fly.vy = Math.max(this.fly.vy, 4); this.fly.hasten(); } }
  private preen() { const q = Math.sin(this.t * .9 + this.id) > 0 ? 1 : -1; this.stand('preen'); this.anim.extra({ yaw: BIRD.preen.yaw * (q - 1), head: Math.sin(this.t * 15) * .14, n3: Math.sin(this.t * 7.5) * .1 }); }
}
