/** Small neighbours: cats on porches and lizards on warm walls. */
import { Critter, angle, clamp, quadOf, TAU, type Ctx, type Group } from './critter';
import { setOf } from './grazers'; import type { Posture, QuadAnim } from './quad'; import type { Species } from './species';
const o2 = { x: 0, z: 0 };
/** Sits where it has always sat, washes, watches. Lets a quiet visitor come close, and may even like it. */
export class Cat extends Critter {
  declare readonly anim: QuadAnim; private act = 'sit'; private left = 0; private pos: Record<string, Posture>; private look = 0; joy = 0; greeted = 0; name: string;
  constructor(c: Ctx, sp: Species, g: Group, seed: number) { super(c, sp, g, seed, quadOf(c, sp)); this.pos = setOf(sp); this.name = ['Miso', 'Button', 'Professor', 'Ginger', 'Smudge', 'Olga', 'Pancake', 'Captain'][seed % 8]; }
  begin() { const g = this.group; this.put(g.x, this.c.land.foot(g.x, g.z, this.c.g.map.height(g.x, g.z)), g.z, g.data.h ?? this.rnd() * TAU); this.state = 'porch'; this.set('sit', 5 + this.rnd() * 9); }
  private set(p: string, s: number) { this.act = p; this.left = s; this.anim.pose_(this.pos[p]); }
  pet() { this.joy = 4; this.greeted++; this.set('rub', 3.5); this.stop(); }
  live(dt: number) {
    const { c, S, rnd, group: g } = this, me = c.g.player.char; this.t += dt; this.left -= dt; this.joy = Math.max(0, this.joy - dt); const lv = this.listen(dt), run = this.state === 'flee', dx = me ? me.pos.x - S.x : 99, dz = me ? me.pos.z - S.z : 99, d = Math.hypot(dx, dz); let yaw = 0;
    if (lv >= 1 && !run && this.alarm.t.scare > .9) { const a = this.away(o2), x = S.x + a.x * 7, z = S.z + a.z * 7; this.state = 'flee'; this.set('run', 5); this.to(c.land.free(x, z) ? x : g.x + a.z * 5, c.land.free(x, z) ? z : g.z - a.x * 5, 5.5); }
    if (this.state === 'flee') { if (!this.goal.on || this.left < 0) { this.stop(); this.state = 'porch'; this.set('look', 5); } }
    else if (this.left < 0) { const u = rnd(), away = Math.hypot(S.x - g.x, S.z - g.z); if (away > .6 && u < .6) { this.to(g.x, g.z, .7); this.set('stand', 14); } else if (u < .3) this.set('sit', 6 + rnd() * 16); else if (u < .55) this.set('loaf', 10 + rnd() * 30); else if (u < .72) this.set('groom', 3 + rnd() * 6); else if (u < .82) this.set('stretch', 2); else { const a = rnd() * TAU, x = g.x + Math.cos(a) * 2.5, z = g.z + Math.sin(a) * 2.5; if (c.land.free(x, z, .5) && c.land.path(S.x, S.z, x, z)) { this.to(x, z, .7); this.set('stand', 9); } } }
    if (d < 7 && this.act !== 'groom') yaw = clamp(angle(Math.atan2(dz, dx) - this.h), -1.3, 1.3); this.look += (yaw - this.look) * (1 - Math.exp(-dt * 4)); this.anim.extra({ yaw: this.look, tyaw: Math.sin(this.t * 1.3) * .35, t5: Math.sin(this.t * 2.1) * .3, earY: Math.sin(this.t * .9) > .8 ? .4 : 0, ...(this.act === 'groom' ? { head: Math.sin(this.t * 9) * .14 } : {}), ...(this.joy > 0 ? { roll: Math.sin(this.t * 3) * .25, bend2: Math.sin(this.t * 3) * .05 } : {}) });
    this.walk(dt, 7, this.state === 'flee' ? 12 : 3, .1); this.face(this.h); this.slope(.8);
  }
}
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
