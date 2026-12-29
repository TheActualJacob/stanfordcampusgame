/** Pedals and wheel. Steering is smoothed by the vehicle itself; this only passes the player's hands on and gives feedback through the pad. */
import type { Character, Game, Vehicle } from '../core/types';
import { clamp } from './math';

export class Drive {
  private buzz = 0; private quiet = 0; constructor(private g: Game) {}
  /** The interact button also sounds the horn; keep it silent right after a prompt was used. */ hush() { this.quiet = .5; }
  update(c: Character, v: Vehicle, on: boolean, stopping: boolean, dt: number) {
    if (v.occupants[0] !== c) return; const i = this.g.input, k = v.controls; this.quiet -= dt;
    if (!on || stopping) { const roll = v.speed > 1.6; k.throttle = 0; k.brake = roll ? (stopping ? 1 : .7) : 0; k.steer = stopping && on ? i.moveX : 0; k.handbrake = !roll; k.horn = false; k.boost = false; return; } // never the brake at a standstill: that is reverse
    k.throttle = i.throttle; k.brake = i.brake; k.steer = clamp(i.moveX, -1, 1); k.handbrake = i.down('handbrake'); k.horn = i.down('horn') && this.quiet <= 0; k.boost = i.down('boost');
    if ((this.buzz -= dt) <= 0 && i.device === 'pad' && v.grounded) { const slip = clamp(v.slip, 0, 1), s = Math.abs(v.speed), rough = this.g.ground.surfaceAt(v.pos.x, v.pos.z, v.pos.y), bump = rough === 'grass' || rough === 'dirt' || rough === 'gravel' ? clamp(s / 25, 0, .35) : 0, w = Math.max(slip > .25 ? slip * .4 : 0, bump); if (w > .04 && s > 2) { this.buzz = .09; i.rumble(w * .5, w, 110); } }
  }
}
