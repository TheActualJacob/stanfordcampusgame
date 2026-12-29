/** Mesh accumulator plus the two primitives every plant is made of: tapered tubes (bark) and bent leaf cards. */
import { add, carry, clamp, cross, dist, dot, len, lerp, mad, mix, mul, noise, norm, perp, rot, smooth, sub, type V } from './util';
import { BARK0 } from '../../../../src/world/vegetation/species';
export class Mesh {
  p: number[] = []; n: number[] = []; uv: number[] = []; /** layer, ao 0..1, sway 0..1, random 0..1 */ d: number[] = []; /** offset from the card's anchor (metres), and rank 0..1: cards with a high rank shrink away first with distance */ o: number[] = []; idx: number[] = []; /** first index that belongs to leaves; before it wood and litter */ split = 0;
  get tris() { return this.idx.length / 3; } get verts() { return this.p.length / 3; }
  v(p: V, n: V, u: number, v: number, layer: number, ao: number, sway: number, rnd: number, off?: V, rank = 0) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(u, v); this.d.push(layer, clamp(ao), clamp(sway), clamp(rnd)); this.o.push(off ? off[0] : 0, off ? off[1] : 0, off ? off[2] : 0, rank); return this.p.length / 3 - 1; }
  t(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  bounds() { const lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9]; for (let i = 0; i < this.p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], this.p[i]); hi[i % 3] = Math.max(hi[i % 3], this.p[i]); } return { lo, hi }; }
}
export interface TubeOpt { layer: number; sides: number; /** metres covered by one texture repeat */ tex: number; /** sway weight per point */ sway?: number[]; ao?: (p: V, n: V) => number; flare?: number; lobes?: number; lobeDepth?: number; seed?: number; cap?: boolean; bump?: number; vOff?: number; /** surface roots: the foot of the tube is drawn out into ridges that run into the soil */ roots?: { a: number; w: number; reach: number }[] }
/** Tapered tube through pts with radius r[i]. */
export function tube(m: Mesh, pts: V[], r: number[], o: TubeOpt) {
  const k = pts.length; if (k < 2) return; const s = o.sides, seed = o.seed ?? 0; let T = norm(sub(pts[1], pts[0])), N = perp(T), L = 0;
  let rAvg = 0; for (const x of r) rAvg += x / k; const nU = Math.max(1, Math.round((2 * Math.PI * Math.max(rAvg, r[0] * .8)) / o.tex)), vS = nU / (2 * Math.PI * Math.max(rAvg, r[0] * .8)), rnd = (seed * .618034) % 1, base = m.verts;
  for (let i = 0; i < k; i++) {
    const t = i === 0 ? sub(pts[1], pts[0]) : i === k - 1 ? sub(pts[k - 1], pts[k - 2]) : add(norm(sub(pts[i + 1], pts[i])), norm(sub(pts[i], pts[i - 1]))); T = norm(t); N = carry(N, T); const B = cross(T, N); if (i) L += dist(pts[i], pts[i - 1]);
    const h = pts[i][1], fl = o.flare ? 1 + o.flare * Math.exp(-Math.max(0, h) / .42) + o.flare * .35 * Math.exp(-Math.max(0, h) / 1.6) : 1;
    for (let j = 0; j <= s; j++) {
      const a = ((j % s) / s) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), dir: V = [N[0] * c + B[0] * q, N[1] * c + B[1] * q, N[2] * c + B[2] * q]; let R = r[i] * fl;
      if (o.lobes) R *= 1 + (o.lobeDepth ?? .1) * (Math.sin(a * o.lobes + seed + h * .35) * .6 + Math.sin(a * (o.lobes * 2 + 1) + seed * 2.3 - h * .5) * .4) * (1 + (o.flare ? 1.8 * Math.exp(-Math.max(0, h) / .6) : 0));
      if (o.bump) R += o.bump * noise(c * 2.1 + seed, L * 2.3, q * 2.1, 7);
      if (o.roots) for (const q of o.roots) { const da = Math.atan2(Math.sin(a - q.a - h * .4), Math.cos(a - q.a - h * .4)), wd = q.w * (1 + 1.6 * clamp(h / .7)); R += q.reach * Math.exp(-((da / wd) ** 2)) * (.72 * Math.exp(-Math.max(0, h) / .055) + .28 * Math.exp(-Math.max(0, h) / .34)); }
      const p = mad(pts[i], dir, R); m.v(p, dir, (j / s) * nU, (o.vOff ?? 0) + L * vS, BARK0 + o.layer, o.ao ? o.ao(p, dir) : 1, o.sway?.[i] ?? 0, rnd);
    }
  }
  if (o.roots) { // the surface now turns well away from the axis: take normals and texture length from the surface itself
    const at = (i: number, j: number) => (base + i * (s + 1) + ((j + s) % s)) * 3, P = (k: number): V => [m.p[k], m.p[k + 1], m.p[k + 2]], N2: V[] = []; for (let i = 0; i < k; i++) for (let j = 0; j <= s; j++) { const u = sub(P(at(Math.min(k - 1, i + 1), j)), P(at(Math.max(0, i - 1), j))), w = sub(P(at(i, j + 1)), P(at(i, j - 1))), n = norm(cross(w, u)), old = base + i * (s + 1) + j, dir: V = [m.n[old * 3], m.n[old * 3 + 1], m.n[old * 3 + 2]]; N2.push(dot(n, dir) < 0 ? mul(n, -1) : n); }
    for (let j = 0; j <= s; j++) { let v = o.vOff ?? 0; for (let i = k - 1; i >= 0; i--) { const q = base + i * (s + 1) + j; if (i < k - 1) v += dist(P(at(i, j)), P(at(i + 1, j))) * vS; m.uv[q * 2 + 1] = -v; const n = N2[i * (s + 1) + j]; m.n[q * 3] = n[0]; m.n[q * 3 + 1] = n[1]; m.n[q * 3 + 2] = n[2]; if (o.ao) m.d[q * 4 + 1] = clamp(o.ao(P(q * 3), n)); } }
  }
  for (let i = 0; i < k - 1; i++) for (let j = 0; j < s; j++) { const a = base + i * (s + 1) + j, b = a + 1, c = a + s + 1, d = c + 1; m.t(a, c, b); m.t(b, c, d); }
  if (o.cap) { const c = m.v(mad(pts[k - 1], T, r[k - 1] * .5), T, .5, .5, BARK0 + o.layer, 0.8, o.sway?.[k - 1] ?? 0, rnd), e = base + (k - 1) * (s + 1); for (let j = 0; j < s; j++) m.t(e + j, c, e + j + 1); }
}
export interface CardOpt { layer: number; /** uv rect: u0, v0, u1, v1; v0 is the stem end */ rect: [number, number, number, number]; w: number; l: number; /** fold across the midrib, 0..1 */ fold?: number; /** tip droop in radians */ bend?: number; segs?: number; /** quads across: 1 flat, 2 folded */ across?: 1 | 2; normal: (p: V, face: V) => V; ao: (p: V) => number; sway: number; rnd: number; swayBase?: number; taper?: number; rank?: number; /** shrink about this point instead of the stem */ anchor?: V }
/** Leaf card: base at p, growing along dir, facing up. */
export function card(m: Mesh, p: V, dir: V, up: V, o: CardOpt) {
  let D = norm(dir), U = norm(mad(up, D, -dot(up, D))); if (len(U) < .5) U = perp(D); const S = cross(D, U), segs = o.segs ?? 1, ac = o.across ?? 1, [u0, v0, u1, v1] = o.rect, base = m.verts; let c = p; const anchor = o.anchor ?? p, step = o.l / segs, fold = o.fold ?? 0;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, w = o.w * (o.taper ? 1 - o.taper * t : 1), sw = mix(o.swayBase ?? o.sway * .6, o.sway, t);
    for (let j = 0; j <= ac; j++) { const e = (j / ac) * 2 - 1, mid = ac === 2 && j === 1, q = mad(mad(c, S, e * w * .5 * (1 - fold * .25)), U, ac === 2 ? (mid ? 0 : fold * w * .28) : 0), f = ac === 2 && !mid ? norm(mad(U, S, -e * fold * .9)) : U; m.v(q, o.normal(q, f), mix(u0, u1, j / ac), mix(v0, v1, t), o.layer, o.ao(q), sw, o.rnd, sub(q, anchor), o.rank ?? 0); }
    if (i < segs) { c = mad(c, D, step); if (o.bend) { const a = -o.bend / segs; D = rot(D, S, a); U = rot(U, S, a); } }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < ac; j++) { const a = base + i * (ac + 1) + j, b = a + 1, c2 = a + ac + 1, d = c2 + 1; m.t(a, b, c2); m.t(b, d, c2); }
}
/** Put rings where a straight trunk meets the ground, so the root flare has something to bend. */
export function rings(p: V[], r: number[], sw: number[], ys: number[]) { for (const y of ys) for (let i = 0; i < p.length - 1; i++) { const a = p[i][1], b = p[i + 1][1]; if (b - a < .04 || y <= a + .02 || y >= b - .02) continue; const t = (y - a) / (b - a); p.splice(i + 1, 0, lerp(p[i], p[i + 1], t)); r.splice(i + 1, 0, mix(r[i], r[i + 1], t)); sw.splice(i + 1, 0, mix(sw[i], sw[i + 1], t)); break; } }
/** Needles, dead leaves and soil around a trunk: a low mound that sinks into the ground at its rim. tile = quarter of the litter layer. */
export function skirt(m: Mesh, layer: number, tile: number, foot: number, R: number, rise: number, seed: number, lod: number) {
  const n = lod ? 10 : 20, q = lod ? [.12, .6, 1] : [.12, .3, .5, .75, 1], [cu, cv] = [[.25, .75], [.75, .75], [.25, .25], [.75, .25]][tile], b = m.verts;
  for (const k of q) for (let j = 0; j <= n; j++) { const a = ((j % n) / n) * 6.2832, d = mix(foot * .7, R, k) * (1 + .1 * noise(Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0, seed)), y = rise * (1 - k) ** 1.6 + .022 * (1 - k ** 6) + .012 * noise(Math.cos(a) * d * 2, Math.sin(a) * d * 2, 0, seed + 3) - .012, p: V = [Math.cos(a) * d, y, Math.sin(a) * d]; m.v(p, norm([Math.cos(a) * rise * (1 - k), .8, Math.sin(a) * rise * (1 - k)]), cu + Math.cos(a) * k * .244, cv + Math.sin(a) * k * .244, layer, mix(.45, 1, smooth(foot, foot + .6, d)), 0, .5); }
  for (let i = 0; i < q.length - 1; i++) for (let j = 0; j < n; j++) { const a = b + i * (n + 1) + j, c = a + 1, d = a + n + 1, e = d + 1; m.t(a, c, d); m.t(c, e, d); }
}
/** Ramer-Douglas-Peucker on a polyline with radii. */
export function simplify(p: V[], r: number[], eps: number): { p: V[]; r: number[] } {
  if (p.length < 3) return { p, r }; const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const st: [number, number][] = [[0, p.length - 1]];
  while (st.length) { const [a, b] = st.pop()!; let bd = 0, bi = -1; const d = sub(p[b], p[a]), L2 = dot(d, d) || 1e-9; for (let i = a + 1; i < b; i++) { const t = clamp(dot(sub(p[i], p[a]), d) / L2), q = dist(p[i], mad(p[a], d, t)) + Math.abs(r[i] - mix(r[a], r[b], t)) * .7; if (q > bd) { bd = q; bi = i; } } if (bi > 0 && bd > eps * Math.max(.35, Math.sqrt(r[bi] / .08))) { keep[bi] = 1; st.push([a, bi], [bi, b]); } }
  const op: V[] = [], or: number[] = []; for (let i = 0; i < p.length; i++) if (keep[i]) { op.push(p[i]); or.push(r[i]); } return { p: op, r: or };
}
/** Leaf density voxels: ambient visibility and outward normals for foliage. */
export class Canopy {
  private g: Float32Array; private nx: number; private ny: number; private nz: number; private dirs: { d: V; w: number }[] = [];
  constructor(private lo: V, hi: V, private s: number, private k: number) { this.lo = sub(lo, [s * 2, s * 2, s * 2]); this.nx = Math.ceil((hi[0] - this.lo[0]) / s) + 3; this.ny = Math.ceil((hi[1] - this.lo[1]) / s) + 3; this.nz = Math.ceil((hi[2] - this.lo[2]) / s) + 3; this.g = new Float32Array(this.nx * this.ny * this.nz);
    const n = 26; for (let i = 0; i < n; i++) { const y = 1 - ((i + .5) / n) * 1.5, a = i * 2.39996, q = Math.sqrt(Math.max(0, 1 - y * y)); this.dirs.push({ d: [q * Math.cos(a), y, q * Math.sin(a)], w: .35 + .65 * Math.max(0, y) }); } }
  /** Trilinear splat of leaf area (m²). */
  put(p: V, area: number) { const x = (p[0] - this.lo[0]) / this.s - .5, y = (p[1] - this.lo[1]) / this.s - .5, z = (p[2] - this.lo[2]) / this.s - .5, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), v = area / this.s ** 3; for (let c = 0; c < 8; c++) { const a = c & 1, b = (c >> 1) & 1, e = c >> 2, w = (a ? x - i : 1 - x + i) * (b ? y - j : 1 - y + j) * (e ? z - k : 1 - z + k); const q = this.at(i + a, j + b, k + e); if (q >= 0) this.g[q] += v * w; } }
  private at(i: number, j: number, k: number) { return i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz ? -1 : (k * this.ny + j) * this.nx + i; }
  density(p: V): number { const x = (p[0] - this.lo[0]) / this.s - .5, y = (p[1] - this.lo[1]) / this.s - .5, z = (p[2] - this.lo[2]) / this.s - .5, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let v = 0; for (let c = 0; c < 8; c++) { const a = c & 1, b = (c >> 1) & 1, e = c >> 2, q = this.at(i + a, j + b, k + e); if (q >= 0) v += this.g[q] * (a ? x - i : 1 - x + i) * (b ? y - j : 1 - y + j) * (e ? z - k : 1 - z + k); } return v; }
  /** Sky visibility 0..1 (leaf area absorption along 26 directions). */
  sky(p: V, n?: V): number { let s = 0, w = 0; for (const { d, w: q } of this.dirs) { const f = n ? Math.max(0, dot(n, d) * .8 + .2) : 1; if (!f) continue; let a = 0; for (let t = this.s * .7; t < this.s * 26; t += this.s) { const c = mad(p, d, t); if (c[1] < -.5) { a += 3; break; } a += this.density(c) * this.s; if (a * this.k > 5) break; } s += q * f * Math.exp(-a * this.k); w += q * f; } return w ? s / w : 1; }
  /** Direction of falling density. */
  out(p: V): V { const e = this.s * 1.3; return [this.density([p[0] - e, p[1], p[2]]) - this.density([p[0] + e, p[1], p[2]]), this.density([p[0], p[1] - e, p[2]]) - this.density([p[0], p[1] + e, p[2]]), this.density([p[0], p[1], p[2] - e]) - this.density([p[0], p[1], p[2] + e])]; }
}
export { mul };
