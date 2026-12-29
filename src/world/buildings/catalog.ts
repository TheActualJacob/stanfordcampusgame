/**
 * Decides which map buildings are drawn, and how tall. Pure: same map and skip list → same result on every client.
 *  - ids replaced by landmarks disappear together with their parts;
 *  - outlines whose `building:part`s cover them are replaced by the parts, otherwise both are drawn and the outline shrinks a little;
 *  - lidar heights of tiny houses and sheds that were measured on a tree are pulled back to something plausible.
 */
import { WORLD, CHUNKS, pointInRings, type Building, type MapData } from '../../core/mapdata';
import type { Bld, ChunkJob } from './types';

/** Hand corrections where one number per footprint cannot work. */
export const HEIGHT_FIX: Record<string, number> = { r35820: 9.5 /* Main Quad: measured on the church in the middle; the quad itself is one tall storey */ };
/** Part heights the bake falls back to when nothing was measured. */
const GUESSED = new Set([3, 3.6, 5.8, 6, 9, 10, 11, 12, 13]);

/** Upper limit for unnamed small buildings: a 40 m² cottage is not 23 m tall, the lidar hit a eucalyptus. */
export function plausibleHeight(b: Building): number {
  const fix = HEIGHT_FIX[b.id]; if (fix) return fix;
  if (!b.part && !b.name && (b.use === 'house' || b.use === 'shed')) { const cap = b.use === 'shed' ? 2.6 + Math.sqrt(b.area) * .28 : 4.2 + Math.sqrt(b.area) * .42; return Math.max(2.4, Math.min(b.h, b.campus && b.area > 60 ? cap + 4 : cap)); }
  return b.h;
}
const netArea = (b: Building) => { let a = 0; b.rings.forEach((r, k) => { let q = 0; for (let i = 0; i < r.length - 2; i += 2) q += r[i] * r[i + 3] - r[i + 2] * r[i + 1]; a += (k ? -1 : 1) * Math.abs(q / 2); }); return a; };
const inside = (p: Building) => { const r = p.rings[0]; return [(r[0] + r[4]) / 2, (r[1] + r[5]) / 2] as const; };

/** Near detail streams in quarters of a chunk. */
export const TILE = WORLD.chunk / 2, TILES = CHUNKS * 2;

export class Catalog {
  /** Buildings by chunk key (chunk of the centroid). */ readonly chunks: Bld[][] = Array.from({ length: CHUNKS * CHUNKS }, () => []); readonly byId = new Map<string, Bld>(); /** Quarters of every chunk, in the order of the chunk's list. */ readonly tiles: Bld[][] = Array.from({ length: TILES * TILES }, () => []);
  constructor(private map: MapData, skip: ReadonlySet<string> = new Set()) {
    const parts = map.buildings.filter(b => b.part), host = new Map<string, Building>(), kids = new Map<string, Building[]>();
    for (const p of parts) { const [x, z] = inside(p); for (const b of map.buildingGrid.query(x, z, x, z)) if (!b.part && b.hasParts && pointInRings([b.rings[0]], x, z)) { host.set(p.id, b); let k = kids.get(b.id); if (!k) kids.set(b.id, (k = [])); k.push(p); break; } }
    const drawn = new Map<string, Building>(); const change = new Map<string, Partial<Bld>>();
    for (const b of map.buildings) {
      if (skip.has(b.id) || (b.part && host.has(b.id))) continue;
      const ks = kids.get(b.id); if (!ks) { drawn.set(b.id, b); continue; }
      const cover = ks.reduce((a, p) => a + netArea(p), 0) / netArea(b), guessed = ks.every(p => GUESSED.has(p.h) && !p.minH), big = b.area > 5000;
      const h = plausibleHeight(b); let shown = 0;
      for (const p of ks) { if (skip.has(p.id)) continue; const ph = guessed && !big && cover > .9 ? h : p.h; if (cover < .85 && !big && ph <= h + .5) continue; shown++; drawn.set(p.id, p); change.set(p.id, { h: ph, use: p.use === 'house' || p.use === 'shed' || p.use === b.use || (b.use === 'stadium' && p.roofShape === 'skillion') ? b.use : p.use }); }
      if (cover < .85) { drawn.set(b.id, b); if (shown) change.set(b.id, { inset: .15 }); }
    }
    for (const b of drawn.values()) {
      if (b.part && b.roofShape === 'skillion' && b.area > 400 && !host.has(b.id)) for (const o of map.buildingGrid.query(...b.bbox)) if (o.use === 'stadium' && o.hasParts) { change.set(b.id, { use: 'stadium' }); break; } // upper tiers mapped outside the stadium's outline
      const c = change.get(b.id), q: Bld = { ...b, h: plausibleHeight(b), inset: 0, rawH: b.h, ...c }; this.byId.set(q.id, q);
      const i = Math.min(CHUNKS - 1, Math.max(0, Math.floor((q.cx - WORLD.x0) / WORLD.chunk))), j = Math.min(CHUNKS - 1, Math.max(0, Math.floor((q.cz - WORLD.z0) / WORLD.chunk))); this.chunks[j * CHUNKS + i].push(q);
    }
    this.chunks.forEach((l, k) => { if (!l.length) return; const i = k % CHUNKS, j = (k / CHUNKS) | 0, quarter = (b: Bld) => +(b.cx >= WORLD.x0 + i * WORLD.chunk + TILE) + 2 * +(b.cz >= WORLD.z0 + j * WORLD.chunk + TILE); for (const b of l) this.tiles[Catalog.tile(k, quarter(b))].push(b); l.length = 0; for (let q = 0; q < 4; q++) l.push(...this.tiles[Catalog.tile(k, q)]); });
  }
  /** Trees by 64 m square. */ private woods: Map<number, number[]> | null = null;
  private treesIn(x0: number, z0: number, x1: number, z1: number): Float32Array {
    const T = this.map.trees, o: number[] = [], key = (i: number, j: number) => (i + 512) * 2048 + j + 512; if (!T) return new Float32Array(0); if (!this.woods) { this.woods = new Map(); for (let i = 0; i < T.count; i++) { const k = key(Math.floor(T.x[i] / 64), Math.floor(T.z[i] / 64)), l = this.woods.get(k); if (l) l.push(i); else this.woods.set(k, [i]); } }
    for (let i = Math.floor(x0 / 64); i <= Math.floor(x1 / 64); i++) for (let j = Math.floor(z0 / 64); j <= Math.floor(z1 / 64); j++) for (const t of this.woods.get(key(i, j)) ?? []) if (T.x[t] > x0 && T.x[t] < x1 && T.z[t] > z0 && T.z[t] < z1) o.push(T.x[t], T.z[t]); return new Float32Array(o);
  }
  /** Tile key of quarter q (0..3) of a chunk. */
  static tile(chunk: number, q: number) { return (((chunk / CHUNKS) | 0) * 2 + (q >> 1)) * TILES + (chunk % CHUNKS) * 2 + (q & 1); }
  /** Chunk of a tile. */
  static chunkOf(tile: number) { return (((tile / TILES) | 0) >> 1) * CHUNKS + ((tile % TILES) >> 1); }
  /** Copies what the generator needs for one chunk. About a millisecond. */
  job(key: number, only?: Bld[]): ChunkJob {
    const cx = key % CHUNKS, cz = (key / CHUNKS) | 0, ox = WORLD.x0 + cx * WORLD.chunk, oz = WORLD.z0 + cz * WORLD.chunk, buildings = only ?? this.chunks[key]; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const b of buildings) { x0 = Math.min(x0, b.bbox[0]); z0 = Math.min(z0, b.bbox[1]); x1 = Math.max(x1, b.bbox[2]); z1 = Math.max(z1, b.bbox[3]); }
    if (!buildings.length) { x0 = x1 = ox; z0 = z1 = oz; } const roads: number[] = [], around: ChunkJob['around'] = [], R = 45;
    for (const b of this.map.buildingGrid.query(x0 - 8, z0 - 8, x1 + 8, z1 + 8)) if (this.byId.has(b.id)) around.push({ id: b.id, bbox: b.bbox, rings: b.rings, top: (b.lo + b.hi) / 2 + this.byId.get(b.id)!.h });
    for (const e of this.map.edgeGrid.query(x0 - R, z0 - R, x1 + R, z1 + R)) { if (e.tunnel || (e.bridge && !e.over)) continue; const p = e.pts; for (let i = 2; i < p.length; i += 2) if (Math.max(p[i - 2], p[i]) > x0 - R && Math.min(p[i - 2], p[i]) < x1 + R && Math.max(p[i - 1], p[i + 1]) > z0 - R && Math.min(p[i - 1], p[i + 1]) < z1 + R) roads.push(p[i - 2], p[i - 1], p[i], p[i + 1], e.w / 2, e.cls); }
    const n = WORLD.n, c = WORLD.cell, i0 = Math.max(0, Math.floor((x0 - WORLD.x0) / c) - 3), j0 = Math.max(0, Math.floor((z0 - WORLD.z0) / c) - 3), w = Math.min(n - 1, Math.ceil((x1 - WORLD.x0) / c) + 3) - i0 + 1, h = Math.min(n - 1, Math.ceil((z1 - WORLD.z0) / c) + 3) - j0 + 1, data = new Float32Array(w * h);
    for (let j = 0; j < h; j++) { data.set(this.map.heights.subarray((j0 + j) * n + i0, (j0 + j) * n + i0 + w), j * w); if (this.map.cuts.length) for (let i = 0; i < w; i++) data[j * w + i] = this.map.nodeOver((j0 + j) * n + i0 + i); }
    const fields = buildings.some(b => b.use === 'stadium') ? [...this.map.areaGrid.query(x0 - 80, z0 - 80, x1 + 80, z1 + 80)].filter(a => a.kind === 'pitch' || a.kind === 'track').map(a => { const [p, q, r, s] = a.bbox; return { x: (p + r) / 2, z: (q + s) / 2, r: Math.hypot(r - p, s - q) / 2 + 45 }; }) : undefined;
    const parts = only ? undefined : [0, 1, 2, 3].map(q => this.tiles[Catalog.tile(key, q)].length); return { key, ox, oz, parts, buildings, around, fields, trees: this.treesIn(x0 - 6, z0 - 6, x1 + 6, z1 + 6), roads: new Float32Array(roads), ground: { i0, j0, w, h, data } };
  }
}
