/** Namespaced persistent storage (localStorage). Each system owns its own keys. */
export class Save {
  private d: Record<string, unknown> = {}; private t: ReturnType<typeof setTimeout> | null = null;
  constructor(private ns = 'farmrun.v1') { try { this.d = JSON.parse(localStorage.getItem(ns) || '{}'); } catch { /* fresh */ } addEventListener('pagehide', () => this.flush()); }
  get<T>(k: string, def: T): T { return (this.d[k] as T) ?? def; }
  set(k: string, v: unknown) { this.d[k] = v; if (!this.t) this.t = setTimeout(() => this.flush(), 400); }
  flush() { if (this.t) clearTimeout(this.t); this.t = null; try { localStorage.setItem(this.ns, JSON.stringify(this.d)); } catch { /* private mode */ } }
  clear(keep: string[] = ['settings']) { this.d = Object.fromEntries(Object.entries(this.d).filter(([k]) => keep.includes(k))); this.flush(); }
}
export const DEFAULT_SETTINGS = { quality: 'high' as const, shadows: true, volume: { master: .8, sfx: 1, music: .7, voice: 1 }, mouseSensitivity: 1, invertY: false, fov: 62, metric: false, showFps: false, name: '' };
