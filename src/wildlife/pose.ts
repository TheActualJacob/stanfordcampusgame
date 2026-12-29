/** A body in one moment: a rotation and place for each bone, solved from the root outwards, written out as skinning matrices. No three.js in the hot path. */
import { MAX_BONES, PARENTS, type Kind } from './rig';
export const ROW = MAX_BONES * 12;
export class Skeleton {
  readonly n: number; readonly parent: Int8Array; /** joint positions at rest */ readonly rest: Float32Array; /** from the parent's joint */ readonly off: Float32Array;
  constructor(readonly kind: Kind, joints: ArrayLike<number>) { this.parent = PARENTS[kind]; this.n = this.parent.length; this.rest = Float32Array.from(joints); this.off = this.rest.slice(); for (let b = 0; b < this.n; b++) { const p = this.parent[b]; if (p >= 0) for (let k = 0; k < 3; k++) this.off[b * 3 + k] = this.rest[b * 3 + k] - this.rest[p * 3 + k]; } }
  x(b: number) { return this.rest[b * 3]; } y(b: number) { return this.rest[b * 3 + 1]; } z(b: number) { return this.rest[b * 3 + 2]; }
  len(a: number, b: number) { return Math.hypot(this.x(a) - this.x(b), this.y(a) - this.y(b), this.z(a) - this.z(b)); }
}
const t4 = new Float32Array(4), u3 = new Float32Array(3);
/** Everything is in the frame of the group the animals are drawn in: world axes, origin near the camera. */
export class Pose {
  readonly q: Float32Array; readonly p: Float32Array; readonly s: Float32Array;
  constructor(readonly sk: Skeleton) { this.q = new Float32Array(sk.n * 4); this.p = new Float32Array(sk.n * 3); this.s = new Float32Array(sk.n).fill(1); for (let i = 3; i < this.q.length; i += 4) this.q[i] = 1; }
  /** Places a bone from its parent and turns it by pitch (nose up), yaw (towards +Z) and roll (right side down) in its parent's frame. */
  turn(b: number, pitch: number, yaw = 0, roll = 0) { const { q, p, s } = this, a = this.sk.parent[b], o = this.sk.off; rotate(q, a * 4, o[b * 3], o[b * 3 + 1], o[b * 3 + 2]); const k = s[a]; p[b * 3] = p[a * 3] + u3[0] * k; p[b * 3 + 1] = p[a * 3 + 1] + u3[1] * k; p[b * 3 + 2] = p[a * 3 + 2] + u3[2] * k; s[b] = k; if (pitch === 0 && yaw === 0 && roll === 0) { for (let i = 0; i < 4; i++) q[b * 4 + i] = q[a * 4 + i]; return; } euler(pitch, yaw, roll); mulq(q, a * 4, t4, 0, q, b * 4); }
  /** Joint position only; the rotation follows from aim(). */
  place(b: number) { const { q, p, s } = this, a = this.sk.parent[b], o = this.sk.off; rotate(q, a * 4, o[b * 3], o[b * 3 + 1], o[b * 3 + 2]); const k = s[a]; p[b * 3] = p[a * 3] + u3[0] * k; p[b * 3 + 1] = p[a * 3 + 1] + u3[1] * k; p[b * 3 + 2] = p[a * 3 + 2] + u3[2] * k; s[b] = k; }
  /** Turns a bone so the way to `next` points along (x, y, z), with no more twist against `ref` than needed. */
  aim(b: number, next: number, x: number, y: number, z: number, ref: number) {
    const { q } = this, o = this.sk.off, l = Math.hypot(x, y, z) || 1; unrotate(q, ref * 4, x / l, y / l, z / l); const dx = u3[0], dy = u3[1], dz = u3[2], ax = o[next * 3], ay = o[next * 3 + 1], az = o[next * 3 + 2], m = Math.hypot(ax, ay, az) || 1; arc(ax / m, ay / m, az / m, dx, dy, dz); mulq(q, ref * 4, t4, 0, q, b * 4);
  }
  /** Skinning rows of every bone. */
  write(out: Float32Array, at: number) {
    const { q, p, s } = this, r = this.sk.rest; for (let b = 0, n = this.sk.n; b < n; b++, at += 12) {
      const i = b * 4, x = q[i], y = q[i + 1], z = q[i + 2], w = q[i + 3], k = s[b], x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2, a = (1 - yy - zz) * k, c = (xy - wz) * k, d = (xz + wy) * k, e = (xy + wz) * k, f = (1 - xx - zz) * k, g = (yz - wx) * k, h = (xz - wy) * k, j = (yz + wx) * k, l = (1 - xx - yy) * k, rx = r[b * 3], ry = r[b * 3 + 1], rz = r[b * 3 + 2];
      out[at] = a; out[at + 1] = c; out[at + 2] = d; out[at + 3] = p[b * 3] - a * rx - c * ry - d * rz; out[at + 4] = e; out[at + 5] = f; out[at + 6] = g; out[at + 7] = p[b * 3 + 1] - e * rx - f * ry - g * rz; out[at + 8] = h; out[at + 9] = j; out[at + 10] = l; out[at + 11] = p[b * 3 + 2] - h * rx - j * ry - l * rz;
    }
  }
  /** Where a point given at rest is now. */
  point(b: number, x: number, y: number, z: number, o: Float32Array | number[]) { const r = this.sk.rest, k = this.s[b]; rotate(this.q, b * 4, (x - r[b * 3]) * k, (y - r[b * 3 + 1]) * k, (z - r[b * 3 + 2]) * k); o[0] = this.p[b * 3] + u3[0]; o[1] = this.p[b * 3 + 1] + u3[1]; o[2] = this.p[b * 3 + 2] + u3[2]; return o; }
}
function rotate(q: Float32Array, i: number, x: number, y: number, z: number) { const a = q[i], b = q[i + 1], c = q[i + 2], w = q[i + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); u3[0] = x + w * tx + b * tz - c * ty; u3[1] = y + w * ty + c * tx - a * tz; u3[2] = z + w * tz + a * ty - b * tx; }
function unrotate(q: Float32Array, i: number, x: number, y: number, z: number) { const a = -q[i], b = -q[i + 1], c = -q[i + 2], w = q[i + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); u3[0] = x + w * tx + b * tz - c * ty; u3[1] = y + w * ty + c * tx - a * tz; u3[2] = z + w * tz + a * ty - b * tx; }
function mulq(a: Float32Array, i: number, b: Float32Array, j: number, o: Float32Array, k: number) { const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = b[j], by = b[j + 1], bz = b[j + 2], bw = b[j + 3]; o[k] = aw * bx + ax * bw + ay * bz - az * by; o[k + 1] = aw * by - ax * bz + ay * bw + az * bx; o[k + 2] = aw * bz + ax * by - ay * bx + az * bw; o[k + 3] = aw * bw - ax * bx - ay * by - az * bz; }
/** Yaw about Y (positive turns +X towards +Z), then pitch about Z, then roll about X, into t4. */
function euler(pitch: number, yaw: number, roll: number) { const cy = Math.cos(yaw * .5), sy = -Math.sin(yaw * .5), cz = Math.cos(pitch * .5), sz = Math.sin(pitch * .5), cx = Math.cos(roll * .5), sx = Math.sin(roll * .5), ax = sy * sz, ay = sy * cz, az = cy * sz, aw = cy * cz; t4[0] = ax * cx + aw * sx; t4[1] = ay * cx + az * sx; t4[2] = az * cx - ay * sx; t4[3] = aw * cx - ax * sx; }
/** Shortest turn from one unit vector to another, into t4. */
function arc(ax: number, ay: number, az: number, bx: number, by: number, bz: number) { const d = ax * bx + ay * by + az * bz; if (d < -.9999) { const l = Math.hypot(ax, ay) || 1; t4[0] = -ay / l; t4[1] = ax / l; t4[2] = 0; t4[3] = 0; return; } const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, w = 1 + d, l = 1 / Math.sqrt(x * x + y * y + z * z + w * w); t4[0] = x * l; t4[1] = y * l; t4[2] = z * l; t4[3] = w * l; }
/** Rotation whose X, Y, Z axes are the given orthonormal vectors. */
export function basisQuat(o: Float32Array, i: number, fx: number, fy: number, fz: number, ux: number, uy: number, uz: number, rx: number, ry: number, rz: number) { const t = fx + uy + rz; if (t > 0) { const s = .5 / Math.sqrt(t + 1); o[i + 3] = .25 / s; o[i] = (uz - ry) * s; o[i + 1] = (rx - fz) * s; o[i + 2] = (fy - ux) * s; } else if (fx > uy && fx > rz) { const s = 2 * Math.sqrt(1 + fx - uy - rz); o[i + 3] = (uz - ry) / s; o[i] = .25 * s; o[i + 1] = (ux + fy) / s; o[i + 2] = (rx + fz) / s; } else if (uy > rz) { const s = 2 * Math.sqrt(1 + uy - fx - rz); o[i + 3] = (rx - fz) / s; o[i] = (ux + fy) / s; o[i + 1] = .25 * s; o[i + 2] = (ry + uz) / s; } else { const s = 2 * Math.sqrt(1 + rz - fx - uy); o[i + 3] = (fy - ux) / s; o[i] = (rx + fz) / s; o[i + 1] = (ry + uz) / s; o[i + 2] = .25 * s; } }
/** Multiply the root rotation by pitch, yaw, roll. */
export function spin(q: Float32Array, i: number, pitch: number, yaw: number, roll: number) { euler(pitch, yaw, roll); mulq(q, i, t4, 0, q, i); }
export { rotate as rotateBy, unrotate as unrotateBy, u3 as OUT };
/** Two-bone reach. Given the distance and both lengths, how far along and how far aside the middle joint is; writes along, aside. */
export function bend(d: number, a: number, b: number, o: Float32Array) { d = Math.min(d, (a + b) * .999); d = Math.max(d, Math.abs(a - b) * 1.001 + 1e-6); const x = (a * a - b * b + d * d) / (2 * d); o[0] = x; o[1] = Math.sqrt(Math.max(0, a * a - x * x)); }
