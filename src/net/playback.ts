/**
 * Plays a remote entity back slightly in the past: a short buffer of timed snapshots, cubic interpolation between them,
 * brief dead reckoning when the next one is late. All times are milliseconds on our clock (see Timeline).
 */
import type { VehicleNetState } from '../core/types';
import { blankCharacter, blankVehicle, type CharState } from './codec';
import { PLAYBACK } from './config';

type State = VehicleNetState | CharState;
interface Sample<S> { t: number; s: S }
const CAPACITY = 16;

abstract class Playback<S extends State> {
  protected buf: Sample<S>[] = []; private interval = 80; private delay = -1; private clock = -1;
  /** The next applied state should be snapped to, not smoothed (first state, teleport). */ snap = true;
  /** Output of the last sample() call; reused between calls. */ abstract readonly out: S;

  get newest(): S | undefined { return this.buf[this.buf.length - 1]?.s; }
  get newestTime() { return this.buf.length ? this.buf[this.buf.length - 1].t : -Infinity; }
  /** Current playback lag in seconds. */ get lag() { return Math.max(0, this.delay) / 1000; }

  push(t: number, s: S) {
    const b = this.buf, last = b[b.length - 1];
    if (last && t <= last.t) { // late or duplicate packet: still useful if it falls between two we have
      if (t <= b[0].t || b.some(x => x.t === t)) return;
      b.splice(b.findIndex(x => x.t > t), 0, { t, s }); if (b.length > CAPACITY) b.shift(); return;
    }
    if (last) {
      const gap = t - last.t, speed = Math.hypot(last.s.v[0], last.s.v[1], last.s.v[2]), fast = Math.max(speed, Math.hypot(s.v[0], s.v[1], s.v[2]));
      const jump = Math.hypot(s.p[0] - last.s.p[0], s.p[1] - last.s.p[1], s.p[2] - last.s.p[2]);
      if (jump > PLAYBACK.teleport + fast * Math.min(gap, 1000) * .0015) { b.length = 0; this.snap = true; }
      else if (gap > 400 && speed < .1) b.push({ t: t - Math.min(this.interval, 120), s: last.s }); // it rested and was not sent; it starts moving only now
      if (gap < 600) this.interval += (gap - this.interval) * .15;
    }
    b.push({ t, s }); while (b.length > CAPACITY) b.shift();
  }

  /** Advance playback to our time `now`; `dt` is the simulated step in seconds. */
  sample(now: number, dt: number, jitter: number): S {
    const want = 1000 * Math.min(PLAYBACK.maxDelay, Math.max(PLAYBACK.minDelay, (this.interval * PLAYBACK.intervalFactor + jitter * 2) / 1000 + PLAYBACK.pad));
    if (this.delay < 0) this.delay = want; else this.delay += Math.max(-60 * dt, Math.min(120 * dt, want - this.delay)); // play at most 6% faster or 12% slower than real time
    // Follow the simulation step, not the wall clock, so that two steps in one frame move twice; drift towards the clock.
    const target = now - this.delay;
    if (this.clock < 0 || Math.abs(target - this.clock) > 250) this.clock = target; else { this.clock += dt * 1000; this.clock += (target - this.clock) * .08; }
    const b = this.buf, t = this.clock; if (!b.length) return this.out;
    let i = b.length - 1; while (i > 0 && b[i].t > t) i--;
    const a = b[i], c = b[i + 1];
    if (i > 2) b.splice(0, i - 2);
    if (!c) this.extrapolate(a.s, Math.max(0, t - a.t) / 1000); else if (t <= a.t) this.extrapolate(a.s, 0); else this.blend(a.s, c.s, (t - a.t) / (c.t - a.t), (c.t - a.t) / 1000);
    return this.out;
  }
  /** Nothing left to play: resting and past the newest sample. */
  get settled() { const n = this.buf[this.buf.length - 1]; return !!n && this.clock > n.t + 300 && n.s.v[0] === 0 && n.s.v[1] === 0 && n.s.v[2] === 0; }

  protected move(p: number[], v: number[], a: S, b: S, u: number, h: number) {
    const span = Math.min(h, .5); // over long gaps the end velocities say nothing about the path between
    const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = (u3 - 2 * u2 + u) * span, h01 = 3 * u2 - 2 * u3, h11 = (u3 - u2) * span;
    for (let i = 0; i < 3; i++) { p[i] = h00 * a.p[i] + h10 * a.v[i] + h01 * b.p[i] + h11 * b.v[i]; v[i] = a.v[i] + (b.v[i] - a.v[i]) * u; }
  }
  /** Straight on for a moment, easing out to a halt so that a lost player does not slide away. */
  protected reckon(p: number[], v: number[], s: S, dt: number): number {
    const max = PLAYBACK.extrapolate, t = Math.min(dt, max * 2), d = t <= max ? t : max + (t - max) * (1 - (t - max) / (2 * max)), k = dt <= max ? 1 : Math.max(0, 1 - (dt - max) / max);
    for (let i = 0; i < 3; i++) { p[i] = s.p[i] + s.v[i] * d; v[i] = s.v[i] * k; }
    return d;
  }
  protected abstract blend(a: S, b: S, u: number, h: number): void;
  protected abstract extrapolate(s: S, dt: number): void;
}

const mix = (a: number, b: number, u: number) => a + (b - a) * u;

export class VehiclePlayback extends Playback<VehicleNetState> {
  readonly out = blankVehicle();
  protected blend(a: VehicleNetState, b: VehicleNetState, u: number, h: number) {
    const o = this.out; this.move(o.p, o.v, a, b, u, h);
    const dot = a.q[0] * b.q[0] + a.q[1] * b.q[1] + a.q[2] * b.q[2] + a.q[3] * b.q[3], s = dot < 0 ? -1 : 1; let n = 0;
    for (let i = 0; i < 4; i++) { o.q[i] = a.q[i] * (1 - u) + b.q[i] * u * s; n += o.q[i] * o.q[i]; } n = Math.sqrt(n) || 1; for (let i = 0; i < 4; i++) o.q[i] /= n;
    for (let i = 0; i < 3; i++) o.w[i] = mix(a.w[i], b.w[i], u);
    o.s = mix(a.s, b.s, u); o.t = mix(a.t, b.t, u); o.b = mix(a.b, b.b, u); o.h = b.h; o.f = b.f;
  }
  protected extrapolate(s: VehicleNetState, dt: number) {
    const o = this.out, d = this.reckon(o.p, o.v, s, dt), [x, y, z, w] = s.q, [a, b, c] = s.w, k = d / 2;
    o.q[0] = x + k * (a * w + b * z - c * y); o.q[1] = y + k * (b * w + c * x - a * z); o.q[2] = z + k * (c * w + a * y - b * x); o.q[3] = w - k * (a * x + b * y + c * z);
    const n = Math.hypot(o.q[0], o.q[1], o.q[2], o.q[3]) || 1; for (let i = 0; i < 4; i++) o.q[i] /= n;
    const still = dt > PLAYBACK.extrapolate * 2; for (let i = 0; i < 3; i++) o.w[i] = still ? 0 : s.w[i];
    o.s = s.s; o.t = s.t; o.b = s.b; o.h = s.h; o.f = s.f;
  }
}

export class CharacterPlayback extends Playback<CharState> {
  readonly out = blankCharacter(); private action = 0;
  private rest(s: CharState) {
    const o = this.out; o.f = s.f; o.a = s.a; o.hp = s.hp; o.seated = s.seated;
    if (s.a) this.action = s.n; o.n = this.action; // the counter is only sent while an action runs
  }
  protected blend(a: CharState, b: CharState, u: number, h: number) {
    const o = this.out; if (a.seated || b.seated) return this.extrapolate(b.seated ? a : b, 0);
    this.move(o.p, o.v, a, b, u, h); let d = b.h - a.h; d = Math.atan2(Math.sin(d), Math.cos(d)); o.h = a.h + d * u; o.ap = mix(a.ap, b.ap, u); this.rest(u < .5 ? a : b);
  }
  protected extrapolate(s: CharState, dt: number) { const o = this.out; this.reckon(o.p, o.v, s, dt); o.h = s.h; o.ap = s.ap; this.rest(s); }
}
