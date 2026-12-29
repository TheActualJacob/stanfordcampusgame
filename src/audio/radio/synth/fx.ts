/** Effects for the radio synthesiser. */
import { Delay, OnePole, sin1, softClip, tauCoef } from '../../dsp/core';

class Allpass { private d: Delay; constructor(private n: number, private g: number) { this.d = new Delay(n + 2); } tick(x: number): number { const y = this.d.read(this.n), v = x - this.g * y; this.d.write(v); return y + this.g * v; } tap(n: number) { return this.d.read(n); } }

/** Figure-eight plate reverb: input diffusion into two cross-coupled, slowly modulated tanks. Output in outL/outR. */
export class Plate {
  outL = 0; outR = 0; private inAp: Allpass[]; private pre: Delay; private preN: number; private bw = new OnePole(); private damp1 = new OnePole(); private damp2 = new OnePole(); private m1: Delay; private m2: Delay; private d1: Delay; private d2: Delay; private d3: Delay; private d4: Delay; private a1: Allpass; private a2: Allpass; private z1 = 0; private z2 = 0; private n: Record<string, number>; private g: number; private lfo = 0; private dl: number; private ap = .7; private hp = new OnePole();
  constructor(private sr: number, decay: number, damp: number, pre = .018) {
    const k = sr / 29761, S = (x: number) => Math.max(1, Math.round(x * k)); this.inAp = [new Allpass(S(142), .75), new Allpass(S(107), .75), new Allpass(S(379), .625), new Allpass(S(277), .625)]; this.preN = Math.max(1, Math.round(pre * sr)); this.pre = new Delay(this.preN); this.bw.set(11000 - 6000 * damp, sr); this.hp.set(160, sr);
    this.n = { m1: S(672), m2: S(908), d1: S(4453), d2: S(3720), d3: S(4217), d4: S(3163), t1: S(266), t2: S(2974), t3: S(1913), t4: S(1996), t5: S(1990), t6: S(187), t7: S(1066), u1: S(353), u2: S(3627), u3: S(1228), u4: S(2673), u5: S(2111), u6: S(335), u7: S(121) };
    this.m1 = new Delay(this.n.m1 + 40); this.m2 = new Delay(this.n.m2 + 40); this.d1 = new Delay(this.n.d1); this.d2 = new Delay(this.n.d2); this.d3 = new Delay(this.n.d3); this.d4 = new Delay(this.n.d4); this.a1 = new Allpass(S(1800), .5); this.a2 = new Allpass(S(2656), .5); this.damp1.set(9000 - 7200 * damp, sr); this.damp2.set(9000 - 7200 * damp, sr);
    const loop = (this.n.m1 + this.n.d1 + S(1800) + this.n.d2) / sr; this.g = Math.pow(10, (-3 * loop) / decay); this.dl = .8 / sr;
  }
  tick(x: number) {
    this.pre.write(this.hp.hp(x)); let y = this.bw.lp(this.pre.read(this.preN)); for (let i = 0; i < 4; i++) y = this.inAp[i].tick(y); this.lfo += this.dl; if (this.lfo >= 1) this.lfo -= 1; const w = sin1(this.lfo) * 9 + 12, n = this.n;
    const i1 = y + this.z2 * this.g, r1 = this.m1.readFrac(n.m1 + w), v1 = i1 + this.ap * r1; this.m1.write(v1); const o1 = r1 - this.ap * v1, i2 = y + this.z1 * this.g, r2 = this.m2.readFrac(n.m2 + 24 - w), v2 = i2 + this.ap * r2; this.m2.write(v2); const o2 = r2 - this.ap * v2;
    this.d1.write(o1); this.d3.write(o2); const t1 = this.a1.tick(this.damp1.lp(this.d1.read(n.d1)) * this.g), t2 = this.a2.tick(this.damp2.lp(this.d3.read(n.d3)) * this.g); this.d2.write(t1); this.d4.write(t2); this.z1 = this.d2.read(n.d2); this.z2 = this.d4.read(n.d4);
    this.outL = (this.d3.read(n.t1) + this.d3.read(n.t2) - this.a2.tap(n.t3) + this.d4.read(n.t4) - this.d1.read(n.t5) - this.a1.tap(n.t6) - this.d2.read(n.t7)) * .5; this.outR = (this.d1.read(n.u1) + this.d1.read(n.u2) - this.a1.tap(n.u3) + this.d2.read(n.u4) - this.d3.read(n.u5) - this.a2.tap(n.u6) - this.d4.read(n.u7)) * .5;
  }
}

/** Spring tank: two dispersive loops, so transients drip. */
export class Spring {
  outL = 0; outR = 0; private z: Float32Array; private lines: Delay[]; private len: number[]; private fb: number; private lp = [new OnePole(), new OnePole()]; private hp = new OnePole(); private last = [0, 0]; private readonly stages = 26; private readonly a = .62;
  constructor(sr: number, decay: number) { this.z = new Float32Array(2 * this.stages * 4); this.len = [.041, .053].map(s => Math.round(s * sr)); this.lines = this.len.map(n => new Delay(n)); this.fb = Math.pow(10, (-3 * .047 * 1.5) / decay); for (const l of this.lp) l.set(3900, sr); this.hp.set(180, sr); }
  tick(x: number) {
    const inp = this.hp.hp(x), z = this.z, a = this.a; for (let s = 0; s < 2; s++) { let y = inp + this.last[s] * this.fb; const o = s * this.stages * 4; for (let i = 0; i < this.stages; i++) { const k = o + i * 4, d = z[k + 1], v = y - a * d; y = d + a * v; z[k + 1] = z[k]; z[k] = v; } y = this.lp[s].lp(y); this.lines[s].write(y); this.last[s] = -this.lines[s].read(this.len[s]); } this.outL = this.last[0] * .9 + this.last[1] * .35; this.outR = this.last[1] * .9 + this.last[0] * .35;
  }
}

/** Tempo echo bouncing between the sides, darker with every repeat. */
export class PingPong {
  outL = 0; outR = 0; private a: Delay; private b: Delay; private la = new OnePole(); private lb = new OnePole(); private ha = new OnePole(); private n: number;
  constructor(sr: number, seconds: number, private fb: number, tone = 3200) { this.n = Math.max(32, Math.round(Math.min(2.4, seconds) * sr)); this.a = new Delay(this.n); this.b = new Delay(this.n); this.la.set(tone, sr); this.lb.set(tone, sr); this.ha.set(170, sr); }
  tick(x: number) { const l = this.a.read(this.n), r = this.b.read(this.n); this.a.write(this.la.lp(this.ha.hp(x) + r * this.fb)); this.b.write(this.lb.lp(l * (this.fb + .25 > 1 ? .95 : this.fb + .25))); this.outL = l; this.outR = r; }
}

/** Two-tap stereo chorus as an insert. */
export class Chorus {
  private l: Delay; private r: Delay; private p = 0; constructor(private sr: number, private mix: number) { this.l = new Delay(sr * .03); this.r = new Delay(sr * .03); }
  process(L: Float32Array, R: Float32Array, n: number) { const sr = this.sr, m = this.mix * .6, dry = 1 - this.mix * .3; for (let i = 0; i < n; i++) { this.p += .62 / sr; if (this.p >= 1) this.p -= 1; const a = L[i], b = R[i]; this.l.write(a); this.r.write(b); const w = sin1(this.p), w2 = sin1(this.p + .27); L[i] = a * dry + (this.l.readFrac((.0105 + .0032 * w) * sr) + .5 * this.r.readFrac((.0135 - .003 * w2) * sr)) * m; R[i] = b * dry + (this.r.readFrac((.0115 + .0032 * w2) * sr) + .5 * this.l.readFrac((.0142 - .003 * w) * sr)) * m; } }
}

/** Gentle bus compressor followed by a soft ceiling: peaks never pass 0.96. */
export class BusGlue {
  private env = 0; private at: number; private rl: number; private gain = 1;
  constructor(sr: number, private threshold = .3, private ratio = 2.4) { this.at = 1 - tauCoef(.012, sr); this.rl = 1 - tauCoef(.18, sr); }
  process(L: Float32Array, R: Float32Array, n: number) {
    for (let i = 0; i < n; i++) { const p = Math.max(Math.abs(L[i]), Math.abs(R[i])); this.env += (p - this.env) * (p > this.env ? this.at : this.rl); const over = this.env / this.threshold; this.gain = over > 1 ? Math.pow(over, 1 / this.ratio - 1) : 1; L[i] = ceil(L[i] * this.gain); R[i] = ceil(R[i] * this.gain); }
  }
}
const KNEE = .72; const ceil = (x: number) => { const a = x < 0 ? -x : x; if (a <= KNEE) return x; const y = KNEE + (.96 - KNEE) * softClip((a - KNEE) / (.96 - KNEE)); return x < 0 ? -y : y; };
