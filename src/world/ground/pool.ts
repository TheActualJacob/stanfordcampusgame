import { generateChunk, plainChunk, type ChunkBounds, type ChunkGeometry, type GroundSource, type Lod } from './gen/chunk';
import type { SlimMap } from './gen/slim';
import type { Reply, Request } from './worker';

interface Job { bounds: ChunkBounds; lod: Lod; resolve(g: ChunkGeometry): void; worker: number; tries: number }
interface Hand { w: Worker; load: number; /** when it last took or finished something */ at: number }

/** Two are enough: a chunk takes about 50 ms, and each worker holds the street network of the whole map. One where memory or cores are scarce. */
const hands = () => { const n = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined; return (n?.hardwareConcurrency ?? 4) <= 4 || (n?.deviceMemory ?? 8) <= 4 || (n?.maxTouchPoints ?? 0) > 0 ? 1 : 2; };
/** Nothing to do for this long: all but one worker go. One keeps up with driving. */
const IDLE = 12_000;
/** And after this long the last one goes too: it holds the street network once more, 70 to 100 MB in Safari. A new one is ready in under half a second, long before the car reaches the next chunk. */
const REST = 25_000;
/** A worker silent for this long with work to do is given up. */
const STUCK = 30_000;

/**
 * Hands chunks to the workers. Without workers (Node, or if they fail to start) it generates on the calling thread.
 * A chunk always arrives: one that fails is tried again, by another worker if there is one, then on this thread, and as a last resort comes as bare terrain.
 */
export class GroundPool {
  private hands: (Hand | null)[] = []; private jobs = new Map<number, Job>(); private next = 1; private timer: ReturnType<typeof setInterval> | undefined;
  /** what a new worker is given */ private map: SlimMap | null = null; private resting = false;
  /** `slim` is asked for once, when there are workers. */
  constructor(slim: () => SlimMap, private local: () => GroundSource, size = hands()) {
    if (typeof Worker === 'undefined' || typeof document === 'undefined') return;
    this.map = slim(); for (let i = 0; i < size; i++) this.hire(i); if (!this.alive) { this.map = null; return; }
    this.timer = setInterval(() => this.watch(), 3000);
  }
  /** Chunks worth requesting at once. */
  get width() { return Math.max(1, this.alive * 2); }
  private get alive() { let n = 0; for (const h of this.hands) if (h) n++; return n; }

  private hire(i: number) {
    try {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); w.onmessage = (e: MessageEvent<Reply>) => { if (this.hands[i]?.w === w) this.receive(i, e.data); }; w.onerror = e => { e.preventDefault?.(); if (this.hands[i]?.w === w) this.drop(i, e.message || 'could not start'); }; this.hands[i] = { w, load: 0, at: performance.now() };
      w.postMessage({ type: 'init', map: this.map! } satisfies Request); // copied, because the next one needs it too
    } catch (e) { console.warn('[ground] worker unavailable', e); }
  }
  generate(bounds: ChunkBounds, lod: Lod): Promise<ChunkGeometry> | ChunkGeometry {
    if (this.resting) { this.resting = false; this.hire(0); }
    if (!this.alive) return this.here(bounds, lod);
    return new Promise(resolve => { const id = this.next++; this.jobs.set(id, { bounds, lod, resolve, worker: -1, tries: 0 }); this.send(id); });
  }
  private here(b: ChunkBounds, lod: Lod): ChunkGeometry { try { return generateChunk(this.local(), b, lod); } catch (e) { console.error('[ground] chunk', b.x0, b.z0, 'failed, using bare terrain:', e); return plainChunk(this.local().map, b, lod); } }
  private send(id: number, not = -1) {
    const job = this.jobs.get(id)!; let best = -1; this.hands.forEach((h, i) => { if (h && (i !== not || this.alive === 1) && (best < 0 || h.load < this.hands[best]!.load)) best = i; });
    if (best < 0 || job.tries > 1) { this.jobs.delete(id); job.resolve(this.here(job.bounds, job.lod)); return; }
    const h = this.hands[best]!; if (!h.load) h.at = performance.now(); job.worker = best; h.load++; h.w.postMessage({ type: 'chunk', id, bounds: job.bounds, lod: job.lod } satisfies Request);
  }
  private receive(i: number, m: Reply) {
    const h = this.hands[i], job = this.jobs.get(m.id); if (h) { h.load--; h.at = performance.now(); } if (!job || job.worker !== i) return;
    if (m.type === 'chunk') { this.jobs.delete(m.id); job.resolve(m.geometry); } else { job.tries++; console.warn('[ground] chunk', job.bounds.x0, job.bounds.z0, 'failed, trying again:', m.error); this.send(m.id, i); }
  }
  private watch() {
    const now = performance.now(); this.hands.forEach((h, i) => { if (h?.load && now - h.at > STUCK) this.drop(i, 'no answer'); });
    if (this.alive > 1 && this.hands.every(h => !h || (!h.load && now - h.at > IDLE))) for (let i = this.hands.length - 1; i >= 0 && this.alive > 1; i--) { this.hands[i]?.w.terminate(); this.hands[i] = null; }
    if (this.alive === 1 && this.hands.every(h => !h || (!h.load && now - h.at > REST))) { this.hands.forEach(h => h?.w.terminate()); this.hands = [null]; this.resting = true; }
  }
  /** A worker died: stop using it and redo its jobs elsewhere. */
  private drop(i: number, why: string) { const h = this.hands[i]; if (!h) return; console.warn('[ground] worker stopped:', why); h.w.terminate(); this.hands[i] = null; for (const [id, j] of [...this.jobs]) if (j.worker === i) this.send(id); }
  dispose() { clearInterval(this.timer); for (const h of this.hands) h?.w.terminate(); this.hands.length = 0; }
}

