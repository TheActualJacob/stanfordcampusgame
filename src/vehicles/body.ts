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
/** The part of a two-wheeler below its hull. Solid only while it lies on the ground: wheels (or a board's deck) then rest on things instead of sinking in. */
export function lyingPoints(spec: VehicleSpec, rig: Rig): Float32Array {
  const [l, h, w] = spec.size, T = rig.tune, o: number[] = []; if (h < .3) { for (const x of [-l / 2, l / 2]) for (const y of [0, h]) for (const z of [-w / 2, w / 2]) o.push(x, y, z); return new Float32Array(o); }
  const r = T.radius, z = Math.max(.03, T.tyre / 2); for (const x of T.axle) for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; for (const s of [-z, z]) o.push(x + Math.cos(a) * r, r + Math.sin(a) * r, s); } return new Float32Array(o);
}
export function makeBody(g: Game, spec: VehicleSpec, rig: Rig, p: THREE.Vector3Like, q: THREE.QuaternionLike): { body: RAPIER.RigidBody; col: RAPIER.Collider; lying: RAPIER.Collider | null } {
  const R = g.physics.R, W = g.physics.world, m = spec.mass, two = rig.tune.kind !== 'car';
  const body = W.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setCcdEnabled(true).setGravityScale(0).setAdditionalMassProperties(m, { x: rig.tune.com[0], y: rig.tune.com[1], z: 0 }, { x: rig.inertia[0], y: rig.inertia[1], z: rig.inertia[2] }, { x: 0, y: 0, z: 0, w: 1 }));
  const add = (points: Float32Array, on: boolean) => W.createCollider(R.ColliderDesc.convexHull(points)!.setDensity(0).setFriction(two ? .45 : .28).setRestitution(.12).setCollisionGroups(groups(G.VEHICLE, G.ALL & ~G.CHARACTER)).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(m * 40).setEnabled(on), body);
  return { body, col: add(hullPoints(spec, rig), true), lying: two ? add(lyingPoints(spec, rig), false) : null };
}
