/** Owns the AudioContext: created on the first user gesture (autoplay rules), suspended while the tab is hidden. */
type Ctor = new (o?: AudioContextOptions) => AudioContext;
const ctor = (): Ctor | null => { const w = globalThis as { AudioContext?: Ctor; webkitAudioContext?: Ctor }; return w.AudioContext ?? w.webkitAudioContext ?? null; };
export const audioSupported = () => ctor() !== null && typeof AudioBuffer !== 'undefined' && typeof document !== 'undefined';
const GESTURES = ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'] as const;

export class ContextOwner {
  ctx: AudioContext | null = null; private off: (() => void)[] = []; private failed = false; private hiddenTimer: ReturnType<typeof setTimeout> | null = null;
  constructor(private onCreate: (ctx: AudioContext) => void) {
    if (!audioSupported()) return;
    const go = () => this.unlock(); for (const k of GESTURES) { addEventListener(k, go, { capture: true, passive: true }); this.off.push(() => removeEventListener(k, go, { capture: true })); }
    const vis = () => { const c = this.ctx; if (!c) return; if (this.hiddenTimer) clearTimeout(this.hiddenTimer); if (document.hidden) this.hiddenTimer = setTimeout(() => { if (document.hidden) void c.suspend().catch(() => {}); }, 400); else void c.resume().catch(() => {}); };
    document.addEventListener('visibilitychange', vis); this.off.push(() => document.removeEventListener('visibilitychange', vis));
    if ((navigator as { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive) this.unlock();
  }
  /** Safe to call any time; only has an effect once the browser allows sound. */
  unlock() {
    const C = ctor(); if (!C || this.failed || !audioSupported()) return;
    if (!this.ctx) { try { this.ctx = new C({ latencyHint: 'balanced' }); this.onCreate(this.ctx); } catch (e) { this.failed = true; console.warn('[audio] disabled:', e); return; } }
    if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume().catch(() => {}); // iOS also reports 'interrupted'
  }
  dispose() { for (const f of this.off) f(); this.off = []; void this.ctx?.close().catch(() => {}); this.ctx = null; }
}
