/** Small, allocation-free DSP building blocks shared by the worklets, the render worker and the Node tests. No WebAudio here. */
export const TAU = Math.PI * 2;
export const dbToGain = (db: number) => Math.pow(10, db / 20);
export const gainToDb = (g: number) => 20 * Math.log10(Math.max(1e-9, g));
export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const SIN_BITS = 11, SIN_N = 1 << SIN_BITS, SIN_MASK = SIN_N - 1;
const SIN = new Float32Array(SIN_N + 1);
for (let i = 0; i <= SIN_N; i++) SIN[i] = Math.sin((i / SIN_N) * TAU);
/** Sine of a phase in cycles (any sign). Table lookup with linear interpolation, about -80 dB error. */
export function sin1(cycles: number): number {
  const x = (cycles - Math.floor(cycles)) * SIN_N, i = x | 0;
  return SIN[i & SIN_MASK] + (SIN[(i & SIN_MASK) + 1] - SIN[i & SIN_MASK]) * (x - i);
}

/** Cheap odd saturator, equals tanh within 3% up to |x| = 3 and is clamped to ±1 beyond. */
export function softClip(x: number): number {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
}

/** Band-limited step correction for saw and square oscillators. p in 0..1, dt = phase increment. */
export function polyBlep(p: number, dt: number): number {
  if (p < dt) { const t = p / dt; return t + t - t * t - 1; }
  if (p > 1 - dt) { const t = (p - 1) / dt; return t * t + t + t + 1; }
  return 0;
}

/** White noise, -1..1. */
export class Noise {
  private s: number;
  constructor(seed = 1) { this.s = seed | 0 || 0x9e3779b9; }
  next(): number { let s = this.s; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; this.s = s; return s / 2147483648; }
}

/** Pink-ish noise: three one-poles over white noise (Kellet's economy filter). */
export class PinkNoise {
  private a = 0; private b = 0; private c = 0; private n: Noise;
  constructor(seed = 1) { this.n = new Noise(seed); }
  next(): number {
    const w = this.n.next();
    this.a = .99765 * this.a + w * .099046; this.b = .963 * this.b + w * .2965164; this.c = .57 * this.c + w * 1.0526913;
    return (this.a + this.b + this.c + w * .1848) * .22;
  }
}

/** One-pole low-pass coefficient for a cutoff in Hz. */
export const lpCoef = (hz: number, sr: number) => 1 - Math.exp((-TAU * Math.min(hz, sr * .49)) / sr);
/** Per-sample multiplier that decays by 60 dB in t seconds. */
export const t60Coef = (t: number, sr: number) => Math.exp(-6.9078 / Math.max(1, t * sr));
/** Per-sample multiplier with time constant t. */
export const tauCoef = (t: number, sr: number) => Math.exp(-1 / Math.max(1e-3, t * sr));

export class OnePole {
  z = 0; k = 1;
  set(hz: number, sr: number) { this.k = lpCoef(hz, sr); return this; }
  lp(x: number): number { this.z += (x - this.z) * this.k; return this.z; }
  hp(x: number): number { this.z += (x - this.z) * this.k; return x - this.z; }
}

/** Topology-preserving state variable filter. Call set(), then one of lp/bp/hp per sample. bp has unity peak gain. */
export class Svf {
  private s1 = 0; private s2 = 0; private g = 0; private k = 1; private a1 = 0; private a2 = 0; private a3 = 0;
  set(hz: number, q: number, sr: number) {
    this.g = Math.tan((Math.PI * clamp(hz, 8, sr * .47)) / sr); this.k = 1 / q;
    this.a1 = 1 / (1 + this.g * (this.g + this.k)); this.a2 = this.g * this.a1; this.a3 = this.g * this.a2; return this;
  }
  reset() { this.s1 = this.s2 = 0; }
  private v1 = 0; private v2 = 0;
  private tick(x: number) {
    const v3 = x - this.s2; this.v1 = this.a1 * this.s1 + this.a2 * v3; this.v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
    this.s1 = 2 * this.v1 - this.s1; this.s2 = 2 * this.v2 - this.s2;
  }
  lp(x: number): number { this.tick(x); return this.v2; }
  bp(x: number): number { this.tick(x); return this.v1 * this.k; }
  hp(x: number): number { this.tick(x); return x - this.k * this.v1 - this.v2; }
}

/** RBJ biquad for shelves, peaks and measurement filters. */
export class Biquad {
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0; private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  coefs(b0: number, b1: number, b2: number, a0: number, a1: number, a2: number) { this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0; return this; }
  peak(hz: number, q: number, db: number, sr: number) { const A = Math.pow(10, db / 40), w = (TAU * hz) / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w); return this.coefs(1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A); }
  lowShelf(hz: number, db: number, sr: number) { return this.shelf(hz, db, sr, 1); }
  highShelf(hz: number, db: number, sr: number) { return this.shelf(hz, db, sr, -1); }
  private shelf(hz: number, db: number, sr: number, s: 1 | -1) {
    const A = Math.pow(10, db / 40), w = (TAU * Math.min(hz, sr * .45)) / sr, c = Math.cos(w) * s, r = 2 * Math.sqrt(A) * Math.sin(w) * .7071;
    return this.coefs(A * (A + 1 - (A - 1) * c + r), 2 * A * (A - 1 - (A + 1) * c) * s, A * (A + 1 - (A - 1) * c - r), A + 1 + (A - 1) * c + r, -2 * (A - 1 + (A + 1) * c) * s, A + 1 + (A - 1) * c - r);
  }
  tick(x: number): number { const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}

/** Removes DC and rumble below about 20 Hz. */
export class DcBlock {
  private x = 0; private y = 0; private r: number;
  constructor(sr: number, hz = 20) { this.r = 1 - (TAU * hz) / sr; }
  tick(x: number): number { this.y = x - this.x + this.r * this.y; this.x = x; return this.y; }
}

export const enum EnvStage { Off, Attack, Decay, Release }
/** Linear attack, exponential decay to sustain, exponential release. */
export class Adsr {
  v = 0; stage: EnvStage = EnvStage.Off; private ai = 0; private dk = 0; private rk = 0; private s = 0;
  start(a: number, d: number, s: number, r: number, sr: number) { this.ai = 1 / Math.max(1, a * sr); this.dk = 1 - Math.exp(-3 / Math.max(1, d * sr)); this.rk = 1 - Math.exp(-4.6 / Math.max(1, r * sr)); this.s = s; this.stage = EnvStage.Attack; }
  release() { if (this.stage !== EnvStage.Off) this.stage = EnvStage.Release; }
  next(): number {
    switch (this.stage) {
      case EnvStage.Attack: this.v += this.ai; if (this.v >= 1) { this.v = 1; this.stage = EnvStage.Decay; } break;
      case EnvStage.Decay: this.v += (this.s - this.v) * this.dk; if (this.s <= 0 && this.v < 1e-4) { this.v = 0; this.stage = EnvStage.Off; } break;
      case EnvStage.Release: this.v += -this.v * this.rk; if (this.v < 1e-4) { this.v = 0; this.stage = EnvStage.Off; } break;
      default: return 0;
    }
    return this.v;
  }
}

/** Power-of-two circular delay line. */
export class Delay {
  private b: Float32Array; private m: number; private w = 0;
  constructor(maxSamples: number) { let n = 1; while (n < maxSamples + 4) n <<= 1; this.b = new Float32Array(n); this.m = n - 1; }
  write(x: number) { this.b[this.w] = x; this.w = (this.w + 1) & this.m; }
  /** Value written n samples ago (n >= 1). */
  read(n: number): number { return this.b[(this.w - n) & this.m]; }
  readFrac(d: number): number { const i = d | 0, f = d - i, a = this.b[(this.w - i) & this.m]; return a + (this.b[(this.w - i - 1) & this.m] - a) * f; }
  clear() { this.b.fill(0); }
}
