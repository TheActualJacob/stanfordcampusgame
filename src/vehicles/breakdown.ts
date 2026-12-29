/**
 * What happens at zero health (docs/PLAY.md, rule 5): a cloud of steam, a wheel rolls away, the vehicle coasts to a stop and everyone climbs out by
 * themselves. Nothing nearby is harmed. The model opens the bonnet when it sees `wrecked`; the hiss, the stuck horn and the rest of the noise are
 * audio's answer to the event `vehicleWrecked`.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, groups } from '../core/physics';
import type { FxApi, Game } from '../core/types';
import type { VehicleImpl } from './vehicle';

/** Seconds after the breakdown. */ export const BREAKDOWN = { out: .6, outGap: .4, outLatest: 7, steam: 16, wheelLife: 45 };
/** Name of the tag on a wheel that rolls away; crashes with it are ignored. */ export const LOOSE_WHEEL = 'loose wheel';
const P = new THREE.Vector3(), D = new THREE.Vector3(), UP = new THREE.Vector3(0, 1.8, 0);
const RUBBER = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: .92 }), RIM = new THREE.MeshStandardMaterial({ color: 0x9ea2a6, roughness: .38, metalness: .75, side: THREE.DoubleSide }), shapes = new Map<string, [THREE.BufferGeometry, THREE.BufferGeometry]>();
/** A wheel to look at while it rolls away: tyre with round shoulders and a spoked rim, axle along Z. The wheels of the real models are baked into one shared buffer. */
function wheelMesh(r: number, wide: number): THREE.Group {
  const key = `${r},${wide}`; let g = shapes.get(key); if (!g) {
    const thin = wide < .1, k = thin ? r - wide * .9 : r * .66, b = wide / 2, ring = (p: [number, number][], n: number) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), n).rotateX(Math.PI / 2), spokes = Array.from({ length: thin ? 14 : 5 }, (_, i, a = i * 2 * Math.PI / (thin ? 14 : 5)) => new THREE.BoxGeometry(k, thin ? .004 : r * .16, thin ? .004 : wide * .16).translate(k / 2, 0, thin ? 0 : wide * .22).rotateZ(a));
    const tyre = ring([[k, -b * .8], [k + (r - k) * .5, -b], [r - (r - k) * .16, -b * .92], [r, -b * .66], [r, b * .66], [r - (r - k) * .16, b * .92], [k + (r - k) * .5, b], [k, b * .8]], 28), barrel = ring([[k, -b * .82], [k * .93, -b * .7], [k * .93, b * .7], [k, b * .82]], 28), hub = new THREE.CylinderGeometry(thin ? .02 : r * .17, thin ? .02 : r * .17, thin ? .06 : wide * .5, 12).rotateX(Math.PI / 2); shapes.set(key, (g = [tyre, mergeGeometries([barrel, hub, ...spokes, ...(thin ? [] : [new THREE.CylinderGeometry(k * .95, k * .95, .015, 24).rotateX(Math.PI / 2).translate(0, 0, wide * .1)])].map(q => q.index ? q.toNonIndexed() : q))!]));
  }
  const o = new THREE.Group(); o.name = LOOSE_WHEEL; o.add(new THREE.Mesh(g[0], RUBBER), new THREE.Mesh(g[1], RIM)); for (const m of o.children) m.castShadow = m.receiveShadow = true; return o;
}

/** A wheel on its own: a small rolling body. */
class LooseWheel {
  private body: RAPIER.RigidBody; private mesh: THREE.Object3D; private from = new THREE.Vector3(); private to = new THREE.Vector3(); private qa = new THREE.Quaternion(); private qb = new THREE.Quaternion(); age = 0;
  constructor(private g: Game, v: VehicleImpl, at: THREE.Vector3, side: number) {
    const R = g.physics.R, T = v.rig.tune, r = T.radius, half = Math.max(.03, T.tyre / 2), sp = Math.sign(v.speed || 1) * Math.min(24, Math.max(3.2, Math.abs(v.speed) * 1.08));
    this.mesh = wheelMesh(r, Math.max(.05, T.tyre)); g.scene.add(this.mesh);
    const q = v.quat, ax = P.set(1, 0, 0).applyQuaternion(q), az = D.set(0, 0, 1).applyQuaternion(q), out = .9 * side, vy = Math.max(0, v.vel.y) + 1.1;
    this.body = g.physics.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setRotation(q).setLinvel(ax.x * sp + az.x * out, vy, ax.z * sp + az.z * out).setAngvel({ x: -az.x * sp / r, y: -az.y * sp / r, z: -az.z * sp / r }).setLinearDamping(.12).setAngularDamping(.12).setDominanceGroup(-9).setCcdEnabled(true)); // bounces off things without ever pushing them
    g.physics.tag(g.physics.world.createCollider(R.ColliderDesc.roundCylinder(Math.max(.01, half - .02), r - .02, .02).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }).setMass(4).setFriction(.9).setRestitution(.45).setCollisionGroups(groups(G.PROP)), this.body), { kind: 'prop', name: LOOSE_WHEEL });
    this.to.copy(at); this.from.copy(at); this.qa.copy(q); this.qb.copy(q); this.mesh.position.copy(at); this.mesh.quaternion.copy(q);
  }
  get pos() { return this.to; }
  fixed(dt: number) { this.age += dt; this.from.copy(this.to); this.qa.copy(this.qb); const p = this.body.translation(), q = this.body.rotation(); this.to.set(p.x, p.y, p.z); this.qb.set(q.x, q.y, q.z, q.w); }
  update(alpha: number) { this.mesh.position.lerpVectors(this.from, this.to, alpha); this.mesh.quaternion.slerpQuaternions(this.qa, this.qb, alpha); }
  dispose() { this.g.scene.remove(this.mesh); this.g.physics.removeBody(this.body); }
}

export class Breakdown {
  /** seconds since it broke down, -1 while it runs */ t = -1; wheel: LooseWheel | null = null;
  private lost = false; private still = 0; private outAt = Infinity; private left = false; private cloud: ReturnType<FxApi['emitter']> | null = null; /** 1 → 0 as the engine cools */ private steam = 0;
  constructor(private g: Game, private v: VehicleImpl) {}

  /** `hot`: there is an engine to boil over. */
  start(hot: boolean) {
    const v = this.v; this.stop(); this.t = 0; this.outAt = Infinity; this.left = false; this.still = 0; this.lost = false; this.steam = +hot; if (hot) this.g.fx.burst('steam', this.nose(P), { count: 34, scale: 2.2, dir: UP });
    if (!v.isTwo) this.loseWheel(); // at once: a broken-down model without a marked wheel hides one of its own choice
  }
  /** Repaired, moved elsewhere or removed: everything back in its place. */
  stop() { this.t = -1; this.steam = 0; this.cloud?.stop(); this.cloud = null; this.wheel?.dispose(); this.wheel = null; const v = this.v; v.parts.wheels.forEach((q, i) => { if (q.lost) { q.lost = false; v.model.wheels[i].hub.visible = true; } }); }

  fixed(dt: number) {
    if (this.wheel) { this.wheel.fixed(dt); if (this.wheel.age > BREAKDOWN.wheelLife) { this.wheel.dispose(); this.wheel = null; } }
    if (this.t < 0) return; const v = this.v; this.t += dt; const t = this.t, seated = v.occupants.some(Boolean);
    // once it has stopped (or after a while, whatever it is doing) people climb out one after the other
    this.still = Math.abs(v.speed) < .8 && v.vel.lengthSq() < 1.5 ? this.still + dt : 0; if (!this.left && (this.still > BREAKDOWN.out && t > 1.2 || t > BREAKDOWN.outLatest)) { this.left = true; this.outAt = t; }
    if (this.left && seated && t >= this.outAt) { const i = v.occupants.findIndex(c => c && !c.remote && c.vehicle === v); this.outAt = t + BREAKDOWN.outGap; if (i >= 0) { const c = v.occupants[i]!; void Promise.resolve(this.g.characters.alight(c)).catch(e => console.error('[vehicles] leaving a broken vehicle', e)); } }
    // a bike keeps its rider up until they step off, then drops its front wheel and lies down
    if (v.isTwo && !this.lost && !seated) { this.loseWheel(); if (!v.remote) v.topple(); }
  }
  private loseWheel() {
    const v = this.v, g = this.g, W = v.wheels, T = v.rig.tune; this.lost = true; if (T.radius < .1) return; // board wheels stay on
    const start = v.isTwo ? 0 : this.pick(), order = v.isTwo ? [0] : [start, start ^ 1, start ^ 2, start ^ 3], chest = new THREE.Vector3(v.pos.x, v.pos.y + T.radius + .3, v.pos.z), at = new THREE.Vector3();
    for (const i of order) {
      const w = W[i], side = Math.sign(w.z) || (v.lean >= 0 ? -1 : 1); at.set(w.x + (v.isTwo ? T.radius * .4 : 0), T.radius + .06, v.isTwo ? 0 : side * (v.spec.size[2] / 2 + T.tyre / 2 + .1)).applyQuaternion(v.quat).add(v.pos); D.copy(at).sub(chest); const n = D.length();
      if (g.physics.raycast(chest, D.divideScalar(n), n + T.radius, G.STATIC, v.body)) continue; // no room: it would start inside a wall
      v.model.wheels[i].hub.visible = false; v.parts.wheels[i].lost = true; v.parts.version++; this.wheel = new LooseWheel(g, v, at, side); g.fx.burst('dust', at, { count: 6 }); return;
    }
  }
  /** The wheel that took the hardest knocks, otherwise one that is the same on every machine. */
  private pick() { const p = this.v.parts.wheels; let best = -1, m = .05; p.forEach((q, i) => { const b = q.bent + +q.flat; if (b > m) { m = b; best = i; } }); if (best >= 0) return best; let h = 7; for (const c of this.v.netId) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h) % 2; }

  update(dist: number) {
    this.wheel?.update(this.g.time.alpha); if (this.t < 0) return; this.steam = this.steam && this.t < BREAKDOWN.steam ? Math.max(.05, 1 - this.t / BREAKDOWN.steam) : 0;
    if (this.steam && dist < 160) { this.nose(P); this.cloud ??= this.g.fx.emitter('steam', P, { rate: 20, scale: 2, dir: UP, color: 0xf4f6f7 }); this.cloud.pos.copy(P); this.cloud.rate = 4 + 30 * this.steam; } else if (this.cloud) { this.cloud.stop(); this.cloud = null; }
  }
  /** Where steam and smoke come from, world space. */
  nose(out: THREE.Vector3) { const v = this.v, [l, h] = v.spec.size; return out.set(l * (v.isTwo ? .1 : .34), h * (v.isTwo ? .5 : .6), 0).applyQuaternion(v.object.quaternion).add(v.object.position); }
}
