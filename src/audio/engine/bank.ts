/** Rendered sounds, made in the background. They are kept as 16-bit numbers, half the size of what Web Audio plays; the last ones played stay unpacked. */
import { SOUNDS, rateOf } from '../sfx/catalogue';
import type { JobRunner } from './jobs';

/** Rendered first: what a player hears in the first seconds. */
const FIRST = ['ui.', 'step.asphalt', 'step.concrete', 'step.grass', 'step.brick', 'car.', 'amb.', 'jump', 'land', 'crash.', 'hit.', 'horn.', 'tyre', 'star.', 'sting.', 'cash', 'siren.', 'voice.', 'bird.'];

/** Most bytes of unpacked sounds. Unpacking takes about a millisecond for ten seconds of sound. */
const OPEN = 10e6;
export class Bank {
  private packed = new Map<string, { data: Int16Array; scale: number; sr: number }>(); /** least recently played first */ private open = new Map<string, AudioBuffer>(); private room = 0; private asked = new Set<string>(); private last = new Map<string, number>(); private waiting = new Map<string, (() => void)[]>();
  constructor(private jobs: JobRunner) {}
  private key(id: string, v: number) { return `${id}#${v}`; }
  /** Queue everything, most likely sounds first. */
  prepareAll() { for (const id of Object.keys(SOUNDS)) { const p = FIRST.findIndex(f => id.startsWith(f)), n = SOUNDS[id].variants ?? 1; for (let v = 0; v < n; v++) this.render(id, v, (p < 0 ? 1 : 40 - p) - v * 4); } }
  private render(id: string, v: number, priority: number) {
    const k = this.key(id, v), sr = rateOf(id); if (this.asked.has(k)) return; this.asked.add(k);
    this.jobs.run({ kind: 'sound', id, variant: v, sr }, priority).then(([data]) => { let top = 1e-6; for (let i = 0; i < data.length; i++) { const a = Math.abs(data[i]); if (a > top) top = a; } const q = new Int16Array(data.length), m = 32767 / top; for (let i = 0; i < q.length; i++) q[i] = Math.round(data[i] * m); this.packed.set(k, { data: q, scale: 1 / m, sr }); const w = this.waiting.get(id); if (w) { this.waiting.delete(id); for (const f of w) f(); } }, e => console.warn('[audio] could not render', id, e));
  }
  private unpack(k: string): AudioBuffer {
    let b = this.open.get(k); if (b) { this.open.delete(k); this.open.set(k, b); return b; } const { data, scale, sr } = this.packed.get(k)!; b = new AudioBuffer({ length: data.length, numberOfChannels: 1, sampleRate: sr }); const f = new Float32Array(data.length); for (let i = 0; i < f.length; i++) f[i] = data[i] * scale; b.copyToChannel(f, 0);
    this.open.set(k, b); this.room += f.byteLength; for (const [old, o] of this.open) { if (this.room <= OPEN || old === k) break; this.open.delete(old); this.room -= o.length * 4; /* a sound that is playing keeps its buffer itself */ } return b;
  }
  /** A ready buffer, avoiding the variant played last. Null while it is still rendering (it is moved to the front of the queue). */
  get(id: string): AudioBuffer | null {
    const n = SOUNDS[id].variants ?? 1, prev = this.last.get(id) ?? -1, start = Math.floor(Math.random() * n); let fallback = '';
    for (let i = 0; i < n; i++) { const v = (start + i) % n, k = this.key(id, v); if (!this.packed.has(k)) continue; if (v !== prev || n === 1) { this.last.set(id, v); return this.unpack(k); } fallback = k; }
    if (!fallback) { this.render(id, 0, 90); this.jobs.bump(j => j.kind === 'sound' && j.id === id); return null; } return this.unpack(fallback);
  }
  whenReady(id: string, f: () => void) { const w = this.waiting.get(id); if (w) w.push(f); else this.waiting.set(id, [f]); }
  get size() { return this.packed.size; }
}
