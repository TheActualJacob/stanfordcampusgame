/**
 * How much campus likes the player, 0 to 100 (`g.economy.goodwill`). Anybody may call `addGoodwill`; this file decides what everyday behaviour is worth
 * and what liking buys: tips, a free coffee, people who wave. Losing it is quick, winning it back takes kindness, and campus slowly forgets a bad day.
 */
import type { Character, Vehicle } from '../../core/types';
import { MASK } from '../../core/mapdata';
import type { Kit } from '../engine/scene';
import { angDiff, headingTo } from '../places';

export const GOODWILL = {
  start: 50, /** where a bad reputation drifts back to, and points per minute */ rest: 40, drift: 1,
  /** somebody had to jump */ dodged: -3, /** ... by less than half a metre */ close: -4.5, bumped: -8, soaked: -1, prop: -0.5, crimes: { stealCar: -4, recklessDriving: -1.5, redLight: -1, pathDriving: -1, trespass: -1 } as Record<string, number>,
  /** stopping for somebody who is crossing */ yield: 1.5, delivery: 0.8, passenger: 0.4, returned: 5, tidy: 3,
  /** from here on people wave, and the first coffee of the day is free */ liked: 70, coffee: 75, /** from here on down they shake their heads */ disliked: 25,
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Tips at 0, 50 and 100 goodwill are x0.5, x1 and x1.5. */ export const tipMult = (goodwill: number) => 0.5 + clamp(goodwill, 0, 100) / 100;
/** The last points are the hardest to win, and there is little left to lose at the bottom. */
export const goodwillStep = (now: number, n: number) => { n = clamp(n, -20, 20); const d = n > 0 ? n * clamp((105 - now) / 55, 0.15, 1) : n * clamp((now + 20) / 70, 0.3, 1); return clamp(now + d, 0, 100) - now; };

export class Goodwill {
  private jumps = 0; private jumpT = 0; private bumpT = 0; private propT = 0; private t = 0; private fast = 0; private still = 0; private rest = 0; private greet = 0; private seen = new WeakMap<Character, number>();
  constructor(private kit: Kit) {
    const { g } = kit, ev = g.events, mine = (by: unknown) => !!by && (by === g.player.vehicle || by === g.player.char), add = (n: number, why: string) => g.economy.addGoodwill?.(n, why);
    ev.on('dodged', e => { if (e.vehicle !== g.player.vehicle) return; add((e.gap < 0.5 ? GOODWILL.close : GOODWILL.dodged) / (1 + this.jumps), 'Somebody had to jump'); this.jumps++; this.jumpT = 2; g.economy.stat('scares', 1); });
    ev.on('knocked', e => { if (mine(e.by) && !e.char.data.mission && this.bumpT <= 0) { this.bumpT = 1.5; add(GOODWILL.bumped, 'You bumped into somebody'); } });
    ev.on('gadgetHit', e => { const c = (e.target?.ref ?? e.target) as Character | undefined; if (e.by === g.player.char && c && 'stamina' in c && c !== e.by && (c.kind === 'ped' || c.kind === 'cop')) add(GOODWILL.soaked, 'They did not ask for that'); });
    ev.on('propHit', e => { if (mine(e.by) && this.propT <= 0) { this.propT = 1; add(GOODWILL.prop, 'That belonged to somebody'); } });
    ev.on('crime', e => { const n = GOODWILL.crimes[e.crime]; if (n) add(n, 'People noticed'); });
  }
  update(dt: number) {
    const { g, state } = this.kit; this.bumpT -= dt; this.propT -= dt; if (this.jumps && (this.jumpT -= dt) <= 0) this.jumps = 0;
    if (state.d.goodwill < GOODWILL.rest && (this.rest += dt) > 60) { this.rest = 0; state.d.goodwill = Math.min(GOODWILL.rest, state.d.goodwill + GOODWILL.drift); state.touch(); }
    if ((this.t += dt) < 0.25) return; const step = this.t; this.t = 0; const v = g.player.vehicle; if (v && v.driver === g.player.char) this.crossing(v, step); else if (!v) this.greeting(step);
  }
  /** Coming to a stop for somebody who is walking across. */
  private crossing(v: Vehicle, dt: number) {
    const sp = Math.abs(v.speed); this.fast = sp > 4 ? 6 : this.fast - dt; this.still = sp < 1.2 ? this.still + dt : 0; if (this.still < 0.7 || this.fast <= 0) return; const { g } = this.kit; if (!g.map.onEdge(v.pos.x, v.pos.z, MASK.drive, 1)) return;
    const c = g.characters.nearest(v.pos, 15, q => q.kind === 'ped' && !q.vehicle && !q.down && Math.hypot(q.vel.x, q.vel.z) > 0.5 && Math.abs(angDiff(v.heading, headingTo(v.pos, q.pos))) < 0.7 && Math.abs(Math.cos(angDiff(v.heading, Math.atan2(q.vel.z, q.vel.x)))) < 0.7 && (this.seen.get(q) ?? 0) < g.time.now);
    if (!c) return; this.seen.set(c, g.time.now + 90); this.fast = 0; if (!c.action) c.play('wave'); g.economy.stat('yields', 1); g.economy.addGoodwill?.(GOODWILL.yield, 'You stopped for somebody');
  }
  /** People near you show what they think, now and then. */
  private greeting(dt: number) {
    const { g, state } = this.kit, n = state.d.goodwill, act = n >= GOODWILL.liked ? 'wave' : n <= GOODWILL.disliked ? 'annoyed' : null; if (!act || (this.greet -= dt) > 0) return; this.greet = 4;
    const c = g.characters.nearest(g.player.pos, 7, q => q.kind === 'ped' && !q.vehicle && !q.down && !q.action && (this.seen.get(q) ?? 0) < g.time.now); if (c) { this.seen.set(c, g.time.now + 60); c.play(act); }
  }
  /** One free coffee a day for people everybody likes. */
  get freeCoffee() { const d = this.kit.state.d; return d.goodwill >= GOODWILL.coffee && d.coffee !== d.daily.date; }
  takeCoffee() { this.kit.state.d.coffee = this.kit.state.d.daily.date; this.kit.state.touch(); }
}
