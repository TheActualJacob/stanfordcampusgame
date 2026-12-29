/** Helpers for free-standing geometry (decks, rails, steps, pool edges) written straight into a chunk's meshes in world coordinates. */
import type { Tint } from './layers';
import { WHITE } from './layers';
import { NOKEY, type ColliderMesh, type MeshSet } from './mesh';

export type P3 = readonly [number, number, number];
const upright = (a: P3, b: P3, c: P3) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], ny = uz * vx - ux * vz; return Math.abs(ny) < 0.4 * Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx); };

export class Builder {
  /** Share of the sky in view, 0..255, for pieces that lie in the dark. */ alpha: (() => number) | null = null; /** Where upright solid faces go instead of the ground's collider: people far from the camera only look for walls that are not ground. */ walls: ColliderMesh | null = null; /** Triangles that throw shadows; the ground itself throws none. */ shade: number[] | null = null;
  constructor(readonly out: MeshSet, readonly x0: number, readonly z0: number, readonly x1: number, readonly z1: number) {}

  /** A piece belongs to exactly one chunk: the one that holds its middle. */
  owns(x: number, z: number): boolean { return x >= this.x0 && x < this.x1 && z >= this.z0 && z < this.z1; }

  /** Quad in perimeter order, turned so that it faces `toward`. UVs are metres on the best-fitting plane. */
  quad(layer: number, a: P3, b: P3, c: P3, d: P3, toward: P3, tint: Tint = WHITE, solid = false): void {
    const ex = c[0] - a[0], ey = c[1] - a[1], ez = c[2] - a[2], fx = d[0] - b[0], fy = d[1] - b[1], fz = d[2] - b[2];
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    if (nx * toward[0] + ny * toward[1] + nz * toward[2] < 0) { const t = b; b = d; d = t; nx = -nx; ny = -ny; nz = -nz; }
    const flat = Math.abs(ny) > 0.7 * l, alongX = Math.abs(nz) > Math.abs(nx), mesh = this.out.get(layer);
    const v = (p: P3) => mesh.vert(p[0] - this.x0, p[1], p[2] - this.z0, nx, ny, nz, flat || alongX ? p[0] : p[2], flat ? p[2] : p[1], tint, NOKEY, this.alpha ? this.alpha() : 255);
    // where a strip folds over itself in a hairpin one half faces backwards; it is covered by its neighbour and left out
    const faces = (p: P3, q: P3, r: P3) => ((q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1])) * nx + ((q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2])) * ny + ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) * nz > 0;
    if (faces(a, b, c) && faces(a, c, d)) mesh.quad(v(a), v(b), v(c), v(d)); else if (faces(a, b, c)) mesh.tri(v(a), v(b), v(c)); else if (faces(a, c, d)) mesh.tri(v(a), v(c), v(d));
    if (solid) this.solid(a, b, c, d);
  }
  /** Single triangle, turned so that it faces `toward`. */
  tri(layer: number, a: P3, b: P3, c: P3, toward: P3, tint: Tint = WHITE, solid = false): void {
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.hypot(nx, ny, nz) < 1e-6) return;
    if (nx * toward[0] + ny * toward[1] + nz * toward[2] < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; } const m = this.out.get(layer), v = (p: P3) => m.vert(p[0] - this.x0, p[1], p[2] - this.z0, nx, ny, nz, p[0], p[2], tint, NOKEY, this.alpha ? this.alpha() : 255); m.tri(v(a), v(b), v(c)); if (solid) { const s = this.out.solid, w = (p: P3) => s.vert(p[0], p[1], p[2]); s.tri(w(a), w(b), w(c)); }
  }
  /** Collision-only quad. */
  solid(a: P3, b: P3, c: P3, d: P3): void { const s = this.walls && upright(a, b, c) ? this.walls : this.out.solid, v = (p: P3) => s.vert(p[0], p[1], p[2]); s.quad(v(a), v(b), v(c), v(d)); }

  /** Box along a horizontal direction (ux, uz): half length, half width, bottom and top. The underside is left open. */
  box(layer: number, x: number, z: number, ux: number, uz: number, hl: number, hw: number, y0: number, y1: number, tint: Tint = WHITE, solid = false, ends = true): void {
    const at = (l: number, w: number, y: number): P3 => [x + ux * l - uz * w, y, z + uz * l + ux * w];
    this.quad(layer, at(-hl, -hw, y1), at(hl, -hw, y1), at(hl, hw, y1), at(-hl, hw, y1), [0, 1, 0], tint, solid);
    for (const s of [-1, 1]) this.quad(layer, at(-hl, s * hw, y0), at(hl, s * hw, y0), at(hl, s * hw, y1), at(-hl, s * hw, y1), [-uz * s, 0, ux * s], tint, solid);
    if (ends) for (const s of [-1, 1]) this.quad(layer, at(s * hl, -hw, y0), at(s * hl, hw, y0), at(s * hl, hw, y1), at(s * hl, -hw, y1), [ux * s, 0, uz * s], tint, solid);
  }
  /** Beam between two points at different heights: top and both sides. */
  beam(layer: number, a: P3, b: P3, hw: number, h: number, tint: Tint = WHITE): void {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, sx = (-(b[2] - a[2]) / l) * hw, sz = ((b[0] - a[0]) / l) * hw;
    const p = (q: P3, s: number, y: number): P3 => [q[0] + sx * s, q[1] + y, q[2] + sz * s];
    this.quad(layer, p(a, -1, h), p(b, -1, h), p(b, 1, h), p(a, 1, h), [0, 1, 0], tint);
    for (const s of [-1, 1]) this.quad(layer, p(a, s, 0), p(b, s, 0), p(b, s, h), p(a, s, h), [sx * s, 0, sz * s], tint);
  }
}
