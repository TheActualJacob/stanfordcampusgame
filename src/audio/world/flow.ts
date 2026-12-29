/** The sound of a clean driving run: every drift, jump and near miss adds a note one step higher, until the run is banked or ends. */
import type { Game, Vehicle } from '../../core/types';
import type { Stage } from '../engine/stage';

/** Major pentatonic, two octaves, then it stays on top. */
const STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
export const flowRate = (n: number) => 2 ** (STEPS[Math.min(STEPS.length - 1, Math.max(0, n))] / 12);
/** Seconds without anything new after which the notes start again from the bottom. */
const LAPSE = 9;

export class FlowSound {
  n = 0; private at = -99; private off: (() => void)[];
  constructor(private g: Game, private st: Stage) {
    const on = g.events.on.bind(g.events) as typeof g.events.on, own = (v: Vehicle | null | undefined) => !!v && v === g.player.vehicle;
    this.off = [on('drift', e => { if (own(e.vehicle) && e.score > 0) this.add(); }), on('airtime', e => { if (own(e.vehicle) && e.seconds > .5) this.add(); }), on('nearMiss', e => { if (own(e.vehicle)) this.add(); }),
      on('flow', e => { if (!own(e.vehicle)) return; this.n = 0; if (e.ended === 'banked') st.play('flow.bank', { volume: Math.min(1, .7 + Math.max(0, e.score) / 5000) }); else st.play('flow.break'); }), on('dodged', e => { if (own(e.vehicle)) { this.n = 0; this.at = g.time.now + .6; } }), on('vehicleExit', e => { if (e.char === g.player.char) this.n = 0; })];
  }
  private add() { const t = this.g.time.now; if (t - this.at < .35) return; if (t - this.at > LAPSE) this.n = 0; this.at = t; this.st.play('flow.build', { rate: flowRate(this.n) }); this.n++; }
  dispose() { for (const f of this.off) f(); }
}
