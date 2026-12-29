/** Where the player's vehicle last had its wheels down. A jump only scores from the ground, never from a roof, a parking deck or a bridge. */
import type { Game, Vehicle } from '../core/types';

/** Metres above the terrain up to which something is a ramp or a kerb, and beyond which it is a structure. */ export const RAMP = 2.4;
export class Footing {
  private v: Vehicle | null = null; private high = false;
  constructor(private g: Game) {}
  update() { const v = this.g.player.vehicle; if (v !== this.v) { this.v = v; this.high = false; } if (!v || !v.grounded) return; const { x, y, z } = v.pos; this.high = y - this.g.map.height(x, z) > RAMP + v.spec.size[1] / 2; }
  /** Did the jump that just ended start on the ground? */ fair(v: unknown) { return v === this.v && !this.high; }
}
