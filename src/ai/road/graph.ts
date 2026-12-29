import { Cls, MASK, pointInRings, type MapData, type RoadEdge } from '../../core/mapdata';
import { clamp, wrap } from '../geom';

/**
 * Directed view of the baked road graph. A directed edge `d` is `edge * 2` when driven a→b and `edge * 2 + 1` when
 * driven b→a. Offsets are metres to the right of the centreline in the direction of travel (we drive on the right).
 */
export const directed = (edge: number, fwd: boolean) => edge * 2 + (fwd ? 0 : 1);
export const reverse = (d: number) => d ^ 1;
export type Mode = 'car' | 'bike';
/** Classes a cyclist will use: quiet streets, cycleways, plazas and the crossings between them. */
export const BIKE_MASK = (1 << Cls.Tertiary) | (1 << Cls.Residential) | (1 << Cls.Service) | (1 << Cls.Cycleway) | (1 << Cls.Crossing) | (1 << Cls.Pedestrian) | (1 << Cls.Secondary);
export const maskOf = (m: Mode): number => (m === 'car' ? MASK.drive : BIKE_MASK);
export const isDrive = (cls: number) => (MASK.drive & (1 << cls)) !== 0;

/** Streets on the map that are for walking and cycling only: no cars, apart from a campus cart now and then. */
const MALLS = /^Lasuen Mall$/;
/** The ring road around the Oval, where cars stand along the outer side: by name, class and place, because edge numbers change when the map is baked again. */
const RING = { name: 'Palm Drive', cls: Cls.Service, x0: -60, x1: 140, z0: -470, z1: -170, /** metres the lane keeps to the inside */ inside: 0.8 };

export class RoadGraph {
  /** 1 for edges closed to cars, see MALLS, and for the ring around the Oval. */
  readonly mall: Uint8Array; readonly ring: Uint8Array; readonly malls: number[] = [];
  /** Average heading over the first / last few metres of each directed edge. */
  readonly headStart: Float32Array;
  readonly headEnd: Float32Array;
  private normals = new Map<number, Float32Array>();
  private goodSets = new Map<Mode, Uint8Array>();
  private driveDegree: Uint8Array;
  private through: Uint8Array | null = null;
  /** Paths found to have a wall across them, see passages.ts. */
  readonly walls = new Set<number>();

  constructor(readonly map: MapData) {
    const n = map.edges.length;
    this.headStart = new Float32Array(n * 2);
    this.headEnd = new Float32Array(n * 2);
    this.driveDegree = new Uint8Array(map.nodes.length);
    this.mall = new Uint8Array(n); this.ring = new Uint8Array(n);
    const p = { x: 0, z: 0, heading: 0 };
    for (const e of map.edges) {
      if (e.name && isDrive(e.cls)) {
        if (MALLS.test(e.name)) { this.mall[e.i] = 1; this.malls.push(e.i); }
        if (e.name === RING.name && e.cls === RING.cls && [0, e.pts.length - 2].every(i => e.pts[i] > RING.x0 && e.pts[i] < RING.x1 && e.pts[i + 1] > RING.z0 && e.pts[i + 1] < RING.z1)) this.ring[e.i] = 1;
      }
      const k = e.pts.length, r = Math.min(7, e.len);
      map.along(e, r, p);
      const h0 = Math.atan2(p.z - e.pts[1], p.x - e.pts[0]);
      map.along(e, e.len - r, p);
      const h1 = Math.atan2(e.pts[k - 1] - p.z, e.pts[k - 2] - p.x);
      this.headStart[e.i * 2] = h0;
      this.headEnd[e.i * 2] = h1;
      this.headStart[e.i * 2 + 1] = wrap(h1 + Math.PI);
      this.headEnd[e.i * 2 + 1] = wrap(h0 + Math.PI);
      if (isDrive(e.cls)) { this.driveDegree[e.a]++; if (e.b !== e.a) this.driveDegree[e.b]++; }
    }
  }

  edge(d: number): RoadEdge { return this.map.edges[d >> 1]; }
  from(d: number) { const e = this.edge(d); return d & 1 ? e.b : e.a; }
  to(d: number) { const e = this.edge(d); return d & 1 ? e.a : e.b; }
  legal(d: number) { const e = this.edge(d); return e.oneway === 0 || (e.oneway === 1) === !(d & 1); }
  degree(node: number) { return this.driveDegree[node]; }

  /** Half the width of the widest carriageway at a node. */
  roadHalf(node: number) { let h = 0; for (const q of this.map.nodes[node].edges) { const e = this.map.edges[q]; if (isDrive(e.cls)) h = Math.max(h, e.w / 2); } return h; }

  /** Lanes available in this direction. */
  lanes(d: number): number {
    const e = this.edge(d);
    if (e.cls >= Cls.Service) return 1;
    return e.oneway ? Math.max(1, e.lanes) : Math.max(1, e.lanes >> 1);
  }
  /** Lateral offset of lane k; lane 0 is the innermost (leftmost). */
  offset(d: number, k: number, mode: Mode = 'car'): number {
    const e = this.edge(d), half = e.w / 2;
    if (mode === 'bike') {
      if (e.cls >= Cls.Cycleway) return Math.min(half * 0.5, 0.95);
      // ride at the edge of the outer lane, clear of the parked cars on residential streets
      if (e.cls === Cls.Residential) return clamp(half - 2.6, 0.8, 1.9);
      return Math.max(0.5, half - 0.75);
    }
    const n = this.lanes(d);
    if (this.ring[e.i]) return e.oneway === (d & 1 ? -1 : 1) ? -RING.inside : RING.inside;
    if (e.oneway) { const w = Math.min(3.5, e.w / n); return (k - (n - 1) / 2) * w; }
    if (n === 1) return clamp(half - 1.15, 0.9, e.cls === Cls.Residential ? 1.5 : 1.75);
    return (k + 0.5) * Math.min(3.5, half / n);
  }

  /** Point at arc length s along a directed edge, shifted sideways by `off`. Continuous across bends. */
  point(d: number, s: number, off: number, out: { x: number; z: number }) {
    const e = this.edge(d), rev = (d & 1) === 1, c = e.cum, p = e.pts, last = c.length - 1;
    let q = clamp(rev ? e.len - s : s, 0, e.len), i = 1;
    while (i < last && c[i] < q) i++;
    const t = (q - c[i - 1]) / (c[i] - c[i - 1] || 1), n = this.vertexNormals(e), sign = rev ? -off : off, a = i * 2 - 2, b = i * 2;
    let nx = n[a] + (n[b] - n[a]) * t, nz = n[a + 1] + (n[b + 1] - n[a + 1]) * t;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    out.x = p[a] + (p[b] - p[a]) * t + nx * sign;
    out.z = p[a + 1] + (p[b + 1] - p[a + 1]) * t + nz * sign;
    return out;
  }
  /** Travel heading at arc length s of a directed edge. */
  heading(d: number, s: number): number {
    const e = this.edge(d), rev = (d & 1) === 1, c = e.cum, p = e.pts, last = c.length - 1, q = clamp(rev ? e.len - s : s, 0, e.len);
    let i = 1;
    while (i < last && c[i] < q) i++;
    const h = Math.atan2(p[i * 2 + 1] - p[i * 2 - 1], p[i * 2] - p[i * 2 - 2]);
    return rev ? wrap(h + Math.PI) : h;
  }
  /** Unit right-hand normals (relative to a→b) averaged at each vertex. */
  private vertexNormals(e: RoadEdge): Float32Array {
    let n = this.normals.get(e.i);
    const p = e.pts, k = p.length / 2;
    if (n && n.length === k * 2) return n; // ground adds points to bridges when it loads
    n = new Float32Array(k * 2);
    for (let i = 0; i < k; i++) {
      let x = 0, z = 0;
      for (const j of [i, i + 1]) {
        if (j < 1 || j >= k) continue;
        const dx = p[j * 2] - p[j * 2 - 2], dz = p[j * 2 + 1] - p[j * 2 - 1], l = Math.hypot(dx, dz);
        if (l > 1e-4) { x -= dz / l; z += dx / l; }
      }
      const l = Math.hypot(x, z) || 1;
      n[i * 2] = x / l;
      n[i * 2 + 1] = z / l;
    }
    this.normals.set(e.i, n);
    return n;
  }

  /** Is this spot on a street that is closed to cars? */
  mallAt(x: number, z: number): boolean { const h = this.map.onEdge(x, z, 0b11_1111, 0.5); return !!h && this.mall[h.edge.i] === 1; }

  /** Edges that OSM draws through a building (garages, arcades): fine on paper, a wall in the game. */
  blocked(edge: number): boolean {
    if (!this.through) {
      const m = this.map, out = (this.through = new Uint8Array(m.edges.length));
      for (const b of m.buildings) {
        if (b.part || b.minH > 2.6 || b.use === 'canopy') continue;
        const [x0, z0, x1, z1] = b.bbox;
        for (const e of m.edgeGrid.query(x0 - 3, z0 - 3, x1 + 3, z1 + 3)) {
          if (out[e.i] || e.bridge) continue;
          const p = e.pts, k = p.length;
          for (let i = 2; i < k && !out[e.i]; i += 2) {
            const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az;
            if (Math.max(ax, p[i]) < x0 - 3 || Math.min(ax, p[i]) > x1 + 3 || Math.max(az, p[i + 1]) < z0 - 3 || Math.min(az, p[i + 1]) > z1 + 3) continue;
            const l = Math.hypot(dx, dz) || 1, n = Math.max(1, Math.ceil(l / 1.5)), side = isDrive(e.cls) ? Math.min(2.6, e.w / 2 - 0.2) : Math.min(1, e.w / 2);
            for (let q = 0; q <= n && !out[e.i]; q++) for (const o of [0, side, -side]) {
              const x = ax + (dx * q) / n - (dz / l) * o, z = az + (dz * q) / n + (dx / l) * o;
              if (x > x0 && x < x1 && z > z0 && z < z1 && pointInRings(b.rings, x, z)) { out[e.i] = 1; break; }
            }
          }
        }
      }
    }
    return this.through[edge] === 1 || this.walls.has(edge);
  }

  /** Legal onward edges after d, without the U-turn. */
  successors(d: number, mask: number, out: number[] = []): number[] {
    out.length = 0;
    const node = this.to(d), m = this.map;
    for (const q of m.nodes[node].edges) {
      const e = m.edges[q];
      if (!(mask & (1 << e.cls)) || q === d >> 1) continue;
      const nd = directed(q, e.a === node);
      if (this.legal(nd)) out.push(nd);
    }
    return out;
  }

  /** Directed edges from which one can keep driving forever without a U-turn, so ambient traffic never meets a dead end. */
  good(mode: Mode): Uint8Array {
    let g = this.goodSets.get(mode);
    if (g) return g;
    const mask = maskOf(mode), m = this.map, main = m.components(mask), n = m.edges.length * 2;
    g = new Uint8Array(n);
    const count = new Uint8Array(n), work: number[] = [], buf: number[] = [];
    for (const e of m.edges) {
      if (!(mask & (1 << e.cls)) || main.of[e.a] !== main.main || e.a === e.b) continue;
      if ((e.private && e.cls >= Cls.Service) || this.blocked(e.i) || (mode === 'car' && this.mall[e.i])) continue;
      for (const d of [e.i * 2, e.i * 2 + 1]) if (this.legal(d)) g[d] = 1;
    }
    for (let d = 0; d < n; d++) if (g[d]) { let k = 0; for (const s of this.successors(d, mask, buf)) if (g[s]) k++; count[d] = k; if (!k) work.push(d); }
    while (work.length) {
      const d = work.pop()!;
      if (!g[d]) continue;
      g[d] = 0;
      // every legal predecessor loses one way onward
      const node = this.from(d);
      for (const q of m.nodes[node].edges) {
        const e = m.edges[q];
        if (q === d >> 1 || !(mask & (1 << e.cls))) continue;
        const pd = directed(q, e.b === node);
        if (g[pd] && --count[pd] === 0) work.push(pd);
      }
    }
    g = this.connected(g, mask);
    this.goodSets.set(mode, g);
    return g;
  }
  /** Drop little rings with no way out: keep only edges from which the main network can be reached. */
  private connected(set: Uint8Array, mask: number): Uint8Array {
    const m = this.map, seeds = m.edges.filter(e => set[e.i * 2] || set[e.i * 2 + 1]).sort((a, b) => b.len - a.len).slice(0, 5);
    let best = new Uint8Array(set.length), most = 0;
    for (const e of seeds) {
      const seed = set[e.i * 2] ? e.i * 2 : e.i * 2 + 1;
      if (best[seed]) continue;
      const seen = new Uint8Array(set.length), work = [seed];
      let n = 0;
      seen[seed] = 1;
      while (work.length) {
        const d = work.pop()!, node = this.from(d);
        n++;
        for (const q of m.nodes[node].edges) {
          const f = m.edges[q], pd = directed(q, f.b === node);
          if (q === d >> 1 || !(mask & (1 << f.cls)) || !set[pd] || seen[pd]) continue;
          seen[pd] = 1; work.push(pd);
        }
      }
      if (n > most) { most = n; best = seen; }
    }
    return best;
  }
}
