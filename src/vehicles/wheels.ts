/** Wheel contacts: suspension rays against the world, with cached planes for distant vehicles, plus staggered surface lookups. */
import type RAPIER from '@dimforge/rapier3d-compat';
import { G, groups } from '../core/physics';
import type { Game, Surface } from '../core/types';
import type { WheelView } from './contract';
import { known } from './tyres';

export class Wheel implements WheelView {
  // view
  y = 0; steer = 0; roll = 0; onGround = false; slip = 0; surface: Surface = 'asphalt';
  // contact
  /** distance from the ray start to the ground */ d = 0; nx = 0; ny = 1; nz = 0; px = 0; py = 0; pz = 0; has = false;
  // dynamics
  /** compression incl. static sag, m */ comp = 0; load = 0; /** rad/s */ spin = 0; /** wheelspin or lock 0..1 */ skid = 0; lastN = 0;
  constructor(public x: number, public z: number, public radius: number, public front: boolean, public skidKey: string) {}
}
const HIT = groups(0xffff, G.GROUND | G.STATIC), NO_SENSORS = 8; // QueryFilterFlags.EXCLUDE_SENSORS

export class Contacts {
  private ray: RAPIER.Ray; private tick = 0;
  constructor(private g: Game) { this.ray = new g.physics.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }); }
  next() { this.tick++; }
  /**
   * Casts one wheel ray. With `every` > 1 the ray is only cast every n-th step (staggered by `phase`); in between the last ground plane is reused.
   * Fills d, normal, point and `has`.
   */
  cast(w: Wheel, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, every: number, phase: number): void {
    if (every > 1 && w.has && (this.tick + phase) % every) {
      const k = dx * w.nx + dy * w.ny + dz * w.nz; if (k < -.2) { const t = ((w.px - ox) * w.nx + (w.py - oy) * w.ny + (w.pz - oz) * w.nz) / k; if (t >= 0 && t <= max) { w.d = t; return; } if (t > max) { w.has = false; return; } }
    }
    const r = this.ray; r.origin.x = ox; r.origin.y = oy; r.origin.z = oz; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz;
    const W = this.g.physics.world; let h = W.castRayAndGetNormal(r, max, true, NO_SENSORS, HIT);
    // Rapier's heightfield has hairline gaps along its grid lines, so a miss counts only if a ray a few millimetres away misses too
    if (!h) { r.origin.x = ox += .0037; r.origin.z = oz += .0023; h = W.castRayAndGetNormal(r, max, true, NO_SENSORS, HIT); }
    if (!h || h.normal.y < .15) { w.has = false; return; }
    const t = h.timeOfImpact, n = h.normal; w.has = true; w.d = t; w.nx = n.x; w.ny = n.y; w.nz = n.z; w.px = ox + dx * t; w.py = oy + dy * t; w.pz = oz + dz * t;
    if ((this.tick + phase) % (4 * every) === 0) { const tag = this.g.physics.tagOf(h.collider); w.surface = !tag || tag.kind === 'ground' ? this.g.ground.surfaceAt(w.px, w.pz, w.py) : known(tag.surface); }
  }
}
