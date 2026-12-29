/**
 * Offline sound-design toolkit. Recipes add layers into a mono buffer; everything is deterministic from the seed.
 * Times are seconds, levels are linear, frequencies Hz.
 */
import { rng, type Rng } from '../../core/rng';
import { Biquad, Noise, OnePole, PinkNoise, Svf, clamp, polyBlep, sin1, softClip, t60Coef } from '../dsp/core';

export type Curve = number | ((t: number) => number);
const at = (c: Curve, t: number) => (typeof c === 'number' ? c : c(t));
/** Exponential glide from a to b with time constant tau. */
export const glide = (a: number, b: number, tau: number) => (t: number) => b + (a - b) * Math.exp(-t / tau);
/** Linear ramp a→b over d seconds, then hold. */
export const ramp = (a: number, b: number, d: number) => (t: number) => a + (b - a) * clamp(t / d, 0, 1);
/** Piecewise-linear envelope through [time, value] points. */
export const points = (...p: [number, number][]) => (t: number) => { if (t <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (t < p[i][0]) return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (t - p[i - 1][0])) / (p[i][0] - p[i - 1][0]); return p[p.length - 1][1]; };

export interface Mode { f: number; a: number; /** T60 seconds */ d: number }

export class Sketch {
  readonly out: Float32Array; readonly r: Rng;
  constructor(readonly sr: number, readonly seconds: number, seed: number | string) { this.out = new Float32Array(Math.max(1, Math.ceil(seconds * sr))); this.r = rng(seed); }
  private span(t0: number, d: number): [number, number] { const a = Math.max(0, Math.floor(t0 * this.sr)); return [a, Math.min(this.out.length, a + Math.ceil(d * this.sr))]; }

  /** Decaying tone. wave 'sine' | 'tri' | 'saw' | 'square'; f may glide. */
  tone(t0: number, f: Curve, level: number, t60: number, o: { wave?: 'sine' | 'tri' | 'saw' | 'square'; attack?: number; drive?: number; dur?: number; env?: (t: number) => number } = {}): this {
    const { sr, out } = this, [a, b] = this.span(t0, o.dur ?? t60 * 1.2), k = t60Coef(t60, sr), at0 = Math.max(1, (o.attack ?? .001) * sr), w = o.wave ?? 'sine', dr = o.drive ?? 0; let p = 0, e = 1;
    for (let i = a; i < b; i++) {
      const t = (i - a) / sr, hz = at(f, t), dt = hz / sr; p += dt; if (p >= 1) p -= 1;
      let x = w === 'sine' ? sin1(p) : w === 'tri' ? 1 - 4 * Math.abs(p - .5) : w === 'saw' ? 2 * p - 1 - polyBlep(p, dt) : (p < .5 ? 1 : -1) + polyBlep(p, dt) - polyBlep((p + .5) % 1, dt);
      if (dr) x = softClip(x * (1 + dr));
      const fade = Math.min(1, (b - i) / (sr * .004)); // no click if the span is cut before the decay ends
      out[i] += x * level * fade * (o.env ? o.env(t) : e * Math.min(1, (i - a) / at0)); e *= k;
    }
    return this;
  }
  /** Filtered noise with an envelope; f and q may move. */
  noise(t0: number, dur: number, level: number, o: { type?: 'lp' | 'bp' | 'hp'; f?: Curve; q?: number; env?: (t: number) => number; t60?: number; attack?: number; pink?: boolean; grit?: number } = {}): this {
    const { sr, out } = this, [a, b] = this.span(t0, dur), s1 = new Svf(), n = o.pink ? new PinkNoise(this.r.int(1e9) + 1) : new Noise(this.r.int(1e9) + 1), f = o.f ?? 1000, q = o.q ?? .8, k = t60Coef(o.t60 ?? dur, sr), at0 = Math.max(1, (o.attack ?? .001) * sr), type = o.type ?? 'bp'; let e = 1, hold = 0;
    // Band-pass output grows quieter as the band narrows; compensate so `level` stays comparable.
    const comp = type === 'bp' ? Math.sqrt(Math.max(1, q)) * 1.6 : 1;
    for (let i = a; i < b; i++) {
      const t = (i - a) / sr; if (((i - a) & 15) === 0) s1.set(at(f, t), q, sr);
      let x = n.next(); if (o.grit) { if (this.r() < o.grit) hold = x * 3; x = hold; hold *= .8; }
      const y = type === 'lp' ? s1.lp(x) : type === 'hp' ? s1.hp(x) : s1.bp(x) * comp, fade = Math.min(1, (b - i) / (sr * .004));
      out[i] += y * level * fade * (o.env ? o.env(t) : e * Math.min(1, (i - a) / at0)); e *= k;
    }
    return this;
  }
  /** Struck resonant body: a bank of decaying modes with random phase and slight detune. */
  modes(t0: number, list: Mode[], level = 1, o: { jitter?: number; attack?: number } = {}): this {
    const { sr, out, r } = this;
    for (const m of list) {
      const f = m.f * (1 + (r() - .5) * 2 * (o.jitter ?? .02)); if (f > sr * .45) continue;
      const [a, b] = this.span(t0, m.d * 1.15), w = (Math.PI * 2 * f) / sr, k = t60Coef(m.d, sr), c = 2 * k * Math.cos(w), k2 = k * k, ph = r() * .6; let y1 = Math.sin(ph) * m.a * level, y2 = Math.sin(ph - w) * m.a * level / k; const at0 = Math.max(1, (o.attack ?? .0004) * sr);
      for (let i = a; i < b; i++) { const y = c * y1 - k2 * y2; y2 = y1; y1 = y; out[i] += y * Math.min(1, (i - a) / at0); }
    }
    return this;
  }
  /** Bank of n random modes, brighter ones shorter. Good for metal, glass, wood by choice of range and decay. */
  body(t0: number, n: number, lo: number, hi: number, level: number, decay: number, o: { slope?: number; damp?: number } = {}): this {
    const list: Mode[] = []; for (let i = 0; i < n; i++) { const u = (i + this.r()) / n, f = lo * Math.pow(hi / lo, u); list.push({ f, a: Math.pow(lo / f, o.slope ?? .4) * (.5 + this.r()) / Math.sqrt(n), d: decay * Math.pow(lo / f, o.damp ?? .5) * (.6 + .8 * this.r()) }); }
    return this.modes(t0, list, level, { jitter: .01 });
  }
  /** Many small events scattered over a span; density follows the env curve. */
  scatter(t0: number, dur: number, count: number, fn: (t: number, i: number, r: Rng) => void, skew = 1): this { for (let i = 0; i < count; i++) fn(t0 + dur * Math.pow(this.r(), skew), i, this.r); return this; }

  // ── whole-buffer processing ──
  each(fn: (x: number, t: number, i: number) => number): this { const { out, sr } = this; for (let i = 0; i < out.length; i++) out[i] = fn(out[i], i / sr, i); return this; }
  drive(amount: number): this { return this.each(x => softClip(x * amount)); }
  lp(hz: number): this { const a = new OnePole().set(hz, this.sr), b = new OnePole().set(hz, this.sr); return this.each(x => b.lp(a.lp(x))); }
  hp(hz: number): this { const f = new Svf().set(hz, .707, this.sr); return this.each(x => f.hp(x)); }
  peak(hz: number, q: number, db: number): this { const f = new Biquad().peak(hz, q, db, this.sr); return this.each(x => f.tick(x)); }
  /** Cheap room: a few diffuse feedback combs, so short sounds do not feel pasted on. */
  room(mix: number, t60 = .5, size = 1): this {
    const { out, sr } = this, wet = new Float32Array(out.length);
    for (const ms of [29.7, 37.1, 41.1, 43.7, 53.3]) { const n = Math.floor((ms / 1000) * size * sr), g = Math.pow(10, (-3 * (n / sr)) / t60), b = new Float32Array(n); let z = 0, w = 0; for (let i = 0; i < out.length; i++) { const y = b[w]; z += (y - z) * .55; b[w] = out[i] + z * g; wet[i] += y; if (++w === n) w = 0; } }
    for (let i = 0; i < out.length; i++) out[i] += wet[i] * mix * .3; return this;
  }
  fade(inS: number, outS: number): this { const n = this.out.length, a = Math.max(1, inS * this.sr), b = Math.max(1, outS * this.sr); return this.each((x, _t, i) => x * Math.min(1, i / a) * Math.min(1, (n - 1 - i) / b)); }
  normalize(peak = .9): this { let dc = 0; const o = this.out; for (let i = 0; i < o.length; i++) dc += o[i]; dc /= o.length; let m = 1e-9; for (let i = 0; i < o.length; i++) { o[i] -= dc; m = Math.max(m, Math.abs(o[i])); } const g = peak / m; for (let i = 0; i < o.length; i++) o[i] *= g; return this; }
  /** Finish a one-shot: de-click both ends and set the peak. */
  done(peak = .9, fadeOut = .01): Float32Array { this.hp(22).normalize(peak).fade(.0006, Math.min(fadeOut, this.seconds / 3)); return this.out; }
  /** Finish a loop: the last `x` seconds are cross-faded into the start, so the result is shorter by x and seamless. */
  loop(peak = .8, x = .25): Float32Array {
    const { out, sr } = this, n = Math.floor(x * sr), len = out.length - n, o = new Float32Array(len); for (let i = 0; i < len; i++) o[i] = out[i];
    for (let i = 0; i < n; i++) { const u = i / n; o[i] = out[i] * Math.sqrt(u) + out[len + i] * Math.sqrt(1 - u); }
    let dc = 0, m = 1e-9; for (const v of o) dc += v; dc /= len; for (let i = 0; i < len; i++) { o[i] -= dc; m = Math.max(m, Math.abs(o[i])); } for (let i = 0; i < len; i++) o[i] *= peak / m; return o;
  }
}

// ── voices ──
export interface Formants { f: [number, number, number, number]; a: [number, number, number, number]; q: number }
const V = (a: number, b: number, c: number, d: number, g2 = .6, g3 = .3): Formants => ({ f: [a, b, c, d], a: [1, g2, g3, .12], q: 9 });
/** Adult average vowel formants. */
export const VOWELS = { ah: V(760, 1200, 2550, 3500), eh: V(560, 1800, 2550, 3600, .5, .35), ee: V(290, 2250, 2950, 3700, .35, .3), oh: V(500, 880, 2500, 3400, .55, .15), oo: V(320, 800, 2300, 3300, .4, .1), uh: V(620, 1180, 2450, 3400), er: V(480, 1350, 1700, 3300, .5, .4), ae: V(690, 1700, 2450, 3600, .6, .35) } as const;
export type Vowel = keyof typeof VOWELS;
/**
 * Formant voice: a glottal pulse train with jitter through four moving resonators, plus breath.
 * `path` is a list of [time, vowel, level] targets; f0 is the pitch contour; size scales formants (1 = adult male, 1.17 = female).
 */
export function voice(s: Sketch, t0: number, dur: number, f0: Curve, path: [number, Vowel, number][], o: { size?: number; level?: number; breath?: number; rough?: number; buzz?: number } = {}): Sketch {
  const { sr, out } = s, a = Math.floor(t0 * sr), b = Math.min(out.length, a + Math.floor(dur * sr)), bp = [new Svf(), new Svf(), new Svf(), new Svf()], n = new Noise(s.r.int(1e9) + 1), size = o.size ?? 1, tilt = new OnePole().set(o.buzz ?? 2200, sr); let p = 0, jit = 1, shim = 1, lvl = 0; const g = [0, 0, 0, 0];
  for (let i = a; i < b; i++) {
    const t = (i - a) / sr;
    if (((i - a) & 31) === 0) {
      let k = 0; while (k < path.length - 1 && t >= path[k + 1][0]) k++; const [ta, va, la] = path[k], nx = path[Math.min(k + 1, path.length - 1)], u = nx[0] > ta ? clamp((t - ta) / (nx[0] - ta), 0, 1) : 0, w = u * u * (3 - 2 * u), A = VOWELS[va], B = VOWELS[nx[1]];
      for (let j = 0; j < 4; j++) { bp[j].set((A.f[j] + (B.f[j] - A.f[j]) * w) * size, A.q * (j ? 1.3 : .8), sr); g[j] = A.a[j] + (B.a[j] - A.a[j]) * w; } lvl = la + (nx[2] - la) * w;
    }
    const f = at(f0, t) * jit; p += f / sr; if (p >= 1) { p -= 1; const rg = o.rough ?? .02; jit = 1 + (s.r() - .5) * rg * 2; shim = 1 - s.r() * rg * 4; }
    // Rosenberg-like glottal flow derivative: slow opening, sharp closure.
    const gl = p < .42 ? Math.sin((Math.PI * p) / .42) * .5 : p < .58 ? -Math.cos(((p - .42) / .16) * Math.PI * .5) * 1.3 : 0, ex = tilt.lp(gl * shim) + n.next() * (o.breath ?? .06) * (.4 + .6 * +(p < .58));
    let y = 0; for (let j = 0; j < 4; j++) y += bp[j].bp(ex) * g[j]; out[i] += y * lvl * (o.level ?? 1) * Math.min(1, (b - i) / (sr * .012), (i - a) / (sr * .004));
  }
  return s;
}
