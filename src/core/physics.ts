import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { WORLD, type MapData } from './mapdata';

/** Collision groups. Membership bit + which groups it collides with. */
export const G = { GROUND: 1, STATIC: 2, VEHICLE: 4, CHARACTER: 8, PROP: 16, RAGDOLL: 32, PROJECTILE: 64, SENSOR: 128, ALL: 0xffff } as const;
export const groups = (member: number, filter: number = G.ALL) => ((member & 0xffff) << 16) | (filter & 0xffff);
export interface Tag { kind: 'ground' | 'static' | 'vehicle' | 'character' | 'prop' | 'ragdoll' | 'projectile' | 'sensor'; ref?: any; surface?: string; name?: string }
export interface RayHit { point: THREE.Vector3; normal: THREE.Vector3; dist: number; collider: RAPIER.Collider; tag: Tag | undefined }

export const FIXED_DT = 1 / 60;
export class Physics {
  R = RAPIER; world!: RAPIER.World; queue!: RAPIER.EventQueue;
  private tags = new Map<number, Tag>();
  /** Called for contact forces above a collider's threshold: (a, b, magnitude N, collider handles). Set collider.setActiveEvents(CONTACT_FORCE_EVENTS). */
  onContactForce: ((a: Tag | undefined, b: Tag | undefined, force: number, ha: number, hb: number) => void)[] = [];
  onSensor: ((a: Tag | undefined, b: Tag | undefined, started: boolean, ha: number, hb: number) => void)[] = [];

  async init(map: MapData) {
    await RAPIER.init(); this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); this.world.timestep = FIXED_DT; this.queue = new RAPIER.EventQueue(true);
    const n = WORLD.n, H = new Float32Array(n * n); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) H[i * n + j] = map.heights[j * n + i]; // column-major, rows = z
    // Rapier misses vertical rays that run exactly along a grid line. Half a millimetre of offset keeps those lines away from round coordinates.
    const d = RAPIER.ColliderDesc.heightfield(n - 1, n - 1, H, { x: WORLD.size, y: 1, z: WORLD.size }).setTranslation(WORLD.x0 + WORLD.size / 2 + 4.3e-4, 0, WORLD.z0 + WORLD.size / 2 + 7.1e-4).setFriction(1).setCollisionGroups(groups(G.GROUND));
    this.tag(this.world.createCollider(d), { kind: 'ground' });
    // invisible world border
    const c = [WORLD.x0 + WORLD.size / 2, WORLD.z0 + WORLD.size / 2], s = WORLD.size / 2 - 12; for (const [x, z, a, b] of [[s, 0, 2, s], [-s, 0, 2, s], [0, s, s, 2], [0, -s, s, 2]]) this.tag(this.world.createCollider(RAPIER.ColliderDesc.cuboid(a, 400, b).setTranslation(c[0] + x, 200, c[1] + z).setCollisionGroups(groups(G.STATIC))), { kind: 'static', name: 'border' });
  }
  tag(c: RAPIER.Collider, t: Tag) { this.tags.set(c.handle, t); return c; }
  tagOf(c: RAPIER.Collider | number): Tag | undefined { return this.tags.get(typeof c === 'number' ? c : c.handle); }
  removeCollider(c: RAPIER.Collider) { this.tags.delete(c.handle); this.world.removeCollider(c, false); }
  removeBody(b: RAPIER.RigidBody) { for (let i = 0; i < b.numColliders(); i++) this.tags.delete(b.collider(i).handle); this.world.removeRigidBody(b); }
  /** Static triangle mesh (buildings, bridges, landmarks). World-space vertices. */
  addTrimesh(verts: Float32Array, indices: Uint32Array, tag: Tag = { kind: 'static' }, member: number = G.STATIC): RAPIER.Collider { return this.tag(this.world.createCollider(RAPIER.ColliderDesc.trimesh(verts, indices).setFriction(.9).setCollisionGroups(groups(member))), tag); }
  addBox(center: THREE.Vector3Like, half: THREE.Vector3Like, rotY = 0, tag: Tag = { kind: 'static' }): RAPIER.Collider { return this.tag(this.world.createCollider(RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(center.x, center.y, center.z).setRotation({ x: 0, y: Math.sin(rotY / 2), z: 0, w: Math.cos(rotY / 2) }).setCollisionGroups(groups(G.STATIC))), tag); }
  step() {
    this.world.step(this.queue);
    this.queue.drainContactForceEvents(e => { const a = e.collider1(), b = e.collider2(), f = e.maxForceMagnitude(); for (const cb of this.onContactForce) cb(this.tags.get(a), this.tags.get(b), f, a, b); });
    this.queue.drainCollisionEvents((a, b, s) => { for (const cb of this.onSensor) cb(this.tags.get(a), this.tags.get(b), s, a, b); });
  }
  raycast(from: THREE.Vector3Like, dir: THREE.Vector3Like, max: number, filter: number = G.GROUND | G.STATIC | G.VEHICLE | G.PROP | G.CHARACTER, excludeBody?: RAPIER.RigidBody | null, solid = true): RayHit | null {
    const h = this.world.castRayAndGetNormal(new RAPIER.Ray(from, dir), max, solid, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, filter), undefined, excludeBody ?? undefined); if (!h) return null; const t = h.timeOfImpact;
    return { point: new THREE.Vector3(from.x + dir.x * t, from.y + dir.y * t, from.z + dir.z * t), normal: new THREE.Vector3(h.normal.x, h.normal.y, h.normal.z), dist: t, collider: h.collider, tag: this.tags.get(h.collider.handle) };
  }
  spherecast(from: THREE.Vector3Like, dir: THREE.Vector3Like, radius: number, max: number, filter: number = G.GROUND | G.STATIC, excludeBody?: RAPIER.RigidBody | null): number | null { const h = this.world.castShape(from, { x: 0, y: 0, z: 0, w: 1 }, dir, new RAPIER.Ball(radius), 0, max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, filter), undefined, excludeBody ?? undefined); return h ? h.time_of_impact : null; }
  /** Highest walkable surface (terrain, bridge, steps) at or below y + up. */
  groundY(x: number, z: number, y = 1000, up = 1.2): number | null { const h = this.raycast({ x, y: y + up, z }, { x: 0, y: -1, z: 0 }, 2000, G.GROUND | G.STATIC); return h ? h.point.y : null; }
}
