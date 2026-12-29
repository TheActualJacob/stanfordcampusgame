/** Offline measurements used by tests and tuning scripts. */
import { Biquad, TAU, gainToDb } from './core';

export interface Stats { peak: number; rms: number; dc: number; nan: number; /** Longest run below -60 dBFS, seconds. */ silence: number }
export function stats(b: Float32Array, sr: number): Stats {
  let peak = 0, sum = 0, dc = 0, nan = 0, run = 0, longest = 0;
  for (let i = 0; i < b.length; i++) {
    const x = b[i]; if (!Number.isFinite(x)) { nan++; continue; }
    const a = Math.abs(x); if (a > peak) peak = a; sum += x * x; dc += x;
    if (a < .001) { if (++run > longest) longest = run; } else run = 0;
  }
  return { peak, rms: Math.sqrt(sum / Math.max(1, b.length)), dc: dc / Math.max(1, b.length), nan, silence: longest / sr };
}

/** Integrated loudness in LUFS (ITU-R BS.1770: K-weighting, 400 ms blocks, absolute and relative gates). */
export function lufs(ch: Float32Array[], sr: number): number {
  const hop = Math.floor(sr * .1), n = Math.floor(ch[0].length / hop), pow = new Float64Array(n);
  for (const c of ch) {
    const hs = kShelf(sr), hp = kHighpass(sr); let k = 0;
    for (let b = 0; b < n; b++) { let s = 0; for (let i = 0; i < hop; i++, k++) { const y = hp.tick(hs.tick(c[k])); s += y * y; } pow[b] += s / hop; }
  }
  const blocks: number[] = []; for (let i = 0; i + 3 < n; i++) blocks.push((pow[i] + pow[i + 1] + pow[i + 2] + pow[i + 3]) / 4);
  const L = (p: number) => -.691 + 10 * Math.log10(Math.max(1e-12, p)), mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
  const abs = blocks.filter(p => L(p) > -70); if (!abs.length) return -120;
  const gate = L(mean(abs)) - 10; return L(mean(abs.filter(p => L(p) > gate)));
}
function kShelf(sr: number) { const K = Math.tan((Math.PI * 1681.974) / sr), Q = .7071752, V = Math.pow(10, 3.99984 / 20), Vb = Math.pow(V, .4996667); return new Biquad().coefs(V + (Vb * K) / Q + K * K, 2 * (K * K - V), V - (Vb * K) / Q + K * K, 1 + K / Q + K * K, 2 * (K * K - 1), 1 - K / Q + K * K); }
function kHighpass(sr: number) { const K = Math.tan((Math.PI * 38.13547) / sr), Q = .5003270, a0 = 1 + K / Q + K * K; return new Biquad().coefs(a0, -2 * a0, a0, a0, 2 * (K * K - 1), 1 - K / Q + K * K); }

/** Energy per band in dB relative to the total, using band-pass Goertzel averages over log-spaced probes. */
export function bands(b: Float32Array, sr: number, edges = [20, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 16000]): number[] {
  const N = 4096, out = new Float64Array(edges.length - 1), win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = .5 - .5 * Math.cos((TAU * i) / N);
  const re = new Float64Array(N), im = new Float64Array(N), frames = Math.min(160, Math.floor(b.length / N)), step = Math.floor(b.length / Math.max(1, frames)); let total = 1e-20;
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) { re[i] = b[f * step + i] * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 1; k < N / 2; k++) { const hz = (k * sr) / N, p = re[k] * re[k] + im[k] * im[k]; total += p; for (let e = 0; e < out.length; e++) if (hz >= edges[e] && hz < edges[e + 1]) { out[e] += p; break; } }
  }
  return [...out].map(p => +(10 * Math.log10(p / total + 1e-12)).toFixed(1));
}
/** In-place radix-2 FFT. */
export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -TAU / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1; for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < h; j++) { const p = i + j, q = p + h, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
}
export const peakDb = (b: Float32Array) => gainToDb(stats(b, 48000).peak);
