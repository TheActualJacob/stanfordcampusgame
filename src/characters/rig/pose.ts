/** Pose arithmetic on flat arrays: sampling, blending, forward and inverse kinematics, skin matrices. No allocation per call. */
import type { Clip } from './pack';
import { BODY, BONES, END, PARENT, type Rest } from './skeleton';

/** Local rotations of the 52 body bones plus the hips' position in hip-heights. */
export class Pose { q = new Float32Array(BODY * 4); p = new Float32Array(3); copy(o: Pose) { this.q.set(o.q); this.p.set(o.p); return this; } }
/** Model-space rotations and positions of all 64 bones, metres. */
export class Body { q = new Float32Array(BONES * 4); p = new Float32Array(BONES * 3); copy(o: Body) { this.q.set(o.q); this.p.set(o.p); return this; } }

/** Adds w × clip(t) to an accumulator; the first call clears it. Finish with settle(). */
export function sample(out: Pose, c: Clip, t: number, w: number, bones: readonly number[], first: boolean) {
  const last = c.frames - 1; let f = c.loop ? (t / c.sec - Math.floor(t / c.sec)) * last : Math.min(last, Math.max(0, t * c.fps)); const i = Math.min(last, Math.floor(f)), j = Math.min(last, i + 1), u = f - i, Q = c.q, n = c.frames, q = out.q, wa = w * (1 - u), wb = w * u; f = 0;
  for (let k = 0; k < bones.length; k++) {
    const b = bones[k], o = b * 4, x = (b * n + i) * 4, y = (b * n + j) * 4, ax = Q[x] * wa + Q[y] * wb, ay = Q[x + 1] * wa + Q[y + 1] * wb, az = Q[x + 2] * wa + Q[y + 2] * wb, aw = Q[x + 3] * wa + Q[y + 3] * wb;
    if (first) { q[o] = ax; q[o + 1] = ay; q[o + 2] = az; q[o + 3] = aw; } else { const s = q[o] * ax + q[o + 1] * ay + q[o + 2] * az + q[o + 3] * aw < 0 ? -1 : 1; q[o] += ax * s; q[o + 1] += ay * s; q[o + 2] += az * s; q[o + 3] += aw * s; }
  }
  const P = c.p, x = i * 3, y = j * 3; for (let k = 0; k < 3; k++) { const v = P[x + k] * wa + P[y + k] * wb; out.p[k] = first ? v : out.p[k] + v; }
}
export function settle(out: Pose, bones: readonly number[]) { const q = out.q; for (let k = 0; k < bones.length; k++) { const o = bones[k] * 4, l = 1 / Math.sqrt(q[o] * q[o] + q[o + 1] * q[o + 1] + q[o + 2] * q[o + 2] + q[o + 3] * q[o + 3] || 1); q[o] *= l; q[o + 1] *= l; q[o + 2] *= l; q[o + 3] *= l; } }
/** out = mix(out, b, w × mask) */
export function mix(out: Pose, b: Pose, w: number, bones: readonly number[], mask: Float32Array | null, hips: number) {
  const p = out.q, r = b.q; for (let k = 0; k < bones.length; k++) {
    const i = bones[k], u = mask ? w * mask[i] : w; if (u <= 0) continue; const o = i * 4; let v = 1 - u; const s = p[o] * r[o] + p[o + 1] * r[o + 1] + p[o + 2] * r[o + 2] + p[o + 3] * r[o + 3] < 0 ? -u : u;
    const x = p[o] * v + r[o] * s, y = p[o + 1] * v + r[o + 1] * s, z = p[o + 2] * v + r[o + 2] * s, q = p[o + 3] * v + r[o + 3] * s; v = 1 / Math.sqrt(x * x + y * y + z * z + q * q || 1); p[o] = x * v; p[o + 1] = y * v; p[o + 2] = z * v; p[o + 3] = q * v;
  }
  for (let k = 0; k < 3; k++) out.p[k] += (b.p[k] - out.p[k]) * hips;
}
/** Remembers the jump between two poses and lets it die out, so any change of clip stays smooth. */
export class Bridge {
  private q = new Float32Array(BODY * 4); private p = new Float32Array(3); private left = 0; private total = 1; private ask = 0;
  /** The next pose may jump; hide it over `t` seconds. */ jump(t: number) { this.ask = Math.max(this.ask, t); }
  get busy() { return this.left > 0 || this.ask > 0; } cancel() { this.left = this.ask = 0; }
  apply(now: Pose, before: Pose, dt: number, bones: readonly number[]) {
    const a = now.q, d = this.q;
    if (this.ask > 0) { this.total = this.left = this.ask; this.ask = 0; const b = before.q; for (let k = 0; k < bones.length; k++) { const o = bones[k] * 4, x = -a[o], y = -a[o + 1], z = -a[o + 2], w = a[o + 3], X = b[o], Y = b[o + 1], Z = b[o + 2], W = b[o + 3], n = W * w - X * x - Y * y - Z * z, s = n < 0 ? -1 : 1; d[o] = (W * x + X * w + Y * z - Z * y) * s; d[o + 1] = (W * y - X * z + Y * w + Z * x) * s; d[o + 2] = (W * z + X * y - Y * x + Z * w) * s; d[o + 3] = n * s; } for (let k = 0; k < 3; k++) this.p[k] = before.p[k] - now.p[k]; }
    if (this.left <= 0) return; this.left -= dt; const t = Math.max(0, this.left / this.total), u = t * t * (3 - 2 * t); if (u <= 0) return;
    for (let k = 0; k < bones.length; k++) { const o = bones[k] * 4; let x = d[o] * u, y = d[o + 1] * u, z = d[o + 2] * u, w = 1 + (d[o + 3] - 1) * u; const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w); x *= l; y *= l; z *= l; w *= l; const X = a[o], Y = a[o + 1], Z = a[o + 2], W = a[o + 3]; a[o] = w * X + x * W + y * Z - z * Y; a[o + 1] = w * Y - x * Z + y * W + z * X; a[o + 2] = w * Z + x * Y - y * X + z * W; a[o + 3] = w * W - x * X - y * Y - z * Z; }
    for (let k = 0; k < 3; k++) now.p[k] += this.p[k] * u;
  }
}
/** Rotate one local bone by an extra rotation given in its parent's model-space axes before FK: q' = d · q */
export function preRotate(q: Float32Array, b: number, x: number, y: number, z: number, w: number) { const o = b * 4, X = q[o], Y = q[o + 1], Z = q[o + 2], W = q[o + 3]; q[o] = w * X + x * W + y * Z - z * Y; q[o + 1] = w * Y - x * Z + y * W + z * X; q[o + 2] = w * Z + x * Y - y * X + z * W; q[o + 3] = w * W - x * X - y * Y - z * Z; }

/** Local pose → model space for the listed bones (parents first). */
export function fk(rest: Rest, pose: Pose, out: Body, bones: readonly number[]) {
  const L = pose.q, Q = out.q, P = out.p, off = rest.off, h = rest.hip;
  Q[0] = L[0]; Q[1] = L[1]; Q[2] = L[2]; Q[3] = L[3]; P[0] = pose.p[0] * h; P[1] = pose.p[1] * h; P[2] = pose.p[2] * h;
  for (let k = 1; k < bones.length; k++) {
    const b = bones[k], a = PARENT[b], i = b * 4, j = a * 4, c = b * 3, d = a * 3, x = Q[j], y = Q[j + 1], z = Q[j + 2], w = Q[j + 3], X = L[i], Y = L[i + 1], Z = L[i + 2], W = L[i + 3];
    Q[i] = w * X + x * W + y * Z - z * Y; Q[i + 1] = w * Y - x * Z + y * W + z * X; Q[i + 2] = w * Z + x * Y - y * X + z * W; Q[i + 3] = w * W - x * X - y * Y - z * Z;
    const ox = off[c], oy = off[c + 1], oz = off[c + 2], tx = 2 * (y * oz - z * oy), ty = 2 * (z * ox - x * oz), tz = 2 * (x * oy - y * ox); P[c] = P[d] + ox + w * tx + y * tz - z * ty; P[c + 1] = P[d + 1] + oy + w * ty + z * tx - x * tz; P[c + 2] = P[d + 2] + oz + w * tz + x * ty - y * tx;
  }
}
/** Turn bone b and everything below it about its own joint by a model-space rotation. */
export function turn(o: Body, b: number, x: number, y: number, z: number, w: number, end = END[b]) {
  const Q = o.q, P = o.p, px = P[b * 3], py = P[b * 3 + 1], pz = P[b * 3 + 2];
  for (let i = b; i < end; i++) {
    const k = i * 4, X = Q[k], Y = Q[k + 1], Z = Q[k + 2], W = Q[k + 3]; Q[k] = w * X + x * W + y * Z - z * Y; Q[k + 1] = w * Y - x * Z + y * W + z * X; Q[k + 2] = w * Z + x * Y - y * X + z * W; Q[k + 3] = w * W - x * X - y * Y - z * Z; if (i === b) continue;
    const c = i * 3, dx = P[c] - px, dy = P[c + 1] - py, dz = P[c + 2] - pz, tx = 2 * (y * dz - z * dy), ty = 2 * (z * dx - x * dz), tz = 2 * (x * dy - y * dx); P[c] = px + dx + w * tx + y * tz - z * ty; P[c + 1] = py + dy + w * ty + z * tx - x * tz; P[c + 2] = pz + dz + w * tz + x * ty - y * tx;
  }
}
export function shift(o: Body, x: number, y: number, z: number, from = 0, end = BODY) { const P = o.p; for (let i = from; i < end; i++) { P[i * 3] += x; P[i * 3 + 1] += y; P[i * 3 + 2] += z; } }
/** Rotation (unit) taking direction a to direction b, scaled by weight; result in `R`. */
export const R = new Float64Array(4);
export function arc(ax: number, ay: number, az: number, bx: number, by: number, bz: number, weight = 1) {
  const la = 1 / (Math.hypot(ax, ay, az) || 1), lb = 1 / (Math.hypot(bx, by, bz) || 1); ax *= la; ay *= la; az *= la; bx *= lb; by *= lb; bz *= lb; const d = Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz)); let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = Math.hypot(x, y, z);
  if (l < 1e-6) { if (d > 0) { R[0] = R[1] = R[2] = 0; R[3] = 1; return; } x = Math.abs(ax) < .8 ? 0 : -az; y = Math.abs(ax) < .8 ? az : 0; z = Math.abs(ax) < .8 ? -ay : ax; const m = 1 / Math.hypot(x, y, z); x *= m; y *= m; z *= m; } else { x /= l; y /= l; z /= l; }
  const h = Math.acos(d) * weight * .5, s = Math.sin(h); R[0] = x * s; R[1] = y * s; R[2] = z * s; R[3] = Math.cos(h);
}
export function axis(x: number, y: number, z: number, angle: number) { const s = Math.sin(angle / 2); R[0] = x * s; R[1] = y * s; R[2] = z * s; R[3] = Math.cos(angle / 2); }
export const spin = (o: Body, b: number, end?: number) => turn(o, b, R[0], R[1], R[2], R[3], end);

/**
 * Two-bone reach: a (hip/shoulder) → b (knee/elbow) → c (ankle/wrist) towards a target, bending in the plane of the pole direction.
 * Keeps c's own model-space rotation when `keep`. Weight blends the target from where c already is.
 */
export function reach(o: Body, a: number, b: number, c: number, tx: number, ty: number, tz: number, px: number, py: number, pz: number, weight = 1, keep = true) {
  if (weight <= 0) return; const P = o.p, Q = o.q, A = a * 3, M = b * 3, C = c * 3, ax = P[A], ay = P[A + 1], az = P[A + 2]; tx = P[C] + (tx - P[C]) * weight; ty = P[C + 1] + (ty - P[C + 1]) * weight; tz = P[C + 2] + (tz - P[C + 2]) * weight;
  const l1 = Math.hypot(P[M] - ax, P[M + 1] - ay, P[M + 2] - az), l2 = Math.hypot(P[C] - P[M], P[C + 1] - P[M + 1], P[C + 2] - P[M + 2]); let dx = tx - ax, dy = ty - ay, dz = tz - az, d = Math.hypot(dx, dy, dz) || 1e-5; const D = Math.max(Math.abs(l1 - l2) * 1.02 + .01, Math.min((l1 + l2) * .998, d)); dx /= d; dy /= d; dz /= d; d = D;
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along)); let k = px * dx + py * dy + pz * dz, qx = px - dx * k, qy = py - dy * k, qz = pz - dz * k; k = Math.hypot(qx, qy, qz); if (k < 1e-4) { qx = 0; qy = 1; qz = 0; k = 1; } qx /= k; qy /= k; qz /= k;
  const kx = Q[c * 4], ky = Q[c * 4 + 1], kz = Q[c * 4 + 2], kw = Q[c * 4 + 3];
  arc(P[M] - ax, P[M + 1] - ay, P[M + 2] - az, dx * along + qx * out, dy * along + qy * out, dz * along + qz * out); spin(o, a);
  arc(P[C] - P[M], P[C + 1] - P[M + 1], P[C + 2] - P[M + 2], ax + dx * d - P[M], ay + dy * d - P[M + 1], az + dz * d - P[M + 2]); spin(o, b);
  if (keep) { const x = -Q[c * 4], y = -Q[c * 4 + 1], z = -Q[c * 4 + 2], w = Q[c * 4 + 3]; turn(o, c, kw * x + kx * w + ky * z - kz * y, kw * y - kx * z + ky * w + kz * x, kw * z + kx * y - ky * x + kz * w, kw * w - kx * x - ky * y - kz * z); }
}
/** Face bones ride on the head (index 5), with an optional extra turn each. */
export function face(rest: Rest, o: Body) {
  const Q = o.q, P = o.p, x = Q[20], y = Q[21], z = Q[22], w = Q[23], L = rest.local, off = rest.off;
  for (let b = BODY; b < BONES; b++) { const i = b * 4, c = b * 3, X = L[i], Y = L[i + 1], Z = L[i + 2], W = L[i + 3]; Q[i] = w * X + x * W + y * Z - z * Y; Q[i + 1] = w * Y - x * Z + y * W + z * X; Q[i + 2] = w * Z + x * Y - y * X + z * W; Q[i + 3] = w * W - x * X - y * Y - z * Z; const ox = off[c], oy = off[c + 1], oz = off[c + 2], tx = 2 * (y * oz - z * oy), ty = 2 * (z * ox - x * oz), tz = 2 * (x * oy - y * ox); P[c] = P[15] + ox + w * tx + y * tz - z * ty; P[c + 1] = P[16] + oy + w * ty + z * tx - x * tz; P[c + 2] = P[17] + oz + w * tz + x * ty - y * tx; }
}
function one(rest: Rest, o: Body, out: Float32Array, at: number, b: number) {
  const Q = o.q, P = o.p, RQ = rest.q, RP = rest.p;
  const i = b * 4, c = b * 3, X = -RQ[i], Y = -RQ[i + 1], Z = -RQ[i + 2], W = RQ[i + 3], a = Q[i], e = Q[i + 1], f = Q[i + 2], g = Q[i + 3], x = g * X + a * W + e * Z - f * Y, y = g * Y - a * Z + e * W + f * X, z = g * Z + a * Y - e * X + f * W, w = g * W - a * X - e * Y - f * Z;
  const xx = 2 * x * x, yy = 2 * y * y, zz = 2 * z * z, xy = 2 * x * y, xz = 2 * x * z, yz = 2 * y * z, wx = 2 * w * x, wy = 2 * w * y, wz = 2 * w * z, rx = RP[c], ry = RP[c + 1], rz = RP[c + 2], k = at + b * 12, m00 = 1 - yy - zz, m01 = xy - wz, m02 = xz + wy, m10 = xy + wz, m11 = 1 - xx - zz, m12 = yz - wx, m20 = xz - wy, m21 = yz + wx, m22 = 1 - xx - yy;
  out[k] = m00; out[k + 1] = m01; out[k + 2] = m02; out[k + 3] = P[c] - m00 * rx - m01 * ry - m02 * rz; out[k + 4] = m10; out[k + 5] = m11; out[k + 6] = m12; out[k + 7] = P[c + 1] - m10 * rx - m11 * ry - m12 * rz; out[k + 8] = m20; out[k + 9] = m21; out[k + 10] = m22; out[k + 11] = P[c + 2] - m20 * rx - m21 * ry - m22 * rz;
}
/** Skin matrices (pose × inverse rest) as 3 rows of 4 floats per bone. */
export function matrices(rest: Rest, o: Body, out: Float32Array, at: number, bones = BONES) { for (let b = 0; b < bones; b++) one(rest, o, out, at, b); }
/** Far version: 22 bones computed, fingers follow the hand and face bones follow the head. */
export function matricesCore(rest: Rest, o: Body, out: Float32Array, at: number, core: readonly number[]) {
  for (let k = 0; k < core.length; k++) one(rest, o, out, at, core[k]);
  for (const [from, a, b] of COPIES) { const s = at + from * 12; for (let i = a; i < b; i++) out.copyWithin(at + i * 12, s, s + 12); }
}
const COPIES = [[9, 10, 25], [28, 29, 44], [5, 52, 64]] as const;
/** Model space → local pose, the inverse of fk. */
export function unfk(rest: Rest, o: Body, out: Pose, bones: readonly number[]) {
  const Q = o.q, L = out.q; for (let k = 0; k < bones.length; k++) { const b = bones[k], i = b * 4, a = PARENT[b]; if (a < 0) { L[i] = Q[i]; L[i + 1] = Q[i + 1]; L[i + 2] = Q[i + 2]; L[i + 3] = Q[i + 3]; continue; } const j = a * 4, x = -Q[j], y = -Q[j + 1], z = -Q[j + 2], w = Q[j + 3], X = Q[i], Y = Q[i + 1], Z = Q[i + 2], W = Q[i + 3]; L[i] = w * X + x * W + y * Z - z * Y; L[i + 1] = w * Y - x * Z + y * W + z * X; L[i + 2] = w * Z + x * Y - y * X + z * W; L[i + 3] = w * W - x * X - y * Y - z * Z; }
  out.p[0] = o.p[0] / rest.hip; out.p[1] = o.p[1] / rest.hip; out.p[2] = o.p[2] / rest.hip;
}
