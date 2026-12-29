/**
 * Bicycles, scooters, boards and motorcycles. Translation is dynamic (springs, tyres, drag, collisions); orientation is steered directly:
 * the rider always balances, lean follows cornering, pitch follows the ground plus wheelies. After a crash the body becomes an ordinary tumbling box.
 */
import { STAND } from './recovery';
import { Contacts } from './wheels';
import { Anchor, Rigid, GRAVITY, landing } from './rigid';
import { SURFACES, gripCurve, surfaceGrip } from './tyres';
import type { Lod, VehicleImpl } from './vehicle';

const S = new Rigid(), clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class CycleSim {
  steer = 0; airTime = 0; private lean = 0; private leanRate = 0; private nose = 0; /** extra pitch from a wheelie or stoppie */ private lift = 0; private charge = 0; private hopWait = 0; private stride = 0; private anchor = new Anchor();
  constructor(private v: VehicleImpl, private contacts: Contacts) {}
  reset() { this.steer = this.airTime = this.lean = this.leanRate = this.nose = this.lift = this.charge = 0; for (const w of this.v.wheels) { w.has = false; w.spin = w.skid = w.slip = 0; } }

  step(dt: number, lod: Lod, wet: number) {
    const v = this.v, rig = v.rig, T = rig.tune, c = v.controls, W = v.wheels, F = W[0], R = W[1], board = T.kind === 'board', mods = v.mods, hurt = v.handicap; S.read(v.body, rig.mass, rig.inertia, T.com[0], T.com[1]);
    if (v.fallen) return this.tumble(dt); S.toOrigin();
    const ridden = !!v.driver || v.busy, d = v.pedals(dt, S.vx * S.fx + S.vz * S.fz);
    // upright frame: heading, slope; the lean pivots about the tyre contact line
    const heading = Math.atan2(S.fz, S.fx), ch = Math.cos(heading), sh = Math.sin(heading), pitch = Math.asin(clamp(S.fy, -1, 1)), cp = Math.cos(pitch), max = rig.top + rig.sag + .02; this.lean = Math.atan2(-S.ry, S.uy);
    let on = 0, nx = 0, ny = 0, nz = 0, mu = 0, res = 0;
    for (let i = 0; i < 2; i++) {
      const w = W[i], x = w.x * cp; this.contacts.cast(w, S.px + ch * x, S.py + S.fy * w.x + rig.top, S.pz + sh * x, 0, -1, 0, max, 1 + lod, v.id + i);
      w.comp = w.has ? rig.sag + rig.top - w.d : 0; w.onGround = w.has && w.comp > 0; if (!w.onGround) { w.comp = 0; w.load = 0; continue; }
      on++; nx += w.nx; ny += w.ny; nz += w.nz; mu += surfaceGrip(w.surface, wet, T.offroad); res += SURFACES[w.surface].roll * (board && T.offroad < .05 && SURFACES[w.surface].fx === 'dust' ? 2.5 : 1);
    }
    v.grounded = on > 0; this.airTime = on ? 0 : this.airTime + dt; const nl = on ? 1 / Math.hypot(nx, ny, nz) : 0; nx *= nl; ny *= nl; nz *= nl;
    if (on) { mu = mu / on * T.grip * mods.grip; res /= on; }

    // rolling direction on the ground plane
    let ax = ch, ay = 0, az = sh; if (on) { const k = ax * nx + az * nz; ax -= nx * k; ay -= ny * k; az -= nz * k; const l = 1 / Math.hypot(ax, ay, az); ax *= l; ay *= l; az *= l; }
    const bx = ay * nz - az * ny, by = az * nx - ax * nz, bz = ax * ny - ay * nx, speed = S.vx * ax + S.vy * ay + S.vz * az, abs = Math.abs(speed);
    const want = clamp(c.steer || 0, -1, 1), rate = Math.abs(want) > Math.abs(this.steer) && want * this.steer >= 0 ? T.turnIn : T.turnOut; this.steer += clamp(want - this.steer, -rate * dt, rate * dt);

    // ── propulsion
    const skidding = d.hand && !board && !c.boost && abs > 1.2, push = this.pedalling(dt, abs, d.throttle, on > 0);
    // lowest gear, standing on the pedals or pushing with a foot: holds the slope at a crawl and fades out by 3.5 m/s
    const uphill = on && ay > 0 && !d.reverse ? Math.min(ay, T.climb) * rig.mass * GRAVITY * d.throttle * hurt.power * clamp((3.5 - speed) / 2, 0, 1) : 0;
    // quick off the line, but a steep bank stays hard work for legs and small motors
    const steep = on && T.engine !== 'petrol' && ay > .12 ? 1 - .62 * Math.min(1, (ay - .12) / .2) : 1;
    const force = uphill + v.drive.force(dt, speed, d.throttle, d.reverse, R.onGround, 0, mods.power * hurt.power * d.power * push * steep, d.over * mods.over);
    const nSub = lod > 1 ? 2 : 3, h = dt / nSub, m = rig.mass, k = (rig.kF + rig.kR) * .5, damp = (rig.cF + rig.cR) * .5, vyaw = -S.wy, A = this.anchor, pr = S.wx * -sh + S.wz * ch; let slip = 0; A.update(d.hold, S.px, S.pz, Math.hypot(S.vx, S.vz));
    for (let q = 0; q < nSub; q++) {
      S.begin(); const vv = Math.hypot(S.vx, S.vy, S.vz), drag = rig.drive.drag * hurt.drag * vv; S.Fx -= drag * S.vx; S.Fy -= drag * S.vy; S.Fz -= drag * S.vz;
      if (on) {
        let n = 0; const floor = rig.sag + T.bump + .04; for (let i = 0; i < 2; i++) { const w = W[i]; if (!w.onGround) continue; const into = -(S.vx * w.nx + S.vy * w.ny + S.vz * w.nz) - pr * w.x * .5; if (q) w.comp = Math.max(0, w.comp + into * h); const stop = rig.sag + T.bump, f = Math.max(clamp(k * w.comp + damp * clamp(into, -4, 4) + (w.comp > stop ? k * 4 * (w.comp - stop) : 0), 0, m * GRAVITY * (w.comp > stop ? 14 : 3.5)), landing(m / on, into, floor - w.comp, h)); w.load = f; n += f; }
        S.Fx += nx * n; S.Fy += ny * n; S.Fz += nz * n;
        const px = S.vx - A.vx, py = S.vy - GRAVITY * h, pz = S.vz - A.vz, sp = px * ax + py * ay + pz * az, side = px * bx + py * by + pz * bz, cap = mu * n, stop = Math.abs(sp) * m * .8 / h;
        const fb = d.brake * T.brake * mods.brake * m * GRAVITY + (res + (d.throttle < .05 ? (board ? .006 : .012) : 0)) * n + (skidding ? .45 * cap : 0) + (d.hold ? cap * .8 : 0); let fl = force - Math.sign(sp) * Math.min(fb, stop + (force * sp > 0 ? Math.abs(force) : 0)); fl = clamp(fl, -cap, cap);
        const left = Math.sqrt(Math.max(.2, 1 - (fl / Math.max(1, cap)) ** 2 * .8)) * (skidding ? .38 : 1), s = Math.abs(side) / Math.max(3, Math.abs(sp)) / rig.tanPeak, curve = cap * left * (Math.abs(sp) > 3 ? gripCurve(Math.max(s, .02), T.slide) : 1), ft = clamp(-side * m * .7 / h, -curve, curve); slip = Math.max(slip, clamp((s - .8) / 2, 0, 1), skidding ? .7 : 0);
        S.Fx += ax * fl + bx * ft; S.Fy += ay * fl + by * ft; S.Fz += az * fl + bz * ft;
      }
      S.vx += S.Fx * S.im * h; S.vy += (S.Fy * S.im - GRAVITY) * h; S.vz += S.Fz * S.im * h;
    }

    // ── orientation: turn rate from steering, limited by grip; lean lags a little behind and turning follows the lean at speed
    const grip = on ? mu * GRAVITY * T.bite * .92 : 0, most = Math.min(abs / T.tight, grip / Math.max(1, abs)), wheelie = Math.max(0, this.lift), cmd = this.steer * most * Math.sign(speed || 1) * (1 - Math.min(.6, wheelie)) * (skidding ? 1.7 : 1);
    v.steerLimit = Math.min(rig.lock, Math.atan(rig.wheelbase * most / Math.max(.6, abs))); v.steerAngle = Math.sign(this.steer) * Math.min(rig.lock, Math.atan(rig.wheelbase * Math.abs(cmd) / Math.max(.6, abs)));
    const maxLean = T.lean * Math.PI / 180, rest = v.spec.size[1] < .3 ? 0 : ridden ? (board ? .05 : -.09) : -STAND, /* standing still: towards the foot on the ground, or on the side stand */ leanWant = on ? clamp(Math.atan(speed * cmd / GRAVITY), -maxLean, maxLean) + (abs < .5 ? rest : 0) : this.lean * .98;
    this.leanRate += ((leanWant - this.lean) * T.flick * T.flick - this.leanRate * 2 * T.flick) * dt; const byLean = GRAVITY * Math.tan(clamp(this.lean, -1.2, 1.2)) / Math.max(3, abs), mix = board || skidding ? 0 : clamp((abs - 3) / 4, 0, 1) * .8;
    let yaw = on ? cmd + (byLean - cmd) * mix : vyaw * .995 + (c.steer || 0) * 3 * dt; yaw = clamp(yaw, -6, 6);
    let slope = pitch; if (F.has && R.has) { const yF = F.py, yR = R.py; slope = Math.atan2(yF - yR, F.x - R.x); } else if (on) slope = Math.atan2(-(nx * ch + nz * sh), ny);
    this.trick(dt, d.throttle, d.brake, d.hand, abs, on, wheelie > .02);
    let pitchRate: number; if (on) { this.nose += (slope - this.nose) * Math.min(1, 14 * dt); pitchRate = clamp((this.nose + this.lift - pitch) * 14, -5, 5); } else { this.nose = pitch; const air = Math.hypot(S.vx, S.vz) > 3 ? clamp(Math.atan2(S.vy, Math.hypot(S.vx, S.vz)) * .5, -.6, .5) : 0; pitchRate = clamp((air - pitch) * 2.5, -2, 2); }
    S.wx = ch * this.leanRate - sh * pitchRate; S.wz = sh * this.leanRate + ch * pitchRate; S.wy = -yaw;
    this.hop(dt, d.hand, on > 0, board, abs);
    S.toCom(); S.write(v.body); v.expect(S.vx, S.vy, S.vz);
    v.slip = on && abs > 2 ? slip : 0; v.lean = this.lean;
    for (const w of W) { w.slip = w.onGround ? v.slip : 0; w.skid = skidding && !w.front ? 1 : 0; const y = w.onGround ? w.comp - rig.sag : -rig.sag; w.y += (Math.max(-rig.sag, Math.min(T.bump, y)) - w.y) * .5; w.steer = w.front ? v.steerAngle : 0; w.spin = w.skid ? 0 : speed / w.radius; w.roll = (w.roll + w.spin * dt) % (Math.PI * 2); }
    // the rider jumped off at speed: it goes over
    if (!ridden && !board && v.abandoned > .35 && abs > 2.2 && on) v.topple();
  }

  /** Pedal strokes and push-offs: force comes in pulses whose mean is 1. */
  private pedalling(dt: number, abs: number, throttle: number, ground: boolean) {
    const T = this.v.rig.tune; if (T.engine !== 'human') return 1; if (throttle < .05) { this.stride += (Math.round(this.stride) - this.stride) * Math.min(1, dt * 4); this.v.stride = this.stride % 1; return 1; }
    this.stride += dt * (T.kind === 'board' ? .95 : Math.min(1.7, .5 + abs * .13)); const s = this.stride % 1; this.v.stride = s; if (T.kind === 'board') return ground && s < .5 ? 2 * (1 - Math.cos(s * 4 * Math.PI)) * .5 * 2 : 0; return 1 - .35 * Math.cos(s * 4 * Math.PI);
  }
  /** Wheelies (boost on a motorcycle, boost + handbrake otherwise) and stoppies: pitch about the wheel that stays down. */
  private trick(dt: number, throttle: number, brake: number, hand: boolean, abs: number, on: number, up: boolean) {
    const T = this.v.rig.tune, c = this.v.controls, moto = T.engine === 'petrol'; let goal = 0;
    if (T.wheelie && c.boost && abs > (up ? 1 : 2) && brake < .1 && (moto ? throttle > .5 && !hand : hand)) goal = T.wheelie; else if (T.wheelie && brake > .85 && abs > 7 && throttle < .1) goal = moto ? -.2 : -.1;
    if (on || goal === 0) this.lift += clamp(goal - this.lift, -2.6 * dt, 1.7 * dt * (goal < 0 ? .6 : 1));
  }
  /** Tap (bikes) or hold and release (boards) the handbrake to hop. */
  private hop(dt: number, hand: boolean, on: boolean, board: boolean, _abs: number) {
    const T = this.v.rig.tune; this.hopWait -= dt; if (!T.hop) return; if (hand) { this.charge += dt; return; } const t = this.charge; this.charge = 0; if (!t || !on || this.hopWait > 0 || (!board && t > .24)) return;
    S.vy = Math.max(S.vy, 0) + T.hop * (board ? .72 + .28 * Math.min(1, t / .35) : 1); this.hopWait = .35; for (const w of this.v.wheels) w.has = false;
  }
  /** Fallen over: plain rigid body. Only drag and a little damping so it comes to rest. */
  private tumble(dt: number) {
    const v = this.v, k = Math.exp(-1.6 * dt); v.pedals(dt, 0); S.wx *= k; S.wy *= k; S.wz *= k; S.vy -= GRAVITY * dt; S.write(v.body); v.expect(S.vx, S.vy, S.vz); v.slip = 0; v.lean = Math.atan2(-S.ry, S.uy); v.grounded = false; this.airTime = 0;
    for (const w of v.wheels) { w.onGround = false; w.load = w.slip = w.skid = 0; w.spin *= .98; w.roll += w.spin * dt; w.y *= .9; }
  }
  /** Current wheelie angle, rad. */ get wheelieAngle() { return this.lift; }
  /** Heading the bike points to regardless of lean. */ static heading(fx: number, fz: number) { return wrap(Math.atan2(fz, fx)); }
}
