/** "E: ..." prompts. Several may be in reach: the highest priority wins, then whatever is closest to where the player looks. */
import type { Game, InteractApi } from '../core/types';
import { wrap } from './math';
type Spot = Parameters<InteractApi['add']>[0];
export class Prompts implements InteractApi {
  private spots = new Set<Spot>(); private last: Spot | null = null; shown: string | null = null; current: Spot | null = null; /** What the enter button offers, see board.ts. */ vehicle: (() => string | null) | null = null;
  constructor(private g: Game) {}
  add(o: Spot) { this.spots.add(o); return () => { this.spots.delete(o); if (this.last === o) this.last = null; }; }
  /** Finds the prompt to show and runs it when the button goes down. Returns true if it was used. */
  update(can: boolean, listen: boolean): boolean {
    const c = this.g.player.char, v = c.vehicle, yaw = this.g.player.camera.yaw; let best: Spot | null = null, text: string | null = null, pr = -1e9, score = 1e9;
    if (can) for (const s of this.spots) {
      const w = s.when ?? 'foot'; if (w !== 'any' && (w === 'vehicle') !== !!v) continue; const dx = s.pos.x - c.pos.x, dy = s.pos.y - c.pos.y, dz = s.pos.z - c.pos.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d >= s.r) continue; const p = s.priority ?? 0; if (p < pr) continue;
      const q = d + (d > .8 && !v ? Math.abs(wrap(Math.atan2(dz, dx) - yaw)) * .35 : 0) - (s === this.last ? .35 : 0); if (p === pr && q >= score) continue; const t = typeof s.label === 'string' ? s.label : s.label(); if (!t) continue; best = s; text = t; pr = p; score = q;
    }
    this.last = this.current = best; this.shown = text; const car = can && !v && (!best || pr < 0) ? this.vehicle?.() ?? null : null; /* a vehicle in reach goes before what empty hands could do */ this.g.ui.help(car ? `F: ${car}` : text ? `E: ${text}` : null); if (best && listen && this.g.input.pressed('interact')) { best.use(); return true; } return false;
  }
}
