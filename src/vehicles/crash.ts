/** Collects contact forces during the physics step and turns them into impacts afterwards, using the real velocity change of each vehicle. */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Tag } from '../core/physics';
import type { Game } from '../core/types';
import { LOOSE_WHEEL } from './breakdown';
import { impactDamage } from './damage';
import type { VehicleImpl } from './vehicle';

/** m/s of velocity change from which an `impact` event is sent. */ export const IMPACT_EVENT = 1.1;
/** Seconds after which a touch that goes on counts as a new one. */ const ONE_CRASH = .4;
export interface Touch { other: Tag | undefined; handle: number; force: number }
const dv = new THREE.Vector3(), at = new THREE.Vector3(), sp = { x: 0, y: 0, z: 0 };

export class Crashes {
  constructor(private g: Game) { g.physics.onContactForce.push((a, b, f, ha, hb) => { if (a?.kind === 'vehicle') this.note(a, b, f, hb); if (b?.kind === 'vehicle') this.note(b, a, f, ha); }); }
  private note(a: Tag, other: Tag | undefined, force: number, handle: number) { const t = (a.ref as VehicleImpl).touch; if (t && force > t.force) { t.other = other; t.handle = handle; t.force = force; } }
  private point(v: VehicleImpl, t: Touch, out: THREE.Vector3): boolean {
    const W = this.g.physics.world; let ok = false; try { const c: RAPIER.Collider | null = W.getCollider(t.handle); if (c?.isValid()) for (let i = 0; i < v.body.numColliders() && !ok; i++) W.contactPair(v.body.collider(i), c, m => { if (!ok && m.numSolverContacts() && m.solverContactPoint(0, sp)) { ok = Number.isFinite(sp.x + sp.y + sp.z); if (ok) out.set(sp.x, sp.y, sp.z); } }); } catch { ok = false; } return ok && out.distanceToSquared(v.pos) < 150;
  }
  /**
   * How fast it was going into what it hit. While something is pressed against a wall, every step takes away what the engine or the rider adds, and `crash` grows without end:
   * a bicycle leaning on a wall at 3 m/s once counted 17 m/s and was wrecked. Nothing that stands still can hit harder than one drives into it.
   */
  private into(v: VehicleImpl): number { const n = v.crash, l = n.length(); return l < .01 ? 0 : Math.max(0, -v.preCrash.dot(n) / l); }
  /** People inside are thrown about, never hurt. */
  private shake(v: VehicleImpl, hard: number) {
    v.throwAbout(dv); if (hard < 4) return; const g = this.g, first = g.time.now - v.shaken > .6; v.shaken = g.time.now; if (!first) return;
    for (const c of v.occupants) { if (!c || c.remote) continue; if (c === g.player.char) g.fx.shake(Math.min(.65, hard / 22)); else if (hard > 6) c.play('scared', { speed: 1.4 }); }
  }
  /** After the step, for each awake vehicle with a touch. */
  resolve(v: VehicleImpl, dt: number) {
    const t = v.touch; v.sinceHit += dt; v.crashAge += dt; if (t.force <= 0) return; const other = t.other; t.force = 0; if (other?.name === LOOSE_WHEEL) return; const l = v.vel, e = v.expected; dv.set(l.x - e.x, l.y - e.y, l.z - e.z); const s = dv.length(); if (s < .5 || v.immune > 0) return;
    if (!this.point(v, t, at)) at.copy(dv).multiplyScalar(-1 / s).multiplyScalar(v.spec.size[2] / 2).add(v.pos).setY(v.pos.y + .5);
    // several steps of one crash add up: damage follows the total, not each slice
    if (v.sinceHit > .12 || v.crashAge > ONE_CRASH) { v.crash.set(0, 0, 0); v.crashPaid = v.crashAge = 0; v.preCrash.copy(e as THREE.Vector3); } v.sinceHit = 0; v.crash.add(dv); const ref = other?.ref, partner: any = other?.kind === 'vehicle' ? ref : undefined, T = v.rig.tune, into = this.into(v), total = partner ? v.crash.length() : Math.min(v.crash.length(), into * 1.1);
    const landed = other?.kind === 'ground' && v.upY > .7 && v.crash.y > total * .75; // came down on its wheels
    const soft = landed ? .42 : other?.kind === 'ground' ? .75 : partner?.remote ? .6 : other?.kind === 'prop' ? .5 : 1, cost = impactDamage(total * soft) / T.tough; if (cost > v.crashPaid + .002) { v.damages.impact(v.crash, at, cost - v.crashPaid, ref); v.crashPaid = cost; }
    if (s > IMPACT_EVENT && this.g.time.now - v.lastImpact > .22) { v.lastImpact = this.g.time.now; if (!(partner && !partner.removed && partner.lastImpact === this.g.time.now && partner !== v)) this.g.events.emit('impact', { a: v.tag, b: other, pos: at.clone(), strength: s }); if (s > 2.5 && v.focusDist < 150) { this.g.fx.burst('sparks', at, { count: Math.min(24, (s * 2) | 0) }); if (s > 8) this.g.fx.burst('debris', at, { count: Math.min(16, s | 0) }); } if (v.locked && !v.driver && s > 1.5) v.alarm = 8; }
    if (total > 2) v.score.crash();
    if (v.isTwo) { if (v.fallen) return; if (!v.driver && !v.busy) { if (total > .9) v.topple(); } else if ((partner || other?.kind === 'ground' ? total : Math.min(total, into)) > T.throwAt && (other?.kind !== 'ground' || total > T.throwAt * 1.8)) v.throwRiders(v.preCrash); }
    if (landed ? s > 3 : s > 1.5) this.shake(v, total * soft);
  }
}
