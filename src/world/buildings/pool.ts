/** Small worker pool with priorities. Falls back to the calling thread where workers do not exist (Node) or fail to start. */
import { generateChunk } from './generate';
import type { ChunkJob, ChunkMesh, Lod } from './types';

interface Task { id: number; lod: Lod; prio: number; make(): ChunkJob; done(r: ChunkMesh): void; fail(e: unknown): void }
/** A worker with nothing to do for this long is stopped. It holds no state, but in Safari about 75 MB of leftovers from finished chunks; a new one is ready in a few hundredths of a second. */
const IDLE = 4000;
export class Pool {
  private idle: Worker[] = []; private all: Worker[] = []; private queue: Task[] = []; private busy = new Map<number, { t: Task; w: Worker }>(); private seq = 0; private dead = false; private broken = typeof Worker === 'undefined'; private last = 0; private timer: ReturnType<typeof setTimeout> | undefined;
  /** At most `count` workers at a time, started when there is work for them. */
  constructor(private count: number) { if (count < 1) this.broken = true; }
  get threaded() { return !this.broken; } get pending() { return this.queue.length + this.busy.size; }
  private spawn() {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); this.all.push(w); this.idle.push(w);
    w.onmessage = (e: MessageEvent<{ id: number; r?: ChunkMesh; error?: string }>) => { const b = this.busy.get(e.data.id); if (!b) return; this.busy.delete(e.data.id); this.idle.push(w); this.last = performance.now(); if (e.data.r) b.t.done(e.data.r); else b.t.fail(e.data.error); this.pump(); };
    w.onerror = e => { console.warn('[buildings] worker failed', e.message); this.all = this.all.filter(q => q !== w); this.idle = this.idle.filter(q => q !== w); w.terminate(); if (!this.all.length) this.broken = true; for (const [id, b] of [...this.busy]) if (b.w === w) { this.busy.delete(id); this.queue.push(b.t); } this.pump(); };
  }
  /** Lower priority runs first. The job is copied out of the map only when a worker is free. */
  run(lod: Lod, prio: number, make: () => ChunkJob): Promise<ChunkMesh> | ChunkMesh { if (!this.threaded) return generateChunk(make(), lod); return new Promise((done, fail) => { this.queue.push({ id: ++this.seq, lod, prio, make, done, fail }); this.pump(); }); }
  private pump() {
    if (this.dead) return; while (!this.broken && this.all.length < this.count && this.queue.length > this.idle.length) try { this.spawn(); } catch (e) { console.warn('[buildings] no worker, using main thread', e); if (!this.all.length) this.broken = true; break; }
    if (this.broken) { const q = this.queue.splice(0); for (const t of q) try { t.done(generateChunk(t.make(), t.lod)); } catch (e) { t.fail(e); } return; }
    while (this.idle.length && this.queue.length) { let k = 0; for (let i = 1; i < this.queue.length; i++) if (this.queue[i].prio < this.queue[k].prio) k = i; const t = this.queue.splice(k, 1)[0], w = this.idle.pop()!; this.busy.set(t.id, { t, w }); w.postMessage({ id: t.id, lod: t.lod, job: t.make() }); }
    if (this.idle.length) this.rest();
  }
  /** The most recently used worker is taken first, so the others get to rest while driving. */
  private rest() { this.timer ??= setTimeout(() => { this.timer = undefined; if (this.dead || !this.idle.length) return; if (this.busy.size || this.queue.length || performance.now() - this.last < IDLE - 100) { if (this.idle.length > 1) this.stop(1); this.rest(); } else this.stop(0); }, IDLE); }
  private stop(keep: number) { for (const w of this.idle.splice(0, this.idle.length - keep)) { w.terminate(); this.all = this.all.filter(q => q !== w); } }
  dispose() { this.dead = true; clearTimeout(this.timer); for (const w of this.all) w.terminate(); this.all = []; this.idle = []; this.queue = []; this.busy.clear(); }
}
