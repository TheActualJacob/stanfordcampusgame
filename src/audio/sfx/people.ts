/** Human sounds. Wordless on purpose: subtitles carry the words. Even variants are lower voices, odd ones higher. */
import { Sketch, VOWELS, glide, points, voice, type Vowel } from './kit';
import type { Rng } from '../../core/rng';
import type { SoundBank } from './types';

const who = (v: number) => (v % 2 ? { size: 1.16, f: 205 + (v % 3) * 14 } : { size: 1, f: 118 + (v % 3) * 9 });
export type Mood = 'flat' | 'grumble' | 'ask' | 'cheer';
const LOW: Vowel[] = ['uh', 'er', 'oh', 'oo'];
const ALL = Object.keys(VOWELS) as Vowel[];

/** Nonsense speech: syllables of vowel glides with consonant noise between them. mood bends the pitch line. */
export function babble(s: Sketch, t0: number, syll: number, v: number, o: { rate?: number; mood?: Mood; level?: number } = {}): number {
  const w = who(v), r: Rng = s.r, mood = o.mood ?? 'flat', rate = o.rate ?? 5.2, base = w.f * (mood === 'grumble' ? .88 : mood === 'cheer' ? 1.35 : 1); let t = t0;
  for (let i = 0; i < syll; i++) {
    const u = i / Math.max(1, syll - 1), d = (.7 + r() * .6 + (i === syll - 1 ? .5 : 0)) / rate, p = base * (mood === 'ask' ? 1 + .35 * u * u : mood === 'grumble' ? 1.12 - .24 * u + .1 * (i % 2) : 1.08 - .2 * u + .06 * r()), set = mood === 'grumble' ? LOW : ALL, a = r.pick(set), b = r.pick(set), k = r();
    if (k < .35) s.noise(t, .05, .12, { type: 'hp', f: 3200 + r() * 2500, t60: .05, attack: .01 }); else if (k < .7) s.noise(t + .012, .02, .25, { f: 700 + r() * 2200, q: 1.2, t60: .016 });
    voice(s, t + .025, d * .92, q => p * (1 + .05 * Math.sin(q * 30) - .1 * q / d), [[0, a, .2], [d * .22, a, 1], [d * .7, b, .8], [d * .92, b, 0]], { size: w.size, level: o.level ?? .8, rough: .02, breath: .05 }); t += d;
  }
  return t;
}
const say = (syll: [number, number], mood: Mood, rate = 5.2) => (sr: number, v: number) => { const s = new Sketch(sr, syll[1] / rate * 1.7 + .3, `say${mood}${v}`); babble(s, 0, syll[0] + s.r.int(syll[1] - syll[0] + 1), v, { mood, rate }); return s.hp(110).done(.7, .06); };
const shout = (dur: number, f: (b: number) => (t: number) => number, path: [number, Vowel, number][], o: { rough?: number; breath?: number; buzz?: number } = {}) => (sr: number, v: number) => { const w = who(v), s = new Sketch(sr, dur + .05, 'shout' + dur + v); voice(s, 0, dur, f(w.f), path, { size: w.size * (1 + (s.r() - .5) * .05), ...o }); return s.hp(120).room(.15, .3).done(.75, .05); };
/** A run of ha-ha on one voice; returns when it stops. */
export function giggle(s: Sketch, t: number, v: number, level: number, n: number, up = 1): number { const w = who(v); for (let i = 0; i < n; i++) { s.noise(t, .05, .14 * level, { f: 1500, q: .7, t60: .06, attack: .01 }); voice(s, t + .035, .1, glide(w.f * up * (1.75 - i * .1), w.f * up * (1.45 - i * .09), .05), [[0, 'ah', .2], [.03, 'ah', 1 - i * .08], [.1, 'uh', 0]], { size: w.size, level }); t += .155 + i * .008; } return t; }
const laugh = (up: number, n: number) => (sr: number, v: number) => { const s = new Sketch(sr, .2 + (n + 2) * .19, 'laugh' + up + v); giggle(s, 0, v, 1, n + (v % 3), up); return s.hp(120).done(.65, .06); };
const P = { bus: 'voice', priority: 5, limit: 3, gap: .12, spread: 1.2, ref: 5, max: 60 } as const;

const crowd = (sr: number) => { const s = new Sketch(sr, 7.5, 'crowd'); for (let i = 0; i < 26; i++) babble(s, s.r() * 5.4, 4 + s.r.int(5), i, { rate: 4.4 + s.r() * 1.4, level: .16 + s.r() * .3, mood: s.r.pick(['flat', 'flat', 'ask', 'cheer'] as const) }); s.noise(0, 7.5, .05, { f: 500, q: .5, env: () => 1, pink: true }); return s.lp(3400).room(.8, .9, 1.2).loop(.7, 1.2); };
export const cheer = (n: number, d: number) => (sr: number, v: number) => { const s = new Sketch(sr, d + .6, `cheer${n}${v}`); for (let i = 0; i < n; i++) { const w = who(i), t = s.r() * d * .3, L = d * (.45 + s.r() * .5), f = w.f * (1.5 + s.r() * .5); voice(s, t, L, points([0, f * .8], [L * .25, f * 1.15], [L, f * .85]), [[0, 'oo', .1], [.12, s.r.pick(['oo', 'ah', 'eh'] as const), 1], [L * .7, 'ah', .7], [L, 'ah', 0]], { size: w.size, level: .3, rough: .04 }); } s.scatter(.1, d, n * 9, (t, _i, r) => s.noise(t, .02, .16 * r(), { f: 900 + r() * 1400, q: 1, t60: .014 })); s.noise(0, d + .5, .12, { f: 1500, q: .5, env: points([0, 0], [.3, 1], [d + .5, 0]), pink: true }); return s.room(.6, 1).done(.8, .35); };
export const applause = (sr: number, v: number) => { const s = new Sketch(sr, 2.6, 'claps' + v); s.scatter(0, 2.2, 90, (t, _i, r) => s.noise(t, .025, (.2 + .5 * r()) * (1 - t / 3), { f: 800 + r() * 1700, q: 1.1, t60: .016 })); return s.room(.4, .6).done(.7, .3); };

/** Campus safety on the radio: a click, a tired voice in no hurry, a soft beep. */
const dispatch = (sr: number, v: number) => { const s = new Sketch(sr, 2.6, 'dispatch' + v); const end = babble(s, .12, 4 + (v % 3), v, { rate: 4.6, mood: v % 2 ? 'grumble' : 'flat' }); s.lp(2600).hp(420).drive(1.4); s.noise(0, .05, .2, { f: 1700, q: .8, env: points([0, 0], [.01, 1], [.05, 0]) }); s.noise(.1, end, .025, { f: 1600, q: .6, env: () => 1 }); if (v % 2) s.tone(end + .1, 880, .2, 9, { dur: .11, env: points([0, 0], [.01, 1], [.1, 1], [.11, 0]) }); return s.done(.5, .03); };

/** Megaphone: click, two-note chime, "excuse me" in no known language, click. */
const megaphone = (sr: number, v: number) => { const s = new Sketch(sr, 2.5, 'mega' + v); s.noise(0, .02, .3, { f: 1500, q: 1, t60: .015 }); for (const [t, f] of [[.06, 659.3], [.3, 523.3]] as const) s.tone(t, f, .4, .5, { attack: .008 }); const end = babble(s, .75, 4 + (v % 2), v, { rate: 4.4, mood: v % 2 ? 'ask' : 'flat', level: .9 }); s.noise(Math.min(end + .05, 2.4), .02, .25, { f: 1500, q: 1, t60: .015 }); return s.hp(420).lp(2700).drive(1.5).room(.45, .7, 1.4).done(.6, .15); };

export const PEOPLE: SoundBank = {
  'safety.radio': { recipe: dispatch, variants: 3, bus: 'voice', volume: .26, priority: 4, limit: 1, gap: 3, ref: 5, max: 45 },
  'safety.megaphone': { recipe: megaphone, variants: 4, bus: 'voice', volume: .4, priority: 6, limit: 1, gap: 3, ref: 11, max: 150, wet: .5 },
  'voice.oof': { recipe: shout(.19, b => points([0, b * 1.25], [.07, b * 1.8], [.19, b * 1.55]), [[0, 'uh', .5], [.04, 'oo', 1], [.19, 'oo', 0]], { rough: .02, breath: .12 }), variants: 4, volume: .5, ...P, priority: 6 },
  'voice.yelp': { recipe: shout(.3, b => points([0, b * 1.5], [.07, b * 2.25], [.3, b * 1.75]), [[0, 'oo', .4], [.05, 'ah', 1], [.3, 'ah', 0]], { rough: .02, buzz: 2500 }), variants: 6, volume: .5, ...P, priority: 6 },
  'voice.whoa': { recipe: shout(.75, b => points([0, b * 1.3], [.16, b * 2], [.4, b * 1.55], [.55, b * 1.75], [.75, b * 1.3]), [[0, 'oo', .5], [.1, 'oh', 1], [.3, 'ah', .8], [.5, 'oh', .9], [.75, 'oh', 0]], { rough: .015, buzz: 2500 }), variants: 6, volume: .5, ...P, priority: 6 },
  'voice.hey': { recipe: shout(.42, b => points([0, b * 1.5], [.1, b * 1.95], [.42, b * 1.3]), [[0, 'uh', .3], [.05, 'eh', 1], [.28, 'ee', .7], [.42, 'ee', 0]], { rough: .04, buzz: 3200, breath: .12 }), variants: 6, volume: .5, ...P },
  'voice.grunt': { recipe: shout(.2, b => points([0, b * .95], [.08, b * 1.15], [.2, b * .9]), [[0, 'er', .6], [.05, 'er', 1], [.2, 'oo', 0]], { rough: .02, breath: .1, buzz: 1400 }), variants: 4, volume: .4, ...P, priority: 4 },
  'voice.gasp': { recipe: (sr, v) => { const s = new Sketch(sr, .45, 'gasp' + v); s.noise(0, .4, .8, { f: points([0, 900], [.3, 2100]), q: 1.6, env: points([0, 0], [.2, 1], [.4, 0]) }); return s.done(.5, .05); }, variants: 3, volume: .4, ...P },
  'voice.laugh': { recipe: laugh(1, 5), variants: 5, volume: .5, ...P, priority: 3 }, 'voice.giggle': { recipe: laugh(1.4, 4), variants: 4, volume: .42, ...P, priority: 3 }, 'voice.sigh': { recipe: (sr, v) => { const w = who(v), s = new Sketch(sr, .95, 'sigh' + v); s.noise(0, .85, .5, { f: points([0, 1500], [.2, 1900], [.85, 700]), q: .9, env: points([0, 0], [.2, 1], [.85, 0]) }); voice(s, .18, .6, glide(w.f * 1.25, w.f * .8, .3), [[0, 'ah', 0], [.1, 'ah', .6], [.6, 'uh', 0]], { size: w.size, breath: .3, level: .6 }); return s.done(.5, .08); }, variants: 4, volume: .4, ...P },
  'voice.talk': { recipe: say([4, 7], 'flat'), variants: 5, volume: .4, ...P, priority: 3, limit: 4 },
  'voice.ask': { recipe: say([3, 5], 'ask'), variants: 4, volume: .42, ...P, priority: 3 },
  'voice.grumble': { recipe: say([4, 7], 'grumble', 5.6), variants: 6, volume: .5, ...P },
  'voice.cheer': { recipe: shout(.6, b => points([0, b * 1.5], [.15, b * 2.4], [.6, b * 1.9]), [[0, 'oo', .5], [.1, 'oo', 1], [.6, 'oo', 0]], { buzz: 3500 }), variants: 6, volume: .4, ...P },
  'crowd.murmur': { recipe: crowd, bus: 'ambience', volume: .5, loop: true, priority: 3, limit: 2, ref: 10, max: 80 },
  'crowd.cheer': { recipe: cheer(14, 2), variants: 2, bus: 'ambience', volume: .7, priority: 6, limit: 1, ref: 14, max: 250 },
  'crowd.gasp': { recipe: (sr, v) => { const s = new Sketch(sr, 1.1, 'cgasp' + v); for (let i = 0; i < 12; i++) { const w = who(i); voice(s, s.r() * .12, .8, points([0, w.f * 1.2], [.2, w.f * 1.6], [.8, w.f * 1.05]), [[0, 'oo', .2], [.15, 'oo', 1], [.8, 'oh', 0]], { size: w.size, breath: .3, level: .4 }); } return s.room(.5, .8).done(.6, .2); }, variants: 2, bus: 'ambience', volume: .6, priority: 5, limit: 1, ref: 12 },
};
