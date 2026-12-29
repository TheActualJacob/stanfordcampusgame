/** Putting the player somewhere safe: on free ground, after the world there has streamed in, and back up if he ever falls through it. */
import * as THREE from 'three';
import { G, groups } from '../core/physics';
import type { Character, Game } from '../core/types';

const DOWN = { x: 0, y: -1, z: 0 }, NOROT = { x: 0, y: 0, z: 0, w: 1 }, p = new THREE.Vector3();
export class Spawn {
  /** Good places, newest last. */ private safe: { x: number; y: number; z: number; h: number }[] = []; private tick = 0; private job = 0; waiting = false; private body: import('@dimforge/rapier3d-compat').Capsule | null = null; moved: ((h: number) => void) | null = null;
  constructor(private g: Game) {}
  private free(x: number, y: number, z: number): boolean { const P = this.g.physics; this.body ??= new P.R.Capsule(.5, .3); return !P.world.intersectionWithShape({ x, y: y + .95, z }, NOROT, this.body, P.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, G.STATIC | G.VEHICLE | G.PROP)); }
  /** Standing height at a point: the terrain, or a step or deck just above it, never a roof. */
  floor(x: number, z: number): number { const h = this.g.map.height(x, z), q = this.g.physics.raycast({ x, y: h + 1.6, z }, DOWN, 3, G.GROUND | G.STATIC); return q && q.point.y > h - .1 ? q.point.y : h; }
  /** Nearest free standing spot around a point. */
  spot(x: number, z: number): THREE.Vector3 { let y = this.floor(x, z); if (this.free(x, y + .06, z)) return new THREE.Vector3(x, y, z); for (let r = 1.2; r < 16; r += 1.3) for (let k = 0; k < 8 + r; k++) { const a = k / (8 + Math.floor(r)) * 6.283 + r, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; y = this.floor(X, Z); const w = this.g.ground.waterAt(X, Z); if ((!w || w.depth < .6) && this.g.map.buildingAt(X, Z) == null && this.free(X, y + .06, Z)) return new THREE.Vector3(X, y, Z); } return new THREE.Vector3(x, this.floor(x, z), z); }
  /** Moves the player and keeps him in place until the ground there is ready. */
  async teleport(c: Character, x: number, z: number, h?: number) {
    const g = this.g, mine = ++this.job; if (!Number.isFinite(x + z)) return; if (c.vehicle) await g.characters.alight(c, { instant: true }); if (mine !== this.job) return; const at = this.spot(x, z); at.y += .08; c.move(0, 0); c.teleport(at, h); g.focus.copy(at); this.moved?.(h ?? c.heading); if (g.ground.ready(at.x, at.z, 40)) { this.waiting = false; g.player.unlock('player:teleport'); return; }
    this.waiting = true; const t0 = performance.now(); g.player.lock('player:teleport'); try { while (mine === this.job && !g.ground.ready(at.x, at.z, 40) && performance.now() - t0 < 12000) { c.move(0, 0); c.teleport(at, h); g.focus.copy(at); await new Promise(r => setTimeout(r, 40)); } if (mine === this.job && !c.vehicle) { const again = this.spot(at.x, at.z); again.y += .08; c.teleport(again, h); } } finally { if (mine === this.job) { this.waiting = false; g.player.unlock('player:teleport'); } }
  }
  /** Remembers safe ground and pulls the player out of holes. */
  update(c: Character, dt: number) {
    const g = this.g; if (this.waiting || g.interiors.current) return; const v = c.vehicle, P = v ? v.pos : c.pos, bad = !Number.isFinite(P.x + P.y + P.z), h = bad ? 0 : g.map.height(P.x, P.z);
    if (bad || P.y < h - 5.5) { const s = this.safe.pop() ?? { x: -62, y: 0, z: -330, h: 1.57 }; console.warn('[player] rescued from', bad ? 'nowhere' : P.toArray().map(n => n.toFixed(1)).join(',')); if (v && !bad) v.teleport(p.set(s.x, this.floor(s.x, s.z) + .4, s.z), s.h); else void this.teleport(c, s.x, s.z, s.h); return; }
    if ((this.tick -= dt) > 0 || c.down || c.swimming || !(v ? v.grounded : c.grounded)) return; this.tick = 1; const l = this.safe[this.safe.length - 1]; if (!l || Math.hypot(l.x - P.x, l.z - P.z) > 3) { this.safe.push({ x: P.x, y: P.y, z: P.z, h: v ? v.heading : c.heading }); if (this.safe.length > 8) this.safe.shift(); }
  }
}
