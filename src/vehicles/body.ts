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
/**
 * What cargo and other loose props collide with on a vehicle that has a load area. Its ordinary hull is convex and would fill the bed, so for props
 * the vehicle is a floor, four walls, the block in front of them and the chassis below.
 */
function loadShapes(R: typeof RAPIER, spec: VehicleSpec, rig: Rig): RAPIER.ColliderDesc[] {
  const L = spec.load!, [x, y] = L.pos, [l, h, w] = L.size, [sl, sh, sw] = spec.size, t = spec.cls === 'pickup' || L.roof ? .1 : .03, W = L.walls, out: RAPIER.ColliderDesc[] = [], a = sl / 2, b = sw / 2, two = rig.tune.kind !== 'car';
  const box = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number) => out.push(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz)), hull = (p: number[]) => { const d = R.ColliderDesc.convexHull(new Float32Array(p)); if (d) out.push(d); }, ring = (p: number[], ry: number, x0: number, x1: number, z: number) => { for (const q of [x0, x1]) p.push(q, ry, z, q, ry, -z); };
  const thick = two ? .04 : .12; box(x, y - thick, 0, l / 2 + t, thick, w / 2 + t); // floor
  const wall = (k: number, cx: number, cz: number, hx: number, hz: number) => { if (k > 0) box(cx, y + k / 2, cz, hx, k / 2, hz); };
  wall(W.front, x + l / 2 + t / 2, 0, t / 2, w / 2 + t); wall(W.rear, x - l / 2 - t / 2, 0, t / 2, w / 2 + t); wall(W.left, x, -w / 2 - t / 2, l / 2, t / 2); wall(W.right, x, w / 2 + t / 2, l / 2, t / 2); if (L.roof) box(x, y + h + t / 2, 0, l / 2 + t, t / 2, w / 2 + t);
  const p: number[] = [], y0 = rig.tune.clear, top = y - 2 * thick, front = x + l / 2 + t;
  if (two) { const mid = Math.min(y0 + .36, top), c: number[] = []; ring(p, y0, -sl * .2, sl * .2, .06); ring(p, mid, -a + .02, a - .02, b * .4); hull(p); ring(c, mid, front, a - .02, b * .4); ring(c, sh, front, sl * .3, b); hull(c); return out; } // frame below the rack, saddle and handlebar in front of it
  ring(p, y0, -a + .4, a - .4, b - .1); ring(p, Math.min(y0 + .24, top), -a, a, b - .02); if (top > y0 + .3) ring(p, top, -a + .02, a - .04, b); hull(p); // chassis
  if (spec.cls !== 'cart') { const c: number[] = [], belt = sh * (L.roof ? .8 : .58); ring(c, top, front, a - .04, b - .02); ring(c, belt, front, a - .04, b); ring(c, sh, front, L.roof ? a - .25 : sl * .18, b - .15); hull(c); } // cab
  return out;
}
export function makeBody(g: Game, spec: VehicleSpec, rig: Rig, p: THREE.Vector3Like, q: THREE.QuaternionLike): { body: RAPIER.RigidBody; col: RAPIER.Collider; lying: RAPIER.Collider | null; bed: RAPIER.Collider[] } {
  const R = g.physics.R, W = g.physics.world, m = spec.mass, two = rig.tune.kind !== 'car', people = G.CHARACTER; // people are not hit by physics, see people.ts
  const body = W.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setCcdEnabled(!spec.load).setGravityScale(0).setAdditionalMassProperties(m, { x: rig.tune.com[0], y: rig.tune.com[1], z: 0 }, { x: rig.inertia[0], y: rig.inertia[1], z: rig.inertia[2] }, { x: 0, y: 0, z: 0, w: 1 }));
  const add = (d: RAPIER.ColliderDesc, against: number) => W.createCollider(d.setDensity(0).setFriction(two ? .45 : .28).setRestitution(.12).setCollisionGroups(groups(G.VEHICLE, against)).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(m * 40), body), all = G.ALL & ~people, rest = spec.load ? all & ~G.PROP : all;
  const col = add(R.ColliderDesc.convexHull(hullPoints(spec, rig))!, rest), lying = two ? add(R.ColliderDesc.convexHull(lyingPoints(spec, rig))!, all) : null; lying?.setEnabled(false);
  const bed = spec.load ? loadShapes(R, spec, rig).map(d => { const c = add(d, G.PROP); c.setFriction(.6); c.setRestitution(0); return c; }) : []; return { body, col, lying, bed };
}
