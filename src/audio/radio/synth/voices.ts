/** Polyphonic voices for the radio synthesiser. No allocation while sounding. */
import { Adsr, Delay, EnvStage, Noise, Svf, clamp, mtof, polyBlep, sin1, t60Coef, tauCoef } from '../../dsp/core';
import type { FmPatch, OrganPatch, PluckPatch, SubPatch, Wave } from './patches';

export interface Voice { active: boolean; /** samples until the note is released */ left: number; age: number; note: number; start(p: number, v: number, len: number, wait: number): void; /** adds into L and R */ render(L: Float32Array, R: Float32Array, n: number): void; quiet(): void }

const osc = (w: Wave, p: number, dt: number, pw: number): number => { if (w === 'saw') return 2 * p - 1 - polyBlep(p, dt); if (w === 'sine') return sin1(p); if (w === 'tri') return 1 - 4 * Math.abs(p - .5); let q = p + 1 - pw; if (q >= 1) q -= 1; return (p < pw ? 1 : -1) + polyBlep(p, dt) - polyBlep(q, dt); };

export class SubVoice implements Voice {
  active = false; left = 0; age = 0; note = 60; private wait = 0; private n: number; private ph: Float32Array; private rat: Float32Array; private gl: Float32Array; private gr: Float32Array; private p2 = 0; private ps = 0; private amp = new Adsr(); private fil = new Adsr(); private f1 = new Svf(); private f2 = new Svf(); private g1 = new Svf(); private g2 = new Svf(); private freq = 100; private target = 100; private vel = 1; private noise: Noise; private t = 0; private stereo: boolean; private drift = 0; private vph = 0;
  constructor(private p: SubPatch, private sr: number, seed: number) {
    this.n = Math.max(1, Math.min(7, p.uni ?? 1)); this.ph = new Float32Array(this.n); this.rat = new Float32Array(this.n); this.gl = new Float32Array(this.n); this.gr = new Float32Array(this.n); this.noise = new Noise(seed * 7 + 11); this.stereo = (p.width ?? 0) > 0 && this.n > 1; const w = p.width ?? 0, k = 1 / Math.sqrt(this.n);
    for (let i = 0; i < this.n; i++) { const u = this.n > 1 ? (i / (this.n - 1)) * 2 - 1 : 0; this.rat[i] = Math.pow(2, (u * (p.det ?? 0) * .5) / 1200); this.ph[i] = Math.abs(this.noise.next()); const pan = (i % 2 ? 1 : -1) * Math.abs(u || (this.n % 2 ? 0 : .3)) * w; this.gl[i] = k * Math.sqrt(.5 * (1 - pan)) * 1.414; this.gr[i] = k * Math.sqrt(.5 * (1 + pan)) * 1.414; }
  }
  start(p: number, v: number, len: number, wait: number) {
    const c = this.p, legato = !!c.glide && this.active && this.amp.stage !== EnvStage.Release; this.note = p; this.target = mtof(p); if (!legato || !c.glide) this.freq = this.target; this.vel = v; this.left = len; this.wait = wait; this.age = 0; this.active = true; this.drift = 1 + this.noise.next() * .0012;
    if (legato) { this.wait = 0; return; } this.t = 0; this.vph = 0; this.amp.start(c.a, c.d, c.s, c.r, this.sr); this.fil.v = 0; this.fil.start(c.fa ?? .002, c.fd ?? .3, c.fs ?? 0, c.r * 1.2, this.sr);
  }
  quiet() { this.amp.release(); this.left = 0; }
  render(L: Float32Array, R: Float32Array, n: number) {
    const c = this.p, sr = this.sr, pw = c.pw ?? .5, q = .6 + (c.res ?? 0) * 6, k = c.glide ? 1 - tauCoef(c.glide * .4, sr / 16) : 1, amp0 = .3 + .7 * this.vel; let i = 0; if (this.wait > 0) { i = Math.min(n, this.wait); this.wait -= i; }
    let dt = 0, mul = 1; const second = c.second, sub = c.sub ?? 0, nz = c.noise ?? 0;
    for (let ctl = 0; i < n; i++, ctl--) {
      if (ctl <= 0) { ctl = 16; this.freq += (this.target - this.freq) * k; if (c.vib) { this.vph += (16 * c.vib[1]) / sr; const d = clamp((this.t - c.vib[2]) / .35, 0, 1); mul = 1 + (sin1(this.vph) * c.vib[0] * d * .000578); } this.t += 16 / sr; dt = (this.freq * mul * this.drift) / sr; const cut = clamp(c.cut * Math.pow(2, (c.env ?? 0) * this.fil.v + (c.velCut ?? 0) * (this.vel - .7) + ((c.track ?? 0) * (this.note - 60)) / 12), 40, sr * .42); this.f1.set(cut, q, sr); this.f2.set(cut * 1.1, .62, sr); if (this.stereo) { this.g1.set(cut, q, sr); this.g2.set(cut * 1.1, .62, sr); } }
      if (this.left-- === 0) { this.amp.release(); this.fil.release(); } this.fil.next(); const a = this.amp.next(); if (this.amp.stage === EnvStage.Off) { this.active = false; return; }
      let l = 0, r = 0; for (let u = 0; u < this.n; u++) { const d = dt * this.rat[u]; let p = this.ph[u] + d; if (p >= 1) p -= 1; this.ph[u] = p; const x = osc(c.wave, p, d, pw); l += x * this.gl[u]; r += x * this.gr[u]; }
      let m = 0; if (second) { const d = dt * Math.pow(2, second.semi / 12); this.p2 += d; if (this.p2 >= 1) this.p2 -= 1; m += osc(second.wave, this.p2, d, .5) * second.level; } if (sub) { this.ps += dt * .5; if (this.ps >= 1) this.ps -= 1; m += sin1(this.ps) * sub; } if (nz) m += this.noise.next() * nz * 3; l += m; const g = a * a * amp0 * .5;
      if (this.stereo) { r += m; L[i] += this.f2.lp(this.f1.lp(l)) * g; R[i] += this.g2.lp(this.g1.lp(r)) * g; } else { const y = this.f2.lp(this.f1.lp(l)) * g; L[i] += y; R[i] += y; }
    }
  }
}

export class FmVoice implements Voice {
  active = false; left = 0; age = 0; note = 60; private wait = 0; private c = new Float64Array(4); private m = new Float64Array(4); private lv = new Float64Array(4); private ix = new Float64Array(4); private lk = new Float64Array(4); private ik = new Float64Array(4); private floor = new Float64Array(4); private dt = 0; private env = 0; private ai = 0; private rel = 1; private rk = 1; private vel = 1; private hold = 0; private side = 0;
  constructor(private p: FmPatch, private sr: number, private seed: number) {}
  start(p: number, v: number, len: number, wait: number) {
    const c = this.p, sr = this.sr; this.note = p; this.left = len; this.wait = wait; this.age = 0; this.active = true; this.vel = v; this.dt = mtof(p + ((this.seed % 3) - 1) * (c.det ?? 0) * .01) / sr; this.env = 0; this.ai = 1 / Math.max(1, c.a * sr); this.rel = 1; this.rk = 1; this.hold = c.s; const key = Math.pow(2, (-(p - 60) / 12) * (c.key ?? .15));
    c.ops.forEach((o, i) => { this.c[i] = 0; this.m[i] = 0; this.lv[i] = o.level; const idx = o.i * (.25 + .75 * v * v) * Math.min(1, Math.pow(2, (72 - p) / 24)); this.floor[i] = idx * o.is; this.ix[i] = idx * (1 - o.is); this.lk[i] = t60Coef(o.d * key * 1.6, sr); this.ik[i] = t60Coef(o.id * key * 2, sr); }); this.side = ((this.seed * .37) % 1 - .5) * .3;
  }
  quiet() { this.left = 0; }
  render(L: Float32Array, R: Float32Array, n: number) {
    let i = 0; if (this.wait > 0) { i = Math.min(n, this.wait); this.wait -= i; } const ops = this.p.ops, k = ops.length, amp = (.2 + .8 * this.vel) * .42, gl = 1 - this.side, gr = 1 + this.side; let top = 0;
    for (; i < n; i++) {
      if (this.left-- === 0) this.rk = t60Coef(this.p.r * 1.5, this.sr); this.rel *= this.rk; if (this.env < 1) this.env = Math.min(1, this.env + this.ai); let y = 0; top = this.hold;
      for (let o = 0; o < k; o++) { const op = ops[o]; this.c[o] += this.dt * op.c; if (this.c[o] >= 1) this.c[o] -= Math.floor(this.c[o]); this.m[o] += this.dt * op.m; if (this.m[o] >= 1) this.m[o] -= Math.floor(this.m[o]); y += sin1(this.c[o] + (sin1(this.m[o]) * (this.ix[o] + this.floor[o])) * .1592) * (this.lv[o] + this.hold * op.level); this.lv[o] *= this.lk[o]; this.ix[o] *= this.ik[o]; if (this.lv[o] > top) top = this.lv[o]; }
      y *= this.env * this.rel * amp; L[i] += y * gl; R[i] += y * gr;
    }
    if (top * this.rel < .0006) this.active = false;
  }
}

export class PluckVoice implements Voice {
  active = false; left = 0; age = 0; note = 60; private wait = 0; private a: Delay; private b: Delay | null; private la = 100; private lb = 100; private za = 0; private zb = 0; private bright = .5; private ga = .99; private gb = .99; private rg = 1; private gate = 1; private out = 0; private noise: Noise; private energy = 0; private pan: number; private t = 0; private vph = 0; private apa = 0; private apb = 0; private axa = 0; private axb = 0; private fa = 0; private fb = 0;
  constructor(private p: PluckPatch, private sr: number, seed: number) { const max = Math.ceil(sr / 24); this.a = new Delay(max); this.b = p.twin ? new Delay(max) : null; this.noise = new Noise(seed * 13 + 5); this.pan = ((seed * .61) % 1 - .5) * .2; }
  private fill(d: Delay, len: number, v: number) {
    // Pick noise: low-passed by softness, combed by pick position, zero mean.
    const c = this.p, n = Math.ceil(len), soft = 1 - clamp(c.pick * (.35 + .65 * v), .05, .98), gap = Math.max(1, Math.round(n * c.pos)); let z = 0, z2 = 0, mean = 0; const buf = SCRATCH; for (let i = 0; i < n; i++) { z += (this.noise.next() - z) * (1 - soft); z2 += (z - z2) * (1 - soft * .8); buf[i] = z2; mean += z2; } mean /= n; let e = 0; for (let i = 0; i < n; i++) { const x = buf[i] - mean - (buf[(i + n - gap) % n] - mean) * .85; COMB[i] = x; e += x * x; } const g = (.42 * (.25 + .75 * v)) / Math.sqrt(e / n + 1e-9); for (let i = 0; i < n; i++) d.write(COMB[i] * g);
  }
  /** Whole samples plus an all-pass fraction, after subtracting the loop filter's own delay. */
  private tune(f: number): { n: number; ap: number } { const total = this.sr / f - (1 - this.bright) / this.bright, n = Math.floor(total - .3), fr = total - n; return { n, ap: (1 - fr) / (1 + fr) }; }
  start(p: number, v: number, len: number, wait: number) {
    const c = this.p, sr = this.sr, f = mtof(p); this.note = p; this.left = len; this.wait = wait; this.age = 0; this.active = true; this.t = 0; this.vph = 0; this.bright = clamp(.28 + .72 * c.bright * (.75 + .25 * v), .1, .995); this.gate = 1; this.rg = 1; const t60 = c.decay * Math.pow(2, (-(p - 60) / 12) * (c.key ?? .3)); this.ga = Math.pow(10, -3 / (f * t60)); const A = this.tune(f); this.la = A.n; this.fa = A.ap; this.a.clear(); this.fill(this.a, sr / f, v); this.za = this.apa = this.axa = 0;
    if (this.b && c.twin) { const f2 = f * Math.pow(2, c.twin.cents / 1200), B = this.tune(f2); this.lb = B.n; this.fb = B.ap; this.gb = Math.pow(10, -3 / (f2 * t60 * .8)); this.b.clear(); this.fill(this.b, sr / f2, v); this.zb = this.apb = this.axb = 0; } this.energy = 1;
  }
  quiet() { this.left = 0; }
  render(L: Float32Array, R: Float32Array, n: number) {
    let i = 0; if (this.wait > 0) { i = Math.min(n, this.wait); this.wait -= i; } const c = this.p, sr = this.sr, br = this.bright, gl = 1 - this.pan, gr = 1 + this.pan; let peak = 0;
    for (; i < n; i++) {
      if (this.left-- === 0) { this.rg = t60Coef(c.r, sr); } this.gate *= this.rg;
      let x = this.a.read(this.la); if (c.vib && this.t > c.vib[2]) { this.vph += c.vib[1] / sr; const w = sin1(this.vph) * c.vib[0] * .000578 * this.la * .5 + 1; x = this.a.readFrac(this.la - 1 + w); } this.t += 1 / sr;
      const ap = this.fa * (x - this.apa) + this.axa; this.axa = x; this.apa = ap; this.za += (ap - this.za) * br; const y = this.za * this.ga; this.a.write(y); let o = y;
      if (this.b && c.twin) { const xb = this.b.read(this.lb), q = this.fb * (xb - this.apb) + this.axb; this.axb = xb; this.apb = q; this.zb += (q - this.zb) * br; const yb = this.zb * this.gb; this.b.write(yb); o += yb * c.twin.level; }
      o *= this.gate; const m = o < 0 ? -o : o; if (m > peak) peak = m; L[i] += o * gl; R[i] += o * gr;
    }
    this.energy = Math.max(peak, this.energy * .8); if (this.wait <= 0 && this.energy < .0008) this.active = false;
  }
}
const SCRATCH = new Float32Array(8192), COMB = new Float32Array(8192);

const DRAW = [.5, 1.5, 1, 2, 3, 4, 5, 6, 8];
export class OrganVoice implements Voice {
  active = false; left = 0; age = 0; note = 60; private wait = 0; private ph = 0; private dt = 0; private env = 0; private stage = 0; private ai: number; private rk: number; private perc = 0; private pk: number; private click = 0; private noise: Noise; private vel = 1; private bars: [number, number][];
  constructor(private p: OrganPatch, sr: number, seed: number) { this.srate = sr; this.ai = 1 / Math.max(1, (p.a ?? .004) * sr); this.rk = t60Coef((p.r ?? .04) * 2, sr); this.pk = t60Coef(.3, sr); this.noise = new Noise(seed + 77); this.bars = p.bars.map((l, i) => [DRAW[i], l] as [number, number]).filter(b => b[1] > 0); const sum = Math.sqrt(this.bars.reduce((s, b) => s + b[1] ** 2, 0)); for (const b of this.bars) b[1] /= sum; }
  private srate: number;
  start(p: number, v: number, len: number, wait: number) { this.note = p; this.left = len; this.wait = wait; this.age = 0; this.active = true; this.dt = mtof(p) / this.srate; this.stage = 1; this.perc = this.p.perc ?? 0; this.click = this.p.click ?? 0; this.vel = .55 + .45 * v; }
  quiet() { this.left = 0; }
  render(L: Float32Array, R: Float32Array, n: number) {
    let i = 0; if (this.wait > 0) { i = Math.min(n, this.wait); this.wait -= i; } const b = this.bars;
    for (; i < n; i++) { if (this.left-- === 0) this.stage = 2; if (this.stage === 1) { if (this.env < 1) this.env = Math.min(1, this.env + this.ai); } else this.env *= this.rk; this.ph += this.dt; if (this.ph >= 2) this.ph -= 2; let y = 0; for (let k = 0; k < b.length; k++) if (this.dt * b[k][0] < .45) y += sin1(this.ph * b[k][0]) * b[k][1]; if (this.perc > .001) { y += sin1(this.ph * 3) * this.perc; this.perc *= this.pk; } if (this.click > .001) { y += this.noise.next() * this.click * .5; this.click *= .994; } y *= this.env * this.vel * .3; L[i] += y; R[i] += y; }
    if (this.stage === 2 && this.env < .0005) { this.active = false; this.env = 0; }
  }
}
