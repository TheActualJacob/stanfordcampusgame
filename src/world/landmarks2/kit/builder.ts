/**
 * Geometry builder for hand-modelled sites. One builder per site and level of detail; everything drawn with the same material key ends up in one mesh.
 * Local space: x along the site's main axis, y up (metres above sea level), z to the right of x. `at()` nests frames. No DOM or GPU, so it runs in Node.
 */
import earcut from 'earcut';
import * as THREE from 'three';

export type V3 = [number, number, number];
export type P2 = [number, number];
/** A plane to draw on: origin, two unit axes and the normal X × Y. */
export interface Plane { o: V3; X: V3; Y: V3; N: V3 }

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const plane = (o: V3, X: V3, Y: V3): Plane => ({ o, X, Y, N: cross(X, Y) });
/** Vertical plane from p to q (x, z), seen from outside with p on the left. Its origin is at height 0. */
export function wallPlane(p: P2, q: P2): Plane & { len: number } { const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz) || 1; return { ...plane([p[0], 0, p[1]], [dx / len, 0, dz / len], [0, 1, 0]), len }; }
export const on = (p: Plane, a: number, b: number, n = 0): V3 => [p.o[0] + p.X[0] * a + p.Y[0] * b + p.N[0] * n, p.o[1] + p.X[1] * a + p.Y[1] * b + p.N[1] * n, p.o[2] + p.X[2] * a + p.Y[2] * b + p.N[2] * n];

class Buf {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  get n() { return this.pos.length / 3; }
}

export class Builder {
  readonly bufs = new Map<string, Buf>();
  /** Collider triangles in world space. */
  readonly solidPos: number[] = []; readonly solidIdx: number[] = [];
  /** Lamps of this site in world space: x, y, z, strength (1 = a ceiling lamp). They light our materials at night. */
  readonly lamps: [number, number, number, number][] = [];
  lamp(x: number, y: number, z: number, strength = 1) { this.lamps.push([...this.world([x, y, z]), strength]); }
  /** While true, everything drawn is also solid. */
  solid = false;
  /** Vertex colour, 0..1 linear. Tint for ordinary materials, free data for special ones (window glass, seats). */
  tint: [number, number, number, number] = [1, 1, 1, 1];
  private m = new THREE.Matrix4(); private stack: THREE.Matrix4[] = [];

  constructor(/** false: only colliders are wanted */ readonly visual: boolean, /** 0 full detail, 1 seen from far away */ readonly lod: 0 | 1, origin: V3 = [0, 0, 0], yaw = 0) { this.m.makeRotationY(-yaw).setPosition(...origin); }

  /** Full detail and drawing at all: guard for everything small. */
  get fine() { return this.visual && this.lod === 0; }

  /** Runs `f` in a child frame at (x, y, z), turned by `yaw` (heading convention: +yaw turns x towards z) and optionally tilted. */
  at(x: number, y: number, z: number, yaw: number, f: () => void, tilt?: THREE.Matrix4) { this.stack.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().makeRotationY(-yaw).setPosition(x, y, z)); if (tilt) this.m.multiply(tilt); f(); this.m = this.stack.pop()!; }
  /** Frame on a wall plane at (a, h): x along the wall, y out of it, z down. For round ornaments. */
  onWall(pl: Plane, a: number, h: number, f: () => void) { this.stack.push(this.m.clone()); const o = on(pl, a, h), { X, Y, N } = pl; this.m.multiply(new THREE.Matrix4().set(X[0], N[0], -Y[0], o[0], X[1], N[1], -Y[1], o[1], X[2], N[2], -Y[2], o[2], 0, 0, 0, 1)); f(); this.m = this.stack.pop()!; }
  /** True: costly shapes are only noted, and `rest` makes them bit by bit. For whoever can spread the work over frames. */
  spread = false; private noted: { m: THREE.Matrix4; solid: boolean; tint: Builder['tint']; steps: () => Generator<void, unknown>; place: (shape: any) => void }[] = [];
  /** A shape that takes long to work out. `steps` pauses often and must not draw; `place` draws the result in the frame that holds now. */
  costly<T>(steps: () => Generator<void, T>, place: (shape: T) => void) { if (this.spread) { this.noted.push({ m: this.m.clone(), solid: this.solid, tint: this.tint, steps, place }); return; } const it = steps(); let r = it.next(); while (!r.done) r = it.next(); place(r.value); }
  *rest(): Generator<void> { for (const n of this.noted.splice(0)) { const shape = yield* n.steps(), was = [this.m, this.solid, this.tint] as const; [this.m, this.solid, this.tint] = [n.m, n.solid, n.tint]; try { n.place(shape); } finally { [this.m, this.solid, this.tint] = was; } yield; } }
  withSolid(f: () => void, on = true) { const s = this.solid; this.solid = on; f(); this.solid = s; }
  withTint(t: number[] | number, f: () => void) { const s = this.tint; this.tint = typeof t === 'number' ? [t, t, t, 1] : [t[0], t[1], t[2], t[3] ?? 1]; f(); this.tint = s; }
  /** Local → world. */
  world(p: V3): V3 { const e = this.m.elements, [x, y, z] = p; return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; }
  private dir(n: V3): V3 { const e = this.m.elements, [x, y, z] = n; return [e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z]; }
  get matrix() { return this.m; }

  /** Buffer of one material, made when missing. */
  buffer(k: string) { return this.buf(k); }
  private buf(k: string) { let b = this.bufs.get(k); if (!b) this.bufs.set(k, (b = new Buf())); return b; }
  /** Raw mesh: points, normals, uvs and triangles, all in local space. */
  mesh(mat: string, p: V3[], n: V3[], uv: P2[], tri: ArrayLike<number>) {
    if (this.solid) { const s = this.solidPos.length / 3; for (const q of p) this.solidPos.push(...this.world(q)); for (let i = 0; i < tri.length; i++) this.solidIdx.push(s + tri[i]); }
    if (!this.visual) return; const b = this.buf(mat), s = b.n, t = this.tint;
    for (let i = 0; i < p.length; i++) { const w = this.world(p[i]), d = this.dir(n[i]); b.pos.push(w[0], w[1], w[2]); b.nor.push(d[0], d[1], d[2]); b.uv.push(uv[i][0], uv[i][1]); b.col.push(t[0], t[1], t[2], t[3]); }
    for (let i = 0; i < tri.length; i++) b.idx.push(s + tri[i]);
  }
  /** Collider-only triangles. */
  block(p: V3[], tri: ArrayLike<number>) { const s = this.solidPos.length / 3; for (const q of p) this.solidPos.push(...this.world(q)); for (let i = 0; i < tri.length; i++) this.solidIdx.push(s + tri[i]); }
  /** Invisible solid box. */
  blockBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) { this.block([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4]); }

  blockBoxIf(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) { if (this.solid) this.blockBox(x0, y0, z0, x1, y1, z1); }

  /** Metres-based uv on any flat face: u is horizontal, v climbs the face. Flat faces use x, z. */
  private flatUv(p: V3[], n: V3): P2[] { const h = Math.hypot(n[0], n[2]); if (h < .05) return p.map(q => [q[0], -q[2]]); const t: V3 = [n[2] / h, 0, -n[0] / h], b = cross(n, t); return p.map(q => [dot(q, t), dot(q, b)]); }
  /** Convex flat polygon, counter-clockwise seen from its front. */
  face(mat: string, p: V3[], uv?: P2[]) {
    if (!this.visual && !this.solid) return; let n: V3 = [0, 0, 0]; for (let i = 2; i < p.length; i++) n = add(n, cross(sub(p[i - 1], p[0]), sub(p[i], p[0]))); if (Math.hypot(...n) < 1e-9) return; n = norm(n);
    const tri: number[] = []; for (let i = 2; i < p.length; i++) tri.push(0, i - 1, i); this.mesh(mat, p, p.map(() => n), uv ?? this.flatUv(p, n), tri);
  }
  /** Flat polygon with holes on a plane. Winding does not matter; it faces along the normal. */
  shape(mat: string, pl: Plane, outer: P2[], holes: P2[][] = [], n = 0, flip = false) {
    if (!this.visual && !this.solid) return; const flat: number[] = [], at: number[] = []; for (const q of outer) flat.push(q[0], q[1]); for (const h of holes) { at.push(flat.length / 2); for (const q of h) flat.push(q[0], q[1]); }
    const tri = earcut(flat, at), p: V3[] = [], uv: P2[] = [], N: V3 = flip ? [-pl.N[0], -pl.N[1], -pl.N[2]] : pl.N; for (let i = 0; i < flat.length; i += 2) p.push(on(pl, flat[i], flat[i + 1], n));
    const f = this.flatUv(p, N), right = dot(cross(pl.X, pl.Y), N) > 0; for (let i = 0; i < p.length; i++) uv.push(f[i]);
    for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]], s = (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) - (flat[c * 2] - flat[a * 2]) * (flat[b * 2 + 1] - flat[a * 2 + 1]); if (s > 0 !== right) { tri[i + 1] = c; tri[i + 2] = b; } }
    this.mesh(mat, p, p.map(() => N), uv, tri);
  }
  /** Horizontal polygon given as x, z. */
  floor(mat: string, y: number, outer: P2[], holes: P2[][] = [], up = true) { this.shape(mat, { o: [0, y, 0], X: [1, 0, 0], Y: [0, 0, 1], N: [0, up ? 1 : -1, 0] }, outer, holes); }

  /** Axis-aligned box. `skip` lists faces to leave out: x X y Y z Z (capital = positive side). */
  box(mat: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = '') {
    if (!this.visual && !this.solid) return; const f = (k: string, a: V3, b: V3, c: V3, d: V3) => { if (!skip.includes(k)) this.face(mat, [a, b, c, d]); };
    f('Z', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); f('z', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]); f('X', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); f('x', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    f('Y', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); f('y', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  }
  /** Box on a plane: a along X, b along Y, n along the normal. */
  slab(mat: string, pl: Plane, a0: number, b0: number, n0: number, a1: number, b1: number, n1: number, skip = '') {
    if (!this.visual && !this.solid) return; const q = (a: number, b: number, n: number) => on(pl, a, b, n), f = (k: string, ...v: V3[]) => { if (!skip.includes(k)) this.face(mat, v); };
    f('N', q(a0, b0, n1), q(a1, b0, n1), q(a1, b1, n1), q(a0, b1, n1)); f('n', q(a1, b0, n0), q(a0, b0, n0), q(a0, b1, n0), q(a1, b1, n0)); f('A', q(a1, b0, n1), q(a1, b0, n0), q(a1, b1, n0), q(a1, b1, n1)); f('a', q(a0, b0, n0), q(a0, b0, n1), q(a0, b1, n1), q(a0, b1, n0));
    f('B', q(a0, b1, n1), q(a1, b1, n1), q(a1, b1, n0), q(a0, b1, n0)); f('b', q(a0, b0, n0), q(a1, b0, n0), q(a1, b0, n1), q(a0, b0, n1));
  }
  /** Prism over a polygon (x, z), with top and sides. */
  prism(mat: string, ring: P2[], y0: number, y1: number, o: { top?: string | null; bottom?: boolean } = {}) {
    let s = 0; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; s += p[0] * q[1] - q[0] * p[1]; }); const r = s > 0 ? ring : [...ring].reverse();
    r.forEach((p, i) => { const q = r[(i + 1) % r.length]; this.face(mat, [[q[0], y0, q[1]], [p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y1, q[1]]]); }); if (o.top !== null) this.floor(o.top ?? mat, y1, ring); if (o.bottom) this.floor(mat, y0, ring, [], false);
  }

  /**
   * Moulding: sweeps an open profile along a path on a plane with mitred corners. Profile points are [outward, along the normal]; outward is to the right of
   * the walking direction. Going up shows the outer side, going outward shows the underside, so list a cornice
   * from bottom to top. On a wall (arch surrounds, raking cornices) list it from the outer edge to the inner one.
   */
  sweep(mat: string, pl: Plane, path: P2[], profile: P2[], closed = false, o: { smooth?: boolean; caps?: boolean } = {}) {
    if (!this.visual && !this.solid) return; const n = path.length; if (n < 2) return; const dirs: P2[] = [], last = closed ? n : n - 1, mirror = dot(cross(pl.X, pl.Y), pl.N) < 0;
    for (let i = 0; i < last; i++) { const a = path[i], b = path[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; dirs.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l]); }
    const miter = (i: number): P2 => { const d0 = dirs[closed ? (i + last - 1) % last : Math.max(0, i - 1)], d1 = dirs[closed ? i % last : Math.min(last - 1, i)], ax = d0[1] + d1[1], ay = -d0[0] - d1[0], k = Math.max(.25, 1 + d0[0] * d1[0] + d0[1] * d1[1]); return [ax / k, ay / k]; };
    const M = path.map((_, i) => miter(i)), at = (i: number, k: number): V3 => { const p = path[i % n], m = M[i % n], [a, b] = profile[k]; return on(pl, p[0] + m[0] * a, p[1] + m[1] * a, b); };
    let s = 0; const vs = [0]; for (let k = 1; k < profile.length; k++) vs.push(vs[k - 1] + Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]));
    for (let i = 0; i < last; i++) { const j = i + 1, L = Math.hypot(path[j % n][0] - path[i][0], path[j % n][1] - path[i][1]);
      for (let k = 1; k < profile.length; k++) { const q = [at(i, k - 1), at(j, k - 1), at(j, k), at(i, k)], uv: P2[] = [[s, vs[k - 1]], [s + L, vs[k - 1]], [s + L, vs[k]], [s, vs[k]]];
        if (o.smooth) { const nk = (e: number, d: P2): V3 => { const a = profile[Math.max(0, e - 1)], b = profile[Math.min(profile.length - 1, e + 1)], da = b[0] - a[0], db = b[1] - a[1], l = Math.hypot(da, db) || 1, na = db / l, nb = -da / l; return norm([pl.X[0] * d[1] * na - pl.Y[0] * d[0] * na + pl.N[0] * nb, pl.X[1] * d[1] * na - pl.Y[1] * d[0] * na + pl.N[1] * nb, pl.X[2] * d[1] * na - pl.Y[2] * d[0] * na + pl.N[2] * nb]); }; const a = nk(k - 1, dirs[i]), b = nk(k, dirs[i]); this.mesh(mat, q, [a, a, b, b], uv, mirror ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]); }
        else this.face(mat, mirror ? q.reverse() : q, mirror ? uv.reverse() : uv); }
      s += L; }
    if (o.caps && !closed) for (const [i, f] of [[0, true], [n - 1, false]] as const) { const c = profile.map((_, k) => at(i, k)); this.face(mat, f !== mirror ? c.reverse() : c); }
  }
  /** Horizontal moulding round a ring of x, z points at height y. Outward follows the ring's own outside. */
  band(mat: string, ring: P2[], y: number, profile: P2[], o: { closed?: boolean; smooth?: boolean; caps?: boolean } = {}) {
    const closed = o.closed ?? true; let r = ring; if (closed) { let s = 0; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; s += p[0] * q[1] - q[0] * p[1]; }); if (s < 0) r = [...ring].reverse(); }
    this.sweep(mat, { o: [0, y, 0], X: [1, 0, 0], Y: [0, 0, 1], N: [0, 1, 0] }, r, profile, closed, o);
  }

  /** Surface of revolution round a vertical axis at (x, z). Profile: [radius, y] from bottom to top for an outside surface. */
  lathe(mat: string, x: number, z: number, profile: P2[], seg = 24, o: { a0?: number; a1?: number; sharp?: number } = {}) {
    if (!this.visual && !this.solid) return; if (this.lod) seg = Math.max(6, seg >> 1); const a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2, sharp = Math.cos(o.sharp ?? .6), K = profile.length;
    const seen = profile.slice(1).map((q, k) => { const da = q[0] - profile[k][0], db = q[1] - profile[k][1], l = Math.hypot(da, db) || 1; return [db / l, -da / l] as P2; });
    let v = 0; for (let k = 1; k < K; k++) { const L = Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]); if (L < 1e-6) continue; const n = seen[k - 1], mix = (m?: P2): P2 => m && m[0] * n[0] + m[1] * n[1] > sharp ? (() => { const a = m[0] + n[0], b = m[1] + n[1], l = Math.hypot(a, b) || 1; return [a / l, b / l] as P2; })() : n, lo = mix(seen[k - 2]), hi = mix(seen[k]);
      const p: V3[] = [], nn: V3[] = [], uv: P2[] = [], tri: number[] = []; for (let i = 0; i <= seg; i++) { const a = lerp(a0, a1, i / seg), c = Math.cos(a), s = Math.sin(a), u = a * Math.max(profile[k][0], profile[k - 1][0]); for (const [q, m, w] of [[profile[k - 1], lo, v], [profile[k], hi, v + L]] as const) { p.push([x + c * q[0], q[1], z + s * q[0]]); nn.push([c * m[0], m[1], s * m[0]]); uv.push([u, w]); } if (i) { const b = i * 2; tri.push(b - 2, b - 1, b, b - 1, b + 1, b); } }
      this.mesh(mat, p, nn, uv, tri); v += L; }
  }
  cyl(mat: string, x: number, z: number, y0: number, y1: number, r0: number, r1 = r0, seg = 12, caps = true) { this.lathe(mat, x, z, caps ? [[0, y0], [r0, y0], [r1, y1], [0, y1]] : [[r0, y0], [r1, y1]], seg); }

  /** Smooth tube along a path in space. Radius may vary. */
  tube(mat: string, path: V3[], r: number | ((t: number) => number), seg = 8, o: { caps?: boolean; closed?: boolean } = {}) {
    if (!this.visual && !this.solid) return; if (this.lod) seg = Math.max(3, seg >> 1); const n = path.length, rad = typeof r === 'number' ? () => r : r; let ref: V3 = [0, 1, 0]; const rows: V3[][] = [], cen: V3[] = [];
    for (let i = 0; i < n; i++) { const a = path[o.closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = path[o.closed ? (i + 1) % n : Math.min(n - 1, i + 1)], t = norm(sub(b, a)); let s = cross(t, ref); if (Math.hypot(...s) < .15) { ref = Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; s = cross(t, ref); } s = norm(s); const u = cross(s, t); ref = u; const q = rad(i / (n - 1)), row: V3[] = []; for (let k = 0; k <= seg; k++) { const w = k / seg * Math.PI * 2; row.push(add(add(path[i], s, Math.cos(w) * q), u, Math.sin(w) * q)); } rows.push(row); cen.push(path[i]); }
    if (o.closed) { rows.push(rows[0]); cen.push(cen[0]); } this.grid(mat, rows, (i, k) => norm(sub(rows[i][k], cen[i]))); if (o.caps && !o.closed) { this.face(mat, rows[0].slice(0, seg)); this.face(mat, rows[n - 1].slice(0, seg).reverse()); }
  }
  /** Quad grid with given or averaged normals. rows[i][k]; the front is where k × i points. */
  grid(mat: string, rows: V3[][], nor?: (i: number, k: number) => V3, uvOf?: (i: number, k: number) => P2) {
    if (!this.visual && !this.solid) return; const R = rows.length, K = rows[0].length, p: V3[] = [], n: V3[] = [], uv: P2[] = [], tri: number[] = [], us = [0]; for (let i = 1; i < R; i++) { const c = K >> 1; us.push(us[i - 1] + Math.hypot(...sub(rows[i][c], rows[i - 1][c]))); }
    const calc = (i: number, k: number): V3 => { const d = (a: V3, b: V3) => sub(b, a), wrap = Math.hypot(...sub(rows[i][0], rows[i][K - 1])) < 1e-6, a = d(rows[Math.max(0, i - 1)][k], rows[Math.min(R - 1, i + 1)][k]), b = d(rows[i][k ? k - 1 : wrap ? K - 2 : 0], rows[i][k < K - 1 ? k + 1 : wrap ? 1 : K - 1]); const q = cross(b, a); return Math.hypot(...q) < 1e-9 ? [0, 1, 0] : norm(q); };
    for (let i = 0; i < R; i++) { let v = 0; for (let k = 0; k < K; k++) { if (k) v += Math.hypot(...sub(rows[i][k], rows[i][k - 1])); p.push(rows[i][k]); n.push(nor ? nor(i, k) : calc(i, k)); uv.push(uvOf ? uvOf(i, k) : [us[i], v]); } }
    for (let i = 1; i < R; i++) for (let k = 1; k < K; k++) { const a = (i - 1) * K + k - 1, b = a + 1, c = i * K + k - 1, d = c + 1; tri.push(a, b, d, a, d, c); }
    // keep triangles facing the way their normals point
    for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]], g = cross(sub(p[b], p[a]), sub(p[c], p[a])); if (dot(g, add(add(n[a], n[b]), n[c])) < 0) { tri[i + 1] = c; tri[i + 2] = b; } }
    this.mesh(mat, p, n, uv, tri);
  }

  /** Triangles so far. */
  get tris() { let t = 0; for (const b of this.bufs.values()) t += b.idx.length / 3; return t; }

  /** Turns one material's triangles into a geometry positioned relative to `c` (keeps float precision far from the origin). */
  static geometry(b: Buf, c: V3, colours: 'color' | 'aData' | null): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = b.n, p = new Float32Array(n * 3), q = new Int16Array(n * 4), u = new Float32Array(n * 2); for (let i = 0; i < n; i++) { p[i * 3] = b.pos[i * 3] - c[0]; p[i * 3 + 1] = b.pos[i * 3 + 1] - c[1]; p[i * 3 + 2] = b.pos[i * 3 + 2] - c[2]; q[i * 4] = Math.round(b.nor[i * 3] * 32767); q[i * 4 + 1] = Math.round(b.nor[i * 3 + 1] * 32767); q[i * 4 + 2] = Math.round(b.nor[i * 3 + 2] * 32767); u[i * 2] = b.uv[i * 2]; u[i * 2 + 1] = b.uv[i * 2 + 1]; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
    if (colours) { const w = new Uint8Array(n * 4); for (let i = 0; i < n * 4; i++) w[i] = Math.round(Math.min(1, Math.max(0, b.col[i])) * 255); g.setAttribute(colours, new THREE.BufferAttribute(w, 4, true)); }
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(b.idx) : new Uint32Array(b.idx), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
  geometry(key: string, c: V3, colours: 'color' | 'aData' | null) { return Builder.geometry(this.bufs.get(key)!, c, colours); }
  /** All materials in one buffer, coloured by `look`: the distant version of a site. */
  merged(look: (key: string) => [number, number, number]): Buf { const o = new Buf(); for (const [k, b] of this.bufs) { const s = o.n, c = look(k); for (const v of b.pos) o.pos.push(v); for (const v of b.nor) o.nor.push(v); for (const v of b.uv) o.uv.push(v); for (let i = 0; i < b.n; i++) o.col.push(c[0] * b.col[i * 4], c[1] * b.col[i * 4 + 1], c[2] * b.col[i * 4 + 2], 1); for (const v of b.idx) o.idx.push(s + v); } return o; }
}
