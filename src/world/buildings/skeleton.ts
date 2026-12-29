/**
 * Weighted straight skeleton by wavefront simulation: every edge of the footprint moves inwards, corners slide along bisectors, and each
 * edge sweeps out one roof plane. Edges with weight 0 stand still, which turns them into gable walls.
 *
 * The next event is found by brute force on every step. That is O(n) per event times the number of reflex corners, which is
 * nothing for real footprints (median 6 corners) and has no priority queue to go stale. Every event is handled one at a time, so
 * simultaneous events (all rectangles, most real buildings) are just several steps of length zero.
 */
import { ringArea, ringsArea, type Ring } from './poly';

/** A piece of one roof plane: points as (x, y, t), t = distance the wavefront has travelled. Counter-clockwise from above. */
export interface Facet { ring: number; edge: number; vertical: boolean; pts: number[] }
export interface Skeleton { facets: Facet[]; /** Flat top left when the simulation stopped at `tMax`. */ caps: Ring[][]; /** Highest t reached. */ top: number }

interface Edge {
  ring: number; id: number; nx: number; ny: number; c: number; w: number; prev: Edge; next: Edge; alive: boolean;
  /** Start corner (between prev and this) at time t, and its velocity. */ x: number; y: number; t: number; vx: number; vy: number; reflex: boolean;
  /** Paths of the start and end corner. */ left: number[]; right: number[];
}
const EPS = 1e-7, NEAR = 1e-5;

export function skeleton(rings: Ring[], weight: (ring: number, edge: number) => number, tMax = Infinity): Skeleton | null {
  const live = new Set<Edge>(), facets: Facet[] = []; let T = 0;

  const px = (e: Edge) => e.x + e.vx * (T - e.t), py = (e: Edge) => e.y + e.vy * (T - e.t);
  const push = (a: number[], x: number, y: number) => { const n = a.length; if (n && Math.abs(a[n - 3] - x) < 1e-9 && Math.abs(a[n - 2] - y) < 1e-9 && a[n - 1] === T) return; a.push(x, y, T); };
  const steer = (e: Edge) => {
    const p = e.prev, det = p.nx * e.ny - p.ny * e.nx;
    e.t = T; e.reflex = det < -1e-6;
    if (Math.abs(det) < 1e-7) { const w = Math.min(p.w, e.w); e.vx = e.nx * w; e.vy = e.ny * w; }
    else { e.vx = (p.w * e.ny - e.w * p.ny) / det; e.vy = (p.nx * e.w - e.nx * p.w) / det; }
  };
  const emit = (e: Edge) => { const pts = e.left.slice(0, 3); for (let i = 0; i < e.right.length; i += 3) pts.push(e.right[i], e.right[i + 1], e.right[i + 2]); for (let i = e.left.length - 3; i > 0; i -= 3) pts.push(e.left[i], e.left[i + 1], e.left[i + 2]); facets.push({ ring: e.ring, edge: e.id, vertical: e.w === 0, pts }); };
  const close = (e: Edge) => { e.alive = false; live.delete(e); emit(e); };
  const link = (a: Edge, b: Edge) => { a.next = b; b.prev = a; };

  /** Tidy up after the corner at the start of e changed: closed slivers, zero-width spikes. */
  const settle = (e: Edge) => {
    for (let guard = 0; e.alive && guard < 64; guard++) {
      const a = e.prev;
      if (a === e) { close(e); return; }
      if (a.prev === e) { // two edges left: they have met along a ridge
        const x = px(a), y = py(a); push(a.left, x, y); push(e.right, x, y); push(a.right, e.x, e.y); push(e.left, e.x, e.y); close(a); close(e); return;
      }
      const dot = a.nx * e.nx + a.ny * e.ny, det = a.nx * e.ny - a.ny * e.nx;
      if (dot > 0 || Math.abs(det) > 1e-6) { steer(e); return; }
      // edges run back over each other: the shorter one is used up
      const n = e.next, ax = px(a), ay = py(a), bx = px(n), by = py(n), la = Math.hypot(e.x - ax, e.y - ay), lb = Math.hypot(e.x - bx, e.y - by);
      if (Math.abs(la - lb) < NEAR) {
        const p = a.prev; push(a.left, ax, ay); push(e.right, ax, ay); close(a); close(e); push(p.right, ax, ay); push(n.left, ax, ay); link(p, n); n.x = ax; n.y = ay; n.t = T; e = n;
      } else if (la < lb) { const p = a.prev; push(a.left, ax, ay); close(a); push(p.right, ax, ay); push(e.left, ax, ay); link(p, e); e.x = ax; e.y = ay; e.t = T; }
      else { push(e.right, bx, by); close(e); push(a.right, bx, by); push(n.left, bx, by); link(a, n); n.x = bx; n.y = by; n.t = T; e = n; }
    }
  };

  let total = 0;
  rings.forEach((r, k) => {
    const n = r.length / 2, es: Edge[] = []; total += n;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, dx = r[j * 2] - r[i * 2], dy = r[j * 2 + 1] - r[i * 2 + 1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      es.push({ ring: k, id: i, nx, ny, c: nx * r[i * 2] + ny * r[i * 2 + 1], w: weight(k, i), x: r[i * 2], y: r[i * 2 + 1], t: 0, vx: 0, vy: 0, reflex: false, alive: true, left: [r[i * 2], r[i * 2 + 1], 0], right: [r[j * 2], r[j * 2 + 1], 0], prev: null!, next: null! });
    }
    es.forEach((e, i) => { link(e, es[(i + 1) % n]); live.add(e); }); es.forEach(steer);
  });

  for (let step = 0, limit = total * 14 + 60; live.size; step++) {
    if (step > limit) return null;
    let dt = Infinity, edge: Edge | null = null, hit: Edge | null = null;
    for (const e of live) { // corners of a shrinking edge meet
      const n = e.next, ux = e.ny, uy = -e.nx, l = (px(n) - px(e)) * ux + (py(n) - py(e)) * uy, rate = (n.vx - e.vx) * ux + (n.vy - e.vy) * uy;
      const d = l < NEAR && rate <= EPS ? 0 : rate < -1e-9 ? Math.max(0, l) / -rate : Infinity; if (d < dt) { dt = d; edge = e; hit = null; }
    }
    if (dt > 0) for (const v of live) { // a reflex corner runs into another edge
      if (!v.reflex) continue;
      const x = px(v), y = py(v);
      for (const f of live) {
        if (f === v || f === v.prev) continue;
        const d = f.nx * x + f.ny * y - f.c - f.w * T, rate = f.nx * v.vx + f.ny * v.vy - f.w; if (rate > -1e-9 || d < -1e-4) continue;
        const s = Math.max(0, d) / -rate; if (s >= dt - EPS) continue;
        const qx = x + v.vx * s, qy = y + v.vy * s, n = f.next, ux = f.ny, uy = -f.nx, ax = px(f) + f.vx * s, ay = py(f) + f.vy * s, bx = px(n) + n.vx * s, by = py(n) + n.vy * s, along = (qx - ax) * ux + (qy - ay) * uy;
        if (along < -NEAR || along > (bx - ax) * ux + (by - ay) * uy + NEAR) continue;
        dt = s; edge = v; hit = f;
      }
    }
    if (T + dt >= tMax || !edge) {
      if (!Number.isFinite(tMax)) return null;
      T = tMax; const caps: Ring[] = [], seen = new Set<Edge>();
      for (const e of [...live]) { if (seen.has(e)) continue; const loop: Ring = []; let q = e; do { seen.add(q); loop.push(px(q), py(q)); q = q.next; } while (q !== e && !seen.has(q)); if (Math.abs(ringArea(loop)) > 1e-4) caps.push(loop); }
      for (const e of [...live]) { const n = e.next; push(e.left, px(e), py(e)); push(e.right, px(n), py(n)); }
      for (const e of [...live]) close(e);
      return { facets, caps: groupRings(caps), top: T };
    }
    T += dt;
    if (!hit) {
      const e: Edge = edge, p = e.prev, n = e.next, x = (px(e) + px(n)) / 2, y = (py(e) + py(n)) / 2;
      push(e.left, x, y); push(e.right, x, y); close(e); if (p === e || p === n) { if (n !== e && n.alive) { push(n.left, x, y); push(n.right, x, y); close(n); } continue; }
      push(p.right, x, y); push(n.left, x, y); link(p, n); n.x = x; n.y = y; n.t = T; settle(n);
    } else {
      const b: Edge = edge, a = b.prev, f: Edge = hit, end = f.next, x = px(b), y = py(b), sx = px(f), sy = py(f), ex = px(end), ey = py(end);
      push(a.right, x, y); push(b.left, x, y); push(f.left, sx, sy); push(f.right, ex, ey); emit(f);
      const g: Edge = { ...f, left: [x, y, T], right: [ex, ey, T] }; f.left = [sx, sy, T]; f.right = [x, y, T]; live.add(g);
      link(g, end); link(f, b); link(a, g); b.x = g.x = x; b.y = g.y = y; b.t = g.t = T; settle(b); if (g.alive) settle(g);
    }
  }
  return { facets, caps: [], top: T };
}

/** Sorts loose loops into [outer, ...holes] groups. */
function groupRings(loops: Ring[]): Ring[][] {
  const outer = loops.filter(l => ringArea(l) > 0).map(l => [l]);
  for (const h of loops) if (ringArea(h) < 0) { let best: Ring[] | null = null, a = Infinity; for (const o of outer) { const s = ringArea(o[0]); if (s < a && contains(o[0], h)) { a = s; best = o; } } best?.push(h); }
  return outer;
}
function contains(o: Ring, h: Ring) { let h2 = false; const x = h[0], y = h[1]; for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) if (o[i + 1] > y !== o[j + 1] > y && x < ((o[j] - o[i]) * (y - o[i + 1])) / (o[j + 1] - o[i + 1]) + o[i]) h2 = !h2; return h2; }

/** Relative error between the plan area of all pieces and the footprint; 1 when a piece is folded over. */
export function skeletonError(s: Skeleton, rings: Ring[]): number {
  const want = ringsArea(rings); let got = 0;
  for (const f of s.facets) { let a = 0; const p = f.pts; for (let i = 0, j = p.length - 3; i < p.length; j = i, i += 3) a += p[j] * p[i + 1] - p[i] * p[j + 1]; a /= 2; if (a < -0.02 || !Number.isFinite(a)) return 1; got += a; }
  for (const c of s.caps) got += ringsArea(c);
  return Math.abs(got - want) / want;
}
