/** Small things lying about campus: balls on the lawns, litter on the paths. Real rigid bodies, few at a time, always in the same places. */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { MASK } from '../core/mapdata';
import { G, groups } from '../core/physics';
import { isQuiet } from '../core/quiet';
import type { Game } from '../core/types';
import type { Shots } from './shots';

export interface Kind { name: string; model: string; /** radius of a ball, or half sizes */ shape: number | [number, number, number]; mass: number; bounce: number; /** belongs in a bin */ litter?: boolean; colors: number[] }
export const KINDS: Record<string, Kind> = {
  soccer: { name: 'ball', model: 'soccer', shape: .11, mass: .42, bounce: .68, colors: [0xffffff] }, basketball: { name: 'basketball', model: 'basketball', shape: .12, mass: .6, bounce: .76, colors: [0xffffff] }, beachball: { name: 'beach ball', model: 'beachball', shape: .19, mass: .14, bounce: .7, colors: [0xffffff] },
  cup: { name: 'coffee cup', model: 'cup', shape: [.042, .058, .042], mass: .06, bounce: .15, litter: true, colors: [0xffffff, 0xf3e4c8, 0xd8ecd8] }, can: { name: 'can', model: 'can', shape: [.032, .06, .032], mass: .06, bounce: .3, litter: true, colors: [0xd8443a, 0x3a8fd8, 0x58b368, 0xf0a93a] }, bottle: { name: 'bottle', model: 'bottle', shape: [.034, .11, .034], mass: .06, bounce: .25, litter: true, colors: [0xffffff] }, paper: { name: 'paper ball', model: 'paper', shape: .042, mass: .05, bounce: .1, litter: true, colors: [0xffffff, 0xf6f0b8] }, pizza: { name: 'pizza box', model: 'pizza', shape: [.17, .02, .17], mass: .16, bounce: .05, litter: true, colors: [0xffffff] },
};
export interface Item { id: string; k: Kind; cell: number; body: RAPIER.RigidBody; pos: THREE.Vector3; prev: THREE.Vector3; q: THREE.Quaternion; qa: THREE.Quaternion; color: number; /** in somebody's hands */ held: boolean; age: number }
const CELL = 26, NEAR = 78, MAX = 26, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), LITTER = ['cup', 'can', 'bottle', 'paper', 'pizza'], rnd = (a: number, b: number, n: number) => { const x = Math.sin(a * 127.1 + b * 311.7 + n * 74.7) * 43758.5453; return x - Math.floor(x); };

export class Loose {
  readonly items = new Set<Item>(); /** cells whose thing was tidied away or taken */ private empty = new Set<number>(); private live = new Map<number, Item>(); private at = 0; private tick = 0;
  constructor(private g: Game) {}
  add(id: string, x: number, z: number, y?: number, cell = -1): Item | null {
    const k = KINDS[id]; if (!k) return null; const P = this.g.physics, R = P.R, ball = typeof k.shape === 'number', up = ball ? (k.shape as number) : (k.shape as number[])[1], h = y ?? (P.groundY(x, z) ?? this.g.map.height(x, z)) + up + .02, s = k.shape as [number, number, number];
    const body = P.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, h, z).setLinearDamping(ball ? .22 : .4).setAngularDamping(ball ? .5 : 1.6).setCcdEnabled(true)), d = (ball ? R.ColliderDesc.ball(k.shape as number) : k.model === 'pizza' ? R.ColliderDesc.cuboid(...s) : R.ColliderDesc.cylinder(s[1], s[0])).setMass(k.mass).setRestitution(k.bounce).setFriction(.7).setCollisionGroups(groups(G.PROP)); 
    const it: Item = { id, k, cell, body, pos: new THREE.Vector3(x, h, z), prev: new THREE.Vector3(x, h, z), q: new THREE.Quaternion(), qa: new THREE.Quaternion(), color: k.colors[Math.floor(rnd(x, z, 5) * k.colors.length)], held: false, age: 0 }; P.tag(P.world.createCollider(d, body), { kind: 'prop', ref: it, name: id }); if (!ball && k.model !== 'pizza') { Q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, rnd(x, z, 7) * 6.28)); body.setRotation(Q, true); } this.items.add(it); if (cell >= 0) this.live.set(cell, it); return it;
  }
  remove(it: Item, forGood = false) { if (!this.items.delete(it)) return; this.g.physics.removeBody(it.body); if (it.cell >= 0) { this.live.delete(it.cell); if (forGood) this.empty.add(it.cell); } }
  /** One map cell per frame: is there something here, and may it be here? */
  update() {
    const g = this.g, f = g.focus, n = Math.ceil(NEAR / CELL); if (g.interiors.current) return; for (const it of this.items) { if (!it.held && Math.hypot(it.pos.x - f.x, it.pos.z - f.z) > NEAR + 30) { this.remove(it); break; } } if (this.items.size >= MAX) return;
    const w = 2 * n + 1, i = this.at++ % (w * w), cx = Math.floor(f.x / CELL) - n + (i % w), cz = Math.floor(f.z / CELL) - n + Math.floor(i / w), cell = (cx + 4096) * 8192 + cz + 4096; if (this.empty.has(cell) || this.live.has(cell)) return; const r = rnd(cx, cz, 1); if (r > .34) return;
    const x = (cx + .1 + .8 * rnd(cx, cz, 2)) * CELL, z = (cz + .1 + .8 * rnd(cx, cz, 3)) * CELL, d = Math.hypot(x - f.x, z - f.z); if (d > NEAR || d < 14 || isQuiet(x, z, 12) || !g.ground.ready(x, z, 2) || g.map.onEdge(x, z, MASK.drive, 1.5) || g.ground.waterAt(x, z)) return; const y = g.physics.groundY(x, z), h = g.map.height(x, z); if (y === null || Math.abs(y - h) > .5) return; // on a roof or a table: leave it
    const s = g.ground.surfaceAt(x, z), lawn = s === 'grass' || s === 'turf', q = rnd(cx, cz, 4); if (lawn ? r > .16 : s !== 'concrete' && s !== 'brick') return; this.add(lawn ? (q < .3 ? 'soccer' : q < .42 ? 'beachball' : q < .5 ? 'basketball' : q < .7 ? 'cup' : 'can') : LITTER[Math.floor(q * LITTER.length)], x, z, undefined, cell);
  }
  /** After physics: remember both ends of the step, float on water, come to rest. */
  postFixed(dt: number) {
    this.tick++; for (const it of this.items) { it.prev.copy(it.pos); it.qa.copy(it.q); it.age += dt; if (it.body.isSleeping()) continue; const t = it.body.translation(), r = it.body.rotation(); it.pos.set(t.x, t.y, t.z); it.q.set(r.x, r.y, r.z, r.w); if (it.pos.y < -200 || !Number.isFinite(t.x + t.y + t.z)) { this.remove(it); continue; } if (it.held) continue;
      const w = (this.tick + it.id.length) % 3 ? null : this.g.ground.waterAt(t.x, t.z); if (w && t.y < w.y) { const v = it.body.linvel(), k = Math.min(1, dt * 3 * 4); it.body.setLinvel({ x: v.x * (1 - k * .4), y: v.y + (Math.min(1.2, (w.y - t.y) * 9) + .4 - v.y) * k, z: v.z * (1 - k * .4) }, true); } }
  }
  draw(s: Shots) { const a = this.g.time.alpha, f = this.g.focus; for (const it of this.items) if (Math.abs(it.pos.x - f.x) + Math.abs(it.pos.z - f.z) < 95) s.put(it.k.model, M.compose(P.lerpVectors(it.prev, it.pos, a), Q.slerpQuaternions(it.qa, it.q, a), ONE), it.color); }
}
