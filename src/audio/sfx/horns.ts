/** Horns and sirens: seamless loops, so holding the button works. */
import { Sketch, points } from './kit';
import { sin1, softClip } from '../dsp/core';
import type { SoundBank } from './types';

/** Electric disc horn: buzzy partials around a fundamental with a trumpet resonance. Loop length is a whole number of cycles of every partial. */
const horn = (freqs: number[], bright: number, o: { air?: boolean; vib?: number } = {}) => (sr: number) => {
  const d = 1, s = new Sketch(sr, d, 'horn' + freqs.join()); // integer Hz over 1 s loops exactly
  for (const f of freqs) for (let h = 1; h * f < Math.min(9000, sr * .45); h++) { const hz = h * f, res = 1 + 2.2 * Math.exp(-Math.pow((hz - (o.air ? 900 : 2300)) / (o.air ? 700 : 900), 2)), a = (Math.pow(h, -bright) * res) / freqs.length, ph = s.r(); for (let i = 0; i < s.out.length; i++) s.out[i] += a * sin1(ph + (hz * i) / sr); }
  if (o.vib) s.each((x, t) => x * (1 - o.vib! * .5 + o.vib! * .5 * Math.cos(t * 6.2831853 * 6)));
  s.normalize(1); return s.each(x => softClip(x * 1.6)).normalize(.75).out;
};
/** Siren sweep with speaker colouring. f(t) must return to its start at t = d. */
const siren = (d: number, f: (t: number) => number, o: { rough?: number } = {}) => (sr: number) => {
  const s = new Sketch(sr, d, 'siren' + d); let cycles = 0; for (let i = 0; i < s.out.length; i++) cycles += f(i / sr) / sr; const fix = Math.round(cycles) / cycles; let p = 0; // whole cycles per loop → no click
  for (let i = 0; i < s.out.length; i++) { p += (f(i / sr) * fix) / sr; const x = softClip(3 * sin1(p) + .7 * sin1(2 * p + .1)); s.out[i] = x * .8 + .25 * sin1(3 * p) + .12 * sin1(5 * p) + (o.rough ?? 0) * sin1(p * .5); }
  // Horn-loaded speaker: a fixed resonance that the sweep moves through.
  s.peak(1150, 1.2, 7).peak(2600, 1.5, 4); return s.normalize(.8).out;
};
const tri = (t: number, d: number) => 1 - Math.abs(((t / d) % 1) * 2 - 1);
const curve = (u: number) => u * u * (3 - 2 * u);

const H = { loop: true, priority: 7, limit: 4, ref: 9, max: 260, wet: .35 } as const;
export const HORNS: SoundBank = {
  'horn.compact': { recipe: horn([415, 523], .95), volume: .42, ...H }, 'horn.sedan': { recipe: horn([349, 440], .9), volume: .45, ...H }, 'horn.sports': { recipe: horn([392, 494], .8), volume: .45, ...H },
  'horn.suv': { recipe: horn([311, 392], .9), volume: .47, ...H }, 'horn.pickup': { recipe: horn([277, 349], .85), volume: .5, ...H }, 'horn.van': { recipe: horn([330, 415], .95), volume: .45, ...H },
  'horn.bus': { recipe: horn([185, 233, 277], .8, { air: true }), volume: .55, ...H }, 'horn.truck': { recipe: horn([147, 185, 220], .75, { air: true }), volume: .6, ...H }, 'horn.fire': { recipe: horn([139, 175, 208, 277], .7, { air: true }), volume: .7, ...H, ref: 16 },
  'horn.police': { recipe: horn([330, 392], .85), volume: .45, ...H }, 'horn.cart': { recipe: horn([587], 1.3, { vib: .3 }), volume: .35, ...H, ref: 6 }, 'horn.motorcycle': { recipe: horn([466], .95), volume: .4, ...H },
  'horn.scooter': { recipe: horn([784], 1.5, { vib: .5 }), volume: .3, ...H, ref: 5 }, 'horn.train': { recipe: horn([311, 370, 415, 494, 622], .85, { air: true }), volume: .7, ...H, ref: 60, max: 4000 },
  'siren.wail': { recipe: siren(4.6, t => 640 + 760 * curve(tri(t, 4.6))), volume: .5, loop: true, priority: 8, limit: 3, ref: 16, max: 520, wet: .5 },
  'siren.yelp': { recipe: siren(1.2, t => 660 + 740 * curve(tri(t, .3))), volume: .5, loop: true, priority: 8, limit: 3, ref: 16, max: 520, wet: .5 },
  'siren.fire': { recipe: siren(6, t => 330 + 560 * Math.pow(tri(t, 6), .7), { rough: .35 }), volume: .6, loop: true, priority: 8, limit: 2, ref: 20, max: 700, wet: .5 },
  'siren.hilo': { recipe: siren(1.2, t => (t < .6 ? 720 : 960)), volume: .45, loop: true, priority: 8, limit: 2, ref: 14, max: 450, wet: .5 },
  'siren.whoop': { recipe: sr => { const s = new Sketch(sr, .75, 'whoop'); s.tone(0, points([0, 520], [.28, 1450], [.38, 1300], [.7, 700]), 1, 9, { drive: 2.5, dur: .7, env: points([0, 0], [.02, 1], [.55, 1], [.7, 0]) }); return s.peak(1200, 1.2, 6).room(.3, .5).done(.8, .04); }, volume: .5, priority: 7, limit: 2, gap: .5, ref: 14, max: 300 },
  'alarm.car': { recipe: sr => { const s = new Sketch(sr, 3.2, 'alarm'); for (let i = 0; i < 4; i++) s.tone(i * .4, points([0, 700], [.18, 1700], [.36, 700]), .8, 9, { drive: 2, dur: .37, env: points([0, 0], [.01, 1], [.35, 1], [.37, 0]) }); for (let i = 0; i < 8; i++) s.tone(1.6 + i * .2, i % 2 ? 1250 : 940, .8, 9, { drive: 2, dur: .18, env: points([0, 0], [.01, 1], [.17, 1], [.18, 0]) }); return s.peak(1500, 1, 5).lp(6000).normalize(.7).out; }, volume: .35, loop: true, priority: 4, limit: 1, ref: 8, max: 160 },
  'truck.reverse': { recipe: sr => { const s = new Sketch(sr, 1, 'rev'); s.tone(0, 1245, .7, 9, { drive: .6, dur: .5, env: points([0, 0], [.01, 1], [.49, 1], [.5, 0]) }); return s.lp(5000).normalize(.6).out; }, volume: .3, loop: true, priority: 3, limit: 1, ref: 7, max: 70 },
};
