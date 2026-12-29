/**
 * Geometry builder of the interiors. One room is one mesh: every surface carries its material, colour, roughness and baked light per vertex, so a whole
 * room is one draw call and one shader program. Pure data, no scene objects: it runs in the browser, in tests and in the light baker (tools/assets/interiors).
 *
 * Room space = world directions: +X east, +Y up, +Z south, metres, origin on the floor.
 */
import * as THREE from 'three';

/** Surfaces known to surface.ts. The number is stored per vertex. */
export const SURF = { paint: 0, wood: 1, planks: 2, cloth: 3, carpet: 4, knit: 5, metal: 6, plain: 7, paper: 8, card: 9, art: 10, leaf: 11, tile: 12, concrete: 13, terrazzo: 14, marble: 15, brick: 16, cork: 17, lamp: 18, pages: 19, leather: 20, screen: 21, stone: 22, parquet: 23, denim: 24, sky: 25 } as const;
export type Surf = keyof typeof SURF;
/** `p` is a free parameter per surface: see surface.ts. `glow` 0..1 lets the vertex shine with the lamps (lamp) or always (screen). */
export interface Mat { s: Surf; c: number; r: number; p: number; seed: number }
export interface Part { name: string; i0: number; i1: number; v0: number; v1: number; /** may be missing: does not shade its surroundings in the bake */ ghost: boolean; /** drawn as an object of its own, turning or sliding round `pivot` */ move: boolean; pivot: [number, number, number]; /** casts no shadow at run time */ thin: boolean }
export interface Solid { x: number; y: number; z: number; w: number; h: number; d: number; ry: number; name?: string }
type V3 = [number, number, number];
export type Face = 'w' | 'e' | 'd' | 'u' | 'n' | 's';

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
export const hash = (n: number) => { let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
/** Steps from a to b no longer than `cell`, ends included. */
export const steps = (a: number, b: number, cell: number) => { const n = Math.max(1, Math.ceil(Math.abs(b - a) / cell - 1e-6)); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); };

export class Mesh {
  P: number[] = []; N: number[] = []; U: number[] = []; /** r, g, b (sRGB 0..255), roughness */ C: number[] = []; /** surface, parameter, seed, 0 */ A: number[] = []; I: number[] = []; parts: Part[] = []; solids: Solid[] = [];
  mat: Mat = { s: 'paint', c: 0xffffff, r: .8, p: 0, seed: 0 }; private M = new THREE.Matrix4(); private stack: THREE.Matrix4[] = []; private uo = 0; /** 1 on sheets that are drawn from both sides (two copies back to back) */ private twin = 0; private seq = 1; private rs = 1;
  /** Longest edge of faces that receive baked light. */ cell = .22;
  constructor(seed = 1) { this.rs = seed; }
  /** Same numbers on every machine. */ rnd(a = 0, b = 1) { this.rs = (Math.imul(this.rs, 1664525) + 1013904223) | 0; return a + (b - a) * hash(this.rs); }
  pick<T>(l: readonly T[]): T { return l[Math.floor(this.rnd() * l.length) % l.length]; }
  get verts() { return this.P.length / 3; } get tris() { return this.I.length / 3; }

  // ── material
  use(s: Surf, c = 0xffffff, r?: number, p = 0): this { this.mat = { s, c, r: r ?? ROUGH[s], p, seed: this.seq++ & 255 }; if (s === 'art' || s === 'screen') this.uo = 0; return this; }
  tint(c: number): this { this.mat = { ...this.mat, c }; return this; }
  /** Same surface, colour moved a little. */ vary(k = .08): this { const f = 1 + this.rnd(-k, k), c = this.mat.c, q = (s: number) => Math.min(255, Math.round(((c >> s) & 255) * f)); this.mat = { ...this.mat, c: q(16) << 16 | q(8) << 8 | q(0), seed: this.seq++ & 255 }; return this; }

  // ── placement
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0): this { this.stack.push(this.M.clone()); this.M.multiply(_m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _n.set(1, 1, 1))); return this; }
  scale(s: number, sy = s, sz = s): this { this.M.multiply(_m.makeScale(s, sy, sz)); return this; }
  pop(): this { this.M.copy(this.stack.pop()!); return this; }
  at(x: number, y: number, z: number, ry: number, f: () => void): this { this.push(x, y, z, ry); f(); return this.pop(); }
  point(x: number, y: number, z: number): V3 { _v.set(x, y, z).applyMatrix4(this.M); return [_v.x, _v.y, _v.z]; }
  dir(x: number, y: number, z: number): V3 { _v.set(x, y, z).transformDirection(this.M); return [_v.x, _v.y, _v.z]; }

  // ── parts
  part(name: string, o: { ghost?: boolean; move?: boolean; pivot?: V3; thin?: boolean }, f: () => void): this {
    const p: Part = { name, i0: this.I.length, i1: 0, v0: this.verts, v1: 0, ghost: !!o.ghost, move: !!o.move, thin: !!o.thin, pivot: o.pivot ? this.point(...o.pivot) : [0, 0, 0] }; this.parts.push(p); f(); p.i1 = this.I.length; p.v1 = this.verts; return this;
  }
  /** A box people and the camera cannot pass. */
  solid(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, name?: string): this { const c = this.point((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), e = this.M.elements; this.solids.push({ x: c[0], y: c[1], z: c[2], w: Math.abs(x1 - x0), h: Math.abs(y1 - y0), d: Math.abs(z1 - z0), ry: Math.atan2(e[8], e[0]), name }); return this; }

  /** Makes every triangle face the way its normals point. Call once when the room is complete. */
  finish(): this {
    const { P, N, I } = this; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; if ((uy * vz - uz * vy) * (N[a] + N[b] + N[c]) + (uz * vx - ux * vz) * (N[a + 1] + N[b + 1] + N[c + 1]) + (ux * vy - uy * vx) * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } }
    return this;
  }

  // ── vertices
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    const i = this.verts, m = this.mat; _v.set(x, y, z).applyMatrix4(this.M); this.P.push(_v.x, _v.y, _v.z); _n.set(nx, ny, nz).transformDirection(this.M); this.N.push(_n.x, _n.y, _n.z); this.U.push(u + this.uo, v + this.uo * .37);
    this.C.push((m.c >> 16) & 255, (m.c >> 8) & 255, m.c & 255, Math.round(m.r * 255)); this.A.push(SURF[m.s], Math.round(m.p * 255), m.seed, this.twin); return i;
  }
  tri(a: number, b: number, c: number) { this.I.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number) { this.I.push(a, b, c, a, c, d); }
  /** A grid of points; f(i, j) adds a vertex. Winding: i to the right, j up, seen from the front. */
  net(nu: number, nv: number, f: (i: number, j: number) => number, flip = false) {
    const id: number[] = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) id.push(f(i, j)); const w = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = id[j * w + i], b = id[j * w + i + 1], c = id[(j + 1) * w + i + 1], d = id[(j + 1) * w + i]; if (flip) this.quad(a, d, c, b); else (i + j) & 1 ? this.quad(a, b, c, d) : (this.I.push(a, b, d, b, c, d)); }
  }
  /** Flat rectangle from a corner along two edge vectors; the front is where a × b points. */
  rect(o: V3, a: V3, b: V3, q: { cell?: number; uv?: [number, number, number, number]; swap?: boolean } = {}): this {
    const la = Math.hypot(...a), lb = Math.hypot(...b), c = q.cell ?? this.cell, nu = Math.max(1, Math.ceil(la / c - 1e-6)), nv = Math.max(1, Math.ceil(lb / c - 1e-6)), n: V3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], t = q.uv; this.offset(!!t);
    this.net(nu, nv, (i, j) => { const s = i / nu, k = j / nv, U = t ? t[0] + (t[2] - t[0]) * s : q.swap ? k * lb : s * la, V = t ? t[1] + (t[3] - t[1]) * k : q.swap ? s * la : k * lb; return this.v(o[0] + a[0] * s + b[0] * k, o[1] + a[1] * s + b[1] * k, o[2] + a[2] * s + b[2] * k, n[0], n[1], n[2], U, V); }); return this;
  }
  /** Shift the pattern, so two boards never show the same grain. Pictures keep their exact place. */
  private offset(exact = false) { this.uo = exact || this.mat.s === 'art' || this.mat.s === 'screen' ? 0 : hash(this.seq++) * 7; }

  /** Box between two corners. `r` rounds the edges; `no` leaves faces out; `grain` is the axis the wood runs along (default: the longest). */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, o: { r?: number; seg?: number; no?: string; grain?: 'x' | 'y' | 'z'; cell?: number } = {}): this {
    if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0]; if (z1 < z0) [z0, z1] = [z1, z0]; const h: V3 = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], c: V3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], r = Math.min(o.r ?? 0, h[0] * .999, h[1] * .999, h[2] * .999), seg = o.seg ?? 1, cell = o.cell ?? this.cell, g = o.grain ? 'xyz'.indexOf(o.grain) : h[0] >= h[1] && h[0] >= h[2] ? 0 : h[1] >= h[2] ? 1 : 2; this.offset();
    const cuts = (k: number) => { const q = h[k] - r, mid = steps(-q, q, cell); if (!r) return mid; const m: number[] = []; for (let i = seg; i > 0; i--) m.push(q + r * Math.tan(Math.PI / 4 * i / seg)); return [...m.map(v => -v), ...mid, ...m.reverse()]; };
    const face = (ax: number, sg: number, a: number, b: number) => { const A = cuts(a), B = cuts(b); this.net(A.length - 1, B.length - 1, (i, j) => { const q: V3 = [0, 0, 0]; q[ax] = sg * h[ax]; q[a] = A[i]; q[b] = B[j]; let n: V3 = [0, 0, 0]; n[ax] = sg; if (r) { const k = q.map((v, w) => Math.max(-(h[w] - r), Math.min(h[w] - r, v))) as V3, d: V3 = [q[0] - k[0], q[1] - k[1], q[2] - k[2]], l = Math.hypot(...d); n = [d[0] / l, d[1] / l, d[2] / l]; q[0] = k[0] + n[0] * r; q[1] = k[1] + n[1] * r; q[2] = k[2] + n[2] * r; } const along = a === g ? a : b === g ? b : a, across = along === a ? b : a; return this.v(c[0] + q[0], c[1] + q[1], c[2] + q[2], n[0], n[1], n[2], q[across] + ax * .31, q[along] + (sg > 0 ? .17 : 0)); }); };
    const no = o.no ?? ''; if (!no.includes('e')) face(0, 1, 2, 1); if (!no.includes('w')) face(0, -1, 2, 1); if (!no.includes('u')) face(1, 1, 0, 2); if (!no.includes('d')) face(1, -1, 0, 2); if (!no.includes('s')) face(2, 1, 0, 1); if (!no.includes('n')) face(2, -1, 0, 1); return this;
  }
  /** Box by centre of its base and size. */
  block(x: number, y: number, z: number, w: number, h: number, d: number, o: Parameters<Mesh['box']>[6] = {}): this { return this.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, o); }

  /** Turned shape: [radius, height] pairs from bottom to top (outside faces out). Corners sharper than 35° stay sharp. */
  lathe(x: number, y: number, z: number, prof: [number, number][], seg = 16, o: { a0?: number; a1?: number; inside?: boolean; sx?: number; sz?: number } = {}): this {
    this.offset(); const a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2, sx = o.sx ?? 1, sz = o.sz ?? 1, sg = o.inside ? -1 : 1, n = prof.length - 1, dirs = prof.slice(1).map((q, i) => { const dr = q[0] - prof[i][0], dy = q[1] - prof[i][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; }); let V = 0; const R = Math.max(...prof.map(q => q[0]));
    for (let k = 0; k < n; k++) { const at = (e: number) => { const a = dirs[k], b = dirs[k + (e ? 1 : -1)]; if (!b || a[0] * b[0] + a[1] * b[1] < .82) return a; const q = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(q[0], q[1]); return [q[0] / l, q[1] / l]; }, N = [at(0), at(1)], len = Math.hypot(prof[k + 1][0] - prof[k][0], prof[k + 1][1] - prof[k][1]), v0 = V; V += len; if (len < 1e-6) continue;
      const cut = Math.max(1, Math.ceil(len / Math.max(this.cell, .05)));
      this.net(seg, cut, (i, j) => { const t = a0 + (a1 - a0) * i / seg, c = Math.cos(t), s = Math.sin(t), f = j / cut, r = prof[k][0] + (prof[k + 1][0] - prof[k][0]) * f, h = prof[k][1] + (prof[k + 1][1] - prof[k][1]) * f, nr = N[0][0] + (N[1][0] - N[0][0]) * f, ny = N[0][1] + (N[1][1] - N[0][1]) * f; return this.v(x + c * r * sx, y + h, z + s * r * sz, sg * nr * c, sg * ny, sg * nr * s, t * R, v0 + len * f); }, !o.inside); }
    return this;
  }
  /** Cylinder standing on y with softened rims. */
  cyl(x: number, y: number, z: number, r: number, h: number, seg = 14, o: { r1?: number; bevel?: number; open?: boolean; base?: boolean } = {}): this { const q = o.r1 ?? r, b = Math.min(o.bevel ?? 0, r * .9, h * .45), p: [number, number][] = []; if (o.base) p.push([0, 0]); if (b) p.push([r - b, 0], [r, b], [q, h - b], [q - b, h]); else p.push([r, 0], [q, h]); if (!o.open) p.push([0, h]); return this.lathe(x, y, z, p, seg); }
  ball(x: number, y: number, z: number, r: number, seg = 14, sy = 1): this { const n = Math.max(4, seg >> 1), p: [number, number][] = []; for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * i / n; p.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r * sy]); } return this.lathe(x, y, z, p, seg); }

  /** Round bar through points. */
  tube(pts: V3[], r: number, seg = 8, o: { r1?: number; closed?: boolean; cap?: boolean; flat?: number } = {}): this {
    this.offset(); const n = pts.length, T: V3[] = [], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (let i = 0; i < n; i++) T.push(norm(sub(pts[o.closed ? (i + 1) % n : Math.min(n - 1, i + 1)], pts[o.closed ? (i + n - 1) % n : Math.max(0, i - 1)]))); let A = norm(cross(T[0], Math.abs(T[0][1]) < .9 ? [0, 1, 0] : [1, 0, 0])); const F: [V3, V3][] = []; for (let i = 0; i < n; i++) { const d = dot(A, T[i]); A = norm([A[0] - T[i][0] * d, A[1] - T[i][1] * d, A[2] - T[i][2] * d]); F.push([A, cross(T[i], A)]); }
    let len = 0; const L = pts.map((p, i) => (len += i ? Math.hypot(...sub(p, pts[i - 1])) : 0)), rows = o.closed ? n : n - 1, fl = o.flat ?? 1;
    this.net(seg, rows, (i, j) => { const k = j % n, a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), [X, Y] = F[k], rr = r + ((o.r1 ?? r) - r) * k / (n - 1 || 1), nx = X[0] * c + Y[0] * s, ny = X[1] * c + Y[1] * s, nz = X[2] * c + Y[2] * s; return this.v(pts[k][0] + (X[0] * c + Y[0] * s * fl) * rr, pts[k][1] + (X[1] * c + Y[1] * s * fl) * rr, pts[k][2] + (X[2] * c + Y[2] * s * fl) * rr, nx, ny, nz, a * r, j < n ? L[k] : len); });
    if (o.cap !== false && !o.closed) for (const e of [0, n - 1]) { const [X, Y] = F[e], rr = e ? o.r1 ?? r : r, t = T[e], sg = e ? 1 : -1, c = this.v(pts[e][0], pts[e][1], pts[e][2], t[0] * sg, t[1] * sg, t[2] * sg, 0, 0), ring = Array.from({ length: seg }, (_, i) => { const a = i / seg * Math.PI * 2; return this.v(pts[e][0] + (X[0] * Math.cos(a) + Y[0] * Math.sin(a) * fl) * rr, pts[e][1] + (X[1] * Math.cos(a) + Y[1] * Math.sin(a) * fl) * rr, pts[e][2] + (X[2] * Math.cos(a) + Y[2] * Math.sin(a) * fl) * rr, t[0] * sg, t[1] * sg, t[2] * sg, Math.cos(a) * rr, Math.sin(a) * rr); }); for (let i = 0; i < seg; i++) e ? this.tri(c, ring[i], ring[(i + 1) % seg]) : this.tri(c, ring[(i + 1) % seg], ring[i]); }
    return this;
  }
  bar(a: V3, b: V3, r: number, seg = 8): this { return this.tube([a, b], r, seg); }

  /** Any smooth surface: f(u, v) with u, v in 0..1 gives the point; normals are worked out. `size` in metres sets the pattern scale. */
  surf(nu: number, nv: number, f: (u: number, v: number) => V3, o: { size?: [number, number]; uv?: [number, number, number, number]; both?: boolean; flip?: boolean } = {}): this {
    this.offset(!!o.uv); const e = 1e-3, [sw, sh] = o.size ?? [1, 1], side = (flip: boolean) => this.net(nu, nv, (i, j) => { const u = i / nu, v = j / nv, p = f(u, v), u0 = Math.max(0, u - e), u1 = Math.min(1, u + e), v0 = Math.max(0, v - e), v1 = Math.min(1, v + e), a = f(u0, v), b = f(u1, v), c = f(u, v0), d = f(u, v1), A = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], B = [d[0] - c[0], d[1] - c[1], d[2] - c[2]]; let n: V3 = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]]; const l = Math.hypot(...n); if (l < 1e-14) { const k = f(.5, .5), q = f(Math.abs(u - .02), Math.abs(v - .02)); void k; void q; n = [0, 1, 0]; } else n = [n[0] / l, n[1] / l, n[2] / l]; const sg = flip ? -1 : 1; return this.v(p[0], p[1], p[2], n[0] * sg, n[1] * sg, n[2] * sg, o.uv ? o.uv[0] + (o.uv[2] - o.uv[0]) * u : u * sw, o.uv ? o.uv[1] + (o.uv[3] - o.uv[1]) * v : v * sh); }, flip);
    this.twin = o.both ? 1 : 0; side(!!o.flip); if (o.both) side(!o.flip); this.twin = 0; return this;
  }
  /** Flat shape (counter-clockwise, x/y) pushed out along z by d, with a small bevel. */
  slab(pts: [number, number][], d: number, bevel = 0, o: { back?: boolean } = {}): this {
    this.offset(); const S = pts.map(p => new THREE.Vector2(p[0], p[1])), n = S.length, inn = bevel ? S.map((p, i) => { const a = S[(i + n - 1) % n], b = S[(i + 1) % n], d0 = p.clone().sub(a).normalize(), d1 = b.clone().sub(p).normalize(), m = new THREE.Vector2(-d0.y - d1.y, d0.x + d1.x), l = m.length() || 1; return p.clone().addScaledVector(m.divideScalar(l), bevel / Math.max(.4, l / 2)); }) : S, F = THREE.ShapeUtils.triangulateShape(inn, []);
    const cap = (z: number, nz: number) => { const b = this.verts; for (const p of inn) this.v(p.x, p.y, z, 0, 0, nz, p.x, p.y); for (const t of F) nz > 0 ? this.tri(b + t[0], b + t[1], b + t[2]) : this.tri(b + t[0], b + t[2], b + t[1]); }; cap(d, 1); if (o.back !== false) cap(0, -1);
    let L = 0; for (let i = 0; i < n; i++) { const a = S[i], b = S[(i + 1) % n], ia = inn[i], ib = inn[(i + 1) % n], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = dy / l, ny = -dx / l; const ring = (z0: number, z1: number, p0: THREE.Vector2, p1: THREE.Vector2, q0: THREE.Vector2, q1: THREE.Vector2, nz: number) => { const k = 1 / Math.hypot(1, nz); this.quad(this.v(p0.x, p0.y, z0, nx * k, ny * k, nz * k, z0, L), this.v(p1.x, p1.y, z0, nx * k, ny * k, nz * k, z0, L + l), this.v(q1.x, q1.y, z1, nx * k, ny * k, nz * k, z1, L + l), this.v(q0.x, q0.y, z1, nx * k, ny * k, nz * k, z1, L)); };
      if (bevel) { ring(0, bevel, ia, ib, a, b, -1); ring(bevel, d - bevel, a, b, a, b, 0); ring(d - bevel, d, a, b, ia, ib, 1); } else ring(0, d, a, b, a, b, 0); L += l; }
    return this;
  }
  /** Pillow: two bulging faces that meet in a seam. Lies flat, `h` thick in the middle. */
  pillow(w: number, h: number, d: number, o: { n?: number; pinch?: number; dent?: number; seg?: number } = {}): this {
    const k = o.n ?? 3, pin = o.pinch ?? .06, s = o.seg ?? 10, dent = o.dent ?? 0, f = (sg: number) => (u: number, v: number): V3 => { const a = u * 2 - 1, b = v * 2 - 1, e = Math.pow(Math.max(0, (1 - Math.abs(a) ** k) * (1 - Math.abs(b) ** k)), .42), q = 1 - pin * (1 - Math.abs(a * b)) * (Math.abs(a) ** 6 + Math.abs(b) ** 6) * .5; return [a * w / 2 * q, sg * h / 2 * e - (sg > 0 ? dent * h * Math.exp(-(a * a * 5 + b * b * 7)) : 0), b * d / 2 * q]; };
    this.surf(s, s, f(1), { size: [w, d], flip: true }); return this.surf(s, s, f(-1), { size: [w, d] });
  }
}
const ROUGH: Record<Surf, number> = { paint: .88, wood: .5, planks: .42, cloth: .92, carpet: .97, knit: .95, metal: .38, plain: .45, paper: .8, card: .85, art: .6, leaf: .5, tile: .22, concrete: .8, terrazzo: .3, marble: .2, brick: .9, cork: .9, lamp: .5, pages: .85, leather: .45, screen: .15, stone: .8, parquet: .3, denim: .9, sky: 1 };
