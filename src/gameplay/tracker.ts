/** Counts what the player does: distances by mode, topped up in small lumps so the save is not written every frame. */
import type { Game } from '../core/types';
const BIKES = new Set(['bicycle', 'ebike', 'scooter', 'skateboard']);
export class Tracker {
  private x = 0; private z = 0; private on = false; private acc = { walked: 0, driven: 0, cycled: 0 }; private t = 0;
  constructor(private g: Game) { const s = g.economy; g.events.on('knocked', e => { if (e.by && (e.by === g.player.vehicle || e.by === g.player.char)) s.stat('knockdowns', 1); }); g.events.on('vehicleWrecked', e => { if (e.vehicle === g.player.vehicle) s.stat('wrecks', 1); }); g.events.on('wanted', e => { if (e.stars === 0 && e.prev > 0 && !g.player.char?.dead) s.stat('escapes', 1); }); g.events.on('respawn', () => { this.on = false; }); }
  update(dt: number) {
    const p = this.g.player.pos, v = this.g.player.vehicle; if (!this.on) { this.x = p.x; this.z = p.z; this.on = true; return; }
    const d = Math.hypot(p.x - this.x, p.z - this.z); this.x = p.x; this.z = p.z; if (d < Math.max(1, dt * 90)) this.acc[v ? (BIKES.has(v.spec.cls) ? 'cycled' : 'driven') : 'walked'] += d; // longer jumps are teleports
    if ((this.t += dt) < 2) return; this.t = 0; for (const k of ['walked', 'driven', 'cycled'] as const) if (this.acc[k] >= 1) { this.g.economy.stat(k, Math.round(this.acc[k])); this.acc[k] = 0; }
  }
}
