/** Fists: a three-hit string that leans towards whoever is in front. */
import * as THREE from 'three';
import { G } from '../core/physics';
import type { Character, Game } from '../core/types';
import { FIST } from './tune';
import { wrap } from './math';

const dir = new THREE.Vector3(), at = new THREE.Vector3();
export class Melee {
  private n = 0; private cool = 0; private hit = -1; private last = -9; private target: Character | null = null; private step = 0; /** Heading while swinging. */ h = 0; get busy() { return this.hit >= 0 || this.cool > .12; }
  constructor(private g: Game) {}
  /** Best person to swing at: close, and near where the player points. */
  private seek(c: Character, h: number): Character | null { let best: Character | null = null, s = 1e9; for (const o of this.g.characters.all) { if (o === c || o.dead || o.down || o.vehicle) continue; const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z, d = Math.hypot(dx, dz); if (d > FIST.seek || Math.abs(o.pos.y - c.pos.y) > 1.2) continue; const off = Math.abs(wrap(Math.atan2(dz, dx) - h)); if (off > FIST.cone && d > 1) continue; const q = d + off * 1.1; if (q < s) { s = q; best = o; } } return best; }
  swing(c: Character, h: number): boolean {
    if (this.cool > 0 || c.down || c.swimming) return false; const now = this.g.time.now; this.n = now - this.last < .95 ? (this.n + 1) % 3 : 0; this.last = now; this.target = this.seek(c, h); this.h = this.target ? Math.atan2(this.target.pos.z - c.pos.z, this.target.pos.x - c.pos.x) : h; this.cool = FIST.gap[this.n]; this.hit = FIST.hitAt; this.step = this.target ? Math.max(0, Math.hypot(this.target.pos.x - c.pos.x, this.target.pos.z - c.pos.z) - 1) : .25; c.play(this.n === 2 ? 'kick' : 'punch', { speed: 1.15 }); dir.set(Math.cos(this.h), 0, Math.sin(this.h)); this.g.events.emit('gadgetFired', { id: 'fists', from: at.copy(c.pos).setY(c.pos.y + 1.3).clone(), dir: dir.clone(), by: c }); return true;
  }
  /** Returns the speed of the step forward while a swing is in progress, or 0. */
  update(c: Character, dt: number): number {
    this.cool -= dt; if (this.hit < 0) return 0; this.hit -= dt; const go = this.step > .02 ? Math.min(FIST.lunge, this.step / Math.max(dt, this.hit + dt)) : 0; this.step -= go * dt; if (this.hit < 0) this.land(c); return go;
  }
  private land(c: Character) {
    const g = this.g, t = this.target, big = this.n === 2; dir.set(Math.cos(this.h), 0, Math.sin(this.h));
    if (t && !t.down && g.characters.all.has(t) && Math.hypot(t.pos.x - c.pos.x, t.pos.z - c.pos.z) < FIST.reach) {
      at.copy(t.pos); at.y += big ? 1 : 1.5; t.hurt(FIST.damage[this.n], c, dir); if (big || t.health < 25) t.knock(new THREE.Vector3(dir.x * 3.4, 2.3, dir.z * 3.4), 2.4); else if (!t.dead) t.play('scared', { speed: 1.4 }); g.fx.burst('stars', at, { count: big ? 7 : 4, scale: .8 }); g.fx.shake(big ? .22 : .12); g.input.rumble(big ? .7 : .35, .4, big ? 140 : 80); g.events.emit('gadgetHit', { id: 'fists', pos: at.clone(), target: t, by: c }); g.wanted.report(t.kind === 'cop' ? 'hitCop' : 'assault', t.pos); return;
    }
    at.copy(c.pos); at.y += big ? .6 : 1.1; const h = g.physics.raycast(at, dir, 1.25, G.VEHICLE | G.STATIC | G.PROP); if (!h) return; g.fx.shake(.07); g.input.rumble(.3, .3, 60); g.fx.burst('dust', h.point, { count: 2, scale: .25, color: 0xb8b2a6 }); const v = h.tag?.kind === 'vehicle' ? h.tag.ref : null; if (v && !v.remote) { v.damage(.006, h.point, c); if (v.role === 'parked' && v.alarm !== undefined && Math.random() < .35) v.alarm = 8; } g.events.emit('gadgetHit', { id: 'fists', pos: h.point, target: h.tag, by: c });
  }
}
