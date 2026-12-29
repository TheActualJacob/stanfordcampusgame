/**
 * The heart of the mission engine: an async function that can be stopped at any await.
 * Steps are promises resolved from update(), so scripts read top to bottom. Halting rejects every pending step at once,
 * and everything registered with own() is undone exactly once, whichever way the script ends.
 */
export class Halt extends Error { constructor(readonly outcome: 'fail' | 'abort', readonly reason: string) { super(reason); this.name = 'Halt'; } }
interface Wait { test(dt: number): unknown; resolve(): void; reject(e: unknown): void }
export type GuardKind = 'timer' | 'wreck' | 'lost' | 'spotted' | 'cargo' | 'dead' | 'caught' | 'left' | 'ward' | 'custom';
export interface Guard { kind: GuardKind; reason: string; test(dt: number): boolean; /** What the guard watches, for tests and debugging. */ ref?: any }

export class Script {
  /** Seconds of active play in this script (cutscenes excluded by the subclass). */ time = 0;
  halted: Halt | null = null; closed = false;
  /** Told once, synchronously, when the script is halted. */ onHalt: ((h: Halt) => void) | null = null;
  readonly guards = new Set<Guard>();
  private waits = new Set<Wait>(); private ticks = new Set<(dt: number) => void>(); private disposers = new Set<() => void>();

  get live() { return !this.halted && !this.closed; }
  /** Throws if the script is over, so nothing can be spawned by a script that already ended. */
  check() { if (this.halted) throw this.halted; if (this.closed) throw new Halt('abort', 'Script is over'); }

  /** Resolve on the first frame `test` is truthy. */
  until(test: (dt: number) => unknown): Promise<void> {
    const p = new Promise<void>((resolve, reject) => { if (this.halted) return reject(this.halted); if (this.closed) return reject(new Halt('abort', 'Script is over')); this.waits.add({ test, resolve, reject }); });
    p.catch(() => {}); return p; // a halted sibling step must not become an unhandled rejection
  }
  wait(seconds: number): Promise<void> { let t = seconds; return this.until(dt => (t -= dt) <= 0); }
  /** Await something that is not a step (UI, boarding) and still stop with the script. */
  ext<T>(work: Promise<T>): Promise<T> {
    const p = new Promise<T>((resolve, reject) => {
      if (!this.live) return reject(this.halted ?? new Halt('abort', 'Script is over'));
      const w: Wait = { test: () => false, resolve() {}, reject }; this.waits.add(w);
      work.then(v => { if (this.waits.delete(w)) resolve(v); }, e => { if (this.waits.delete(w)) reject(e); });
    });
    p.catch(() => {}); return p;
  }
  /** Fails the script as soon as test() is true. Returns a remover. */
  guard(kind: GuardKind, reason: string, test: (dt: number) => boolean, ref?: any): () => void { this.check(); const q: Guard = { kind, reason, test, ref }; this.guards.add(q); return () => { this.guards.delete(q); }; }
  /** Run every frame until removed. */
  every(fn: (dt: number) => void): () => void { this.check(); this.ticks.add(fn); return () => { this.ticks.delete(fn); }; }
  /** Register an undo. The returned function runs it early. */
  own(undo: () => void): () => void { this.check(); let ran = false; const f = () => { if (ran) return; ran = true; this.disposers.delete(f); undo(); }; this.disposers.add(f); return f; }

  fail(reason: string): never { this.halt(new Halt('fail', reason)); throw this.halted!; }
  halt(h: Halt) { if (!this.live) return; this.halted = h; const w = [...this.waits]; this.waits.clear(); this.guards.clear(); this.ticks.clear(); for (const q of w) q.reject(h); this.onHalt?.(h); }

  /** Drop guards, per-frame work and screen furniture between stages, so every stage stands on its own and can be retried. */
  nextStage() { this.guards.clear(); this.ticks.clear(); this.undo(); }
  private undo() { for (const f of [...this.disposers].reverse()) try { f(); } catch (e) { console.error('[mission cleanup]', e); } }

  update(dt: number) {
    if (!this.live) return; this.time += dt;
    try {
      for (const f of [...this.ticks]) { if (!this.live) return; if (this.ticks.has(f)) f(dt); }
      for (const q of [...this.guards]) { if (!this.live) return; if (this.guards.has(q) && q.test(dt)) return this.halt(new Halt('fail', q.reason)); }
      for (const w of [...this.waits]) { if (!this.live) return; if (this.waits.has(w) && w.test(dt)) { this.waits.delete(w); w.resolve(); } }
    } catch (e) { if (e instanceof Halt) return; console.error('[mission script]', e); this.halt(new Halt('fail', 'Something went wrong. It was not you.')); }
  }
  /** Undo everything. Safe to call twice. */
  close() { if (this.closed) return; if (this.live) { this.closed = true; const h = new Halt('abort', 'Script is over'), w = [...this.waits]; this.waits.clear(); for (const q of w) q.reject(h); } this.closed = true; this.guards.clear(); this.ticks.clear(); this.undo(); }
}
