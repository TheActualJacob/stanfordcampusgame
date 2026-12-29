/** Keeps the camera out of walls, hills and parked cars. A sphere big enough to hold the near plane is swept along the boom. */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { G, groups } from '../core/physics';
import type { Game } from '../core/types';
import { CAM } from './tune';
import { ease } from './math';

const NOROT = { x: 0, y: 0, z: 0, w: 1 }, d = new THREE.Vector3(), w = new THREE.Vector3(), MASK = groups(0xffff, G.GROUND | G.STATIC | G.VEHICLE);
export class Boom {
  /** Current fraction-free length in metres. */ len = 3; private clear = 0; private balls = new Map<number, RAPIER.Ball>();
  constructor(private g: Game) {}
  private ball(r: number) { let b = this.balls.get(r); if (!b) this.balls.set(r, (b = new this.g.physics.R.Ball(r))); return b; }
  /** Moving traffic does not push the camera; standing cars and walls do. */
  private solid = (c: RAPIER.Collider) => { const t = this.g.physics.tagOf(c); if (t?.kind !== 'vehicle') return t?.name !== 'border'; const v = t.ref; return !!v && Math.abs(v.speed) < 1.2 && !v.occupants?.[0]; };
  cast(from: THREE.Vector3, dir: THREE.Vector3, r: number, max: number, skip: RAPIER.RigidBody | null): number { if (max <= 0) return 0; const h = this.g.physics.world.castShape(from, NOROT, dir, this.ball(r), 0, max, true, this.g.physics.R.QueryFilterFlags.EXCLUDE_SENSORS, MASK, undefined, skip ?? undefined, this.solid); return h ? h.time_of_impact : max; }
  /** Length allowed along `dir` this frame. Shortens before the wall arrives, never clips, and lengthens slowly. */
  update(from: THREE.Vector3, dir: THREE.Vector3, want: number, skip: RAPIER.RigidBody | null, dt: number, look: number): number {
    const R = CAM.radius, hit = this.cast(from, dir, R, want, skip); let soft = want;
    // whiskers: feel the walls to both sides, more on the side the camera is swinging to
    for (let k = -2; k <= 2; k++) { if (!k) continue; const a = k * .2, cs = Math.cos(a), sn = Math.sin(a); w.set(dir.x * cs - dir.z * sn, dir.y, dir.x * sn + dir.z * cs); const h = this.cast(from, w, R * .7, want, skip); if (h < want) { const weight = (Math.abs(k) === 1 ? .6 : .28) * (look * k > 0 ? 1.25 : .8); soft = Math.min(soft, want + (h - want) * Math.min(1, weight)); } }
    const to = Math.min(hit, soft); if (hit < this.len) { this.len = Math.max(.02, hit); this.clear = 0; } else if (to < this.len) { this.len += (to - this.len) * ease(dt, .12); this.clear = 0; } else { this.clear += dt; if (this.clear > .12) this.len += (to - this.len) * ease(dt, .38); } return this.len;
  }
  /** Is a straight line free of buildings and ground? */
  sees(a: THREE.Vector3, b: THREE.Vector3): boolean { d.copy(b).sub(a); const l = d.length(); if (l < .01) return true; d.multiplyScalar(1 / l); return !this.g.physics.raycast(a, d, l - .3, G.GROUND | G.STATIC); }
}
