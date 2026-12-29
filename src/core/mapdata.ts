/** Loads and decodes the baked world (public/world, produced by tools/bake/bake.mjs) plus spatial queries. No three.js here: safe in workers and node. */
export const WORLD = { x0: -2624, z0: -2592, size: 5120, cell: 4, n: 1281, chunk: 256 } as const;
export const CHUNKS = WORLD.size / WORLD.chunk; // 20 × 20
export const enum Cls { Motorway, Trunk, Primary, Secondary, Tertiary, Residential, Service, Driveway, ParkingAisle, Track, Cycleway, Footway, Sidewalk, Crossing, Path, Steps, Pedestrian }
export const isDrivable = (c: number) => c <= Cls.ParkingAisle && c !== Cls.Driveway;
export const isWalkable = (c: number) => c >= Cls.Cycleway;
/** A street that is for walking and cycling in real life, though the map calls it a residential one. Cars only end there, they do not pass through. */
export const CAR_FREE = 'Lasuen Mall';
/** Bitmasks for nearestEdge / findPath. */
export const MASK = { drive: 0b1_0111_1111, street: 0b0_0011_1111, foot: 0b1_1111_1100_0000_0000, bike: 0b1_0110_0111_1111_1110, all: 0x1ffff } as const;

export interface RoadNode { i: number; x: number; z: number; /** 0 none, 1 signal, 2 stop, 3 yield */ control: number; edges: number[] }
export interface RoadEdge {
  i: number; cls: Cls; a: number; b: number; /** x,z pairs in metres, from node a to node b */ pts: Float32Array; /** cumulative length per point */ cum: Float32Array; len: number;
  /** full carriageway width */ w: number; /** 1 = a→b only, -1 = b→a only, 0 = both */ oneway: number; /** total lanes */ lanes: number; /** m/s */ speed: number;
  name?: string; bridge: boolean; tunnel: boolean; /** crosses an underpass on the ground above it (see `Cut`); always a bridge too */ over?: boolean; /** runs in an underpass: roads on the terrain, paths as bridges of their own */ low?: boolean; layer: number; /** deck height per point, bridges only */ y?: Float32Array; surface?: string; sidewalk?: string; cycle?: string; crossing?: string; link: boolean; roundabout: boolean; private: boolean;
}
export type BuildingUse = 'house' | 'shed' | 'canopy' | 'garage' | 'stadium' | 'church' | 'medical' | 'dorm' | 'retail' | 'office' | 'apartments' | 'campus' | 'school';
export interface Building {
  id: string; /** rings[0] outer, rest holes; x,z pairs, closed ring (last = first) */ rings: Float32Array[]; h: number; minH: number; levels: number; use: BuildingUse; name?: string;
  /** min / max terrain height along the outline */ lo: number; hi: number; area: number; roofShape?: string; roofMat?: string; roofCol?: string; col?: string; mat?: string; campus: boolean; part: boolean; hasParts: boolean; year?: string;
  bbox: [number, number, number, number]; cx: number; cz: number;
}
export type AreaKind = 'water' | 'pool' | 'fountain' | 'pitch' | 'track' | 'playground' | 'golf' | 'stadium' | 'parking' | 'stall' | 'wood' | 'scrub' | 'sand' | 'meadow' | 'grass' | 'flowerbed' | 'park' | 'dirt' | 'farm' | 'cemetery' | 'plaza' | 'zone_residential' | 'zone_commercial' | 'zone_retail' | 'zone_industrial' | 'zone_university' | 'zone_school' | 'zone_hospital';
export interface Area { kind: AreaKind; rings: Float32Array[]; name?: string; sport?: string; surface?: string; bbox: [number, number, number, number] }
/** 0 unknown broadleaf, 1 palm, 2 oak, 3 eucalyptus, 4 redwood, 5 conifer */
export interface TreeList { count: number; x: Float32Array; z: Float32Array; type: Uint8Array }
export interface PropPoint { kind: string; x: number; z: number; /** OSM compass degrees, if mapped */ dir?: number; name?: string }
export interface Poi { name: string; kind: string; x: number; z: number; building?: string }
export interface LineFeature { kind: 'hedge' | 'fence' | 'wall' | 'retaining_wall' | 'guard_rail' | 'rail' | 'stream'; pts: Float32Array; h?: number; tunnel?: boolean }

/**
 * An underpass. The terrain (`heights`, physics) is the low road; `up` holds the ground above it for a rectangle of grid points, equal to the terrain where nothing was dug.
 * Strips are what runs below: stations of x, z, floor height, half width to the left and right, and 1 if the piece up to the next station is roofed over.
 */
export interface Cut { name?: string; i0: number; j0: number; w: number; h: number; up: Float32Array; strips: { kind: 'road' | 'path'; ramp: boolean; st: number[][] }[] }

const m = (a: number[]) => { const f = new Float32Array(a.length); for (let i = 0; i < a.length; i++) f[i] = a[i] / 100; return f; };
const bboxOf = (r: Float32Array): [number, number, number, number] => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); d = Math.max(d, r[i + 1]); } return [a, b, c, d]; };
export function pointInRing(r: ArrayLike<number>, x: number, z: number): boolean { let h = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) h = !h; return h; }
export function pointInRings(rs: ArrayLike<number>[], x: number, z: number): boolean { if (!pointInRing(rs[0], x, z)) return false; for (let k = 1; k < rs.length; k++) if (pointInRing(rs[k], x, z)) return false; return true; }

/** The floor of an underpass at a point: a road (then the terrain is the floor) or a path slab at height y. `open` leaves out what is roofed over. */
export function stripAt(c: Cut, x: number, z: number, open = false, grow = 0): { road: boolean; y: number; covered: boolean } | null {
  let best: { road: boolean; y: number; covered: boolean } | null = null;
  for (const s of c.strips) for (let i = 1; i < s.st.length; i++) {
    const a = s.st[i - 1], b = s.st[i], covered = a[5] === 1; if (open && covered) continue; const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, t = ((x - a[0]) * dx + (z - a[1]) * dz) / (L * L), e = 0.12 / L /* pieces meet at a slight angle */; if (t < -e || t > 1 + e) continue;
    const d = (dx * (z - a[1]) - dz * (x - a[0])) / L; if (d < -(a[3] + (b[3] - a[3]) * t) - grow || d > a[4] + (b[4] - a[4]) * t + grow) continue; const y = a[2] + (b[2] - a[2]) * t; if (s.kind === 'road') return { road: true, y, covered }; if (!best || y > best.y) best = { road: false, y, covered };
  }
  return best;
}

/** Does a point lie on this line of stations? */
export function onStrip(st: number[][], x: number, z: number): boolean { for (let i = 1; i < st.length; i++) { const a = st[i - 1], b = st[i], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, t = ((x - a[0]) * dx + (z - a[1]) * dz) / (L * L); if (t < -0.01 || t > 1.01) continue; const d = (dx * (z - a[1]) - dz * (x - a[0])) / L; if (d >= -(a[3] + (b[3] - a[3]) * t) && d <= a[4] + (b[4] - a[4]) * t) return true; } return false; }

/** Uniform grid over bounding boxes. */
export class Grid<T> {
  private c = new Map<number, T[]>(); constructor(private s = 64) {}
  private k(i: number, j: number) { return (i + 4096) * 8192 + (j + 4096); }
  add(t: T, x0: number, z0: number, x1: number, z1: number) { const s = this.s; for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) { const k = this.k(i, j); const a = this.c.get(k); a ? a.push(t) : this.c.set(k, [t]); } }
  query(x0: number, z0: number, x1: number, z1: number): Set<T> { const o = new Set<T>(), s = this.s; for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) { const a = this.c.get(this.k(i, j)); if (a) for (const t of a) o.add(t); } return o; }
}
export interface EdgeHit { edge: RoadEdge; /** distance along edge from a */ s: number; dist: number; x: number; z: number; /** heading of a→b at that point */ heading: number; seg: number }

async function gunzip(url: string): Promise<ArrayBuffer> { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }

export class MapData {
  nodes: RoadNode[] = []; edges: RoadEdge[] = []; buildings: Building[] = []; areas: Area[] = []; trees!: TreeList; props: PropPoint[] = []; pois: Poi[] = []; lines: LineFeature[] = []; /** underpasses, see `top` */ cuts: Cut[] = [];
  heights!: Float32Array; minH = 0; maxH = 0;
  edgeGrid = new Grid<RoadEdge>(64); buildingGrid = new Grid<Building>(64); areaGrid = new Grid<Area>(128); buildingById = new Map<string, Building>();

  static async load(base = '/world/', onProgress?: (f: number) => void): Promise<MapData> {
    const d = new MapData(); let done = 0; const tick = <T,>(p: Promise<T>) => p.then(v => { onProgress?.(++done / 2); return v; });
    const [mb, hb] = await Promise.all([tick(gunzip(base + 'map.bin')), tick(gunzip(base + 'height.bin'))]);
    d.decodeHeights(hb); d.decode(JSON.parse(new TextDecoder().decode(mb))); return d;
  }
  decodeHeights(b: ArrayBuffer) {
    const v = new DataView(b), n = v.getUint32(0, true), mn = v.getFloat32(4, true), mx = v.getFloat32(8, true), lo = new Uint8Array(b, 16, n * n), hi = new Uint8Array(b, 16 + n * n, n * n), H = new Float32Array(n * n), q = new Uint16Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; q[k] = (lo[k] | (hi[k] << 8)) + (i ? q[k - 1] : j ? q[k - n] : 0); H[k] = mn + (q[k] / 65535) * (mx - mn); }
    this.heights = H; this.minH = mn; this.maxH = mx;
  }
  decode(j: any) {
    this.nodes = j.nodes.map((q: number[], i: number) => ({ i, x: q[0] / 100, z: q[1] / 100, control: q[2], edges: [] }));
    this.edges = j.edges.map((e: any, i: number): RoadEdge => { const pts = m(e.pts), k = pts.length / 2, cum = new Float32Array(k); for (let p = 1; p < k; p++) cum[p] = cum[p - 1] + Math.hypot(pts[p * 2] - pts[p * 2 - 2], pts[p * 2 + 1] - pts[p * 2 - 1]);
      return { i, cls: e.cls, a: e.a, b: e.b, pts, cum, len: cum[k - 1], w: e.w, oneway: e.one || 0, lanes: e.l || 1, speed: e.v || 0, name: e.name, bridge: !!e.br, tunnel: !!e.tu, over: !!e.over, low: !!e.low, layer: e.ly || 0, y: e.y && m(e.y), surface: e.surf, sidewalk: e.sw, cycle: e.cy, crossing: e.xing, link: !!e.link, roundabout: !!e.rb, private: !!e.priv }; });
    for (const e of this.edges) { this.nodes[e.a].edges.push(e.i); if (e.b !== e.a) this.nodes[e.b].edges.push(e.i); const b = bboxOf(e.pts), r = e.w / 2; this.edgeGrid.add(e, b[0] - r, b[1] - r, b[2] + r, b[3] + r); }
    this.buildings = j.buildings.map((b: any): Building => { const rings = b.r.map(m), bbox = bboxOf(rings[0]); let cx = 0, cz = 0; const k = rings[0].length / 2 - 1; for (let i = 0; i < k; i++) { cx += rings[0][i * 2] / k; cz += rings[0][i * 2 + 1] / k; }
      return { id: b.id, rings, h: b.h, minH: b.mh || 0, levels: b.l || 1, use: b.u, name: b.n, lo: b.lo, hi: b.hi, area: b.a, roofShape: b.rs, roofMat: b.rm, roofCol: b.rc, col: b.bc, mat: b.bm, campus: !!b.cp, part: !!b.p, hasParts: !!b.hp, year: b.st, bbox, cx, cz }; });
    for (const b of this.buildings) { this.buildingGrid.add(b, ...b.bbox); this.buildingById.set(b.id, b); }
    this.areas = j.areas.map((a: any): Area => { const rings = a.r.map(m); return { kind: a.k, rings, name: a.n, sport: a.sp, surface: a.s, bbox: bboxOf(rings[0]) }; }); for (const a of this.areas) this.areaGrid.add(a, ...a.bbox);
    const t = j.trees as number[], c = t.length / 3; this.trees = { count: c, x: new Float32Array(c), z: new Float32Array(c), type: new Uint8Array(c) }; for (let i = 0; i < c; i++) { this.trees.x[i] = t[i * 3] / 100; this.trees.z[i] = t[i * 3 + 1] / 100; this.trees.type[i] = t[i * 3 + 2]; }
    this.props = j.props.map((p: any) => ({ kind: p.k, x: p.x / 100, z: p.z / 100, dir: p.d, name: p.n })); this.pois = j.pois.map((p: any) => ({ name: p.n, kind: p.k, x: p.x / 100, z: p.z / 100, building: p.b }));
    this.cuts = (j.cuts ?? []).map((c: any): Cut => ({ name: c.name, i0: c.i0, j0: c.j0, w: c.w, h: c.h, up: this.levelOver(c), strips: c.strips.map((s: any) => ({ kind: s.kind, ramp: !!s.ramp, st: s.st.map((q: number[]) => q.map((v, i) => (i < 5 ? v / 100 : v))) })) }));
    this.lines = j.lines.map((l: any) => ({ kind: l.k, pts: m(l.p), h: l.h, tunnel: !!l.tu }));
  }
  /** Terrain height; cell diagonal runs from (i, j+1) to (i+1, j), identical to physics and terrain mesh. */
  height(x: number, z: number): number {
    const n = WORLD.n, H = this.heights, u = Math.max(0, Math.min(n - 1.0001, (x - WORLD.x0) / WORLD.cell)), v = Math.max(0, Math.min(n - 1.0001, (z - WORLD.z0) / WORLD.cell)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * n + i;
    return a + b <= 1 ? H[k] + (H[k + 1] - H[k]) * a + (H[k + n] - H[k]) * b : H[k + n + 1] + (H[k + n] - H[k + n + 1]) * (1 - a) + (H[k + 1] - H[k + n + 1]) * (1 - b);
  }
  /** Heights above a cut; exactly those of the terrain where nothing was dug, so that comparing the two tells the levels apart. */
  private levelOver(c: { i0: number; j0: number; w: number; h: number; up: number[] }): Float32Array { const u = new Float32Array(c.up.length); for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) { const q = j * c.w + i, h = this.heights[(c.j0 + j) * WORLD.n + c.i0 + i], y = c.up[q] / 1000; u[q] = y - h < .025 ? h : y; } return u; }
  /** Height of a grid point on the level above underpasses; the terrain itself everywhere else. */
  nodeOver(k: number): number { if (this.cuts.length) { const n = WORLD.n, i = k % n, j = (k / n) | 0; for (const c of this.cuts) if (i >= c.i0 && j >= c.j0 && i < c.i0 + c.w && j < c.j0 + c.h) return c.up[(j - c.j0) * c.w + i - c.i0]; } return this.heights[k]; }
  /** `heights` as they would be without the underpasses. The same array when there are none, otherwise a copy: do not keep it. */
  overGrid(): Float32Array { if (!this.cuts.length) return this.heights; const o = this.heights.slice(); for (const c of this.cuts) for (let j = 0; j < c.h; j++) o.set(c.up.subarray(j * c.w, (j + 1) * c.w), (c.j0 + j) * WORLD.n + c.i0); return o; }
  /** The underpass whose dug ground lies under this point, if any. */
  cutAt(x: number, z: number): Cut | null {
    if (!this.cuts.length) return null; const n = WORLD.n, u = (x - WORLD.x0) / WORLD.cell, v = (z - WORLD.z0) / WORLD.cell, i = Math.floor(u), j = Math.floor(v);
    for (const c of this.cuts) { if (i < c.i0 || j < c.j0 || i >= c.i0 + c.w - 1 || j >= c.j0 + c.h - 1) continue; const k = j * n + i, q = (j - c.j0) * c.w + i - c.i0, H = this.heights, U = c.up; if (U[q + 1] !== H[k + 1] || U[q + c.w] !== H[k + n] || (u - i + v - j <= 1 ? U[q] !== H[k] : U[q + c.w + 1] !== H[k + n + 1])) return c; } return null;
  }
  /** The ground above underpasses, also over their open ramps. */
  over(x: number, z: number): number {
    if (!this.cuts.length || !this.cutAt(x, z)) return this.height(x, z); const n = WORLD.n, u = (x - WORLD.x0) / WORLD.cell, v = (z - WORLD.z0) / WORLD.cell, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * n + i, B = this.nodeOver(k + 1), C = this.nodeOver(k + n);
    if (a + b <= 1) { const A = this.nodeOver(k); return A + (B - A) * a + (C - A) * b; } const D = this.nodeOver(k + n + 1); return D + (C - D) * (1 - a) + (B - D) * (1 - b);
  }
  /** What one sees from above: the ground, the slab over an underpass, or the floor of its open ramps. Use it to put things on the ground; `height` is the physics terrain, which lies deeper there. */
  top(x: number, z: number): number { const c = this.cutAt(x, z); if (!c) return this.height(x, z); const s = stripAt(c, x, z, true); return !s ? this.over(x, z) : s.road ? this.height(x, z) : s.y; }
  inWorld(x: number, z: number, margin = 0) { return x > WORLD.x0 + margin && z > WORLD.z0 + margin && x < WORLD.x0 + WORLD.size - margin && z < WORLD.z0 + WORLD.size - margin; }
  buildingAt(x: number, z: number): Building | null { for (const b of this.buildingGrid.query(x, z, x, z)) if (!b.part && x >= b.bbox[0] && x <= b.bbox[2] && z >= b.bbox[1] && z <= b.bbox[3] && pointInRings(b.rings, x, z)) return b; return null; }
  areasAt(x: number, z: number): Area[] { const o: Area[] = []; for (const a of this.areaGrid.query(x, z, x, z)) if (x >= a.bbox[0] && x <= a.bbox[2] && z >= a.bbox[1] && z <= a.bbox[3] && pointInRings(a.rings, x, z)) o.push(a); return o; }
  /** Point at distance s along an edge. */
  along(e: RoadEdge, s: number, out: { x: number; z: number; heading: number } = { x: 0, z: 0, heading: 0 }) { const c = e.cum, p = e.pts; s = Math.max(0, Math.min(e.len, s)); let i = 1; while (i < c.length - 1 && c[i] < s) i++; const L = c[i] - c[i - 1] || 1, t = (s - c[i - 1]) / L, dx = p[i * 2] - p[i * 2 - 2], dz = p[i * 2 + 1] - p[i * 2 - 1]; out.x = p[i * 2 - 2] + dx * t; out.z = p[i * 2 - 1] + dz * t; out.heading = Math.atan2(dz, dx); return out; }
  project(e: RoadEdge, x: number, z: number): EdgeHit { const p = e.pts; let best: EdgeHit = { edge: e, s: 0, dist: 1e9, x: p[0], z: p[1], heading: 0, seg: 0 }; for (let i = 2; i < p.length; i += 2) { const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, L2 = dx * dx + dz * dz || 1e-6, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), qx = ax + dx * t, qz = az + dz * t, d = Math.hypot(x - qx, z - qz); if (d < best.dist) best = { edge: e, s: e.cum[i / 2 - 1] + Math.sqrt(L2) * t, dist: d, x: qx, z: qz, heading: Math.atan2(dz, dx), seg: i / 2 - 1 }; } return best; }
  nearestEdge(x: number, z: number, mask: number = MASK.drive, r = 200, filter?: (e: RoadEdge) => boolean): EdgeHit | null { for (let q = 32; ; q = Math.min(r, q * 2.5)) { let best: EdgeHit | null = null; for (const e of this.edgeGrid.query(x - q, z - q, x + q, z + q)) { if (!(mask & (1 << e.cls)) || (filter && !filter(e))) continue; const h = this.project(e, x, z); if (h.dist <= q && (!best || h.dist < best.dist)) best = h; } if (best || q >= r) return best; } }
  /** Inside a carriageway/path of the mask? Returns the hit whose half-width contains the point. */
  onEdge(x: number, z: number, mask: number = MASK.drive, margin = 0): EdgeHit | null { let best: EdgeHit | null = null; for (const e of this.edgeGrid.query(x - 2, z - 2, x + 2, z + 2)) { if (!(mask & (1 << e.cls))) continue; const h = this.project(e, x, z); if (h.dist <= e.w / 2 + margin && (!best || h.dist < best.dist)) best = h; } return best; }

  private comps = new Map<number, { of: Int32Array; main: number }>();
  /** Connected components of the graph restricted to a class mask; `main` is the largest (spawn AI there so it can route anywhere). */
  components(mask: number) { let c = this.comps.get(mask); if (c) return c; const of = new Int32Array(this.nodes.length).fill(-1), st: number[] = []; let main = -1, best = 0; for (let s = 0; s < of.length; s++) { if (of[s] >= 0) continue; let k = 0; of[s] = s; st.push(s); while (st.length) { const i = st.pop()!; for (const q of this.nodes[i].edges) { const e = this.edges[q]; if (!(mask & (1 << e.cls))) continue; k++; const j = e.a === i ? e.b : e.a; if (of[j] < 0) { of[j] = s; st.push(j); } } } if (k > best) { best = k; main = s; } } this.comps.set(mask, (c = { of, main })); return c; }

  /** A* over the graph. Returns the node/edge sequence and a polyline (x,z pairs). `oneway` respects one-way streets. */
  findPath(from: { x: number; z: number }, to: { x: number; z: number }, mask: number = MASK.drive, o: { oneway?: boolean; maxNodes?: number } = {}): { edges: { e: RoadEdge; fwd: boolean }[]; pts: Float32Array; len: number } | null {
    const comp = this.components(mask); let A = this.nearestEdge(from.x, from.z, mask, 400), B = this.nearestEdge(to.x, to.z, mask, 400); if (A && B && comp.of[A.edge.a] !== comp.of[B.edge.a]) { const main = (e: RoadEdge) => comp.of[e.a] === comp.main; A = this.nearestEdge(from.x, from.z, mask, 800, main); B = this.nearestEdge(to.x, to.z, mask, 800, main); } if (!A || !B) return null; const ow = o.oneway ?? true, N = this.nodes;
    if (A.edge === B.edge && (!ow || !A.edge.oneway || (B.s - A.s) * A.edge.oneway >= 0)) { const s = this.slice(A.edge, A.s, B.s); return { edges: [{ e: A.edge, fwd: B.s >= A.s }], pts: s, len: Math.abs(B.s - A.s) }; }
    const gS = new Map<number, number>(), came = new Map<number, { p: number; e: RoadEdge; fwd: boolean }>(), heap: [number, number][] = []; const push = (f: number, i: number) => { heap.push([f, i]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const t = heap[0], l = heap.pop()!; if (heap.length) { heap[0] = l; let c = 0; for (;;) { let s = c; const a = c * 2 + 1, b = a + 1; if (a < heap.length && heap[a][0] < heap[s][0]) s = a; if (b < heap.length && heap[b][0] < heap[s][0]) s = b; if (s === c) break; [heap[s], heap[c]] = [heap[c], heap[s]]; c = s; } } return t; };
    const car = (mask & 1) === 1 && !(mask & (1 << Cls.Cycleway)), cost = (e: RoadEdge) => (mask & 1 ? (e.cls >= Cls.Service ? 1.9 : e.cls === Cls.Residential ? 1.25 : 1) : 1) * (e.private ? 1.5 : 1) * (car && e.name === CAR_FREE ? 12 : 1), hx = (i: number) => Math.hypot(N[i].x - B.x, N[i].z - B.z);
    const seed = (i: number, d: number) => { if (d < (gS.get(i) ?? 1e9)) { gS.set(i, d); push(d + hx(i), i); } };
    if (!ow || A.edge.oneway !== -1) seed(A.edge.b, (A.edge.len - A.s) * cost(A.edge)); if (!ow || A.edge.oneway !== 1) seed(A.edge.a, A.s * cost(A.edge));
    const goal = new Map<number, number>(); if (!ow || B.edge.oneway !== -1) goal.set(B.edge.a, B.s); if (!ow || B.edge.oneway !== 1) goal.set(B.edge.b, B.edge.len - B.s);
    const closed = new Set<number>(); let end = -1, bestEnd = 1e9, it = 0; const max = o.maxNodes ?? 40000;
    while (heap.length && it++ < max) { const [f, i] = pop(); if (f >= bestEnd) break; if (closed.has(i)) continue; closed.add(i); const g = gS.get(i)!; const gl = goal.get(i); if (gl !== undefined && g + gl < bestEnd) { bestEnd = g + gl; end = i; }
      for (const k of N[i].edges) { const e = this.edges[k]; if (!(mask & (1 << e.cls))) continue; const fwd = e.a === i; if (ow && e.oneway && (e.oneway === 1) !== fwd) continue; const j = fwd ? e.b : e.a, ng = g + e.len * cost(e); if (ng < (gS.get(j) ?? 1e9)) { gS.set(j, ng); came.set(j, { p: i, e, fwd }); push(ng + hx(j), j); } } }
    if (end < 0) return ow ? this.findPath(from, to, mask, { ...o, oneway: false }) : null; const seq: { e: RoadEdge; fwd: boolean }[] = []; let c = end; for (let q = came.get(c); q; q = came.get(c)) { seq.push({ e: q.e, fwd: q.fwd }); c = q.p; } seq.reverse();
    const first = { e: A.edge, fwd: c === A.edge.b }, last = { e: B.edge, fwd: end === B.edge.a }, out: number[] = []; const add = (a: ArrayLike<number>) => { for (let i = out.length ? 2 : 0; i < a.length; i++) out.push(a[i]); };
    add(this.slice(A.edge, A.s, first.fwd ? A.edge.len : 0)); for (const q of seq) add(this.slice(q.e, q.fwd ? 0 : q.e.len, q.fwd ? q.e.len : 0)); add(this.slice(B.edge, last.fwd ? 0 : B.edge.len, B.s));
    let len = 0; for (let i = 2; i < out.length; i += 2) len += Math.hypot(out[i] - out[i - 2], out[i + 1] - out[i - 1]); return { edges: [first, ...seq, last], pts: new Float32Array(out), len };
  }
  /** Polyline of an edge between two arc lengths (reversed if s1 < s0). */
  slice(e: RoadEdge, s0: number, s1: number): Float32Array { const rev = s1 < s0, a = Math.min(s0, s1), b = Math.max(s0, s1), o: number[] = []; const p = this.along(e, a); o.push(p.x, p.z); for (let i = 1; i < e.cum.length - 1; i++) if (e.cum[i] > a + .01 && e.cum[i] < b - .01) o.push(e.pts[i * 2], e.pts[i * 2 + 1]); const q = this.along(e, b); o.push(q.x, q.z); if (rev) { const r: number[] = []; for (let i = o.length - 2; i >= 0; i -= 2) r.push(o[i], o[i + 1]); return new Float32Array(r); } return new Float32Array(o); }
  /** Best POI match by name (building POIs preferred). */
  poi(re: RegExp): Poi | undefined { return this.pois.find(p => p.building && re.test(p.name)) ?? this.pois.find(p => re.test(p.name)); }
}
