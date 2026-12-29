/** Birds of the lake, the creek and the fountains. */
import { bird, clamp, hex, mix, noise, smooth, tint, type Rgb } from '../avian.ts';
const edge = (e: number, c: Rgb, to: Rgb, k = 1) => tint(c, to, smooth(.62, .98, Math.abs(e)) * k);
const speculum = (i: number, t: number, base: Rgb): Rgb => { const inn = smooth(.18, .3, i) * smooth(1, .92, i), b = hex('#34487a'); let c = tint(base, b, inn * smooth(.42, .5, t) * smooth(.86, .82, t)); c = tint(c, hex('#1b1c20'), inn * smooth(.82, .86, t)); return tint(c, hex('#d8d6d0'), inn * smooth(.93, .97, t)); };
const duck = (id: string, o: { back: Rgb; wing: Rgb; bill: Rgb; coat: Parameters<typeof bird>[0]['coat']; tail: Rgb; under: Rgb; fold(u: number, v: number): Rgb }) => bird({ id, grain: 1.25, body: { l: 29, d: 13.2, w: 14.4, deep: .06, vent: .3, chest: .4 }, neck: { l: 9.4, up: 1.12, r0: 3.8, r1: 2.5, s: .1 }, head: { r: 2.75, f: [1.28, 1.02, .88], brow: .35 }, bill: { l: 5.4, h: 1.75, w: 1.75, flat: .3, curve: -.05, tip: .22, c: o.bill, cTip: tint(o.bill, hex('#2b2a26'), .5), gloss: .5, down: .1, lower: .55 }, eye: { r: .46, x: .24, y: .2, iris: hex('#2a180e'), pupil: .7 },
  leg: { tibia: 3.6, tarsus: 4.4, toe: 5.2, r: .42, c: hex('#b8622c'), z: 3, web: true, claw: .5, thigh: 2.1, back: .2 },
  wing: { arm: [8.5, 10.4, 6.6], chord: 10, sec: 9.6, prim: [20, 17, 10], pw: 3.1, point: .75, sweep: .5, n: 10, ns: 10, top: (s, t) => tint(o.wing, hex('#d6d4ce'), smooth(.86, .9, t) * smooth(.12, .2, s) * smooth(.66, .6, s)), under: () => hex('#d0cec8'), p: (_i, t, e, u) => tint(edge(e, u ? hex('#a8a49b') : o.wing, hex('#8c857a'), .5), hex('#4f4a43'), smooth(.3, .9, t) * .5), s: (i, t, _e, u) => (u ? hex('#b4b0a7') : speculum(i, t, o.wing)) },
  fold: { x0: 7.6, x1: -15, top: 5, bottom: -1, tip: 4.2, c: o.fold, p: (_t, e) => edge(e, hex('#574f46'), o.wing, .5), rim: hex('#9a9184'), rimK: .4, wrap: [22, 88, 12, 66], tipW: .16 },
  tail: { l: 9.5, w: 3, round: .3, spread: .2, up: .06, c: (_i, _t, e) => edge(e, o.tail, hex('#dedcd6'), .5) }, coat: o.coat, tris: [1700, 560, 140] });
export const mallard = () => {
  const green = hex('#1f4a34'), white = hex('#d9d8d3'), chest = hex('#5a3524'), grey = hex('#a7a59f'), pale = hex('#bdbbb5'), brown = hex('#6b5f52'), black = hex('#1d1e20');
  return duck('mallard', { back: brown, wing: hex('#7a7168'), bill: hex('#a89a3e'), tail: hex('#cfcdc6'), under: grey, fold: (u, v) => { const base = tint(tint(brown, grey, smooth(.2, .8, v) * .7), hex('#574a3e'), .5 * smooth(.35, .5, Math.abs((v * 7.5) % 1 - .5))); return tint(base, hex('#2f4271'), smooth(.5, .54, u) * smooth(.74, .7, u) * smooth(.72, .84, v)); },
    coat: (p, _n, _part, q) => { const verm = noise(p[0] * 520, p[1] * 160, p[2] * 520); let c = tint(tint(grey, pale, verm), brown, smooth(.35, .8, q.up) * .8); c = tint(c, chest, smooth(.66, .78, q.s + q.up * .04)); c = tint(c, black, smooth(.14, .02, q.s) * smooth(-.9, .2, q.up + .5)); const neckT = q.neck * (1 - q.head); const ring = smooth(.02, .3, neckT) * smooth(.75, .45, neckT) * smooth(.9, .5, q.h[1] + 2.3); void ring; const y = q.h[1]; const g = Math.max(q.head, smooth(-2.9, -2.6, y) * q.neck), w = q.neck * smooth(-3.3, -3.1, y) * smooth(-2.6, -2.85, y); c = tint(c, green, g); c = tint(c, white, w * .95); return { c, gloss: g > .5 && w < .3 ? .96 : .35 }; } });
};
export const hen = () => {
  const base = hex('#7f6a50'), dark = hex('#4c3d2e'), pale = hex('#ab9574'), mott = (p: number[], k = 1): Rgb => { const a = noise(p[0] * 190, p[1] * 190, p[2] * 190), b = noise(p[0] * 320 + 5, p[1] * 320, p[2] * 320); return tint(tint(base, dark, smooth(.4, .7, a) * .8 * k), pale, smooth(.62, .86, b) * .6); };
  return duck('hen', { back: base, wing: hex('#6d5e4c'), bill: hex('#a06c3a'), tail: hex('#a3937a'), under: pale, fold: (u, v) => { const e = Math.abs((v * 7.5) % 1 - .5); return tint(tint(tint(base, dark, .75), pale, smooth(.36, .5, e) * .8), hex('#2f4271'), smooth(.5, .54, u) * smooth(.74, .7, u) * smooth(.74, .86, v)); },
    coat: (p, _n, _part, q) => { let c = mott(p); c = tint(c, pale, smooth(0, -.7, q.up) * .45); let h = tint(hex('#9c8564'), dark, smooth(.35, .6, q.h[1]) * .8 + .18 * noise(p[0] * 500, p[1] * 200, p[2] * 500)); h = tint(h, dark, smooth(.16, .06, Math.abs(q.h[1] - .16 - q.h[0] * .06)) * smooth(-.9, -.4, q.h[0]) * .8); return tint(c, h, Math.max(q.head, q.neck * .6)); } });
};
/** Great egret: all white, dagger bill, neck like an S. */
export const egret = () => {
  const w = hex('#e3e2dc'), s = hex('#cfcfcb'), f = (e: number): Rgb => edge(e, w, s, .5);
  return bird({ id: 'egret', grain: 1.8, body: { l: 33, d: 14.5, w: 11.5, deep: .1, vent: .24, chest: .36 }, neck: { l: 50, up: 1.12, r0: 3.4, r1: 1.75, s: .2 }, head: { r: 2.15, f: [1.75, .92, .82], brow: 0 }, bill: { l: 11.8, h: 1.75, w: 1.15, curve: .01, c: hex('#c29136'), cTip: hex('#a87a2e'), gloss: .5, tip: .06 }, eye: { r: .46, x: .34, y: .18, iris: hex('#b9a24a'), pupil: .45, ring: hex('#a4a45c') },
    leg: { tibia: 17, tarsus: 17, toe: 8.2, r: .5, c: hex('#26262a'), z: 2.5, claw: .9, thigh: 2.2 },
    wing: { arm: [17, 21, 12], chord: 15, sec: 19, prim: [30, 32, 24], pw: 5, point: .25, sweep: .42, n: 10, ns: 11, thick: .1, top: () => w, under: () => s, p: (_i, _t, e) => f(e), s: (_i, _t, e) => f(e) },
    fold: { x0: 10.5, x1: -24, top: 5, bottom: -4.8, tip: -.6, c: (_u, v) => tint(w, s, smooth(.36, .5, Math.abs((v * 7.5) % 1 - .5)) * .8), p: (_t, e) => f(e), rim: s, rimK: .8, tipW: .13 }, tail: { l: 14, w: 3.6, round: .1, spread: .1, c: (_i, _t, e) => f(e) }, coat: () => w, tris: [1900, 650, 170] });
};
void [clamp, mix];
