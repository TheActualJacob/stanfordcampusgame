/**
 * The camera. One rig, several views: behind the player on foot, over the shoulder when aiming, behind a vehicle, first person, bonnet,
 * roadside film cameras, and scripted shots that blend in and out. Framing keeps the horizon near the upper third so the campus is in the picture.
 */
import * as THREE from 'three';
import type { Character, Game, Vehicle } from '../core/types';
import { Boom } from './collide';
import { Film } from './film';
import { CAM } from './tune';
import { clamp, ease, lerp, smooth, Spring, wobble, wrap } from './math';

export type View = 'near' | 'far' | 'first' | 'hood' | 'cinematic';
export interface Shot { pos: THREE.Vector3; look: THREE.Vector3; fov?: number; blend?: number }
const FOOT: View[] = ['near', 'far', 'first'], CAR: View[] = ['near', 'far', 'hood', 'cinematic'];
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), pivot = new THREE.Vector3(), head = new THREE.Vector3(), tmp = new THREE.Vector3(), M = new THREE.Matrix4(), ZERO = new THREE.Vector3(), QB = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);

export class Rig {
  yaw = 0; pitch = CAM.foot.pitch; foot: View = 'near'; car: View = 'near'; private boom: Boom; private film: Film; private quiet = 9; private y = new Spring(0, 16); private fov = new Spring(62, 7); private aimK = 0; private runK = 0; private crouchK = 0; private pull = new Spring(0, 5); private lastSpeed = 0; private kickP = 0; private kickY = 0; private dip = new Spring(0, 15); private riding: Vehicle | null = null; private first = true; private wasBack = false; private yawV = 0; private lookRate = 0; private size = new Spring(0, 4);
  /** the camera's pivot in the last frame, and what is left of a change of it */ private spot = new THREE.Vector3(); private carry = new THREE.Vector3(); private swap = false; /** seconds since getting in */ private aboard = 9;
  shot: Shot | null = null; private mix = 1; private mixT = 1; private back = 0; private fromP = new THREE.Vector3(); private fromQ = new THREE.Quaternion(); private fromF = 62; private hidden = false; /** Set when the picture jumped on purpose. */ cut = false; private relax = false; private wasFirst = false; private glideK = 0; private tilt = 0; private lens = false; private lensCut = false; private eyeF = 0; private eyeH = 1.6;
  constructor(private g: Game) { this.boom = new Boom(g); this.film = new Film(g, this.boom); }
  get view(): View { return this.g.player.char?.vehicle ? this.car : this.foot; }
  cycle(inCar: boolean) { if (inCar) { this.car = CAR[(CAR.indexOf(this.car) + 1) % CAR.length]; this.film.reset(); } else this.foot = FOOT[(FOOT.indexOf(this.foot) + 1) % FOOT.length]; }
  /** Straight behind the player, no travel. */
  snap(yaw: number) { this.yaw = yaw; this.yawV = 0; this.pitch = this.g.player.char?.vehicle ? CAM.car.pitch : CAM.foot.pitch; this.first = true; this.film.reset(); }
  /** 0..1, set by the player: the world turns a little. */ dizzy = 0;
  kick(p: number, y = 0) { this.kickP += p; this.kickY += y; } land(v: number) { this.dip.v -= clamp(v * .32, 0, 3.4); }
  setShot(s: Shot | null) { const c = this.g.camera, blend = s ? s.blend ?? 0 : this.shot?.blend ?? 0; if (s && this.shot && !s.blend) { this.shot = s; return; } if (s || this.shot) { this.fromP.copy(c.position); this.fromQ.copy(c.quaternion); this.fromF = c.fov; this.mix = 0; this.mixT = Math.max(0, blend); if (!blend) this.cut = true; } this.shot = s; }

  /** Look input. Runs in update() so that movement uses this frame's direction. */
  look(dx: number, dy: number, c: Character, aiming: boolean, dt: number) {
    const v = c.vehicle, lens = this.g.gadgets.finder?.on ? Math.tan(this.g.camera.fov * Math.PI / 360) / .6 : 0, k = lens ? clamp(lens, .06, 1) : aiming ? .62 : 1; this.lookRate = dt > 0 ? dx / dt : 0; if (Math.abs(dx) + Math.abs(dy) > 1e-5) { this.quiet = 0; this.relax = false; } else this.quiet += dt; this.yaw = wrap(this.yaw + dx * k); this.pitch = clamp(this.pitch - dy * k, CAM.minPitch, v ? .5 : CAM.maxPitch); if (dt <= 0) return;
    if (v) { const s = Math.hypot(v.vel.x, v.vel.z), slide = s > 4 && v.speed > 0 ? wrap(Math.atan2(v.vel.z, v.vel.x) - v.heading) : 0, to = wrap(v.heading + clamp(slide, -.6, .6) * .55); // look a little into the slide
      this.aboard += dt; if (this.quiet > CAM.wait && (Math.abs(v.speed) > 1.5 && v.speed > -1.5 || this.aboard < 2 /* swing round behind while climbing in */)) { const e = wrap(to - this.yaw), w = lerp(2.2, 5.2, clamp(s / 22, 0, 1)); this.yawV += (w * w * e - 2 * w * this.yawV) * dt; this.yaw = wrap(this.yaw + this.yawV * dt); this.pitch += (CAM.car.pitch - this.pitch) * ease(dt, .9); } else this.yawV = 0; }
    else if (this.g.gadgets.glider?.flight && !lens) { const f = this.g.gadgets.glider.flight; if (this.quiet > CAM.wait) { const e = wrap(Math.atan2(c.vel.z, c.vel.x) + f.bank * .3 - this.yaw), w = 2; this.yawV += (w * w * e - 2 * w * this.yawV) * dt; this.yaw = wrap(this.yaw + this.yawV * dt); this.pitch += (CAM.glide.pitch - this.pitch) * ease(dt, 1.1); } else this.yawV = 0; }
    else if (this.g.gadgets.gaze && this.quiet > .5) { const z = this.g.gadgets.gaze, e = wrap(z.yaw - this.yaw); this.yawV = 0; this.yaw = wrap(this.yaw + e * ease(dt, .5)); this.pitch += (z.pitch - this.pitch) * ease(dt, .6); }
    else { this.yawV = 0; const s = Math.hypot(c.vel.x, c.vel.z); if (this.g.input.device === 'pad' && this.quiet > 1.1 && s > 2 && !aiming) { const e = wrap(Math.atan2(c.vel.z, c.vel.x) - this.yaw); if (Math.abs(e) < 2.2) this.yaw = wrap(this.yaw + e * ease(dt, 1.5)); this.pitch += (CAM.foot.pitch - this.pitch) * ease(dt, 2.2); } }
  }
  private axes(yaw: number, pitch: number) { const cp = Math.cos(pitch); fwd.set(Math.cos(yaw) * cp, Math.sin(pitch), Math.sin(yaw) * cp); right.set(-Math.sin(yaw), 0, Math.cos(yaw)); }
  private aimAlong() { this.g.camera.quaternion.setFromRotationMatrix(M.lookAt(ZERO, fwd, up)); }

  update(c: Character, aiming: boolean, dt: number) {
    const g = this.g, cam = g.camera, v = c.vehicle, o = (v ?? c).object.position, base = g.settings.fov || 62, back = g.input.down('lookBack') && g.state === 'playing' && !this.shot; let fov = base; const lens = !v && !c.down && !this.shot && g.gadgets.finder?.on ? g.gadgets.finder : null; if (!!lens !== this.lens) { this.lens = !!lens; this.lensCut = true; this.wasFirst = false; } this.cut = this.first; this.kickP *= 1 - ease(dt, .09); this.kickY *= 1 - ease(dt, .09); this.dip.step(0, dt);
    if (v !== this.riding) { if (v) { this.pitch += (CAM.car.pitch - this.pitch) * .5; this.quiet = CAM.wait; this.aboard = 0; } this.riding = v; this.swap = true; this.lastSpeed = v?.speed ?? 0; this.film.reset(); }
    if (v || (this.foot !== 'first' && !lens)) this.wasFirst = false; let show = true; const yaw = this.yaw + this.kickY, pitch = this.pitch + this.kickP;
    if (v && this.car === 'cinematic' && !back) { fov = this.film.update(v, dt, cam); this.cut ||= this.film.cut; this.fov.set(fov); }
    else if (v && this.car === 'hood' && !back) { const [L, H] = v.spec.size, two = v.spec.seats[0].pose === 'bike' || v.spec.seats[0].pose === 'moto' || v.spec.seats[0].pose === 'stand'; if (two) head.set(v.spec.seats[0].pos[0] + .28, v.spec.seats[0].pos[1] + (v.spec.seats[0].pose === 'stand' ? 1.55 : .78), 0); else head.set(L * (v.spec.cls === 'bus' || v.spec.cls === 'van' || v.spec.cls === 'cart' ? .5 : .27), v.spec.cls === 'bus' ? 1.7 : H * .8, 0); cam.position.copy(head).applyQuaternion(v.object.quaternion).add(o); cam.quaternion.copy(v.object.quaternion).multiply(QB.setFromAxisAngle(up, -Math.PI / 2)); if (this.quiet < CAM.wait) cam.quaternion.multiply(QB.setFromAxisAngle(up, -clamp(wrap(yaw - v.heading), -2.2, 2.2))); cam.quaternion.multiply(QB.setFromAxisAngle(tmp.set(1, 0, 0), -.03 + (this.quiet < CAM.wait ? pitch - CAM.car.pitch : 0))); fov = base + 8 + CAM.fovCar * clamp(Math.abs(v.speed) / CAM.fovAt, 0, 1); show = !two; if (two) show = false; }
    else if (!v && (this.foot === 'first' || lens) && !c.down) { // the real body stays in the picture; the eye sits just in front of the face
      this.axes(yaw, clamp(pitch, -1.45, 1.4)); if (back) { fwd.x *= -1; fwd.z *= -1; } const s = Math.hypot(c.vel.x, c.vel.z), b = c.grounded ? clamp(s / 6, 0, 1) : 0, t = g.time.now * (6 + s * .9), fx = back ? -Math.cos(yaw) : Math.cos(yaw), fz = back ? -Math.sin(yaw) : Math.sin(yaw); c.bone('head').getWorldPosition(head); head.sub(o);
      const lead = clamp(head.x * fx + head.z * fz, -.1, .4), high = clamp(head.y, .6, 1.75), k = this.first || this.wasFirst !== true ? 1 : ease(dt, .09); this.eyeF += (lead - this.eyeF) * k; this.eyeH += (high - this.eyeH) * k; this.wasFirst = true;
      pivot.set(o.x, o.y + this.eyeH + CAM.eye.up + Math.sin(t) * .014 * b + this.dip.x * .1, o.z); tmp.set(fx, 0, fz); const reach = this.eyeF + CAM.eye.ahead, room = reach > 0 ? this.boom.cast(pivot, tmp, .16, reach + .06, null) - .06 : reach; cam.position.copy(pivot).addScaledVector(tmp, Math.min(reach, Math.max(0, room))).addScaledVector(right, Math.cos(t * .5) * .012 * b - (g.player.climbing || back || g.gadgets.current === 'fists' ? 0 : CAM.eye.left)); this.aimAlong(); fov = base + 6 + (aiming ? -18 : 0) + b * 2; if (lens) { fov = lens.fov; this.fov.set(fov); show = false; } }
    else this.follow(c, v, o, back ? yaw + Math.PI : yaw, back ? CAM.foot.pitch : pitch, aiming && !back, back !== this.wasBack, dt, base, f => { fov = f; }, s => { show = s; });
    this.wasBack = back; if (this.lensCut) { this.lensCut = false; this.cut = true; this.fov.set(fov); } if (this.first) this.fov.set(fov); this.fov.step(fov, dt); let F = this.fov.x;
    if (this.mix < 1 || this.shot) { // scripted shots and the way back from them
      this.mix = this.mixT > 0 ? Math.min(1, this.mix + dt / this.mixT) : 1; const k = smooth(this.mix); if (this.shot) { cam.position.copy(this.shot.pos); cam.up.set(0, 1, 0); cam.lookAt(this.shot.look); F = this.shot.fov ?? base; show = true; } if (k < 1) { cam.position.lerpVectors(this.fromP, cam.position, k); cam.quaternion.slerpQuaternions(this.fromQ, QB.copy(cam.quaternion), k); F = lerp(this.fromF, F, k); } }
    if (!this.shot && dt > 0) this.shakes(c, v, dt);
    this.hide(c, !show); if (Math.abs(cam.fov - F) > .01) { cam.fov = F; cam.updateProjectionMatrix(); } this.first = false;
  }
  private follow(c: Character, v: Vehicle | null, o: THREE.Vector3, yaw: number, pitch: number, aiming: boolean, jump: boolean, dt: number, base: number, setFov: (f: number) => void, setShow: (s: boolean) => void) {
    const g = this.g, cam = g.camera, inside = !!g.interiors.current; this.axes(yaw, pitch); let want: number, fov = base, R = CAM.radius;
    if (v) {
      const [L, H] = v.spec.size, s = Math.abs(v.speed), k = clamp(s / CAM.fovAt, 0, 1), acc = dt > 0 ? (v.speed - this.lastSpeed) / dt : 0; this.lastSpeed = v.speed; this.pull.step(clamp(acc * .055, -.55, .75), dt); this.size.step(L, dt); if (this.first || Math.abs(this.size.x) < .1) this.size.set(L);
      const small = L < 2.6, top = Math.max(small ? 1.35 : CAM.car.height, H * (H > 2 ? .82 : .72)); pivot.set(o.x, o.y + top, o.z); head.copy(pivot); head.y = o.y + Math.max(.9, H * .75); if (this.first) this.y.set(pivot.y); if (Math.abs(this.y.x - pivot.y) > 4) this.y.set(pivot.y); this.y.step(pivot.y, dt, 14); pivot.y = clamp(this.y.x, pivot.y - .35, pivot.y + .35);
      want = CAM.car.dist + (small ? .9 : 0) + this.size.x * CAM.car.len + (this.car === 'far' ? 2.2 + L * .35 : 0) + k * CAM.pull + this.pull.x; fov = base + CAM.fovCar * smooth(k) + (v.controls.boost && (v.boostCharge ?? 0) > .02 && s > 3 ? 5 : 0); this.aimK = 0; pivot.y += .3 + H * .1;
    } else {
      this.aimK += ((aiming ? 1 : 0) - this.aimK) * ease(dt, .085); const s = Math.hypot(c.vel.x, c.vel.z); this.runK += (clamp((s - 4.4) / 2, 0, 1) - this.runK) * ease(dt, .35); this.crouchK += ((g.player.crouched ? 1 : 0) - this.crouchK) * ease(dt, .14); const A = this.aimK, low = c.down ? .75 : c.swimming ? .95 : 0;
      const hgt = CAM.foot.height - this.crouchK * .48 - low + this.dip.x * .1, y = o.y + hgt; if (this.first || Math.abs(this.y.x - y) > 3) this.y.set(y); this.y.step(y, dt, 17); head.set(o.x, o.y + Math.max(.55, hgt), o.z); pivot.set(o.x, clamp(this.y.x, y - .4, y + .4) + CAM.foot.rise * (1 - A * .4), o.z);
      const side = lerp(CAM.foot.shoulder, CAM.aim.shoulder, A) * (inside ? .8 : 1), room = this.boom.cast(head, tmp.copy(right), .24, side + .12, null) - .12; pivot.addScaledVector(right, Math.max(0, Math.min(side, room))); head.y = pivot.y; want = lerp((inside ? CAM.inside : this.foot === 'far' ? CAM.foot.far : CAM.foot.dist) + this.runK * .45, CAM.aim.dist, A); fov = base + CAM.aim.fov * A + CAM.fovSprint * this.runK; if (pitch > .1) want *= 1 - .35 * clamp(pitch, 0, 1);
    }
    const gl = v ? null : g.gadgets.glider?.flight ?? null, on = v ? null : g.gadgets.ride ?? null; this.glideK += (((gl || on) && !aiming ? 1 : 0) - this.glideK) * ease(dt, gl ? .55 : .3); if (this.glideK > .002) { const k = smooth(this.glideK); pivot.x += (o.x - pivot.x) * k; pivot.z += (o.z - pivot.z) * k; pivot.y += (o.y + (on ? on.height : CAM.glide.height) - pivot.y) * k; want = lerp(want, on ? on.dist * (this.foot === 'far' ? 1.6 : 1) : this.foot === 'far' ? CAM.glide.far : CAM.glide.dist, k); fov = lerp(fov, base + CAM.glide.fov + clamp(((gl?.speed ?? 9) - 9) / 9, 0, 1) * 7, k); this.tilt += ((gl?.bank ?? 0) * CAM.glide.roll * k - this.tilt) * ease(dt, .3); } else this.tilt = 0;
    // getting in or out changes the point the camera turns about: travel there instead of jumping
    if (this.swap) { this.swap = false; this.carry.copy(this.spot).sub(pivot); if (this.first || this.carry.lengthSq() > 60) this.carry.set(0, 0, 0); } if (this.carry.lengthSq() > 1e-5) { this.carry.multiplyScalar(Math.exp(-dt / .2)); pivot.add(this.carry); head.add(this.carry); } this.spot.copy(pivot);
    // the pivot itself must be on this side of any wall
    if (v) { tmp.copy(pivot).sub(head); const l = tmp.length(); if (l > .05) { tmp.multiplyScalar(1 / l); const m = this.boom.cast(head, tmp, R, l, v.body); if (m < l) pivot.copy(head).addScaledVector(tmp, m); } }
    tmp.copy(fwd).multiplyScalar(-1); if (this.first || jump) this.boom.len = want; const len = this.boom.update(pivot, tmp, want, v?.body ?? null, dt, this.lookRate); if (jump) this.cut = true;
    cam.position.copy(pivot).addScaledVector(tmp, len); if (!inside) { const h = g.map.height(cam.position.x, cam.position.z) + .32, w = g.ground.waterAt(cam.position.x, cam.position.z), f = w && !c.swimming ? Math.max(h, w.y + .3) : h; if (cam.position.y < f && f - cam.position.y < 3) cam.position.y = f; } this.aimAlong(); if (this.tilt) cam.rotateZ(-this.tilt); setFov(fov); if (!v) setShow(len > .62);
  }
  /** Hand-held sway and trauma. Mostly rotation, so nothing near the camera slides into view. */
  private shakes(c: Character, v: Vehicle | null, dt: number) {
    const cam = this.g.camera, t = this.g.time.now, s = v ? Math.abs(v.speed) : Math.hypot(c.vel.x, c.vel.z), film = v && this.car === 'cinematic', sw = film ? 0 : CAM.sway * (v ? .35 + s * .012 : .7 + Math.min(1, s / 6) * .8) * (1 - this.aimK * .55) * (this.lens ? (this.g.gadgets.finder?.steady ?? 1) * Math.sqrt(cam.fov / 62) * .8 : 1), tr = clamp(this.g.fx.trauma ?? 0, 0, 1), k = tr * tr * CAM.shake + (v && v.grounded && !film ? clamp((s - 24) / 30, 0, 1) * .0018 : 0), f = t * 24;
    if (sw > 0) { cam.rotateY(wobble(t * .62, 1) * sw); cam.rotateX(wobble(t * .8, 2) * sw * .8); cam.rotateZ(wobble(t * .47, 3) * sw * .45); } if (this.dizzy > .01) { cam.rotateZ(Math.sin(t * 2.3) * .06 * this.dizzy); cam.rotateY(Math.sin(t * 1.7 + 1) * .025 * this.dizzy); } if (k > 1e-5) { cam.rotateY(wobble(f, 4) * k); cam.rotateX(wobble(f * 1.1, 5) * k); cam.rotateZ(wobble(f * .9, 6) * k * 1.5); } void dt;
  }
  private hide(c: Character, on: boolean) { if (on === this.hidden && c.object.visible === !on) return; if (on || this.hidden) c.object.visible = !on; this.hidden = on; }
}
