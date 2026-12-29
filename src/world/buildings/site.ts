/** Reads the surroundings of one footprint: clean outline, ground line, party walls, street side, front door. */
import { WORLD, Cls } from '../../core/mapdata';
import { hash } from '../../core/rng';
import { inRings, isSimple, offsetRings, ringArea, simplify, type Ring } from './poly';
import type { Bld, ChunkJob } from './types';

export interface Side {
  ring: number; i: number; /** World x,z of the start corner and unit direction. */ x: number; z: number; dx: number; dz: number; len: number;
  /** Corner angles at both ends: > 0 convex (sine of the turn). */ turn0: number; turn1: number;
  /** Party wall stretches as s0,s1 pairs. */ blocked: number[]; /** Lowest / highest ground along the edge. */ lo: number; hi: number;
  /** Distance to the nearest street, driveway or path this side looks at (Infinity = none), and how squarely it faces it. */ street: number; path: number; facing: number;
}
export interface Site {
  b: Bld; /** Plan rings (x, -z), open, outer ccw, holes cw. */ rings: Ring[]; sides: Side[][]; area: number; /** Ground reference that the measured height is added to. */ ref: number; /** Roof top. */ top: number; /** Wall bottoms, safely below ground. */ base: number;
  /** Ground floor level = ground at the front door plus a step. */ floor: number; front: Side; /** Door position along the front side. */ doorS: number; hash: number;
}

export class Context {
  /** Middle and half length of every road segment, to skip the far ones quickly. */ private mid: Float32Array;
  constructor(private job: ChunkJob) { const r = job.roads, m = (this.mid = new Float32Array(r.length / 2)); for (let i = 0, j = 0; i < r.length; i += 6, j += 3) { m[j] = (r[i] + r[i + 2]) / 2; m[j + 1] = (r[i + 1] + r[i + 3]) / 2; m[j + 2] = Math.hypot(r[i + 2] - r[i], r[i + 3] - r[i + 1]) / 2 + r[i + 4]; } }
  height(x: number, z: number): number {
    const g = this.job.ground, u = Math.max(0, Math.min(g.w - 1.0001, (x - WORLD.x0) / WORLD.cell - g.i0)), v = Math.max(0, Math.min(g.h - 1.0001, (z - WORLD.z0) / WORLD.cell - g.j0)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * g.w + i, H = g.data, n = g.w;
    return a + b <= 1 ? H[k] + (H[k + 1] - H[k]) * a + (H[k + n] - H[k]) * b : H[k + n + 1] + (H[k + n] - H[k + n + 1]) * (1 - a) + (H[k + 1] - H[k + n + 1]) * (1 - b);
  }
  neighbours(b: Bld) { const [x0, z0, x1, z1] = b.bbox; return this.job.around.filter(o => o.id !== b.id && o.bbox[0] < x1 + 1 && o.bbox[2] > x0 - 1 && o.bbox[1] < z1 + 1 && o.bbox[3] > z0 - 1); }
  /** Buildings whose box comes within r metres. */
  within(b: Bld, r: number) { const [x0, z0, x1, z1] = b.bbox; return this.job.around.filter(o => o.id !== b.id && o.bbox[0] < x1 + r && o.bbox[2] > x0 - r && o.bbox[1] < z1 + r && o.bbox[3] > z0 - r); }
  /** Is this point on a carriageway, or with `paths` on any way? */
  onRoad(x: number, z: number, paths: boolean): boolean { const r = this.job.roads, m = this.mid; for (let i = 0, j = 0; i < r.length; i += 6, j += 3) { const mx = m[j] - x, mz = m[j + 1] - z, h = m[j + 2] + .3; if (mx * mx + mz * mz > h * h || (!paths && r[i + 5] > Cls.ParkingAisle)) continue; const ax = r[i], az = r[i + 1], ex = r[i + 2] - ax, ez = r[i + 3] - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1e-9))); if (Math.hypot(ax + ex * t - x, az + ez * t - z) < r[i + 4] + .3) return true; } return false; }
  /** A tree trunk in the rectangle a..b along a wall, up to d metres in front of it. */
  treeAt(s: Side, a: number, b: number, d: number): boolean { const T = this.job.trees; for (let i = 0; i < T.length; i += 2) { const x = T[i] - s.x, z = T[i + 1] - s.z, u = x * s.dx + z * s.dz, v = z * s.dx - x * s.dz; if (u > a - .8 && u < b + .8 && v > -.5 && v < d + .9) return true; } return false; }
  /** Nearest road segment in front of a wall point. `kind` 0 = streets, 1 = anything. */
  look(x: number, z: number, nx: number, nz: number, any: boolean, max: number): { d: number; f: number } {
    const r = this.job.roads, m = this.mid; let best = Infinity, f = 0, bd = Infinity;
    for (let i = 0, j = 0; i < r.length; i += 6, j += 3) {
      const mx = m[j] - x, mz = m[j + 1] - z, reach = max + m[j + 2]; if (mx * mx + mz * mz > reach * reach) continue; const c = r[i + 5]; if (!any && (c > Cls.Service && c !== Cls.Pedestrian)) continue; const ax = r[i], az = r[i + 1], ex = r[i + 2] - ax, ez = r[i + 3] - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1e-9))), qx = ax + ex * t - x, qz = az + ez * t - z, d = Math.hypot(qx, qz);
      if (d > max + r[i + 4]) continue; const face = d < .5 ? 0 : (qx * nx + qz * nz) / d; if (face < .35) continue; const cost = (d - r[i + 4]) / face + (c === Cls.Service ? 10 : 0); if (cost < bd) { bd = cost; best = Math.max(0, d - r[i + 4]); f = face; }
    }
    return { d: best, f };
  }
}

/** Footprint in plan space, cleaned. Falls back to coarser cleaning, then to the outer ring only, if it crosses itself. */
export function outline(b: Bld, tol = .06, minEdge = Math.min(.22, Math.sqrt(b.area) * .022)): Ring[] {
  const make = (t: number, e: number) => { const out: Ring[] = []; b.rings.forEach((r, k) => { let q: Ring = []; for (let i = 0; i < r.length - 2; i += 2) q.push(r[i], -r[i + 1]); q = simplify(q, t, e); if (q.length < 6 || Math.abs(ringArea(q)) < (k ? 2 : .5)) return; if (ringArea(q) > 0 !== (k === 0)) { const o: Ring = []; for (let i = q.length - 2; i >= 0; i -= 2) o.push(q[i], q[i + 1]); q = o; } out.push(q); }); return out; };
  let rs = make(tol, minEdge); if (!isSimple(rs)) { const c = make(tol * 6, minEdge * 4); rs = isSimple(c) ? c : isSimple([rs[0]]) ? [rs[0]] : rs; }
  if (b.inset) rs = offsetRings(rs, () => -b.inset) ?? rs; return rs;
}

/** Height datum: middle of the ground line, but never so low that the uphill side of a building disappears into the slope. */
export const reference = (b: { lo: number; hi: number; h: number }) => Math.max((b.lo + b.hi) / 2, b.hi - b.h * .4);

export function readSite(b: Bld, ctx: Context): Site {
  const rings = outline(b), near = ctx.neighbours(b), sides: Side[][] = [], ref = reference(b) , small = b.use === 'house' || b.use === 'shed';
  rings.forEach((r, k) => {
    const n = r.length / 2, list: Side[] = []; sides.push(list);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x = r[i * 2], z = -r[i * 2 + 1], ex = r[j * 2] - x, ez = -r[j * 2 + 1] - z, len = Math.hypot(ex, ez) || 1e-6, dx = ex / len, dz = ez / len, nx = -dz, nz = dx, blocked: number[] = []; let lo = 1e9, hi = -1e9;
      const steps = Math.max(1, Math.ceil(len / 2)); for (let q = 0; q <= steps; q++) { const s = (len * q) / steps, y = ctx.height(x + dx * s, z + dz * s); if (y < lo) lo = y; if (y > hi) hi = y; }
      if (near.length && k === 0) for (let q = 0; q < steps; q++) { const s = (len * (q + .5)) / steps, px = x + dx * s + nx * .7, pz = z + dz * s + nz * .7; let hit = false; for (const o of near) if (px > o.bbox[0] && px < o.bbox[2] && pz > o.bbox[1] && pz < o.bbox[3] && inRings(o.rings, px, pz)) { hit = true; break; } if (hit) { const s0 = (len * q) / steps, s1 = (len * (q + 1)) / steps; if (blocked.length && blocked[blocked.length - 1] === s0) blocked[blocked.length - 1] = s1; else blocked.push(s0, s1); } }
      list.push({ ring: k, i, x, z, dx, dz, len, turn0: 0, turn1: 0, blocked, lo, hi, street: Infinity, path: Infinity, facing: 0 });
    }
    list.forEach((s, i) => { const p = list[(i + n - 1) % n], t = p.dz * s.dx - p.dx * s.dz; s.turn0 = t; p.turn1 = t; });
  });
  // front = the long, open side that looks at the nearest street (campus: any path)
  const top = b.h + ref, cap = top - Math.max(2.5, b.h * .55); // highest level a front door can have
  let front = sides[0][0], best = -1; const walk = b.campus && !small;
  for (const s of sides[0]) {
    const open = 1 - share(s.blocked) / s.len, mx = s.x + s.dx * s.len / 2, mz = s.z + s.dz * s.len / 2;
    if (s.len > 1.2 && open > .3) { const a = ctx.look(mx, mz, -s.dz, s.dx, false, 45); s.street = a.d; s.facing = a.f; if (walk) { const p = ctx.look(mx, mz, -s.dz, s.dx, true, 30); s.path = p.d; if (p.d < s.street) s.facing = p.f; } }
    const d = Math.min(s.street, s.path), score = Math.sqrt(Math.min(s.len, 40)) * open * (d < 1e9 ? .3 + (4 * s.facing ** 2) / (1 + d / 12) : .3) * (s.len < 2 ? .2 : 1) * (ctx.height(mx, mz) > cap + .2 ? .15 : 1); if (score > best) { best = score; front = s; }
  }
  const h = hash(b.id); let doorS = front.len * (small ? .3 + ((h >>> 8) & 255) / 255 * .4 : .5); if (inSpans(front.blocked, doorS, 1)) { for (let q = 1; q < 10; q++) { const s = front.len * q / 10; if (!inSpans(front.blocked, s, .8)) { doorS = s; break; } } }
  const g = ctx.height(front.x + front.dx * doorS, front.z + front.dz * doorS); let lo = b.lo; for (const l of sides) for (const s of l) lo = Math.min(lo, s.lo);
  return { b, rings, sides, area: rings.reduce((a, r) => a + ringArea(r), 0), ref, top, base: lo - .6, floor: Math.min(g + .15, cap), front, doorS, hash: h };
}
export const share = (p: number[]) => { let a = 0; for (let i = 0; i < p.length; i += 2) a += p[i + 1] - p[i]; return a; };
/** Does [s - r, s + r] touch one of the spans? */
export const inSpans = (p: number[], s: number, r = 0) => { for (let i = 0; i < p.length; i += 2) if (s + r > p[i] && s - r < p[i + 1]) return true; return false; };
