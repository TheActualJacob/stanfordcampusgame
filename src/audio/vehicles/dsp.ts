/** Per-vehicle sound generator: drivetrain, tyres, squeal, wind. Pure DSP, runs in the worklet and in tests. */
import { DcBlock, Delay, Noise, OnePole, PinkNoise, Svf, clamp01, polyBlep, sin1, softClip, tauCoef } from '../dsp/core';
import { PROFILES, type CombustionProfile, type ElectricProfile, type EngineProfile, type RollingProfile } from './profiles';

/** Order of the values sent per slot. */
export const enum P { On, Rpm, Load, Speed, Slip, Paved, Rough, Wet, Damage, Pitch, Wind, COUNT }
const N = P.COUNT, CTRL = 32;

interface Drive { render(p: Float32Array, pitch: number): number; control(p: Float32Array): void }

class Combustion implements Drive {
  private ph = 0; private next = 0; private dph = 0; private fast = [0, 0]; private slow = [0, 0]; private kf: number; private ks = 0; private pipe: [Delay, Delay]; private refl = [new OnePole(), new OnePole()]; private lens: [number, number];
  private body: Svf[]; private muff = new Svf(); private muff2 = new OnePole(); private knock = new Svf(); private kEnv = 0; private kDec: number; private noise: Noise; private boost = 0; private tp = 0; private wp = 0; private pop = 0; private popDec: number; private gap: number; private env = 0;
  constructor(private c: CombustionProfile, private sr: number, seed: number) {
    this.noise = new Noise(seed * 7919 + 1); const sp = 1 + ((seed * .618) % 1 - .5) * .08; this.gap = sp; // every car a little different
    this.lens = [(c.pipe[0] / 1000) * sr * sp, (c.pipe[1] / 1000) * sr * sp]; this.pipe = [new Delay(this.lens[0] + 8), new Delay(this.lens[1] + 8)]; for (const r of this.refl) r.set(1500, sr); this.kf = tauCoef(.00013, sr); this.kDec = tauCoef(.0022, sr); this.popDec = tauCoef(.012, sr); this.body = c.body.map(([f, q]) => new Svf().set(f * sp, q, sr)); this.knock.set(1750 * sp, 2.2, sr);
  }
  control(p: Float32Array) {
    const c = this.c, rpm = c.idle + (c.redline - c.idle) * clamp01(p[P.Rpm]); this.dph = (rpm * p[P.Pitch]) / 120 / this.sr; this.ks = tauCoef(Math.min((c.pulse / 1000) * (.62 - .2 * p[P.Load]), 22 / rpm / c.fire.length * 4), this.sr);
    this.env = (.46 + .54 * p[P.Load]) * Math.pow(140 / Math.max(20, (rpm / 120) * c.fire.length), .34); const open = p[P.Load] * (.55 + .45 * p[P.Rpm]), cut = (c.cut[0] + (c.cut[1] - c.cut[0]) * open) * (1 + .5 * p[P.Damage]); this.muff.set(cut, .75, this.sr); this.muff2.set(cut * 2.2, this.sr); this.boost += (p[P.Load] * p[P.Rpm] - this.boost) * .004;
  }
  render(p: Float32Array): number {
    const c = this.c, n = this.noise.next(); this.ph += this.dph; if (this.ph >= 1) { this.ph -= 1; this.next = 0; }
    while (this.next < c.fire.length && this.ph >= c.fire[this.next].at) {
      const f = c.fire[this.next++], late = (this.ph - f.at) / this.dph, r = this.noise.next(); let a = f.level * (1 + c.rough * r) * this.env; if (p[P.Damage] > .4 && r > 1.25 - p[P.Damage] * .75) a *= .1; // misfire
      if (c.pops && p[P.Load] < .08 && p[P.Rpm] > .42 && r > .985 - .06 * c.pops * p[P.Rpm]) { this.pop = 1; a *= 2.4; }
      this.fast[f.bank] += a * Math.pow(this.kf, late); this.slow[f.bank] += a * Math.pow(this.ks, late); if (c.knock) this.kEnv += c.knock * (.6 + .4 * r) * (.55 + .45 * p[P.Load]);
    }
    let ex = 0, puff = 0; for (let b = 0; b < 2; b++) { const e = this.slow[b] - this.fast[b]; this.slow[b] *= this.ks; this.fast[b] *= this.kf; puff += e; const y = e - c.reflect * this.refl[b].lp(this.pipe[b].readFrac(this.lens[b])); this.pipe[b].write(y); ex += y; }
    ex += n * puff * c.hiss * 3 * p[P.Load]; if (this.pop > .001) { ex += n * this.pop * 1.4; this.pop *= this.popDec; }
    let y = ex * .7; const dry = ex; for (let i = 0; i < this.body.length; i++) y += this.body[i].bp(dry) * c.body[i][2]; y = this.muff2.lp(this.muff.lp(softClip(y * c.drive)));
    if (c.knock) { y += this.knock.bp(n * this.kEnv) * .55; this.kEnv *= this.kDec; }
    if (c.whine) { this.wp += this.dph * 21.5; if (this.wp >= 1) this.wp -= 1; y += sin1(this.wp) * c.whine * p[P.Rpm] * .6; }
    if (c.turbo) { this.tp += ((1900 + 5200 * this.boost) * this.gap) / this.sr; if (this.tp >= 1) this.tp -= 1; y += sin1(this.tp) * c.turbo * this.boost * .35 + n * c.turbo * this.boost * .12; }
    return y * (.72 + .28 * p[P.Rpm]) * c.level * 1.15;
  }
}

class Electric implements Drive {
  private ph: number[]; private f = 0; private inv = 0; private bz = 0; private hum = 0; private lvl = 0; private lp = new OnePole(); private n: Noise; private sp: number;
  constructor(private c: ElectricProfile, private sr: number, seed: number) { this.ph = c.partials.map((_, i) => (i * .37 + seed * .1) % 1); this.n = new Noise(seed * 104729 + 3); this.lp.set(3200, sr); this.sp = 1 + ((seed * .618) % 1 - .5) * .06; }
  control(p: Float32Array) { const v = p[P.Speed]; this.f = (this.c.base + this.c.perMs * v) * this.sp * p[P.Pitch]; this.lvl = clamp01(v / 1.2) * (.3 + .7 * p[P.Load]) * (.55 + .45 * clamp01(v / 14)) + p[P.Load] * .15; }
  render(p: Float32Array): number {
    const c = this.c, sr = this.sr; let y = 0; for (let i = 0; i < this.ph.length; i++) { const dt = (this.f * c.partials[i][0]) / sr; if (dt > .4) continue; let q = this.ph[i] + dt; if (q >= 1) q -= 1; this.ph[i] = q; y += sin1(q) * c.partials[i][1]; }
    if (c.buzz) { const dt = this.f / sr; this.bz += dt; if (this.bz >= 1) this.bz -= 1; y += (2 * this.bz - 1 - polyBlep(this.bz, dt)) * c.buzz + this.n.next() * c.buzz * .16 * (this.bz < .3 ? 1 : .2); }
    if (c.inverter) { this.inv += (7400 + this.f * .5) / sr; if (this.inv >= 1) this.inv -= 1; y += sin1(this.inv) * c.inverter * (.4 + p[P.Load]); }
    let out = this.lp.lp(y) * this.lvl * .42;
    if (c.hum) { this.hum += (196 + p[P.Speed] * 7) / sr; if (this.hum >= 1) this.hum -= 1; const low = clamp01(1 - p[P.Speed] / 9); out += (sin1(this.hum) + .5 * sin1(this.hum * 1.5) + .3 * sin1(this.hum * 2)) * c.hum * .16 * low; } // low-speed pedestrian hum
    return out * c.level;
  }
}

class Rolling implements Drive {
  private motor: Electric | null; private n: Noise; private tick = 0; private tEnv = 0; private tk: number; private ring = new Svf(); private ring2 = new Svf(); private seam = 0; private second = -1; private thump = 0; private thK: number; private r1 = new Svf(); private r2 = new Svf(); private crank = 0;
  constructor(private c: RollingProfile, private sr: number, seed: number) { this.motor = c.motor ? new Electric(c.motor, sr, seed) : null; this.n = new Noise(seed * 31337 + 5); this.tk = tauCoef(.0016, sr); this.thK = tauCoef(.007, sr); this.ring.set(3400, 6, sr); this.ring2.set(5600, 7, sr); this.r1.set(230, .9, sr); this.r2.set(900, .8, sr); }
  control(p: Float32Array) { this.motor?.control(p); const v = p[P.Speed]; if (this.c.rumble) { this.r1.set(150 + v * 22, .9, this.sr); this.r2.set(520 + v * 85, .8, this.sr); } }
  render(p: Float32Array, pitch: number): number {
    const c = this.c, v = p[P.Speed], sr = this.sr, n = this.n.next(); let y = 0;
    if (c.ratchet && v > .4) { const coast = 1 - clamp01(p[P.Load] * 4); this.tick += (v * c.ratchet * pitch) / sr; if (this.tick >= 1) { this.tick -= 1; this.tEnv = .75 + .25 * this.n.next(); } y += (this.ring.bp(n * this.tEnv) + .6 * this.ring2.bp(n * this.tEnv)) * coast * .8; this.tEnv *= this.tk; }
    if (c.chain) { this.crank += (v / 5.6) / sr; if (this.crank >= 1) this.crank -= 1; const push = clamp01(p[P.Load] * 1.5) * clamp01(v); y += n * c.chain * push * (.35 + .65 * Math.abs(sin1(this.crank))) * .1; }
    const roll = clamp01(v / 9), rough = 1 + p[P.Rough] * 1.4; y += (this.r1.bp(n) * 1.3 + this.r2.bp(n) * .5) * c.rumble * Math.sqrt(roll) * roll * rough * .95;
    if (c.seams && v > .5) { this.seam += v / sr / 1.5; if (this.seam >= 1) { this.seam -= 1; this.thump = 1; this.second = (.5 / v) * sr; } if (this.second >= 0 && --this.second < 0) this.thump = .8; y += this.thump * (sin1(this.thump * .7) * .4 + n * .3) * c.seams * Math.min(1, .3 + roll) * p[P.Paved]; this.thump *= this.thK; }
    if (this.motor) y += this.motor.render(p); return y * c.level;
  }
}

/** Tyre roar, skids and wind, common to everything with four tyres; quieter for light vehicles. */
class Contact {
  private pink: PinkNoise; private n: Noise; private a = new Svf(); private b = new Svf(); private s1 = new Svf(); private s2 = new Svf(); private w = new Svf(); private p1 = 0; private p2 = .3; private f = 1000; private sq = 0; private grit = 0; private wob = 0;
  constructor(private sr: number, seed: number, private size: number) { this.pink = new PinkNoise(seed * 15485863 + 7); this.n = new Noise(seed * 32452843 + 9); }
  control(p: Float32Array) {
    const v = p[P.Speed], sr = this.sr; this.a.set(110 + v * 5, .8, sr); this.b.set(650 + v * 14, .7, sr); this.w.set(380 + v * 16, .6, sr);
    const target = clamp01((p[P.Slip] - .22) / .55) * clamp01((v - 1.5) / 5); this.sq += (target - this.sq) * (target > this.sq ? .05 : .02); this.wob += (this.n.next() - this.wob) * .02; this.f = (820 + 420 * p[P.Slip] + 8 * v + this.wob * 420) * (this.size > 1.3 ? .72 : 1) * p[P.Pitch]; this.s1.set(this.f, 5, sr); this.s2.set(this.f * 2.35, 4, sr);
  }
  render(p: Float32Array): number {
    const v = p[P.Speed], k = this.pink.next(), n = this.n.next(), sp = clamp01(v / 38), roll = sp * Math.sqrt(sp) * this.size; let y = this.a.bp(k) * roll * (1.1 + 2.4 * p[P.Rough]) + this.b.bp(k) * roll * (.55 + .4 * p[P.Rough]) + n * p[P.Wet] * p[P.Paved] * sp * .1;
    if (p[P.Rough] > .2 && v > 1) { if (n > .9992 - .0025 * p[P.Rough] * sp) this.grit = 1; y += this.grit * n * .3 * p[P.Rough]; this.grit *= .985; }
    if (this.sq > .004) {
      const dry = p[P.Paved] * (1 - .75 * p[P.Wet]), d1 = this.f / this.sr, d2 = (this.f * 1.043) / this.sr; this.p1 += d1 * (1 + n * .03); if (this.p1 >= 1) this.p1 -= 1; this.p2 += d2; if (this.p2 >= 1) this.p2 -= 1;
      const buzz = 2 * this.p1 - 1 + (2 * this.p2 - 1) * .8, ex = buzz * .5 + n * .8; y += (this.s1.bp(ex) * .5 + this.s2.bp(ex) * .24) * this.sq * dry * 1.7 + k * this.sq * (1 - p[P.Paved]) * .5 + n * this.sq * p[P.Wet] * .1;
    }
    if (p[P.Wind] > 0) y += this.w.bp(k) * sp * sp * 1.5 * p[P.Wind]; return y;
  }
}

export class VehicleVoice {
  private drive: Drive; private contact: Contact | null; private dc: DcBlock; private cur = new Float32Array(N); private left = 0; private on = 0; readonly params = new Float32Array(N); private first = true;
  constructor(readonly profile: string, sr: number, seed: number) {
    const p: EngineProfile = PROFILES[profile] ?? PROFILES.sedan; this.drive = p.kind === 'combustion' ? new Combustion(p, sr, seed) : p.kind === 'electric' ? new Electric(p, sr, seed) : new Rolling(p, sr, seed);
    this.contact = p.kind === 'rolling' ? null : new Contact(sr, seed, profile === 'cart' ? .4 : /bus|truck|fire/.test(profile) ? 1.5 : profile === 'motorcycle' ? .6 : 1); this.dc = new DcBlock(sr, 24); this.params[P.Pitch] = 1; this.params[P.Paved] = 1;
  }
  /** Adds nothing: overwrites out[0..n). */
  process(out: Float32Array, n: number) {
    const t = this.params, c = this.cur; if (this.first) { c.set(t); this.first = false; } if (t[P.On] < .001 && this.on < .001 && t[P.Speed] < .2) { out.fill(0, 0, n); return; }
    for (let i = 0; i < n; i++) {
      if (this.left-- <= 0) { this.left = CTRL - 1; for (let k = 0; k < N; k++) c[k] += (t[k] - c[k]) * (k === P.Rpm ? .035 : k === P.Load ? .05 : k === P.Pitch ? .06 : .03); this.drive.control(c); this.contact?.control(c); this.on += (t[P.On] - this.on) * .01; }
      let y = this.on > .0005 ? this.drive.render(c, c[P.Pitch]) * this.on : 0; if (this.contact) y += this.contact.render(c) * .55; y = this.dc.tick(y * .5); out[i] = softClip(y);
    }
  }
}
/** Fixed set of slots, one mono output each. */
export class VehicleBank {
  readonly voices: (VehicleVoice | null)[]; constructor(readonly sr: number, readonly slots: number) { this.voices = new Array(slots).fill(null); }
  assign(slot: number, profile: string | null, seed: number) { this.voices[slot] = profile ? new VehicleVoice(profile, this.sr, seed) : null; }
  /** data: slots × P.COUNT values */
  feed(data: Float32Array) { for (let s = 0; s < this.slots; s++) { const v = this.voices[s]; if (v) for (let k = 0; k < N; k++) { const x = data[s * N + k]; if (x === x) v.params[k] = x; } } }
  process(slot: number, out: Float32Array, n: number) { const v = this.voices[slot]; if (v) v.process(out, n); else out.fill(0, 0, n); }
}
export const PARAMS = N;
