/** Lizards on warm walls. */
import { Critter, quadOf, TAU, type Ctx, type Group } from './critter';
import { setOf } from './grazers'; import type { Posture, QuadAnim } from './quad'; import type { Species } from './species';
const o2 = { x: 0, z: 0 };
/** Soaks up the sun, does push-ups at the neighbours, and is under the hedge before you have seen it move. */
export class Lizard extends Critter {
  declare readonly anim: QuadAnim; private left = 0; private act = 'bask'; private pos: Record<string, Posture>;
  constructor(c: Ctx, sp: Species, g: Group, seed: number) { super(c, sp, g, seed, quadOf(c, sp)); this.pos = setOf(sp); }
  begin() { const P = (this.group.data.perches ?? []) as { x: number; y: number; z: number; kind: string; key: number }[], p = P.filter(q => q.kind === 'thing' && q.y - this.c.g.map.height(q.x, q.z) < 1.3)[Math.floor(this.rnd() * 6)]; if (p) { this.put(p.x, p.y, p.z, this.rnd() * TAU); this.state = 'wall'; } else { const g = this.group; if (!this.c.land.free(g.x, g.z)) { this.gone = true; return; } this.put(g.x, this.c.land.foot(g.x, g.z, this.c.g.map.height(g.x, g.z)), g.z, this.rnd() * TAU); this.state = 'ground'; } this.left = 2 + this.rnd() * 8; this.anim.pose_(this.pos.bask); }
  live(dt: number) {
    const { S, rnd, c } = this; this.t += dt; this.left -= dt; const lv = this.listen(dt); if (lv >= 1 && this.act !== 'dart') { const a = this.away(o2); this.act = 'dart'; this.left = this.state === 'wall' ? .3 : .8; this.to(S.x + a.x * (this.state === 'wall' ? .5 : 2.6), S.z + a.z * (this.state === 'wall' ? .5 : 2.6), 3.2); this.anim.pose_(this.pos.run); }
    if (this.left < 0) { if (this.act === 'dart') { this.stop(); this.act = 'bask'; this.left = 2; this.anim.pose_(this.pos.bask); } else { const u = rnd(); if (u < .3) { this.act = 'push'; this.left = 2.2; } else if (u < .45 && this.state === 'ground') { const a = this.h + (rnd() - .5), x = S.x + Math.cos(a) * .6, z = S.z + Math.sin(a) * .6; if (c.land.free(x, z)) { this.act = 'dart'; this.left = .5; this.to(x, z, 1.6); this.anim.pose_(this.pos.run); } } else { this.act = 'bask'; this.left = 3 + rnd() * 9; this.anim.pose_(this.pos.bask); } } }
    if (this.act === 'push') { const k = Math.max(0, Math.sin(this.t * 7)); this.anim.pose_({ ...this.pos.bask, drop: (this.pos.bask.drop ?? 0) - k * .7, pitch: .12 * k, head: .2 * k }); } this.anim.extra({ yaw: Math.sin(this.t * .7 + this.id) * .3 }); if (this.state === 'wall') { const y = S.y; this.walk(dt, 12, 30, .04); S.y = y; } else this.walk(dt, 12, 30, .04); this.face(this.h);
  }
  get y() { return this.S.y + .03; }
}
