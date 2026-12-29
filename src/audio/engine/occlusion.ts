/** Shared occlusion cache: at most one ray per frame, results smoothed per sound. */
import { G } from '../../core/physics';
import type { Game } from '../../core/types';
import type { Occlusion } from './voices';
import type { Listener } from './spatial';

interface Entry { v: number; target: number; next: number }
export class Occluder implements Occlusion {
  private map = new WeakMap<object, Entry>(); private budget = 1; private frame = 0; private from = { x: 0, y: 0, z: 0 }; private dir = { x: 0, y: 0, z: 0 };
  constructor(private g: Game, private L: Listener) {}
  tick() { this.frame++; this.budget = 1; }
  of(key: object, x: number, y: number, z: number, dist: number): number {
    let e = this.map.get(key); if (!e) this.map.set(key, (e = { v: 0, target: 0, next: 0 })); const first = e.next === 0;
    if (this.budget > 0 && this.frame >= e.next && dist > 5) {
      this.budget--; e.next = this.frame + 18 + (this.frame % 7); const f = this.from, d = this.dir, L = this.L; f.x = L.x; f.y = L.y; f.z = L.z; const k = 1 / dist; d.x = (x - L.x) * k; d.y = (y + 1 - L.y) * k; d.z = (z - L.z) * k;
      try { const h = this.g.physics.raycast(f, d, dist - 1.5, G.STATIC); e.target = h ? .85 : 0; } catch { e.target = 0; } if (first) e.v = e.target;
    }
    return (e.v += (e.target - e.v) * .12);
  }
}
