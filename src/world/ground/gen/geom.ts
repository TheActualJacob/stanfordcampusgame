/** 2D helpers on the ground plane (x east, z south). Polylines and polygons are flat number arrays [x0,z0,x1,z1,...]. Offsets are positive to the right of travel. */
export type Pts = number[];

export function cumLen(p: ArrayLike<number>): number[] {
  const c = [0];
  for (let i = 2; i < p.length; i += 2) c.push(c[c.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
  return c;
}

/** Drops repeated points (closer than eps). Always keeps both ends. */
export function dedupe(p: ArrayLike<number>, eps = 0.05): Pts {
  const o: Pts = [p[0], p[1]], n = p.length;
  for (let i = 2; i < n; i += 2) if (Math.hypot(p[i] - o[o.length - 2], p[i + 1] - o[o.length - 1]) > eps) o.push(p[i], p[i + 1]);
  if (o.length < 4) return [p[0], p[1], p[n - 2], p[n - 1]];
  o[o.length - 2] = p[n - 2]; o[o.length - 1] = p[n - 1];
  return o;
}

/** Rounds the interior corners of a polyline with short curves that leave the original line by at most maxDev metres. Ends stay put. `keep` marks point indices that must not move. */
export function smooth(p: Pts, maxDev: number, keep?: Set<number>): Pts {
  if (p.length < 6) return p;
  const o: Pts = [p[0], p[1]];
  for (let i = 2; i < p.length - 2; i += 2) {
    const ax = p[i - 2] - p[i], az = p[i - 1] - p[i + 1], bx = p[i + 2] - p[i], bz = p[i + 3] - p[i + 1], la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    const turn = Math.PI - Math.acos(Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb || 1))));
    if (turn < 0.09 || keep?.has(i / 2)) { o.push(p[i], p[i + 1]); continue; }
    // A quadratic curve with tangent length t leaves the corner by t·sin(turn/2)/2.
    const t = Math.min(0.45 * la, 0.45 * lb, (2 * maxDev) / Math.sin(turn / 2)), n = Math.min(6, Math.max(2, Math.ceil(turn / 0.24)));
    const x0 = p[i] + (ax / la) * t, z0 = p[i + 1] + (az / la) * t, x1 = p[i] + (bx / lb) * t, z1 = p[i + 1] + (bz / lb) * t;
    for (let k = 0; k <= n; k++) { const u = k / n, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u; o.push(a * x0 + b * p[i] + c * x1, a * z0 + b * p[i + 1] + c * z1); }
  }
  o.push(p[p.length - 2], p[p.length - 1]);
  return o;
}

/** Miter vectors (unit offset to the right) per polyline point; the miter is limited so tight bends stay sane. */
/** Drops points that lie within `tol` of the simplified line (Douglas-Peucker). */
export function simplify(p: Pts, tol: number): Pts {
  const n = p.length / 2; if (n < 3) return p; const keep = new Uint8Array(n), todo = [0, n - 1]; keep[0] = keep[n - 1] = 1;
  while (todo.length) {
    const b = todo.pop()!, a = todo.pop()!, dx = p[b * 2] - p[a * 2], dz = p[b * 2 + 1] - p[a * 2 + 1], l = Math.hypot(dx, dz); let far = tol, at = -1;
    for (let i = a + 1; i < b; i++) { const ex = p[i * 2] - p[a * 2], ez = p[i * 2 + 1] - p[a * 2 + 1], d = l < 0.01 ? Math.hypot(ex, ez) : Math.abs(ex * dz - ez * dx) / l; if (d > far) { far = d; at = i; } }
    if (at > 0) { keep[at] = 1; todo.push(a, at, at, b); }
  }
  const o: Pts = []; for (let i = 0; i < n; i++) if (keep[i]) o.push(p[i * 2], p[i * 2 + 1]); return o;
}
/** Same line with no piece longer than `step`. */
export function densify(p: Pts, step: number): Pts {
  const o: Pts = [p[0], p[1]];
  for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / step)); for (let k = 1; k <= n; k++) o.push(p[i - 2] + (dx * k) / n, p[i - 1] + (dz * k) / n); }
  return o;
}
export function miters(p: Pts, closed = false): Pts {
  const n = p.length / 2, o: Pts = new Array(p.length);
  const dir = (i: number, j: number): [number, number] => { const x = p[j * 2] - p[i * 2], z = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
  for (let i = 0; i < n; i++) {
    let a = i > 0 ? dir(i - 1, i) : closed ? dir(n - 2, n - 1) : dir(0, 1), b = i < n - 1 ? dir(i, i + 1) : closed ? dir(0, 1) : a;
    let mx = -(a[1] + b[1]), mz = a[0] + b[0]; const l = Math.hypot(mx, mz);
    if (l < 1e-6) { mx = -a[1]; mz = a[0]; } else { mx /= l; mz /= l; const c = Math.max(0.5, mx * -a[1] + mz * a[0]); mx /= c; mz /= c; }
    o[i * 2] = mx; o[i * 2 + 1] = mz;
  }
  return o;
}
export function offset(p: Pts, m: Pts, d: number): Pts { const o: Pts = new Array(p.length); for (let i = 0; i < p.length; i++) o[i] = p[i] + m[i] * d; return o; }

/** Point and direction at arc length s. */
export function at(p: Pts, cum: number[], s: number): { x: number; z: number; dx: number; dz: number; i: number } {
  let i = 1; const n = cum.length; while (i < n - 1 && cum[i] < s) i++;
  const L = cum[i] - cum[i - 1] || 1e-9, t = Math.max(0, Math.min(1, (s - cum[i - 1]) / L)), dx = p[i * 2] - p[i * 2 - 2], dz = p[i * 2 + 1] - p[i * 2 - 1];
  return { x: p[i * 2 - 2] + dx * t, z: p[i * 2 - 1] + dz * t, dx: dx / L, dz: dz / L, i };
}
/** Part of a polyline between two arc lengths (s0 < s1). */
export function slice(p: Pts, cum: number[], s0: number, s1: number): Pts {
  const a = at(p, cum, s0), b = at(p, cum, s1), o: Pts = [a.x, a.z];
  for (let i = 1; i < cum.length - 1; i++) if (cum[i] > s0 + 0.02 && cum[i] < s1 - 0.02) o.push(p[i * 2], p[i * 2 + 1]);
  o.push(b.x, b.z); return o;
}
export function reverse(p: Pts): Pts { const o: Pts = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; }

/** Closest point on a polyline: arc length, signed lateral offset (right positive) and distance. */
export function project(p: ArrayLike<number>, cum: number[], x: number, z: number): { s: number; d: number; dist: number; i: number } {
  let best = 1e18, s = 0, d = 0, bi = 1;
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), ex = x - ax - dx * t, ez = z - az - dz * t, q = ex * ex + ez * ez;
    if (q < best) { best = q; const L = Math.sqrt(L2); s = cum[i / 2 - 1] + L * t; d = (-dz * ex + dx * ez) / L; bi = i / 2; }
  }
  return { s, d, dist: Math.sqrt(best), i: bi };
}

export function polyArea(p: ArrayLike<number>): number { let a = 0; const n = p.length; for (let i = 0, j = n - 2; i < n; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return a / 2; }

/** Parameters (t on a-b, u on c-d) where two segments cross, or null. */
export function cross(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): [number, number] | null {
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, k = rx * sz - rz * sx; if (Math.abs(k) < 1e-12) return null;
  const t = ((cx - ax) * sz - (cz - az) * sx) / k, u = ((cx - ax) * rz - (cz - az) * rx) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}

/** Uniform bucket grid for static items addressed by integer id. */
export class Buckets {
  private m = new Map<number, number[]>();
  constructor(readonly size: number) {}
  private key(i: number, j: number) { return (i + 2048) * 4096 + (j + 2048); }
  add(id: number, x0: number, z0: number, x1: number, z1: number) {
    const s = this.size;
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) { const k = this.key(i, j), a = this.m.get(k); if (a) a.push(id); else this.m.set(k, [id]); }
  }
  at(x: number, z: number): readonly number[] { return this.m.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size))) ?? NONE; }
  query(x0: number, z0: number, x1: number, z1: number): Set<number> {
    const o = new Set<number>(), s = this.size;
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) { const a = this.m.get(this.key(i, j)); if (a) for (const v of a) o.add(v); }
    return o;
  }
}
const NONE: readonly number[] = [];
