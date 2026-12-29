/** Banana skins on the ground, waiting. */
import * as THREE from 'three';
import type { Character, Game } from '../core/types';
import type { React } from './react';
import type { Shots } from './shots';
interface Peel { pos: THREE.Vector3; m: THREE.Matrix4; by: Character; real: boolean; born: number }
const Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(1.5, 1.5, 1.5), spin = new THREE.Quaternion();
export class Peels {
  readonly list: Peel[] = []; private odd = 0;
  constructor(private g: Game, private react: React) {}
  drop(at: THREE.Vector3, n: THREE.Vector3, by: Character, real: boolean) { if (this.list.length >= 24) this.list.shift(); Q.setFromUnitVectors(UP, n).multiply(spin.setFromAxisAngle(UP, Math.random() * 6.28)); this.list.push({ pos: at.clone(), m: new THREE.Matrix4().compose(at, Q, S), by, real, born: this.g.time.now }); }
  fixed() {
    if (!this.list.length || ++this.odd % 2) return; const now = this.g.time.now; for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i], age = now - p.born; if (age > 240) { this.list.splice(i, 1); continue; } let used = false;
      for (const c of this.g.characters.all) { if (c.vehicle || c.down || c.dead || (c === p.by && age < 1.2)) continue; const dx = c.pos.x - p.pos.x, dz = c.pos.z - p.pos.z; if (dx * dx + dz * dz > .13 || Math.abs(c.pos.y - p.pos.y) > .5 || Math.hypot(c.vel.x, c.vel.z) < .5) continue; if (c.remote && !p.real) continue; this.react.slip(c, p.by, p.real || c === this.g.player.char); used = true; break; }
      if (!used) for (const v of this.g.vehicles.all) { const dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z; if (dx * dx + dz * dz > 40 || Math.abs(v.speed) < 2 || Math.abs(v.pos.y - p.pos.y) > 1) continue; const c = Math.cos(v.heading), s = Math.sin(v.heading), f = dx * c + dz * s, r = -dx * s + dz * c; if (Math.abs(f) > v.spec.size[0] / 2 || Math.abs(r) > v.spec.size[2] / 2) continue; if (!v.remote) this.react.skid(v, p.by); used = true; break; }
      if (used) { this.g.fx.burst('debris', p.pos, { count: 3, scale: .8, color: 0xedc02a }); this.list.splice(i, 1); }
    }
  }
  draw(s: Shots) { const f = this.g.focus; for (const p of this.list) if (Math.abs(p.pos.x - f.x) + Math.abs(p.pos.z - f.z) < 140) s.put('peel', p.m, 0xffffff); }
}
