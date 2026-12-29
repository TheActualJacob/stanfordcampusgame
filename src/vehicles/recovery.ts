/** Where vehicles stand: resting pose on uneven ground, free spots, getting unstuck, and never losing one through the world. */
import * as THREE from 'three';
import { G, groups } from '../core/physics';
import { MASK } from '../core/mapdata';
import type { Game } from '../core/types';
import type { Rig } from './tuning';
import type { VehicleImpl } from './vehicle';

const BLOCK = groups(0xffff, G.STATIC | G.VEHICLE), qy = new THREE.Quaternion(), qp = new THREE.Quaternion(), qr = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
/** Margin to the invisible border walls. */ export const EDGE = 16;
/** How far a parked bike or scooter leans on its side stand, to the left, radians. */ export const STAND = .11;

/** Ground height under a point near `y`: decks and kerbs count, roofs far above do not. */
export function floorAt(g: Game, x: number, z: number, y?: number): number { const t = g.map.height(x, z), from = y ?? t; return g.physics.groundY(x, z, from, 1.3) ?? t; }

/** Position and rotation that put all wheels on the ground at a heading. */
export function restPose(g: Game, rig: Rig, x: number, y: number | undefined, z: number, heading: number, p: THREE.Vector3, q: THREE.Quaternion) {
  const T = rig.tune, c = Math.cos(heading), s = Math.sin(heading), t = Math.max(T.track, .01), base = floorAt(g, x, z, y), at = (fx: number, rz: number) => { const h = floorAt(g, x + c * fx - s * rz, z + s * fx + c * rz, base); return Math.abs(h - base) > 1.6 ? base : h; };
  let pitch: number, roll = 0, py: number; const [xf, xr] = T.axle;
  if (T.kind === 'car') { const a = at(xf, -t), b = at(xf, t), d = at(xr, -t), e = at(xr, t), f = (a + b) / 2, r = (d + e) / 2; pitch = Math.atan2(f - r, xf - xr); roll = -Math.atan2((b + e - a - d) / 2, 2 * t); py = r + (f - r) * (-xr / (xf - xr)); }
  else { const f = at(xf, 0), r = at(xr, 0); pitch = Math.atan2(f - r, xf - xr); py = (f + r) / 2; if (T.clear > .1) roll = -STAND; }
  q.copy(qy.setFromAxisAngle(Y, -heading)).multiply(qp.setFromAxisAngle(Z, pitch)).multiply(qr.setFromAxisAngle(X, roll)); p.set(x, py, z); return p;
}
/** Is the space above a pose free of walls and other vehicles? */
export function isClear(g: Game, v: VehicleImpl, p: THREE.Vector3, q: THREE.Quaternion): boolean {
  const [l, h, w] = v.spec.size, shape = new g.physics.R.Cuboid(l / 2 - .05, Math.max(.05, h * .32), w / 2 - .05), c = new THREE.Vector3(0, Math.max(.4, h * .62), 0).applyQuaternion(q).add(p);
  return !g.physics.world.intersectionWithShape(c, q, shape, g.physics.R.QueryFilterFlags.EXCLUDE_SENSORS, BLOCK, undefined, v.body);
}
/** Closest free standing pose: the spot itself, a ring around it, then the nearest road. */
export function findSpot(g: Game, v: VehicleImpl, x: number, y: number | undefined, z: number, heading: number, p: THREE.Vector3, q: THREE.Quaternion): boolean {
  restPose(g, v.rig, x, y, z, heading, p, q); if (g.map.inWorld(x, z, EDGE) && isClear(g, v, p, q)) return true;
  for (const r of [1.5, 3, 5, 8]) for (let i = 0; i < 8; i++) { const a = heading + i * Math.PI / 4, nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r; if (!g.map.inWorld(nx, nz, EDGE)) continue; restPose(g, v.rig, nx, y, nz, heading, p, q); if (Math.abs(p.y - (y ?? p.y)) < 3 && isClear(g, v, p, q)) return true; }
  const m = 40, cx = Math.max(-2624 + m, Math.min(2496 - m, x)), cz = Math.max(-2592 + m, Math.min(2528 - m, z)), e = g.map.nearestEdge(cx, cz, MASK.drive, 900, k => !k.tunnel && !k.bridge); if (!e) { restPose(g, v.rig, cx, undefined, cz, heading, p, q); return false; }
  const o = { x: 0, z: 0, heading: 0 }; for (let k = 0; k < 8; k++) { g.map.along(e.edge, e.s + (k % 2 ? 1 : -1) * k * 5, o); if (!g.map.inWorld(o.x, o.z, EDGE)) continue; const h = Math.cos(o.heading - heading) < 0 ? o.heading + Math.PI : o.heading; restPose(g, v.rig, o.x, undefined, o.z, h, p, q); if (isClear(g, v, p, q)) return true; }
  restPose(g, v.rig, cx, undefined, cz, heading, p, q); return false;
}

/** Watches one vehicle for being on its roof, high-centred, lost below the terrain or outside the world. */
export class Recovery {
  private over = 0; private stuck = 0; private sx = 0; private sz = 0; private flips = 0; private last = -99; private good = new THREE.Vector3(); private goodH = 0; private goodT = 0;
  constructor(private g: Game, private v: VehicleImpl) { this.good.copy(v.pos); this.goodH = v.heading; }
  reset() { this.over = this.stuck = 0; this.sx = this.v.pos.x; this.sz = this.v.pos.z; }
  /** Upright again on the spot; a second call within 6 s moves it to the nearest clear road. */
  flip() {
    const v = this.v, now = this.g.time.now; if (now - this.last < .4) return; this.flips = now - this.last < 6 ? this.flips + 1 : 0; this.last = now; const p = new THREE.Vector3(), q = new THREE.Quaternion();
    if (this.flips) { const e = this.g.map.nearestEdge(v.pos.x, v.pos.z, MASK.drive, 900, k => !k.tunnel && !k.bridge); if (e && this.g.map.inWorld(e.x, e.z, EDGE)) findSpot(this.g, v, e.x, undefined, e.z, e.heading, p, q); else findSpot(this.g, v, v.pos.x, undefined, v.pos.z, v.heading, p, q); this.flips = 0; } else findSpot(this.g, v, v.pos.x, v.pos.y + .3, v.pos.z, v.heading, p, q);
    p.y += .06; v.place(p, q);
  }
  step(dt: number) {
    const v = this.v, p = v.pos, l = v.vel; if (!Number.isFinite(p.x + p.y + p.z + l.x + l.y + l.z + v.quat.x + v.quat.w)) return this.rescue();
    if (!this.g.map.inWorld(p.x, p.z, 6)) return this.rescue(); const t = this.g.map.height(p.x, p.z); if (p.y < t - 1.4 || p.y > t + 900) { if (p.y < t - 1.4 && p.y > t - 12) { p.y = t + .25; v.body.setTranslation(p, true); v.body.setLinvel({ x: l.x, y: 0, z: l.z }, true); return; } return this.rescue(); }
    if (v.grounded && (this.goodT += dt) > .5) { this.goodT = 0; this.good.copy(p); this.goodH = v.heading; }
    if (v.isTwo && v.fallen && v.busy && !v.driver && !v.wrecked) { if (l.lengthSq() < 1 && (this.over += dt) > 2.5) v.standUp(); return; } // AI without a body picks it up after a while
    if (!v.driver || v.wrecked) { this.over = this.stuck = 0; return; } const slow = l.lengthSq() < 1.6;
    if (v.isTwo) { if (v.fallen) v.standUp(); return; }
    if (v.upY < .42 && slow) { if ((this.over += dt) > 2) { this.over = 0; this.last = -99; this.flip(); } } else this.over = 0;
    if (v.controls.throttle + v.controls.brake > .5 && !v.controls.handbrake && slow) { this.stuck += dt; if (this.stuck > 2.5) { let on = 0; for (const w of v.wheels) if (w.onGround) on++; if (on < 3 && Math.hypot(p.x - this.sx, p.z - this.sz) < .8) { v.body.setLinvel({ x: l.x - Math.cos(v.heading) * 1.5, y: 3.2, z: l.z - Math.sin(v.heading) * 1.5 }, true); v.ignoreImpacts(.5); } this.stuck = 0; this.sx = p.x; this.sz = p.z; } } else { this.stuck = 0; this.sx = p.x; this.sz = p.z; }
  }
  /** Back to the last good spot, or a road nearby if that is gone too. */
  private rescue() { const v = this.v, p = new THREE.Vector3(), q = new THREE.Quaternion(), ok = Number.isFinite(this.good.x) && this.g.map.inWorld(this.good.x, this.good.z, EDGE); findSpot(this.g, v, ok ? this.good.x : -62, ok ? this.good.y : undefined, ok ? this.good.z : -330, this.goodH, p, q); v.place(p, q); this.good.copy(p); }
}
