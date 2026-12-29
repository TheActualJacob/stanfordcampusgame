import type { MapData } from '../../core/mapdata';
import { packMap, type PackedMap } from './pack';
import type { Answer, Ask } from './raster.worker';
type P2 = { x: number; z: number };
/** The page's side of the map worker. When workers cannot draw here, or this one fails, `alive` is false and callers do the work themselves. */
export class Drafter {
  alive = false; ready = false; private w: Worker | null = null; private map: PackedMap | null = null; private rest: ReturnType<typeof setTimeout> | undefined; private ids = 1; private waiting = new Map<number, (a: Answer | null) => void>();
  constructor(map: MapData) {
    try {
      if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || !OffscreenCanvas.prototype.getContext || !OffscreenCanvas.prototype.transferToImageBitmap) return;
      this.map = packMap(map); this.start();
    } catch (e) { this.fail(String(e)); }
  }
  private start() { const w = (this.w = new Worker(new URL('./raster.worker.ts', import.meta.url), { type: 'module' })); this.alive = true; w.onmessage = (e: MessageEvent<Answer>) => { if (this.w === w) this.receive(e.data); }; w.onerror = e => { e.preventDefault?.(); if (this.w === w) this.fail(e.message || 'could not start'); }; this.send({ type: 'map', map: this.map! }); this.doze(); }
  /** With nothing to draw for ten seconds the worker goes, and with it another copy of the map (70 MB in Safari). The next question starts a new one. */
  private doze() { clearTimeout(this.rest); this.rest = setTimeout(() => { if (this.waiting.size || !this.ready) return this.doze(); this.w?.terminate(); this.w = null; }, 10_000); }
  private send(m: Ask, t: Transferable[] = []) { this.w?.postMessage(m, t); }
  private receive(a: Answer) { if (a.type === 'ready') { this.ready = true; return; } if (a.type === 'error') { this.fail(a.error); return; } const f = this.waiting.get(a.id); this.waiting.delete(a.id); f?.(a); }
  /** Everything still waiting is answered with null, and nobody asks again. */
  private fail(why: string) { if (this.alive) console.warn('[ui] map worker is off:', why); this.alive = this.ready = false; clearTimeout(this.rest); this.w?.terminate(); this.w = null; const all = [...this.waiting.values()]; this.waiting.clear(); for (const f of all) f(null); }
  private ask(make: (id: number) => Ask): Promise<Answer | null> { if (!this.alive) return Promise.resolve(null); return new Promise(res => { const id = this.ids++; this.waiting.set(id, res); try { if (!this.w) this.start(); else this.doze(); this.send(make(id)); } catch (e) { this.fail(String(e)); } }); }
  async tile(L: number, i: number, j: number): Promise<ImageBitmap | null> { const a = await this.ask(id => ({ type: 'tile', id, L, i, j })); return a?.type === 'tile' ? a.image : null; }
  /** Undefined means the worker could not say; null means there is no route. */
  async route(from: P2, to: P2, mask: number, oneway: boolean): Promise<Float32Array | null | undefined> { const a = await this.ask(id => ({ type: 'route', id, from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, mask, oneway })); return a?.type === 'route' ? a.pts : undefined; }
}
