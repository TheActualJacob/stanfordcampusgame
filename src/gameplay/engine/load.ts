/**
 * Fragile cargo that really stands on the vehicle. Every piece is a rigid body on a tray that follows the vehicle, in a collision group of its own:
 * it slides, tips and falls off, but never pushes the vehicle. What is left, and in what state, is `value`.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { FIXED_DT, G as GROUP, groups } from '../../core/physics';
import { rng } from '../../core/rng';
import type { Game, Vehicle } from '../../core/types';
import { dropThing, makeThing, type ThingKind } from './things';

/** Collision bit nobody else uses. Pieces touch the tray, each other and the ground. */ const CARGO = 256;
interface Piece { kind: ThingKind; shape: 'can' | 'box'; /** full size x y z */ size: [number, number, number]; at: [number, number, number]; mass: number; tint?: number; scale?: [number, number, number] }
interface Kind {
  name: string; pickup: string; /** height of the rim around the tray */ rim: number; friction: number; pieces: Piece[];
  /** full bowls: tilting and shaking empties them */ spills?: boolean; /** a passenger with nerves: jolts and horns frighten it */ nerves?: boolean; /** lighter than air: wind carries them off */ floats?: number; perDollar: number;
}
/** Four, three and one: the top ones go first. */
const tower = (): Piece[] => ([[-0.19, 0, -0.19], [-0.19, 0, 0.19], [0.19, 0, -0.19], [0.19, 0, 0.19], [-0.17, 0.3, -0.19], [-0.17, 0.3, 0.19], [0.2, 0.3, 0.02], [-0.02, 0.6, 0]] as const).map(at => ({ kind: 'crate', shape: 'box', size: [0.36, 0.3, 0.36], at: [...at], mass: 3, scale: [0.8, 0.75, 0.8] }));
export const LOADS = {
  soup: { name: 'Soup, no lids', pickup: 'four bowls of soup', rim: 0.07, friction: 0.9, spills: true, perDollar: 1.15, pieces: [[-0.18, -0.18], [-0.18, 0.18], [0.18, -0.18], [0.18, 0.18]].map(([x, z]) => ({ kind: 'bowl' as const, shape: 'can' as const, size: [0.3, 0.14, 0.3] as [number, number, number], at: [x, 0, z] as [number, number, number], mass: 0.9 })) },
  boxes: { name: 'A tower of boxes', pickup: 'eight boxes, stacked by an optimist', rim: 0.06, friction: 0.95, perDollar: 1, pieces: tower() },
  cake: { name: 'A wedding cake', pickup: 'a wedding cake', rim: 0.06, friction: 1.05, perDollar: 1.5, pieces: [{ kind: 'cake', shape: 'can', size: [0.6, 0.22, 0.6], at: [0, 0, 0], mass: 4 }, { kind: 'cake', shape: 'can', size: [0.42, 0.2, 0.42], at: [0, 0.22, 0], mass: 2, scale: [0.7, 0.9, 0.7], tint: 0xfbe3e8 }, { kind: 'cake', shape: 'can', size: [0.26, 0.18, 0.26], at: [0, 0.42, 0], mass: 1, scale: [0.43, 0.82, 0.43] }] },
  fish: { name: 'A nervous goldfish', pickup: 'a goldfish called Steady', rim: 0.3, friction: 1, nerves: true, perDollar: 1.3, pieces: [{ kind: 'fishbowl', shape: 'can', size: [0.4, 0.36, 0.4], at: [0, 0, 0], mass: 5 }] },
  balloons: { name: 'Forty balloons', pickup: 'forty balloons', rim: 0.1, friction: 1, floats: 40, perDollar: 1.1, pieces: [{ kind: 'bag', shape: 'box', size: [0.3, 0.4, 0.2], at: [0, 0, 0], mass: 8 }] },
} satisfies Record<string, Kind>;
export type LoadKind = keyof typeof LOADS;

/** Where things ride: a rack behind a rider, a bed, or the roof. Position in vehicle space (+x forward) and size x z. */
export function tray(v: Vehicle): { at: [number, number, number]; size: [number, number] } {
  const [L, H, W] = v.spec.size, c = v.spec.cls; if (/bicycle|ebike|scooter|motorcycle|skateboard/.test(c)) return { at: [-L * 0.34, 0.95, 0], size: [0.76, 0.76] };
  if (c === 'cart') return { at: [-L * 0.3, 0.95, 0], size: [0.95, Math.min(1.1, W * 0.8)] }; if (c === 'pickup') return { at: [-L * 0.3, 0.95, 0], size: [1.3, W * 0.7] }; return { at: [-L * 0.05, H + 0.04, 0], size: [1.2, Math.min(1.2, W * 0.65)] };
}
/** Radians between the bowl and what its soup calls down before any is lost: about 5 m/s2 on the flat. */ const SPILL = 0.47;
const V = new THREE.Vector3(), W = new THREE.Vector3(), Q = new THREE.Quaternion(), QI = new THREE.Quaternion();
interface Item { p: Piece; body: RAPIER.RigidBody; mesh: THREE.Group; local: THREE.Vector3; turn: THREE.Quaternion; /** 0..1 */ state: number; lost: number; vel: THREE.Vector3; /** felt acceleration, smoothed */ push: THREE.Vector3 }
interface Balloon { mesh: THREE.Group; at: THREE.Vector3; free: number }

export class Load {
  /** What it is and how it behaves. */ readonly kind: Kind; readonly total: number; private items: Item[] = []; private balloons: Balloon[] = []; private bed: RAPIER.RigidBody; private off: [number, number, number]; private scene: THREE.Scene; private last = new THREE.Vector3(); private vel = new THREE.Vector3(); private calm = 1; /** smoothed jolts, m/s2 */ private jolt = 0; private t = 0; private wob = 0; private r = rng('load'); closed = false;
  constructor(private g: Game, readonly v: Vehicle, readonly id: LoadKind) {
    const k: Kind = LOADS[id], { world } = g.physics, bed = tray(v), [sx, sz] = bed.size, t = 0.03, w = 0.03, h = k.rim / 2; this.kind = k; this.off = bed.at; this.scene = g.scene; this.pose(V, Q); this.last.copy(V); this.vel.copy(v.vel);
    this.bed = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(V.x, V.y, V.z).setRotation(Q)); const wall = (hx: number, hy: number, hz: number, x: number, y: number, z: number) => world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(k.friction).setCollisionGroups(groups(CARGO, CARGO)), this.bed);
    wall(sx / 2, t, sz / 2, 0, -t, 0); for (const s of [-1, 1]) { wall(w, h, sz / 2, s * (sx / 2 + w), h, 0); wall(sx / 2, h, w, 0, h, s * (sz / 2 + w)); }
    for (const p of k.pieces) {
      const y = p.at[1] + p.size[1] / 2 + 0.005, at = V.clone().add(W.set(p.at[0], y, p.at[2]).applyQuaternion(Q)), body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setRotation(Q).setLinvel(v.vel.x, v.vel.y, v.vel.z).setAngularDamping(0.6).setCanSleep(false));
      const d = p.shape === 'box' ? RAPIER.ColliderDesc.cuboid(p.size[0] / 2, p.size[1] / 2, p.size[2] / 2) : RAPIER.ColliderDesc.cylinder(p.size[1] / 2, p.size[0] / 2); world.createCollider(d.setMass(p.mass).setFriction(k.friction).setRestitution(0.05).setCollisionGroups(groups(CARGO, CARGO | GROUP.GROUND | GROUP.STATIC)), body);
      const mesh = makeThing(p.kind, { tint: p.tint }); mesh.children.forEach(c => { if (p.scale) { c.position.multiply(W.set(...p.scale)); c.scale.multiply(W); } c.position.y -= p.size[1] / 2; }); this.scene.add(mesh); this.items.push({ p, body, mesh, local: new THREE.Vector3(p.at[0], y, p.at[2]), turn: new THREE.Quaternion(), state: 1, lost: 0, vel: v.vel.clone(), push: new THREE.Vector3(0, 9.81, 0) });
    }
    const colors = [0xb83a4b, 0xf2c53d, 0x3e78b2, 0x3f7d4e, 0xf08ba4]; for (let i = 0; i < (k.floats ?? 0); i++) { const a = i * 2.4, q = Math.sqrt(i / 40) * 0.62, mesh = makeThing('balloon', { tint: colors[i % 5] }), at = new THREE.Vector3(Math.cos(a) * q, 1.15 + ((i * 7) % 10) * 0.05 + (0.62 - q) * 0.5, Math.sin(a) * q); this.scene.add(mesh); this.balloons.push({ mesh, at, free: 0 }); }
    this.total = k.floats ?? k.pieces.length; this.draw(0);
  }
  /** World pose of the tray, from the physics body. */
  private pose(p: THREE.Vector3, q: THREE.Quaternion) { const t = this.v.body.translation(), r = this.v.body.rotation(); q.set(r.x, r.y, r.z, r.w); p.set(...this.off).applyQuaternion(q); p.x += t.x; p.y += t.y; p.z += t.z; }
  /** Pieces or balloons still on board. */ get left() { return this.kind.floats ? this.balloons.filter(b => !b.free).length : this.items.filter(i => !i.lost).length; }
  /** 0..1, what the customer will pay for. */
  get value() { if (this.kind.floats) return this.left / this.total; let n = 0; for (const i of this.items) if (!i.lost) n += i.state; return (n / this.items.length) * this.calm; }
  hit(n: number) { this.calm = Math.max(0, this.calm - n); for (const i of this.items) i.state = Math.max(0, i.state - n); for (const b of this.balloons) if (this.r() < n) b.free = 0.01; }

  /** Before each physics step: move the tray to where the vehicle is. */
  fixed() {
    if (this.closed) return; this.pose(V, Q); const jump = V.distanceTo(this.last) > 3; if (jump) for (const i of this.items) if (!i.lost) { const p = W.copy(i.local).applyQuaternion(Q).add(V); i.body.setTranslation(p, true); i.body.setRotation(QI.copy(Q).multiply(i.turn), true); i.body.setLinvel(this.v.vel, true); i.body.setAngvel({ x: 0, y: 0, z: 0 }, true); i.vel.copy(this.v.vel); }
    if (jump) { this.bed.setTranslation(V, true); this.bed.setRotation(Q, true); this.vel.copy(this.v.vel); } else { this.bed.setNextKinematicTranslation(V); this.bed.setNextKinematicRotation(Q); } this.last.copy(V);
  }
  /** After it: see what fell, spilled or got scared. */
  post() {
    if (this.closed) return; const { v, kind: k } = this, bt = this.bed.translation(), br = this.bed.rotation(), dt = FIXED_DT; this.t += dt; QI.set(br.x, br.y, br.z, br.w).invert(); const jolt = W.copy(v.vel).sub(this.vel).length() / dt; this.vel.copy(v.vel); if (this.t < 0.5) return void this.track(bt); // let it settle first
    this.track(bt); for (const i of this.items) {
      const lv = i.body.linvel(); if (!i.lost && (i.local.y < -0.35 || Math.abs(i.local.x) > this.half(0) + 0.35 || Math.abs(i.local.z) > this.half(1) + 0.35)) { i.lost = 0.01; this.g.audio.play('cargo.fall', { pos: i.mesh }); }
      if (k.spills && !i.lost) { // what the soup feels: gravity plus the push of the bowl, against the bowl's own up
        V.set((lv.x - i.vel.x) / dt, (lv.y - i.vel.y) / dt + 9.81, (lv.z - i.vel.z) / dt); if (V.length() < 90) i.push.lerp(V, 0.06); const r = i.body.rotation(), lean = V.copy(i.push).normalize().angleTo(W.set(0, 1, 0).applyQuaternion(Q.set(r.x, r.y, r.z, r.w))); if (lean > SPILL) { i.state = Math.max(0, i.state - Math.min(0.5, lean - SPILL) * 0.55 * dt); this.wobble('cargo.slosh'); }
      }
      i.vel.set(lv.x, lv.y, lv.z);
    }
    if (k.nerves && !this.items[0].lost) { this.jolt += (Math.min(60, jolt) - this.jolt) * 0.12; const scare = Math.max(0, this.jolt - 5) * 0.045 + (v.controls.horn ? 0.4 : 0); this.calm = Math.max(0, Math.min(1, this.calm + (scare ? -scare : 0.012) * dt)); if (scare > 0.08) this.wobble('cargo.slosh'); }
    if (k.floats) { const wind = v.vel.length() + (jolt > 15 && jolt < 400 ? 6 : 0), p = Math.max(0, wind - 12) * 0.0016 * dt * 60; for (const b of this.balloons) if (!b.free && this.r() < p * 0.045) { b.free = 0.01; b.at.copy(b.mesh.position); this.wobble('cargo.wobble'); } }
  }
  private half(i: 0 | 1) { return tray(this.v).size[i] / 2; }
  private track(bt: { x: number; y: number; z: number }) { for (const i of this.items) { const p = i.body.translation(), r = i.body.rotation(), was = i.local.x + i.local.z; i.local.set(p.x - bt.x, p.y - bt.y, p.z - bt.z).applyQuaternion(QI); i.turn.set(r.x, r.y, r.z, r.w).premultiply(QI); if (Math.abs(i.local.x + i.local.z - was) > 0.012 && !i.lost) this.wobble('cargo.wobble'); } }
  private wobble(id: string) { if (this.t - this.wob < 0.35) return; this.wob = this.t; this.g.audio.play(id, { pos: this.v.object }); }

  /** Draw relative to the smoothed vehicle, so nothing jitters. */
  draw(dt: number) {
    if (this.closed) return; const o = this.v.object, base = V.set(...this.off).applyQuaternion(o.quaternion).add(o.position);
    for (const i of this.items) { if (i.lost) { i.lost += dt; const p = i.body.translation(), r = i.body.rotation(); i.mesh.position.set(p.x, p.y, p.z); i.mesh.quaternion.set(r.x, r.y, r.z, r.w); i.mesh.visible = i.lost < 25; } else { i.mesh.position.copy(i.local).applyQuaternion(o.quaternion).add(base); i.mesh.quaternion.copy(o.quaternion).multiply(i.turn); } }
    const lean = Math.min(0.9, this.v.vel.length() * 0.035), back = -Math.sign(this.v.speed || 1); for (const [n, b] of this.balloons.entries()) { if (b.free) { b.free += dt; b.at.y += dt * 2.2; b.at.x += Math.sin(b.free + n) * dt * 0.8; b.mesh.position.copy(b.at); b.mesh.visible = b.free < 14; } else { W.copy(b.at); W.x += back * lean * (W.y - 0.3); W.y -= lean * 0.35; W.z += Math.sin(this.t * 2 + n) * 0.03; b.mesh.position.copy(W.applyQuaternion(o.quaternion)).add(base); } }
  }
  close() { if (this.closed) return; this.closed = true; const { physics } = this.g; for (const i of this.items) { physics.removeBody(i.body); dropThing(i.mesh); } for (const b of this.balloons) dropThing(b.mesh); physics.removeBody(this.bed); this.items = []; this.balloons = []; }
}
