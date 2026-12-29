/** Rendered sound buffers, made in the background and cached. */
import { SOUNDS, rateOf } from '../sfx/catalogue';
import type { JobRunner } from './jobs';

/** Rendered first: what a player hears in the first seconds. */
const FIRST = ['ui.', 'step.asphalt', 'step.concrete', 'step.grass', 'step.brick', 'car.', 'amb.', 'jump', 'land', 'crash.', 'hit.', 'horn.', 'tyre', 'star.', 'sting.', 'cash', 'siren.', 'voice.', 'bird.'];

export class Bank {
  private buffers = new Map<string, AudioBuffer>(); private asked = new Set<string>(); private last = new Map<string, number>(); private waiting = new Map<string, (() => void)[]>();
  constructor(private jobs: JobRunner) {}
  private key(id: string, v: number) { return `${id}#${v}`; }
  /** Queue everything, most likely sounds first. */
  prepareAll() { for (const id of Object.keys(SOUNDS)) { const p = FIRST.findIndex(f => id.startsWith(f)), n = SOUNDS[id].variants ?? 1; for (let v = 0; v < n; v++) this.render(id, v, (p < 0 ? 1 : 40 - p) - v * 4); } }
  private render(id: string, v: number, priority: number) {
    const k = this.key(id, v), sr = rateOf(id); if (this.asked.has(k)) return; this.asked.add(k);
    this.jobs.run({ kind: 'sound', id, variant: v, sr }, priority).then(([data]) => { const b = new AudioBuffer({ length: data.length, numberOfChannels: 1, sampleRate: sr }); b.copyToChannel(data as Float32Array<ArrayBuffer>, 0); this.buffers.set(k, b); const w = this.waiting.get(id); if (w) { this.waiting.delete(id); for (const f of w) f(); } }, e => console.warn('[audio] could not render', id, e));
  }
  /** A ready buffer, avoiding the variant played last. Null while it is still rendering (it is moved to the front of the queue). */
  get(id: string): AudioBuffer | null {
    const n = SOUNDS[id].variants ?? 1, prev = this.last.get(id) ?? -1, start = Math.floor(Math.random() * n); let fallback: AudioBuffer | null = null;
    for (let i = 0; i < n; i++) { const v = (start + i) % n, b = this.buffers.get(this.key(id, v)); if (!b) continue; if (v !== prev || n === 1) { this.last.set(id, v); return b; } fallback = b; }
    if (!fallback) { this.render(id, 0, 90); this.jobs.bump(j => j.kind === 'sound' && j.id === id); } return fallback;
  }
  whenReady(id: string, f: () => void) { const w = this.waiting.get(id); if (w) w.push(f); else this.waiting.set(id, [f]); }
  get size() { return this.buffers.size; }
}
