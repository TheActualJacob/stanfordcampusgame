/** Rigid body and collision hull. Hulls start above the wheels' reach so kerbs are the suspension's job, not the floor's. */
import type * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { G, groups } from '../core/physics';
import type { Game, VehicleSpec } from '../core/types';
import type { Rig } from './tuning';

/** Hull corner points in vehicle space: floor, bumper line, belt line, roof. */
export function hullPoints(spec: VehicleSpec, rig: Rig): Float32Array {
  const [l, h, w] = spec.size, a = l / 2, b = w / 2, T = rig.tune, y0 = T.clear, o: number[] = [], ring = (y: number, x0: number, x1: number, z: number) => { for (const x of [x0, x1]) o.push(x, y, z, x, y, -z); };
  if (T.kind === 'car') {
    const boxy = /van|bus|fire|cart/.test(spec.cls); ring(y0, -a + .4, a - .4, b - .1); ring(y0 + .24, -a, a, b - .02); ring(h * (boxy ? .8 : .58), -a + .02, a - .04, b);
    if (boxy) ring(h, -a + .06, a - (spec.cls === 'cart' ? .5 : .25), b - .08); else ring(h, -l * .36, l * (spec.cls === 'pickup' ? .18 : .1), b - .22);
  } else if (h < .3) { ring(.17, -a + .15, a - .15, b); ring(.45, -a + .05, a - .05, b * .8); } // boards: the rider's shins, high enough to roll up a kerb
  else { ring(y0, -l * .2, l * .2, .06); ring(y0 + .36, -a + .02, a - .02, b * .4); ring(h, -l * .3, l * .3, b); }
  return new Float32Array(o);
}
export function makeBody(g: Game, spec: VehicleSpec, rig: Rig, p: THREE.Vector3Like, q: THREE.QuaternionLike): { body: RAPIER.RigidBody; col: RAPIER.Collider } {
  const R = g.physics.R, W = g.physics.world, m = spec.mass, two = rig.tune.kind !== 'car';
  const body = W.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setCcdEnabled(true).setGravityScale(0).setAdditionalMassProperties(m, { x: rig.tune.com[0], y: rig.tune.com[1], z: 0 }, { x: rig.inertia[0], y: rig.inertia[1], z: rig.inertia[2] }, { x: 0, y: 0, z: 0, w: 1 }));
  const col = W.createCollider(R.ColliderDesc.convexHull(hullPoints(spec, rig))!.setDensity(0).setFriction(two ? .45 : .28).setRestitution(.12).setCollisionGroups(groups(G.VEHICLE)).setSolverGroups(groups(G.VEHICLE, G.ALL & ~G.CHARACTER)).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(m * 40), body);
  return { body, col };
}
