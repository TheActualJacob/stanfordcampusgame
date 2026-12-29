import { WORLD, type Area, type Building, type MapData, type RoadEdge } from '../../core/mapdata';
import { AREA, BUILDING, LAND, OFFMAP, ROAD } from './style';
/**
 * Cached map tiles, drawn in small slices so no frame ever pays for a whole tile.
 * Level L covers 0.5 * 2^L metres per pixel; a tile is TILE pixels square, aligned to the world's top-left corner.
 */
export const TILE = 512, LEVELS = 5;
export const metresPerPixel = (L: number) => .5 * 2 ** L;
/** Level whose pixels are closest to (and not much coarser than) the wanted resolution. */
export const levelFor = (pxPerMetre: number) => Math.max(0, Math.min(LEVELS - 1, Math.floor(Math.log2(1 / Math.max(1e-6, pxPerMetre) / .5) + .35)));
export interface Tile { L: number; i: number; j: number; canvas: HTMLCanvasElement | null; ready: boolean; used: number; job: Generator<void> | null }

const trace = (c: Path2D, r: ArrayLike<number>) => { c.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) c.lineTo(r[i], r[i + 1]); };

export class TileCache {
  private tiles = new Map<number, Tile>(); private queue: Tile[] = []; private tick = 0; /** Increases when a tile finishes. */ version = 0;
  constructor(private map: MapData, private cap = 72) {}
  private key(L: number, i: number, j: number) { return L * 1e6 + (i + 50) * 1000 + (j + 50); }
  static count(L: number) { return Math.ceil(WORLD.size / (TILE * metresPerPixel(L))); }

  get(L: number, i: number, j: number, urgent = false): Tile | null {
    const n = TileCache.count(L); if (i < 0 || j < 0 || i >= n || j >= n) return null;
    const k = this.key(L, i, j); let t = this.tiles.get(k);
    if (!t) { t = { L, i, j, canvas: null, ready: false, used: 0, job: null }; this.tiles.set(k, t); this.queue.push(t); this.evict(); }
    t.used = ++this.tick; if (urgent && !t.ready && this.queue[0] !== t && !this.queue[0]?.job) { this.queue = this.queue.filter(q => q !== t); this.queue.unshift(t); }
    return t;
  }
  private evict() {
    if (this.tiles.size <= this.cap) return;
    const old = [...this.tiles].filter(([, t]) => t.L < LEVELS - 1).sort((a, b) => a[1].used - b[1].used).slice(0, this.tiles.size - this.cap);
    for (const [k, t] of old) { this.tiles.delete(k); this.queue = this.queue.filter(q => q !== t); t.job = null; if (t.canvas) t.canvas.width = 0; }
  }
  get busy() { return this.queue.length > 0; }
  /** Spend up to `ms` drawing queued tiles. */
  work(ms: number) {
    const end = performance.now() + ms;
    while (this.queue.length) {
      const t = this.queue[0]; t.job ??= this.draw(t);
      for (;;) { if (t.job.next().done) { t.ready = true; t.job = null; this.queue.shift(); this.version++; break; } if (performance.now() >= end) return; }
      if (performance.now() >= end) return;
    }
  }
  /** Draws every tile covering a world rectangle into a context whose transform maps world metres to pixels. Missing tiles show the coarsest level. */
  paint(c: CanvasRenderingContext2D, L: number, x0: number, z0: number, x1: number, z1: number, urgent = false): boolean {
    const top = LEVELS - 1; let whole = true;
    const each = (l: number, f: (t: Tile, x: number, z: number, s: number) => void) => { const s = TILE * metresPerPixel(l); for (let j = Math.floor((z0 - WORLD.z0) / s); j <= Math.floor((z1 - WORLD.z0) / s); j++) for (let i = Math.floor((x0 - WORLD.x0) / s); i <= Math.floor((x1 - WORLD.x0) / s); i++) { const t = this.get(l, i, j, urgent); if (t) f(t, WORLD.x0 + i * s, WORLD.z0 + j * s, s); } };
    if (L !== top) each(L, t => { if (!t.ready) whole = false; });
    if (!whole || L === top) each(top, (t, x, z, s) => { if (t.ready) c.drawImage(t.canvas!, x, z, s, s); else whole = false; });
    if (L !== top) each(L, (t, x, z, s) => { if (t.ready) c.drawImage(t.canvas!, x, z, s, s); });
    return whole;
  }

  private *draw(t: Tile): Generator<void> {
    const mpp = metresPerPixel(t.L), size = TILE * mpp, x0 = WORLD.x0 + t.i * size, z0 = WORLD.z0 + t.j * size, x1 = x0 + size, z1 = z0 + size, m = this.map;
    const cv = document.createElement('canvas'); cv.width = cv.height = TILE; const c = cv.getContext('2d', { alpha: false })!;
    c.fillStyle = OFFMAP; c.fillRect(0, 0, TILE, TILE); c.setTransform(1 / mpp, 0, 0, 1 / mpp, -x0 / mpp, -z0 / mpp); c.fillStyle = LAND; c.fillRect(WORLD.x0, WORLD.z0, WORLD.size, WORLD.size); yield;
    let n = 0; const slice = (k = 40) => ++n % k === 0;
    // areas, grouped by kind in paint order
    const areas = new Map<string, Area[]>(); for (const a of m.areaGrid.query(x0, z0, x1, z1)) { const s = AREA[a.kind]; if (!s || mpp > s.max) continue; if ((a.bbox[2] - a.bbox[0]) / mpp < 1 && (a.bbox[3] - a.bbox[1]) / mpp < 1) continue; const l = areas.get(a.kind); if (l) l.push(a); else areas.set(a.kind, [a]); } yield;
    for (const [k, l] of [...areas].sort((a, b) => AREA[a[0] as Area['kind']]!.z - AREA[b[0] as Area['kind']]!.z)) { c.fillStyle = AREA[k as Area['kind']]!.c; for (const a of l) { const p = new Path2D(); for (const r of a.rings) { trace(p, r); p.closePath(); } c.fill(p, 'evenodd'); if (slice(12)) yield; } }
    c.lineJoin = c.lineCap = 'round';
    for (const l of m.lines) if (l.kind === 'stream' && !l.tunnel && l.pts.length) { const p = new Path2D(); trace(p, l.pts); c.strokeStyle = '#2f5a6b'; c.lineWidth = Math.max(4, 1.3 * mpp); c.stroke(p); } yield;
    // roads: all edges of a class in one path per width bucket, casings first
    const roads = new Map<number, RoadEdge[]>(); for (const e of m.edgeGrid.query(x0 - 12, z0 - 12, x1 + 12, z1 + 12)) { const s = ROAD[e.cls]; if (!s || mpp > s.max || e.tunnel) continue; const l = roads.get(e.cls); if (l) l.push(e); else roads.set(e.cls, [e]); } yield;
    const order = [...roads].sort((a, b) => ROAD[a[0]].z - ROAD[b[0]].z), batches: { w: number; p: Path2D; cls: number }[] = [];
    for (const [cls, l] of order) { const by = new Map<number, Path2D>(); for (const e of l) { const w = Math.max(ROAD[cls].min * mpp, Math.round(e.w)); let p = by.get(w); if (!p) by.set(w, (p = new Path2D())); trace(p, e.pts); if (slice(120)) yield; } for (const [w, p] of by) batches.push({ w, p, cls }); }
    for (const b of batches) { const s = ROAD[b.cls]; if (!s.edge || mpp > 4) continue; c.strokeStyle = s.edge; c.lineWidth = b.w + 2 * mpp; c.stroke(b.p); yield; }
    for (const b of batches) { const s = ROAD[b.cls]; c.strokeStyle = s.c; c.lineWidth = b.w; c.lineCap = s.dash ? 'butt' : 'round'; c.setLineDash(s.dash ? s.dash.map(d => d * mpp) : []); c.stroke(b.p); yield; }
    c.setLineDash([]);
    for (const l of m.lines) if (l.kind === 'rail' && l.pts.length) { const p = new Path2D(); trace(p, l.pts); c.strokeStyle = '#1a1512'; c.lineWidth = Math.max(3, 2 * mpp); c.stroke(p); c.strokeStyle = '#9a8c78'; c.lineWidth = Math.max(1.4, mpp); c.setLineDash([6 * mpp, 4 * mpp]); c.stroke(p); c.setLineDash([]); } yield;
    // buildings
    const min = BUILDING.minArea[t.L] ?? 0; let path = new Path2D(), camp = new Path2D(), k = 0;
    const flush = () => { c.fillStyle = BUILDING.other; c.fill(path, 'evenodd'); c.fillStyle = BUILDING.campus; c.fill(camp, 'evenodd'); if (mpp <= 1) { c.lineWidth = .8 * mpp; c.strokeStyle = BUILDING.edge; c.stroke(path); c.strokeStyle = BUILDING.edgeCampus; c.stroke(camp); } path = new Path2D(); camp = new Path2D(); };
    for (const b of m.buildingGrid.query(x0, z0, x1, z1) as Set<Building>) { if (b.part || b.area < min) continue; const p = b.campus ? camp : path; for (const r of b.rings) { trace(p, r); p.closePath(); } if (++k % 90 === 0) { flush(); yield; } }
    flush(); t.canvas = cv;
  }
}
