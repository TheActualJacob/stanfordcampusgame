import * as THREE from 'three'; import RAPIER from '@dimforge/rapier3d-compat'; import { G, groups } from '../../core/physics'; import type { Character, Game, Vehicle } from '../../core/types'; import type { Batch } from './batch'; import type { Kind } from './kinds'; import type { LampAt } from './lights';
/**
 * Solid when still, dynamic when hit. Props near the player get fixed colliders; a vehicle about to touch one that can move swaps it for a
 * dynamic body just before contact, so light things fly instead of stopping a car dead.
 */
export interface Prop { id: number; k: Kind; x: number; y: number; z: number; h: number; roll: number; sx: number; sy: number; sz: number; kids: { id: number; m: THREE.Matrix4 }[]; /** fixed height, no settling */ raw: boolean; settled: boolean; dy: number; cols: RAPIER.Collider[] | null; body: RAPIER.RigidBody | null; home: THREE.Matrix4 | null; rest: number; age: number; gone: boolean; lamp: LampAt | null; again: number; dead: boolean; tint?: number; /** somebody rides it as a real vehicle: stays away until give() */ taken?: boolean }
const REACH = 95, CELL = 8, MAX = 70, _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler(), _k = new THREE.Matrix4();
export const quatOf = (h: number, roll: number, out: THREE.Quaternion) => out.setFromEuler(_e.set(roll, -h, 0, 'YXZ'));
interface Live { p: Prop; a: THREE.Vector3; b: THREE.Vector3; qa: THREE.Quaternion; qb: THREE.Quaternion; K: THREE.Matrix4; water?: { stop(): void; rate: number }; t: number }
export class PropPhysics {
  private near = new Set<Prop>(); private grid = new Map<number, Prop[]>(); live = new Map<Prop, Live>(); private queue: Prop[] = []; private last = new THREE.Vector3(1e9, 0, 0); private jets: { h: { rate: number; stop(): void }; t: number; pos: THREE.Vector3; wet: number }[] = []; hits = 0;
  constructor(private g: Game, private batch: Batch, private all: () => Iterable<Prop[]>) {}
  private key(x: number, z: number) { return (Math.floor(x / CELL) + 1000) * 4096 + Math.floor(z / CELL) + 1000; }
  dirty() { this.last.x = 1e9; }

  private shapes(p: Prop): RAPIER.ColliderDesc[] { return p.k.shapes.map(s => { if (s[0] === 'b') return RAPIER.ColliderDesc.cuboid(s[1] * p.sx, s[2] * p.sy, s[3] * p.sz).setTranslation(s[4] * p.sx, s[5] * p.sy, s[6] * p.sz); if (s[0] === 'c') return RAPIER.ColliderDesc.cylinder(s[2] * p.sy, s[1]).setTranslation(s[3], s[4] * p.sy, s[5]); return ramp(s[1], s[2], s[3]); }); }
  /** Rests a prop on the real surface: kerbs, plazas and steps are higher than the terrain. */
  settle(p: Prop) { if (p.settled) return; p.settled = true; if (p.raw) return; const h = this.g.physics.raycast({ x: p.x, y: p.y + 1.6, z: p.z }, { x: 0, y: -1, z: 0 }, 3.4, G.GROUND | G.STATIC); if (h && Math.abs(h.point.y - p.y) < 1.55) { const d = h.point.y + p.dy - p.y; if (Math.abs(d) > .004) { p.y += d; this.batch.lift(p.id, p.y); for (const c of p.kids) this.batch.lift(c.id, this.batch.data[c.id * 20 + 7] + d); if (p.lamp) p.lamp.y += d; } } }
  private solidify(p: Prop) {
    this.settle(p); if (p.k.hold === 'ghost' || p.cols || p.body || p.gone) return; quatOf(p.h, p.roll, _q); const solid = p.k.hold === 'solid', W = this.g.physics.world; p.cols = [];
    for (const d of this.shapes(p)) { const t = d.translation; _v.set(t.x, t.y, t.z).applyQuaternion(_q); d.setTranslation(p.x + _v.x, p.y + _v.y, p.z + _v.z).setRotation(_q).setFriction(solid ? .8 : .5).setCollisionGroups(groups(solid ? G.STATIC : G.PROP)); p.cols.push(this.g.physics.tag(W.createCollider(d), { kind: solid ? 'static' : 'prop', ref: p, name: p.k.id })); }
  }
  private soften(p: Prop) { if (p.cols) { for (const c of p.cols) this.g.physics.removeCollider(c); p.cols = null; } }
  forget(p: Prop) { p.dead = true; this.soften(p); const l = this.live.get(p); if (l) { this.g.physics.removeBody(p.body!); p.body = null; this.live.delete(p); } this.near.delete(p); }
  private refresh() {
    const f = this.g.focus; this.last.copy(f); this.grid.clear(); this.queue.length = 0; for (const p of this.near) if (Math.hypot(p.x - f.x, p.z - f.z) > REACH + 14) { this.soften(p); this.near.delete(p); }
    const R2 = REACH * REACH, add: { p: Prop; d: number }[] = []; for (const list of this.all()) for (const p of list) { const d = (p.x - f.x) ** 2 + (p.z - f.z) ** 2; if (p.gone && !p.taken && d > 150 * 150) this.restore(p); if (d > R2 || p.dead) continue; if (!this.near.has(p)) add.push({ p, d }); }
    add.sort((a, b) => b.d - a.d); for (const q of add) this.queue.push(q.p); for (const p of this.near) this.index(p);
  }
  private index(p: Prop) { const k = this.key(p.x, p.z), a = this.grid.get(k); a ? a.push(p) : this.grid.set(k, [p]); }
  private restore(p: Prop) { p.gone = false; p.age = p.rest = 0; if (p.home) { this.batch.setMatrix(p.id, p.home); for (const c of p.kids) this.batch.setMatrix(c.id, _m.multiplyMatrices(p.home, c.m)); } this.show(p, true); if (p.lamp) { p.lamp.on = true; this.batch.state(p.id, 0); } }
  private show(p: Prop, on: boolean) { this.batch.hide(p.id, !on); for (const c of p.kids) this.batch.hide(c.id, !on); }

  /** Lets a prop loose with a starting velocity. */
  release(p: Prop, vel: THREE.Vector3, spin: THREE.Vector3, by?: unknown) {
    if (p.body || p.gone || p.k.hold === 'solid' || p.k.hold === 'ghost') return; const g = this.g, W = g.physics.world; this.settle(p); this.soften(p); quatOf(p.h, p.roll, _q); if (!p.home) p.home = this.batch.getMatrix(p.id, new THREE.Matrix4());
    const b = W.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y + .03, p.z).setRotation(_q).setLinvel(vel.x, vel.y, vel.z).setAngvel(spin).setCcdEnabled(true).setLinearDamping(.12).setAngularDamping(.55)), ds = this.shapes(p); let vol = 0; for (const d of ds) vol += volume(d);
    for (const d of ds) g.physics.tag(W.createCollider(d.setDensity(p.k.mass / Math.max(.004, vol)).setFriction(.62).setRestitution(.18).setCollisionGroups(groups(G.PROP)), b), { kind: 'prop', ref: p, name: p.k.id }); p.body = b; p.age = p.rest = 0; const at = new THREE.Vector3(p.x, p.y, p.z);
    // whatever stretch or shear the drawn matrix has beyond the body's own rotation
    const K = _r.compose(_v.set(p.x, p.y, p.z), _q, _s).clone().invert().multiply(p.home); this.live.set(p, { p, a: at.clone(), b: at.clone(), qa: _q.clone(), qb: _q.clone(), K, t: 0 }); if (p.lamp) { p.lamp.on = false; this.batch.state(p.id, 9); } this.effects(p, at, vel, by);
    if (this.live.size > MAX) { let old: Live | null = null; for (const l of this.live.values()) if (l.p !== p && (!old || l.p.rest * 10 + l.t > old.p.rest * 10 + old.t)) old = l; if (old) this.retire(old); }
  }
  private effects(p: Prop, at: THREE.Vector3, vel: THREE.Vector3, by?: unknown) {
    const g = this.g, id = p.k.id, fx = g.fx, hard = Math.min(1.6, vel.length() / 9), mid = at.clone(); mid.y += .4; this.hits++; g.events.emit('propHit', { kind: p.k.say ?? id, pos: mid.clone(), by });
    if (id === 'hydrant') { const h = fx.emitter('water', at.clone().setY(p.y + .15), { rate: 90, scale: 1.5, dir: new THREE.Vector3(0, 12, 0) }); this.jets.push({ h, t: 0, pos: at.clone(), wet: 0 }); fx.burst('splash', mid, { count: 24, scale: 1.6 }); return; }
    if (/fence_(wood|picket|rail)|crate|bench$|picnic|pallet|sandwich/.test(id)) fx.burst('debris', mid, { dir: vel, count: 6 + Math.round(hard * 8), color: /picket/.test(id) ? 0xdedad0 : 0x8a7152 }); else if (/hay/.test(id)) fx.burst('dust', mid, { count: 10, scale: 1.2, color: 0xc2a25c }); else if (/planter|pot/.test(id)) { fx.burst('leaves', mid, { count: 12 }); fx.burst('dust', mid, { count: 6, color: 0x5a4632 }); } else if (/lamp|signal|charger|vending|meter|pay|phone/.test(id)) fx.burst('sparks', mid, { dir: vel, count: 14 + Math.round(hard * 14) }); else if (/bin|dumpster|news/.test(id)) fx.burst('debris', mid, { dir: vel, count: 7, color: 0xd8d2c0 }); else if (p.k.mass > 25) fx.burst('dust', at, { count: 5, scale: .8 });
  }
  /** Props of some kinds close to a point, still or knocked about. Only within the ring that has colliders. */
  around(x: number, z: number, r: number, ok: (id: string) => boolean): { p: Prop; x: number; y: number; z: number }[] { const out: { p: Prop; x: number; y: number; z: number }[] = [], see = (p: Prop, X: number, y: number, Z: number) => { if (!p.gone && !p.dead && ok(p.k.id) && (X - x) ** 2 + (Z - z) ** 2 < r * r) out.push({ p, x: X, y, z: Z }); }; for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const p of this.grid.get((i + 1000) * 4096 + j + 1000) ?? []) if (!p.body) see(p, p.x, p.y, p.z); for (const l of this.live.values()) see(l.p, l.b.x, l.b.y, l.b.z); return out; }
  /** Somebody rides off on it: gone from here, back in its place once the player is far away. Returns where and how it lay. */
  take(p: Prop): { pos: THREE.Vector3; quat: THREE.Quaternion } { const l = this.live.get(p), at = { pos: l ? l.b.clone() : new THREE.Vector3(p.x, p.y, p.z), quat: l ? l.qb.clone() : quatOf(p.h, p.roll, new THREE.Quaternion()) }; if (!p.home) p.home = this.batch.getMatrix(p.id, new THREE.Matrix4()); if (l) this.retire(l); else { this.soften(p); p.gone = true; this.show(p, false); } p.taken = true; return at; }
  /** The vehicle is gone again: this may come back once the player is far enough away. */ give(p: Prop) { p.taken = false; this.dirty(); }
  private retire(l: Live) { const p = l.p; this.g.physics.removeBody(p.body!); p.body = null; p.gone = true; this.live.delete(p); this.show(p, false); }

  /** 2D box against box. */
  private touches(p: Prop, vx: number, vz: number, c: number, s: number, hx: number, hz: number) {
    const pc = Math.cos(p.h), ps = Math.sin(p.h); for (const q of p.k.shapes) { const lx = (q[0] === 'b' ? q[4] : q[0] === 'c' ? q[3] : 0) * p.sx, lz = (q[0] === 'b' ? q[6] : q[0] === 'c' ? q[5] : 0) * p.sz, ex = (q[0] === 'b' ? q[1] : q[1] as number) * (q[0] === 'b' ? p.sx : 1), ez = (q[0] === 'b' ? q[3] : q[1] as number) * (q[0] === 'b' ? p.sz : 1); const lo = q[0] === 'b' ? q[5] - q[2] : q[0] === 'c' ? q[4] - q[2] : 0; if (lo > 1.6) continue;
      const dx = p.x + pc * lx - ps * lz - vx, dz = p.z + ps * lx + pc * lz - vz, cr = Math.abs(c * pc + s * ps), sr = Math.abs(c * ps - s * pc); if (Math.abs(dx * c + dz * s) > hx + ex * cr + ez * sr) continue; if (Math.abs(-dx * s + dz * c) > hz + ex * sr + ez * cr) continue; if (Math.abs(dx * pc + dz * ps) > ex + hx * cr + hz * sr) continue; if (Math.abs(-dx * ps + dz * pc) > ez + hx * sr + hz * cr) continue; return true; } return false;
  }
  private vehicle(v: Vehicle, dt: number) {
    const sp = Math.hypot(v.vel.x, v.vel.z); if (sp < (v.role === 'parked' ? 2.5 : .7)) return; const c = Math.cos(v.heading), s = Math.sin(v.heading), look = sp * dt * 1.6, hx = v.spec.size[0] / 2 + look * .5 + .06, hz = v.spec.size[2] / 2 + .05, dx = v.vel.x / sp, dz = v.vel.z / sp, cx = v.pos.x + dx * look * .5, cz = v.pos.z + dz * look * .5, R = Math.hypot(hx, hz) + 2.6, need = Math.sqrt(1400 / Math.max(60, v.spec.mass));
    for (let i = Math.floor((cx - R) / CELL); i <= Math.floor((cx + R) / CELL); i++) for (let j = Math.floor((cz - R) / CELL); j <= Math.floor((cz + R) / CELL); j++) { const a = this.grid.get((i + 1000) * 4096 + j + 1000); if (!a) continue; for (const p of a) {
      if (p.body || p.gone || p.k.hold === 'solid' || p.k.hold === 'ghost' || p.y > v.pos.y + v.spec.size[1] || p.y + 1.2 < v.pos.y - .4) continue; if (p.k.hold === 'fixed' && sp < p.k.brk * Math.min(4, need)) continue; if (p.k.hold === 'loose' && p.k.mass > v.spec.mass * 2.5) continue; if (!this.touches(p, cx, cz, c, s, hx, hz)) continue;
      const m = v.spec.mass, share = m / (m + p.k.mass), side = (p.x - v.pos.x) * -dz + (p.z - v.pos.z) * dx, r = Math.random, k = share * (1.05 + r() * .2), tall = p.k.r > 1.4; _v.set(dx * sp * k - dz * side * sp * .16, Math.min(6.5, 1 + sp * (tall ? .1 : .2) * (.7 + r() * .6)), dz * sp * k + dx * side * sp * .16); const w = Math.min(11, sp * (tall ? .16 : .55) * (.6 + r() * .8)); _w.set(-dz * w + (r() - .5) * w * .5, (r() - .5) * w * .7 + side * -.8, dx * w + (r() - .5) * w * .5);
      this.release(p, _v, _w, v); if (!v.remote) { const J = Math.min(.42 * m * sp, p.k.mass * sp * .75); v.body.applyImpulse({ x: -dx * J, y: 0, z: -dz * J }, true); } } }
    for (const l of this.live.values()) { const p = l.p; if (p.again > 0) continue; const o = l.b, rx = o.x - v.pos.x, rz = o.z - v.pos.z; if (Math.abs(rx * c + rz * s) < hx + .5 && Math.abs(-rx * s + rz * c) < hz + .5 && Math.abs(o.y - v.pos.y) < 2.2) { const u = p.body!.linvel(), rel = Math.hypot(u.x - v.vel.x, u.z - v.vel.z); if (rel > 4.5) { p.again = .9; this.g.events.emit('propHit', { kind: p.k.say ?? p.k.id, pos: o.clone(), by: v }); } } }
  }
  private person(c: Character) {
    const sp = Math.hypot(c.vel.x, c.vel.z); if (c.vehicle || (sp < 1.1 && !c.down)) return; const x = c.pos.x + c.vel.x * .05, z = c.pos.z + c.vel.z * .05, i = Math.floor(x / CELL), j = Math.floor(z / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of this.grid.get((i + a + 1000) * 4096 + j + b + 1000) ?? []) {
      if (p.k.hold !== 'loose' || p.k.mass > 20 || p.body || p.gone || Math.abs(p.y - c.pos.y) > 1.4 || !this.touches(p, x, z, 1, 0, .38, .38)) continue; const d = Math.max(.1, sp), dx = c.vel.x / d, dz = c.vel.z / d, k = Math.min(1.15, 12 / p.k.mass) * (.7 + sp * .09); this.release(p, _v.set(dx * sp * k, .5 + sp * .16, dz * sp * k), _w.set(-dz * sp * .7, (Math.random() - .5) * 2, dx * sp * .7), c); }
  }
  /** Push from a gadget or blast. */
  blast(at: THREE.Vector3, r: number, power: number, by?: unknown) { for (const p of [...this.near]) { if (p.body || p.gone || p.k.hold === 'solid' || p.k.hold === 'ghost' || (p.k.hold === 'fixed' && power < 9)) continue; const dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz, (p.y + .5 - at.y) * .6); if (d > r || p.k.mass > power * 16) continue; const f = power * (1 - d / r * .7) * Math.min(1, 25 / p.k.mass + .25), l = Math.hypot(dx, dz) || 1; this.release(p, _v.set(dx / l * f, f * .45, dz / l * f), _w.set((Math.random() - .5) * f, (Math.random() - .5) * f, (Math.random() - .5) * f), by); } }

  fixed(dt: number) {
    const g = this.g, f = g.focus; if (Math.hypot(f.x - this.last.x, f.z - this.last.z) > 11) this.refresh();
    for (let n = 0; n < 45 && this.queue.length; ) { const p = this.queue[this.queue.length - 1]; if (!p.dead && !g.ground.ready(p.x, p.z, 4)) { if (Math.hypot(p.x - f.x, p.z - f.z) < 60 || g.time.frame % 30) break; this.last.x = 1e9; break; } this.queue.pop(); if (p.dead) continue; this.solidify(p); this.near.add(p); this.index(p); n++; }
    for (const v of g.vehicles.all) if (Math.abs(v.pos.x - f.x) < REACH && Math.abs(v.pos.z - f.z) < REACH) this.vehicle(v, dt); for (const c of g.characters.all) if ((c.kind === 'player' || c.kind === 'remote' || c.down) && Math.abs(c.pos.x - f.x) < REACH && Math.abs(c.pos.z - f.z) < REACH) this.person(c);
    for (let i = this.jets.length - 1; i >= 0; i--) { const j = this.jets[i]; j.t += dt; j.h.rate = j.t < 26 ? 90 : 90 * Math.max(.12, 1 - (j.t - 26) / 14); if ((j.wet -= dt) < 0 && j.t < 30) { j.wet = 3.5; const a = Math.random() * 6.28, r = Math.min(4, j.t * .3), x = j.pos.x + Math.cos(a) * r, z = j.pos.z + Math.sin(a) * r, y = g.physics.groundY(x, z, j.pos.y + .4, .4) ?? j.pos.y; g.fx.decal('puddle', new THREE.Vector3(x, y, z), g.ground.normal(x, z, new THREE.Vector3()), 2 + Math.random() * 2); } if (j.t > 42 || Math.hypot(j.pos.x - f.x, j.pos.z - f.z) > 230) { j.h.stop(); this.jets.splice(i, 1); } }
  }
  /** Damping grows with time (rolling resistance), so round things come to rest. */
  postFixed(dt: number) { for (const l of this.live.values()) { const b = l.p.body!, was = l.t; l.t += dt; if (was < 2 && l.t >= 2) { b.setAngularDamping(2.6); b.setLinearDamping(.5); } else if (was < 5 && l.t >= 5) { b.setAngularDamping(9); b.setLinearDamping(2.5); } l.p.again -= dt; l.a.copy(l.b); l.qa.copy(l.qb); if (b.isSleeping()) { l.p.rest += dt; if (l.a.equals(l.b) && l.qa.equals(l.qb)) continue; } const t = b.translation(), r = b.rotation(); l.b.set(t.x, t.y, t.z); l.qb.set(r.x, r.y, r.z, r.w); if (l.a.distanceToSquared(l.b) < 4e-6) l.p.rest += dt; else l.p.rest = Math.max(0, l.p.rest - dt * 2); if (t.y < -200) l.p.rest = 1e3; } }
  update(alpha: number) {
    const cam = this.g.camera; for (const l of [...this.live.values()]) { const p = l.p; if (p.rest > 25) { _v.copy(l.b).sub(cam.position); const d = _v.length(), ahead = _v.dot(_w.set(0, 0, -1).applyQuaternion(cam.quaternion)) / (d || 1); if (d > 95 || (d > 18 && ahead < .2) || p.rest > 900) { this.retire(l); continue; } } if (p.rest > 1.5 && l.t > 3) continue;
      _m.compose(_v.lerpVectors(l.a, l.b, alpha), _q2.slerpQuaternions(l.qa, l.qb, alpha), _s).multiply(l.K); this.batch.setMatrix(p.id, _m); for (const c of p.kids) this.batch.setMatrix(c.id, _k.multiplyMatrices(_m, c.m)); }
  }
  stats() { return { near: this.near.size, live: this.live.size, queue: this.queue.length, hits: this.hits }; }
}
const volume = (d: RAPIER.ColliderDesc) => { const s = d.shape as any; return s.halfExtents ? 8 * s.halfExtents.x * s.halfExtents.y * s.halfExtents.z : s.radius ? Math.PI * s.radius ** 2 * 2 * s.halfHeight : 1; };
/** Curved ramp rising along +X, matching the drawn model. */
function ramp(L: number, W: number, H: number) { const n = 12, V: number[] = [], I: number[] = []; for (let i = 0; i <= n; i++) { const x = -L / 2 + i / n * L, y = H * ((x + L / 2) / L) ** 1.35 + .02; for (const z of [-W / 2, W / 2]) V.push(x, y, z, x, -.3, z); } for (let i = 0; i < n; i++) { const a = i * 4, b = a + 4; I.push(a, a + 2, b, b, a + 2, b + 2, a + 1, b + 1, a, a, b + 1, b, a + 2, a + 3, b + 2, b + 2, a + 3, b + 3); } const e = n * 4; I.push(e, e + 2, e + 1, e + 1, e + 2, e + 3); return RAPIER.ColliderDesc.trimesh(new Float32Array(V), new Uint32Array(I)); }
