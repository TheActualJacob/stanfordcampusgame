/** On the wing: hawks and vultures circling up in the thermals paragliders use, barn owls quartering a field, hummingbirds at flowers. */
import { Critter, birdOf, clamp, TAU, type Ctx, type Group } from './critter';
import type { BirdAnim } from './bird'; import { BIRD } from './postures'; import type { Species } from './species';
const h1 = (a: number, b: number) => { let h = Math.imul(a ^ 0x9e3779b9, 374761393) ^ Math.imul(b, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
interface Turn { x: number; z: number; r: number; d: number; a: number; lo: number; hi: number }
/** Circles and glides that depend on nothing but the number of the bird and the shared clock, so all players see it in the same place. */
export class Soarer extends Critter {
  declare readonly anim: BirdAnim; private p = [0, 0, 0]; private q = [0, 0, 0]; private roll = 0; private base: number; private cry = 20 + this.rnd() * 80; private low: boolean; private lifts: { x: number; z: number; r: number; top: number }[] = [];
  constructor(c: Ctx, sp: Species, g: Group, seed: number) { super(c, sp, g, seed, birdOf(c, sp)); this.base = c.g.map.height(g.x, g.z); this.low = sp.id === 'barnowl'; if (!this.low) this.lifts = c.g.gadgets.glider?.thermals(g.x, g.z, g.r + 160) ?? []; }
  begin() { this.state = 'soar'; this.live(0); this.anim.reset(); }
  /** The k-th place it circles at: a real thermal if there is one, inside the ring where gliders climb too. */
  private round(k: number): Turn {
    const s = this.seed, R = this.group.r, L = this.lifts, d = h1(s, 77) < .5 ? 1 : -1, lo = 34 + 26 * h1(s, k * 5 + 4), t = L.length ? L[Math.floor(h1(s, k * 5) * L.length)] : null; if (t) return { x: t.x, z: t.z, r: Math.min(38, t.r * (.42 + .25 * h1(s, k * 5 + 2))), d, a: h1(s, k * 5 + 3) * TAU, lo, hi: Math.max(lo + 15, t.top * (.4 + .35 * h1(s, k * 5 + 9))) };
    const a = h1(s, k * 5) * TAU, q = Math.sqrt(h1(s, k * 5 + 1)) * R; return { x: this.group.x + Math.cos(a) * q, z: this.group.z + Math.sin(a) * q, r: this.low ? 9 + 8 * h1(s, k * 5 + 2) : 19 + 17 * h1(s, k * 5 + 2), d, a: h1(s, k * 5 + 3) * TAU, lo, hi: 62 + 46 * h1(s, k * 5 + 9) };
  }
  /** Place at a moment: most of each period on a circle, the rest gliding across to the next. */
  private at(t: number, o: number[]) {
    const P = this.low ? 26 : 84, v = this.sp.flight!.speed, k = Math.floor(t / P), u = t - k * P, on = P * (this.low ? .5 : .7), A = this.round(k), w = A.d * v / A.r, m = this.c.g.map, H = (x: number, z: number, up: number) => (this.low ? m.height(x, z) + 2.4 + 1.1 * Math.sin(t * .37 + this.seed) : Math.max(this.base, m.height(x, z) + 14) + up);
    if (u < on) { const a = A.a + w * u, f = u / on; o[0] = A.x + Math.cos(a) * A.r; o[2] = A.z + Math.sin(a) * A.r; o[1] = H(this.low ? o[0] : A.x, this.low ? o[2] : A.z, A.lo + (A.hi - A.lo) * f * f * (3 - 2 * f)); return; }
    const B = this.round(k + 1), T = P - on, s = (u - on) / T, a = A.a + w * on, wb = B.d * v / B.r, x0 = A.x + Math.cos(a) * A.r, z0 = A.z + Math.sin(a) * A.r, x1 = B.x + Math.cos(B.a) * B.r, z1 = B.z + Math.sin(B.a) * B.r, s2 = s * s, s3 = s2 * s, a0 = 2 * s3 - 3 * s2 + 1, a1 = (s3 - 2 * s2 + s) * T, a2 = 3 * s2 - 2 * s3, a3 = (s3 - s2) * T, f = s * s * (3 - 2 * s);
    o[0] = a0 * x0 - a1 * Math.sin(a) * A.r * w + a2 * x1 - a3 * Math.sin(B.a) * B.r * wb; o[2] = a0 * z0 + a1 * Math.cos(a) * A.r * w + a2 * z1 + a3 * Math.cos(B.a) * B.r * wb; const ya = H(this.low ? o[0] : A.x, this.low ? o[2] : A.z, A.hi), yb = H(this.low ? o[0] : B.x, this.low ? o[2] : B.z, B.lo); o[1] = ya + (yb - ya) * f;
  }
  live(dt: number) {
    const { c, S, p, q } = this, t = c.g.net.now() + (this.seed % 900), e = .12; this.t += dt; this.at(t - e, q); const ax = q[0], ay = q[1], az = q[2]; this.at(t + e, q); const bx = q[0], by = q[1], bz = q[2]; this.at(t, p); const vx = (bx - ax) / (2 * e), vy = (by - ay) / (2 * e), vz = (bz - az) / (2 * e), hv = Math.hypot(vx, vz) || 1, cx = (ax + bx - 2 * p[0]) / (e * e), cz = (az + bz - 2 * p[2]) / (e * e), lat = (vx * cz - vz * cx) / hv;
    // vultures rock from side to side
    const rock = this.sp.id === 'vulture' ? Math.sin(t * 1.15) * .13 + Math.sin(t * 2.3 + 1) * .06 : Math.sin(t * .8) * .03; this.roll += (clamp(Math.atan2(lat, 9.8), -.8, .8) - this.roll) * (dt > 0 ? 1 - Math.exp(-dt * 3) : 1); const roll = this.roll + rock, pit = clamp(Math.atan2(vy, hv) * .5, -.4, .4), fx = vx / hv, fz = vz / hv, cp = Math.cos(pit), sp = Math.sin(pit); S.x = p[0]; S.y = p[1]; S.z = p[2]; S.fx = fx * cp; S.fy = sp; S.fz = fz * cp; const ux = -fx * sp, uy = cp, uz = -fz * sp, rx = S.fy * uz - S.fz * uy, ry = S.fz * ux - S.fx * uz, rz = S.fx * uy - S.fy * ux, cr = Math.cos(roll), sr = Math.sin(roll); S.ux = ux * cr + rx * sr; S.uy = uy * cr + ry * sr; S.uz = uz * cr + rz * sr; S.speed = hv; this.h = Math.atan2(fz, fx);
    const f = Math.sin(t * (this.low ? .9 : .23) + this.seed) + Math.sin(t * (this.low ? .37 : .091) + 2), flap = this.low ? f > -.35 : f > 1.45; this.anim.power = flap ? .78 : 0; this.anim.rate = 1; this.anim.pose_({ ...BIRD.fly, fan: this.low ? .2 : .42 + .1 * Math.sin(t * .6), tail: .04 * Math.sin(t * .9), n1: -.35, head: this.low ? -.35 : -.12 }); this.anim.extra({ yaw: Math.sin(t * .5) * .35 }); if ((this.cry -= dt) < 0) { this.cry = 45 + this.rnd() * 110; if (this.sp.call) c.voice(this, this.sp.call, .9); }
  }
}
/** Hovers in front of one flower after another, backs off, and is gone in a blink. */
export class Hummer extends Critter {
  declare readonly anim: BirdAnim; private at = [0, 0, 0]; private look = 0; private left = 0; private v = [0, 0, 0];
  constructor(c: Ctx, sp: Species, g: Group, seed: number) { super(c, sp, g, seed, birdOf(c, sp)); }
  private get flowers() { return (this.group.data.flowers ?? []) as [number, number][]; }
  begin() { if (!this.flowers.length) { this.gone = true; return; } this.next(); this.S.x = this.at[0]; this.S.y = this.at[1]; this.S.z = this.at[2]; this.state = 'hover'; }
  private next() { const F = this.flowers, [x, z] = F[Math.floor(this.rnd() * F.length)], a = this.rnd() * TAU, y = this.c.g.map.height(x, z); this.look = a + Math.PI; this.at = [x + Math.cos(a) * .17, y + .38 + this.rnd() * .3, z + Math.sin(a) * .17]; this.left = .8 + this.rnd() * 2.4; }
  live(dt: number) {
    const { S, at, v, c } = this; this.t += dt; const lv = this.listen(dt); if (lv > 1 && this.left > 0) { this.left = 0; if (this.rnd() < .5) c.voice(this, this.sp.call!, .8); }
    if ((this.left -= dt) < 0) { for (let i = 0; i < 4; i++) { this.next(); if (c.senses.worst(this.at[0], this.at[1], this.at[2], this.sp.near, 2).level < .9) break; } if (lv > 1 || this.rnd() < .12 || this.flowers.length < 2) { this.at[1] += 3.5; this.at[0] += (this.rnd() - .5) * 8; this.at[2] += (this.rnd() - .5) * 8; } else if (this.rnd() < .3) c.voice(this, this.sp.call!, .5); }
    const near = Math.hypot(at[0] - S.x, at[1] - S.y, at[2] - S.z), sip = near < .3 ? Math.max(0, Math.sin(this.t * 3.1)) * .05 : 0, W = 7.5, go = (i: number, g: number, x: number) => { v[i] = clamp(v[i] + (W * W * (g - x) - 2 * W * v[i]) * dt, -7.5, 7.5); return x + v[i] * dt; }; S.x = go(0, this.at[0] + Math.cos(this.look) * sip, S.x); S.y = go(1, this.at[1] + Math.sin(this.t * 2.3) * .012, S.y); S.z = go(2, this.at[2] + Math.sin(this.look) * sip, S.z);
    const hv = Math.hypot(v[0], v[2]), want = hv > 1.2 ? Math.atan2(v[2], v[0]) : this.look; let d = want - this.h; d -= Math.round(d / TAU) * TAU; this.h += clamp(d, -14 * dt, 14 * dt); this.face(this.h); S.speed = hv; this.anim.power = 1; this.anim.pose_({ ...BIRD.fly, pitch: .85 - Math.min(.7, hv * .13), n1: -.3, n2: -.35, n3: -.2, head: -.05, fan: .25 + .15 * Math.sin(this.t * 4), tail: .3 * Math.sin(this.t * 2.7) });
  }
}
