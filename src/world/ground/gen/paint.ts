/**
 * The cell painter. Every terrain triangle of a chunk is partitioned among the surfaces that cover it, highest priority first,
 * by convex clipping. Surfaces therefore lie exactly in the terrain triangle's plane, never overlap, and leave no gaps:
 *   roads → raised kerbside (curb, sidewalk, verge) → driveways and paths → mapped areas → open terrain.
 * Raised surfaces add a curb-height field sampled at 1 m on the same diagonal, so they stay piecewise linear too.
 */
import { WORLD, type Area, type MapData } from '../../../core/mapdata';
import { binAreas, insideAt, rasterArea, splitByArea, type CellArea } from './areas';
import { area2, contains, cutIntervals, inside, outside, segInside, split, subtract, type Poly, type Shape } from './convex';
import type { CurbStretch } from './curbs';
import { L, WHITE, type Tint } from './layers';
import { MeshSet, NOKEY } from './mesh';
import { CURB_H, rampFactor, type Net } from './net';
import type { ShapeSet } from './shapes';
import { zoneAt } from './zones';

/** Widths tried for the slope from a raised surface down to the ground. */
const APRONS = [0.6, 0.35, 0.15];
const tintKey = (t: Tint, raised: number) => (((t[0] << 16) | (t[1] << 8) | t[2]) << 2) | raised;

/** Where an underpass runs through the chunk the ground has two levels. The main pass paints the lower one, with `low` in place of the usual shapes; a second pass (`up`) adds the ground above it, left open where the ramps are, and makes it solid. */
export interface Levels { up: boolean; low?: ShapeSet; /** all of the floor below that can be seen */ floor?: Shape[]; open?: Shape[]; /** share of the sky in view, 0..1, at a point of the lower level */ sky?: (x: number, z: number) => number }

export class Painter {
  readonly out: MeshSet; readonly n: number; /** m² of plan area painted as road, raised kerbside, path, mapped area and open terrain; together they cover the chunk exactly once */ readonly cover = new Float64Array(5);
  /** cell heights at grid nodes, and smooth slopes for normals */ private H: Float64Array; private gx: Float64Array; private gz: Float64Array; private growth: Uint8Array;
  /** road edges with something raised behind them */ readonly curbs: CurbStretch[] = [];
  private road: Shape[][]; private raised: Shape[][]; private flat: Shape[][]; areas: CellArea[][];
  // plane of the current triangle
  private y0 = 0; private sx = 0; private sz = 0; private ox = 0; private oz = 0; private nk = 0; private upper = false;
  /** curb-height samples (5×5) of the current cell, or null when constant */ private E: Float64Array | null = null;
  /** grid points that were lowered for an underpass */ private dug: Uint8Array | null = null; private low: Shape[][] = []; private isLow = false; /** `drape` works on: 0 everything, 1 only outside underpasses, 2 only inside */ within: 0 | 1 | 2 = 0;

  constructor(private map: MapData, private net: Net, shapes: ShapeSet, readonly x0: number, readonly z0: number, readonly cs: number, size: number, readonly detail: boolean, private levels?: Levels, /** another painter's meshes to add to */ out?: MeshSet) {
    this.out = out ?? new MeshSet();
    const n = (this.n = Math.round(size / cs)), m = n + 1; this.H = new Float64Array(m * m); this.gx = new Float64Array(m * m); this.gz = new Float64Array(m * m);
    const W = WORLD.n, src = map.heights, over = !detail || levels?.up, /* coarse chunks show no underpass */ st = cs / WORLD.cell, i0 = Math.round((x0 - WORLD.x0) / WORLD.cell), j0 = Math.round((z0 - WORLD.z0) / WORLD.cell), h = (i: number, j: number) => { const k = Math.max(0, Math.min(W - 1, j)) * W + Math.max(0, Math.min(W - 1, i)); return over ? map.nodeOver(k) : src[k]; };
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const a = i0 + i * st, b = j0 + j * st, k = j * m + i; this.H[k] = h(a, b); this.gx[k] = (h(a + st, b) - h(a - st, b)) / (2 * cs); this.gz[k] = (h(a, b + st) - h(a, b - st)) / (2 * cs); }
    if (levels) { this.dug = new Uint8Array(m * m); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const k = (j0 + j) * W + i0 + i; if (j0 + j < W && i0 + i < W && map.nodeOver(k) !== src[k]) this.dug[j * m + i] = 1; } if (levels.low) this.low = this.bin(levels.low.road); }
    this.road = this.bin(shapes.road); this.raised = this.bin(shapes.raised); this.flat = this.bin(shapes.flat);
    const near = map.areaGrid.query(x0, z0, x0 + size, z0 + size); this.areas = binAreas(map, near, x0, z0, cs, n); this.growth = this.growthMap(near);
  }

  /** Tint of open terrain by what grows there: 0 yards, 1 dry grass, 2 woodland floor. */
  private growthMap(near: Iterable<Area>): Uint8Array {
    const { n, cs } = this, m = n + 1, o = new Uint8Array(m * m);
    for (const a of near) { const v = a.kind === 'meadow' || a.kind === 'scrub' ? 1 : a.kind === 'wood' ? 2 : 0; if (v) rasterArea(a.rings, this.x0, this.z0, cs, m, (k, e, ref) => { if (ref && o[k] < v) o[k] = v; }); }
    return o;
  }

  private bin(list: Shape[]): Shape[][] {
    const { n, cs, x0, z0 } = this, cells: Shape[][] = new Array(n * n);
    for (const s of list) {
      const i0 = Math.max(0, Math.floor((s.x0 - x0) / cs)), i1 = Math.min(n - 1, Math.floor((s.x1 - x0) / cs)), j0 = Math.max(0, Math.floor((s.z0 - z0) / cs)), j1 = Math.min(n - 1, Math.floor((s.z1 - z0) / cs)), h = s.h;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const ax = x0 + i * cs, az = z0 + j * cs; let hit = true;
        for (let e = 0; e < h.length; e += 3) if (h[e] * (h[e] > 0 ? ax + cs : ax) + h[e + 1] * (h[e + 1] > 0 ? az + cs : az) + h[e + 2] <= 1e-5) { hit = false; break; }
        if (hit) (cells[j * n + i] ??= []).push(s);
      }
    }
    return cells;
  }

  run() { for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) this.cell(i, j); if (!this.levels?.up) { this.underlay(); this.skirts(); } return this.out; }
  /** Does the current triangle lie over an underpass? */
  private inCut() { const D = this.dug; if (!D) return false; const m = this.n + 1, k = this.nk; return !!(D[k + 1] || D[k + m] || (this.upper ? D[k + m + 1] : D[k])); }

  /** Coarse sheet strictly below the surface: hides hairline rounding gaps between fragments. */
  private underlay() {
    const { n, cs } = this, m = n + 1, st = Math.max(1, Math.round(32 / cs)), q = n / st, lo = new Float64Array((q + 1) * (q + 1)).fill(1e9), mesh = this.out.get(L.terrain), ids: number[] = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const h = this.H[j * m + i]; for (let b = Math.floor((j - 1) / st); b <= Math.floor(j / st); b++) for (let a = Math.floor((i - 1) / st); a <= Math.floor(i / st); a++) for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) { const k = (b + v) * (q + 1) + a + u; if (a + u >= 0 && a + u <= q && b + v >= 0 && b + v <= q && h < lo[k]) lo[k] = h; } }
    for (let j = 0; j <= q; j++) for (let i = 0; i <= q; i++) { const x = i * st * cs, z = j * st * cs; ids.push(mesh.vert(x, lo[j * (q + 1) + i] - 0.3, z, 0, 1, 0, x + this.x0, z + this.z0, WHITE, NOKEY)); }
    for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) { const k = j * (q + 1) + i; mesh.tri(ids[k], ids[k + q + 1], ids[k + 1]); mesh.tri(ids[k + 1], ids[k + q + 1], ids[k + q + 2]); }
  }
  /** Drops a curtain from the chunk border so neighbours at another level of detail never show a crack. */
  private skirts() {
    const { n, cs } = this, m = n + 1, D = this.detail ? 1.2 : 5, mesh = this.out.get(L.terrain);
    for (let side = 0; side < 4; side++) { let a0 = -1, a1 = -1; for (let i = 0; i <= n; i++) { const gi = side === 0 ? i : side === 1 ? n : side === 2 ? n - i : 0, gj = side === 0 ? 0 : side === 1 ? i : side === 2 ? n : n - i, k = gj * m + gi, x = gi * cs, z = gj * cs, y = this.H[k], v = (h: number) => mesh.vert(x, h, z, -this.gx[k], 1, -this.gz[k], x + this.x0, z + this.z0, WHITE, NOKEY), b0 = v(y), b1 = v(y - D); if (i) { mesh.quad(a0, b0, b1, a1); } a0 = b0; a1 = b1; } }
  }

  private setTriangle(i: number, j: number, upper: boolean) {
    const m = this.n + 1, k = j * m + i, H = this.H, c = this.cs; this.nk = k; this.upper = upper;
    if (!upper) { this.ox = i * c; this.oz = j * c; this.y0 = H[k]; this.sx = (H[k + 1] - H[k]) / c; this.sz = (H[k + m] - H[k]) / c; }
    else { this.ox = (i + 1) * c; this.oz = (j + 1) * c; this.y0 = H[k + m + 1]; this.sx = (H[k + m + 1] - H[k + m]) / c; this.sz = (H[k + m + 1] - H[k + 1]) / c; }
  }
  private planeY(lx: number, lz: number) { return this.y0 + this.sx * (lx - this.ox) + this.sz * (lz - this.oz); }
  /** Interpolates per-node values inside the current triangle. */
  private lerp(a: ArrayLike<number>, lx: number, lz: number) { const m = this.n + 1, k = this.nk, c = this.cs, u = (lx - this.ox) / c, v = (lz - this.oz) / c; return this.upper ? a[k + m + 1] + (a[k + m + 1] - a[k + m]) * u + (a[k + m + 1] - a[k + 1]) * v : a[k] + (a[k + 1] - a[k]) * u + (a[k + m] - a[k]) * v; }

  private cell(i: number, j: number) {
    const { n, cs } = this, k = j * n + i, ax = this.x0 + i * cs, az = this.z0 + j * cs, bx = ax + cs, bz = az + cs, road = this.road[k], raised = this.raised[k], flat = this.flat[k], areas = this.areas[k];
    this.E = raised ? this.curbSamples(ax, az) : null;
    const D = this.dug, m = n + 1, q = j * m + i, two = !!D && !!(D[q] || D[q + 1] || D[q + m] || D[q + m + 1]), up = !!this.levels?.up; if (up && !two) return;
    for (const upper of [false, true]) {
      this.setTriangle(i, j, upper); let rem: Poly[] = [upper ? [bx, az, bx, bz, ax, bz] : [ax, az, bx, az, ax, bz]];
      if (two && this.inCut() !== up) { if (up) continue; this.isLow = true; for (const s of this.low[k] ?? NOSHAPES) { const hit: Poly[] = []; rem = subtract(rem, s, hit); this.emitAll(hit, s.layer, s.tint, 0); if (!rem.length) break; } for (const s of this.levels!.floor ?? NOSHAPES) { if (!rem.length) break; const hit: Poly[] = []; rem = subtract(rem, s, hit); this.emitAll(hit, L.concrete, WHITE, 4); } this.emitAll(rem, -1, null, 4); /* behind the walls nothing is drawn */ this.isLow = false; continue; }
      if (up) for (const s of this.levels!.open!) { rem = subtract(rem, s, []); if (!rem.length) break; }
      if (road) for (const s of road) { const hit: Poly[] = []; rem = subtract(rem, s, hit); this.emitAll(hit, s.layer, s.tint, 0); if (!rem.length) break; }
      if (raised && rem.length) for (const s of raised) {
        let hit: Poly[] = []; rem = subtract(rem, s, hit);
        if (hit.length && s.prio >= 3 && flat) for (const f of flat) { const on: Poly[] = []; hit = subtract(hit, f, on); for (const p of on) this.emitRaised(p, f.layer, f.tint); if (!hit.length) break; } // paths and driveways cross the verge
        for (const p of hit) this.emitRaised(p, s.layer, s.tint); if (!rem.length) break;
      }
      if (flat && rem.length) for (const s of flat) { const hit: Poly[] = []; rem = subtract(rem, s, hit); this.emitAll(hit, s.layer, s.tint, 2); if (!rem.length) break; }
      if (areas && rem.length) for (const c of areas) { const hit: Poly[] = [], miss: Poly[] = []; for (const p of rem) splitByArea(p, c, ax, az, hit, miss); rem = miss; this.emitAll(hit, this.detail && c.style.layer === L.water ? -1 : c.style.layer, c.style.tint, 3); if (!rem.length) break; }
      this.emitAll(rem, L.terrain, null, 4);
    }
    if (this.detail && (road || raised) && two === up) this.edges(i, j, road ?? NOSHAPES, raised);
  }

  // ───────────── flat output ─────────────

  /** Layer -1 leaves a hole, for pool basins. */
  private emitAll(list: Poly[], layer: number, tint: Tint | null, kind: number) { for (const p of list) { this.cover[kind] += Math.abs(area2(p)) / 2; if (layer >= 0) this.emit(p, layer, tint, 0); } }
  /** Convex polygon in the current triangle's plane, plus `lift` (a constant or the curb field when negative). */
  private emit(p: Poly, layer: number, tint: Tint | null, raised: 0 | 1, e0 = 0, ex = 0, ez = 0) {
    const mesh = this.out.get(layer), n = p.length / 2, ids: number[] = []; let key = tint ? tintKey(tint, raised) : 0; const up = this.levels?.up, solid = raised || (up && !this.within); if (up || this.isLow) key = NOKEY;
    for (let q = 0; q < n; q++) {
      const x = p[q * 2], z = p[q * 2 + 1], lx = x - this.x0, lz = z - this.z0; let y = this.planeY(lx, lz); if (raised) y += e0 + ex * x + ez * z; else y += e0; let t = tint; if (!t) t = COVER_TINT[Math.round(this.lerp(this.growth, lx, lz) * 4)] ?? WHITE;
      ids.push(mesh.vert(lx, y, lz, -this.lerp(this.gx, lx, lz), 1, -this.lerp(this.gz, lx, lz), x, z, t, key, this.isLow ? Math.round(255 * this.levels!.sky!(x, z)) : 255));
      if (solid) SOLID[q] = this.out.solid.vert(x, y, z);
    }
    for (let q = 1; q < n - 1; q++) { if (Math.abs((p[q * 2] - p[0]) * (p[q * 2 + 3] - p[1]) - (p[q * 2 + 1] - p[1]) * (p[q * 2 + 2] - p[0])) < 1e-7) continue; mesh.tri(ids[0], ids[q + 1], ids[q]); if (solid) this.out.solid.tri(SOLID[0], SOLID[q + 1], SOLID[q]); }
  }

  private takes() { const w = this.within, c = this.inCut(); this.isLow = c && !this.levels!.up; return !w || (w === 2) === c; }
  /** Lays a flat convex polygon on the surface, `lift` metres above it, cut along the terrain triangles. */
  drape(p: Poly, lift: number, layer: number, tint: Tint) {
    const { cs, n, x0, z0 } = this; let ax = 1e9, az = 1e9, bx = -1e9, bz = -1e9; for (let i = 0; i < p.length; i += 2) { ax = Math.min(ax, p[i]); bx = Math.max(bx, p[i]); az = Math.min(az, p[i + 1]); bz = Math.max(bz, p[i + 1]); }
    const i0 = Math.max(0, Math.floor((ax - x0) / cs)), i1 = Math.min(n - 1, Math.floor((bx - x0) / cs)), j0 = Math.max(0, Math.floor((az - z0) / cs)), j1 = Math.min(n - 1, Math.floor((bz - z0) / cs));
    for (let i = i0; i <= i1; i++) {
      const cx = x0 + i * cs; let col: Poly | null = p; if (ax < cx) { split(col, 1, 0, -cx); col = inside; } if (col && bx > cx + cs) { split(col, -1, 0, cx + cs); col = inside; } if (!col) continue;
      for (let j = j0; j <= j1; j++) {
        const cz = z0 + j * cs; let c: Poly | null = col; if (az < cz) { split(c, 0, 1, -cz); c = inside; } if (c && bz > cz + cs) { split(c, 0, -1, cz + cs); c = inside; } if (!c) continue;
        split(c, -Math.SQRT1_2, -Math.SQRT1_2, (cx + cz + cs) * Math.SQRT1_2); const lo = inside, hi = outside;
        if (lo) { this.setTriangle(i, j, false); if (this.takes()) this.emit(lo, layer, tint, 0, lift); } if (hi) { this.setTriangle(i, j, true); if (this.takes()) this.emit(hi, layer, tint, 0, lift); }
      }
    }
  }

  // ───────────── curb-height field ─────────────

  private curbSamples(ax: number, az: number): Float64Array | null {
    if (!this.net.rampGrid.at(ax + 2, az + 2).length) return null; const o = new Float64Array(25); let flat = true;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { const v = CURB_H * rampFactor(this.net, ax + i, az + j); o[j * 5 + i] = v; if (v !== CURB_H) flat = false; }
    return flat ? null : o;
  }
  /** Curb height at a world point of the current cell, linear on the 1 m lattice. */
  private curbAt(x: number, z: number, ax: number, az: number): number {
    const E = this.E; if (!E) return CURB_H; const u = Math.max(0, Math.min(3.999999, x - ax)), v = Math.max(0, Math.min(3.999999, z - az)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * 5 + i;
    return a + b <= 1 ? E[k] + (E[k + 1] - E[k]) * a + (E[k + 5] - E[k]) * b : E[k + 6] + (E[k + 5] - E[k + 6]) * (1 - a) + (E[k + 1] - E[k + 6]) * (1 - b);
  }
  private emitRaised(p: Poly, layer: number, tint: Tint) {
    this.cover[1] += Math.abs(area2(p)) / 2;
    if (!this.E) { this.emit(p, layer, tint, 1, CURB_H); return; }
    const i = this.nk % (this.n + 1), j = (this.nk / (this.n + 1)) | 0; this.refine(p, layer, tint, this.x0 + i * 4, this.z0 + j * 4, this.upper ? 4 : 0, this.upper ? 4 : 0, this.upper ? -4 : 4);
  }
  /** Splits the triangle with right angle at (u, v) and signed leg s (m, cell-local) until the curb field is linear on it. */
  private refine(p: Poly, layer: number, tint: Tint, ax: number, az: number, u: number, v: number, s: number) {
    const E = this.E!, e = (a: number, b: number) => E[(v + b) * 5 + u + a], o = e(0, 0), gx = (e(s, 0) - o) / s, gz = (e(0, s) - o) / s, d = Math.sign(s), m = Math.abs(s); let linear = true;
    for (let b = 0; b <= m && linear; b++) for (let a = 0; a + b <= m; a++) if (Math.abs(e(a * d, b * d) - (o + gx * a * d + gz * b * d)) > 1e-4) { linear = false; break; }
    if (linear || m === 1) { this.emit(p, layer, tint, 1, o - gx * (ax + u) - gz * (az + v), gx, gz); return; }
    const h = s / 2, X = ax + u + h, Z = az + v + h; let rest: Poly | null = p; const sub = (a: number, b: number, c: number, uu: number, vv: number, ss: number) => { if (!rest) return; split(rest, a, b, c); const q = inside, r = outside; if (q) this.refine(q, layer, tint, ax, az, uu, vv, ss); rest = r; };
    sub(d, 0, -d * X, u + h, v, h); // beyond the vertical midline
    sub(0, d, -d * Z, u, v + h, h); // beyond the horizontal midline
    sub(-d, -d, d * (ax + u + az + v + h), u, v, h); // corner at the right angle
    if (rest) this.refine(rest, layer, tint, ax, az, u + h, v + h, -h);
  }

  // ───────────── curb faces and back slopes ─────────────

  private edges(i: number, j: number, road: Shape[], raised: Shape[] | undefined) {
    if (!raised) return; const ax = this.x0 + i * this.cs, az = this.z0 + j * this.cs;
    for (const s of road) if (s.out) for (const o of s.out) this.edge(s, o, ax, az, road, raised, true);
    for (const s of raised) if (s.out) for (const o of s.out) this.edge(s, o, ax, az, road, raised, false);
  }
  private edge(s: Shape, o: NonNullable<Shape['out']>[number], cx: number, cz: number, road: Shape[], raised: Shape[], face: boolean) {
    const p = s.p, n = p.length / 2, a = o[0], b = (a + 1) % n, x0 = p[a * 2], z0 = p[a * 2 + 1], dx = p[b * 2] - x0, dz = p[b * 2 + 1] - z0, len = Math.hypot(dx, dz); if (len < 1e-3) return;
    const r = clipToCell(x0, z0, dx, dz, cx, cz, this.cs); if (!r) return; let iv: [number, number][] = [r]; const m0x = o[1], m0z = o[2], m1x = o[3], m1z = o[4];
    const shifted = (d: number): [number, number, number, number] => [x0 + m0x * d, z0 + m0z * d, x0 + dx + m1x * d, z0 + dz + m1z * d], e = shifted(0.01);
    for (const q of road) if (q !== s && iv.length) { const h = segInside(q, ...e, 1e-4); if (h) iv = cutIntervals(iv, h[0], h[1]); }
    if (face) { // keep only where something raised stands behind the road edge
      const f = shifted(0.05); let gap: [number, number][] = [[0, 1]]; for (const q of raised) { const h = segInside(q, ...f, 1e-4); if (h) gap = cutIntervals(gap, h[0], h[1]); } for (const g of gap) iv = cutIntervals(iv, g[0], g[1]);
    } else for (const q of raised) if (q !== s && iv.length) { const h = segInside(q, ...e, 1e-4); if (h) iv = cutIntervals(iv, h[0], h[1]); }
    for (const [t0, t1] of iv) { if ((t1 - t0) * len < 0.004) continue; const ts = this.coalesce(this.lattice(x0, z0, dx, dz, t0, t1, cx, cz), x0, z0, dx, dz, cx, cz); for (let k = 1; k < ts.length; k++) this.sweep(x0, z0, dx, dz, ts[k - 1], ts[k], [m0x, m0z, m1x, m1z], cx, cz, face, road); }
  }
  /** Breakpoints where a segment crosses the triangle diagonal, or the 1 m lattice where the curb height varies. */
  private lattice(x0: number, z0: number, dx: number, dz: number, t0: number, t1: number, cx: number, cz: number): number[] {
    const st = this.E ? 1 : this.cs, ts = [t0, t1], cut = (d: number, v0: number) => { if (Math.abs(d) < 1e-9) return; const lo = Math.min(v0 + d * t0, v0 + d * t1), hi = Math.max(v0 + d * t0, v0 + d * t1); for (let k = Math.ceil(lo / st); k * st < hi; k++) { const t = (k * st - v0) / d; if (t > t0 + 1e-6 && t < t1 - 1e-6) ts.push(t); } };
    cut(dx + dz, x0 - cx + z0 - cz); if (this.E) { cut(dx, x0 - cx); cut(dz, z0 - cz); }
    return ts.sort((p, q) => p - q);
  }
  /** Drops breakpoints where ground and curb height run straight through. */
  private coalesce(ts: number[], x0: number, z0: number, dx: number, dz: number, cx: number, cz: number): number[] {
    if (ts.length < 3) return ts; const y = ts.map(t => { const x = x0 + dx * t, z = z0 + dz * t; return this.heightAt(x, z) + this.curbAt(x, z, cx, cz); }), g = ts.map(t => this.heightAt(x0 + dx * t, z0 + dz * t)), o = [0];
    for (let k = 1; k < ts.length - 1; k++) { const a = o[o.length - 1], f = (ts[k] - ts[a]) / (ts[k + 1] - ts[a] || 1); if (Math.abs(y[a] + (y[k + 1] - y[a]) * f - y[k]) > 5e-4 || Math.abs(g[a] + (g[k + 1] - g[a]) * f - g[k]) > 5e-4) o.push(k); }
    o.push(ts.length - 1); return o.map(k => ts[k]);
  }
  private sweep(x0: number, z0: number, dx: number, dz: number, ta: number, tb: number, m: number[], cx: number, cz: number, face: boolean, road: Shape[]) {
    const ax = x0 + dx * ta, az = z0 + dz * ta, bx = x0 + dx * tb, bz = z0 + dz * tb, ea = this.curbAt(ax, az, cx, cz), eb = this.curbAt(bx, bz, cx, cz), ya = this.heightAt(ax, az), yb = this.heightAt(bx, bz);
    if (face) { const u = (t: number) => { const x = m[0] + (m[2] - m[0]) * t, z = m[1] + (m[3] - m[1]) * t, l = Math.hypot(x, z) || 1; return [x / l, z / l]; }, [max, maz] = u(ta), [mbx, mbz] = u(tb); this.curbs.push({ ax, az, bx, bz, max, maz, mbx, mbz, ya, yb, ea, eb, zone: zoneAt(this.map, this.net, (ax + bx) / 2, (az + bz) / 2) }); }
    if (ea < 0.004 && eb < 0.004) return; const nx = m[0] + (m[2] - m[0]) * ((ta + tb) / 2), nz = m[1] + (m[3] - m[1]) * ((ta + tb) / 2);
    if (face) { this.barrier(ax, az, bx, bz, ya - 0.04, ya + ea, yb - 0.04, yb + eb, -nx, -nz); return; }
    // the apron stops short of a road beside it; with no room at all the edge is a second curb face
    const out = (t: number, k: number, w: number) => (k ? az + (bz - az) * ((t - ta) / (tb - ta)) : ax + (bx - ax) * ((t - ta) / (tb - ta))) + (m[k] + (m[k + 2] - m[k]) * t) * w; let w = 0;
    for (const q of APRONS) if (![ta, (ta + tb) / 2, tb].some(t => { const x = out(t, 0, q), z = out(t, 1, q); return road.some(r => contains(r, x, z)); })) { w = q; break; }
    if (!w) { this.wall(ax, az, bx, bz, ya - 0.04, ya + ea, yb - 0.04, yb + eb, nx, nz, L.concrete); return; }
    let oax = out(ta, 0, w), oaz = out(ta, 1, w), obx = out(tb, 0, w), obz = out(tb, 1, w);
    if ((obx - oax) * dx + (obz - oaz) * dz <= 0) { oax = obx = (oax + obx) / 2; oaz = obz = (oaz + obz) / 2; } // tight inside bend: the apron closes to a point
    const layer = this.layerAt((oax + obx) / 2, (oaz + obz) / 2);
    this.slope(ax, ya + ea, az, bx, yb + eb, bz, obx, this.heightAt(obx, obz) - 0.02, obz, oax, this.heightAt(oax, oaz) - 0.02, oaz, layer.layer, layer.tint);
  }
  /** Terrain height on this painter's own grid. */
  heightAt(x: number, z: number): number {
    const n = this.n, m = n + 1, u = Math.max(0, Math.min(n - 1e-6, (x - this.x0) / this.cs)), v = Math.max(0, Math.min(n - 1e-6, (z - this.z0) / this.cs)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * m + i, H = this.H;
    return a + b <= 1 ? H[k] + (H[k + 1] - H[k]) * a + (H[k + m] - H[k]) * b : H[k + m + 1] + (H[k + m] - H[k + m + 1]) * (1 - a) + (H[k + 1] - H[k + m + 1]) * (1 - b);
  }
  /** Slot at ground level beside a raised edge. */
  private layerAt(x: number, z: number): { layer: number; tint: Tint } {
    const n = this.n, i = Math.max(0, Math.min(n - 1, Math.floor((x - this.x0) / this.cs))), j = Math.max(0, Math.min(n - 1, Math.floor((z - this.z0) / this.cs))), k = j * n + i;
    for (const s of this.flat[k] ?? NOSHAPES) if (contains(s, x, z)) return s; for (const c of this.areas[k] ?? []) if (!c.edges || insideAt(c.edges, c.ref, this.x0 + i * this.cs, this.z0 + j * this.cs, x, z)) return c.style;
    return LAWN;
  }
  /** Vertical quad facing (nx, nz); also a collider. */
  wall(ax: number, az: number, bx: number, bz: number, a0: number, a1: number, b0: number, b1: number, nx: number, nz: number, layer: number, tint: Tint = WHITE, solid = true) {
    if ((bx - ax) * nz - (bz - az) * nx < 0) { let t = ax; ax = bx; bx = t; t = az; az = bz; bz = t; t = a0; a0 = b0; b0 = t; t = a1; a1 = b1; b1 = t; }
    const m = this.out.get(layer), l = Math.hypot(bx - ax, bz - az), X = this.x0, Z = this.z0, u0 = Math.abs(bx - ax) > Math.abs(bz - az) ? ax : az, v = (x: number, y: number, z: number, u: number) => m.vert(x - X, y, z - Z, nx, 0, nz, u0 + u, y, tint, NOKEY);
    m.quad(v(ax, a0, az, 0), v(bx, b0, bz, l), v(bx, b1, bz, l), v(ax, a1, az, 0));
    if (solid) { const c = this.out.solid; c.quad(c.vert(ax, a0, az), c.vert(bx, b0, bz), c.vert(bx, b1, bz), c.vert(ax, a1, az)); }
  }
  /** Collider only: the visible face comes from curbs.ts. */
  private barrier(ax: number, az: number, bx: number, bz: number, a0: number, a1: number, b0: number, b1: number, nx: number, nz: number) {
    const c = this.out.solid, p = c.vert(ax, a0, az), q = c.vert(bx, b0, bz), r = c.vert(bx, b1, bz), t = c.vert(ax, a1, az); if ((bx - ax) * nz - (bz - az) * nx < 0) c.quad(q, p, t, r); else c.quad(p, q, r, t);
  }
  /** Any quad given in perimeter order, oriented to face up; also a collider. */
  slope(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number, layer: number, tint: Tint = WHITE, solid = true) {
    let nx = (cy - ay) * (dz - bz) - (cz - az) * (dy - by), ny = (cz - az) * (dx - bx) - (cx - ax) * (dz - bz), nz = (cx - ax) * (dy - by) - (cy - ay) * (dx - bx); const flip = ny < 0; if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const m = this.out.get(layer), X = this.x0, Z = this.z0, v = (x: number, y: number, z: number) => m.vert(x - X, y, z - Z, nx, ny, nz, x, z, tint, NOKEY), a = v(ax, ay, az), b = v(bx, by, bz), c = v(cx, cy, cz), d = v(dx, dy, dz); if (flip) m.quad(d, c, b, a); else m.quad(a, b, c, d);
    if (solid) { const s = this.out.solid, p = s.vert(ax, ay, az), q = s.vert(bx, by, bz), r = s.vert(cx, cy, cz), t = s.vert(dx, dy, dz); if (flip) s.quad(t, r, q, p); else s.quad(p, q, r, t); }
  }
}


const NOSHAPES: Shape[] = [], SOLID: number[] = [], LAWN = { layer: L.lawn, tint: WHITE };
const COVER_TINT: Tint[] = Array.from({ length: 9 }, (_, i) => { const a = [255, 255, 255], b = [226, 206, 150], c = [168, 152, 118], u = i / 4, [p, q, t] = u < 1 ? [a, b, u] : [b, c, u - 1]; return [0, 1, 2].map(k => Math.round(p[k] + (q[k] - p[k]) * t)) as unknown as Tint; });

function clipToCell(x: number, z: number, dx: number, dz: number, cx: number, cz: number, cs: number): [number, number] | null {
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 2; k++) { const d = k ? dz : dx, a = k ? z : x, lo = k ? cz : cx, hi = lo + cs; if (Math.abs(d) < 1e-9) { if (a < lo || a >= hi) return null; continue; } let u = (lo - a) / d, v = (hi - a) / d; if (u > v) { const t = u; u = v; v = t; } if (u > t0) t0 = u; if (v < t1) t1 = v; }
  return t1 - t0 > 1e-7 ? [t0, t1] : null;
}
