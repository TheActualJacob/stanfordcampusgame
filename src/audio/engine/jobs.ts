/** Everything expensive the audio system computes, as plain data in and out, so it runs in a worker, on the main thread or in Node. */
import { SOUNDS } from '../sfx/catalogue';
import { produce, type SongJob } from '../radio/produce';
import type { CompiledSong } from '../radio/synth/deck';
import { renderKit } from '../radio/synth/kits';
import { impulse, type PlaceKind } from './impulse';

type BufferJob = { kind: 'sound'; id: string; variant: number; sr: number } | { kind: 'impulse'; place: PlaceKind; sr: number } | { kind: 'kit'; name: string; sr: number };
export type Job = BufferJob | SongJob;
export type JobResult = Float32Array[] | CompiledSong;

export function runJob(j: Job): JobResult {
  switch (j.kind) {
    case 'sound': return [SOUNDS[j.id].recipe(j.sr, j.variant)];
    case 'impulse': return impulse(j.place, j.sr);
    case 'kit': return renderKit(j.name, j.sr);
    case 'song': return produce(j);
  }
}
export const transferables = (r: JobResult): Transferable[] => (Array.isArray(r) ? r : [r.events]).map(b => b.buffer as ArrayBuffer);

interface Pending { job: Job; done(r: JobResult): void; fail(e: unknown): void; priority: number }
/** A worker without work for this long is stopped; the next job starts a new one. */
const REST = 8000;
/** Priority queue in front of one worker, with a main-thread fallback that works in small idle slices. */
export class JobRunner {
  private queue: Pending[] = []; private active: Pending | null = null; private worker: Worker | null = null; private n = 0; private broken = false; private waitingIdle = false; private rest: ReturnType<typeof setTimeout> | undefined;
  constructor(private makeWorker: (() => Worker) | null) { this.start(); }
  private start() {
    if (!this.makeWorker) { this.broken = true; return; }
    try {
      const w = (this.worker = this.makeWorker());
      w.onmessage = e => { const { n, result, error } = e.data as { n: number; result?: JobResult; error?: string }; const a = this.active; if (!a || n !== this.n) return; this.active = null; if (result) a.done(result); else a.fail(error); this.pump(); };
      w.onerror = e => { e.preventDefault?.(); this.giveUp(); };
    } catch { this.broken = true; }
  }
  private giveUp() { this.broken = true; this.worker?.terminate(); this.worker = null; if (this.active) { this.queue.unshift(this.active); this.active = null; } this.pump(); }
  run(job: SongJob, priority?: number): Promise<CompiledSong>;
  run(job: BufferJob, priority?: number): Promise<Float32Array[]>;
  run(job: Job, priority = 0): Promise<any> { return new Promise((done, fail) => { this.queue.push({ job, done, fail, priority }); this.pump(); }); }
  /** Move a queued sound to the front (something wants to play it now). */
  bump(match: (j: Job) => boolean) { for (const q of this.queue) if (match(q.job)) q.priority = 100; }
  get pending() { return this.queue.length + (this.active ? 1 : 0); }
  private next(): Pending | null { let b = -1; for (let i = 0; i < this.queue.length; i++) if (b < 0 || this.queue[i].priority > this.queue[b].priority) b = i; return b < 0 ? null : this.queue.splice(b, 1)[0]; }
  private pump() {
    if (this.active) return; clearTimeout(this.rest);
    if (!this.worker && !this.broken && this.queue.length) this.start();
    if (this.worker && !this.broken) { const q = this.next(); if (!q) { this.rest = setTimeout(() => { if (!this.active) { this.worker?.terminate(); this.worker = null; } }, REST); (this.rest as { unref?: () => void }).unref?.(); return; } this.active = q; this.worker.postMessage({ n: ++this.n, job: q.job }); return; }
    if (this.waitingIdle || !this.queue.length) return; this.waitingIdle = true;
    const slice = () => { this.waitingIdle = false; const q = this.next(); if (q) { try { q.done(runJob(q.job)); } catch (e) { q.fail(e); } } this.pump(); };
    const idle = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback; if (idle) idle(slice, { timeout: 200 }); else setTimeout(slice, 8);
  }
}
