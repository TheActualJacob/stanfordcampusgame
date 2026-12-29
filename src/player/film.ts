/** Cinematic driving view: cameras standing by the road ahead that follow the car past, each kept while the picture is good. */
import * as THREE from 'three';
import type { Game, Vehicle } from '../core/types';
import type { Boom } from './collide';
import { clamp, ease, wobble } from './math';

const look = new THREE.Vector3(), dir = new THREE.Vector3();
export class Film {
  private pos = new THREE.Vector3(); private aim = new THREE.Vector3(); private age = 99; private blind = 0; private fov = 40; private ride = 0; private rideSide = 1; private seed = 0; /** True on frames where the picture cuts. */ cut = false;
  constructor(private g: Game, private boom: Boom) {}
  reset() { this.age = 99; }
  private place(v: Vehicle): boolean {
    const s = Math.hypot(v.vel.x, v.vel.z), a = s > 2 ? Math.atan2(v.vel.z, v.vel.x) : v.heading, fx = Math.cos(a), fz = Math.sin(a), R = Math.random; look.copy(v.object.position).setY(v.object.position.y + v.spec.size[1] * .6);
    for (let i = 0; i < 9; i++) { const ahead = 9 + s * (1.5 + R() * 1.1), side = (R() < .5 ? -1 : 1) * (3.6 + R() * 7), x = look.x + fx * ahead - fz * side, z = look.z + fz * ahead + fx * side, low = R() < .6, y = this.g.map.height(x, z) + (low ? .45 + R() * .7 : 2.4 + R() * 3.6); if (this.g.map.buildingAt(x, z) || this.g.ground.waterAt(x, z)) continue; this.pos.set(x, y, z); if (!this.boom.sees(this.pos, look)) continue; dir.set(-fx, 0, -fz); this.ride = 0; return true; } return false;
  }
  update(v: Vehicle, dt: number, cam: THREE.PerspectiveCamera) {
    this.age += dt; this.cut = false; const o = v.object.position, d = this.pos.distanceTo(o), away = (o.x - this.pos.x) * v.vel.x + (o.z - this.pos.z) * v.vel.z > 0; look.set(o.x, o.y + v.spec.size[1] * .5, o.z).addScaledVector(v.vel, .06); this.blind = !this.ride && !this.boom.sees(this.pos, look) ? this.blind + dt : 0;
    if (this.age > (this.ride ? 5 : 9) || this.blind > .45 || (!this.ride && ((away && d > 34) || d > 130))) { this.cut = true; this.age = 0; this.blind = 0; this.seed = Math.random() * 99; if (!this.place(v)) { this.ride = 1 + ((Math.random() * 2) | 0); this.rideSide = Math.random() < .5 ? -1 : 1; } this.aim.copy(look); }
    const [L, H, W] = v.spec.size, t = this.g.time.now;
    if (this.ride) { const low = this.ride === 1; cam.position.set(low ? L * .5 + 1.6 : -L * .5 - .3, low ? .55 : H * .55, this.rideSide * (W * .5 + (low ? 1.5 : .9))).applyQuaternion(v.object.quaternion).add(o); const g = this.g.map.height(cam.position.x, cam.position.z) + .35; if (cam.position.y < g) cam.position.y = g; this.aim.set(low ? -.2 * L : L, H * .5, low ? 0 : this.rideSide * W * .4).applyQuaternion(v.object.quaternion).add(o); this.fov += (48 - this.fov) * ease(dt, this.cut ? 1e-4 : .3); }
    else { cam.position.copy(this.pos); this.aim.lerp(look, ease(dt, .07)); const want = clamp(2 * Math.atan(L * 1.15 / Math.max(3, this.pos.distanceTo(o))) * 57.3, 15, 62); this.fov += (want - this.fov) * ease(dt, this.cut ? 1e-4 : .5); }
    cam.up.set(0, 1, 0); cam.lookAt(this.aim); cam.rotateY(wobble(t * .9, this.seed) * .004); cam.rotateX(wobble(t * 1.1, this.seed + 3) * .003); return this.fov;
  }
}
