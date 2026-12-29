/** Horns, and campus safety's manners: short chirps with long pauses instead of sirens. All loops are seamless, so holding a button works. */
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
/** One polite chirp. */
const chirp = (s: Sketch, t: number, f = 620, a = .5) => { const up = points([0, f], [.1, f * 1.5], [.13, f * 1.42]); s.tone(t, up, a, 9, { dur: .13, env: points([0, 0], [.02, 1], [.1, .9], [.13, 0]) }); s.tone(t, q => up(q) * 2, a * .2, 9, { dur: .13, env: points([0, 0], [.02, 1], [.13, 0]) }); };
/** A loop that is mostly silence: something short, then room for everybody to react. */
const every = (d: number, fn: (s: Sketch) => void) => (sr: number) => { const s = new Sketch(sr, d, 'every' + d); fn(s); return s.lp(3200).room(.2, .35).normalize(.6).fade(.001, .15).out; };
const handbell = (s: Sketch, t: number, a = .8) => s.modes(t, [{ f: 880, a: .8, d: .8 }, { f: 1766, a: .4, d: .5 }, { f: 2660, a: .25, d: .3 }, { f: 4210, a: .1, d: .16 }], a, { jitter: .001 });

const S = { loop: true, priority: 7, limit: 2, ref: 11, max: 200, wet: .4 } as const;
const H = { loop: true, priority: 7, limit: 4, ref: 9, max: 260, wet: .35 } as const;
export const HORNS: SoundBank = {
  'horn.compact': { recipe: horn([415, 523], .95), volume: .42, ...H }, 'horn.sedan': { recipe: horn([349, 440], .9), volume: .45, ...H }, 'horn.sports': { recipe: horn([392, 494], .8), volume: .45, ...H },
  'horn.suv': { recipe: horn([311, 392], .9), volume: .47, ...H }, 'horn.pickup': { recipe: horn([277, 349], .85), volume: .5, ...H }, 'horn.van': { recipe: horn([330, 415], .95), volume: .45, ...H },
  'horn.bus': { recipe: horn([185, 233, 277], .8, { air: true }), volume: .55, ...H }, 'horn.truck': { recipe: horn([147, 185, 220], .75, { air: true }), volume: .6, ...H }, 'horn.fire': { recipe: horn([139, 175, 208, 277], .7, { air: true }), volume: .7, ...H, ref: 16 },
  'horn.cruiser': { recipe: horn([330, 392], .85), volume: .45, ...H }, 'horn.cart': { recipe: horn([587], 1.3, { vib: .3 }), volume: .35, ...H, ref: 6 }, 'horn.motorcycle': { recipe: horn([466], .95), volume: .4, ...H },
  'horn.scooter': { recipe: horn([784], 1.5, { vib: .5 }), volume: .3, ...H, ref: 5 }, 'horn.train': { recipe: horn([311, 370, 415, 494, 622], .85, { air: true }), volume: .7, ...H, ref: 60, max: 4000 },
  'siren.chirp': { recipe: (sr, v) => { const s = new Sketch(sr, .55, 'chirp' + v); chirp(s, .01, 600 + v * 30); chirp(s, .19, 600 + v * 30, .42); return s.lp(3200).room(.25, .4).done(.6, .06); }, variants: 2, volume: .3, priority: 7, limit: 2, gap: .4, ref: 11, max: 170 },
  'siren.wail': { recipe: every(5, s => { chirp(s, .02); chirp(s, .22, 620, .42); }), volume: .28, ...S }, 'siren.yelp': { recipe: every(3.4, s => { for (let i = 0; i < 3; i++) chirp(s, .02 + i * .17, 640 + i * 40, .45); }), volume: .28, ...S },
  'siren.hilo': { recipe: every(4.2, s => { for (const [t, f] of [[.02, 659.3], [.34, 523.3]] as const) { s.tone(t, f, .5, .5, { attack: .01 }); s.tone(t, f * 2, .1, .3, { attack: .01 }); } }), volume: .26, ...S }, 'siren.fire': { recipe: every(3, s => { for (let i = 0; i < 4; i++) handbell(s, .01 + i * .3, i % 2 ? .6 : .85); }), volume: .35, ...S },
  'alarm.car': { recipe: every(3.4, s => { for (let i = 0; i < 3; i++) for (const f of [415, 523]) s.tone(.02 + i * .32, f, .3, 9, { wave: 'saw', dur: .16, env: points([0, 0], [.012, 1], [.14, .9], [.16, 0]) }); }), volume: .22, loop: true, priority: 4, limit: 1, ref: 7, max: 110 },
  'truck.reverse': { recipe: sr => { const s = new Sketch(sr, 1, 'rev'); s.tone(0, 1245, .7, 9, { drive: .6, dur: .5, env: points([0, 0], [.01, 1], [.49, 1], [.5, 0]) }); return s.lp(5000).normalize(.6).out; }, volume: .3, loop: true, priority: 3, limit: 1, ref: 7, max: 70 },
};
