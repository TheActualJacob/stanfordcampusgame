/**
 * What happens at zero health (docs/PLAY.md, rule 5): a loud hiss, a cloud of steam, the bonnet pops open, the horn sticks, a wheel rolls away,
 * the vehicle coasts to a stop and everyone climbs out by themselves. Nothing nearby is harmed.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { G, groups } from '../core/physics';
import type { AudioApi, FxApi, Game } from '../core/types';
import type { VehicleImpl } from './vehicle';

/** Seconds after the breakdown. */ export const BREAKDOWN = { wheel: .35, horn: .6, hornEnd: 5.4, out: .6, outGap: .4, outLatest: 7, steam: 16, wheelLife: 45 };
const HORN: Record<string, string> = { bus: 'horn.bus', truck: 'horn.truck', cart: 'horn.cart', police: 'horn.police', fire: 'horn.fire', bicycle: 'bike.bell', ebike: 'bike.bell' };
/** Name of the tag on a wheel that rolls away; crashes with it are ignored. */ export const LOOSE_WHEEL = 'loose wheel';
const P = new THREE.Vector3(), D = new THREE.Vector3(), UP = new THREE.Vector3(0, 1.8, 0);
const smooth = (x: number) => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * (3 - 2 * t); };

/** A wheel on its own: the vehicle's own wheel mesh on a small rolling body. */
class LooseWheel {
  private body: RAPIER.RigidBody; private mesh: THREE.Object3D; private from = new THREE.Vector3(); private to = new THREE.Vector3(); private qa = new THREE.Quaternion(); private qb = new THREE.Quaternion(); age = 0;
  constructor(private g: Game, v: VehicleImpl, i: number, at: THREE.Vector3, side: number) {
    const R = g.physics.R, T = v.rig.tune, r = T.radius, half = Math.max(.03, T.tyre / 2), sp = Math.sign(v.speed || 1) * Math.min(24, Math.max(3.2, Math.abs(v.speed) * 1.08));
    this.mesh = v.model.wheels[i].hub.clone(true); this.mesh.position.set(0, 0, 0); this.mesh.rotation.set(0, 0, 0); this.mesh.visible = true; g.scene.add(this.mesh);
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
  private lost = false; private still = 0; private outAt = Infinity; private left = false; private horn: ReturnType<AudioApi['play']> | null = null; private steam: ReturnType<FxApi['emitter']> | null = null; private lid: THREE.Mesh | null = null; private hinge = { closed: 0, open: 1 };
  constructor(private g: Game, private v: VehicleImpl) {}

  /** `hot`: there is an engine to boil over. */
  start(hot: boolean) {
    const v = this.v, g = this.g; this.stop(); this.t = 0; this.outAt = Infinity; this.left = false; this.still = 0; this.lost = false; v.parts.steam = hot ? 1 : 0; v.parts.fire = v.parts.flame = false; this.nose(P);
    if (hot) { g.audio.play('car.brake.air', { pos: v.object, volume: 1, rate: .5 }); g.fx.burst('steam', P, { count: 34, scale: 2.2, dir: UP }); }
    g.audio.play('car.door.open', { pos: v.object, rate: 1.3 });
  }
  /** Repaired, moved elsewhere or removed: everything back in its place. */
  stop() {
    this.t = -1; this.horn?.stop(.05); this.horn = null; this.steam?.stop(); this.steam = null; this.wheel?.dispose(); this.wheel = null; const v = this.v, p = v.parts; if (this.lid) { this.lid.removeFromParent(); this.lid.geometry.dispose(); (this.lid.material as THREE.Material).dispose(); this.lid = null; }
    if (p.lost >= 0) { const m = v.model.wheels[p.lost]; if (m) m.hub.visible = true; } p.lost = -1; p.hood = p.steam = 0; p.horn = p.flame = false;
  }

  fixed(dt: number) {
    if (this.wheel) { this.wheel.fixed(dt); if (this.wheel.age > BREAKDOWN.wheelLife) { this.wheel.dispose(); this.wheel = null; } }
    if (this.t < 0) return; const v = this.v; this.t += dt; const t = this.t, seated = v.occupants.some(Boolean);
    if (!v.isTwo && !this.lost && t > BREAKDOWN.wheel) this.loseWheel();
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
      v.model.wheels[i].hub.visible = false; v.parts.lost = i; v.parts.version++; this.wheel = new LooseWheel(g, v, i, at, side); g.fx.burst('dust', at, { count: 6 }); return;
    }
  }
  /** The wheel that took the hardest knocks, otherwise one that is the same on every machine. */
  private pick() { const p = this.v.parts.wheels; let best = -1, m = .05; p.forEach((q, i) => { const b = q.bent + +q.flat; if (b > m) { m = b; best = i; } }); if (best >= 0) return best; let h = 7; for (const c of this.v.netId) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h) % 2; }

  update(dist: number) {
    this.wheel?.update(this.g.time.alpha); if (this.t < 0) return; const v = this.v, p = v.parts, t = this.t, near = dist < 160;
    // bonnet: flies up, bounces once, stays open
    const k = t < .22 ? smooth(t / .22) * 1.12 : 1 + .12 * Math.cos((t - .22) * 11) * Math.exp(-(t - .22) * 4); p.hood = v.isTwo ? 0 : Math.max(0, Math.min(1.12, k)); this.bonnet(p.hood);
    const hooting = !!HORN[v.spec.cls] || v.spec.tags.includes('car') || v.spec.cls === 'motorcycle' || v.spec.cls === 'scooter'; p.horn = hooting && t > BREAKDOWN.horn && t < BREAKDOWN.hornEnd;
    if (p.horn && near) { const end = (t - BREAKDOWN.hornEnd + 1.6) / 1.6; this.horn ??= this.g.audio.play(HORN[v.spec.cls] ?? `horn.${v.spec.cls}`, { pos: v.object }); if (end > 0) this.horn.set({ rate: 1 - .45 * end, volume: 1 - .7 * end }); } else if (this.horn) { this.horn.stop(.08); this.horn = null; } // it runs out of breath
    p.steam = p.steam && t < BREAKDOWN.steam ? Math.max(.05, 1 - t / BREAKDOWN.steam) : 0;
    if (p.steam && near) { this.nose(P); this.steam ??= this.g.fx.emitter('steam', P, { rate: 20, scale: 2, dir: UP, color: 0xf4f6f7 }); this.steam.pos.copy(P); this.steam.rate = 4 + 30 * p.steam; } else if (this.steam) { this.steam.stop(); this.steam = null; }
  }
  /** Where steam and smoke come from, world space. */
  nose(out: THREE.Vector3) { const v = this.v, [l, h] = v.spec.size; return out.set(l * (v.isTwo ? .1 : .34), h * (v.isTwo ? .5 : .6), 0).applyQuaternion(v.object.quaternion).add(v.object.position); }

  /** Models that draw their own bonnet offer it as `hood` and read `parts.hood`; for the others a painted panel stands in. */
  private bonnet(open: number) {
    const v = this.v; if (v.isTwo || 'hood' in v.model) return; if (!this.lid) this.lid = this.panel(); this.lid.rotation.z = this.hinge.closed + (this.hinge.open - this.hinge.closed) * open;
  }
  private panel() {
    const v = this.v, [l, h, w] = v.spec.size, T = v.rig.tune, cls = v.spec.cls, flat = /van|bus|fire/.test(cls), belt = cls === 'cart' ? .62 : flat ? h * .5 : h * .62, m = new THREE.MeshStandardMaterial({ color: v.color, roughness: .4 }); let len: number, x: number, y: number;
    if (flat) { len = (belt - T.clear) * .6; x = l / 2 + .02; y = belt; this.hinge = { closed: -Math.PI / 2, open: .12 }; } // a flap in the nose, hinged at its top edge
    else { x = l * (cls === 'pickup' ? .18 : cls === 'cart' ? .3 : .14); len = l / 2 - .06 - x; y = belt + .02; this.hinge = { closed: 0, open: 1.05 }; } // hinged at the windscreen
    const q = new THREE.Mesh(new THREE.BoxGeometry(len, .03, w * .84).translate(len / 2, 0, 0), m); q.name = 'bonnet'; q.position.set(x, y, 0); q.castShadow = true; v.model.body.add(q); return q;
  }
}
