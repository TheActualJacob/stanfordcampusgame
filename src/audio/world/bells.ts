/** The tower: a short original chime, then one stroke per hour, on the game clock. */
import * as THREE from 'three';
import type { Game } from '../../core/types';
import type { Stage } from '../engine/stage';

export interface Stroke { at: number; id: string; rate: number; volume: number }
/** Everything rung for an hour 0..23. Night hours are rung softly without the chime. */
export function strokes(hour: number): Stroke[] {
  const n = ((Math.round(hour) + 11) % 12) + 1, night = hour < 7 || hour > 21, out: Stroke[] = []; let t = 0;
  if (!night) { const tune = hour % 2 ? [0, 4, 7, 5, 2, 7, -5, 0] : [7, 5, 0, 4, 2, 9, 7, 0]; tune.forEach((p, i) => { out.push({ at: t, id: 'bell.chime', rate: 2 ** (p / 12), volume: .75 }); t += i === 3 ? 1.5 : .78; }); t += 1.6; }
  for (let i = 0; i < n; i++) out.push({ at: t + i * 1.85, id: 'bell.hour', rate: 1, volume: night ? .45 : 1 }); return out;
}
export class Bells {
  private last = NaN; private queue: Stroke[] = []; private t = 0; readonly pos: THREE.Vector3;
  constructor(private g: Game, private st: Stage) { const p = g.map.poi(/Hoover Tower/i); const x = p?.x ?? 242, z = p?.z ?? -27; let y = 0; try { y = g.ground.height(x, z) || 0; } catch { /* not ready */ } this.pos = new THREE.Vector3(x, y + 70, z); }
  update(dt: number) {
    const h = this.g.env.tod; if (!Number.isFinite(h)) return; if (Number.isFinite(this.last)) { const d = (h - this.last + 24) % 24; if (d > 0 && d < .2 && Math.floor(h) !== Math.floor(this.last)) { this.queue = strokes(Math.floor(h) % 24); this.t = 0; } } this.last = h;
    if (!this.queue.length) return; this.t += dt; while (this.queue.length && this.queue[0].at <= this.t) { const s = this.queue.shift()!; if (this.g.state === 'playing' || this.g.state === 'menu') this.st.play(s.id, { pos: this.pos, rate: s.rate, volume: s.volume }); }
  }
}
