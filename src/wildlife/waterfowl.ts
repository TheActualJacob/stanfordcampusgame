/** Mallards: paddle in company, tip up to feed, walk out to rest on the bank, and leave the water with a splash. */
import { Critter, angle, birdOf, clamp, TAU, type Ctx, type Group } from './critter';
import type { BirdAnim } from './bird'; import { Flight } from './flight'; import { BIRD } from './postures'; import type { Species } from './species';
const o2 = { x: 0, z: 0 };
export class Duck extends Critter {
  declare readonly anim: BirdAnim; readonly fly: Flight; private act = 'swim'; private left = 0; private paddle = this.rnd(); private wet = true; private stay = 20 + this.rnd() * 60;
  constructor(c: Ctx, sp: Species, g: Group, seed: number) { super(c, sp, g, seed, birdOf(c, sp)); this.fly = new Flight(sp.flight!, this.anim as BirdAnim); }
  private water(x: number, z: number) { return this.c.g.ground.waterAt(x, z); }
  /** Open water: no stones, rims or jets standing in it. */
  private open(x: number, z: number, y: number) { const { land, g } = this.c; if (land.budget <= 0) return true; land.budget--; const h = g.physics.raycast({ x, y: y + 2.2, z }, { x: 0, y: -1, z: 0 }, 2.16, 2); return !h; }
  private spot(): [number, number] | null { const g = this.group; for (let i = 0; i < 14; i++) { const a = this.rnd() * TAU, d = Math.sqrt(this.rnd()) * g.r, x = g.x + Math.cos(a) * d, z = g.z + Math.sin(a) * d, w = this.water(x, z); if (w && w.depth > .12 && this.open(x, z, w.y)) return [x, z]; } return null; }
  begin() { const p = this.spot(); if (!p) { this.gone = true; return; } this.put(p[0], this.water(p[0], p[1])!.y, p[1], this.rnd() * TAU); this.state = 'swim'; this.next(); }
  private as(k: keyof typeof BIRD) { const b: Record<string, number> = { ...BIRD[k] }; if (!b.swim) for (const q in this.sp.stance) b[q] = (b[q] ?? 0) + (this.sp.stance as Record<string, number>)[q]; this.anim.pose_(b); }
  private next() {
    const u = this.rnd(), S = this.S; this.anim.extra({}); if (this.c.g.env.night > .6 && u < .8) { this.act = 'rest'; this.left = 10 + this.rnd() * 20; this.anim.pose_(this.wet ? { ...BIRD.swim, puff: 1.6, n1: -.1, n2: -.1, head: -.05 } : BIRD.rest); return; }
    if (this.wet) {
      if (u < .46) { const p = this.spot(), way = p && this.c.land.path(S.x, S.z, p[0], p[1], true) ? p : null; this.act = 'swim'; this.left = way ? 14 : 1; if (way) this.to(way[0], way[1], .3 + this.rnd() * .35); this.as('swim'); } else if (u < .66) { this.act = 'dabble'; this.left = 2 + this.rnd() * 3; this.as('dabble'); this.stop(); } else if (u < .82) { this.act = 'sip'; this.left = 1.5 + this.rnd() * 2.5; this.as('sip'); }
      else if (u < .9) { this.act = 'flap'; this.left = 1; this.c.splash(S.x, S.y, S.z, .3); } else { this.act = 'float'; this.left = 2 + this.rnd() * 5; this.as('swim'); if (this.rnd() < .5) this.c.voice(this, this.sp.call!, .6); } return;
    }
    if (u < .35) { this.act = 'rest'; this.left = 6 + this.rnd() * 14; this.as('rest'); } else if (u < .6) { this.act = 'preen'; this.left = 2 + this.rnd() * 4; this.as('preen'); } else if (u < .8) { this.act = 'look'; this.left = 1 + this.rnd() * 3; this.as('alert'); this.anim.extra({ yaw: (this.rnd() - .5) * 1.6 }); } else this.shore(true);
  }
  /** Finds the water's edge in some direction and goes across it. */
  private shore(back: boolean) {
    const { S, c } = this, g = this.group; for (let i = 0; i < 10; i++) { const a = back ? Math.atan2(g.z - S.z, g.x - S.x) + (this.rnd() - .5) : this.rnd() * TAU, ca = Math.cos(a), sa = Math.sin(a); for (let d = .6; d < (back ? 14 : 9); d += .5) { const x = S.x + ca * d, z = S.z + sa * d, w = this.water(x, z); if (back ? w && w.depth > .12 : !w && c.land.free(x + ca, z + sa, .8) && c.g.map.height(x, z) - S.y < .5) { this.act = 'swim'; this.left = 25; this.to(x + ca * .9, z + sa * .9, .32); this.as(this.wet ? 'swim' : 'stand'); return; } } }
    this.left = 1;
  }
  off(wait: number, dx: number, dz: number) {
    if (this.state === 'fly') return; const { S, c, group: g } = this, f = this.fly, R = 24 + g.seed % 14, H = c.land.over(S.x, S.z, g.x, g.z) + 11, a0 = Math.atan2(dz, dx); this.stop(); this.state = 'fly'; f.start(S, wait, dx, dz); f.way = []; f.to = null;
    for (let i = 0; i < 5; i++) { const a = a0 + i * 1.25; f.way.push([g.x + dx * 18 + Math.cos(a) * R + (this.rnd() - .5) * 5, H + (this.rnd() - .5) * 3 - (i ? 0 : 5), g.z + dz * 18 + Math.sin(a) * R + (this.rnd() - .5) * 5]); } if (this.wet) c.splash(S.x, S.y, S.z, 1); if (this.rnd() < .5) c.voice(this, this.sp.call!, .8);
    f.done = () => { if (!f.on) return; const p = this.spot(); if (!p || c.senses.worst(p[0], g.data.y ?? S.y, p[1], this.sp.near * 1.4, 2).level > .8) { const a = this.rnd() * TAU; f.way.push([g.x + Math.cos(a) * R, H, g.z + Math.sin(a) * R]); return; } f.to = { x: p[0], y: this.water(p[0], p[1])!.y, z: p[1], h: null, swim: true }; };
  }
  protected lift(d: number) { super.lift(d); if (this.state === 'fly') { this.fly.y = this.S.y; this.fly.vy = Math.max(this.fly.vy, 4); this.fly.hasten(); } else this.off(0, -this.S.fz, this.S.fx); }
  live(dt: number) {
    const { S, c, sp, group: g } = this; this.t += dt; const lv = this.listen(dt);
    if (this.state === 'fly') { this.fly.update(dt, S, c.g.map.height(this.fly.x || S.x, this.fly.z || S.z)); if (!this.fly.on) { this.h = this.fly.heading; this.state = 'swim'; this.wet = true; S.speed = 1.6; this.act = 'float'; this.left = 1.5; this.as('swim'); c.splash(S.x, S.y, S.z, .9); } return; }
    if (lv >= 1.12 || (lv >= 1 && !this.wet)) { const a = this.away(o2), dx = a.x, dz = a.z; if (!this.wet && this.alarm.t.kind === 'foot' && lv < 1.3) { this.shore(true); this.goal.v = 1.3; } else { this.off(this.rnd() * .1, dx, dz); for (const m of g.members as Duck[]) if (m !== this) m.off(.08 + Math.hypot(m.S.x - S.x, m.S.z - S.z) * .05 + this.rnd() * .2, dx + (this.rnd() - .5) * .4, dz + (this.rnd() - .5) * .4); return; } }
    else if (lv > .8 && this.wet && this.act !== 'flee') { const a = this.away(o2), x = S.x + a.x * 5, z = S.z + a.z * 5; if (this.water(x, z)) { this.act = 'flee'; this.left = 2.5; this.to(x, z, 1.1); this.as('swim'); } }
    this.left -= dt; if ((this.stay -= dt) < 0) { this.stay = 40 + this.rnd() * 80; this.shore(!this.wet); } else if (this.left < 0 || (this.act === 'swim' && !this.goal.on && this.left < 11)) this.next();
    if (this.act === 'flap') { const k = Math.sin(clamp(1 - this.left, 0, 1) * Math.PI); this.anim.pose_({ ...BIRD.swim, pitch: k * .9, open: k * 1.05 }); this.anim.power = k; this.anim.rate = 1.1; } else this.anim.power = 0;
    const G = this.goal; if (this.wet) { // carried by the water
      let want = 0; if (G.on) { const dx = G.x - S.x, dz = G.z - S.z, d = Math.hypot(dx, dz), e = angle(Math.atan2(dz, dx) - this.h); this.h += clamp(e, -1.9 * dt, 1.9 * dt); want = Math.abs(e) > 1 ? .08 : Math.min(G.v, d * .8 + .05); if (d < .25) G.on = false; } S.speed += clamp(want - S.speed, -.5 * dt, .8 * dt); const nx = S.x + Math.cos(this.h) * S.speed * dt, nz = S.z + Math.sin(this.h) * S.speed * dt, w = this.water(nx, nz);
      if (w && w.depth > .05) { S.x = nx; S.z = nz; S.y += (w.y - S.y) * Math.min(1, dt * 8); g.data.y = w.y; if (S.speed > .04 || this.act === 'dabble') this.paddle += dt * (this.act === 'dabble' ? 2.6 : .5 + S.speed * 2.2); } else if (this.act === 'swim' && !this.water(G.x, G.z)) { this.wet = false; this.state = 'bank'; this.as('stand'); this.anim.reset(); } else { G.on = false; S.speed = 0; this.h += dt * 1.5; }
    } else { this.walk(dt, 5, 3, .06); const w = this.water(S.x, S.z); if (w && w.depth > .08) { this.wet = true; this.state = 'swim'; this.as('swim'); S.y = w.y; } }
    this.anim.paddle = this.paddle; if (this.act === 'preen') this.anim.extra({ head: Math.sin(this.t * 14) * .12 }); this.face(this.h);
  }
}
