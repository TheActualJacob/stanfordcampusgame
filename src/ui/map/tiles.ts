import { WORLD, type MapData } from '../../core/mapdata';
import type { Drafter } from './drafter';
import { LEVELS, metresPerPixel, paintTile, TILE } from './paint';
export { LEVELS, metresPerPixel, TILE };
/**
 * Cached map tiles. The worker draws them; a finished one is let in at most once per frame, because its first use uploads a megabyte.
 * Without a worker they are drawn here in small slices, so no frame ever pays for a whole tile.
 */
/** Level whose pixels are closest to (and not much coarser than) the wanted resolution. */
export const levelFor = (pxPerMetre: number) => Math.max(0, Math.min(LEVELS - 1, Math.floor(Math.log2(1 / Math.max(1e-6, pxPerMetre) / .5) + .35)));
export interface Tile { L: number; i: number; j: number; image: HTMLCanvasElement | ImageBitmap | null; ready: boolean; used: number; job: Generator<void> | null; /** with the worker */ away: boolean }

export class TileCache {
  private tiles = new Map<number, Tile>(); private queue: Tile[] = []; private tick = 0; /** Increases when a tile finishes. */ version = 0; private done: { t: Tile; image: ImageBitmap }[] = []; private out = 0;
  constructor(private map: MapData, private drafter: Drafter | null = null, private cap = 28) {}
  private key(L: number, i: number, j: number) { return L * 1e6 + (i + 50) * 1000 + (j + 50); }
  static count(L: number) { return Math.ceil(WORLD.size / (TILE * metresPerPixel(L))); }

  get(L: number, i: number, j: number, urgent = false): Tile | null {
    const n = TileCache.count(L); if (i < 0 || j < 0 || i >= n || j >= n) return null;
    const k = this.key(L, i, j); let t = this.tiles.get(k);
    if (!t) { t = { L, i, j, image: null, ready: false, used: ++this.tick /* or it would be the first one to be thrown out, and asked for again in every frame */, job: null, away: false }; this.tiles.set(k, t); this.queue.push(t); this.evict(); }
    t.used = ++this.tick; if (urgent && !t.ready && !t.away /* the worker has it already */ && this.queue[0] !== t && !this.queue[0]?.job) { this.queue = this.queue.filter(q => q !== t); this.queue.unshift(t); }
    return t;
  }
  private drop(t: Tile) { t.job = null; if (t.image && 'close' in t.image) t.image.close(); else if (t.image) t.image.width = 0; t.image = null; }
  private evict(to = this.cap) {
    if (this.tiles.size <= to) return;
    const old = [...this.tiles].filter(([, t]) => t.L < LEVELS - 1).sort((a, b) => a[1].used - b[1].used).slice(0, this.tiles.size - to);
    for (const [k, t] of old) { this.tiles.delete(k); this.queue = this.queue.filter(q => q !== t); this.drop(t); }
  }
  /** A tile takes a megabyte. The full map needs many at once, the small one about ten. */
  grow() { this.cap = 72; }
  /** Gives back the memory of tiles only the full map needed. */
  trim() { this.cap = 28; this.evict(); }
  private wanted(t: Tile) { return this.tiles.get(this.key(t.L, t.i, t.j)) === t; }
  get busy() { return this.queue.length > 0 || this.out > 0 || this.done.length > 0; }
  /** Asks for the tiles of a rectangle ahead of time. */
  want(L: number, x0: number, z0: number, x1: number, z1: number) { const s = TILE * metresPerPixel(L); for (let j = Math.floor((z0 - WORLD.z0) / s); j <= Math.floor((z1 - WORLD.z0) / s); j++) for (let i = Math.floor((x0 - WORLD.x0) / s); i <= Math.floor((x1 - WORLD.x0) / s); i++) this.get(L, i, j); }
  /** Once per frame: lets a finished tile in and sends the next ones off. Without a worker, draws for up to `ms`. */
  work(ms: number) {
    const f = this.done.shift(); if (f) { f.t.away = false; if (this.wanted(f.t)) { f.t.image = f.image; f.t.ready = true; this.version++; } else f.image.close(); }
    if (this.drafter?.alive) { while (this.out < 2 && this.queue.length) { const t = this.queue.shift()!; t.away = true; this.out++; void this.drafter.tile(t.L, t.i, t.j).then(image => { this.out--; if (image) { if (this.wanted(t) && !t.ready) this.done.push({ t, image }); else image.close(); /* thrown out meanwhile; a list of these once grew by a megabyte per frame */ } else { t.away = false; this.queue.push(t); } }); } return; }
    const end = performance.now() + ms;
    while (this.queue.length) {
      const t = this.queue[0]; if (!t.job) { const cv = document.createElement('canvas'); cv.width = cv.height = TILE; t.image = cv; t.job = paintTile(cv.getContext('2d', { alpha: false })!, this.map, t.L, t.i, t.j); }
      for (;;) { if (t.job.next().done) { t.ready = true; t.job = null; this.queue.shift(); this.version++; break; } if (performance.now() >= end) return; }
      if (performance.now() >= end) return;
    }
  }
  /** Draws every tile covering a world rectangle into a context whose transform maps world metres to pixels. Missing tiles show the coarsest level. */
  paint(c: CanvasRenderingContext2D, L: number, x0: number, z0: number, x1: number, z1: number, urgent = false): boolean {
    const top = LEVELS - 1; let whole = true;
    const each = (l: number, f: (t: Tile, x: number, z: number, s: number) => void) => { const s = TILE * metresPerPixel(l); for (let j = Math.floor((z0 - WORLD.z0) / s); j <= Math.floor((z1 - WORLD.z0) / s); j++) for (let i = Math.floor((x0 - WORLD.x0) / s); i <= Math.floor((x1 - WORLD.x0) / s); i++) { const t = this.get(l, i, j, urgent); if (t) f(t, WORLD.x0 + i * s, WORLD.z0 + j * s, s); } };
    if (L !== top) each(L, t => { if (!t.ready) whole = false; });
    if (!whole || L === top) each(top, (t, x, z, s) => { if (t.ready) c.drawImage(t.image!, x, z, s, s); else whole = false; });
    if (L !== top) each(L, (t, x, z, s) => { if (t.ready) c.drawImage(t.image!, x, z, s, s); });
    return whole;
  }
}
