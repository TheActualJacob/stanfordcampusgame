/** Birds of lawns, plazas and roofs. */
import { bird, clamp, hex, mix, noise, smooth, tint, type Rgb } from '../avian.ts';
const edge = (e: number, c: Rgb, to: Rgb, k = 1) => tint(c, to, smooth(.62, .98, Math.abs(e)) * k);
/** American robin: slate back, blackish head, brick breast. */
export const robin = () => {
  const back = hex('#59564f'), head = hex('#262524'), red = hex('#9a5533'), white = hex('#d9d5cc'), wing = hex('#4d4842'), pale = hex('#8a857a'), tail = hex('#37342f');
  return bird({ id: 'robin', grain: .62, body: { l: 10.5, d: 6.4, w: 6, deep: .1, vent: .26, chest: .4 }, neck: { l: 2.7, up: .95, r0: 2.35, r1: 1.75 }, head: { r: 1.62, f: [1.14, 1, .95], brow: .35 }, bill: { l: 2.05, h: .66, w: .62, curve: .06, hook: .08, c: hex('#c79a35'), cTip: hex('#6b5320') }, eye: { r: .33, x: .3, y: .16, iris: hex('#1c120c'), pupil: .8 },
    leg: { tibia: 2.7, tarsus: 3.2, toe: 2, r: .15, c: hex('#5d4a3a'), z: 1.15, claw: .55, thigh: 1.05 },
    wing: { arm: [2.6, 3.3, 2.6], chord: 4, sec: 4.6, prim: [8, 9, 7], pw: 1.7, point: .55, sweep: .42, top: (s, t) => tint(back, wing, smooth(.2, .7, t)), under: () => hex('#96654a'), p: (_i, _t, e, u) => edge(e, u ? hex('#7d7468') : wing, pale, .5), s: (_i, _t, e, u) => edge(e, u ? hex('#857a6c') : wing, pale, .6) },
    fold: { x0: 3.7, x1: -9.4, top: 1.9, bottom: -1.5, tip: 1.1, c: (u) => tint(tint(back, hex('#54504a'), .4), wing, smooth(.15, .4, u)), p: (t) => tint(wing, hex('#2e2a27'), smooth(.4, .9, t)), rim: hex('#9a948a'), rimK: .55, gloss: .3 },
    tail: { l: 9.6, w: 1.75, round: .08, spread: .12, c: (i, t, e, u) => tint(edge(e, u ? hex('#5a554d') : tail, pale, .25), white, smooth(.9, .97, t) * smooth(.55, .8, i)) },
    coat: (_p, _n, part, q) => { let c = tint(back, red, smooth(.3, -.12, q.up + (q.g - .5) * .16)); c = tint(c, white, smooth(.28, .12, q.s) * smooth(.1, -.4, q.up)); if (q.thigh > .4 && part === 'thigh') c = tint(c, tint(red, back, .5), .6); const throat = smooth(-.35, -.75, q.h[1]) * smooth(-.6, .2, q.h[0]); let h = tint(head, white, throat * smooth(.35, .65, noise(q.h[2] * 5, q.h[0] * 1.4, 3))); { const ex = q.h[0] - .34, ey = q.h[1] - .16; h = tint(h, white, smooth(.075, .035, Math.abs(Math.hypot(ex, ey) - .285)) * smooth(.35, .6, Math.abs(ey) / .285) * smooth(.3, .5, Math.abs(q.h[2])) * .85); } return tint(c, h, Math.max(q.head, smooth(.1, .5, q.neck) * smooth(-.2, .5, q.up) * .6)); } });
};
/** California scrub jay: blue and grey, white throat under a blue necklace, long tail. */
export const jay = () => {
  const blue = hex('#2f5288'), deep = hex('#1f3557'), grey = hex('#7b7168'), pale = hex('#bfb8ac'), white = hex('#dedcd6'), mask = hex('#2a3038');
  const w = (e: number, u: boolean) => edge(e, u ? hex('#6f7a88') : blue, deep, .6);
  return bird({ id: 'jay', grain: .66, body: { l: 10.6, d: 6, w: 5.6, deep: .08, vent: .27, chest: .39 }, neck: { l: 2.8, up: .85, r0: 2.2, r1: 1.75 }, head: { r: 1.72, f: [1.2, .96, .92], brow: .25 }, bill: { l: 2.65, h: 1.08, w: .84, curve: .06, hook: .16, full: 1.8, bristle: .3, tip: .16, c: hex('#1b1b1d'), gloss: .65 }, eye: { r: .33, x: .26, y: .14, iris: hex('#24160d'), pupil: .75 },
    leg: { tibia: 3, tarsus: 3.9, toe: 2.3, r: .17, c: hex('#26252a'), z: 1.15, claw: .7, thigh: 1.05 },
    wing: { arm: [2.7, 3.3, 2.5], chord: 4.4, sec: 5.4, prim: [6.4, 8.6, 7.4], pw: 1.9, point: .3, sweep: .5, top: () => blue, under: () => hex('#8d9099'), p: (_i, _t, e, u) => w(e, u), s: (_i, t, e, u) => tint(w(e, u), deep, u ? 0 : .5 * smooth(.45, .55, (t * 13) % 1)) },
    fold: { x0: 3.6, x1: -7.6, top: 1.8, bottom: -1.5, tip: 1, c: (u, v) => tint(tint(blue, hex('#3c6aa3'), smooth(.1, .5, v) * .6), deep, .25 * smooth(.3, .6, u) + .35 * smooth(.45, .55, (u * 24) % 1) * smooth(.3, .36, u) * smooth(.75, .6, u) * .7), p: (t) => tint(deep, hex('#1b2331'), smooth(.3, 1, t)), rim: hex('#4f7fb8'), rimK: .5, gloss: .5 },
    tail: { l: 13.4, w: 1.9, round: .16, spread: .1, c: (_i, t, e, u) => (u ? hex('#5d6875') : tint(edge(e, blue, deep, .5), deep, .3 * smooth(.45, .55, (t * 22) % 1))) },
    coat: (_p, _n, _part, q) => { let c = tint(grey, pale, smooth(.3, -.25, q.up)); c = tint(c, blue, smooth(.2, .06, q.s) * smooth(-.1, .25, q.up)); c = tint(c, hex('#d5d2cb'), smooth(.25, .1, q.s) * smooth(0, -.4, q.up)); let h = tint(blue, tint(deep, blue, q.g), .4); h = tint(h, white, smooth(-.25, -.5, q.h[1]) * smooth(-1.6, -.4, q.h[0] + q.h[1] * .3)); h = tint(h, mask, smooth(.42, .2, Math.abs(q.h[1] - .02)) * smooth(-.75, -.1, q.h[0]) * smooth(1.1, .7, q.h[0]) * .9); h = tint(h, white, smooth(.05, .015, Math.abs(q.h[1] - .43 + q.h[0] * .06)) * smooth(-.5, .1, q.h[0]) * smooth(.95, .7, q.h[0]) * .6); const nape = q.neck * smooth(-.1, .35, q.up), lace = q.neck * smooth(.15, -.2, q.up); c = tint(c, blue, nape); c = tint(c, white, lace); { const band = smooth(-2.9, -2.4, q.h[1]) * smooth(-1.5, -1.9, q.h[1]) * smooth(.5, .1, q.up), st = noise(q.h[2] * 6.5, q.h[1] * 1.3, 1); c = tint(c, blue, band * Math.max(smooth(.5, 1.05, Math.abs(q.h[2])) * .85, smooth(.5, .7, st) * .75)); } return tint(c, h, q.head); } });
};
/** American crow: all black, never quite: blue on the back, brown where feathers are worn. */
export const crow = () => {
  const k = hex('#17171b'), blue = hex('#20232e'), brown = hex('#231f1c'), f = (e: number, u: boolean) => (u ? hex('#2e2d2f') : edge(e, k, blue, .8));
  return bird({ id: 'crow', grain: 1.05, body: { l: 18, d: 10.4, w: 9.8, deep: .08, vent: .25, chest: .4 }, neck: { l: 5, up: .75, r0: 3.9, r1: 2.75 }, head: { r: 2.65, f: [1.24, .95, .92], brow: .3 }, bill: { l: 5.3, h: 2.3, w: 1.6, curve: .09, hook: .16, full: 2.1, bristle: .34, tip: .14, c: hex('#17171a'), gloss: .72 }, eye: { r: .56, x: .3, y: .14, iris: hex('#2a180e'), pupil: .7, ring: hex('#3a3a40') },
    leg: { tibia: 6, tarsus: 5.8, toe: 4, r: .34, c: hex('#1b1b1d'), z: 2, claw: 1.2, thigh: 2.1 },
    wing: { arm: [6.6, 8.2, 5.6], chord: 9, sec: 11, prim: [17, 22, 16], pw: 3.5, point: .4, slot: .3, sweep: .42, n: 10, ns: 10, top: (_s, t) => tint(blue, k, t), under: () => hex('#242326'), p: (_i, _t, e, u) => f(e, u), s: (_i, _t, e, u) => f(e, u) },
    fold: { x0: 6.4, x1: -20.5, top: 3.1, bottom: -2.8, tip: 1.6, c: (u, v) => tint(tint(blue, k, u * .6), brown, .5 * noise(u * 6, v * 5, 2)), p: () => k, rim: hex('#2a2d38'), rimK: .6, gloss: .85 },
    tail: { l: 17.5, w: 3.3, round: .1, spread: .12, c: (_i, _t, e, u) => f(e, u) }, coat: (_p, _n, _part, q) => ({ c: tint(tint(k, blue, clamp(q.up)), brown, .4 * smooth(.2, -.5, q.up) * q.g), gloss: .72 }) });
};
/** Rock pigeon: grey with two bars on the wing and an oily green and purple neck. */
export const pigeon = () => {
  const grey = hex('#8b9099'), blue = hex('#616873'), pale = hex('#aeb3ba'), bar = hex('#2c2d33'), green = hex('#4c6a5c'), tailC = hex('#6f7681');
  const bars = (u: number, v: number): Rgb => { const b = Math.max(smooth(.06, .03, Math.abs(u - .37 - v * .02)) * smooth(.16, .3, v), smooth(.065, .035, Math.abs(u - .575 - v * .03))); return tint(tint(pale, blue, smooth(.75, .95, u)), bar, b); };
  return bird({ id: 'pigeon', grain: .85, body: { l: 15, d: 9.4, w: 9, deep: .14, vent: .24, chest: .43 }, neck: { l: 5.2, up: 1.15, r0: 3.3, r1: 1.75, s: .12 }, head: { r: 1.75, f: [1.12, 1, .9], brow: .5 }, bill: { l: 1.95, h: .62, w: .55, curve: .1, hook: .18, c: hex('#3a3638') }, eye: { r: .34, x: .22, y: .16, iris: hex('#a55a2c'), pupil: .5, ring: hex('#8d8a88') },
    leg: { tibia: 3, tarsus: 2.9, toe: 2.6, r: .24, c: hex('#93544e'), z: 1.7, claw: .5, thigh: 1.4 },
    wing: { arm: [4.6, 5.6, 4], chord: 6, sec: 6.6, prim: [15, 14, 9], pw: 2.4, point: .75, sweep: .5, top: () => pale, under: () => hex('#c9ccd0'), p: (_i, t, e, u) => tint(u ? hex('#b4b8bd') : grey, blue, smooth(.45, .95, t) * .8 + .2 * Math.abs(e)), s: (_i, t, _e, u) => tint(u ? hex('#b9bdc2') : pale, bar, smooth(.72, .78, t) * (u ? .5 : .95)) },
    fold: { x0: 5.4, x1: -13.6, top: 3, bottom: -2.4, tip: 1.4, c: bars, p: (t) => tint(blue, bar, .3 + .5 * t), rim: hex('#c3c7cc'), rimK: .18, wrap: [12, 116, 6, 84] },
    tail: { l: 11, w: 2.6, round: .06, spread: .12, c: (_i, t, _e, u) => tint(u ? hex('#8b9198') : tailC, bar, smooth(.78, .86, t) * .85) },
    coat: (_p, _n, _part, q) => { let c = tint(grey, tint(pale, hex('#d5d7da'), .6), smooth(.42, .3, q.s) * smooth(-.2, .5, q.up)); c = tint(c, blue, smooth(.6, .95, q.s) * .5); const nk = q.neck * (1 - q.head * .85); c = tint(c, green, nk * .9); c = tint(c, blue, q.head * .8); return { c, gloss: nk > .12 ? mix(.8, .98, nk) : .3 }; } });
};
/** Western gull: white, slate back, yellow bill with a red spot, pink legs. */
export const gull = () => {
  const white = hex('#e2e2de'), slate = hex('#5b6068'), black = hex('#232427'), wt = (s: number, t: number): Rgb => tint(slate, white, smooth(.08, 0, t) * .6 + smooth(.0, -.1, s));
  return bird({ id: 'gull', grain: 1.35, body: { l: 25, d: 12.6, w: 12, deep: .1, vent: .24, chest: .4 }, neck: { l: 7.4, up: .95, r0: 4.6, r1: 3.1, s: .1 }, head: { r: 3.15, f: [1.2, .95, .9], brow: .2 }, bill: { l: 5.4, h: 1.75, w: 1.15, curve: .02, hook: .26, c: hex('#d0a53a'), cTip: hex('#c98f35'), gloss: .5 }, eye: { r: .5, x: .24, y: .2, iris: hex('#b9a86a'), pupil: .5, ring: hex('#b5853c') },
    leg: { tibia: 6.2, tarsus: 6.4, toe: 5.4, r: .42, c: hex('#c08f86'), z: 2.4, web: true, claw: .6, thigh: 2.1, back: .2 },
    wing: { arm: [12, 15.5, 8.5], chord: 11, sec: 11, prim: [27, 23, 14], pw: 4, point: .8, sweep: .62, n: 10, ns: 11, thick: .12, top: wt, under: () => hex('#d2d3d1'), p: (i, t, _e, u) => tint(tint(u ? hex('#b9bbbc') : slate, black, smooth(mix(.75, .25, i), mix(.85, .4, i), t) * smooth(.15, .4, i)), white, smooth(.93, .97, t) * .9 + (i > .9 ? smooth(.72, .75, t) * smooth(.86, .83, t) : 0)), s: (_i, t, _e, u) => tint(u ? hex('#c3c5c5') : slate, white, smooth(.84, .9, t)) },
    fold: { x0: 8.8, x1: -27, top: 4.1, bottom: -2.2, tip: 1.6, c: (u) => tint(slate, white, smooth(.61, .66, u) * .95), p: (t) => tint(black, white, smooth(.94, .97, t)), rim: hex('#7d838b'), rimK: .3, wrap: [9, 100, 5, 82] },
    tail: { l: 14, w: 3.8, round: .04, spread: .14, c: () => white }, coat: (_p, _n, _part, q) => tint(white, slate, smooth(.35, .6, q.up) * smooth(.22, .34, q.s) * smooth(.9, .72, q.s) * (1 - q.neck) * (1 - q.head)) });
};
