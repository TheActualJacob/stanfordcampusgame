import type { Vector3 } from 'three';
import type { Character, ConductApi, Misdeed, Vehicle } from '../core/types';
import { Cls, MASK } from '../core/mapdata';
import type { Ctx } from './context';
import { directed } from './road/graph';

/** The same thing reported by two systems within this many seconds counts once. */
const REPEAT: Record<Misdeed, number> = { stealCar: 4, recklessDriving: 1, pathDriving: 1, redLight: 6 };

/**
 * Bad manners behind the wheel: taking somebody's car, speeding, red lights, driving where people walk. Nobody comes after the player for it. Campus
 * just likes them a little less (`misdeed` events, priced in src/gameplay/economy/goodwill.ts).
 */
export class Conduct implements ConductApi {
  private safe = 0; private recent = new Map<Misdeed, number>();
  private next = 0; private reckless = 0; private pathT = 0; private lastNode = -1;

  constructor(private ctx: Ctx) {
    const { g } = ctx, ev = g.events;
    ev.on('vehicleEnter', e => {
      if (e.char !== g.player.char || e.seat !== 0 || e.vehicle.role === 'mission') return;
      const from = e.vehicle.data.ai as string | undefined;
      if (from === 'traffic' || (from === 'parked' && !/scooter|ebike|skateboard/.test(e.vehicle.spec.cls))) this.report('stealCar', e.vehicle.pos); // shared scooters, e-bikes and boards are there to be ridden
      if (from) e.vehicle.data.ai = 'stolen';
    });
    ev.on('impact', e => {
      const v = g.player.vehicle;
      if (!v || (e.a?.ref !== v && e.b?.ref !== v)) return;
      const o = (e.a?.ref === v ? e.b : e.a) as { kind?: string; ref?: Vehicle } | undefined;
      if (o?.kind === 'vehicle' && o.ref?.role === 'traffic' && Math.abs(v.speed) >= 2.5 && e.strength > 5) this.report('recklessDriving', v.pos);
    });
  }

  report(what: Misdeed, pos: Vector3) {
    const { ctx } = this;
    if (this.safe > 0 || !ctx.g.player.char || ctx.now - (this.recent.get(what) ?? -1e9) < REPEAT[what]) return;
    this.recent.set(what, ctx.now);
    ctx.g.events.emit('misdeed', { what, pos: pos.clone() });
  }
  immune(seconds: number) { this.safe = Math.max(this.safe, seconds); }

  update(dt: number) {
    if (this.safe > 0) this.safe -= dt;
    if ((this.next -= dt) > 0) return;
    const step = (this.next = 0.2), { ctx } = this, { g } = ctx, v = g.player.vehicle;
    this.reckless = Math.max(0, this.reckless - step);
    if (!v || v.occupants[0] !== (g.player.char as Character | null)) { this.pathT = 0; return; }
    const sp = Math.abs(v.speed), small = /bicycle|ebike|scooter|skateboard/.test(v.spec.cls);
    if (small || sp < 3) { this.pathT = 0; return; }
    const road = g.map.onEdge(v.pos.x, v.pos.z, MASK.drive | (1 << Cls.Driveway), 2.2);
    if (road) {
      this.pathT = Math.max(0, this.pathT - step);
      const e = road.edge, limit = Math.max(8, e.speed);
      if (sp > limit * 1.7 + 4 && this.reckless <= 0) { this.reckless = 4; this.report('recklessDriving', v.pos); }
      const fwd = Math.cos(road.heading - v.heading) >= 0, d = directed(e.i, fwd), node = ctx.graph.to(d), left = fwd ? e.len - road.s : road.s;
      if (left < 5 + sp * 0.15 && node !== this.lastNode) {
        this.lastNode = node;
        const q = sp > 4 ? ctx.junctions.phaseFor(node, e.i) : null;
        if (q && ctx.junctions.light(q.j, q.phase, g.net.now()).light === 'red' && !ctx.junctions.internal(d)) this.report('redLight', v.pos);
      }
      return;
    }
    if (v.spec.cls === 'cart' || !v.grounded) return;
    const path = g.map.onEdge(v.pos.x, v.pos.z, MASK.foot, 0.5) ?? (g.map.areasAt(v.pos.x, v.pos.z).some(a => a.kind === 'plaza') ? true : null);
    this.pathT = path ? this.pathT + step : Math.max(0, this.pathT - step * 0.5);
    if (this.pathT > 1.6) { this.pathT = 0; this.report('pathDriving', v.pos); }
  }
}
