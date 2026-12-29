/** Low walls, railings, planters, car bonnets: finds an edge in front and carries the body over or onto it. */
import * as THREE from 'three';
import { G } from '../core/physics';
import type { Character, Game } from '../core/types';
import { VAULT } from './tune';
import { clamp, smooth } from './math';

export interface Ledge { kind: 'vault' | 'mantle' | 'climb'; height: number; top: number; land: THREE.Vector3; secs: number }
const SOLID = G.GROUND | G.STATIC | G.PROP | G.VEHICLE, from = new THREE.Vector3(), dir = new THREE.Vector3(), DOWN = { x: 0, y: -1, z: 0 }, p = new THREE.Vector3();

export class Climb {
  active: Ledge | null = null; private t = 0; private a = new THREE.Vector3(); private h = 0;
  constructor(private g: Game) {}
  /** What is in front of the feet, or null. */
  probe(c: Character, h: number, speed: number, tall: boolean): Ledge | null {
    const P = this.g.physics, reach = VAULT.reach + speed * .1; dir.set(Math.cos(h), 0, Math.sin(h)); let hit: ReturnType<typeof P.raycast> = null, d = 1e9;
    for (const y of [.38, .8, 1.25]) { if (y > 1 && !tall) continue; from.set(c.pos.x, c.pos.y + y, c.pos.z); const q = P.raycast(from, dir, reach + .3, SOLID); if (q && Math.abs(q.normal.y) < .5 && -(q.normal.x * dir.x + q.normal.z * dir.z) > .55 && q.dist < d) { hit = q; d = q.dist; } }
    if (!hit || (hit.tag?.kind === 'vehicle' && Math.abs(hit.tag.ref?.speed ?? 0) > 1.5)) return null;
    const limit = tall ? VAULT.climb : VAULT.vault; from.set(c.pos.x + dir.x * (d + .12), c.pos.y + limit + .35, c.pos.z + dir.z * (d + .12)); const top = P.raycast(from, DOWN, limit + .35, SOLID); if (!top || top.normal.y < .7) return null; const height = top.point.y - c.pos.y; if (height < VAULT.min || height > limit) return null;
    // head room over the edge
    from.set(c.pos.x, top.point.y + .5, c.pos.z); if (P.raycast(from, dir, d + .7, SOLID)) return null; from.set(c.pos.x, c.pos.y + .9, c.pos.z); if (P.raycast(from, { x: 0, y: 1, z: 0 }, height + .9, G.STATIC)) return null;
    // how deep is it?
    let depth = 9; for (let k = .3; k <= VAULT.thick + .5; k += .15) { from.set(c.pos.x + dir.x * (d + k), top.point.y + .4, c.pos.z + dir.z * (d + k)); const q = P.raycast(from, DOWN, 3.2, SOLID); if (!q || q.point.y < top.point.y - .3) { depth = k; break; } }
    if (height <= VAULT.vault && depth <= VAULT.thick) { const o = d + depth + .42; from.set(c.pos.x + dir.x * o, top.point.y + .5, c.pos.z + dir.z * o); const q = P.raycast(from, DOWN, 3.4, SOLID); if (q && q.normal.y > .6 && !P.raycast(p.set(c.pos.x, top.point.y + .55, c.pos.z), dir, o + .3, SOLID)) return { kind: 'vault', height, top: top.point.y, land: new THREE.Vector3(from.x, Math.max(q.point.y, top.point.y - 1.6), from.z), secs: .46 + height * .12 }; }
    const o = d + .42; return { kind: height > 1.2 ? 'climb' : 'mantle', height, top: top.point.y, land: new THREE.Vector3(c.pos.x + dir.x * o, top.point.y + .02, c.pos.z + dir.z * o), secs: .32 + height * .28 };
  }
  start(c: Character, l: Ledge, h: number) { this.active = l; this.t = 0; this.a.copy(c.pos); this.h = h; c.data.climb = { kind: l.kind, t: 0 }; c.move(0, 0); }
  /** Returns true on the frame it finishes. */
  update(c: Character, dt: number): boolean {
    const l = this.active; if (!l) return false; if (c.down || c.vehicle) { this.stop(c); return false; } this.t += dt; const u = clamp(this.t / l.secs, 0, 1); c.data.climb.t = u; let across: number, y: number;
    if (l.kind === 'vault') { across = u; const lift = Math.sin(clamp(u / .55, 0, 1) * Math.PI / 2), fall = smooth((u - .5) / .5); y = this.a.y + (l.top - .22 - this.a.y) * lift; y += (l.land.y - y) * fall; } else { const up = smooth(u / .68); across = smooth((u - .45) / .55); y = this.a.y + (l.land.y - this.a.y) * up; }
    p.set(this.a.x + (l.land.x - this.a.x) * across, y, this.a.z + (l.land.z - this.a.z) * across); c.teleport(p, this.h); if (u < 1) return false; this.stop(c); return true;
  }
  stop(c: Character) { this.active = null; delete c.data.climb; }
}
