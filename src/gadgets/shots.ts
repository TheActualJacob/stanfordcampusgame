/** Things in the air. Each flies a real path in the fixed step and is swept against the physics world, so nothing passes through walls or people. */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { G, groups, type Tag } from '../core/physics';
import { isQuiet } from '../core/quiet';
import type { Character, Game } from '../core/types';
import type { Flight } from './defs';

export interface Shot { on: boolean; id: string; f: Flight; pos: THREE.Vector3; prev: THREE.Vector3; vel: THREE.Vector3; q: THREE.Quaternion; spin: THREE.Vector3; age: number; by: Character; real: boolean; color: number; seed: number; bounces: number; back: boolean; still: boolean; emit: { pos: THREE.Vector3; dir: THREE.Vector3; stop(): void } | null }
/** Something lying on a surface, or stuck to a head or a car. */
export interface Pinned { model: string; color: number; to: THREE.Object3D | null; who: Character | null; until: number; at: THREE.Vector3; normal: THREE.Vector3; m?: THREE.Matrix4; born?: number }
const MASK = groups(0xffff, G.GROUND | G.STATIC | G.VEHICLE | G.PROP | G.CHARACTER | G.RAGDOLL), NOROT = { x: 0, y: 0, z: 0, w: 1 }, d = new THREE.Vector3(), n = new THREE.Vector3(), at = new THREE.Vector3(), Q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), M = new THREE.Matrix4(), S = new THREE.Vector3(1, 1, 1), C = new THREE.Color(), P = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), inv = new THREE.Matrix4();
export type OnHit = (s: Shot, at: THREE.Vector3, normal: THREE.Vector3, tag: Tag | undefined) => /** true = gone */ boolean;

export class Shots {
  readonly list: Shot[] = []; readonly pins: Pinned[] = []; readonly group = new THREE.Group(); private meshes = new Map<string, THREE.InstancedMesh>(); private balls = new Map<number, RAPIER.Ball>(); private who: Character | null = null;
  constructor(private g: Game, private models: Record<string, () => THREE.BufferGeometry>, private mat: THREE.Material, private onHit: OnHit, private onEnd: (s: Shot) => void) { this.group.name = 'gadgets'; }
  private ball(r: number) { let b = this.balls.get(r); if (!b) this.balls.set(r, (b = new this.g.physics.R.Ball(r))); return b; }
  fire(id: string, f: Flight, from: THREE.Vector3, vel: THREE.Vector3, by: Character, real: boolean, color: number): Shot {
    let s = this.list.find(q => !q.on); if (!s) { if (this.list.length >= 90) { s = this.list.reduce((a, b) => (a.age > b.age ? a : b)); this.end(s); } else this.list.push((s = { on: true, id, f, pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(), spin: new THREE.Vector3(), age: 0, by, real, color, seed: 0, bounces: 0, back: false, still: false, emit: null })); }
    s.on = true; s.id = id; s.f = f; s.pos.copy(from); s.prev.copy(from); s.vel.copy(vel); s.by = by; s.real = real; s.color = color; s.age = 0; s.seed = Math.random() * 99; s.bounces = 0; s.back = s.still = false; s.emit = null; s.q.setFromUnitVectors(X, d.copy(vel).normalize()); s.spin.set((Math.random() - .5) * 8, (Math.random() - .5) * 4, -6 - Math.random() * 6); return s;
  }
  /** Launch direction that lands on `to`, or straight at it when it is out of reach. */
  static arc(from: THREE.Vector3, to: THREE.Vector3, speed: number, gravity: number, drag: number, out: THREE.Vector3): THREE.Vector3 { const dx = to.x - from.x, dz = to.z - from.z, h = Math.hypot(dx, dz), y = to.y - from.y; if (gravity <= 0 || h < .5) return out.set(dx, y, dz).normalize(); const v = speed * (1 - Math.min(.3, drag * h / speed * .5)), v2 = v * v, r = v2 * v2 - gravity * (gravity * h * h + 2 * y * v2), t = r > 0 ? (v2 - Math.sqrt(r)) / (gravity * h) : 1; return out.set(dx / h, Math.min(t, 1), dz / h).normalize(); }
  private skip = (c: RAPIER.Collider) => { const t = this.g.physics.tagOf(c); if (!t) return true; const r = t.ref; return !(r && (r === this.who || r === this.who?.vehicle)); };
  step(dt: number) {
    const P = this.g.physics; for (const s of this.list) {
      if (!s.on) continue; s.prev.copy(s.pos); s.age += dt; const f = s.f; if (f.fuse && s.age > f.fuse) { this.onEnd(s); this.end(s); continue; } if (s.age > f.life) { if (!f.fuse) this.onEnd(s); this.end(s); continue; } if (isQuiet(s.pos.x, s.pos.z)) { this.end(s); continue; } /* quiet places stay quiet */ if (s.still) continue; this.who = s.by;
      if (f.thrust) { const sp = s.vel.length(); d.copy(s.vel).divideScalar(sp || 1); s.vel.addScaledVector(d, Math.min(f.thrust * dt, Math.max(0, f.top! - sp))); }
      if (s.id === 'frisbee' && !s.bounces) this.glide(s, dt); s.vel.y -= f.gravity * dt; if (f.drag) s.vel.multiplyScalar(Math.exp(-f.drag * dt)); d.copy(s.vel).multiplyScalar(dt); let l = d.length(); if (l < 1e-5) continue; d.divideScalar(l);
      const h = P.world.castShape(s.pos, NOROT, d, this.ball(f.radius), 0, l, true, P.R.QueryFilterFlags.EXCLUDE_SENSORS, MASK, undefined, undefined, this.skip);
      if (h) { l = Math.max(0, h.time_of_impact - .002); at.copy(s.pos).addScaledVector(d, l); const r = P.raycast(P2.copy(at).addScaledVector(d, -.05), d, f.radius + .5, G.GROUND | G.STATIC | G.VEHICLE | G.PROP | G.CHARACTER | G.RAGDOLL); n.set(h.normal1.x, h.normal1.y, h.normal1.z); if (n.dot(d) > 0) n.negate(); if (n.lengthSq() < .5) n.copy(r?.normal ?? d.clone().negate()); s.pos.copy(at); at.addScaledVector(n, -f.radius); if (this.onHit(s, at, n, P.tagOf(h.collider))) { this.end(s); continue; }
        const vn = s.vel.dot(n); if (vn < 0) { s.vel.addScaledVector(n, -vn * (1 + f.bounce)); const fr = .82; s.vel.x *= fr; s.vel.z *= fr; } s.bounces++; if (n.y > .7 && s.vel.lengthSq() < .35) { s.still = true; s.vel.set(0, 0, 0); } }
      else s.pos.addScaledVector(d, l);
      if (f.model === 'rocket' || f.model === 'shirt') s.q.setFromUnitVectors(X, n.copy(s.vel).normalize()); else if (s.id === 'frisbee') s.q.setFromAxisAngle(n.set(0, 1, 0), s.age * 24).premultiply(Q.setFromAxisAngle(n.copy(s.vel).setY(0).normalize(), .22)); else { const k = s.bounces ? .5 : 1; Q.set(s.spin.x * dt * .5 * k, s.spin.y * dt * .5 * k, s.spin.z * dt * .5 * k, 1).normalize(); s.q.premultiply(Q).normalize(); }
      if (s.emit) { s.emit.pos.copy(s.pos).addScaledVector(d, -.16); s.emit.dir.copy(d).multiplyScalar(-6); }
    }
  }
  /** A frisbee floats, banks, and turns for home. */
  private glide(s: Shot, dt: number) { if (s.age > .75) s.back = true; const c = s.by; if (!s.back) { s.vel.y *= Math.exp(-1.2 * dt); return; } P.copy(c.pos); P.y += 1.2; P.sub(s.pos); const l = P.length(); if (l < 1.1) { s.age = 99; return; } P.multiplyScalar(17 / l); s.vel.lerp(P, 1 - Math.exp(-dt * (2.2 + s.age))); }
  end(s: Shot) { s.on = false; s.emit?.stop(); s.emit = null; }
  pin(p: Pinned) { p.born = this.g.time.now; if (this.pins.length > 14) this.pins.shift(); if (!p.who) { Q.setFromUnitVectors(Z, p.normal); M.compose(P.copy(p.at).addScaledVector(p.normal, .1), Q.multiply(new THREE.Quaternion().setFromAxisAngle(Z, Math.random() * 6.28)), S); p.m = M.clone(); if (p.to) { p.to.updateWorldMatrix(true, false); p.m.premultiply(inv.copy(p.to.matrixWorld).invert()); } } this.pins.push(p); }
  private mesh(k: string): THREE.InstancedMesh { let m = this.meshes.get(k); if (!m) { m = new THREE.InstancedMesh(this.models[k](), this.mat, k === 'ball' ? 48 : k === 'peel' ? 26 : k === 'canopy' || k === 'harness' || k === 'tee' ? 8 : 24); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.count = 0; m.setColorAt(0, C.set(0xffffff)); this.meshes.set(k, m); this.group.add(m); } return m; }
  /** Triangles still allowed this frame. fx and gadgets share 50k; what lies about gives way to what flies. */ private left = 0; private size = new Map<string, number>();
  put(k: string, m: THREE.Matrix4, color: number) { const q = this.mesh(k); if (q.count >= q.instanceMatrix.count) return; let t = this.size.get(k); if (t === undefined) this.size.set(k, (t = (q.geometry.index?.count ?? q.geometry.getAttribute('position').count) / 3)); if (this.left < t) return; this.left -= t; q.setMatrixAt(q.count, m); q.setColorAt(q.count, C.setHex(color)); q.count++; }
  /** `held`: triangles of the things in people's hands. */
  begin(held: number) { for (const m of this.meshes.values()) m.count = 0; let n = this.pins.length; for (const s of this.list) if (s.on) n++; this.left = Math.max(4000, Math.min(26000, 49000 - (n > 8 ? this.g.fx.stats?.().tris ?? 0 : 20000)) - held); }
  draw() {
    const a = this.g.time.alpha, now = this.g.time.now; for (const s of this.list) if (s.on && (s.real || Math.abs(s.pos.x - this.g.focus.x) + Math.abs(s.pos.z - this.g.focus.z) < 160)) { P.lerpVectors(s.prev, s.pos, a); if (s.f.thrust) { const t = s.age * 19 + s.seed, r = Math.min(.16, s.age * .5); P.y += Math.sin(t) * r; P.x += Math.cos(t) * r * .7; P.z += Math.cos(t) * r * .7; } /* corkscrew is only drawn: the shot itself flies true */ const w = s.id === 'balloon' ? 1 + Math.sin(s.age * 26 + s.seed) * .06 : 1; this.put(s.f.model, M.compose(P, s.q, S.set(w, 2 - w, 1)), s.color); } S.set(1, 1, 1);
    for (let i = this.pins.length - 1; i >= 0; i--) { const p = this.pins[i], left = p.until - now; if (left <= 0 || (p.to && !p.to.parent) || (p.who && !this.g.characters.all.has(p.who))) { this.pins.splice(i, 1); continue; } const e = Math.min(1, left * 2, .35 + (now - p.born!) * 5); if (p.who) { p.to!.getWorldPosition(P); const h = p.who.heading; Q.setFromEuler(E.set(0, -h + Math.PI / 2, 0, 'YXZ')); P.x += Math.cos(h) * .13; P.z += Math.sin(h) * .13; P.y -= .02; M.compose(P, Q.multiply(q2.setFromAxisAngle(X, Math.sin(now * 5 + i) * .1)), S.setScalar(.92 * e)); } else { M.copy(p.m!); if (p.to) M.premultiply(p.to.matrixWorld); M.scale(S.setScalar(e)); } this.put(p.model, M, p.color); S.set(1, 1, 1); }
  }
  finish() { for (const m of this.meshes.values()) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; } } }
}
const P2 = new THREE.Vector3(), E = new THREE.Euler(), q2 = new THREE.Quaternion();
