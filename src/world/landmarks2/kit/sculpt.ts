/**
 * Modelled figures: blended round limbs turned into a surface (surface nets), with a hand-worked skin. Original poses, no real people or existing works.
 */
import { norm, type Builder, type P2, type V3 } from './builder';

/** Round bar from a to b with its two radii. */
export type Limb = [a: V3, b: V3, ra: number, rb: number];
interface Shape { p: V3[]; n: V3[]; uv: P2[]; tri: number[] }

export function sculpt(limbs: Limb[], cell: number, blend: number, rough: number): Shape {
  const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9]; for (const [a, b, r, q] of limbs) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a[k] - r, b[k] - q); hi[k] = Math.max(hi[k], a[k] + r, b[k] + q); } for (let k = 0; k < 3; k++) { lo[k] -= cell * 2 + rough; hi[k] += cell * 2 + rough; }
  const L = limbs.map(([a, b, r, q]) => { const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; return [a[0], a[1], a[2], d[0], d[1], d[2], 1 / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2] + 1e-9), r, q - r] as const; });
  const f = (x: number, y: number, z: number) => { let m = 1e3; for (const [ax, ay, az, dx, dy, dz, k, r, e] of L) { const px = x - ax, py = y - ay, pz = z - az; let t = (px * dx + py * dy + pz * dz) * k; t = t < 0 ? 0 : t > 1 ? 1 : t; const u = px - dx * t, v = py - dy * t, w = pz - dz * t, d = Math.sqrt(u * u + v * v + w * w) - r - e * t, h = blend - Math.abs(m - d); m = Math.min(m, d); if (h > 0) m -= h * h / (4 * blend); }
    return m + rough * (Math.sin(x * 23 + 3 * Math.sin(y * 11)) * Math.sin(y * 19 + z * 7) * Math.sin(z * 21 + 2 * Math.sin(x * 9)) + .5 * Math.sin(x * 47 + y * 13) * Math.sin(y * 43 + z * 17) * Math.sin(z * 51)); };
  const N = [0, 1, 2].map(k => Math.ceil((hi[k] - lo[k]) / cell)) as V3, [nx, ny, nz] = N, X = nx + 1, Y = ny + 1, F = new Float32Array(X * Y * (nz + 1)).fill(1), at = (i: number, j: number, k: number) => i + X * (j + Y * k), S = 4, far = S * cell * .87 + rough * 1.5;
  for (let k = 0; k <= nz; k += S) for (let j = 0; j <= ny; j += S) for (let i = 0; i <= nx; i += S) { const c = f(lo[0] + (i + 1.5) * cell, lo[1] + (j + 1.5) * cell, lo[2] + (k + 1.5) * cell), all = Math.abs(c) > far + cell; for (let z = k; z < k + S && z <= nz; z++) for (let y = j; y < j + S && y <= ny; y++) for (let x = i; x < i + S && x <= nx; x++) F[at(x, y, z)] = all ? c : f(lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell); }
  const id = new Int32Array(X * Y * (nz + 1)).fill(-1), p: V3[] = [], n: V3[] = [], uv: P2[] = [], tri: number[] = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let sx = 0, sy = 0, sz = 0, c = 0; const v = [0, 1, 2, 3, 4, 5, 6, 7].map(q => F[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]); let neg = 0; for (const q of v) if (q < 0) neg++; if (!neg || neg === 8) continue;
    for (let a = 0; a < 8; a++) for (const e of [1, 2, 4]) { const b = a | e; if (a & e || v[a] < 0 === v[b] < 0) continue; const t = v[a] / (v[a] - v[b]); sx += (a & 1) + (e === 1 ? t : 0); sy += (a >> 1 & 1) + (e === 2 ? t : 0); sz += (a >> 2) + (e === 4 ? t : 0); c++; }
    const q: V3 = [lo[0] + (i + sx / c) * cell, lo[1] + (j + sy / c) * cell, lo[2] + (k + sz / c) * cell], h = cell * .5; id[at(i, j, k)] = p.length; p.push(q); n.push(norm([f(q[0] + h, q[1], q[2]) - f(q[0] - h, q[1], q[2]), f(q[0], q[1] + h, q[2]) - f(q[0], q[1] - h, q[2]), f(q[0], q[1], q[2] + h) - f(q[0], q[1], q[2] - h)])); uv.push([q[0] + q[2] * .7, q[1]]); }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) tri.push(a, c, b, a, d, c); else tri.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) { const o = F[at(i, j, k)] < 0; if (o !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !o); if (o !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !o); if (o !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !o); }
  return { p, n, uv, tri };
}

/** Joints of a body about 1.9 m tall: x forward, z to its right. Order: hips L R, knees, ankles, shoulders, neck, head, elbows, hands. */
export type Pose = [hl: V3, hr: V3, kl: V3, kr: V3, al: V3, ar: V3, sl: V3, sr: V3, neck: V3, head: V3, el: V3, er: V3, wl: V3, wr: V3];
export const POSES: Record<string, Pose> = {
  reach: [[0, .98, -.1], [0, 1, .1], [.1, .54, -.14], [-.06, .54, .14], [.02, .08, -.2], [-.24, .1, .16], [-.06, 1.5, -.2], [-.08, 1.52, .2], [-.08, 1.58, 0], [-.06, 1.76, .02], [-.02, 1.82, -.26], [.12, 1.76, .3], [.06, 2.12, -.12], [.34, 1.98, .2]],
  stride: [[0, .95, -.1], [0, .96, .1], [.36, .62, -.12], [-.2, .54, .12], [.5, .12, -.12], [-.56, .16, .1], [.16, 1.44, -.2], [.2, 1.46, .18], [.22, 1.52, 0], [.33, 1.68, .02], [-.06, 1.2, -.36], [.42, 1.2, .32], [-.26, .98, -.3], [.62, 1.34, .18]],
  crouch: [[-.16, .34, -.12], [-.16, .34, .12], [.26, .66, -.16], [.3, .6, .16], [.16, .1, -.14], [.2, .1, .16], [.08, .86, -.2], [.1, .84, .2], [.16, .9, 0], [.32, .92, .04], [.36, .7, -.26], [.42, .6, .26], [.44, .38, -.06], [.36, .34, .1]],
  turn: [[0, .97, -.1], [.02, 1, .1], [.14, .54, -.12], [-.04, .54, .16], [.04, .08, -.16], [-.06, .08, .26], [.12, 1.48, -.14], [-.12, 1.52, .16], [0, 1.58, .02], [-.02, 1.76, .08], [.16, 1.78, -.3], [-.3, 1.3, .32], [-.06, 1.92, -.16], [-.1, 1.06, .3]],
  bow: [[-.1, .96, -.1], [-.1, .97, .1], [.06, .52, -.14], [0, .52, .16], [-.02, .08, -.16], [-.1, .08, .2], [.36, 1.3, -.18], [.38, 1.28, .2], [.44, 1.32, .02], [.58, 1.2, .06], [.42, .98, -.24], [.46, .96, .22], [.38, .68, -.12], [.52, .66, .12]],
  recline: [[-.1, .2, -.06], [-.12, .36, .06], [.34, .3, -.02], [.3, .56, .12], [.66, .1, .02], [.5, .12, .22], [-.56, .5, -.14], [-.5, .66, .14], [-.6, .68, 0], [-.7, .84, .04], [-.74, .22, -.3], [-.2, .62, .28], [-.44, .12, -.34], [.06, .54, .3]],
  kneel: [[-.06, .54, -.1], [-.04, .56, .1], [.36, .56, -.14], [.08, .12, .14], [.32, .1, -.14], [-.38, .12, .14], [0, 1.08, -.2], [.02, 1.1, .2], [.02, 1.16, 0], [.08, 1.34, 0], [.26, 1.16, -.3], [.28, 1.28, .26], [.48, 1.36, -.12], [.5, 1.44, .1]],
  stand: [[0, .97, -.1], [0, .99, .1], [.08, .53, -.12], [-.02, .54, .12], [.02, .08, -.13], [-.06, .08, .18], [-.02, 1.5, -.2], [0, 1.52, .2], [0, 1.58, 0], [.05, 1.76, 0], [.08, 1.2, -.3], [.12, 1.22, .28], [.24, 1.3, .02], [.24, 1.2, -.08]],
  sit: [[-.1, .78, -.12], [-.1, .78, .12], [.4, .8, -.2], [.42, .76, .2], [.34, .2, -.2], [.44, .18, .16], [-.12, 1.32, -.22], [-.12, 1.32, .22], [-.1, 1.4, 0], [-.05, 1.6, .02], [.04, 1.04, -.36], [.0, 1.02, .38], [.34, .92, -.26], [.26, 1.2, .26]],
};
export function body(j: Pose, robe = false): Limb[] {
  const [hl, hr, kl, kr, al, ar, sl, sr, neck, head, el, er, wl, wr] = j, mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], H = mix(hl, hr, .5), S = mix(sl, sr, .5), waist = mix(H, S, .42), rib = mix(H, S, .74), L: Limb[] = [[hl, hr, .115, .115], [H, waist, .13, .105], [mix(rib, sl, .3), mix(rib, sr, .3), .135, .135], [waist, rib, .11, .14], [mix(sl, S, .1), mix(sr, S, .1), .085, .085], [S, neck, .1, .062], [neck, mix(neck, head, .5), .058, .062], [mix(neck, head, .72), mix(neck, head, 1.12), .083, .09]];
  const side = (h: V3, k: V3, a: V3, s: V3, e: V3, w: V3) => { const toe: V3 = [a[0] + .17, a[1] - .035, a[2] + (a[2] > 0 ? .03 : -.03)]; L.push([h, mix(h, k, .55), .105, .092], [mix(h, k, .5), k, .09, .06], [k, mix(k, a, .35), .056, .064], [mix(k, a, .3), a, .062, .036], [a, toe, .045, .034], [s, mix(s, e, .5), .066, .056], [mix(s, e, .45), e, .056, .042], [e, mix(e, w, .4), .044, .046], [mix(e, w, .35), w, .045, .028], [w, [w[0] + (w[0] - e[0]) * .3, w[1] + (w[1] - e[1]) * .3, w[2] + (w[2] - e[2]) * .3], .034, .026]); }; side(hl, kl, al, sl, el, wl); side(hr, kr, ar, sr, er, wr);
  if (robe) L.push([hl, kl, .17, .15], [hr, kr, .17, .15], [mix(hl, hr, .5), mix(kl, kr, .5), .16, .14], [kl, [al[0], .08, al[2]], .14, .15], [kr, [ar[0], .08, ar[2]], .14, .16], [mix(kl, kr, .5), [al[0], .06, 0], .1, .13], [sl, wl, .09, .06], [mix(sl, hr, .1), hr, .1, .12], [H, S, .17, .15]); return L;
}
const cache = new Map<string, Shape>();
/** Bronze or marble body at (x, y, z) facing `yaw`. */
export function figure(b: Builder, mat: string, pose: string, x: number, y: number, z: number, yaw: number, o: { size?: number; flip?: boolean; rock?: boolean; robe?: boolean; cell?: number } = {}) {
  const s = o.size ?? 1; if (b.solid) b.at(x, y, z, yaw, () => b.blockBox(-.35 * s, 0, -.3 * s, .35 * s, 1.7 * s, .3 * s)); if (!b.visual) return;
  const cell = b.lod ? .1 : o.cell ?? .035, key = [pose, cell, o.flip, o.rock, o.robe].join(); let q = cache.get(key); if (!q) { const f = o.flip ? -1 : 1, P = POSES[pose].map(p => [p[0], p[1], p[2] * f] as V3) as Pose, L = body(P, o.robe); if (o.rock && pose === 'recline') L.push([[-.72, .02, -.2], [.1, .02, .05], .12, .14], [[-.2, .04, .1], [.68, .0, .12], .13, .08], [[-.4, .06, -.05], [-.05, .1, 0], .12, .12]); else if (o.rock) for (let i = 0; i < 7; i++) { const a = i * 2.4, r = .1 + .26 * ((i * .37) % 1), t = i % 2 ? P[4] : P[5]; L.push([[t[0] + Math.cos(a) * r, .0, t[2] + Math.sin(a) * r], [t[0] + Math.cos(a) * r * .5, .02, t[2] + Math.sin(a) * r * .5], .06, .05]); } q = sculpt(L, cell, .055, b.lod ? 0 : .007); cache.set(key, q); }
  b.withSolid(() => b.at(x, y, z, yaw, () => b.mesh(mat, q!.p.map(p => [p[0] * s, p[1] * s, p[2] * s] as V3), q!.n, q!.uv, q!.tri)), false);
}
