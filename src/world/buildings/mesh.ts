/** Growable vertex buffers per material slot, plus the wall-space drawing helpers everything else is built from. */
import { S, SLOTS, type SlotMesh } from './types';

/** Growable vertex arrays. The byte attributes are written as whole 32-bit words. */
class Buf {
  n = 0; k = 0; pos = new Float32Array(3 * 1024); nor = new Uint32Array(1024); uv = new Float32Array(2 * 1024); col = new Uint32Array(1024); id = new Uint32Array(1024); idx = new Uint32Array(6 * 1024); grid: Uint16Array | null = null; win: Uint32Array | null = null; org: Float32Array | null = null; trim: Uint32Array | null = null;
  cells() { this.grid = new Uint16Array(4 * 1024); this.win = new Uint32Array(1024); this.org = new Float32Array(3 * 1024); this.trim = new Uint32Array(1024); }
  room(v: number, i: number) {
    if ((this.n + v) * 3 > this.pos.length) { const c = Math.max(this.n + v, (this.pos.length / 3) * 2); this.pos = grow(this.pos, c * 3); this.nor = grow(this.nor, c); this.uv = grow(this.uv, c * 2); this.col = grow(this.col, c); this.id = grow(this.id, c); if (this.grid) { this.grid = grow(this.grid, c * 4); this.win = grow(this.win!, c); this.org = grow(this.org!, c * 3); this.trim = grow(this.trim!, c); } }
    if (this.k + i > this.idx.length) this.idx = grow(this.idx, Math.max(this.k + i, this.idx.length * 2));
  }
}
const same = (p: Float64Array, i: number, j: number) => { const x = p[i] - p[j], y = p[i + 1] - p[j + 1], z = p[i + 2] - p[j + 2]; return x * x + y * y + z * z < 1e-10; };
const pack = (a: number, b: number, c: number, d: number) => ((a & 255) | ((b & 255) << 8) | ((c & 255) << 16) | (d << 24)) >>> 0;
const bytes = (a: Uint32Array, n: number) => new Uint8Array(a.buffer.slice(0, n * 4) as ArrayBuffer);
function grow<T extends Float32Array | Int8Array | Uint8Array | Uint16Array | Uint32Array>(a: T, n: number): T { const b = new (a.constructor as any)(n) as T; b.set(a as any); return b; }

export type RGB = [number, number, number];
export const rgb = (hex: number): RGB => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
/** sRGB byte → linear byte: vertex colours are linear in three.js. */
const LINEAR = Uint8Array.from({ length: 256 }, (_, i) => { const c = i / 255; return Math.round(255 * (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)); });
export const shade = (c: RGB, f: number): RGB => [Math.min(255, c[0] * f), Math.min(255, c[1] * f), Math.min(255, c[2] * f)];

export class MeshBuilder {
  private bufs: Buf[] = SLOTS.map(() => new Buf()); /** Current tint per slot. */ tint: RGB[] = SLOTS.map(() => [255, 255, 255]);
  /** Raw id bytes written to each vertex. */ id: [number, number, number, number] = [0, 0, 0, 0]; /** Optional slot remap: coarse levels draw everything with one or two materials. */ map: number[] | null = null; grid: [number, number, number, number] = [1, 1, 0, 0]; win: [number, number, number, number] = [0, 0, 0, 0];
  /** First bay and floor (s, y) and eave height of the current wall. */ org: [number, number, number] = [0, 0, 1e4]; /** Frame colour and reveal of the current windows. */ trim: [number, number, number, number] = [0, 0, 0, 0]; /** Room kind behind the windows (types.ts Room). */ room = 0; /** Side number, written to walls of the near level. */ side = -1;
  /** While true, triangles belong to the closed building shell and are summed in `flux` (tests check that the shell is watertight). */ shell = true; flux = [0, 0, 0]; /** Building the shadow hull: undersides are drawn, flush details are not. */ cast = false; /** Keep only the main body: tests measure it without its additions. */ bodyOnly = false;
  /** cells: 'mid' or 'near' adds the window grid to the slots that draw walls or glass. */
  constructor(public ox = 0, public oz = 0, cells: boolean | 'mid' | 'near' = false) { if (cells) this.bufs.forEach((b, i) => { if (cells === 'near' ? !isWall(i) && i !== S.glass : i !== S.stucco) return; b.cells(); }); }
  reset(ox: number, oz: number) { this.ox = ox; this.oz = oz; for (const b of this.bufs) b.n = b.k = 0; this.flux = [0, 0, 0]; this.shell = true; this.side = -1; this.room = 0; this.blank(1e4); }
  /** Plain wall without windows up to an eave at `top`. */
  blank(top = this.org[2]) { this.grid = [1, 1, 0, 0]; this.win = [0, 0, 0, 0]; this.org = [0, 0, top]; }
  get tris() { let t = 0; for (const b of this.bufs) t += b.k; return t / 3; }
  setId(a: number, b: number, c: number, d: number) { this.id[0] = a; this.id[1] = b; this.id[2] = c; this.id[3] = d; }

  /** Appends the corners; every attribute except position and uv is the same for all of them. */
  private verts(b: Buf, slot: number, p: ArrayLike<number>, uv: ArrayLike<number>, n: number, normal: number) {
    const t = this.tint[slot], q = this.id, wall = isWall(slot), color = pack(LINEAR[t[0] | 0], LINEAR[t[1] | 0], LINEAR[t[2] | 0], this.room), id = pack(q[0], this.side >= 0 && wall ? this.side : q[1], q[2], q[3]), { pos, uv: tex, nor, col, id: ids } = b; let i = b.n, a = i * 3, c = i * 2; const ox = this.ox, oz = this.oz;
    for (let k = 0; k < n; k++, i++) { pos[a++] = p[k * 3] - ox; pos[a++] = p[k * 3 + 1]; pos[a++] = p[k * 3 + 2] - oz; tex[c++] = uv[k * 2]; tex[c++] = uv[k * 2 + 1]; nor[i] = normal; col[i] = color; ids[i] = id; }
    const grid = b.grid; if (grid) { const g = this.grid, w = this.win, o = this.org, r = this.trim, win = pack(w[0], w[1], w[2], w[3]), trim = pack(r[0], r[1], r[2], r[3]), g0 = Math.min(65535, g[0] * 4096 + .5), g1 = Math.min(65535, g[1] * 4096 + .5); for (let k = b.n; k < i; k++) { grid[k * 4] = g0; grid[k * 4 + 1] = g1; grid[k * 4 + 2] = g[2]; grid[k * 4 + 3] = g[3]; b.win![k] = win; b.trim![k] = trim; b.org![k * 3] = o[0]; b.org![k * 3 + 1] = o[1]; b.org![k * 3 + 2] = o[2]; } }
    b.n = i;
  }
  /** Flat polygon. Points as x,y,z triples; (hx,hy,hz) = any vector on the visible side; triangles index into the points. */
  poly(slot: number, p: ArrayLike<number>, uv: ArrayLike<number>, tris: ArrayLike<number>, hx: number, hy: number, hz: number) {
    if (this.bodyOnly && !this.shell) return;
    let ax = 0, ay = 0, az = 0; const n = p.length / 3;
    for (let i = 0, j = n - 1; i < n; j = i++) { const a = j * 3, b = i * 3; ax += (p[a + 1] - p[b + 1]) * (p[a + 2] + p[b + 2]); ay += (p[a + 2] - p[b + 2]) * (p[a] + p[b]); az += (p[a] - p[b]) * (p[a + 1] + p[b + 1]); }
    const l = Math.hypot(ax, ay, az); if (l < 2e-5) return; const flip = ax * hx + ay * hy + az * hz < 0 ? -1 : 1, b = this.bufs[this.map ? this.map[slot] : slot], base = b.n, s = (127 * flip) / l; b.room(n, tris.length); this.id[3] = slot; this.verts(b, slot, p, uv, n, pack(Math.round(ax * s), Math.round(ay * s), Math.round(az * s), 0));
    for (let i = 0; i < tris.length; i += 3) {
      const i0 = tris[i] * 3, i1 = tris[i + 1] * 3, i2 = tris[i + 2] * 3, ux = p[i1] - p[i0], uy = p[i1 + 1] - p[i0 + 1], uz = p[i1 + 2] - p[i0 + 2], vx = p[i2] - p[i0], vy = p[i2 + 1] - p[i0 + 1], vz = p[i2 + 2] - p[i0 + 2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, d = (cx * ax + cy * ay + cz * az) * flip; if (cx * cx + cy * cy + cz * cz < 1e-12) continue; const w = d < 0;
      b.idx[b.k++] = base + tris[i]; b.idx[b.k++] = base + tris[i + (w ? 2 : 1)]; b.idx[b.k++] = base + tris[i + (w ? 1 : 2)]; if (this.shell) { const q = w ? -.5 : .5; this.flux[0] += cx * q; this.flux[1] += cy * q; this.flux[2] += cz * q; }
    }
  }
  private p4 = new Float64Array(12); private u4 = new Float64Array(8);
  /** Convex flat quad a-b-c-d in order; h = hint towards the visible side. Nine of ten faces are these, so they take a short way. */
  quad(slot: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number, hx: number, hy: number, hz: number, u0: number, v0: number, u1: number, v1: number, u2: number, v2: number, u3: number, v3: number) {
    if (this.bodyOnly && !this.shell) return; const ex = cx - ax, ey = cy - ay, ez = cz - az, fx = dx - bx, fy = dy - by, fz = dz - bz, nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx, l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l < 2e-5) return; // twice the area, along the normal
    const p = this.p4, u = this.u4; p[0] = ax; p[1] = ay; p[2] = az; p[3] = bx; p[4] = by; p[5] = bz; p[6] = cx; p[7] = cy; p[8] = cz; p[9] = dx; p[10] = dy; p[11] = dz; u[0] = u0; u[1] = v0; u[2] = u1; u[3] = v1; u[4] = u2; u[5] = v2; u[6] = u3; u[7] = v3;
    const flip = nx * hx + ny * hy + nz * hz < 0 ? -1 : 1, b = this.bufs[this.map ? this.map[slot] : slot], base = b.n, s = (127 * flip) / l; b.room(4, 6); this.id[3] = slot; this.verts(b, slot, p, u, 4, pack(Math.round(nx * s), Math.round(ny * s), Math.round(nz * s), 0));
    // corners that fall together leave a triangle
    const ix = b.idx, i = flip < 0 ? 2 : 1, j = 3 - i; let k = b.k; if (!same(p, 0, 3) && !same(p, 3, 6)) { ix[k++] = base; ix[k++] = base + i; ix[k++] = base + j; } if (!same(p, 6, 9) && !same(p, 9, 0)) { ix[k++] = base; ix[k++] = base + i + 1; ix[k++] = base + j + 1; } b.k = k;
    if (this.shell) { const q = flip * .5; this.flux[0] += nx * q; this.flux[1] += ny * q; this.flux[2] += nz * q; }
  }
  /** Index length per buffer, to split a mesh into parts later. */
  marks(): number[] { return this.bufs.map(b => b.k); }
  finish(marks: number[][] = []): SlotMesh[] {
    const out: SlotMesh[] = []; this.bufs.forEach((b, slot) => { if (!b.k) return; const m: SlotMesh = { slot, position: b.pos.slice(0, b.n * 3), normal: new Int8Array(b.nor.buffer.slice(0, b.n * 4) as ArrayBuffer), uv: b.uv.slice(0, b.n * 2), color: bytes(b.col, b.n), aId: bytes(b.id, b.n), index: b.idx.slice(0, b.k) }; if (marks.length) m.ends = marks.map(k => k[slot]); if (b.grid) { m.aGrid = b.grid.slice(0, b.n * 4); m.aWin = bytes(b.win!, b.n); m.aOrg = b.org!.slice(0, b.n * 3); m.aTrim = bytes(b.trim!, b.n); } out.push(m); }); return out;
  }
}
const QUAD = [0, 1, 2, 0, 2, 3];
const isWall = (slot: number) => slot <= S.panel;
export const linear = (c: RGB): RGB => [LINEAR[c[0] | 0], LINEAR[c[1] | 0], LINEAR[c[2] | 0]];
/** A rectangle of a side with one window grid. */
export interface Cell { s0: number; s1: number; y0: number; y1: number; grid: [number, number, number, number]; win: [number, number, number, number]; org: [number, number, number]; trim: [number, number, number, number] }
export const FRONT = 1, LEFT = 2, RIGHT = 4, TOP = 8, BOTTOM = 16, BACK = 32, ALL = 63;

/**
 * Wall space of one footprint edge: s runs left to right as seen from outside, y up, d outwards from the wall.
 * uv: u = s along the wall (carried round the corner on reveals), v = y, both in metres.
 */
export class Wall {
  /** Rectangles that cover the side. Walls and glass are cut at their borders and carry their grid. */ cells: Cell[] | null = null;
  constructor(public m: MeshBuilder, public x: number, public z: number, public dx: number, public dz: number) {}
  private use(c: Cell) { const m = this.m; m.grid = c.grid; m.win = c.win; m.org = c.org; m.trim = c.trim; }
  get nx() { return -this.dz; } get nz() { return this.dx; }
  wx(s: number, d: number) { return this.x + this.dx * s - this.dz * d; } wz(s: number, d: number) { return this.z + this.dz * s + this.dx * d; }
  /** Vertical face looking outwards (dir 1) or inwards (dir -1). */
  face(slot: number, s0: number, s1: number, y0: number, y1: number, d = 0, dir: 1 | -1 = 1) {
    const c = this.cells; if (!c || !(slot === S.glass || (isWall(slot) && dir === 1))) return this.plain(slot, s0, s1, y0, y1, d, dir);
    for (const k of c) if (k.y1 > y0 && k.y0 < y1 && k.s1 > s0 && k.s0 < s1) { this.use(k); this.plain(slot, Math.max(s0, k.s0), Math.min(s1, k.s1), Math.max(y0, k.y0), Math.min(y1, k.y1), d, dir); } this.m.blank();
  }
  private plain(slot: number, s0: number, s1: number, y0: number, y1: number, d: number, dir: 1 | -1) { if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return; const x0 = this.wx(s0, d), z0 = this.wz(s0, d), x1 = this.wx(s1, d), z1 = this.wz(s1, d); this.m.quad(slot, x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0, this.nx * dir, 0, this.nz * dir, s0, y0, s1, y0, s1, y1, s0, y1); }
  /** Vertical face across the wall at s, looking along +s (dir 1) or -s (dir -1). */
  side(slot: number, s: number, y0: number, y1: number, d0: number, d1: number, dir: 1 | -1) { if (Math.abs(d1 - d0) < 1e-4 || y1 - y0 < 1e-4) return; const x0 = this.wx(s, d0), z0 = this.wz(s, d0), x1 = this.wx(s, d1), z1 = this.wz(s, d1); this.m.quad(slot, x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0, this.dx * dir, 0, this.dz * dir, s - d0 * dir, y0, s - d1 * dir, y0, s - d1 * dir, y1, s - d0 * dir, y1); }
  /** Horizontal face, up (dir 1) or down (dir -1). */
  flat(slot: number, s0: number, s1: number, y: number, d0: number, d1: number, dir: 1 | -1) { if (s1 - s0 < 1e-4 || Math.abs(d1 - d0) < 1e-4) return; this.m.quad(slot, this.wx(s0, d0), y, this.wz(s0, d0), this.wx(s1, d0), y, this.wz(s1, d0), this.wx(s1, d1), y, this.wz(s1, d1), this.wx(s0, d1), y, this.wz(s0, d1), 0, dir, 0, s0, d0, s1, d0, s1, d1, s0, d1); }
  /** Quad through four (s, y, d) points; visible from the side the hint (s, y, d) points to. */
  quad(slot: number, a: number[], b: number[], c: number[], d: number[], hint: [number, number, number]) {
    const e = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), f = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    this.m.quad(slot, this.wx(a[0], a[2]), a[1], this.wz(a[0], a[2]), this.wx(b[0], b[2]), b[1], this.wz(b[0], b[2]), this.wx(c[0], c[2]), c[1], this.wz(c[0], c[2]), this.wx(d[0], d[2]), d[1], this.wz(d[0], d[2]), this.dx * hint[0] - this.dz * hint[2], hint[1], this.dz * hint[0] + this.dx * hint[2], 0, 0, e, 0, e, f, 0, f);
  }
  /** Fan polygon in the plane at depth d: points as s,y pairs. */
  fan(slot: number, sy: number[], d: number, dir: 1 | -1 = 1) { const n = sy.length / 2, p: number[] = [], t: number[] = []; for (let i = 0; i < n; i++) p.push(this.wx(sy[i * 2], d), sy[i * 2 + 1], this.wz(sy[i * 2], d)); for (let i = 2; i < n; i++) t.push(0, i - 1, i); let y = 0, x = 0; for (let i = 0; i < n; i++) { x += sy[i * 2] / n; y += sy[i * 2 + 1] / n; } const c = (slot === S.glass || (isWall(slot) && dir === 1)) && this.cells?.find(k => y >= k.y0 && y < k.y1 && x >= k.s0 && x < k.s1); if (c) this.use(c); this.m.poly(slot, p, sy, t, this.nx * dir, 0, this.nz * dir); if (c) this.m.blank(); }
  box(slot: number, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, faces = ALL) {
    if (faces & FRONT) this.face(slot, s0, s1, y0, y1, d1, 1); if (faces & BACK) this.face(slot, s0, s1, y0, y1, d0, -1); if (faces & LEFT) this.side(slot, s0, y0, y1, d0, d1, -1); if (faces & RIGHT) this.side(slot, s1, y0, y1, d0, d1, 1); if (faces & TOP) this.flat(slot, s0, s1, y1, d0, d1, 1); if (faces & BOTTOM) this.flat(slot, s0, s1, y0, d0, d1, -1);
  }
}

/** Triangle soup for physics, with shared corners left unshared (Rapier builds its own BVH). */
export class SolidBuilder {
  private v = new Float64Array(3 * 2048); private i = new Uint32Array(6 * 1024); private n = 0; private k = 0;
  get empty() { return !this.k; } get tris() { return this.k / 3; }
  tri(p: ArrayLike<number>, t: ArrayLike<number>) { const c = p.length; if (this.n * 3 + c > this.v.length) { const a = new Float64Array(Math.max(this.v.length * 2, this.n * 3 + c)); a.set(this.v); this.v = a; } if (this.k + t.length > this.i.length) this.i = grow(this.i, Math.max(this.i.length * 2, this.k + t.length)); for (let q = 0; q < c; q++) this.v[this.n * 3 + q] = p[q]; for (let q = 0; q < t.length; q++) this.i[this.k++] = this.n + t[q]; this.n += c / 3; }
  quad(w: Wall, a: number[], b: number[], c: number[], d: number[]) { const p: number[] = []; for (const q of [a, b, c, d]) p.push(w.wx(q[0], q[2]), q[1], w.wz(q[0], q[2])); this.tri(p, QUAD); }
  box(w: Wall, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number) { const p: number[] = []; for (const y of [y0, y1]) for (const [s, d] of [[s0, d0], [s1, d0], [s1, d1], [s0, d1]]) p.push(w.wx(s, d), y, w.wz(s, d)); this.tri(p, BOX); }
  finish() { return { verts: Float32Array.from(this.v.subarray(0, this.n * 3)), indices: this.i.slice(0, this.k) }; }
}
const BOX = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
