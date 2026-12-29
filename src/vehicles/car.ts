/**
 * Four-wheel simulation. Per step: four suspension rays, then substeps of spring, damper, anti-roll bar and tyre forces integrated on a
 * local copy of the body, so stiff tyres stay stable at 60 Hz. Low-speed friction is solved as a stop constraint: nothing creeps or jitters.
 */
import { Contacts, type Wheel } from './wheels';
import { Anchor, Rigid, GRAVITY, landing } from './rigid';
import { SURFACES, gripCurve, lateralShare, loadFactor, surfaceGrip } from './tyres';
import type { Lod, VehicleImpl } from './vehicle';

const S = new Rigid(), clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const smooth = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// per-wheel scratch
const ox = new Float64Array(4), oy = new Float64Array(4), oz = new Float64Array(4), wfx = new Float64Array(4), wfy = new Float64Array(4), wfz = new Float64Array(4), wsx = new Float64Array(4), wsy = new Float64Array(4), wsz = new Float64Array(4), mu = new Float64Array(4), roll = new Float64Array(4), N = new Float64Array(4), Fz = new Float64Array(4);

export class CarSim {
  /** smoothed steering -1..1 */ steer = 0; airTime = 0; private tipped = 0; private anchor = new Anchor();
  constructor(private v: VehicleImpl, private contacts: Contacts) {}
  reset() { this.steer = 0; this.airTime = 0; for (const w of this.v.wheels) { w.has = false; w.spin = 0; w.skid = 0; w.slip = 0; } }

  step(dt: number, lod: Lod, wet: number) {
    const v = this.v, rig = v.rig, T = rig.tune, c = v.controls, W = v.wheels, mods = v.mods, hurt = v.handicap; S.read(v.body, rig.mass, rig.inertia, T.com[0], T.com[1]);
    const nSub = lod > 1 ? 2 : 4, h = dt / nSub, speed = S.vx * S.fx + S.vy * S.fy + S.vz * S.fz, lateral = S.vx * S.rx + S.vy * S.ry + S.vz * S.rz, abs = Math.abs(speed), total = Math.hypot(S.vx, S.vy, S.vz);
    const d = v.pedals(dt, speed);

    // ── contacts
    const max = rig.top + rig.sag + .02; let onGround = 0, driven = 0, gx = 0, gy = 0, gz = 0;
    for (let i = 0; i < 4; i++) {
      const w = W[i]; this.contacts.cast(w, S.px + S.fx * w.x + S.ux * rig.top + S.rx * w.z, S.py + S.fy * w.x + S.uy * rig.top + S.ry * w.z, S.pz + S.fz * w.x + S.uz * rig.top + S.rz * w.z, -S.ux, -S.uy, -S.uz, max, 1 << lod, v.id + i);
      const gone = v.parts.wheels[i].lost, flat = v.parts.wheels[i].flat || gone, k = w.nx * S.ux + w.ny * S.uy + w.nz * S.uz; let on = w.has && k > .3;
      if (on) {
        const s = SURFACES[w.surface]; let bump = 0; if (s.rough && abs > 1) bump = s.rough * (Math.sin(w.px * 2.1 + w.pz * 1.3) + Math.sin(w.pz * 3.7 - w.px * 1.9)) * Math.min(1, abs / 6);
        w.comp = rig.sag + rig.top - w.d + bump - (gone ? Math.min(T.radius * .5, T.clear * .55) : flat ? .05 : 0); on = w.comp > 0; // without a wheel that corner sinks, but not onto the hull
        mu[i] = T.grip * surfaceGrip(w.surface, wet, T.offroad) * mods.grip * (flat ? .6 : 1) * (w.front ? 1 : T.rear); roll[i] = s.roll + (flat ? .06 : 0);
      }
      w.onGround = on; if (!on) { w.comp = 0; w.load = 0; continue; }
      onGround++; gx += w.nx; gy += w.ny; gz += w.nz; if (w.front ? T.front > 0 : T.front < 1) driven++;
      ox[i] = w.px - S.px - S.cx; oy[i] = w.py - S.py - S.cy; oz[i] = w.pz - S.pz - S.cz;
    }
    v.grounded = onGround > 1; this.airTime = onGround ? 0 : this.airTime + dt;

    // ── steering: full lock at parking speed, then just enough to reach peak grip, plus opposite lock towards the direction of travel
    const muF = T.grip * (W[0].onGround ? surfaceGrip(W[0].surface, wet, T.offroad) : 1), aLat = muF * GRAVITY * T.bite * .95 * mods.grip, limit = Math.min(rig.lock, Math.atan(rig.wheelbase * aLat / Math.max(4, speed * speed)) + Math.atan(rig.tanPeak) * T.bite * smooth(abs, 7, 24) * .45);
    const want = clamp(c.steer || 0, -1, 1), rate = (Math.abs(want) > Math.abs(this.steer) && want * this.steer >= 0 ? T.turnIn : T.turnOut) / (1 + abs / 45); this.steer += clamp(want - this.steer, -rate * dt, rate * dt);
    const beta = speed > 3 ? Math.atan2(lateral, speed) : 0, assist = Math.abs(beta) > .06 ? (beta - Math.sign(beta) * .06) * Math.min(1, T.counter * (1.5 - .5 * Math.abs(this.steer))) * smooth(abs, 4, 10) : 0; // letting go of the wheel catches the slide
    const delta = clamp(this.steer * limit + assist + hurt.pull * smooth(abs, 2, 8), -rig.lock, rig.lock); v.steerAngle = delta; v.steerLimit = limit;

    // ── drive and brakes
    const reverse = d.reverse, spinning = Math.max(W[0].skid * T.front, W[2].skid * (1 - T.front)), over = d.over * mods.over;
    const drive = v.drive.force(dt, speed, d.throttle, reverse, driven > 0, d.hand ? 0 : spinning, mods.power * hurt.power * Math.min(d.power, 1.12), over);
    const brake = d.brake * T.brake * mods.brake * hurt.brake * rig.mass * GRAVITY, coast = d.throttle < .05 && !reverse ? .045 * rig.mass * GRAVITY * smooth(abs, 0, 4) : 0;
    const hold = d.hold, tc = d.hand ? 0 : T.tc, most = .92 - .32 * Math.abs(this.steer) * smooth(abs, 2, 6),  sin = Math.sin(delta), cos = Math.cos(delta);
    for (let i = 0; i < 4; i++) {
      const w = W[i]; if (!w.onGround) continue; let x = S.fx, y = S.fy, z = S.fz; if (w.front) { x = x * cos + S.rx * sin; y = y * cos + S.ry * sin; z = z * cos + S.rz * sin; }
      const k = x * w.nx + y * w.ny + z * w.nz; x -= w.nx * k; y -= w.ny * k; z -= w.nz * k; const l = 1 / Math.hypot(x, y, z); wfx[i] = x *= l; wfy[i] = y *= l; wfz[i] = z *= l;
      wsx[i] = y * w.nz - z * w.ny; wsy[i] = z * w.nx - x * w.nz; wsz[i] = x * w.ny - y * w.nx; w.slip = 0; w.skid = 0;
    }

    const A = this.anchor; A.update(hold, S.px, S.pz, total);

    // ── substeps
    const latUp = T.flat * T.com[1], longUp = T.level * T.com[1], drag = rig.drive.drag * hurt.drag, down = T.downforce * speed * speed, top = v.spec.topSpeed * mods.over;
    // boost pushes the body, not the tyres, so it works at any speed and grip
    const thrust = d.power > 1 && driven ? T.boost * rig.mass * hurt.power * (1 - smooth(speed, top, top * 1.16)) : 0;
    for (let q = 0; q < nSub; q++) {
      S.begin(); const vv = Math.hypot(S.vx, S.vy, S.vz); S.add(S.fx * thrust - drag * vv * S.vx - S.ux * down, S.fy * thrust - drag * vv * S.vy - S.uy * down, S.fz * thrust - drag * vv * S.vz - S.uz * down, 0, 0, 0);
      let sumDrive = 0, sumBrake = 0; const floor = rig.sag + Math.min(T.bump + .05, T.clear * .85);
      for (let i = 0; i < 4; i++) {
        const w = W[i]; N[i] = 0; if (!w.onGround) continue;
        const vx = S.vx + S.wy * oz[i] - S.wz * oy[i], vy = S.vy + S.wz * ox[i] - S.wx * oz[i], vz = S.vz + S.wx * oy[i] - S.wy * ox[i], into = -(vx * w.nx + vy * w.ny + vz * w.nz); if (q) w.comp = Math.max(0, w.comp + into * h);
        const k = w.front ? rig.kF : rig.kR, rest = w.front ? rig.loadF : rig.loadR, other = W[i ^ 1], stop = rig.sag + T.bump; let f = k * w.comp + (w.front ? rig.cF : rig.cR) * clamp(into, -4, 4);
        f += k * T.arb * (w.comp - (other.onGround ? other.comp : 0)) * .5; if (w.comp > stop) f += k * 5 * (w.comp - stop);
        N[i] = Math.max(clamp(f, 0, rest * 7), landing(rest / GRAVITY, into, floor - w.comp, h)); sumDrive += (w.front ? T.front : 1 - T.front) * N[i]; sumBrake += (w.front ? .6 : .4) * N[i];
      }
      for (let i = 0; i < 4; i++) {
        const w = W[i], n = N[i]; if (!w.onGround) continue; if (n <= 0) { w.load = 0; continue; }
        const vx = S.vx + S.wy * oz[i] - S.wz * oy[i] - A.vx, vy = S.vy + S.wz * ox[i] - S.wx * oz[i] - GRAVITY * h, vz = S.vz + S.wx * oy[i] - S.wy * ox[i] - A.vz, along = vx * wfx[i] + vy * wfy[i] + vz * wfz[i], side = vx * wsx[i] + vy * wsy[i] + vz * wsz[i];
        const rest = w.front ? rig.loadF : rig.loadR, m = Math.max(n, rest * .25) / GRAVITY, grip = mu[i] * loadFactor(n, rest) * n, stopLong = Math.abs(along) * m * .8 / h, stopSide = -side * m * .6 / h;
        // longitudinal demand: drive goes where the load is (limited slip), brakes likewise; resistance never pushes past standstill
        let fd = sumDrive > 0 ? drive * (w.front ? T.front : 1 - T.front) * n / sumDrive : 0; const fb = (sumBrake > 0 ? (brake + coast) * (w.front ? .6 : .4) * n / sumBrake : 0) + roll[i] * n + (hold ? grip * .8 : 0);
        let use = Math.abs(fd) / Math.max(1, grip); if (use > most && tc) { fd *= 1 - tc * (1 - most / use); use = Math.abs(fd) / grip; }
        let fl = fd - Math.sign(along) * Math.min(fb, stopLong + (fd * along > 0 ? Math.abs(fd) : 0)), ft: number; use = Math.abs(fl) / Math.max(1, grip);
        if (d.hand && !w.front) {
          // locked rear wheels: friction opposes the slide, with a little steering left so slides stay catchable
          const s = Math.hypot(along, side), kk = grip * T.slide / Math.max(s, .05); fl = -Math.sign(along) * Math.min(Math.abs(along) * kk * .75, stopLong); ft = clamp(stopSide, -(Math.abs(side) * kk + grip * .12), Math.abs(side) * kk + grip * .12); w.skid = 1; w.slip = s > 1.5 ? 1 : 0;
        } else {
          if (d.brake > 0 && T.abs && use > .96) { fl *= .96 / use; use = .96; }
          if (use > 1) { fl = Math.sign(fl) * grip * T.slide; w.skid = Math.min(1, (use - 1) * 1.6); }
          const cap = grip * lateralShare(use), s = Math.abs(side) / Math.max(Math.abs(along), 3) / rig.tanPeak, curve = cap * gripCurve(s, T.slide), con = clamp(stopSide, -cap, cap), blend = smooth(Math.abs(along), 1, 3.5);
          ft = blend >= 1 ? clamp(stopSide, -curve, curve) : con + (clamp(stopSide, -curve, curve) - con) * blend; w.slip = clamp((s - .9) / 2, 0, 1) * smooth(vv, 1.5, 4);
        }
        w.load = n; S.add(w.nx * n, w.ny * n, w.nz * n, ox[i], oy[i], oz[i]);
        S.add(wfx[i] * fl, wfy[i] * fl, wfz[i] * fl, ox[i] + S.ux * longUp, oy[i] + S.uy * longUp, oz[i] + S.uz * longUp); S.add(wsx[i] * ft, wsy[i] * ft, wsz[i] * ft, ox[i] + S.ux * latUp, oy[i] + S.uy * latUp, oz[i] + S.uz * latUp);
      }
      S.end(h);
    }
    // ── assists
    if (onGround > 1) this.stability(dt, speed, lateral, delta, d.hand, gx / onGround, gy / onGround, gz / onGround); else if (!onGround && !v.wrecked) this.airControl(dt, c.steer, d.hand, total);
    if (onGround < 2 && S.uy < .55 && total < 6 && v.driver) S.spin(clamp(c.steer || 0, -1, 1) * 9 * dt, 0, 0); // rock a car that lies on its side or roof

    S.write(v.body); v.expect(S.vx, S.vy, S.vz);
    this.view(dt, speed, drive, d.hand, rig.sag, rig.top);
    let slip = 0; for (let i = 0; i < 4; i++) if (W[i].onGround) slip = Math.max(slip, W[i].slip); v.slip = slip;
  }

  /** Yaw damping against spins, and a limit on body roll so forgiving vehicles tip but rarely go over. */
  private stability(dt: number, speed: number, lateral: number, delta: number, hand: boolean, nx: number, ny: number, nz: number) {
    const v = this.v, T = v.rig.tune, abs = Math.abs(speed), yaw = S.wx * S.ux + S.wy * S.uy + S.wz * S.uz, most = T.grip * GRAVITY / Math.max(3, abs), want = -clamp(speed * Math.tan(delta) / v.rig.wheelbase, -most, most);
    if (abs > 4) {
      const err = yaw - want, over = Math.abs(yaw) > Math.abs(want) || yaw * want < 0; if (over && !hand) S.spin(0, -err * T.esc * 4.5 * dt, 0);
      const beta = Math.atan2(lateral, abs), lim = hand ? .95 : .6; if (Math.abs(beta) > lim && beta * yaw > 0) S.spin(0, -yaw * Math.min(1, (Math.abs(beta) - lim) * 7 * dt), 0); // slides stop short of a spin
    }
    // roll relative to the ground: + = leaning right
    const side = S.rx * nx + S.ry * ny + S.rz * nz, tilt = -side, rate = S.wx * S.fx + S.wy * S.fy + S.wz * S.fz, ex = Math.abs(tilt) - T.tip;
    this.tipped = ex > 0 ? this.tipped + dt : Math.max(0, this.tipped - dt * 2); // two wheels for a moment is fun, for a whole corner it is not
    if (ex > 0) { const s = Math.sign(tilt), k = Math.min(1, ex / .2) + Math.min(2, this.tipped); S.spin((-s * 22 * k - (rate * s > 0 ? rate * 6 * k : 0)) * dt, 0, 0); }
  }
  /** In the air: settle towards the direction of flight, let the driver yaw (or roll with the handbrake). */
  private airControl(dt: number, steer: number, hand: boolean, total: number) {
    const roll = S.wx * S.fx + S.wy * S.fy + S.wz * S.fz, yaw = S.wx * S.ux + S.wy * S.uy + S.wz * S.uz, pitch = S.wx * S.rx + S.wy * S.ry + S.wz * S.rz, s = clamp(steer || 0, -1, 1), up = S.uy > .2 ? 1 : 0;
    const climb = total > 4 ? clamp(S.vy / total, -.5, .5) : 0; let r = -roll * 1.1 + up * S.ry * 5, y = -yaw * .9, p = -pitch * 1.3 + up * (climb - S.fy) * 4; if (hand) r += s * 7; else y -= s * 2.2;
    S.spin(r * dt, y * dt, p * dt);
  }
  private view(dt: number, speed: number, drive: number, hand: boolean, sag: number, top: number) {
    for (const w of this.v.wheels) {
      const target = w.onGround ? w.comp - sag : -sag; w.y += (Math.max(-sag, Math.min(this.v.rig.tune.bump, target)) - w.y) * (w.onGround ? .6 : .25); w.steer = w.front ? this.v.steerAngle : 0;
      const free = speed / w.radius; let spin = w.onGround ? free : w.spin + (free - w.spin) * .02; if (hand && !w.front) spin = 0; else if (w.skid > 0) spin = free + Math.sign(drive) * w.skid * 45; w.spin += (spin - w.spin) * .5; w.roll = (w.roll + w.spin * dt) % (Math.PI * 2);
    }
  }
}
