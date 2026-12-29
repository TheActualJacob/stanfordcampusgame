/** Small instruments shared by interface sounds, stings and toys, so they sound like one family. Pitches are MIDI. */
import { mtof } from '../dsp/core';
import { Sketch, glide, points, voice, type Curve } from './kit';
import type { Recipe } from './types';

/** Soft struck bar: the house instrument. */
export const mallet = (s: Sketch, t: number, m: number, a: number, d: number) => { const f = mtof(m); s.modes(t, [{ f, a: .8, d }, { f: f * 3.98, a: .2, d: d * .35 }, { f: f * 9.2, a: .05, d: d * .12 }], a, { jitter: .0005 }); };
/** A tune on the mallets: [time, pitch, level]. */
export const notes = (seq: [number, number, number?][], d: number, tail = .5): Recipe => sr => { const s = new Sketch(sr, tail + Math.max(...seq.map(n => n[0])) + d, 'n' + seq.join()); for (const [t, m, a = 1] of seq) mallet(s, t, m, a, d); return s.room(.35, .7).done(.6, .2); };
/** Warm brass chord for good news. */
export const brass = (s: Sketch, t: number, ms: number[], d: number, a = .2) => { for (const m of ms) for (const c of [-.06, .05]) s.tone(t, points([0, mtof(m + c) * .985], [.05, mtof(m + c)]), a, 9, { wave: 'saw', dur: d, env: points([0, 0], [.03, 1], [.12, .75], [d * .8, .6], [d, 0]) }); };
export const timp = (s: Sketch, t: number, m: number, a = .8) => { s.tone(t, glide(mtof(m) * 1.25, mtof(m), .03), a, .8, { drive: .6 }); s.noise(t, .06, a * .35, { type: 'lp', f: 900, t60: .05 }); };
export const cym = (s: Sketch, t: number, d: number, a: number, swell = false) => s.noise(t, d, a, { type: 'hp', f: 5200, env: swell ? points([0, 0], [d * .92, 1], [d, 0]) : undefined, t60: d });
/** Plucked string, dry and short. */
export const pizz = (s: Sketch, t: number, m: number, a = .6) => { const f = mtof(m); s.tone(t, glide(f * 1.02, f, .02), a, .34, { wave: 'tri' }); s.tone(t, f * 2, a * .3, .16); s.noise(t, .02, a * .3, { f: 1400, q: .9, t60: .015 }); };
/** Tuba-like bump. */
export const tuba = (s: Sketch, t: number, m: number, d: number, a = .5) => { s.tone(t, points([0, mtof(m) * .96], [.05, mtof(m)]), a, 9, { wave: 'tri', dur: d, env: points([0, 0], [.03, 1], [d * .7, .7], [d, 0]) }); s.tone(t, mtof(m) * 2, a * .3, 9, { dur: d, env: points([0, 0], [.03, 1], [d, 0]) }); };
/** Muted trombone: the plunger is a vowel that opens and closes. */
export const wah = (s: Sketch, t: number, m: number, d: number, o: { bend?: number; wobble?: number; level?: number } = {}) => { const f = mtof(m), b = mtof(m + (o.bend ?? 0)); voice(s, t, d, q => (f + (b - f) * Math.min(1, q / d)) * (1 + (o.wobble ?? 0) * Math.sin(q * 38)), [[0, 'oo', .3], [d * .3, 'ah', 1], [d * .75, 'oh', .8], [d, 'oo', 0]], { size: .92, level: o.level ?? .8, breath: .01, rough: .004, buzz: 3000 }); };
/** Slide whistle along a pitch curve in Hz. */
export const slide = (s: Sketch, t: number, d: number, f: (t: number) => number, a = .4) => { s.tone(t, q => f(q) * (1 + .012 * Math.sin(q * 34)), a, 9, { dur: d, env: points([0, 0], [.03, 1], [d * .85, .85], [d, 0]) }); s.tone(t, q => f(q) * 2, a * .1, 9, { dur: d, env: points([0, 0], [.03, 1], [d, 0]) }); s.noise(t, d, a * .12, { f: f as Curve, q: 3, env: points([0, 0], [.02, 1], [d, 0]) }); };
/** Spring doorstop. */
export const boing = (s: Sketch, t: number, f: number, a = .6, d = .6) => { s.tone(t, q => f * (1 + .32 * Math.exp(-q * 5) * Math.sin(q * 6.2832 * (17 - 9 * q))), a, d, { wave: 'tri' }); s.tone(t, f * 2.7, a * .15, d * .4); };
/** Landing in a pile of cushions. */
export const pomf = (s: Sketch, t: number, a = .8, f = 78) => { s.tone(t, glide(f * 1.45, f, .03), a, .15, { attack: .007 }); s.noise(t, .16, a * .55, { type: 'lp', f: glide(900, 260, .04), t60: .12, attack: .006 }); s.noise(t + .01, .14, a * .035, { type: 'hp', f: 2600, env: points([0, 0], [.03, 1], [.18, 0]) }); };
/** Bubbles rising through liquid. */
export const fizz = (s: Sketch, t: number, d: number, n: number, a = .2) => s.scatter(t, d, n, (u, _i, r) => s.tone(u, glide(420 + r() * 700, 900 + r() * 1900, .02), a * r(), .045));
export const whoosh = (d: number, f: number): Recipe => (sr, v) => { const s = new Sketch(sr, d, `whoosh${d}${v}`); s.noise(0, d, 1, { f: points([0, f * .5], [d * .45, f * 1.6], [d, f * .4]), q: 1.1, env: points([0, 0], [d * .4, 1], [d, 0]) }); return s.done(.6, d * .2); };
