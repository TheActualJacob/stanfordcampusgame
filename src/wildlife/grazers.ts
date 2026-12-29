/**
 * Animals of the hills: deer and cattle that graze in company, hares that sit tight and then bolt, the coyote and the bobcat on their rounds.
 * Where they are follows from the number of the animal and the shared clock. When something frightens a herd it moves its home, and that is
 * told to the other players, so everybody finds it in the new place.
 */
import { Critter, angle, clamp, quadOf, TAU, type Ctx, type Group } from './critter';
import type { Posture, QuadAnim } from './quad'; import * as POSTURES from './postures'; import type { Species } from './species';
const o2 = { x: 0, z: 0 }, h1 = (a: number, b: number, c = 0) => { let h = Math.imul(a ^ 0x5bd1e995, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c + 11, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const setOf = (sp: Species) => (POSTURES as unknown as Record<string, Record<string, Posture>>)[sp.postures!];
/** A herd moved its home; index.ts sends it to the others. */ export const moved: { tell: (g: Group) => void } = { tell: () => {} };
export class Grazer extends Critter {
  declare readonly anim: QuadAnim; private act = ''; private left = 0; private slot = -1; private n: number; private yaw = 0; private look = 0; private pos: Record<string, Posture>; private still = 0;
  constructor(c: Ctx, sp: Species, g: Group, seed: number) { super(c, sp, g, seed, quadOf(c, sp)); this.n = g.members.length; this.pos = setOf(sp); }
  private get now() { return this.c.g.net.now(); }
  /** Where this one stands during a slot of time. The herd drifts, everybody keeps their place in it. */
  private place(k: number, o: { x: number; z: number }) { const g = this.group, s = g.seed, D = this.sp.drift ?? 14, a = h1(s, k >> 2) * TAU, d = Math.sqrt(h1(s, k >> 2, 1)) * g.r, b = this.n * 2.4 + h1(s, k, this.n) * 1.6, e = 1.6 + Math.sqrt(this.n) * D * .28 + h1(s, k, this.n + 50) * D * .25; o.x = g.x + Math.cos(a) * d + Math.cos(b) * e; o.z = g.z + Math.sin(a) * d + Math.sin(b) * e; return o; }
  private get period() { return this.sp.slot ?? 26; }
  begin() {
    const { c, group: g } = this, k = Math.floor(this.now / this.period), p = this.place(k, o2); let { x, z } = p; for (let i = 0; i < 8 && !c.land.free(x, z, 1); i++) { x = g.x + (this.rnd() - .5) * 12; z = g.z + (this.rnd() - .5) * 12; } if (!c.land.free(x, z, 1)) { this.gone = true; return; }
    this.slot = k; this.put(x, c.g.map.height(x, z), z, h1(this.seed, k) * TAU); this.state = 'graze'; this.set(this.rnd() < .7 ? 'graze' : 'stand', 2 + this.rnd() * 9);
  }
  private set(p: string, s: number) { this.act = p; this.left = s; this.anim.pose_(this.pos[p] ?? {}); this.anim.chew = 0; }
  /** Away in the clearest direction near (dx, dz). */
  bolt(dx: number, dz: number, far: number) {
    const { c, S } = this, a0 = Math.atan2(dz, dx); let best = -1, bx = S.x + dx * far, bz = S.z + dz * far; for (let i = 0; i < 9; i++) { const a = a0 + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * .33, x = S.x + Math.cos(a) * far, z = S.z + Math.sin(a) * far; if (!c.land.free(x, z, 2)) continue; const s = (c.land.path(S.x, S.z, x, z) ? 1 : .2) * (1.6 - i * .1); if (s > best) { best = s; bx = x; bz = z; } }
    this.state = 'flee'; this.to(bx, bz, this.sp.run! * (.92 + this.rnd() * .16)); this.anim.force = this.sp.stot && this.rnd() < .35 ? 'pronk' : null; this.left = 9; this.still = .12 + this.rnd() * .2; this.anim.pose_(this.pos.run);
  }
  live(dt: number) {
    const { c, S, sp, group: g } = this; this.t += dt; const lv = this.listen(dt), T = this.alarm.t; this.left -= dt; let yaw = 0;
    if (lv >= 1 && this.state !== 'flee') {
      const a = this.away(o2), dx = a.x, dz = a.z, far = sp.far ?? 60, nx = clamp(S.x + dx * far, -2500, 2400), nz = clamp(S.z + dz * far, -2480, 2420); if (sp.id === 'deer' && this.rnd() < .6) c.voice(this, 'deer.snort', .8); if (c.land.free(nx, nz, 3)) { g.x = nx; g.z = nz; moved.tell(g); }
      for (const m of g.members as Grazer[]) if (m.state !== 'flee') { m.bolt(dx + (m.rnd() - .5) * .25, dz + (m.rnd() - .5) * .25, far * (.85 + m.rnd() * .3)); if (m !== this) m.still += .1 + Math.hypot(m.S.x - S.x, m.S.z - S.z) * .02; }
    } else if (this.state === 'flee') {
      if (lv > .9 && this.left < 7.5 && T.kind !== 'noise') { const a = this.away(o2); this.bolt(a.x, a.z, sp.far ?? 60); this.still = 0; } this.still -= dt; this.goal.v = this.still > 0 ? .1 : sp.run!; if (!this.goal.on || this.left < 0) { this.stop(); this.state = 'graze'; this.anim.force = null; this.slot = Math.floor(this.now / this.period) + 1; this.set('alert', 4 + this.rnd() * 5); }
    } else if (lv > .5) { // freeze and stare
      if (this.act !== 'alert') { this.stop(); this.set('alert', 2.5 + this.rnd() * 3); } if (T) { yaw = angle(Math.atan2(T.z - S.z, T.x - S.x) - this.h); if (Math.abs(yaw) > 1.5 && S.speed < .1) this.h += clamp(yaw, -1.2 * dt, 1.2 * dt); yaw = clamp(yaw, -1.4, 1.4); if (this.left < .1) this.left = 1; }
    } else {
      const k = Math.floor((this.now + this.n * 3.7) / this.period); if (k !== this.slot) { this.slot = k; const p = this.place(k, o2); if (c.land.free(p.x, p.z, 1.5) && c.land.path(S.x, S.z, p.x, p.z)) { const d = Math.hypot(p.x - S.x, p.z - S.z), far = d > 60; this.to(p.x, p.z, far ? sp.trot ?? 3 : (sp.pace ?? .8) * (.9 + this.rnd() * .2)); this.set(far ? 'run' : 'walk', 90); } }
      else if (!this.goal.on && this.left < 0) { const u = this.rnd(), noon = c.g.env.tod > 11 && c.g.env.tod < 15.5 && this.pos.lie; if (noon && u < .4) this.set('lie', 20 + this.rnd() * 40); else if (u < .72) this.set('graze', 4 + this.rnd() * 12); else if (u < .8 && this.pos.groom) this.set('groom', 2 + this.rnd() * 3); else { this.set('stand', 2 + this.rnd() * 5); this.yaw = (this.rnd() - .5) * 1.6; } } if (this.act === 'stand' || this.act === 'lie') { yaw = this.yaw; this.anim.chew = .8; }
    }
    this.look += (yaw - this.look) * (1 - Math.exp(-dt * (lv > .5 ? 9 : 3))); const run = this.state === 'flee', graze = this.act === 'graze' && !this.goal.on; if (graze) this.anim.chew = .5; this.anim.extra({ yaw: this.look + (graze ? Math.sin(this.t * .55 + this.id) * .22 : 0), neck: graze ? Math.max(0, Math.sin(this.t * 1.7)) * .05 : 0, earY: Math.sin(this.t * 1.1 + this.id * 2) > .75 ? .5 : 0, tyaw: Math.sin(this.t * .7 + this.id) > .8 ? Math.sin(this.t * 13) * .5 : 0, ...(run && sp.stot ? { t1: 1.5 } : {}) });
    this.walk(dt, run ? 2.6 : 1.6, run ? sp.kick ?? 9 : 1.6, run ? 2 : .3); if (!this.goal.on && (this.act === 'walk' || (this.act === 'run' && !run))) this.set('graze', 3 + this.rnd() * 5); this.face(this.h); this.slope(.92);
  }
}
/** Sits low until the last moment, then goes off like a spring and turns twice before it stops. */
export class Hare extends Critter {
  declare readonly anim: QuadAnim; private act = 'loaf'; private left = 0; private zig = 0; private turns = 0; private dir = 0; private pos: Record<string, Posture>;
  constructor(c: Ctx, sp: Species, g: Group, seed: number) { super(c, sp, g, seed, quadOf(c, sp)); this.pos = setOf(sp); }
  begin() { const g = this.group; for (let i = 0; i < 9; i++) { const a = this.rnd() * TAU, r = this.rnd() * g.r, x = g.x + Math.cos(a) * r, z = g.z + Math.sin(a) * r; if (this.c.land.free(x, z, 1.5)) { this.put(x, this.c.g.map.height(x, z), z, this.rnd() * TAU); this.state = 'ground'; this.set('loaf', 4 + this.rnd() * 10); return; } } this.gone = true; }
  private set(p: string, s: number) { this.act = p; this.left = s; this.anim.pose_(this.pos[p]); }
  live(dt: number) {
    const { c, S, rnd, sp } = this; this.t += dt; const lv = this.listen(dt); this.left -= dt;
    if (lv >= 1 && this.state !== 'flee') { const a = this.away(o2); this.state = 'flee'; this.dir = Math.atan2(a.z, a.x) + (rnd() - .5) * .5; this.turns = 4 + Math.floor(rnd() * 3); this.zig = 0; this.set('run', 9); }
    if (this.state === 'flee') { if ((this.zig -= dt) < 0) { this.turns--; this.zig = .7 + rnd() * .7; if (lv > .8) { const a = this.away(o2); this.dir = Math.atan2(a.z, a.x); } const s = this.turns & 1 ? 1 : -1; let d = this.dir + s * (.35 + rnd() * .35); for (let i = 0; i < 6 && !c.land.free(S.x + Math.cos(d) * 9, S.z + Math.sin(d) * 9, 1); i++) d += s * .6; this.to(S.x + Math.cos(d) * 22, S.z + Math.sin(d) * 22, sp.run!); if (this.turns < 0 && lv < .5) { this.state = 'ground'; this.stop(); this.set('tall', 2 + rnd() * 3); } } }
    else if (lv > .55) { if (this.act !== 'alert') { this.stop(); this.set('alert', 3); } if (this.left < 0) this.left = 1; }
    else if (this.left < 0 && !this.goal.on) { const u = rnd(), g = this.group; if (u < .4) this.set('graze', 3 + rnd() * 6); else if (u < .55) this.set('tall', 1.5 + rnd() * 2.5); else if (u < .72) this.set('loaf', 5 + rnd() * 12); else if (u < .8) this.set('groom', 2 + rnd() * 2); else { const far = Math.hypot(S.x - g.x, S.z - g.z) > g.r, a = far ? Math.atan2(g.z - S.z, g.x - S.x) : this.h + (rnd() - .5) * 2, d = .8 + rnd() * 3, x = S.x + Math.cos(a) * d, z = S.z + Math.sin(a) * d; if (c.land.free(x, z, 1)) { this.to(x, z, 1.1); this.set('hop', 5); } } }
    else if (this.act === 'hop' && !this.goal.on) this.set('graze', 2 + rnd() * 5);
    this.anim.extra({ yaw: this.act === 'tall' || this.act === 'alert' ? Math.sin(this.t * .9 + this.id) * .4 : 0, earY: Math.sin(this.t * 1.3 + this.id) * .25, head: this.act === 'groom' ? Math.sin(this.t * 15) * .12 : 0 }); this.anim.chew = this.act === 'graze' || this.act === 'loaf' ? 1 : 0; const run = this.state === 'flee'; this.walk(dt, run ? 7 : 6, run ? 22 : 7, .2); this.face(this.h); this.slope(.9);
  }
}
/** On a round of its own: trots from place to place, stops, listens, goes on. Slips away from anybody long before they are close. */
export class Roamer extends Critter {
  declare readonly anim: QuadAnim; private act = 'stand'; private pos: Record<string, Posture>; private fled = 0; private look = 0; private legs: { x: number; z: number; t0: number; walk: number }[] = []; private total = 1; private next = { x: 0, z: 0 };
  constructor(c: Ctx, sp: Species, g: Group, seed: number) {
    super(c, sp, g, seed, quadOf(c, sp)); this.pos = setOf(sp); const n = 9, p: [number, number][] = []; let t = 0;
    for (let i = 0; i < n; i++) { const a = i / n * TAU + h1(g.seed, i) * .5, r = g.r * (.45 + .55 * h1(g.seed, i, 1)); let x = g.x + Math.cos(a) * r, z = g.z + Math.sin(a) * r; for (let k = 0; k < 6 && !c.land.free(x, z, 3); k++) { x += (g.x - x) * .25; z += (g.z - z) * .25; } p.push([x, z]); }
    for (let i = 0; i < n; i++) { const [x, z] = p[i], [x2, z2] = p[(i + 1) % n], w = Math.hypot(x2 - x, z2 - z) / sp.pace!; this.legs.push({ x, z, t0: t, walk: w }); t += w + 6 + 10 * h1(g.seed, i, 2); } this.total = t;
  }
  /** Where the round is at a moment; true while it is under way. */
  private roundAt(t: number, o: { x: number; z: number }): boolean { t %= this.total; let i = this.legs.length - 1; while (i > 0 && this.legs[i].t0 > t) i--; const a = this.legs[i], b = this.legs[(i + 1) % this.legs.length], u = Math.min(1, (t - a.t0) / a.walk); o.x = a.x + (b.x - a.x) * u; o.z = a.z + (b.z - a.z) * u; return u < 1; }
  private get clock() { return this.c.g.net.now() + this.seed % 500; }
  begin() { this.roundAt(this.clock, o2); this.put(o2.x, this.c.g.map.height(o2.x, o2.z), o2.z, 0); this.state = 'round'; }
  private set(p: string) { if (this.act !== p) { this.act = p; this.anim.pose_(this.pos[p] ?? this.pos.run); } }
  live(dt: number) {
    const { c, S, sp, next } = this, now = this.clock; this.t += dt; const lv = this.listen(dt); this.fled -= dt; let yaw = 0;
    if (lv >= 1 && this.fled < 4) { const a = this.away(o2), d = 34; let x = S.x + a.x * d, z = S.z + a.z * d; if (!c.land.free(x, z, 1)) { x = S.x + a.z * d; z = S.z - a.x * d; } this.fled = 8; this.to(x, z, sp.run!); this.state = 'flee'; this.set('run'); }
    if (this.fled > 0) { if (!this.goal.on) { this.set('look'); const T = this.alarm.t; if (T) yaw = clamp(angle(Math.atan2(T.z - S.z, T.x - S.x) - this.h), -1.4, 1.4); } }
    else { this.state = 'round'; const go = this.roundAt(now, o2), d = Math.hypot(o2.x - S.x, o2.z - S.z); if (go || d > 2) { this.roundAt(now + .9, next); this.to(next.x, next.z, d > 6 ? Math.min(sp.run!, sp.pace! * 2.2) : sp.pace! * (1 + clamp(d - 1.5, -.3, .6) * .3)); this.set(this.pos.go ? 'go' : 'run'); } else { this.stop(); this.set(['sniff', 'look', 'stand'][Math.floor(now / 3.1) % 3]); yaw = Math.sin(now * .8) * .7; } }
    this.look += (yaw - this.look) * (1 - Math.exp(-dt * 4)); this.anim.extra({ yaw: this.look, earY: Math.sin(this.t * 1.4) * .2 }); this.walk(dt, this.fled > 0 ? 4 : 2.6, this.fled > 0 ? 9 : 3, .4); this.face(this.h); this.slope(.92);
  }
}
