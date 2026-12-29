/** Convex polygons on the ground plane. Points are flat [x,z,...], positive signed area in (x, z). */
export type Poly = number[];
/** Tolerance in metres: points this close to a cut line count as on it. */
const EPS = 1e-5;
/** Fragments smaller than this (m²) are dropped. */
const MIN_AREA = 2e-5;

export interface Shape {
  p: Poly; /** a·x + b·z + c >= 0 inside, one triple per edge */ h: Float64Array; layer: number; prio: number; tint: readonly [number, number, number];
  /** Free edges (candidates for the union outline): edge index, then outward miter vector at both ends. */ out: [number, number, number, number, number][] | null;
  x0: number; z0: number; x1: number; z1: number;
}

export function area2(p: ArrayLike<number>): number { let a = 0; const n = p.length; for (let i = 0, j = n - 2; i < n; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return a; }

/** Convex polygon with positive area, or null when degenerate, flipped or concave. */
export function makeShape(p: Poly, layer: number, prio: number, tint: Shape['tint'], out: Shape['out'] = null): Shape | null {
  const n = p.length / 2; if (area2(p) < 1e-3) return null;
  const h = new Float64Array(n * 3); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, l = Math.hypot(dx, dz); if (ax < x0) x0 = ax; if (ax > x1) x1 = ax; if (az < z0) z0 = az; if (az > z1) z1 = az;
    if (l < 1e-6) { h[i * 3 + 2] = 1; continue; } // repeated point: a half-plane that is always inside
    h[i * 3] = -dz / l; h[i * 3 + 1] = dx / l; h[i * 3 + 2] = (dz * ax - dx * az) / l;
    for (let k = 0; k < n; k++) if (h[i * 3] * p[k * 2] + h[i * 3 + 1] * p[k * 2 + 1] + h[i * 3 + 2] < -2e-3) return null;
  }
  return { p, h, layer, prio, tint, out, x0, z0, x1, z1 };
}

const D = new Float64Array(96);
export let inside: Poly | null = null, outside: Poly | null = null;
/** Splits by the line a·x + b·z + c = 0; results land in `inside` / `outside`. */
export function split(p: Poly, a: number, b: number, c: number): void {
  const n = p.length; let pos = false, neg = false;
  for (let i = 0; i < n; i += 2) { const d = a * p[i] + b * p[i + 1] + c; D[i >> 1] = d; if (d > EPS) pos = true; else if (d < -EPS) neg = true; }
  if (!neg) { inside = p; outside = null; return; } if (!pos) { inside = null; outside = p; return; }
  const I: Poly = [], O: Poly = [];
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const d0 = D[j >> 1], d1 = D[i >> 1];
    if ((d0 > EPS && d1 < -EPS) || (d0 < -EPS && d1 > EPS)) {
      // canonical end order: neighbours that share this edge get exactly the same point
      let ax = p[j], az = p[j + 1], bx = p[i], bz = p[i + 1], e0 = d0, e1 = d1; if (ax > bx || (ax === bx && az > bz)) { ax = p[i]; az = p[i + 1]; bx = p[j]; bz = p[j + 1]; e0 = d1; e1 = d0; }
      const t = e0 / (e0 - e1), x = ax + (bx - ax) * t, z = az + (bz - az) * t; I.push(x, z); O.push(x, z);
    }
    if (d1 >= -EPS) I.push(p[i], p[i + 1]); if (d1 <= EPS) O.push(p[i], p[i + 1]);
  }
  inside = I.length >= 6 && area2(I) > MIN_AREA ? I : null; outside = O.length >= 6 && area2(O) > MIN_AREA ? O : null;
}

/** Do two convex polygons share interior area? (separating axis test) */
export function overlaps(p: Poly, s: Shape): boolean {
  const h = s.h, n = p.length;
  for (let e = 0; e < h.length; e += 3) { let any = false; for (let i = 0; i < n; i += 2) if (h[e] * p[i] + h[e + 1] * p[i + 1] + h[e + 2] > EPS) { any = true; break; } if (!any) return false; }
  const q = s.p, m = q.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const ax = p[j], az = p[j + 1], dx = p[i] - ax, dz = p[i + 1] - az, l = Math.abs(dx) + Math.abs(dz); if (l < 1e-7) continue; let any = false; for (let k = 0; k < m; k += 2) if (dx * (q[k + 1] - az) - dz * (q[k] - ax) > EPS * l) { any = true; break; } if (!any) return false; }
  return true;
}

/** Moves the parts of `list` that lie in `s` to `hit` and returns what is left. */
export function subtract(list: Poly[], s: Shape, hit: Poly[]): Poly[] {
  let out: Poly[] | null = null;
  for (let k = 0; k < list.length; k++) {
    const p = list[k]; if (!overlaps(p, s)) { if (out) out.push(p); continue; }
    if (!out) out = list.slice(0, k);
    let cur: Poly | null = p; const h = s.h;
    for (let e = 0; e < h.length && cur; e += 3) { split(cur, h[e], h[e + 1], h[e + 2]); if (outside) out.push(outside); cur = inside; }
    if (cur) hit.push(cur);
  }
  return out ?? list;
}
export function contains(s: Shape, x: number, z: number, margin = 0): boolean { const h = s.h; for (let e = 0; e < h.length; e += 3) if (h[e] * x + h[e + 1] * z + h[e + 2] < margin) return false; return true; }

/** Parameter range of segment a-b inside a shape shrunk by `margin`; null if it misses. */
export function segInside(s: Shape, ax: number, az: number, bx: number, bz: number, margin: number): [number, number] | null {
  let t0 = 0, t1 = 1; const h = s.h;
  for (let e = 0; e < h.length; e += 3) { const d0 = h[e] * ax + h[e + 1] * az + h[e + 2] - margin, d1 = h[e] * bx + h[e + 1] * bz + h[e + 2] - margin; if (d0 < 0 && d1 < 0) return null; if (d0 < 0) t0 = Math.max(t0, d0 / (d0 - d1)); else if (d1 < 0) t1 = Math.min(t1, d0 / (d0 - d1)); if (t0 >= t1) return null; }
  return [t0, t1];
}
/** Removes [a,b] from a sorted list of disjoint intervals. */
export function cutIntervals(iv: [number, number][], a: number, b: number): [number, number][] { const o: [number, number][] = []; for (const [p, q] of iv) { if (q <= a || p >= b) { o.push([p, q]); continue; } if (p < a) o.push([p, a]); if (q > b) o.push([b, q]); } return o; }
