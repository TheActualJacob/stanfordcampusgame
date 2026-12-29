/** Campus safety at work: a bicycle bell when they weave through people, and now and then a word through the megaphone. */
import type { Game, Vehicle } from '../../core/types';
import type { Stage } from '../engine/stage';

const REACH = 90;
export class SafetySounds {
  private bell = new WeakMap<Vehicle, number>(); private word = 6; private tick = 0;
  constructor(private g: Game, private st: Stage) {}
  update(dt: number) {
    this.word -= dt; if (this.tick++ % 10 || this.st.quiet > .5) return; const { g, st } = this, L = st.listener, now = g.time.now; let best: Vehicle | null = null, bd = REACH * REACH;
    for (const v of g.vehicles.all) {
      if (v.role !== 'police' || v.wrecked || v === g.player.vehicle) continue; const dx = v.pos.x - L.x, dz = v.pos.z - L.z, d = dx * dx + dz * dz; if (d > REACH * REACH) continue;
      if (v.spec.cls === 'bicycle' || v.spec.cls === 'ebike') { if (Math.abs(v.speed) > 2.5 && d < 2500 && now >= (this.bell.get(v) ?? 0)) { this.bell.set(v, now + 5 + Math.random() * 7); st.play('bike.bell', { pos: v.object }); } } else if (v.siren && d < bd) { bd = d; best = v; }
    }
    if (best && this.word <= 0 && g.wanted.stars > 0) { this.word = 14 + Math.random() * 12; st.play('safety.megaphone', { pos: best.object }); }
  }
}
