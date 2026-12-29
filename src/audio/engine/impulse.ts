/** Synthetic impulse responses, one per kind of place. */
import { rng } from '../../core/rng';
import { Noise, OnePole } from '../dsp/core';

export type PlaceKind = 'open' | 'street' | 'court' | 'tunnel' | 'room' | 'hall' | 'church';
export interface PlaceSpec { /** reverb time, seconds */ t60: number; /** early reflections: [ms, level] */ early: [number, number][]; /** gap before the tail, ms */ gap: number; /** starting and ending brightness, Hz */ hi: number; lo: number; /** overall level when fully in this place */ wet: number }
export const PLACES: Record<PlaceKind, PlaceSpec> = {
  open: { t60: .9, early: [[61, .3], [97, .22], [143, .16]], gap: 45, hi: 2600, lo: 700, wet: .22 },
  street: { t60: 1.2, early: [[23, .6], [41, .5], [67, .34], [102, .22], [151, .14]], gap: 26, hi: 4200, lo: 1000, wet: .42 },
  court: { t60: 1.5, early: [[17, .6], [31, .55], [46, .4], [72, .3]], gap: 18, hi: 5200, lo: 1300, wet: .5 },
  tunnel: { t60: 2.1, early: [[9, .8], [15, .7], [24, .6], [37, .5], [52, .42]], gap: 8, hi: 3800, lo: 700, wet: .85 },
  room: { t60: .42, early: [[4, .7], [7, .6], [11, .5], [17, .35]], gap: 4, hi: 5200, lo: 2000, wet: .42 },
  hall: { t60: 1.4, early: [[13, .6], [21, .5], [34, .4], [47, .3]], gap: 14, hi: 5000, lo: 1300, wet: .6 },
  church: { t60: 3.6, early: [[22, .5], [39, .45], [58, .4], [83, .3]], gap: 24, hi: 4200, lo: 900, wet: .8 },
};
/** Stereo impulse response with energy normalised to 1 per channel, so `wet` alone sets the level. */
export function impulse(kind: PlaceKind, sr: number): Float32Array[] {
  const p = PLACES[kind], n = Math.ceil(sr * (p.t60 * 1.05 + p.gap / 1000)), out: Float32Array[] = [];
  for (let c = 0; c < 2; c++) {
    const b = new Float32Array(n), r = rng(`ir:${kind}:${c}`), w = new Noise(r.int(1e9) + 1), f = new OnePole(), g = new OnePole(), g0 = Math.floor((p.gap / 1000) * sr), rise = sr * .012;
    for (const [ms, a] of p.early) { const i = Math.floor((ms / 1000) * sr * (1 + (r() - .5) * .12)); if (i < n - 8) { const s = r() < .5 ? -1 : 1; for (let k = 0; k < 6; k++) b[i + k] += s * a * [.35, .8, 1, .7, .35, .12][k]; } }
    for (let i = g0; i < n; i++) { const t = (i - g0) / sr, u = Math.min(1, t / p.t60); if (((i - g0) & 63) === 0) { const hz = p.hi * Math.pow(p.lo / p.hi, u); f.set(hz, sr); g.set(hz * 1.6, sr); } b[i] += g.lp(f.lp(w.next())) * Math.exp(-6.9 * u) * Math.min(1, (i - g0) / rise) * 1.4; }
    let dc = 0, e = 0; for (const x of b) dc += x; dc /= n; for (let i = 0; i < n; i++) { b[i] -= dc * Math.exp(-6.9 * i / n); e += b[i] * b[i]; } const k = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) b[i] *= k; out.push(b);
  }
  return out;
}
/** What kind of place gives these surroundings? near = share of horizontal rays that hit a wall within 45 m, mean = their average distance, roof = covered. */
export function classify(near: number, mean: number, roof: boolean, inside: 'none' | 'room' | 'hall' | 'church'): { kind: PlaceKind; wet: number } {
  if (inside !== 'none') return { kind: inside, wet: PLACES[inside].wet };
  if (roof) return near >= .25 && mean < 14 ? { kind: 'tunnel', wet: PLACES.tunnel.wet * (.45 + .55 * near) } : { kind: 'court', wet: PLACES.court.wet * .8 };
  if (near >= .7 && mean < 32) return { kind: 'court', wet: PLACES.court.wet * near };
  if (near >= .3) return { kind: 'street', wet: PLACES.street.wet * (.4 + .6 * near) };
  return { kind: 'open', wet: PLACES.open.wet };
}
