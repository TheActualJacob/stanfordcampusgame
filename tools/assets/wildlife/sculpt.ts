/**
 * A small sculpting kit. A body is a smooth union of rounded cones and ellipsoids, each tied to a bone; it is meshed with surface nets, pulled
 * onto the exact surface, painted by a function of the rest position, and reduced to the wanted number of triangles. Thin things (feathers,
 * ears, claws, eyes) are added as explicit patches. Everything is deterministic and needs no outside models.
 */
import { MeshoptSimplifier } from 'meshoptimizer';
import { MAT, type Mat } from '../../../src/wildlife/rig.ts';
export type V = [number, number, number];
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k], mad = (a: V, b: V, k: number): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V) => Math.hypot(a[0], a[1], a[2]), norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], mix = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Rotate v about a unit axis. */
export const rot = (v: V, k: V, a: number): V => { const c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
const h3 = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Value noise 0..1. */
export function noise(x: number, y: number, z: number) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), w = s(z - k), g = (a: number, b: number, c: number) => h3(i + a, j + b, k + c); return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), u), mix(g(0, 1, 0), g(1, 1, 0), u), v), mix(mix(g(0, 0, 1), g(1, 0, 1), u), mix(g(0, 1, 1), g(1, 1, 1), u), v), w); }
export type Rgb = [number, number, number];
/** '#rrggbb' to sRGB 0..1. */
export const hex = (s: string): Rgb => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255) as Rgb;
export const tint = (a: Rgb, b: Rgb, t: number): Rgb => { t = clamp(t); return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; };

export interface Paint { c: Rgb; mat?: Mat; /** hair length, m */ fur?: number; /** 0..1, 1 = shiny */ gloss?: number }
export interface Prim {
  a: V; b: V; ra: number; rb: number; /** squash along world axes about the middle */ s?: V; /** blend radius */ k: number; /** bone at a, and at b if different */ bone: string; bone2?: string; /** the way from bone to bone2, if it is not the way from a to b */ along?: [V, V]; /** for paint and hair direction */ part: string;
  /** 1 = exists on both sides; written for the right side, '*' in the bone name becomes L or R */ pair?: boolean; cut?: boolean; /** how far its bone reaches into its neighbours, in blend radii */ reach?: number;
}
const D = (p: V, q: Prim): number => {
  let [x, y, z] = p, f = 1; if (q.s) { const c: V = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2, (q.a[2] + q.b[2]) / 2]; x = c[0] + (x - c[0]) / q.s[0]; y = c[1] + (y - c[1]) / q.s[1]; z = c[2] + (z - c[2]) / q.s[2]; f = Math.min(q.s[0], q.s[1], q.s[2]); if (f > .999) f = 1; }
  const bx = q.b[0] - q.a[0], by = q.b[1] - q.a[1], bz = q.b[2] - q.a[2], l2 = bx * bx + by * by + bz * bz, px = x - q.a[0], py = y - q.a[1], pz = z - q.a[2]; if (l2 < 1e-12) return (Math.hypot(px, py, pz) - q.ra) * f;
  // iq's round cone
  const rr = q.ra - q.rb, a2 = l2 - rr * rr, il2 = 1 / l2, yy = px * bx + py * by + pz * bz, zz = yy - l2, ex = px * l2 - bx * yy, ey = py * l2 - by * yy, ez = pz * l2 - bz * yy, x2 = ex * ex + ey * ey + ez * ez, y2 = yy * yy * l2, z2 = zz * zz * l2, k = Math.sign(rr) * rr * rr * x2;
  if (a2 <= 0) return (rr > 0 ? Math.hypot(px, py, pz) - q.ra : Math.hypot(px - bx, py - by, pz - bz) - q.rb) * f;
  if (Math.sign(zz) * a2 * z2 > k) return (Math.sqrt(x2 + z2) * il2 - q.rb) * f; if (Math.sign(yy) * a2 * y2 < k) return (Math.sqrt(x2 + y2) * il2 - q.ra) * f; return ((Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - q.ra) * f;
};
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; }, smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
/** Everything about a vertex that is not topology. */
export interface Vert { p: V; n: V; c: Rgb; mat: number; fur: number; gloss: number; ao: number; u: number; v: number; bones: [number, number][] }
export class Mesh { v: Vert[] = []; idx: number[] = []; get tris() { return this.idx.length / 3; } push(x: Vert) { this.v.push(x); return this.v.length - 1; } tri(a: number, b: number, c: number) { this.idx.push(a, b, c); } append(m: Mesh) { const o = this.v.length; this.v.push(...m.v); for (const i of m.idx) this.idx.push(i + o); return this; } }
/** Hair runs along `dir`; the pattern is wrapped round the axis with its seam towards `seam`. */
export interface Flow { at: V; dir: V; seam: V; /** radius the wrapped coordinate is measured at */ r: number }

export class Body {
  prims: Prim[] = []; flows: Record<string, Flow> = {};
  names: readonly string[]; paint: (p: V, n: V, part: string, near: (part: string) => number) => Paint; cell: number;
  constructor(names: readonly string[], paint: (p: V, n: V, part: string, near: (part: string) => number) => Paint, cell: number) { this.names = names; this.paint = paint; this.cell = cell; }
  cone(part: string, bone: string, a: V, b: V, ra: number, rb: number, k: number, o: Partial<Prim> = {}) { this.prims.push({ a, b, ra, rb, k, bone, part, ...o }); return this; }
  ball(part: string, bone: string, a: V, r: number, s: V, k: number, o: Partial<Prim> = {}) { this.prims.push({ a, b: a, ra: r, rb: r, s, k, bone, part, ...o }); return this; }
  flow(part: string, at: V, dir: V, seam: V, r: number) { this.flows[part] = { at, dir: norm(dir), seam: norm(seam), r }; return this; }
  dist(p: V, list: Prim[] = this.prims): number { const q: V = [p[0], p[1], Math.abs(p[2])]; let d = 1e9; for (const m of list) { const e = D(m.pair ? q : p, m); d = m.cut ? smax(d, -e, m.k) : d > 1e8 ? e : smin(d, e, m.k); } return d; }
  normal(p: V, e = this.cell * .6): V { const f = (x: number, y: number, z: number) => this.dist([p[0] + x, p[1] + y, p[2] + z]); return norm([f(e, 0, 0) - f(-e, 0, 0), f(0, e, 0) - f(0, -e, 0), f(0, 0, e) - f(0, 0, -e)]); }
  private bone(b: string, left: boolean) { const i = this.names.indexOf(b.replace('*', left ? 'L' : 'R')); if (i < 0) throw new Error('no bone ' + b); return i; }
  /** Bone weights, the part this point belongs to most, and how far the other parts are. */
  private skin(p: V): { bones: Skin; part: string; near: Map<string, number> } {
    const w = new Map<number, number>(), near = new Map<string, number>(), list: { b: number; d: number; w: number; s: number }[] = []; let best = 1e9, part = '';
    for (const m of this.prims) if (!m.cut) for (const side of m.pair ? [1, -1] : [1]) {
      const q: V = [p[0], p[1], p[2] * side], d = D(q, m), s = m.k * (m.reach ?? .3) + this.cell * .4; if (d < best) { best = d; part = m.part; } if (d < (near.get(m.part) ?? 1e9)) near.set(m.part, d); let t = 0;
      if (m.bone2) { const [from, to] = m.along ?? [m.a, m.b], ab = sub(to, from); t = smooth(.1, .9, dot(sub(q, from), ab) / (dot(ab, ab) || 1)); list.push({ b: this.bone(m.bone2, side < 0), d, w: t, s }); } list.push({ b: this.bone(m.bone, side < 0), d, w: 1 - t, s });
    }
    for (const e of list) { const x = e.w * (Math.exp(-(e.d - best) / e.s) - .05) / .95; /* ends after three reaches: a trace of thigh in the toes would show at a gallop */ if (x > .004) w.set(e.b, (w.get(e.b) ?? 0) + x); }
    return { bones: top([...w], 10), part, near };
  }
  /** how many times bone weights are averaged with their neighbours: more for bodies with fine cells */ soft = 6;
  private raw: { P: Float64Array; idx: Uint32Array } | null = null;
  /** Surface nets on a grid that is only evaluated near the surface. */
  private mesh() {
    if (this.raw) return this.raw; const h = this.cell, lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9]; for (const m of this.prims) { if (m.cut) continue; for (const side of m.pair ? [1, -1] : [1]) for (const [q, r] of [[m.a, m.ra], [m.b, m.rb]] as [V, number][]) for (let i = 0; i < 3; i++) { const c = (m.a[i] + m.b[i]) / 2, s = m.s?.[i] ?? 1, v = (c + (q[i] - c) * s) * (i === 2 ? side : 1), R = r * s; lo[i] = Math.min(lo[i], v - R - 3 * h); hi[i] = Math.max(hi[i], v + R + 3 * h); } }
    const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1, F = new Float32Array(nx * ny * nz), S = 6, diag = h * S * .87;
    for (let k = 0; k < nz; k += S) for (let j = 0; j < ny; j += S) for (let i = 0; i < nx; i += S) {
      const c: V = [lo[0] + (i + S / 2) * h, lo[1] + (j + S / 2) * h, lo[2] + (k + S / 2) * h], d0 = this.dist(c), far = Math.abs(d0) > diag * 2.6, q: V = [c[0], c[1], Math.abs(c[2])], list = far ? this.prims : this.prims.filter(m => m.cut || D(m.pair ? q : c, m) < Math.max(d0, 0) + diag * 2.8 + m.k);
      for (let z = k; z < Math.min(nz, k + S); z++) for (let y = j; y < Math.min(ny, j + S); y++) for (let x = i; x < Math.min(nx, i + S); x++) F[(z * ny + y) * nx + x] = far ? d0 : this.dist([lo[0] + x * h, lo[1] + y * h, lo[2] + z * h], list);
    }
    const id = new Int32Array(nx * ny * nz).fill(-1), P: number[] = [], idx: number[] = [], at = (x: number, y: number, z: number) => (z * ny + y) * nx + x;
    for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
      let m = 0; for (let q = 0; q < 8; q++) if (F[at(x + (q & 1), y + ((q >> 1) & 1), z + (q >> 2))] < 0) m |= 1 << q; if (m === 0 || m === 255) continue; let c = 0, sx = 0, sy = 0, sz = 0;
      for (const [a, b] of EDGES) { if (((m >> a) & 1) === ((m >> b) & 1)) continue; const fa = F[at(x + (a & 1), y + ((a >> 1) & 1), z + (a >> 2))], fb = F[at(x + (b & 1), y + ((b >> 1) & 1), z + (b >> 2))], t = fa / (fa - fb); sx += mix(a & 1, b & 1, t); sy += mix((a >> 1) & 1, (b >> 1) & 1, t); sz += mix(a >> 2, b >> 2, t); c++; }
      let p: V = [lo[0] + (x + sx / c) * h, lo[1] + (y + sy / c) * h, lo[2] + (z + sz / c) * h]; for (let it = 0; it < 3; it++) { const d = this.dist(p); if (Math.abs(d) > h) break; p = mad(p, this.normal(p), -d * .9); } id[at(x, y, z)] = P.length / 3; P.push(...p);
    }
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const a = F[at(x, y, z)] < 0; for (let ax = 0; ax < 3; ax++) { const b = F[at(x + +(ax === 0), y + +(ax === 1), z + +(ax === 2))] < 0; if (a === b) continue; const o = (u: number, v: number) => (ax === 0 ? id[at(x, y - u, z - v)] : ax === 1 ? id[at(x - v, y, z - u)] : id[at(x - u, y - v, z)]), q = [o(0, 0), o(1, 0), o(1, 1), o(0, 1)]; if (q.some(i => i < 0)) continue; a ? idx.push(q[0], q[1], q[2], q[0], q[2], q[3]) : idx.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
    }
    return (this.raw = { P: Float64Array.from(P), idx: Uint32Array.from(idx) });
  }
  private full: { pos: Float32Array; vert: { n: V; paint: Paint; part: string; bones: [number, number][]; ao: number }[]; idx: Uint32Array; at: Float32Array } | null = null;
  private prepare() {
    if (this.full) return this.full; const { P, idx } = this.mesh(), n = P.length / 3, pos = Float32Array.from(P), vert: NonNullable<typeof this.full>['vert'] = [], at = new Float32Array(n * 10), size = Math.max(...[0, 1, 2].map(i => { let a = 1e9, b = -1e9; for (let q = i; q < P.length; q += 3) { a = Math.min(a, P[q]); b = Math.max(b, P[q]); } return b - a; }));
    for (let i = 0; i < n; i++) { const p: V = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], nn = this.normal(p), s = this.skin(p), paint = this.paint(p, nn, s.part, k => s.near.get(k) ?? 1e9); let ao = 0; for (const q of [.012, .03, .07, .14]) ao += clamp(this.dist(mad(p, nn, q * size)) / (q * size)); vert.push({ n: nn, paint, part: s.part, bones: s.bones, ao: clamp(.18 + .82 * ao / 4) ** 1.1 }); at.set([nn[0], nn[1], nn[2], paint.c[0], paint.c[1], paint.c[2]], i * 10); }
    // soften the weights over the surface so joints bend like flesh
    const nb: Set<number>[] = Array.from({ length: n }, () => new Set()); for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) { nb[idx[i + k]].add(idx[i + (k + 1) % 3]); nb[idx[i + k]].add(idx[i + (k + 2) % 3]); }
    for (let it = 0; it < this.soft; it++) { const old = vert.map(v => v.bones); for (let i = 0; i < n; i++) { const w = new Map<number, number>(); for (const [b, x] of old[i]) w.set(b, x); for (const j of nb[i]) for (const [b, x] of old[j]) w.set(b, (w.get(b) ?? 0) + x / nb[i].size); vert[i].bones = top([...w], 10); } } /* only four fit into a vertex; chosen last, so that neighbours choose alike */ for (const [i, v] of vert.entries()) { v.bones = top(v.bones); /* four mixtures of the weights go to the simplifier, so that it keeps rings of points where the body bends */ for (let k = 0; k < 4; k++) { let x = 0; for (const [b, w] of v.bones) x += w * ((Math.sin((b + 1) * (12.9898 + k * 37.719)) * 43758.5453 % 1 + 1) % 1); at[i * 10 + 6 + k] = x; } }
    return (this.full = { pos, vert, idx, at });
  }
  /** The body with about `tris` triangles. */
  build(tris: number, o: { color?: number; error?: number; lift?: number } = {}): Mesh {
    const f = this.prepare(), W = o.color ?? .6, [idx] = MeshoptSimplifier.simplifyWithAttributes(f.idx, f.pos, 3, f.at, 10, [.55, .55, .55, W, W, W, .3, .3, .3, .3], null, tris * 3, o.error ?? .08, []); const out = new Mesh(), made = new Map<string, number>();
    for (let t = 0; t < idx.length; t += 3) {
      const c = [idx[t], idx[t + 1], idx[t + 2]], part = majority(c.map(i => f.vert[i].part)), fl = this.flows[part], side = c.reduce((s, i) => s + f.pos[i * 3 + 2], 0) < 0 ? -1 : 1, uv = c.map(i => coord([f.pos[i * 3], f.pos[i * 3 + 1], f.pos[i * 3 + 2]], fl, this.isPair(part) ? side : 1)); if (fl) { const T = 2 * Math.PI * fl.r; for (let k = 1; k < 3; k++) uv[k][1] -= Math.round((uv[k][1] - uv[0][1]) / T) * T; }
      const q = c.map((i, k) => { const key = `${i},${part},${Math.round(uv[k][1] * 2e4)}`; let m = made.get(key); if (m === undefined) { const v = f.vert[i], p: V = [f.pos[i * 3], f.pos[i * 3 + 1], f.pos[i * 3 + 2]], fur = v.paint.fur ?? 0; m = out.push({ p: o.lift ? mad(p, v.n, fur * o.lift) : p, n: v.n, c: v.paint.c, mat: MAT[v.paint.mat ?? 'fur'], fur, gloss: v.paint.gloss ?? .2, ao: v.ao, u: uv[k][0], v: uv[k][1], bones: v.bones }); made.set(key, m); } return m; }); out.tri(q[0], q[1], q[2]);
    }
    return out;
  }
  private isPair(part: string) { return !!this.prims.find(m => m.part === part)?.pair; }
  /** Depth of the surface seen from the side: |z| at (x, y), or null where nothing is. */
  side(x: number, y: number): number | null { let s = 1.2 * Math.max(...this.prims.map(m => Math.abs(m.a[2]) + m.ra)); for (let i = 0; i < 80; i++) { const d = this.dist([x, y, s]); if (d < 1e-5) return s; s -= Math.max(d * .8, 1e-5); if (s < 0) return null; } return s; }
}
const EDGES: [number, number][] = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
const majority = (a: string[]) => (a[1] === a[2] ? a[1] : a[0]);
function top(w: [number, number][], n = 4): [number, number][] { w.sort((a, b) => b[1] - a[1]); w = w.slice(0, n); let s = 0; for (const e of w) s += e[1]; return w.map(e => [e[0], e[1] / s]); }
function coord(p: V, f: Flow | undefined, side: number): [number, number] { if (!f) return [p[0], p[2]]; const q: V = [p[0] - f.at[0], p[1] - f.at[1], p[2] * side - f.at[2]], u = dot(q, f.dir), r = mad(q, f.dir, -u), A = norm(mad(f.seam, f.dir, -dot(f.seam, f.dir))), Bn = cross(f.dir, A); return [u, Math.atan2(dot(r, Bn), dot(r, A)) > 0 ? (Math.atan2(dot(r, Bn), dot(r, A)) - Math.PI) * f.r : (Math.atan2(dot(r, Bn), dot(r, A)) + Math.PI) * f.r]; }

// ── explicit patches
export type Skin = [number, number][];
export interface PatchOpt { mat: Mat; c: Rgb | ((u: number, v: number) => Rgb); skin: Skin | ((u: number, v: number) => Skin); gloss?: number; fur?: number; ao?: number | ((u: number, v: number) => number); /** the same for the back face */ ao2?: number | ((u: number, v: number) => number); /** both faces, a little apart */ two?: number; flip?: boolean; /** pattern scale */ uv?: (u: number, v: number) => [number, number]; /** colour of the back face */ c2?: Rgb | ((u: number, v: number) => Rgb); round?: number }
/** A grid of nu × nv quads through f(u, v). */
export function patch(m: Mesh, nu: number, nv: number, f: (u: number, v: number) => V, o: PatchOpt) {
  const e = 1e-3, g = <T,>(x: T | ((u: number, v: number) => T), u: number, v: number): T => (typeof x === 'function' ? (x as (u: number, v: number) => T)(u, v) : x), sides = o.two !== undefined ? [1, -1] : [1];
  for (const s of sides) { const base = m.v.length; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = f(u, v), du = sub(f(Math.min(1, u + e), v), f(Math.max(0, u - e), v)), dv = sub(f(u, Math.min(1, v + e)), f(u, Math.max(0, v - e))); let n = norm(cross(dv, du)); if (!isFinite(n[0]) || len(n) < .5) n = [0, 1, 0]; if (o.flip) n = mul(n, -1); if (o.round) n = norm(mad(n, norm(dv), (v - .5) * 2 * o.round)); n = mul(n, s); const [a, b] = o.uv?.(u, v) ?? [u, v]; m.push({ p: o.two ? mad(p, n, o.two / 2) : p, n, c: g(s < 0 && o.c2 !== undefined ? o.c2 : o.c, u, v), mat: MAT[o.mat], fur: o.fur ?? 0, gloss: o.gloss ?? .3, ao: g((s < 0 ? o.ao2 : undefined) ?? o.ao ?? 1, u, v), u: a, v: b, bones: g(o.skin, u, v) }); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1, w = (s > 0) !== !!o.flip; w ? (m.tri(a, c, b), m.tri(b, c, d)) : (m.tri(a, b, c), m.tri(b, d, c)); } }
}
/** Tapered tube through points. */
export function tube(m: Mesh, pts: V[], r: number[], sides: number, o: PatchOpt & { flat?: V; flatBy?: number }) {
  let N: V = Math.abs(norm(sub(pts[1], pts[0]))[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; const fr = pts.map((p, i) => { const T = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])); N = norm(mad(N, T, -dot(N, T))); return { p, N, B: cross(T, N), r: r[i] }; });
  patch(m, pts.length - 1, sides, (u, v) => { const k = u * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(k)), t = k - i, a = fr[i], b = fr[i + 1], w = v * Math.PI * 2, R = mix(a.r, b.r, t), nn = norm(lerp(a.N, b.N, t)), bb = norm(lerp(a.B, b.B, t)); return mad(mad(lerp(a.p, b.p, t), nn, Math.cos(w) * R), bb, Math.sin(w) * R * (o.flatBy ?? 1)); }, { ...o, flip: !o.flip });
}
/** Part of a ball: eyes, noses. `axis` points outwards, `cap` is how much of it is made (radians from the axis). */
export function ball(m: Mesh, c: V, r: number, axis: V, cap: number, nu: number, nv: number, o: PatchOpt & { stretch?: V }) { const A = norm(axis), N = norm(cross(Math.abs(A[1]) > .9 ? [1, 0, 0] : [0, 1, 0], A)), Bn = cross(A, N), s = o.stretch ?? [1, 1, 1]; patch(m, nu, nv, (u, v) => { const a = Math.max(1e-3, u) * cap, b = v * Math.PI * 2, d = add(mul(A, Math.cos(a)), add(mul(N, Math.sin(a) * Math.cos(b)), mul(Bn, Math.sin(a) * Math.sin(b)))); return [c[0] + d[0] * r * s[0], c[1] + d[1] * r * s[1], c[2] + d[2] * r * s[2]]; }, { ...o, flip: !o.flip }); }
/** The other side of an explicit patch: mirror in z and swap L and R bones. */
export function mirror(m: Mesh, names: readonly string[]): Mesh { const o = new Mesh(), sw = names.map(n => { const s = n.replace(/^(F|H|L|W)R/, '$1l').replace(/^(F|H|L|W)L/, '$1R').replace(/^(F|H|L|W)l/, '$1L').replace(/(ear|tail|fold)R$/, '$1l').replace(/(ear|tail|fold)L$/, '$1R').replace(/(ear|tail|fold)l$/, '$1L'); return names.indexOf(s); }); o.v = m.v.map(v => ({ ...v, p: [v.p[0], v.p[1], -v.p[2]] as V, n: [v.n[0], v.n[1], -v.n[2]] as V, bones: v.bones.map(([b, w]) => [sw[b], w] as [number, number]) })); for (let i = 0; i < m.idx.length; i += 3) o.idx.push(m.idx[i], m.idx[i + 2], m.idx[i + 1]); return o; }
