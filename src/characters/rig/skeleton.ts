/** Bone indices and per-person skeletons. Pose data is flat typed arrays: 4 floats per quaternion, 3 per position. */
import { NAMES, PARENT, REST_F, REST_M } from './rest';

export const BONES = 64, /** bones animated by clips */ BODY = 52;
export { PARENT };
export const B = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<string, number>;
/** Bones worth animating far away: everything except fingers. */
export const CORE = NAMES.map((n, i) => (i < BODY && !/^[timrp]\d/.test(n) ? i : -1)).filter(i => i >= 0);
export const ALL = NAMES.map((_, i) => i).filter(i => i < BODY);
export const FINGERS = ALL.filter(i => !CORE.includes(i));
/** Last bone (exclusive) of the subtree starting at each bone; children always follow their parent. */
export const END = NAMES.map((_, i) => { let e = i + 1; for (; e < BODY; e++) { let p = e; while (p > i) p = PARENT[p]; if (p !== i) break; } return e; });
export const SIDE = [
  { clav: B.clavL, arm: B.armL, fore: B.foreL, hand: B.handL, thigh: B.thighL, calf: B.calfL, foot: B.footL, toe: B.toeL, z: -1 },
  { clav: B.clavR, arm: B.armR, fore: B.foreR, hand: B.handR, thigh: B.thighR, calf: B.calfR, foot: B.footR, toe: B.toeR, z: 1 },
] as const;

export interface Rest {
  sex: 'm' | 'f'; /** model-space rest rotation and position of every bone */ q: Float32Array; p: Float32Array;
  /** offset from the parent in the parent's frame */ off: Float32Array; /** rest rotation relative to the parent */ local: Float32Array;
  /** thigh + calf + ankle: the unit clips store hip positions and speeds in */ hip: number; thigh: number; calf: number; upper: number; lower: number; /** ankle above the sole */ ankle: number;
}
export function makeRest(rows: ArrayLike<number>, sex: 'm' | 'f'): Rest {
  const q = new Float32Array(BONES * 4), p = new Float32Array(BONES * 3), off = new Float32Array(BONES * 3), local = new Float32Array(BONES * 4);
  for (let b = 0; b < BONES; b++) { for (let i = 0; i < 3; i++) p[b * 3 + i] = rows[b * 7 + i]; for (let i = 0; i < 4; i++) q[b * 4 + i] = rows[b * 7 + 3 + i]; }
  for (let b = 0; b < BONES; b++) {
    const a = PARENT[b], i = b * 4, j = a * 4; if (a < 0) { local.set(q.subarray(0, 4), 0); continue; }
    const x = -q[j], y = -q[j + 1], z = -q[j + 2], w = q[j + 3], X = q[i], Y = q[i + 1], Z = q[i + 2], W = q[i + 3];
    local[i] = w * X + x * W + y * Z - z * Y; local[i + 1] = w * Y - x * Z + y * W + z * X; local[i + 2] = w * Z + x * Y - y * X + z * W; local[i + 3] = w * W - x * X - y * Y - z * Z;
    const dx = p[b * 3] - p[a * 3], dy = p[b * 3 + 1] - p[a * 3 + 1], dz = p[b * 3 + 2] - p[a * 3 + 2], tx = 2 * (y * dz - z * dy), ty = 2 * (z * dx - x * dz), tz = 2 * (x * dy - y * dx);
    off[b * 3] = dx + w * tx + y * tz - z * ty; off[b * 3 + 1] = dy + w * ty + z * tx - x * tz; off[b * 3 + 2] = dz + w * tz + x * ty - y * tx;
  }
  const len = (a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]), thigh = len(B.thighL, B.calfL), calf = len(B.calfL, B.footL);
  return { sex, q, p, off, local, hip: thigh + calf + .1, thigh, calf, upper: len(B.armL, B.foreL), lower: len(B.foreL, B.handL), ankle: p[B.footL * 3 + 1] };
}
export const REST = { m: makeRest(REST_M, 'm'), f: makeRest(REST_F, 'f') };
