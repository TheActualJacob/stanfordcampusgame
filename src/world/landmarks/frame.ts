/**
 * The whole campus core was laid out on one grid, turned 15° from north. Everything here is modelled in that grid:
 * local x = u (along the Quad front, roughly east), y = metres above sea level, local z = v (from the Oval towards the church).
 * The origin is the middle of the inner court. One Object3D turns it into world space.
 */
import type { MapData } from '../../core/mapdata';

export const TURN = .2611040895, OX = -49.869, OZ = 1.555;
const C = Math.cos(TURN), S = Math.sin(TURN);
export const wor = (u: number, v: number): [number, number] => [OX + u * C - v * S, OZ + u * S + v * C];
export const loc = (x: number, z: number): [number, number] => { x -= OX; z -= OZ; return [x * C + z * S, -x * S + z * C]; };
export type Ground = (u: number, v: number) => number;
export const groundOf = (m: MapData): Ground => (u, v) => m.height(OX + u * C - v * S, OZ + u * S + v * C);
/** Highest / lowest terrain over a rectangle, sampled every 2 m. */
export function span(g: Ground, u0: number, v0: number, u1: number, v1: number): { lo: number; hi: number } { let lo = 1e9, hi = -1e9; const n = Math.max(1, Math.ceil((u1 - u0) / 2)), m = Math.max(1, Math.ceil((v1 - v0) / 2)); for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const h = g(u0 + (u1 - u0) * i / n, v0 + (v1 - v0) * j / m); lo = Math.min(lo, h); hi = Math.max(hi, h); } return { lo, hi }; }

/**
 * A wall frame: s runs along the wall, y is up, d points out of the wall. Seen from outside, s grows to the right.
 * Straight when `r` is 0; otherwise s follows a circle and d is added to the radius (convex) or taken from it (r < 0, concave).
 */
export class Frame {
  px = 0; pz = 0; nx = 0; nz = 0;
  private constructor(readonly ox: number, readonly oz: number, readonly sx: number, readonly sz: number, readonly dx: number, readonly dz: number, readonly r: number, readonly a0: number) {}
  /** Walk from a to b with the outside on your right. */
  static line(ax: number, az: number, bx: number, bz: number): Frame { const l = Math.hypot(bx - ax, bz - az) || 1, sx = (bx - ax) / l, sz = (bz - az) / l; return new Frame(ax, az, sx, sz, -sz, sx, 0, 0); }
  /** Origin and the direction the wall faces. */
  static facing(ox: number, oz: number, dx: number, dz: number): Frame { const l = Math.hypot(dx, dz); dx /= l; dz /= l; return new Frame(ox, oz, dz, -dx, dx, dz, 0, 0); }
  /** Convex arc round (cx, cz), outside facing away from the centre. s = 0 at angle a0 (atan2(z, x)) and grows towards smaller angles, so it still reads left to right from outside. */
  static arc(cx: number, cz: number, r: number, a0: number): Frame { return new Frame(cx, cz, 0, 0, 0, 0, r, a0); }
  get curved() { return this.r !== 0; }
  at(s: number, d: number) { if (!this.r) { this.px = this.ox + this.sx * s + this.dx * d; this.pz = this.oz + this.sz * s + this.dz * d; } else { const a = this.a0 - s / this.r, q = this.r + d; this.px = this.ox + Math.cos(a) * q; this.pz = this.oz + Math.sin(a) * q; } }
  dir(s: number, ns: number, nd: number) { if (!this.r) { this.nx = this.sx * ns + this.dx * nd; this.nz = this.sz * ns + this.dz * nd; } else { const a = this.a0 - s / this.r, c = Math.cos(a), k = Math.sin(a); this.nx = k * ns + c * nd; this.nz = -c * ns + k * nd; } }
  /** The same wall moved sideways / outwards. */
  shift(ds: number, dd = 0): Frame { if (!this.r) return new Frame(this.ox + this.sx * ds + this.dx * dd, this.oz + this.sz * ds + this.dz * dd, this.sx, this.sz, this.dx, this.dz, 0, 0); return new Frame(this.ox, this.oz, 0, 0, 0, 0, this.r + dd, this.a0 - ds / this.r); }
}
