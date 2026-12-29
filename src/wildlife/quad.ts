/**
 * How four-legged animals move. Feet are planted in the world and stay there until their turn to step, so nothing slides; the gait only decides
 * when each foot lifts and where it lands. Postures are targets for a few springs (see POSTURE below), solved into a Pose every frame.
 */
import { Q } from './rig';
import { basisQuat, bend, OUT, Pose, rotateBy, Skeleton, spin } from './pose';
/** Angles in radians, lengths as a share of the hip height. Neck and head angles are measured against the ground, not the body; the tail's first joint too, and up is positive for all of them. */
export const KEYS = ['drop', 'fwd', 'pitch', 'bend1', 'bend2', 'neck', 'neck2', 'head', 'yaw', 'roll', 't1', 't2', 't3', 't4', 't5', 'tyaw', 'paws', 'pawF', 'pawU', 'jaw', 'earP', 'earY', 'flat', 'front', 'hind', 'side', 'wide'] as const;
export type Key = (typeof KEYS)[number]; const K = Object.fromEntries(KEYS.map((k, i) => [k, i])) as Record<Key, number>, NK = KEYS.length;
export type Posture = Partial<Record<Key, number>>;
/** A place to stand: where, facing where, which way is up, and how fast along the heading. */
export interface Stand { x: number; y: number; z: number; /** unit axes: forward and up */ fx: number; fy: number; fz: number; ux: number; uy: number; uz: number; speed: number }
export interface GaitSpec { /** how far forward the upper arm and how far back the thigh may point at the most in the air: 0 = straight down, 1 = level */ swing?: [number, number];
  /** bounds instead of trotting: squirrels, rabbits */ hop?: boolean; /** stride length in hip heights at speed 0 and its growth with speed / sqrt(g h) */ stride?: [number, number]; /** height of a leap in hip heights at full speed */ leap?: number; /** speeds, in sqrt(g h), where trot and gallop begin */ change?: [number, number];
  /** how the back bends at speed, radians */ flex?: number; /** how high feet are lifted, hip heights */ lift?: number; /** hoofed: the lower leg folds back when lifted */ fold?: number; /** quickness of posture springs, 1/s */ quick?: number; /** tail stiffness */ tail?: number;
}
const LEGS = [[Q.FLa, Q.FLb, Q.FLc, Q.FLd], [Q.FRa, Q.FRb, Q.FRc, Q.FRd], [Q.HLa, Q.HLb, Q.HLc, Q.HLd], [Q.HRa, Q.HRb, Q.HRc, Q.HRd]] as const;
/** When each foot lands within a stride (FL, FR, HL, HR), and the share of it spent on the ground. */
const GAITS = { walk: { at: [.25, .75, 0, .5], duty: .64 }, trot: { at: [0, .5, .5, 0], duty: .44 }, gallop: { at: [.46, .57, 0, .1], duty: .3 }, bound: { at: [.46, .52, 0, .045], duty: .3 }, pronk: { at: [.02, .02, 0, 0], duty: .26 } }; export type Gait = keyof typeof GAITS;
const v2 = new Float32Array(2), wrap = (a: number) => a - Math.floor(a), ease = (u: number) => u * u * (3 - 2 * u), clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export class QuadAnim {
  readonly pose: Pose; readonly cur = new Float32Array(NK); private vel = new Float32Array(NK); private goal = new Float32Array(NK); private base: Posture = {}; private over: Posture = {};
  phase = Math.random(); gait: Gait = 'walk'; force: Gait | null = null; private offset = [.25, .75, 0, .5]; private duty = .64; /** feet: place now, where lifted, where to */ readonly foot = new Float64Array(12); private from = new Float64Array(12); private to = new Float64Array(12); /** progress through the air, -1 on the ground */ readonly air = new Float32Array(4).fill(-1);
  readonly hip: number; readonly length: number; private ready = false; private t = Math.random() * 100; wag = 0; wagRate = 1; private lastH = 0; private swing = 0; private swingV = 0; private bounce = 0; /** 0..1, how much of a trembling chew */ chew = 0; /** shows what it holds, 0..1 */ hold = 0; private held = 0; shake = 0; size = 1; private home = new Float32Array(8); private low = new Float32Array(4); /** landed this frame */ steps = 0; private slip = 0; breath = 1; /** how far a foot may travel under the body before a leg is straight */ private readonly sweep: number;
  constructor(readonly sk: Skeleton, readonly spec: GaitSpec = {}) { this.pose = new Pose(sk); this.hip = sk.y(Q.HRa); this.length = sk.x(Q.neck) - sk.x(Q.pelvis); this.sweep = Math.min(...([[Q.FRa, Q.FRb, Q.FRc, Q.FRd], [Q.HRa, Q.HRb, Q.HRc, Q.HRd]] as const).map(([a, b, c, d]) => { const l = (sk.len(a, b) + sk.len(b, c)) * .97, up = Math.abs(sk.y(a) - sk.y(c)); return 2 * (Math.sqrt(Math.max(l * l * .05, l * l - up * up)) + sk.len(c, d) * .4); })); LEGS.forEach((l, i) => { this.home[i * 2] = sk.x(l[3]); this.home[i * 2 + 1] = sk.z(l[3]); this.low[i] = sk.y(l[3]); }); this.goal[K.neck] = this.cur[K.neck] = 0; }
  /** Settle into a posture; anything not named goes back to standing. */
  pose_(p: Posture) { this.base = p; }
  /** On top of the posture, for a glance or a flick. */
  extra(p: Posture) { this.over = p; }
  /** Jump to the current place without steps. */
  reset() { this.ready = false; }
  get(k: Key) { return this.cur[K[k]]; }
  update(dt: number, S: Stand, floor: ((x: number, z: number, y: number, out: Float64Array, at: number) => void) | null, ox: number, oy: number, oz: number) {
    const { pose, sk, cur, vel, goal, spec, foot, from, to, air, home } = this, size = this.size, h = this.hip * size, sp = Math.abs(S.speed), fr = sp / Math.sqrt(9.81 * h); this.t += dt; this.steps = 0;
    // springs
    const w = (spec.quick ?? 9); for (let i = 0; i < NK; i++) { goal[i] = 0; } for (const k in this.base) goal[K[k as Key]] = this.base[k as Key]!; for (const k in this.over) goal[K[k as Key]] += this.over[k as Key]!;
    const n = Math.min(4, Math.ceil(dt * 60 - .01)), d = dt / Math.max(1, n); for (let s = 0; s < n; s++) for (let i = 0; i < NK; i++) { const q = i === K.yaw || i === K.head || i === K.neck2 || i === K.roll ? w * 1.5 : i === K.earP || i === K.earY ? w * 2.2 : w; vel[i] += (q * q * (goal[i] - cur[i]) - 2 * q * .92 * vel[i]) * d; cur[i] += vel[i] * d; }
    // axes
    const { fx, fy, fz, ux, uy, uz } = S, rx = fy * uz - fz * uy, ry = fz * ux - fx * uz, rz = fx * uy - fy * ux, C = (k: Key) => cur[K[k]];
    // gait
    const ch = spec.change ?? [.75, 1.55], want: Gait = this.force ?? (spec.hop ? 'bound' : this.gait === 'walk' ? (fr > ch[0] * 1.08 ? 'trot' : 'walk') : this.gait === 'trot' ? (fr < ch[0] * .92 ? 'walk' : fr > ch[1] * 1.06 ? 'gallop' : 'trot') : fr < ch[1] * .92 ? 'trot' : 'gallop'); this.gait = want; const G = GAITS[want], blend = 1 - Math.exp(-dt * 9);
    for (let i = 0; i < 4; i++) { let e = G.at[i] - this.offset[i]; e -= Math.round(e); this.offset[i] = wrap(this.offset[i] + e * blend); } const st = spec.stride ?? (spec.hop ? [1.5, 2.4] : [1.5, 2.1]), stride = h * (st[0] + st[1] * fr); /* the faster, the shorter a foot stays down: never longer than the leg can follow */ this.duty += (Math.min(G.duty + (spec.hop ? .16 * Math.max(0, 1 - fr) : 0), Math.min(h, this.sweep * size) / stride) - this.duty) * blend; const T = stride / Math.max(sp, .02), moving = sp > .03 * Math.sqrt(h * 10), D = this.duty; if (moving) this.phase = wrap(this.phase + dt / T);
    if (!this.ready) { this.ready = true; for (let i = 0; i < 4; i++) { this.homeAt(i, S, rx, ry, rz, 0, foot, floor); air[i] = -1; } for (let i = 0; i < NK; i++) { cur[i] = goal[i]; vel[i] = 0; } this.lastH = Math.atan2(fz, fx); }
    // feet
    const paws = C('paws'); let up = 0; for (let i = 0; i < 4; i++) if (air[i] >= 0) up++;
    for (let i = 0; i < 4; i++) {
      const o = i * 3; if (i < 2 && paws > .5) { air[i] = Math.max(air[i], 0); continue; } let u = air[i];
      if (moving) { const f = wrap(this.phase - this.offset[i]); if (f >= D) { const nu = (f - D) / (1 - D); if (u < 0) { from[o] = foot[o]; from[o + 1] = foot[o + 1]; from[o + 2] = foot[o + 2]; up++; } u = Math.max(u, nu); this.homeAt(i, S, rx, ry, rz, S.speed * T * (D * .5 + (1 - u) * (1 - D)) * (this.force === 'pronk' ? .7 : 1), to, floor); } else if (u >= 0) { u += dt / (T * (1 - D)) + .25; } } else {
        if (u < 0) { this.homeAt(i, S, rx, ry, rz, 0, to, floor); const e = Math.hypot(to[o] - foot[o], to[o + 1] - foot[o + 1], to[o + 2] - foot[o + 2]); if (e > h * .16 && (up === 0 || (up === 1 && air[3 - i] >= 0) || e > h * .9)) { from[o] = foot[o]; from[o + 1] = foot[o + 1]; from[o + 2] = foot[o + 2]; u = 0; up++; } } else { this.homeAt(i, S, rx, ry, rz, 0, to, floor); u += dt / clamp(.13 * Math.sqrt(h / .1), .1, .34); } }
      if (u >= 1) { foot[o] = to[o]; foot[o + 1] = to[o + 1]; foot[o + 2] = to[o + 2]; u = -1; this.steps++; }
      else if (u >= 0) { const e = ease(u), hi = h * (spec.lift ?? .2) * (.55 + Math.min(1.1, fr * .5)) * Math.sin(Math.PI * Math.pow(u, .8)); foot[o] = from[o] + (to[o] - from[o]) * e + ux * hi; foot[o + 1] = from[o + 1] + (to[o + 1] - from[o + 1]) * e + uy * hi; foot[o + 2] = from[o + 2] + (to[o + 2] - from[o + 2]) * e + uz * hi; } air[i] = u;
    }
    // body
    const go = clamp(sp / Math.sqrt(9.81 * h) * 2.2, 0, 1), ph = this.phase * Math.PI * 2, run = want === 'gallop' || want === 'bound', full = clamp(fr / 2.2, 0, 1); let by = 0, bp = 0, flex = 0, sway = 0, twist = 0;
    if (want === 'walk') { by = -Math.cos(ph * 2 + .6) * .018 * go; sway = Math.sin(ph) * .06 * go; twist = Math.cos(ph) * .055 * go; bp = Math.sin(ph * 2) * .012 * go; } else if (want === 'trot') { by = -Math.cos(ph * 2 - .5) * .035 * go; sway = Math.sin(ph) * .03 * go; twist = Math.cos(ph) * .04 * go; } else if (want === 'pronk') { by = (spec.leap ?? .5) * Math.max(0, Math.sin((wrap(this.phase - .2) / .82) * Math.PI)) * 1.1 - .06; bp = Math.sin(ph * 1 + .4) * .07; }
    else { const L = (spec.leap ?? .28) * (.35 + .65 * full) * go; by = L * (Math.pow(.5 + .5 * Math.cos(ph - 2.35), 1.15) - .18); bp = (.1 + .16 * full) * go * Math.sin(ph + .42) * (spec.hop ? 1.15 : .75); flex = (spec.flex ?? .3) * (.45 + .55 * full) * go * -Math.cos(ph - 5.5); }
    this.bounce += (by - this.bounce) * (1 - Math.exp(-dt * 40));
    // turning swings the hips and tail
    const hd = Math.atan2(fz, fx); let dh = hd - this.lastH; dh -= Math.round(dh / 6.2832) * 6.2832; this.lastH = hd; const rate = dt > 0 ? clamp(dh / dt, -9, 9) : 0; this.swingV += (-(rate * .09) * 60 - this.swing * 60 - this.swingV * 9) * Math.min(dt, .03); this.swing += this.swingV * Math.min(dt, .03); this.slip += (clamp(rate * .05, -.3, .3) - this.slip) * (1 - Math.exp(-dt * 8));
    const br = Math.sin(this.t * 2.1 * this.breath) * .006, px = (sk.x(0) + C('fwd') * this.hip) * size, py = (sk.y(0) * (1 - C('drop')) + this.bounce * this.hip) * size, X = S.x - ox + fx * px + ux * py, Y = S.y - oy + fy * px + uy * py, Z = S.z - oz + fz * px + uz * py;
    basisQuat(pose.q, 0, fx, fy, fz, ux, uy, uz, rx, ry, rz); const sideR = C('side'), tilt = this.shake * Math.sin(this.t * 62) * .22; spin(pose.q, 0, C('pitch') + bp + flex, -this.slip * .5 + twist, sway + sideR + tilt); pose.p[0] = X; pose.p[1] = Y; pose.p[2] = Z; pose.s[0] = size;
    const b1 = C('bend1') - flex * 1.15 + br, b2 = C('bend2') - flex * .85, sum = C('pitch') + bp + flex + b1 + b2, bob = run ? -bp * .5 : want === 'walk' ? Math.sin(ph * 2 + 1) * .03 * go : 0; pose.turn(Q.spine, b1, this.slip * .5 - twist * 1.1, -sideR * .2 - tilt * 1.6); pose.turn(Q.chest, b2, this.slip * .5 - twist * .7, -sway * 1.6 - sideR * .2);
    const n1 = C('neck') + bob, n2 = C('neck2') + bob, hp = C('head'), yaw = C('yaw'), roll = C('roll') + this.shake * Math.sin(this.t * 55 + 1) * .5; pose.turn(Q.neck, n1 - sum, yaw * .34, -sideR * .6); pose.turn(Q.neck2, n2 - n1, yaw * .32, roll * .3); pose.turn(Q.head, hp - n2, yaw * .34, roll * .7); pose.turn(Q.jaw, -C('jaw') - this.chew * (.5 + .5 * Math.sin(this.t * 38)) * .16);
    this.held += (this.hold - this.held) * (1 - Math.exp(-dt * 14)); pose.turn(Q.held, 0, this.t * .7 * this.chew, 0); pose.s[Q.held] = size * (this.held > .02 ? this.held : 0);
    const ef = C('earP'), ey = C('earY'), tw = Math.sin(this.t * 1.7) > .985 ? .35 : 0; pose.turn(Q.earL, ef + tw, -ey); pose.turn(Q.earR, ef, ey);
    const wg = this.wag ? Math.sin(this.t * 6.2832 * 3.1 * this.wagRate) * this.wag : 0, ty = C('tyaw') + this.swing + wg, bt = run ? -bp * .8 - flex * .7 : 0, tl = spec.tail ?? 1; pose.turn(Q.tail1, -C('t1') - C('pitch') - bp - flex + bt * .4, ty * .5); pose.turn(Q.tail2, -C('t2') + bt * .3 * tl, ty * .45 + this.swing * .3 * tl); pose.turn(Q.tail3, -C('t3') + bt * .3 * tl, ty * .4 + wg * .3); pose.turn(Q.tail4, -C('t4') + bt * .3 * tl, ty * .35 + wg * .3); pose.turn(Q.tail5, -C('t5'), ty * .3 + wg * .25);
    // legs
    for (let i = 0; i < 4; i++) {
      const [a, b, c, e] = LEGS[i], front = i < 2, sd = i & 1 ? 1 : -1, o = i * 3; pose.place(a); let tx = foot[o] - ox + ux * this.low[i] * size, tyy = foot[o + 1] - oy + uy * this.low[i] * size, tz = foot[o + 2] - oz + uz * this.low[i] * size, hold = 0, u = air[i];
      if (front && paws > .01) { hold = clamp(paws, 0, 1); const hi = Q.head * 4; rotateBy(pose.q, hi, C('pawF') * this.hip * size, C('pawU') * this.hip * size, sd * .13 * this.hip * size); const jx = pose.p[Q.head * 3] + OUT[0], jy = pose.p[Q.head * 3 + 1] + OUT[1] + this.chew * Math.sin(this.t * 19 + sd) * .015 * h, jz = pose.p[Q.head * 3 + 2] + OUT[2]; tx += (jx - tx) * hold; tyy += (jy - tyy) * hold; tz += (jz - tz) * hold; if (hold > .5) { foot[o] = tx + ox; foot[o + 1] = tyy + oy; foot[o + 2] = tz + oz; from[o] = foot[o]; from[o + 1] = foot[o + 1]; from[o + 2] = foot[o + 2]; u = -1; } }
      // the shoulder blade and pelvis follow the foot a little
      const p = pose.p, ai = a * 3; { const f = (tx - p[ai]) * fx + (tyy - p[ai + 1]) * fy + (tz - p[ai + 2]) * fz, q = clamp(f, -h, h) * (front ? .27 : .06) * (1 - hold), load = front && sp > .02 ? (u < 0 ? .035 : -.03 * Math.sin(Math.PI * clamp(u, 0, 1))) * h * go * (1 - hold) : 0; p[ai] += fx * q + ux * load; p[ai + 1] += fy * q + uy * load; p[ai + 2] += fz * q + uz * load; }
      const la = sk.len(a, b) * size, lb = sk.len(b, c) * size, lc = sk.len(c, e) * size, reach = (la + lb) * .985; let cx = (sk.x(e) - sk.x(c)) / lc * size, cy = (sk.y(e) - sk.y(c)) / lc * size; const cz = (sk.z(e) - sk.z(c)) / lc * size; // lower leg at rest, in body axes
      const lean = ((p[ai] - tx) * fx + (p[ai + 1] - tyy) * fy + (p[ai + 2] - tz) * fz) / h - (sk.x(a) - sk.x(e)) / this.hip; // > 0 when the body is ahead of the foot
      let ang = front ? clamp(-lean * .5, -.7, .5) : clamp(-lean * .75, -.9, .45); if (u >= 0) { const k = Math.sin(Math.PI * clamp(u * 1.15, 0, 1)); ang += front ? -(spec.fold ?? .9) * k : -(spec.fold ?? .9) * .55 * k; } if (!front) { const flat = C('flat'), now = Math.atan2(cy, cx); ang += ((-.12) - now - ang) * flat; } ang *= 1 - hold; if (hold > 0) ang += .5 * hold;
      let ex = 0, ey2 = 0, ez = 0, dx = 0, dy = 0, dz = 0, dist = 0; for (let it = 0; it < 4; it++) { const s = Math.sin(ang), co = Math.cos(ang), qx = cx * co - cy * s, qy = cx * s + cy * co; dx = fx * qx + ux * qy + rx * cz; dy = fy * qx + uy * qy + ry * cz; dz = fz * qx + uz * qy + rz * cz; ex = tx - dx * lc; ey2 = tyy - dy * lc; ez = tz - dz * lc; dist = Math.hypot(ex - p[ai], ey2 - p[ai + 1], ez - p[ai + 2]); if (dist <= reach || hold > .5) break; ang -= front ? .16 : .3 * (Math.atan2(qy, qx) > -1.45 ? 1 : -1); }
      let gx = (ex - p[ai]) / dist, gy = (ey2 - p[ai + 1]) / dist, gz = (ez - p[ai + 2]) / dist; if (dist > reach) dist = reach; const least = (la + lb) * (u >= 0 ? .56 + (front ? 0 : .32 * clamp(gx * fx + gy * fy + gz * fz, 0, 1)) : .3); if (dist < least && hold < .1) { dist = least; } bend(dist, la, lb, v2); const sg = front ? -1 : 1, out = sd * (front ? .12 : .22 + .25 * C('flat')), wx = fx * sg + rx * out, wy = fy * sg + ry * out, wz = fz * sg + rz * out, dt2 = wx * gx + wy * gy + wz * gz; let nx = wx - gx * dt2, ny = wy - gy * dt2, nz = wz - gz * dt2; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      let kx = gx * v2[0] + nx * v2[1], ky = gy * v2[0] + ny * v2[1], kz = gz * v2[0] + nz * v2[1];
      // while the foot is in the air, upper arm and thigh swing only as far as they can in the flesh; the lower leg does the rest
      if (spec.swing && u >= 0 && hold < .1) { const sgn = front ? 1 : -1, f = (kx * fx + ky * fy + kz * fz) / la * sgn, most = 1 - (1 - spec.swing[front ? 0 : 1]) * Math.sqrt(Math.sin(Math.PI * clamp(u, 0, 1))); if (f > most) { const k = Math.sqrt((1 - most * most) / Math.max(.02, 1 - f * f)), q = (most - f * k) * la * sgn; kx = kx * k + fx * q; ky = ky * k + fy * q; kz = kz * k + fz * q; } }
      pose.aim(a, b, kx, ky, kz, front ? Q.chest : 0); pose.place(b); pose.aim(b, c, p[ai] + gx * dist - p[b * 3], p[ai + 1] + gy * dist - p[b * 3 + 1], p[ai + 2] + gz * dist - p[b * 3 + 2], front ? Q.chest : 0); pose.place(c); if (hold > .5) pose.turn(c, .5, -sd * .4); else pose.aim(c, e, dx, dy, dz, front ? Q.chest : 0); pose.place(e);
      // the paw lies on the ground, and hangs while in the air
      basisQuat(pose.q, e * 4, fx, fy, fz, ux, uy, uz, rx, ry, rz); if (hold > .5) pose.turn(e, -.5); else spin(pose.q, e * 4, u >= 0 ? -Math.sin(Math.PI * clamp(u * 1.1, 0, 1)) * (front ? 1.1 : .8) : clamp(-(lean - .75) * .8, -.8, 0) * +(!front), 0, 0);
    }
  }
  private homeAt(i: number, S: Stand, rx: number, ry: number, rz: number, ahead: number, o: Float64Array, floor: ((x: number, z: number, y: number, out: Float64Array, at: number) => void) | null) {
    const z = this.size, sh = i < 2 ? this.cur[K.front] : this.cur[K.hind], wd = 1 + this.cur[K.wide] * (i < 2 ? 1 : 1.2), a = (this.home[i * 2] + sh * this.hip) * z + ahead, b = this.home[i * 2 + 1] * wd * z, k = i * 3; o[k] = S.x + S.fx * a + rx * b; o[k + 1] = S.y + S.fy * a + ry * b; o[k + 2] = S.z + S.fz * a + rz * b; if (floor) floor(o[k], o[k + 2], o[k + 1], o, k);
  }
}
