/** Trouble without harm: cars that give up, soda that gets out, soft landings, and the stings for "written up" and "wiped out". */
import { boing, brass, fizz, mallet, pizz, pomf, slide, timp, tuba, wah } from './instruments';
import { Sketch, glide, points } from './kit';
import type { Recipe, SoundBank } from './types';

/** Soda geyser: a cap lets go, a column of foam climbs, drops patter down, fizz lingers. No bang and nothing below 100 Hz. */
const geyser = (d: number): Recipe => (sr, v) => {
  const s = new Sketch(sr, d, `geyser${d}${v}`), up = d * .38; s.tone(0, glide(560 + v * 40, 210, .02), .55, .09, { attack: .003 }); s.noise(0, .05, .25, { f: 1600, q: .9, t60: .04 });
  s.noise(.02, d * .8, .85, { f: points([0, 700], [up, 2500], [d * .8, 1100]), q: .7, env: points([0, 0], [.09, .8], [up, 1], [d * .8, 0]) }); s.noise(.03, d * .7, .35, { type: 'lp', f: 520, env: points([0, 0], [.12, 1], [d * .7, 0]), pink: true });
  s.tone(.02, points([0, 240], [up, 520], [d * .6, 300]), .1, 9, { dur: d * .6, env: points([0, 0], [.1, 1], [d * .6, 0]) }); fizz(s, .15, d * .75, Math.round(d * 38), .2); s.scatter(up, d * .5, Math.round(d * 26), (t, _i, r) => s.noise(t, .02, .3 * r(), { f: 1100 + r() * 1700, q: 1.4, t60: .016 })); s.noise(.1, d - .12, .12, { type: 'hp', f: 5200, env: points([0, 0], [.2, 1], [d - .12, 0]), grit: .4 }); return s.hp(100).done(.85, d * .15);
};
const steam: Recipe = (sr, v) => { const s = new Sketch(sr, 3.2, 'steam' + v), e = points([0, 0], [.05, 1], [.9, .75], [3.1, 0]); s.noise(0, 3.1, .8, { type: 'hp', f: glide(1300, 2300, .5), env: e }); s.noise(0, 3.1, .3, { f: 850, q: .7, env: t => e(t) * (.8 + .2 * Math.sin(t * 47)), pink: true }); s.tone(.25, points([0, 1500], [.8, 2150 + v * 90], [2.6, 1750]), .07, 9, { dur: 2.6, env: points([0, 0], [.7, 1], [2.6, 0]) }); return s.done(.7, .5); };
/** Bonnet flips up, engine coughs twice and sighs. */
const breakdown: Recipe = (sr, v) => {
  const s = new Sketch(sr, 2.3, 'breakdown' + v); s.modes(0, [{ f: 210, a: .7, d: .12 }, { f: 520, a: .5, d: .16 }, { f: 1180, a: .25, d: .1 }], .8, { jitter: .05 }); boing(s, .05, 150 + v * 14, .4, .6);
  for (const [t, a] of [[.34, .7], [.62, .5], [.98, .35]] as const) { s.tone(t, glide(118, 62, .05), a, 9, { wave: 'saw', dur: .15, env: points([0, 0], [.02, 1], [.15, 0]) }); s.noise(t, .15, a * .7, { type: 'lp', f: 800, env: points([0, 0], [.02, 1], [.15, 0]) }); }
  s.noise(.2, 2, .3, { type: 'hp', f: 1900, env: points([0, 0], [.3, 1], [2, 0]) }); s.tone(1.2, glide(170, 60, .4), .16, 9, { wave: 'tri', dur: 1, env: points([0, 0], [.1, 1], [1, 0]) }); return s.lp(6500).room(.2, .4).done(.8, .3);
};
/** The horn holds on, sags, and gives a last meep. */
const stuck: Recipe = (sr, v) => { const s = new Sketch(sr, 4.3, 'stuck' + v), f = [349, 330, 392][v % 3]; for (const k of [1, 1.26]) s.tone(0, points([0, f * k], [2, f * k], [3.1, f * k * .72], [3.3, f * k * .7]), .35, 9, { wave: 'saw', dur: 3.3, env: t => Math.min(1, t * 60) * (t < 2 ? 1 : .75 + .25 * Math.sin(t * 60)) * Math.max(0, 1 - Math.max(0, t - 2.1) / 1.2) }); for (const k of [1, 1.26]) s.tone(3.75, points([0, f * k * .8], [.2, f * k * .9]), .25, 9, { wave: 'saw', dur: .2, env: points([0, 0], [.01, 1], [.16, .8], [.2, 0]) }); return s.peak(1700, 1, 5).lp(3600).done(.65, .05); };
/** A wheel leaves, hops, then settles like a coin: the gaps between taps shrink. */
const wheel: Recipe = (sr, v) => {
  const s = new Sketch(sr, 3.3, 'wheel' + v), tap = (t: number, a: number) => { s.tone(t, glide(170, 105, .02), a, .09, { attack: .002 }); s.noise(t, .05, a * .5, { type: 'lp', f: 900, t60: .04 }); s.modes(t, [{ f: 640 + v * 60, a: .12, d: .16 }, { f: 1430, a: .06, d: .1 }], a); };
  s.noise(0, 1.7, .22, { type: 'lp', f: t => 300 + 120 * Math.sin(t * 21), env: points([0, 0], [.1, 1], [1.7, .3]), pink: true }); for (const t of [.02, .34, .6, .84]) tap(t, .6); let t = 1.1, gap = .22; while (t < 3.05 && gap > .022) { tap(t, .25 + gap * 1.4); t += gap; gap *= .87; } tap(Math.min(t + .03, 3.1), .35); return s.room(.2, .35).done(.7, .08);
};
const cough: Recipe = (sr, v) => { const s = new Sketch(sr, .3, 'cough' + v); s.tone(0, glide(150, 82, .03), .7, .1, { attack: .006 }); s.noise(0, .22, .7, { type: 'lp', f: glide(1300, 350, .05), env: points([0, 0], [.012, 1], [.22, 0]) }); return s.room(.2, .3).done(.6, .05); };
/** Tyre going flat, with lips. */
const flat: Recipe = (sr, v) => { const s = new Sketch(sr, 1.3, 'flat' + v); s.noise(0, 1.25, .8, { f: points([0, 1500], [.3, 900], [1.25, 480]), q: .9, env: t => Math.min(1, t * 40) * Math.pow(1 - t / 1.25, .7) * (.45 + .55 * Math.max(0, Math.sin(t * 6.2832 * (34 - 14 * t)))) }); s.noise(0, .5, .3, { type: 'hp', f: 2600, env: points([0, 0], [.02, 1], [.5, 0]) }); s.tone(0, glide(300, 150, .03), .35, .07, { attack: .003 }); return s.done(.7, .1); };

const pen = (s: Sketch, t: number, n: number, a = .3) => { for (let i = 0; i < n; i++) s.noise(t + i * .075, .06, a * (.7 + .3 * s.r()), { f: 2600 + s.r() * 1700, q: 1.3, env: points([0, 0], [.02, 1], [.06, 0]), grit: .25 }); };
const stamp = (s: Sketch, t: number, a = .8) => { pomf(s, t, a, 96); s.modes(t, [{ f: 240, a: .5, d: .07 }, { f: 610, a: .3, d: .05 }], a); };
/** "Written up": pen, stamp, a shrug from the tuba. */
const writtenUp: Recipe = sr => { const s = new Sketch(sr, 3, 'writtenup'); pen(s, 0, 5); pen(s, .48, 3); stamp(s, .86); mallet(s, .9, 86, .3, .5); [[1.2, 50], [1.4, 57], [1.6, 54], [1.8, 57]].forEach(([t, m]) => pizz(s, t, m, .55)); tuba(s, 2, 45, .16); tuba(s, 2.24, 38, .4, .6); pizz(s, 2.24, 62, .4); return s.room(.35, .6).done(.75, .3); };
/** "Wiped out": down the slide, onto a spring, into the cushions, little birds. */
const wipedOut: Recipe = sr => { const s = new Sketch(sr, 3.6, 'wipedout'); slide(s, 0, .85, t => 1650 * Math.pow(.24, t / .85), .4); boing(s, .86, 165, .5, .6); pomf(s, 1.18, .8); tuba(s, 1.5, 45, .18); tuba(s, 1.74, 41, .18); tuba(s, 1.98, 38, .45, .6); for (const [t, f] of [[2.35, 3300], [2.6, 3900], [2.85, 3500]] as const) for (const k of [0, .07]) s.tone(t + k, glide(f * 1.12, f, .015), .13, 9, { dur: .05, env: points([0, 0], [.01, 1], [.05, 0]) }); return s.room(.35, .7).done(.75, .3); };
const notThisTime: Recipe = sr => { const s = new Sketch(sr, 2.9, 'notthistime'); wah(s, 0, 58, .34); wah(s, .42, 57, .34); wah(s, .84, 56, .34); wah(s, 1.26, 55, 1.1, { bend: -.6, wobble: .02 }); [[0, 46], [.42, 45], [.84, 44], [1.26, 43]].forEach(([t, m]) => pizz(s, t, m, .5)); return s.room(.3, .6).done(.7, .3); };
/** One more clipboard: clip, pen ticks, two plucks that climb with the count. */
const clipboard = (n: number): Recipe => sr => { const s = new Sketch(sr, 1.1, 'clip' + n); s.modes(0, [{ f: 330, a: .7, d: .08 }, { f: 780, a: .5, d: .06 }, { f: 1650, a: .3, d: .04 }], .8, { jitter: .02 }); s.noise(0, .015, .4, { f: 2600, q: 1.2, t60: .012 }); for (let i = 0; i < n; i++) s.noise(.14 + i * .055, .025, .3, { f: 3000, q: 1.4, t60: .02 }); const t = .18 + n * .055; pizz(s, t, 55 + n, .6); pizz(s, t + .13, 58 + n * 2, .6); if (n > 3) pizz(s, t + .26, 61 + n * 2, .5); return s.room(.3, .5).done(.6, .2); };
const wellDone: Recipe = sr => { const s = new Sketch(sr, 4.2, 'passed'); timp(s, .1, 38, .6); brass(s, .1, [50, 57, 62, 66], .32); brass(s, .46, [52, 59, 64, 67], .2); timp(s, .7, 45, .6); brass(s, .7, [54, 62, 66, 69], .3); timp(s, 1.06, 38, .8); brass(s, 1.06, [38, 50, 57, 62, 66, 69, 74], 2.1, .17); [74, 78, 81, 86, 90].forEach((m, i) => mallet(s, 1.06 + i * .09, m, .5, 1.4)); return s.lp(6500).room(.6, 1.4, 1.3).done(.85, .5); };

const M = { bus: 'music', priority: 10, limit: 1, gap: .025 } as const, U = { bus: 'ui', priority: 8, limit: 1, gap: .025 } as const;
export const COMIC: SoundBank = {
  'soda.geyser': { recipe: geyser(3), variants: 2, volume: .55, priority: 9, limit: 2, gap: .15, spread: 1, ref: 14, max: 260, wet: .4 }, 'soda.burst': { recipe: geyser(1.3), variants: 3, volume: .45, priority: 8, limit: 2, gap: .1, spread: 1.5, ref: 9, max: 160, wet: .35 },
  'steam.hiss': { recipe: steam, variants: 2, volume: .6, priority: 7, limit: 2, spread: 1, ref: 9, max: 140 }, 'car.breakdown': { recipe: breakdown, variants: 3, volume: .75, priority: 9, limit: 2, spread: 1, ref: 10, max: 180, wet: .35 }, 'horn.stuck': { recipe: stuck, variants: 3, volume: .3, priority: 7, limit: 1, ref: 8, max: 160 }, 'wheel.roll': { recipe: wheel, variants: 2, volume: .5, priority: 7, limit: 2, spread: 1.5, ref: 7, max: 90 },
  'car.backfire': { recipe: cough, variants: 3, volume: .4, priority: 4, limit: 2, gap: .15, spread: 3, ref: 6, max: 70 }, 'tyre.burst': { recipe: flat, variants: 2, volume: .55, priority: 7, limit: 2, ref: 7 },
  'sting.busted': { recipe: writtenUp, volume: .8, ...M }, 'sting.wasted': { recipe: wipedOut, volume: .62, ...M }, 'sting.failed': { recipe: notThisTime, volume: .7, ...M }, 'sting.passed': { recipe: wellDone, volume: .8, ...M },
  'star.1': { recipe: clipboard(1), volume: .5, ...U }, 'star.2': { recipe: clipboard(2), volume: .52, ...U }, 'star.3': { recipe: clipboard(3), volume: .54, ...U }, 'star.4': { recipe: clipboard(4), volume: .56, ...U }, 'star.5': { recipe: clipboard(5), volume: .58, ...U },
  'ticket.write': { recipe: (sr, v) => { const s = new Sketch(sr, 1.3, 'ticket' + v); pen(s, 0, 6 + v, .5); pen(s, .7, 3, .5); s.noise(1, .22, .5, { f: points([0, 1800], [.22, 4200]), q: .8, grit: .3, env: points([0, 0], [.04, 1], [.22, 0]) }); return s.done(.5, .06); }, variants: 2, volume: .4, bus: 'ui', priority: 6, limit: 1 }, 'ticket.stamp': { recipe: sr => { const s = new Sketch(sr, .4, 'stamp'); stamp(s, .02, 1); return s.done(.7, .06); }, volume: .5, bus: 'ui', priority: 6, limit: 1 },
};
