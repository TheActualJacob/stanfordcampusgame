/**
 * 2D polygon helpers. Plan coordinates are (x, y) with y = -z, so seen from above (north up) everything is in the usual
 * mathematical orientation: outer rings run counter-clockwise, holes clockwise, and the interior is always on the LEFT of an edge.
 * Rings here are OPEN flat arrays [x0, y0, x1, y1, ...].
 */
export type Ring = number[];

export function ringArea(r: ArrayLike<number>): number {
  let a = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1];
  return a / 2;
}
export const ringsArea = (rs: Ring[]) => rs.reduce((a, r) => a + ringArea(r), 0);

export function inRing(r: ArrayLike<number>, x: number, y: number): boolean {
  let h = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) h = !h;
  return h;
}
export function inRings(rs: ArrayLike<number>[], x: number, y: number): boolean {
  if (!inRing(rs[0], x, y)) return false;
  for (let k = 1; k < rs.length; k++) if (inRing(rs[k], x, y)) return false;
  return true;
}
export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1e-9)));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}
/** Distance from a point to the nearest ring edge. */
export function edgeDist(rs: Ring[], x: number, y: number): number {
  let d = 1e9;
  for (const r of rs) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) d = Math.min(d, segDist(x, y, r[j], r[j + 1], r[i], r[i + 1]));
  return d;
}

/** Drops repeated and nearly collinear points. `tol` = how far (m) a point may sit off the chord and still be removed. */
export function simplify(src: Ring, tol: number, minEdge: number): Ring {
  const r = src.slice();
  for (let pass = 0, changed = true; changed && r.length > 6 && pass < 1000; pass++) {
    changed = false;
    let best = -1, bestCost = 1;
    const n = r.length / 2;
    for (let i = 0; i < n; i++) {
      const a = ((i + n - 1) % n) * 2, b = i * 2, c = ((i + 1) % n) * 2;
      const ux = r[b] - r[a], uy = r[b + 1] - r[a + 1], vx = r[c] - r[b], vy = r[c + 1] - r[b + 1], lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
      let cost: number;
      if (lu < 1e-6 || lv < 1e-6) cost = 0;
      else {
        const d = segDist(r[b], r[b + 1], r[a], r[a + 1], r[c], r[c + 1]), turn = Math.abs(ux * vy - uy * vx) / (lu * lv), back = ux * vx + uy * vy < 0;
        // a spike that folds back on itself, a tiny edge, or a point on a straight wall
        cost = back && turn < 0.05 ? 0 : Math.min(d / tol, Math.max(Math.min(lu, lv) / minEdge, d / (tol * 6)), back ? 1 : Math.max(turn / 0.02, d / (tol * 3)));
      }
      if (cost < bestCost) { bestCost = cost; best = i; }
    }
    if (best >= 0) { r.splice(best * 2, 2); changed = true; }
  }
  return r;
}

/** True when no two edges of the rings cross or touch (neighbours excepted). */
export function isSimple(rs: Ring[]): boolean {
  const s: number[] = [], ring: number[] = [], at: number[] = [], len: number[] = [];
  rs.forEach((r, k) => { const n = r.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; s.push(r[i * 2], r[i * 2 + 1], r[j * 2], r[j * 2 + 1]); ring.push(k); at.push(i); len.push(n); } });
  const n = ring.length;
  const side = (a: number, b: number) => (s[a * 4 + 2] - s[a * 4]) * (s[b * 2 + 1] - s[a * 4 + 1]) - (s[a * 4 + 3] - s[a * 4 + 1]) * (s[b * 2] - s[a * 4]);
  for (let i = 0; i < n; i++) {
    const x0 = Math.min(s[i * 4], s[i * 4 + 2]), x1 = Math.max(s[i * 4], s[i * 4 + 2]), y0 = Math.min(s[i * 4 + 1], s[i * 4 + 3]), y1 = Math.max(s[i * 4 + 1], s[i * 4 + 3]);
    for (let j = i + 1; j < n; j++) {
      if (ring[i] === ring[j] && (at[j] === at[i] + 1 || (at[i] === 0 && at[j] === len[i] - 1))) continue;
      if (Math.max(s[j * 4], s[j * 4 + 2]) < x0 || Math.min(s[j * 4], s[j * 4 + 2]) > x1 || Math.max(s[j * 4 + 1], s[j * 4 + 3]) < y0 || Math.min(s[j * 4 + 1], s[j * 4 + 3]) > y1) continue;
      const a = side(i, j * 2), b = side(i, j * 2 + 1), c = side(j, i * 2), d = side(j, i * 2 + 1);
      if (((a >= 0 && b <= 0) || (a <= 0 && b >= 0)) && ((c >= 0 && d <= 0) || (c <= 0 && d >= 0))) return false;
    }
  }
  return true;
}

/**
 * Moves every edge outwards by its own distance (negative = inwards), keeping the vertex count. `dist(ring, edge)`.
 * Returns null when the result folds over itself.
 */
export function offsetRings(rs: Ring[], dist: (ring: number, edge: number) => number): Ring[] | null {
  const out: Ring[] = [];
  for (let k = 0; k < rs.length; k++) {
    const r = rs[k], n = r.length / 2, o: Ring = new Array(n * 2);
    const line = (i: number) => { const a = i * 2, b = ((i + 1) % n) * 2, dx = r[b] - r[a], dy = r[b + 1] - r[a + 1], l = Math.hypot(dx, dy) || 1, nx = dy / l, ny = -dx / l; return [nx, ny, nx * r[a] + ny * r[a + 1] + dist(k, i)]; };
    let p = line(n - 1);
    for (let i = 0; i < n; i++) {
      const q = line(i), det = p[0] * q[1] - p[1] * q[0];
      if (Math.abs(det) < 0.02) { // nearly straight: slide along the average normal
        const nx = p[0] + q[0], ny = p[1] + q[1], l = Math.hypot(nx, ny); if (l < 0.5) return null;
        const d = (dist(k, (i + n - 1) % n) + dist(k, i)) / 2; o[i * 2] = r[i * 2] + (nx / l) * d; o[i * 2 + 1] = r[i * 2 + 1] + (ny / l) * d;
      } else { o[i * 2] = (p[2] * q[1] - q[2] * p[1]) / det; o[i * 2 + 1] = (p[0] * q[2] - q[0] * p[2]) / det; }
      p = q;
    }
    for (let i = 0; i < n; i++) { const a = i * 2, b = ((i + 1) % n) * 2; if ((o[b] - o[a]) * (r[b] - r[a]) + (o[b + 1] - o[a + 1]) * (r[b + 1] - r[a + 1]) <= 0) return null; }
    out.push(o);
  }
  return isSimple(out) ? out : null;
}

/** Part of a polygon with lo <= dot(p, dir) <= hi. Good for area and stripes; concave input may leave zero-width bridges. */
export function clipStrip(r: Ring, dx: number, dy: number, lo: number, hi: number): Ring {
  const cut = (q: Ring, sx: number, sy: number, c: number) => {
    const o: Ring = [];
    for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) {
      const a = q[j] * sx + q[j + 1] * sy - c, b = q[i] * sx + q[i + 1] * sy - c;
      if (a >= 0 !== b >= 0) { const t = a / (a - b); o.push(q[j] + (q[i] - q[j]) * t, q[j + 1] + (q[i + 1] - q[j + 1]) * t); }
      if (b >= 0) o.push(q[i], q[i + 1]);
    }
    return o;
  };
  return cut(cut(r, dx, dy, lo), -dx, -dy, -hi);
}

/** Direction (unit) and size of the smallest-area box around a ring. */
export function orientedBox(r: Ring): { ux: number; uy: number; cx: number; cy: number; w: number; d: number } {
  let best = { ux: 1, uy: 0, cx: 0, cy: 0, w: 0, d: 0 }, area = Infinity;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const l = Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]); if (l < 0.5) continue;
    const ux = (r[i] - r[j]) / l, uy = (r[i + 1] - r[j + 1]) / l; let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
    for (let k = 0; k < r.length; k += 2) { const s = r[k] * ux + r[k + 1] * uy, t = -r[k] * uy + r[k + 1] * ux; if (s < a) a = s; if (s > b) b = s; if (t < c) c = t; if (t > d) d = t; }
    if ((b - a) * (d - c) < area) { area = (b - a) * (d - c); const s = (a + b) / 2, t = (c + d) / 2; best = { ux, uy, cx: s * ux - t * uy, cy: s * uy + t * ux, w: b - a, d: d - c }; }
  }
  if (best.d > best.w) best = { ...best, ux: -best.uy, uy: best.ux, w: best.d, d: best.w };
  return best;
}
