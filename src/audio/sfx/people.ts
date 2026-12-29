/** Human sounds. Wordless on purpose: subtitles carry the words. Even variants are lower voices, odd ones higher. */
import { Sketch, VOWELS, glide, points, voice, type Vowel } from './kit';
import type { Rng } from '../../core/rng';
import type { SoundBank } from './types';

const who = (v: number) => (v % 2 ? { size: 1.16, f: 205 + (v % 3) * 14 } : { size: 1, f: 118 + (v % 3) * 9 });
const ALL = Object.keys(VOWELS) as Vowel[];

/** Nonsense speech: syllables of vowel glides with consonant noise between them. mood bends the pitch line. */
export function babble(s: Sketch, t0: number, syll: number, v: number, o: { rate?: number; mood?: 'flat' | 'angry' | 'ask' | 'cheer'; level?: number } = {}): number {
  const w = who(v), r: Rng = s.r, mood = o.mood ?? 'flat', rate = o.rate ?? 5.2, base = w.f * (mood === 'angry' ? 1.25 : mood === 'cheer' ? 1.35 : 1); let t = t0;
  for (let i = 0; i < syll; i++) {
    const u = i / Math.max(1, syll - 1), d = (.7 + r() * .6 + (i === syll - 1 ? .5 : 0)) / rate, p = base * (mood === 'ask' ? 1 + .35 * u * u : mood === 'angry' ? 1.15 - .25 * u + .18 * (i % 2) : 1.08 - .2 * u + .06 * r()), a = r.pick(ALL), b = r.pick(ALL), k = r();
    if (k < .35) s.noise(t, .05, .12, { type: 'hp', f: 3200 + r() * 2500, t60: .05, attack: .01 }); else if (k < .7) s.noise(t + .012, .02, .25, { f: 700 + r() * 2200, q: 1.2, t60: .016 });
    voice(s, t + .025, d * .92, q => p * (1 + .05 * Math.sin(q * 30) - .1 * q / d), [[0, a, .2], [d * .22, a, 1], [d * .7, b, .8], [d * .92, b, 0]], { size: w.size, level: o.level ?? .8, rough: mood === 'angry' ? .05 : .02, breath: .05 }); t += d;
  }
  return t;
}
const say = (syll: [number, number], mood: 'flat' | 'angry' | 'ask' | 'cheer', rate = 5.2) => (sr: number, v: number) => { const s = new Sketch(sr, syll[1] / rate * 1.7 + .3, `say${mood}${v}`); babble(s, 0, syll[0] + s.r.int(syll[1] - syll[0] + 1), v, { mood, rate }); return s.hp(110).done(.7, .06); };
const shout = (dur: number, f: (b: number) => (t: number) => number, path: [number, Vowel, number][], o: { rough?: number; breath?: number; buzz?: number } = {}) => (sr: number, v: number) => { const w = who(v), s = new Sketch(sr, dur + .05, 'shout' + dur + v); voice(s, 0, dur, f(w.f), path, { size: w.size * (1 + (s.r() - .5) * .05), ...o }); return s.hp(120).room(.15, .3).done(.75, .05); };
const laugh = (sr: number, v: number) => { const w = who(v), s = new Sketch(sr, 1.25, 'laugh' + v); let t = 0; for (let i = 0; i < 5 + (v % 3); i++) { s.noise(t, .05, .14, { f: 1500, q: .7, t60: .06, attack: .01 }); voice(s, t + .035, .1, glide(w.f * (1.75 - i * .1), w.f * (1.45 - i * .09), .05), [[0, 'ah', .2], [.03, 'ah', 1 - i * .1], [.1, 'uh', 0]], { size: w.size }); t += .155 + i * .008; } return s.hp(120).done(.65, .06); };
const P = { bus: 'voice', priority: 5, limit: 3, gap: .12, spread: 1.2, ref: 5, max: 60 } as const;

const crowd = (sr: number) => { const s = new Sketch(sr, 7.5, 'crowd'); for (let i = 0; i < 26; i++) babble(s, s.r() * 5.4, 4 + s.r.int(5), i, { rate: 4.4 + s.r() * 1.4, level: .16 + s.r() * .3, mood: s.r.pick(['flat', 'flat', 'ask', 'cheer'] as const) }); s.noise(0, 7.5, .05, { f: 500, q: .5, env: () => 1, pink: true }); return s.lp(3400).room(.8, .9, 1.2).loop(.7, 1.2); };
const cheer = (n: number, d: number) => (sr: number, v: number) => { const s = new Sketch(sr, d + .6, `cheer${n}${v}`); for (let i = 0; i < n; i++) { const w = who(i), t = s.r() * d * .3, L = d * (.45 + s.r() * .5), f = w.f * (1.5 + s.r() * .5); voice(s, t, L, points([0, f * .8], [L * .25, f * 1.15], [L, f * .85]), [[0, 'oo', .1], [.12, s.r.pick(['oo', 'ah', 'eh'] as const), 1], [L * .7, 'ah', .7], [L, 'ah', 0]], { size: w.size, level: .3, rough: .04 }); } s.scatter(.1, d, n * 9, (t, _i, r) => s.noise(t, .02, .16 * r(), { f: 900 + r() * 1400, q: 1, t60: .014 })); s.noise(0, d + .5, .12, { f: 1500, q: .5, env: points([0, 0], [.3, 1], [d + .5, 0]), pink: true }); return s.room(.6, 1).done(.8, .35); };
const claps = (sr: number, v: number) => { const s = new Sketch(sr, 2.6, 'claps' + v); s.scatter(0, 2.2, 90, (t, _i, r) => s.noise(t, .025, (.2 + .5 * r()) * (1 - t / 3), { f: 800 + r() * 1700, q: 1.1, t60: .016 })); return s.room(.4, .6).done(.7, .3); };

/** Dispatch chatter: squelch, band-limited babble, roger beep. */
const dispatch = (sr: number, v: number) => { const s = new Sketch(sr, 2.6, 'dispatch' + v); const end = babble(s, .16, 6 + (v % 5), v, { rate: 6.4 }); s.lp(2700).hp(480).drive(2.4); s.noise(0, .13, .35, { f: 2000, q: .8, env: () => 1 }); s.noise(.13, end, .05, { f: 1800, q: .6, env: () => 1 }); s.noise(end + .04, .1, .4, { f: 2100, q: .8, env: () => 1 }); if (v % 2) s.tone(end + .15, 1180, .25, 9, { dur: .11, env: points([0, 0], [.01, 1], [.1, 1], [.11, 0]) }); return s.done(.5, .03); };

export const PEOPLE: SoundBank = {
  'police.radio': { recipe: dispatch, variants: 6, bus: 'voice', volume: .22, priority: 4, limit: 1, gap: 3, ref: 5, max: 45 },
  'voice.oof': { recipe: shout(.22, b => glide(b * 1.5, b * .85, .06), [[0, 'uh', .6], [.03, 'oo', 1], [.22, 'oo', 0]], { rough: .08, breath: .25 }), variants: 6, volume: .6, ...P, priority: 6 },
  'voice.yelp': { recipe: shout(.38, b => points([0, b * 1.6], [.08, b * 2.5], [.38, b * 1.7]), [[0, 'ae', .5], [.05, 'ah', 1], [.38, 'ah', 0]], { rough: .05, buzz: 3200 }), variants: 6, volume: .6, ...P, priority: 6 },
  'voice.scream': { recipe: shout(.95, b => points([0, b * 2], [.12, b * 3.1], [.6, b * 2.9], [.95, b * 2]), [[0, 'eh', .4], [.08, 'ah', 1], [.7, 'ae', .8], [.95, 'ah', 0]], { rough: .06, buzz: 4200 }), variants: 4, volume: .5, ...P, max: 90 },
  'voice.hey': { recipe: shout(.42, b => points([0, b * 1.5], [.1, b * 1.95], [.42, b * 1.3]), [[0, 'uh', .3], [.05, 'eh', 1], [.28, 'ee', .7], [.42, 'ee', 0]], { rough: .04, buzz: 3200, breath: .12 }), variants: 6, volume: .6, ...P },
  'voice.grunt': { recipe: shout(.2, b => glide(b * 1.1, b * .8, .08), [[0, 'er', .8], [.05, 'uh', 1], [.2, 'uh', 0]], { rough: .1, breath: .15 }), variants: 6, volume: .5, ...P, priority: 4 },
  'voice.gasp': { recipe: (sr, v) => { const s = new Sketch(sr, .45, 'gasp' + v); s.noise(0, .4, .8, { f: points([0, 900], [.3, 2100]), q: 1.6, env: points([0, 0], [.2, 1], [.4, 0]) }); return s.done(.5, .05); }, variants: 3, volume: .4, ...P },
  'voice.laugh': { recipe: laugh, variants: 6, volume: .5, ...P, priority: 3 },
  'voice.talk': { recipe: say([4, 8], 'flat'), variants: 6, volume: .4, ...P, priority: 3, limit: 4 },
  'voice.ask': { recipe: say([3, 6], 'ask'), variants: 6, volume: .42, ...P, priority: 3 },
  'voice.angry': { recipe: say([4, 7], 'angry', 6), variants: 6, volume: .55, ...P },
  'voice.cheer': { recipe: shout(.6, b => points([0, b * 1.5], [.15, b * 2.4], [.6, b * 1.9]), [[0, 'oo', .5], [.1, 'oo', 1], [.6, 'oo', 0]], { buzz: 3500 }), variants: 6, volume: .5, ...P },
  'crowd.murmur': { recipe: crowd, bus: 'ambience', volume: .5, loop: true, priority: 3, limit: 2, ref: 10, max: 80 },
  'crowd.cheer': { recipe: cheer(14, 2), variants: 2, bus: 'ambience', volume: .7, priority: 6, limit: 1, ref: 14, max: 250 },
  'crowd.gasp': { recipe: (sr, v) => { const s = new Sketch(sr, 1.1, 'cgasp' + v); for (let i = 0; i < 12; i++) { const w = who(i); voice(s, s.r() * .12, .7, points([0, w.f * 1.2], [.2, w.f * 1.6], [.7, w.f * 1.1]), [[0, 'oh', .2], [.15, 'oh', 1], [.7, 'uh', 0]], { size: w.size, breath: .3, level: .4 }); } return s.room(.5, .8).done(.6, .2); }, variants: 2, bus: 'ambience', volume: .6, priority: 5, limit: 1, ref: 12 },
  'crowd.applause': { recipe: claps, variants: 2, bus: 'ambience', volume: .6, priority: 5, limit: 1, ref: 12 },
};
