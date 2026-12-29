import type { ChunkBounds, ChunkGeometry, GroundSource, Lod } from './gen/chunk';
import { generateChunk } from './gen/chunk';
import type { Reply, Request } from './worker';

interface Job { bounds: ChunkBounds; lod: Lod; resolve(g: ChunkGeometry): void; reject(e: Error): void; worker: number }

/** Hands chunks to a few workers. Without workers (Node, or if they fail to start) it generates on the calling thread. */
export class GroundPool {
  private workers: Worker[] = []; private load: number[] = []; private jobs = new Map<number, Job>(); private next = 1; private dead = 0;
  constructor(base: string, private local: () => GroundSource, size = Math.max(1, Math.min(3, (globalThis.navigator?.hardwareConcurrency ?? 4) - 2))) {
    if (typeof Worker === 'undefined' || typeof document === 'undefined') return;
    for (let i = 0; i < size; i++) try {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); w.onmessage = (e: MessageEvent<Reply>) => this.receive(i, e.data); w.onerror = e => { e.preventDefault?.(); this.drop(i, e.message); };
      w.postMessage({ type: 'init', base } satisfies Request); this.workers[i] = w; this.load[i] = 0;
    } catch (e) { console.warn('[ground] worker unavailable', e); }
  }
  /** Chunks worth requesting at once. */
  get width() { return Math.max(1, (this.workers.length - this.dead) * 2); }
  get threaded() { return this.workers.length > this.dead; }

  generate(bounds: ChunkBounds, lod: Lod): Promise<ChunkGeometry> | ChunkGeometry {
    if (!this.threaded) return generateChunk(this.local(), bounds, lod);
    return new Promise((resolve, reject) => { const id = this.next++; this.jobs.set(id, { bounds, lod, resolve, reject, worker: -1 }); this.send(id); });
  }
  private send(id: number) {
    const job = this.jobs.get(id)!; let best = -1; for (let i = 0; i < this.workers.length; i++) if (this.workers[i] && this.load[i] < (best < 0 ? Infinity : this.load[best])) best = i;
    if (best < 0) { this.jobs.delete(id); try { job.resolve(generateChunk(this.local(), job.bounds, job.lod)); } catch (e) { job.reject(e as Error); } return; }
    job.worker = best; this.load[best]++; this.workers[best].postMessage({ type: 'chunk', id, bounds: job.bounds, lod: job.lod } satisfies Request);
  }
  private receive(i: number, m: Reply) {
    if (m.type === 'ready') return; if (m.type === 'failed') { this.drop(i, m.error); return; }
    const job = this.jobs.get(m.id); this.jobs.delete(m.id); this.load[i]--; if (!job) return; if (m.type === 'chunk') job.resolve(m.geometry); else job.reject(new Error(m.error));
  }
  /** A worker died: stop using it and redo its jobs elsewhere. */
  private drop(i: number, why: string) {
    if (!this.workers[i]) return; console.warn('[ground] worker stopped:', why); this.workers[i].terminate(); delete this.workers[i]; this.load[i] = Infinity; this.dead++;
    for (const [id, j] of [...this.jobs]) if (j.worker === i) this.send(id);
  }
  dispose() { for (const w of this.workers) w?.terminate(); this.workers.length = 0; }
}
