import { WORLD, CHUNKS } from './mapdata';
export interface Chunk { cx: number; cz: number; /** world bounds */ x0: number; z0: number; x1: number; z1: number; key: number }
export const chunkAt = (cx: number, cz: number): Chunk => ({ cx, cz, x0: WORLD.x0 + cx * WORLD.chunk, z0: WORLD.z0 + cz * WORLD.chunk, x1: WORLD.x0 + (cx + 1) * WORLD.chunk, z1: WORLD.z0 + (cz + 1) * WORLD.chunk, key: cz * CHUNKS + cx });
const distTo = (c: Chunk, x: number, z: number) => Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1));
/**
 * Loads chunks within `radius` of the focus, nearest first, at most `concurrency` in flight and one finish per frame;
 * unloads beyond radius + margin. `load` may be sync or async (worker). Each system runs its own streamer(s), e.g. near detail + far LOD.
 */
export class ChunkStreamer<T> {
  readonly loaded = new Map<number, { c: Chunk; v: T }>(); private pending = new Set<number>(); private all: Chunk[] = [];
  constructor(private o: { radius: number; margin?: number; concurrency?: number; load(c: Chunk): Promise<T> | T; unload(v: T, c: Chunk): void }) { for (let z = 0; z < CHUNKS; z++) for (let x = 0; x < CHUNKS; x++) this.all.push(chunkAt(x, z)); }
  get radius() { return this.o.radius; } set radius(r: number) { this.o.radius = r; }
  update(x: number, z: number) {
    const R = this.o.radius, M = R + (this.o.margin ?? 48); for (const [k, e] of this.loaded) if (distTo(e.c, x, z) > M) { this.loaded.delete(k); this.o.unload(e.v, e.c); }
    if (this.pending.size >= (this.o.concurrency ?? 2)) return; let best: Chunk | null = null, bd = R; for (const c of this.all) { if (this.loaded.has(c.key) || this.pending.has(c.key)) continue; const d = distTo(c, x, z) + Math.hypot((c.x0 + c.x1) / 2 - x, (c.z0 + c.z1) / 2 - z) * 1e-3; if (d < bd) { bd = d; best = c; } } if (!best) return;
    const c = best; this.pending.add(c.key); const done = (v: T) => { this.pending.delete(c.key); this.loaded.set(c.key, { c, v }); }; try { const r = this.o.load(c); r instanceof Promise ? r.then(done, e => { this.pending.delete(c.key); console.error('chunk', c.cx, c.cz, e); }) : done(r); } catch (e) { this.pending.delete(c.key); console.error('chunk', c.cx, c.cz, e); }
  }
  ready(x: number, z: number, r = 0) { const m = Math.min(r, this.o.radius - 1); for (const c of this.all) if (distTo(c, x, z) <= m && !this.loaded.has(c.key)) return false; return true; }
}
