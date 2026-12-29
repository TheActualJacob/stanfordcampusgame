/** A kite on a string. It looks after itself downwind; held on aim it is a stunt kite that draws a line of light behind it. */
import * as THREE from 'three';
import { G } from '../core/physics';
import type { Character, Game } from '../core/types';
import { Ribbon } from './build';
import { KITE } from './defs';
import type { Shots } from './shots';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), UP = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), w = new THREE.Vector3(), r = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), BIG = new THREE.Vector3(1.4, 1.4, 1.4);

/** Where a kite is on the end of its line. No drawing, no input. */
export class KiteFlight {
  /** unit vector from the hand to the kite */ readonly u = new THREE.Vector3(1, 0, 0); /** the way its nose points, at right angles to u */ readonly nose = new THREE.Vector3(0, 1, 0); line = 2; /** metres a second along the sky */ speed = 0; /** full turns in one direction since the last straight bit, signed */ loops = 0; private turned = 0; t = 0;
  start(wx: number, wz: number) { const l = Math.hypot(wx, wz) || 1; this.u.set(wx / l, .25, wz / l).normalize(); this.nose.copy(UP).addScaledVector(this.u, -this.u.y).normalize(); this.line = 2; this.speed = this.loops = this.turned = this.t = 0; }
  /** `steer` null: it flies itself. Otherwise -1 left .. 1 right as seen from the hand, `push` -1 .. 1 slower or faster. Returns true each time a loop is closed. */
  step(dt: number, wx: number, wz: number, want: number, steer: number | null, push = 0): boolean {
    this.t += dt; const u = this.u, n = this.nose, W = Math.max(KITE.least, Math.hypot(wx, wz)), l = Math.hypot(wx, wz) || 1, ax = wx / l, az = wz / l; this.line += clamp(want - this.line, -9 * dt, KITE.pay * dt); let looped = false;
    if (steer === null) { // drifts to its place high up downwind and nods there
      const gust = Math.sin(this.t * .7) * .5 + Math.sin(this.t * 1.9 + 1) * .25, el = clamp(.72 + W * .045 + gust * .05, .5, 1.2), az0 = Math.atan2(az, ax) + Math.sin(this.t * .31) * .22 + Math.sin(this.t * .83 + 2) * .08; v.set(Math.cos(az0) * Math.cos(el), Math.sin(el), Math.sin(az0) * Math.cos(el)); w.copy(u); u.lerp(v, 1 - Math.exp(-dt * .9)).normalize(); this.speed = w.sub(u).length() * this.line / Math.max(dt, 1e-4); v.copy(UP).addScaledVector(r.set(-az, 0, ax), Math.sin(this.t * 1.3) * .22 + Math.sin(this.t * 2.9) * .08).addScaledVector(u, -v.dot(u)); n.lerp(v.addScaledVector(u, -v.dot(u)).normalize(), 1 - Math.exp(-dt * 3)); this.turned = 0;
    } else {
      const power = clamp(u.x * ax * Math.sqrt(1 - Math.min(.98, u.y * u.y) * .35) + u.z * az, -.2, 1), low = u.y * this.line < 3.2 && n.y < .1 ? 1 : 0, turn = low ? (n.dot(r.crossVectors(UP, u)) > 0 ? 1 : -1) * 3.4 : steer * KITE.turn; // too low: it pulls itself up
      Q.setFromAxisAngle(u, turn * dt); n.applyQuaternion(Q); this.turned += low ? 0 : turn * dt; if (Math.abs(steer) < .15) this.turned *= Math.exp(-dt * 1.4); if (Math.abs(this.turned) > 6.28) { this.loops += Math.sign(this.turned); this.turned = 0; looped = true; }
      const go = Math.max(1.5, W * KITE.gain * Math.max(.12, power) * (1 + push * .4)) - (n.y > 0 ? n.y * 1.5 : n.y * 2.5); this.speed += (go - this.speed) * (1 - Math.exp(-dt * 3.5)); u.addScaledVector(n, this.speed * dt / this.line).normalize(); if (power < .12) u.lerp(v.set(ax, .6, az).normalize(), 1 - Math.exp(-dt * .8)).normalize();
    }
    if (u.y < .06) { u.y = .06; u.normalize(); } n.addScaledVector(u, -n.dot(u)); if (n.lengthSq() < 1e-4) n.copy(UP).addScaledVector(u, -u.y); n.normalize(); return looped;
  }
}

export class Kite {
  on = false; readonly f = new KiteFlight(); private want = KITE.line; private stringLine: Ribbon; private tail: Ribbon; private trail: Ribbon; private tails: THREE.Vector3[] = Array.from({ length: 14 }, () => new THREE.Vector3()); private marks: { p: THREE.Vector3; t: number }[] = []; private free: { p: THREE.Vector3; t: number }[] = []; private pos = new THREE.Vector3(); private hand = new THREE.Vector3(); private seen = 0; private lost = 0; steering = false; private sound: { stop(f?: number): void; set(o: { volume?: number; rate?: number }): void } | null = null; private sent = 0;
  /** What the camera should turn to, or null. */ gaze: { yaw: number; pitch: number } | null = null; private look = { yaw: 0, pitch: 0 };
  constructor(private g: Game, parent: THREE.Object3D, mat: THREE.Material, private keys: { feet: boolean; jump: boolean; wheel: boolean }, private wind: { x: number; z: number }) { this.stringLine = new Ribbon(20, mat, { c: 0xf4efe2, r: .7 }); this.tail = new Ribbon(14, mat, { c: 0xff4f93, r: .7 }); this.trail = new Ribbon(KITE.marks, mat, { c: 0xffc46b, r: 1, m: 1 + KITE.glow }); this.stringLine.mesh.castShadow = this.trail.mesh.castShadow = false; parent.add(this.stringLine.mesh, this.tail.mesh, this.trail.mesh); }
  get info() { return this.on ? { pos: this.pos, line: this.f.line, height: this.pos.y - this.g.map.height(this.pos.x, this.pos.z), steering: this.steering, loops: Math.abs(this.f.loops) } : null; }
  /** Once per frame while the kite is in the hand. */
  update(c: Character, dt: number, may: boolean) {
    const g = this.g, i = g.input, K = this.keys; this.lost -= dt; if (!may) { K.feet = K.jump = K.wheel = false; this.steering = false; this.gaze = null; if (this.on && (c.vehicle || c.down || c.swimming)) this.pack(); return; }
    if (!this.on) { if (i.pressed('attack') && this.lost <= 0) this.launch(c); return; } if (i.pressed('attack') && this.f.t > .5) { this.pack(); return; }
    K.wheel = true; const s = i.wheel || (i.pressed('nextGadget') ? 1 : i.pressed('prevGadget') ? -1 : 0); if (s) this.want = clamp(this.want - s * 4, KITE.short, KITE.long); this.steering = i.down('aim'); K.feet = K.jump = this.steering; const m = this.steering, d = this.f; this.wx = this.wind.x; this.wz = this.wind.z;
    if (d.step(dt, this.wx, this.wz, this.want, m ? clamp(i.moveX, -1, 1) : null, m ? i.moveY : 0)) { g.events.emit('kiteLoop', { by: c, loops: Math.abs(d.loops) }); g.audio.play('whoosh', { volume: .3, rate: 1.3 }); }
    if (!c.action) c.play('kite', { hold: true }); if (c.action === 'kite') { c.bone('handR').getWorldPosition(this.hand); if (Math.hypot(c.vel.x, c.vel.z) < 1) c.face(Math.atan2(d.u.z, d.u.x)); } else this.hand.set(c.object.position.x, c.object.position.y + 1.3, c.object.position.z); this.pos.copy(this.hand).addScaledVector(d.u, d.line);
    if ((this.seen -= dt) <= 0) { this.seen = .25; const h = d.line > 5 ? g.physics.raycast(this.hand, d.u, d.line, G.STATIC | G.GROUND) : null; if (h) { const tree = h.tag?.name === 'tree'; g.fx.burst(tree ? 'leaves' : 'dust', h.point, { count: tree ? 14 : 5, scale: .6 }); g.ui.notify(tree ? 'The tree wants your kite. Try with more room' : 'That wall got in the way. Try with more room', { icon: 'kite', ms: 2600 }); this.pack(); this.lost = 1; return; } }
    if (m) { this.look.yaw = Math.atan2(d.u.z, d.u.x); this.look.pitch = clamp(Math.asin(d.u.y) * .72, .05, .85); this.gaze = this.look; } else this.gaze = null; this.sound ??= g.audio.play('kite.flutter', { pos: this.pos, volume: .25, loop: true }); this.sound.set({ volume: clamp(.12 + d.speed * .018, .1, .5), rate: clamp(.8 + d.speed * .03, .8, 1.6) });
    this.write(m && d.line > 6);
  }
  private wx = 1; private wz = 0;
  private launch(c: Character) { const g = this.g; this.on = true; this.f.start(this.wind.x, this.wind.z); this.pos.copy(c.pos).setY(c.pos.y + 1.6); for (const p of this.tails) p.copy(this.pos); this.seen = 1.5; g.audio.play('whoosh', { volume: .4 }); if (this.sent < 2) { this.sent++; g.ui.help('Hold aim to steer the kite, scroll to let out line', 5200); } }
  /** Reels it in. */ pack() { if (!this.on) return; this.on = this.steering = false; this.gaze = null; this.keys.feet = this.keys.jump = this.keys.wheel = false; const c = this.g.player.char; if (c?.action === 'kite') c.stopAction(); c?.face(null); this.sound?.stop(.2); this.sound = null; this.g.audio.play('whoosh', { volume: .25, rate: .8 }); }
  /** Points of light where the kite has been. */
  private write(on: boolean) { const now = this.g.time.now, last = this.marks[this.marks.length - 1]; if (on && (!last || last.p.distanceToSquared(this.pos) > .08)) { const m = this.marks.length >= KITE.marks ? this.marks.shift()! : this.free.pop() ?? { p: new THREE.Vector3(), t: 0 }; m.p.copy(this.pos); m.t = now; this.marks.push(m); } }
  draw(s: Shots, dt: number) {
    const g = this.g, now = g.time.now, eye = g.camera.position; while (this.marks.length && now - this.marks[0].t > KITE.stay) this.free.push(this.marks.shift()!); const n = this.marks.length;
    if (n > 2) { for (let i = 0; i < KITE.marks; i++) { const k = Math.min(i, n - 1), m = this.marks[k], a = this.marks[Math.max(0, k - 1)], b = this.marks[Math.min(n - 1, k + 1)], left = clamp((KITE.stay - (now - m.t)) / 2.5, 0, 1); v.copy(b.p).sub(a.p); if (v.lengthSq() < 1e-6) v.set(0, 1, 0); this.trail.set(i, m.p, v, i >= n ? 0 : (.028 + g.env.night * .022) * left, eye); } this.trail.show(true); } else this.trail.show(false);
    for (const o of g.characters.all) if (o.kind === 'remote' && o.action === 'kite' && o.pos.distanceToSquared(g.focus) < 4e4) { const W = this.wind, l = Math.hypot(W.x, W.z) || 1, t = now * .6 + o.id; v.set(W.x / l * .62, .76, W.z / l * .62).applyAxisAngle(UP, Math.sin(t) * .2).normalize(); w.copy(o.pos).setY(o.pos.y + 1.4).addScaledVector(v, 24); this.place(s, w, v, UP, 0x8fd0ff); }
    if (!this.on) { this.stringLine.show(false); this.tail.show(false); return; } const p = this.pos, h = this.hand, L = this.f.line, sag = this.steering ? .012 : .05; for (let i = 0; i < 20; i++) { const t = i / 19; v.lerpVectors(h, p, t); v.y -= Math.sin(t * Math.PI) * L * sag; w.copy(this.f.u).setY(this.f.u.y + Math.cos(t * Math.PI) * -sag * Math.PI); this.stringLine.set(i, v, w, .0025, eye); } this.stringLine.show(true);
    this.place(s, p, this.f.u, this.f.nose, 0xffffff); // the tail follows its own first knot, blown downwind
    const T = this.tails, seg = KITE.tail / (T.length - 1); T[0].copy(p).addScaledVector(this.f.nose, -.86); for (let i = 1; i < T.length; i++) { const a = T[i - 1], b = T[i]; b.x += (this.wx * .5 + Math.sin(now * 7 + i * .9) * .5) * dt; b.y += (-1.4 + Math.cos(now * 5.3 + i) * .4) * dt; b.z += (this.wz * .5 + Math.cos(now * 6.1 + i * 1.1) * .5) * dt; v.copy(b).sub(a); const l = v.length() || 1; b.copy(a).addScaledVector(v, seg / l); } for (let i = 0; i < T.length; i++) { v.copy(T[Math.min(i + 1, T.length - 1)]).sub(T[Math.max(0, i - 1)]); if (v.lengthSq() < 1e-8) v.set(0, -1, 0); this.tail.set(i, T[i], v, .03 * (1 - i / T.length * .5) * (i % 2 ? 1 : .55), eye); } this.tail.show(true);
  }
  private place(s: Shots, p: THREE.Vector3, u: THREE.Vector3, nose: THREE.Vector3, color: number) { r.crossVectors(nose, u).normalize(); M.makeBasis(v.copy(nose), w.copy(u), r); Q.setFromRotationMatrix(M); s.put('kite', M.compose(p, Q, BIG), color); }
  dispose() { this.pack(); }
}
