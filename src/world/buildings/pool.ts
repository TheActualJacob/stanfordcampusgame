/** Small worker pool with priorities. Falls back to the calling thread where workers do not exist (Node) or fail to start. */
import { generateChunk } from './generate';
import type { ChunkJob, ChunkMesh, Lod } from './types';

interface Task { id: number; lod: Lod; prio: number; make(): ChunkJob; done(r: ChunkMesh): void; fail(e: unknown): void }
export class Pool {
  private idle: Worker[] = []; private all: Worker[] = []; private queue: Task[] = []; private busy = new Map<number, { t: Task; w: Worker }>(); private seq = 0; private dead = false;
  constructor(count: number) { if (typeof Worker === 'undefined') return; for (let i = 0; i < count; i++) try { this.spawn(); } catch (e) { console.warn('[buildings] no worker, using main thread', e); break; } }
  get threaded() { return this.all.length > 0; } get pending() { return this.queue.length + this.busy.size; }
  private spawn() {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); this.all.push(w); this.idle.push(w);
    w.onmessage = (e: MessageEvent<{ id: number; r?: ChunkMesh; error?: string }>) => { const b = this.busy.get(e.data.id); if (!b) return; this.busy.delete(e.data.id); this.idle.push(w); if (e.data.r) b.t.done(e.data.r); else b.t.fail(e.data.error); this.pump(); };
    w.onerror = e => { console.warn('[buildings] worker failed', e.message); this.all = this.all.filter(q => q !== w); this.idle = this.idle.filter(q => q !== w); w.terminate(); for (const [id, b] of [...this.busy]) if (b.w === w) { this.busy.delete(id); this.queue.push(b.t); } this.pump(); };
  }
  /** Lower priority runs first. The job is copied out of the map only when a worker is free. */
  run(lod: Lod, prio: number, make: () => ChunkJob): Promise<ChunkMesh> | ChunkMesh { if (!this.threaded) return generateChunk(make(), lod); return new Promise((done, fail) => { this.queue.push({ id: ++this.seq, lod, prio, make, done, fail }); this.pump(); }); }
  private pump() {
    if (this.dead) return; if (!this.threaded) { const q = this.queue.splice(0); for (const t of q) try { t.done(generateChunk(t.make(), t.lod)); } catch (e) { t.fail(e); } return; }
    while (this.idle.length && this.queue.length) { let k = 0; for (let i = 1; i < this.queue.length; i++) if (this.queue[i].prio < this.queue[k].prio) k = i; const t = this.queue.splice(k, 1)[0], w = this.idle.pop()!; this.busy.set(t.id, { t, w }); w.postMessage({ id: t.id, lod: t.lod, job: t.make() }); }
  }
  dispose() { this.dead = true; for (const w of this.all) w.terminate(); this.all = []; this.idle = []; this.queue = []; this.busy.clear(); }
}
