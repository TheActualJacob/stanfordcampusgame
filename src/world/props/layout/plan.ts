import { Cls, MASK, pointInRings, WORLD, CHUNKS, type Area, type Building, type MapData, type RoadEdge } from '../../../core/mapdata'; import { hash, hash2, rng, type Rng } from '../../../core/rng';
/** One prop to be placed. Heights are relative to the ground unless `y` is given. Children (`on`) move with their parent. */
export interface Put { k: string; x: number; z: number; h: number; dy?: number; y?: number; sx?: number; sy?: number; sz?: number; rise?: number; roll?: number; seed: number; print?: string; tint?: number; state?: number; rect?: number[]; on?: Put; /** offset from the parent: along its heading, up, to its right, extra heading */ at?: [number, number, number, number]; sig?: Sig; /** keep on the bare terrain height (already includes it) */ raw?: boolean }
/** Live signal: which approach this lamp faces. ped: the crossing over that approach. */
export interface Sig { node: number; edge: number; ped?: boolean }
export interface Span { a: [number, number, number]; b: [number, number, number]; sag: number; r: number }
export type Zone = 'university' | 'residential' | 'commercial' | 'retail' | 'industrial' | 'school' | 'hospital' | 'none';
/** Streets joined end to end so furniture keeps an even rhythm across junctions. */
export interface Chain { name?: string; cls: Cls; pts: number[]; cum: number[]; edge: RoadEdge[]; /** arc lengths of junctions */ joints: number[]; len: number; zone: Zone; id: number }
export interface At { x: number; z: number; h: number; w: number; e: RoadEdge }
export const ROAD = MASK.drive | (1 << Cls.Driveway), FOOT = MASK.foot | (1 << Cls.Cycleway), CARS = MASK.street | (1 << Cls.Service) | (1 << Cls.ParkingAisle);
const PI = Math.PI;

export class Plan {
  chains: Chain[] = []; paths: Chain[] = []; buckets: Put[][] = [...Array(CHUNKS * CHUNKS)].map(() => []); spans: Span[][] = [...Array(CHUNKS * CHUNKS)].map(() => []); lamps: { x: number; z: number; k: string; h: number }[] = [];
  private zones = new Map<number, Zone>(); private tree = new Map<number, number[]>(); private taken = new Map<number, number[]>(); private deg: Uint8Array;
  constructor(readonly map: MapData) {
    const t = map.trees; for (let i = 0; i < t.count; i++) { const k = this.key(t.x[i], t.z[i]); const a = this.tree.get(k); a ? a.push(i) : this.tree.set(k, [i]); }
    this.deg = new Uint8Array(map.nodes.length); for (const e of map.edges) if ((1 << e.cls) & CARS) { this.deg[e.a]++; if (e.b !== e.a) this.deg[e.b]++; }
  }
  private key(x: number, z: number) { return Math.floor((x + 3000) / 8) * 1024 + Math.floor((z + 3000) / 8); }
  chunk(x: number, z: number) { const i = Math.floor((x - WORLD.x0) / WORLD.chunk), j = Math.floor((z - WORLD.z0) / WORLD.chunk); return i < 0 || j < 0 || i >= CHUNKS || j >= CHUNKS ? -1 : j * CHUNKS + i; }
  add(p: Put) { const c = this.chunk(p.x, p.z); if (c >= 0) this.buckets[c].push(p); return p; }
  span(s: Span) { const c = this.chunk((s.a[0] + s.b[0]) / 2, (s.a[2] + s.b[2]) / 2); if (c >= 0) this.spans[c].push(s); }
  zone(x: number, z: number): Zone {
    const k = Math.floor((x + 3000) / 24) * 1024 + Math.floor((z + 3000) / 24); let v = this.zones.get(k); if (v !== undefined) return v; const cx = (Math.floor((x + 3000) / 24) + .5) * 24 - 3000, cz = (Math.floor((z + 3000) / 24) + .5) * 24 - 3000; v = 'none'; const rank: Zone[] = ['none', 'university', 'residential', 'industrial', 'school', 'hospital', 'commercial', 'retail'];
    for (const a of this.map.areasAt(cx, cz)) if (a.kind.startsWith('zone_')) { const q = a.kind.slice(5) as Zone; if (rank.indexOf(q) > rank.indexOf(v)) v = q; } this.zones.set(k, v); return v;
  }
  treeNear(x: number, z: number, r: number) { const t = this.map.trees; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of this.tree.get(this.key(x + i * 8, z + j * 8)) ?? []) if ((t.x[q] - x) ** 2 + (t.z[q] - z) ** 2 < r * r) return true; return false; }
  /** Nothing already standing within r (counting its own radius). */
  clear(x: number, z: number, r: number) { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = this.taken.get(this.key(x + i * 8, z + j * 8)); if (a) for (let q = 0; q < a.length; q += 3) if ((a[q] - x) ** 2 + (a[q + 1] - z) ** 2 < (r + a[q + 2]) ** 2) return false; } return true; }
  take(x: number, z: number, r: number) { const k = this.key(x, z), a = this.taken.get(k); a ? a.push(x, z, r) : this.taken.set(k, [x, z, r]); }
  onRoad(x: number, z: number, m: number) { return this.map.onEdge(x, z, ROAD, m); }
  /** A post can stand here: off the carriageway, outside buildings and water, not inside a tree trunk. */
  free(x: number, z: number, r: number, o: { road?: number; path?: number; tree?: number } = {}) {
    if (!this.map.inWorld(x, z, 14) || (Math.abs(x + 62) < 3 && Math.abs(z + 330) < 3) || !this.clear(x, z, r) || this.onRoad(x, z, (o.road ?? .3) + r)) return false; if (o.path !== undefined) { const h = this.map.nearestEdge(x, z, FOOT, 8); if (h && h.dist < Math.min(h.edge.w / 2, 2) * o.path + r) return false; }
    if (this.treeNear(x, z, (o.tree ?? .5) + r)) return false; for (const b of this.map.buildingGrid.query(x - r, z - r, x + r, z + r)) if (!b.part && b.minH < 2 && x > b.bbox[0] - r && x < b.bbox[2] + r && z > b.bbox[1] - r && z < b.bbox[3] + r && (pointInRings(b.rings, x, z) || (r > .2 && nearRing(b.rings[0], x, z) < r))) return false;
    for (const a of this.map.areaGrid.query(x, z, x, z)) if ((a.kind === 'water' || a.kind === 'pool' || a.kind === 'fountain') && x > a.bbox[0] && x < a.bbox[2] && z > a.bbox[1] && z < a.bbox[3] && pointInRings(a.rings, x, z)) return false; return true;
  }
  isJoint(n: number) { return this.deg[n] >= 3; } degree(n: number) { return this.deg[n]; }

  // ───────────── chains ─────────────
  private walk(mask: number, joint: number, same: (a: RoadEdge, b: RoadEdge) => boolean): Chain[] {
    const { map } = this, used = new Uint8Array(map.edges.length), out: Chain[] = []; let id = 0; const dirAt = (e: RoadEdge, n: number) => { const p = e.pts, l = p.length; return e.a === n ? Math.atan2(p[3] - p[1], p[2] - p[0]) : Math.atan2(p[l - 3] - p[l - 1], p[l - 4] - p[l - 2]); }; // leaving node n
    const next = (e: RoadEdge, n: number) => { let best: RoadEdge | null = null, bt = .75; const back = dirAt(e, n) + PI; for (const q of map.nodes[n].edges) { const f = map.edges[q]; if (used[q] || f === e || !(mask & (1 << f.cls)) || !same(e, f)) continue; const t = Math.abs(wrap(dirAt(f, n) - back)); if (t < bt) { bt = t; best = f; } } return best; };
    for (const s of map.edges) {
      if (used[s.i] || !(mask & (1 << s.cls)) || s.tunnel) continue; used[s.i] = 1; const seq: { e: RoadEdge; f: boolean }[] = [{ e: s, f: true }];
      for (let e = s, n = s.b; ;) { const q = next(e, n); if (!q || q.tunnel) break; used[q.i] = 1; const f = q.a === n; seq.push({ e: q, f }); e = q; n = f ? q.b : q.a; } for (let e = s, n = s.a; ;) { const q = next(e, n); if (!q || q.tunnel) break; used[q.i] = 1; const f = q.b === n; seq.unshift({ e: q, f }); e = q; n = f ? q.a : q.b; }
      const c: Chain = { name: s.name, cls: s.cls, pts: [], cum: [], edge: [], joints: [], len: 0, zone: 'none', id: id++ }; for (const { e, f } of seq) { const p = e.pts, m = p.length / 2; for (let i = 0; i < m; i++) { const j = f ? i : m - 1 - i, x = p[j * 2], z = p[j * 2 + 1]; if (i === 0) { if (map.nodes[f ? e.a : e.b].edges.length >= joint && this.jointFor(f ? e.a : e.b, joint)) c.joints.push(c.len); if (c.pts.length) continue; } if (c.pts.length) c.len += Math.hypot(x - c.pts[c.pts.length - 2], z - c.pts[c.pts.length - 1]); c.pts.push(x, z); c.cum.push(c.len); c.edge.push(e); } }
      const l = seq[seq.length - 1]; if (this.jointFor(l.f ? l.e.b : l.e.a, joint)) c.joints.push(c.len); const m = this.at(c, c.len / 2); c.zone = this.zone(m.x, m.z); out.push(c);
    } return out;
  }
  private jointFor(n: number, joint: number) { return joint === 3 ? this.deg[n] >= 3 : this.map.nodes[n].edges.length >= 3; }
  build() { this.chains = this.walk(ROAD & ~(1 << Cls.Driveway), 3, (a, b) => a.name === b.name && a.cls === b.cls); this.paths = this.walk((1 << Cls.Cycleway) | (1 << Cls.Footway) | (1 << Cls.Path) | (1 << Cls.Pedestrian), 0, (a, b) => (a.w > 2.6) === (b.w > 2.6)); }
  at(c: Chain, s: number): At { const q = c.cum; let lo = 1, hi = q.length - 1; s = Math.max(0, Math.min(c.len, s)); while (lo < hi) { const m = (lo + hi) >> 1; q[m] < s ? (lo = m + 1) : (hi = m); } const i = lo, t = (s - q[i - 1]) / (q[i] - q[i - 1] || 1), x0 = c.pts[i * 2 - 2], z0 = c.pts[i * 2 - 1], dx = c.pts[i * 2] - x0, dz = c.pts[i * 2 + 1] - z0, e = c.edge[i] ?? c.edge[i - 1]; return { x: x0 + dx * t, z: z0 + dz * t, h: Math.atan2(dz, dx), w: e.w, e }; }
  /** Point beside the road: side +1 = right of the travel direction, off = metres beyond the edge. */
  beside(a: At, side: number, off: number) { const o = (a.w / 2 + off) * side; return { x: a.x - Math.sin(a.h) * o, z: a.z + Math.cos(a.h) * o }; }
  joint(c: Chain, s: number) { let d = 1e9; for (const j of c.joints) d = Math.min(d, Math.abs(j - s)); return d; }
}
export const wrap = (a: number) => { a = (a + PI) % (2 * PI); return a < 0 ? a + PI : a - PI; };
export const nearRing = (r: ArrayLike<number>, x: number, z: number) => { let b = 1e9; for (let i = 2; i < r.length; i += 2) { const ax = r[i - 2], az = r[i - 1], dx = r[i] - ax, dz = r[i + 1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-6))); b = Math.min(b, Math.hypot(ax + dx * t - x, az + dz * t - z)); } return b; };
export const seedAt = (x: number, z: number, n = 0) => (hash2(x + n * 1.7, z - n * 2.3) % 99991) / 99991;
export const ringArea = (r: ArrayLike<number>) => { let s = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) s += r[j] * r[i + 1] - r[i] * r[j + 1]; return Math.abs(s / 2); };
/** Longest straight walls of a building: midpoint, heading along the wall, outward normal heading, length. */
export function walls(b: Building, min: number) { const r = b.rings[0], out: { x: number; z: number; h: number; n: number; len: number }[] = []; let s = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) s += r[j] * r[i + 1] - r[i] * r[j + 1]; for (let i = 2; i < r.length; i += 2) { const dx = r[i] - r[i - 2], dz = r[i + 1] - r[i - 1], len = Math.hypot(dx, dz); if (len < min) continue; const h = Math.atan2(dz, dx); out.push({ x: (r[i] + r[i - 2]) / 2, z: (r[i + 1] + r[i - 1]) / 2, h, n: h + (s > 0 ? -PI / 2 : PI / 2), len }); } return out.sort((p, q) => q.len - p.len); }
export { hash, hash2, rng, Cls, MASK, type Rng, type Area, type Building, type RoadEdge, type MapData };
