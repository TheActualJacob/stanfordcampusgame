import type { Character, Vehicle } from '../../core/types';
import { Cls, MASK } from '../../core/mapdata';
import type { Ctx } from '../context';
import { directed } from '../road/graph';
import type { Wanted } from './wanted';

/** Notices offences the player commits, from events and from how they drive. Other systems may also call g.wanted.report(). */
export class Crimes {
  private next = 0; private reckless = 0; private pathT = 0; private lastNode = -1; private fleeT = 0;

  constructor(private ctx: Ctx, private wanted: Wanted, private isOfficer: (c: Character) => boolean, private isUnit: (v: Vehicle) => boolean) {
    const { g } = ctx, ev = g.events;
    ev.on('knocked', e => { const how = this.blame(e.char, e.by); if (how) this.hit(e.char, how); });
    ev.on('hurt', e => { if (e.amount > 2) { const how = this.blame(e.char, e.by, true); if (how) this.hit(e.char, how); } });
    ev.on('gadgetHit', e => { const c = (e.target?.kind === 'character' ? e.target.ref : e.target) as Character | undefined; if (e.by === g.player.char && c && c !== e.by && 'stamina' in c && c.kind !== 'remote' /* friends agreed to play together */) wanted.report(isOfficer(c) ? 'hitCop' : 'gadgetPed', c.pos, isOfficer(c) ? 0.6 : 1); });
    ev.on('vehicleEnter', e => {
      if (e.char !== g.player.char || e.seat !== 0 || e.vehicle.role === 'mission') return;
      const from = e.vehicle.data.ai as string | undefined;
      if (this.isUnit(e.vehicle)) wanted.report('stealCar', e.vehicle.pos, 1.6); else if (from === 'traffic') wanted.report('stealCar', e.vehicle.pos); else if (from === 'parked' && !/scooter|ebike|skateboard/.test(e.vehicle.spec.cls)) wanted.report('stealCar', e.vehicle.pos, e.vehicle.spec.cls === 'bicycle' ? 0.4 : 0.8); // shared scooters, e-bikes and boards are there to be ridden
      if (from) e.vehicle.data.ai = 'stolen';
    });
    ev.on('impact', e => {
      const v = g.player.vehicle;
      if (!v || (e.a?.ref !== v && e.b?.ref !== v)) return;
      const o = (e.a?.ref === v ? e.b : e.a) as { kind?: string; ref?: Vehicle } | undefined;
      if (o?.kind !== 'vehicle' || !o.ref || Math.abs(v.speed) < 2.5) return;
      if (this.isUnit(o.ref)) { if (e.strength > 4 && Math.abs(v.speed) > Math.abs(o.ref.speed)) wanted.report('ramCop', v.pos, Math.min(1.5, e.strength / 12)); } else if (e.strength > 5 && o.ref.role === 'traffic') wanted.report('recklessDriving', v.pos, Math.min(2.5, e.strength / 7));
    });
    ev.on('vehicleWrecked', e => { if (e.by && e.vehicle.occupants[0]?.kind !== 'remote' && (e.by === g.player.vehicle || e.by === g.player.char)) wanted.report('wreckVehicle', e.vehicle.pos, this.isUnit(e.vehicle) ? 1.6 : 1); });
    ev.on('propHit', e => { if (e.by && (e.by === g.player.vehicle || e.by === g.player.char)) wanted.report('propDamage', e.pos); });
  }

  /** Was the player responsible, and with what? Knocks without an author are pinned on a fast player vehicle right next to them. */
  private blame(c: Character, by: unknown, strict = false): 'car' | 'hand' | null {
    const p = this.ctx.g.player;
    if (!p.char || c === p.char || c.kind === 'player' || c.kind === 'remote') return null;
    if (by) return by === p.vehicle ? 'car' : by === p.char ? (p.vehicle ? 'car' : 'hand') : null;
    const v = p.vehicle;
    return !strict && v && Math.abs(v.speed) > 2.5 && Math.hypot(v.pos.x - c.pos.x, v.pos.z - c.pos.z) < v.spec.size[0] / 2 + 1.6 ? 'car' : null;
  }
  private hit(c: Character, how: 'car' | 'hand') { this.wanted.report(this.isOfficer(c) ? 'hitCop' : how === 'car' ? 'hitPed' : 'assault', c.pos); }

  update(dt: number) {
    if ((this.next -= dt) > 0) return;
    const step = 0.2;
    this.next = step;
    const { ctx, wanted } = this, { g } = ctx, v = g.player.vehicle;
    this.reckless = Math.max(0, this.reckless - step);
    if (!v || v.occupants[0] !== g.player.char) { this.pathT = this.fleeT = 0; return; }
    const sp = Math.abs(v.speed), small = /bicycle|ebike|scooter|skateboard/.test(v.spec.cls);
    // running from officers who can see you is an offence of its own, up to three stars
    this.fleeT = wanted.state === 'pursuit' && wanted.unseenFor < 1 && sp > 9 ? this.fleeT + step : Math.max(0, this.fleeT - step);
    if (this.fleeT > 7) { this.fleeT = 0; if (wanted.stars < 3) wanted.report('evade', v.pos); }
    if (small || sp < 3) { this.pathT = 0; return; }
    const road = g.map.onEdge(v.pos.x, v.pos.z, MASK.drive | (1 << Cls.Driveway), 2.2);
    if (road) {
      this.pathT = Math.max(0, this.pathT - step);
      const e = road.edge, limit = Math.max(8, e.speed);
      if (sp > limit * 1.7 + 4 && this.reckless <= 0) { this.reckless = 4; wanted.report('recklessDriving', v.pos, sp > limit * 2.4 ? 1.5 : 1); }
      const fwd = Math.cos(road.heading - v.heading) >= 0, d = directed(e.i, fwd), node = ctx.graph.to(d), left = fwd ? e.len - road.s : road.s;
      if (left < 5 + sp * 0.15 && node !== this.lastNode) {
        this.lastNode = node;
        const q = sp > 4 ? ctx.junctions.phaseFor(node, e.i) : null;
        if (q && ctx.junctions.light(q.j, q.phase, g.net.now()).light === 'red' && !ctx.junctions.internal(d)) wanted.report('redLight', v.pos);
      }
      return;
    }
    if (v.spec.cls === 'cart' || !v.grounded) return;
    const path = g.map.onEdge(v.pos.x, v.pos.z, MASK.foot, 0.5) ?? (g.map.areasAt(v.pos.x, v.pos.z).some(a => a.kind === 'plaza') ? true : null);
    this.pathT = path ? this.pathT + step : Math.max(0, this.pathT - step * 0.5);
    if (this.pathT > 1.6) { this.pathT = 0; wanted.report('pathDriving', v.pos); }
  }
}
