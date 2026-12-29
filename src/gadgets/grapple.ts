/** Plunger line: it flies out, sticks to a wall or a vehicle, and reels the player in. It never goes off with a person in the way. */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { G, type Tag } from '../core/physics';
import type { Character, Game } from '../core/types';
import { isQuiet } from '../core/quiet';
import { Ribbon } from './build';
import { LINE } from './defs';
import type { Shots } from './shots';

const NOROT = { x: 0, y: 0, z: 0, w: 1 }, RANGE = 46, FLY = 75, N = 18, d = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), side = new THREE.Vector3(), a = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), X = new THREE.Vector3(1, 0, 0), SOLID = G.GROUND | G.STATIC | G.VEHICLE | G.PROP;
export class Grapple {
  state: 'idle' | 'out' | 'pull' | 'over' | 'back' | 'lower' = 'idle'; private t = 0; private dist = 0; private end = new THREE.Vector3(); private from = new THREE.Vector3(); private n = new THREE.Vector3(); private tag: Tag | undefined; private stuck = 0; private v = 0; private ledge = new THREE.Vector3(); private rope: Ribbon; hand = new THREE.Vector3(); private local: THREE.Vector3 | null = null;
  constructor(private g: Game, parent: THREE.Object3D, mat: THREE.Material) { this.rope = new Ribbon(N, mat, { c: 0xc9b98a, r: .9 }); parent.add(this.rope.mesh); }
  get busy() { return this.state !== 'idle'; }
  /** False if somebody stands in the line. */
  fire(from: THREE.Vector3, dir: THREE.Vector3, eye: THREE.Vector3, look: THREE.Vector3, c: Character): boolean { p.copy(eye).addScaledVector(look, Math.max(0, d.copy(c.pos).sub(eye).setY(0).length() - .2)); const h = this.g.physics.raycast(p, look, RANGE + 6, SOLID); /* people separately, starting beyond our own body: in first person the eye is inside it */ const o = this.g.physics.raycast(p.addScaledVector(look, .9), look, RANGE + 5, G.CHARACTER); if (o && o.tag?.ref !== c && (!h || o.dist + .9 < h.dist)) return false; const hit = h && h.tag?.name !== 'border' ? h : null; this.from.copy(from); this.tag = hit?.tag; if (hit) { this.end.copy(hit.point); this.n.copy(hit.normal); } else { this.end.copy(from).addScaledVector(dir, RANGE * .7); this.n.set(0, 1, 0); } this.dist = this.end.distanceTo(from); if (this.dist > RANGE) { this.end.lerpVectors(from, this.end, RANGE / this.dist); this.dist = RANGE; this.tag = undefined; } if (!hit) this.tag = undefined; this.local = this.tag?.kind === 'vehicle' ? this.tag.ref.object.worldToLocal(this.end.clone()) : null; this.state = 'out'; this.t = 0; this.v = 2; this.stuck = 0; this.hit = !!this.tag; if (this.hit && (this.end.y - this.g.map.height(this.end.x, this.end.z) > LINE.high || Math.hypot(this.end.x - 240, this.end.z + 13) < 17 || isQuiet(this.end.x, this.end.z))) { this.hit = false; this.tag = undefined; this.local = null; this.high = true; } else this.high = false; return true; }
  /** The last throw was at something it may not climb. */ high = false;
  private down: { path: THREE.Vector3[]; at: number; top: THREE.Vector3 } | null = null;
  /** Nearest way off a roof: a spot at its edge and the ground below, or null. */
  edge(c: Character): THREE.Vector3[] | null {
    const g = this.g, m = g.map, P = g.physics, { x, y, z } = c.pos; let best: THREE.Vector3[] | null = null, d0 = 1e9; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a); for (let k = .6; k < 16 && k < d0; k += .6) { const px = x + cx * k, pz = z + cz * k, f = P.groundY(px, pz, y + 1.2, 0); if (f === null) break; if (f > y + 1.1) break; if (y - f < 2.2) continue; if (f - m.height(px, pz) > 1.2) continue; const ox = px + cx * .35, oz = pz + cz * .35, low = P.groundY(ox, oz, y + .5, 0); if (low === null || low - m.height(ox, oz) > 1.2 || isQuiet(ox, oz)) break; if (P.raycast({ x: ox, y: y + .5, z: oz }, { x: -cx, y: 0, z: -cz }, .3, SOLID)) break; /* on a sloping roof the eave is lower than where one stands */ const ex = px - cx * .75, ez = pz - cz * .75, eave = P.groundY(ex, ez, y + 1.2, 0); if (eave === null || eave - low < 2) break; best = [new THREE.Vector3(ex, eave + .02, ez), new THREE.Vector3(ox, eave + .1, oz), new THREE.Vector3(ox, low + .03, oz)]; d0 = k; break; } } return best;
  }
  /** Lets the player down the outside of a building, upright and slowly. */
  lower(c: Character, path: THREE.Vector3[]) { this.state = 'lower'; this.t = 0; this.v = 0; this.hit = false; this.down = { path: [c.pos.clone(), ...path], at: 0, top: path[0].clone().setY(path[0].y + .25) }; this.end.copy(this.down.top); c.data.carried = true; c.stopAction(); }
  get lowering() { return this.state === 'lower'; }
  /** Fixed step, after the characters. */
  fixed(c: Character, dt: number) { const d1 = this.down; if (this.state !== 'lower' || !d1) return; if (c.down || c.dead || c.vehicle) { this.drop(); return; } const to = d1.path[d1.at + 1], last = d1.at === d1.path.length - 2, l = a.copy(to).sub(c.pos).length(), sp = last ? Math.min(LINE.down, .6 + l * 1.4) : 2.2; this.v += (sp - this.v) * (1 - Math.exp(-dt * 5)); const go = Math.min(l, this.v * dt); if (l > 1e-4) { a.multiplyScalar(go / l); c.pos.add(a); c.vel.copy(a).divideScalar(dt); } const out = d1.path[2], roof = d1.path[1]; c.heading = Math.atan2(roof.z - out.z, roof.x - out.x); c.grounded = d1.at === 0; if (d1.at === 0) c.heading = Math.atan2(to.z - c.pos.z, to.x - c.pos.x) || c.heading; else if (c.action !== 'glide') c.play('glide', { hold: true }); if (l - go < .02) { d1.at++; if (d1.at >= d1.path.length - 1) this.drop(); } }
  private hit = false; private probe: RAPIER.Ball | null = null;
  /** Returns the thing that was caught, on the frame the hook bites. */
  update(c: Character, dt: number, onBite: (tag: Tag, at: THREE.Vector3) => void) {
    if (this.state === 'idle' || this.state === 'lower') return; const g = this.g; this.t += dt; if (this.local && this.tag) { if (this.tag.ref.removed) return this.drop(); this.end.copy(this.local); this.tag.ref.object.localToWorld(this.end); } if (c.down || c.dead || c.vehicle) return this.drop();
    if (this.state === 'out') { if (this.t * FLY < this.dist) return; if (!this.hit || !this.tag) { this.state = 'back'; this.t = 0; return; } g.fx.burst('dust', this.end, { count: 3, scale: .3, color: 0xd8d2c6 }); g.audio.play('gadget.sticky', { pos: this.end.clone(), volume: .7 }); onBite(this.tag, this.end); g.input.rumble(.5, .5, 90); this.state = 'pull'; this.t = 0; return; }
    if (this.state === 'back') { if (this.t > .25) this.drop(); return; } if (g.input.pressed('jump') && this.t > .15) return this.drop();
    if (this.state === 'over') { const u = Math.min(1, this.t / .42), up = Math.min(1, u / .6), ac = Math.max(0, (u - .45) / .55); p.set(this.from.x + (this.ledge.x - this.from.x) * ac, this.from.y + (this.ledge.y - this.from.y) * up, this.from.z + (this.ledge.z - this.from.z) * ac); c.teleport(p, c.heading); if (u >= 1) this.drop(); return; }
    a.copy(c.pos); a.y += .95; d.copy(this.end).addScaledVector(this.n, .5).sub(a); const l = d.length(); d.divideScalar(l || 1); this.v = Math.min(19, this.v + 34 * dt); let go = Math.min(l, this.v * Math.min(1, l / 2.5 + .25) * dt);
    if (l < .75 || this.stuck > .3 || this.t > 5) { this.finish(c); return; } const h = g.physics.world.castShape(a, NOROT, d, (this.probe ??= new g.physics.R.Ball(.3)), 0, go, true, g.physics.R.QueryFilterFlags.EXCLUDE_SENSORS, 0xffff0000 | (G.GROUND | G.STATIC | G.PROP)); const was = l;
    if (h) { go = Math.max(0, h.time_of_impact - .01); q.set(h.normal1.x, h.normal1.y, h.normal1.z); if (q.dot(d) > 0) q.negate(); a.addScaledVector(d, go); p.copy(d).addScaledVector(q, -d.dot(q)).multiplyScalar(this.v * dt * .8); if (q.y < .5) p.y += this.v * dt * .35; const k = p.length(); if (k > 1e-4 && !g.physics.raycast(a, side.copy(p).divideScalar(k), k + .3, G.GROUND | G.STATIC | G.PROP)) a.add(p); } else a.addScaledVector(d, go);
    if (was - a.distanceTo(q.copy(this.end).addScaledVector(this.n, .5)) < .6 * dt) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt); c.teleport(p.set(a.x, a.y - .95, a.z), Math.hypot(d.x, d.z) > .2 ? Math.atan2(d.z, d.x) : c.heading);
  }
  /** At the wall: if its top is within reach, go over it; otherwise let go. */
  private finish(c: Character) {
    const g = this.g, h = Math.hypot(this.n.x, this.n.z); if (h > .4) { const x = this.end.x - this.n.x / h * .5, z = this.end.z - this.n.z / h * .5, t = g.physics.raycast({ x, y: this.end.y + 2.6, z }, { x: 0, y: -1, z: 0 }, 3.4, SOLID); if (t && t.normal.y > .55 && t.point.y > c.pos.y - .2 && !g.physics.raycast({ x, y: t.point.y + .15, z }, { x: 0, y: 1, z: 0 }, 1.6, G.STATIC)) { this.ledge.copy(t.point); this.ledge.y += .04; this.from.copy(c.pos); this.state = 'over'; this.t = 0; return; } } this.drop();
  }
  drop() { if (this.state === 'lower') { const c = this.g.player.char; c.data.carried = false; if (c.action === 'glide') c.stopAction(); this.down = null; } this.state = 'idle'; this.rope.show(false); }
  draw(shots: Shots) {
    if (this.state === 'idle' || (this.state === 'lower' && !this.down?.at)) { this.rope.show(false); return; } const cam = this.g.camera.position, u = this.state === 'out' ? Math.min(1, this.t * FLY / (this.dist || 1)) : this.state === 'back' ? 1 - Math.min(1, this.t / .25) : 1; p.lerpVectors(this.hand, this.end, u); const L = p.distanceTo(this.hand), sag = (this.state === 'out' ? .05 : this.state === 'back' ? .3 : .012) * L; d.copy(p).sub(this.hand);
    for (let i = 0; i < N; i++) { const t = i / (N - 1); q.copy(this.hand).addScaledVector(d, t); q.y -= Math.sin(t * Math.PI) * sag; if (this.state === 'out') { q.y += Math.sin(t * 22 - this.t * 40) * .05 * (1 - t) * Math.min(1, L); } this.rope.set(i, q, d, .009, cam); } this.rope.show(true); Q.setFromUnitVectors(X, side.copy(d).normalize()); shots.put('hook', M.compose(p, Q, ONE), 0xffffff);
  }
}
