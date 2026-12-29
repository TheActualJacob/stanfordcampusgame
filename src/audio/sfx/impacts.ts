/** Crashes, body hits, glass, tyres, doors and other vehicle-side one-shots. */
import { Sketch, glide, points } from './kit';
import type { SoundBank } from './types';

const crash = (size: number) => (sr: number, v: number) => {
  const d = .5 + size * 1.5, s = new Sketch(sr, d, `crash${size}:${v}`), r = s.r;
  s.tone(0, glide(110 + 60 * r(), 38, .04), .9 * (.4 + size), .16 + size * .3, { drive: 2 }); // chassis thump
  s.noise(0, .09, 1, { type: 'lp', f: glide(5200, 500, .03), q: .7, t60: .08 }); // initial crack
  s.body(0, 10 + Math.round(size * 12), 140, 3200, .9, .18 + size * .45, { slope: .35, damp: .55 }); // panel ring
  s.noise(.01, .2 + size * .5, .5, { type: 'bp', f: glide(1900, 420, .12), q: .6, t60: .22 + size * .5, grit: .16 }); // crumple
  if (size > .3) s.scatter(.05, d * .6, Math.round(size * 26), (t, _i, q) => s.body(t, 3, 900, 6500, .12 * q() * size, .05 + q() * .14), 1.7); // debris
  if (size > .6) s.tone(.06, glide(70, 30, .2), .7, .7, { drive: 1.5 });
  return s.drive(1.5).room(.35, .5 + size * .6).done(.95, .08);
};
const scrape = (sr: number) => { const s = new Sketch(sr, 1.9, 'scrape'); s.noise(0, 1.9, .5, { f: t => 1500 + 350 * Math.sin(t * 9) + 200 * Math.sin(t * 23), q: 1.6, env: t => .7 + .3 * Math.sin(t * 31), grit: .3 }); s.noise(0, 1.9, .35, { f: 3300, q: 3, env: () => 1, grit: .12 }); for (const f of [610, 947, 1523, 2210]) s.tone(0, t => f * (1 + .012 * Math.sin(t * 17 + f)), .05, 99, { wave: 'saw', dur: 1.9, env: t => .6 + .4 * Math.sin(t * 40 + f) }); return s.drive(1.4).loop(.7, .3); };
const glass = (n: number, d: number) => (sr: number, v: number) => { const s = new Sketch(sr, d, `glass${n}:${v}`); s.noise(0, .05, .9, { type: 'hp', f: 2500, t60: .04 }); s.body(0, 14, 1800, 9500, .7, .14, { slope: .15, damp: .3 }); s.scatter(.015, d * .75, n, (t, _i, r) => s.body(t, 2, 2400 + r() * 2500, 10500, .32 * (1 - t / d) * r(), .04 + r() * .13, { slope: .1, damp: .2 }), 1.9); return s.room(.25, .45).done(.8, .06); };
const thud = (f: number, d: number, bright: number) => (sr: number, v: number) => { const s = new Sketch(sr, d + .1, `thud${f}:${v}`); s.tone(0, glide(f * 1.9, f, .02), .9, d, { drive: .8 }); s.noise(0, d, .55, { type: 'lp', f: glide(900 + bright * 4000, 250, .025), t60: d * .6 }); s.body(0, 5, f * 2.2, f * 9, .35, d * .7); return s.done(.9, .04); };
const door = (open: boolean, heavy: number) => (sr: number, v: number) => {
  const s = new Sketch(sr, .55, `door${open}${heavy}:${v}`);
  if (open) { s.noise(0, .012, .7, { f: 2600, q: 1.5, t60: .01 }); s.body(0, 5, 700, 3800, .5, .05); s.noise(.045, .014, .5, { f: 1700, q: 1.2, t60: .014 }); s.body(.045, 4, 320, 1900, .5, .07); s.noise(.09, .28, .1, { f: glide(700, 1300, .1), q: 1, env: points([0, 0], [.1, 1], [.28, 0]) }); }
  else { s.noise(0, .07, .12, { f: 900, q: .8, env: points([0, 0], [.06, 1], [.07, 0]) }); const t = .06; s.tone(t, glide(170 / heavy, 62 / heavy, .018), 1, .16 * heavy, { drive: 1 }); s.noise(t, .1, .55, { type: 'lp', f: glide(3200, 400, .015), t60: .07 }); s.body(t, 7, 230 / heavy, 2100, .5, .09); s.noise(t + .028, .01, .35, { f: 2900, q: 1.4, t60: .01 }); s.body(t + .028, 3, 1100, 3900, .2, .04); }
  return s.room(.18, .25).done(.85, .05);
};
const starter = (sr: number, v: number) => { const s = new Sketch(sr, 1.15, 'starter' + v), rate = 9.5 + v * .8, d = .62 + v * .05; s.tone(0, t => 118 * (1 + .1 * Math.sin(t * rate * 6.283)), .4, 9, { wave: 'saw', dur: d, env: t => (.55 + .45 * Math.sin(t * rate * 6.283)) * Math.min(1, t * 40) }); s.noise(0, d, .35, { f: t => 900 + 260 * Math.sin(t * rate * 6.283), q: 1.4, env: t => (.5 + .5 * Math.sin(t * rate * 6.283)) * Math.min(1, t * 40) }); s.noise(d - .05, .6, .7, { type: 'lp', f: glide(1900, 260, .16), env: points([0, 0], [.06, 1], [.25, .45], [.6, 0]) }); s.tone(d - .05, points([0, 40], [.09, 96], [.6, 42]), .8, 9, { wave: 'saw', dur: .6, drive: 1.5, env: points([0, 0], [.07, .9], [.25, .5], [.6, 0]) }); return s.lp(3200).done(.75, .08); };
const evStart = (sr: number) => { const s = new Sketch(sr, 1.1, 'ev'); [523.25, 783.99, 1174.66].forEach((f, i) => { s.tone(i * .09, f, .3, .8, { attack: .02 }); s.tone(i * .09, f * 2, .06, .4, { attack: .02 }); }); s.tone(0, glide(90, 180, .2), .16, 1, { attack: .1 }); return s.room(.3, .6).done(.5, .2); };
const engineOff = (sr: number) => { const s = new Sketch(sr, .7, 'off'); s.tone(0, glide(58, 18, .22), .8, .5, { wave: 'saw', drive: 1 }); s.noise(0, .5, .3, { type: 'lp', f: glide(700, 120, .15), t60: .4 }); s.body(.32, 4, 240, 1300, .2, .06); return s.lp(1100).done(.6, .1); };
const boom = (big: boolean) => (sr: number, v: number) => { const d = big ? 3.4 : 1.8, s = new Sketch(sr, d, `boom${big}${v}`); s.tone(0, glide(130, 27, .11), 1, big ? 1.7 : .8, { drive: 2.5 }); s.noise(0, d, 1, { type: 'lp', f: glide(7000, 130, big ? .2 : .1), q: .6, t60: d * .75 }); s.noise(.02, d * .6, .5, { f: glide(900, 180, .3), q: .7, t60: d * .5, grit: .1 }); if (big) s.scatter(.2, 2, 34, (t, _i, r) => s.body(t, 3, 500, 5200, .1 * r(), .06 + .1 * r()), 1.4); return s.drive(1.8).room(.5, big ? 1.5 : .8).done(.97, .3); };
const pop = (sr: number, v: number) => { const s = new Sketch(sr, .4, 'backfire' + v); s.tone(0, glide(260, 60, .012), 1, .09, { drive: 3 }); s.noise(0, .3, .9, { type: 'lp', f: glide(4800, 300, .02), t60: .12 }); return s.drive(2).room(.4, .4).done(.9, .05); };

export const IMPACTS: SoundBank = {
  'crash.small': { recipe: crash(.15), variants: 4, volume: .55, priority: 6, limit: 4, gap: .05, spread: 1.5, ref: 7, wet: .3 },
  'crash.medium': { recipe: crash(.5), variants: 4, volume: .8, priority: 7, limit: 3, gap: .07, spread: 1.2, ref: 10, wet: .4 },
  'crash.big': { recipe: crash(1), variants: 3, volume: 1, priority: 9, limit: 2, gap: .12, spread: 1, ref: 16, max: 400, wet: .5 },
  'crash.scrape': { recipe: scrape, loop: true, volume: .4, priority: 4, limit: 2, ref: 6 },
  'glass.break': { recipe: glass(26, 1.1), variants: 3, volume: .6, priority: 6, limit: 2, gap: .08, spread: 1.5, ref: 7 },
  'glass.crack': { recipe: glass(6, .45), variants: 3, volume: .45, priority: 5, limit: 2, spread: 2, ref: 5 },
  'glass.bottle': { recipe: glass(14, .7), variants: 2, volume: .5, priority: 5, limit: 2, spread: 2, ref: 5 },
  'hit.body': { recipe: thud(74, .2, .25), variants: 4, volume: .75, priority: 6, limit: 3, gap: .06, spread: 2, ref: 6 },
  'hit.punch': { recipe: thud(105, .13, .7), variants: 4, volume: .7, priority: 6, limit: 3, spread: 2, ref: 5 },
  'hit.kick': { recipe: thud(82, .16, .5), variants: 3, volume: .75, priority: 6, limit: 3, spread: 2, ref: 5 },
  'hit.soft': { recipe: thud(120, .1, .1), variants: 3, volume: .5, priority: 4, limit: 3, spread: 2, ref: 5 },
  'hit.wood': { recipe: (sr, v) => { const s = new Sketch(sr, .45, 'wood' + v); s.modes(0, [{ f: 190, a: .8, d: .16 }, { f: 405, a: .7, d: .12 }, { f: 760, a: .5, d: .08 }, { f: 1380, a: .3, d: .05 }], 1, { jitter: .08 }); s.noise(0, .03, .6, { type: 'lp', f: 2600, t60: .025 }); return s.room(.2, .3).done(.85, .04); }, variants: 3, volume: .6, priority: 5, limit: 3, spread: 2, ref: 6 },
  'hit.metal': { recipe: (sr, v) => { const s = new Sketch(sr, 1.1, 'metal' + v); s.body(0, 14, 260, 6200, 1, .7, { slope: .25, damp: .45 }); s.noise(0, .02, .6, { type: 'hp', f: 1500, t60: .015 }); s.tone(0, glide(170, 80, .02), .5, .12); return s.room(.2, .4).done(.8, .1); }, variants: 3, volume: .55, priority: 5, limit: 3, spread: 2.5, ref: 7 },
  'hit.sign': { recipe: (sr, v) => { const s = new Sketch(sr, .9, 'sign' + v); s.body(0, 10, 420, 4800, 1, .4); s.tone(0, t => 96 * (1 + .3 * Math.sin(t * 60)), .3, .4); return s.done(.75, .1); }, variants: 2, volume: .5, priority: 5, limit: 2, spread: 2, ref: 7 },
  'hit.plastic': { recipe: (sr, v) => { const s = new Sketch(sr, .4, 'bin' + v); s.modes(0, [{ f: 130, a: 1, d: .16 }, { f: 270, a: .6, d: .1 }, { f: 520, a: .3, d: .06 }], 1, { jitter: .1 }); s.noise(0, .1, .6, { f: 1100, q: .7, t60: .07 }); s.scatter(.06, .25, 6, (t, _i, r) => s.noise(t, .02, .2 * r(), { f: 800 + r() * 1800, q: 2, t60: .02 })); return s.done(.8, .05); }, variants: 3, volume: .55, priority: 4, limit: 3, spread: 2, ref: 6 },
  'hit.foliage': { recipe: (sr, v) => { const s = new Sketch(sr, .6, 'leaf' + v); s.noise(0, .6, .6, { type: 'hp', f: 1800, env: points([0, 0], [.03, 1], [.2, .4], [.6, 0]), grit: .25 }); s.scatter(0, .3, 12, (t, _i, r) => s.noise(t, .012, .5 * r(), { f: 1500 + 3000 * r(), q: 2, t60: .01 })); return s.done(.6, .1); }, variants: 3, volume: .45, priority: 3, limit: 3, spread: 2, ref: 5 },
  'hit.hydrant': { recipe: (sr, v) => { const s = new Sketch(sr, 2.6, 'hydrant' + v); s.body(0, 9, 180, 2600, 1, .5); s.noise(.04, 2.5, .6, { type: 'hp', f: 700, env: points([0, 0], [.1, 1], [1.6, .7], [2.5, 0]) }); s.noise(.04, 2.5, .4, { type: 'lp', f: 420, env: points([0, 0], [.1, 1], [2.5, 0]) }); return s.done(.8, .3); }, volume: .7, priority: 6, limit: 1, ref: 9 },
  'explosion': { recipe: boom(true), variants: 2, volume: 1, priority: 10, limit: 2, gap: .15, spread: 1, ref: 28, max: 700, wet: .6 },
  'explosion.small': { recipe: boom(false), variants: 2, volume: .85, priority: 8, limit: 2, gap: .1, spread: 1.5, ref: 14, max: 400, wet: .5 },
  'car.door.open': { recipe: door(true, 1), variants: 2, volume: .5, priority: 5, limit: 3, spread: 1, ref: 4 },
  'car.door.close': { recipe: door(false, 1), variants: 3, volume: .65, priority: 5, limit: 3, spread: 1.5, ref: 5 },
  'truck.door.close': { recipe: door(false, 1.35), variants: 2, volume: .7, priority: 5, limit: 2, spread: 1, ref: 6 },
  'bus.door': { recipe: sr => { const s = new Sketch(sr, 1.3, 'busdoor'); s.noise(0, .75, .6, { type: 'hp', f: glide(2600, 1100, .25), env: points([0, 0], [.02, 1], [.5, .5], [.75, 0]) }); s.noise(0, .8, .2, { f: 380, q: 1.2, env: points([0, 0], [.1, 1], [.8, 0]) }); s.tone(.78, glide(150, 70, .02), .7, .14); s.body(.78, 6, 260, 1900, .4, .1); return s.done(.7, .1); }, volume: .55, priority: 5, limit: 2, ref: 6 },
  'car.locked': { recipe: (sr, v) => { const s = new Sketch(sr, .3, 'locked' + v); for (const t of [0, .09]) { s.noise(t, .012, .6, { f: 2100, q: 1.4, t60: .01 }); s.body(t, 5, 500, 3000, .5, .045); } return s.done(.7, .03); }, variants: 2, volume: .5, priority: 5, limit: 1, ref: 4 },
  'car.unlock': { recipe: sr => { const s = new Sketch(sr, .42, 'unlock'); for (const t of [0, .13]) s.tone(t, 2150, .35, .09, { wave: 'square', dur: .075, env: () => 1 }); s.body(.02, 4, 700, 2600, .3, .04); return s.lp(5200).done(.4, .03); }, volume: .4, priority: 4, limit: 2, ref: 5 },
  'car.start': { recipe: starter, variants: 3, volume: .5, priority: 6, limit: 2, spread: .8, ref: 5 },
  'car.start.electric': { recipe: evStart, volume: .3, priority: 6, limit: 1, ref: 3 },
  'car.stop': { recipe: engineOff, volume: .4, priority: 4, limit: 2, ref: 5 },
  'car.backfire': { recipe: pop, variants: 3, volume: .6, priority: 5, limit: 2, gap: .1, spread: 3, ref: 9 },
  'car.gear': { recipe: (sr, v) => { const s = new Sketch(sr, .16, 'gear' + v); s.noise(0, .018, .6, { f: 1500, q: 1, t60: .015 }); s.body(0, 5, 280, 1700, .6, .05); s.body(.045, 4, 380, 2100, .35, .04); return s.done(.6, .02); }, variants: 3, volume: .22, priority: 2, limit: 1, gap: .12, spread: 1.5, ref: 4 },
  'car.brake.air': { recipe: sr => { const s = new Sketch(sr, .7, 'air'); s.noise(0, .65, .8, { type: 'hp', f: glide(3400, 1500, .2), t60: .5 }); s.noise(0, .2, .3, { type: 'lp', f: 300, t60: .1 }); return s.done(.6, .1); }, volume: .4, priority: 4, limit: 2, gap: .8, spread: 1, ref: 8 },
  'car.wreck': { recipe: boom(false), variants: 2, volume: .9, priority: 9, limit: 2, ref: 18, max: 450, wet: .5 },
  'car.land': { recipe: (sr, v) => { const s = new Sketch(sr, .5, 'land' + v); s.tone(0, glide(120, 42, .03), 1, .22, { drive: 1.4 }); s.noise(0, .12, .4, { type: 'lp', f: 900, t60: .1 }); s.body(.01, 8, 200, 2400, .4, .16); s.noise(.03, .16, .16, { f: 2700, q: 5, t60: .14 }); return s.done(.85, .05); }, variants: 3, volume: .65, priority: 6, limit: 2, gap: .15, spread: 1.5, ref: 7 },
  'car.nitro': { recipe: sr => { const s = new Sketch(sr, 1.4, 'nitro'); s.noise(0, 1.4, .8, { f: points([0, 500], [.25, 2600], [1.4, 1400]), q: .8, env: points([0, 0], [.08, 1], [.7, .5], [1.4, 0]) }); s.tone(0, points([0, 90], [.3, 240], [1.4, 140]), .3, 9, { wave: 'saw', dur: 1.4, env: points([0, 0], [.1, 1], [1.4, 0]) }); return s.done(.7, .2); }, volume: .5, priority: 6, limit: 1, gap: .6, ref: 6 },
  'tyre.burst': { recipe: (sr, v) => { const s = new Sketch(sr, 1.1, 'burst' + v); s.tone(0, glide(220, 55, .02), .9, .12, { drive: 2 }); s.noise(0, 1.1, .8, { type: 'hp', f: glide(500, 2400, .2), env: points([0, 1], [.05, .7], [.6, .25], [1.1, 0]) }); return s.done(.85, .2); }, variants: 2, volume: .7, priority: 7, limit: 2, ref: 9 },
  'bike.bell': { recipe: sr => { const s = new Sketch(sr, 1.3, 'bell'); for (const t of [0, .12]) s.modes(t, [{ f: 2380, a: 1, d: .9 }, { f: 2391, a: .7, d: .8 }, { f: 4830, a: .45, d: .5 }, { f: 7010, a: .25, d: .25 }, { f: 9400, a: .12, d: .14 }], .6, { jitter: .001 }); s.noise(0, .01, .3, { type: 'hp', f: 4000, t60: .008 }); return s.done(.7, .2); }, volume: .5, priority: 6, limit: 2, gap: .18, ref: 7, spread: .3 },
  'bike.crash': { recipe: (sr, v) => { const s = new Sketch(sr, 1, 'bikecrash' + v); s.body(0, 12, 420, 5200, .9, .3); s.scatter(.04, .6, 16, (t, _i, r) => s.body(t, 3, 900, 6000, .3 * r(), .05 + r() * .12), 1.4); s.tone(0, glide(160, 80, .02), .5, .1); return s.done(.8, .1); }, variants: 3, volume: .6, priority: 6, limit: 2, spread: 2, ref: 6 },
};
