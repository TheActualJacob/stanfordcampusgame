/** Dogs of campus: a golden retriever, a border collie, a small terrier and a corgi. */
import { beast, hex, noise, patch, smooth, tint, Mesh, type BeastSpec, type Rgb, type V } from '../beast.ts'; import type { Model } from '../kit.ts';
const black = hex('#1d1a19'), pink = hex('#a8837a'), brown = hex('#4a2c14');
const base = { nose: hex('#1c1817'), whiskers: 0, nails: hex('#3a332e') } as const;
export const retriever = () => {
  const gold = hex('#b98c55'), pale = hex('#d3b384'), deep = hex('#9b6e3c');
  return beast({ ...base, id: 'retriever', collar: hex('#8a2f2a'), grain: 1.7, H: 58, L: 64, chest: { d: 26, w: 20.5, y: .955 }, waist: { d: 20.5, w: 17, y: .945 }, rump: { d: 21, w: 18, y: .95 }, neck: { l: 21, up: .82, r0: 9, r1: 7.2, deep: 1.1 }, head: { l: 19.2, skull: 6.9, w: 13.8, muzzle: .42, mh: 8.2, mw: 7.4, stop: .15, pitch: -.1, cheek: .58, brow: .02, lips: 1, bearded: .62 },
    eye: { r: 1, x: .5, y: .1, iris: brown, pupil: .55, ring: hex('#4a3626'), fwd: .75 }, ear: { l: 13, w: 9, at: [.1, .22, .285], up: [.05, .2, 1], front: [.2, -1, 0], flop: [.2, -1, .26], cup: .25, point: .12, outer: hex('#a87c46'), inner: pink, edge: hex('#9c7040') },
    tail: { l: 40, r: 3, r1: 2.2, up: -.35, tip: -.05 }, leg: { f: [.535, .215, .07], h: [.55, .265, .065], r: [6.2, 3.7, 2.6, 2.9], rh: [7.4, 4.3, 2.4, 2.9], z: 7.8, zh: 8, thigh: 1.32, toes: 4 }, fur: { back: 2.8, belly: 5.5, neck: 3.8, ruff: 5.2, leg: 1.9, head: 1.3, tail: 8 },
    coat: q => { let c = tint(gold, pale, smooth(.15, -.5, q.up) * .8); c = tint(c, deep, .35 * q.q * smooth(-.1, .5, q.up)); c = tint(c, pale, Math.max(q.tail * smooth(.2, -.4, q.up) * .9, q.leg * smooth(.5, .3, q.y) * .5)); c = tint(c, tint(gold, pale, smooth(.35, .9, q.h[0]) * .4 + .25), q.head * .8); return tint(c, black, q.head * smooth(.1, .06, Math.hypot(q.h[0] - .93, (q.h[1] + .2) * 2.4, 0)) * smooth(.02, -.02, q.h[1] + .2) * .6); } });
};
export const collie = () => {
  const blk = hex('#24211f'), white = hex('#d9d5cd'), tan = hex('#8a5c36');
  return beast({ ...base, id: 'collie', collar: hex('#2f5d7c'), grain: 1.35, H: 52, L: 58, chest: { d: 22, w: 17, y: .955 }, waist: { d: 17.5, w: 14, y: .945 }, rump: { d: 18, w: 15, y: .94 }, neck: { l: 19, up: .72, r0: 7.6, r1: 5.9, deep: 1.1 }, head: { l: 18.4, skull: 5.5, w: 10.8, muzzle: .46, lips: .8, bearded: .5, mh: 6, mw: 5.2, stop: .08, pitch: -.15 },
    eye: { r: .82, x: .42, y: .12, iris: hex('#6b3c18'), pupil: .5, fwd: .7 }, ear: { l: 8.6, w: 6.6, at: [.05, .24, .16], up: [-.12, 1, .38], front: [1, .1, .35], cup: .7, point: .6, flop: [.75, .55, .3], outer: blk, inner: hex('#8c6f66'), edge: blk },
    tail: { l: 38, r: 2.4, r1: 1.9, up: -.95, tip: -.35 }, leg: { f: [.54, .215, .07], h: [.55, .27, .065], r: [5, 2.9, 2, 2.35], rh: [6.2, 3.4, 1.85, 2.35], z: 6.4, zh: 6.6, thigh: 1.3, toes: 4 }, fur: { back: 3.6, belly: 6.2, neck: 5, ruff: 7, leg: 2, head: .9, tail: 9 },
    coat: q => { let c: Rgb = blk; const collar = smooth(.74, .86, q.s) * smooth(1.32, 1.12, q.s + q.h[0] * .2) * (1 - q.head), leg = q.leg * smooth(.5, .36, q.y + q.q * .06); c = tint(c, white, Math.max(collar, leg, smooth(-.3, -.75, q.up) * (1 - q.tail) * .9, q.tail * smooth(.72, .85, q.tt))); const blaze = q.head * Math.max(smooth(.06, .03, Math.abs(q.h[2])) * smooth(.12, .25, q.h[0]), smooth(.62, .7, q.h[0] + q.q * .05), smooth(-.1, -.16, q.h[1]) * smooth(.2, .4, q.h[0])); c = tint(c, blk, q.head * (1 - blaze)); c = tint(c, white, blaze); return tint(c, tan, q.head * smooth(.05, .03, Math.hypot(q.h[0] - .45, q.h[1] - .2)) * .6); } });
};
export const terrier = () => {
  const white = hex('#d6d1c7'), tan = hex('#94643a'), dark = hex('#4a352a');
  return beast({ ...base, id: 'terrier', collar: hex('#2f6b4a'), grain: .95, H: 30, L: 33, chest: { d: 13.6, w: 10.6, y: .955 }, waist: { d: 11.2, w: 9.2, y: .95 }, rump: { d: 11.4, w: 9.6, y: .955 }, neck: { l: 11.5, up: .95, r0: 4.7, r1: 3.9, deep: 1.05 }, head: { l: 12.6, skull: 4, w: 7.8, muzzle: .44, lips: .7, bearded: .7, mh: 4.6, mw: 4, stop: .09, pitch: -.12 },
    eye: { r: .66, x: .43, y: .12, iris: hex('#2c1a0e'), pupil: .6, fwd: .8 }, ear: { l: 6.2, w: 5, at: [.06, .24, .16], up: [-.1, 1, .5], front: [1, 0, .4], flop: [.8, -.55, .35], cup: .3, point: .5, outer: tan, inner: pink, edge: dark },
    tail: { l: 12, r: 1.15, r1: .8, up: .95, tip: 1.35 }, leg: { f: [.53, .22, .075], h: [.54, .27, .07], r: [3.2, 1.95, 1.35, 1.5], rh: [3.9, 2.3, 1.25, 1.5], z: 4.1, zh: 4.2, thigh: 1.32, toes: 4 }, fur: { back: 1.7, belly: 1.9, neck: 1.7, ruff: 1.9, leg: 1.2, head: .9, tail: 1.5 },
    coat: q => { const patch = smooth(.52, .6, noise(q.p[0] * 11 + 3, q.p[1] * 9, q.p[2] * 6 + 11)) * smooth(-.2, .3, q.up + .2) * (1 - q.leg), mask = q.head * smooth(.55, .42, q.h[0]) * smooth(.035, .075, Math.abs(q.h[2])) * smooth(-.15, 0, q.h[1] + .06); return tint(tint(white, tan, Math.max(patch, mask)), dark, Math.max(patch, mask) * q.g * .5); } });
};
export const corgi = () => {
  const red = hex('#a9743f'), white = hex('#d9d4c9'), deep = hex('#7e5430');
  return beast({ ...base, id: 'corgi', collar: hex('#7a4a86'), grain: 1.15, H: 29, L: 46, chest: { d: 17.6, w: 15.6, y: .97 }, waist: { d: 15.4, w: 14, y: .97 }, rump: { d: 15.4, w: 14.6, y: .97 }, neck: { l: 13.5, up: .95, r0: 6.8, r1: 5.4, deep: 1.05 }, head: { l: 15.6, skull: 5.3, w: 11, muzzle: .43, lips: .7, bearded: .55, mh: 5.2, mw: 4.6, stop: .11, pitch: -.12 },
    eye: { r: .8, x: .42, y: .11, iris: hex('#3a2110'), pupil: .6, fwd: .75 }, ear: { l: 10.4, w: 7.4, at: [.04, .22, .16], up: [-.08, 1, .42], front: [1, .05, .35], cup: .7, point: .45, outer: red, inner: hex('#b89284'), edge: deep },
    tail: { l: 5, r: 2.4, r1: 1.9, up: .3, tip: .3 }, leg: { f: [.5, .22, .09], h: [.52, .27, .085], r: [4.2, 2.8, 2.1, 2.35], rh: [5.2, 3.1, 1.95, 2.35], z: 5.4, zh: 5.6, thigh: 1.15, toes: 4 }, fur: { back: 2.5, belly: 3.4, neck: 3.4, ruff: 4.4, leg: 1.4, head: .8, tail: 3 },
    coat: q => { const w = Math.max(smooth(-.1, -.5, q.up), q.leg * smooth(.6, .42, q.y), smooth(.78, .9, q.s) * smooth(.5, .1, q.up) * (1 - q.head), q.head * Math.max(smooth(.045, .02, Math.abs(q.h[2])) * smooth(.1, .3, q.h[0]), smooth(.58, .68, q.h[0]), smooth(-.06, -.13, q.h[1]))); return tint(tint(red, deep, q.q * .4 * smooth(0, .6, q.up)), white, w); } });
};
void ({} as BeastSpec);
/** The lead: a flat strap over thirteen points, one metre at rest. */
export const lead = (): Model => { const m = new Mesh(), J: Record<string, V> = {}; for (let i = 0; i < 13; i++) J['r' + i] = [i / 12, 0, 0]; const make = (n: number) => { const q = new Mesh(); patch(q, 12, n, (u, v) => [u, Math.cos(v * 6.2832) * .0045, Math.sin(v * 6.2832) * .0075], { mat: 'skin', c: hex('#7d2a28'), gloss: .4, skin: u => [[Math.round(u * 12), 1]], flip: true }); return q; }; void m; return { id: 'lead', kind: 'rope', joints: J, lods: [make(6), make(3)], info: { grain: 1 } }; };
