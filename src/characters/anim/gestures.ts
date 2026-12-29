/** Poses built from where the hands have to be: shrugs, high fives, holding a camera, a book, a box, brake lines or a kite. Model space, +X ahead, +Z right. */
import { arc, axis, reach, shift, spin, type Body } from '../rig/pose';
import { B, REST, SIDE } from '../rig/skeleton';
import { grip } from './seat';

export type Gesture = 'shrug' | 'highfive' | 'annoyed' | 'photo' | 'study' | 'carry' | 'glide' | 'kite' | 'bow';
/** Seconds from the start of a high five to the clap (see HANDS.clap in src/player/tune.ts). */ export const CLAP = .42;

const clamp = (x: number) => Math.max(0, Math.min(1, x)), ease = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
type V = readonly [number, number, number];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Directions of the fingers and the thumb in each hand's own frame. */
const FRAME = [0, 1].map(i => { const s = i ? 'R' : 'L', o = REST.m.off, at = (b: string): V => { const k = B[b + s] * 3; return [o[k], o[k + 1], o[k + 2]]; }, f = unit(at('m0')), a = at('i0'), b = at('p0'), t: V = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], k = dot(t, f); return { f, t: unit([t[0] - f[0] * k, t[1] - f[1] * k, t[2] - f[2] * k]) }; });
const rot = (o: Body, b: number, v: V): V => { const q = b * 4, x = o.q[q], y = o.q[q + 1], z = o.q[q + 2], w = o.q[q + 3], tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };
/** Turn a hand: fingers along f, thumb along t. Palm: left hand f x t, right hand the other way. */
export function hand(o: Body, i: number, f: V, t: V, w = 1) {
  if (w <= 0) return; const h = SIDE[i].hand; f = unit(f); const now = rot(o, h, FRAME[i].f); arc(now[0], now[1], now[2], f[0], f[1], f[2], w); spin(o, h); const g = rot(o, h, FRAME[i].f), a = rot(o, h, FRAME[i].t), k = dot(t, g), b = unit([t[0] - g[0] * k, t[1] - g[1] * k, t[2] - g[2] * k]); axis(g[0], g[1], g[2], Math.atan2(dot(cross(a, b), g), dot(a, b)) * w); spin(o, h);
}
const bend = (o: Body, b: number, a: number) => { axis(0, 0, 1, -a); spin(o, b); }, nod = (o: Body, a: number) => bend(o, B.head, a), shoulders = (o: Body, a: number) => { for (const [b, s] of [[B.clavL, 1], [B.clavR, -1]]) { axis(1, 0, 0, a * s); spin(o, b); } };

/** t: seconds since the start, w: how far it is blended in, clock: runs on for loops. */
export function gesture(o: Body, k: Gesture, t: number, w: number, clock: number) {
  const P = o.p, S = SIDE, arm = (i: number, x: number, y: number, z: number, ex: number, ey: number, ez: number, u = w) => { const a = S[i]; reach(o, a.arm, a.fore, a.hand, x, y, z, ex, ey, ez, u, false); };
  if (k === 'shrug') { const e = ease(t / .28) * (1 - ease((t - 1) / .45)) * w; shoulders(o, .26 * e); const y = P[S[0].arm * 3 + 1] - .3; for (const i of [0, 1]) { const z = S[i].z; arm(i, .24, y, P[S[i].arm * 3 + 2] + z * .22, -.4, -1, z * .2, e); hand(o, i, [.65, .1, z * .75], [-.75, 0, z * .65], e); } axis(1, 0, 0, .13 * e); spin(o, B.head); return; }
  if (k === 'highfive') {
    const up = ease(t / .26), hit = ease((t - CLAP + .14) / .14), off = 1 - ease((t - CLAP - .1) / .34), u = up * off * w, y = P[S[1].arm * 3 + 1]; bend(o, B.spine1, (-.1 * up * (1 - hit) + .12 * hit) * off * w); axis(0, 1, 0, .3 * hit * off * w); spin(o, B.chest);
    arm(1, P[S[1].arm * 3] + .08 + .34 * hit, y + .34 - .1 * hit, .26 - .2 * hit, -.3, -.6, 1, u); hand(o, 1, [.12 + .1 * hit, 1, 0], [0, 0, -1], u); return;
  }
  if (k === 'annoyed') { // "What was that?", then hands on the hips and a shake of the head
    const e = ease(t / .2) * (1 - ease((t - .85) / .4)) * w; if (e > 0) { shoulders(o, .12 * e); const y = P[S[0].arm * 3 + 1]; for (const i of [0, 1]) { const z = S[i].z; arm(i, .34, y - .02 + Math.sin(t * 13) * .03, P[S[i].arm * 3 + 2] + z * .26, -.3, -1, z * .5, e); hand(o, i, [.7, .35, z * .55], [-.6, 0, z * .7], e); } } axis(0, 1, 0, Math.sin((t - 1.3) * 8.5) * .2 * ease((t - 1.3) / .2) * (1 - ease((t - 2.6) / .4)) * w); spin(o, B.head); return;
  }
  if (k === 'photo') { const y = P[B.head * 3 + 1] + .02, x = P[B.head * 3] + .34; bend(o, B.spine1, -.05 * w); for (const i of [0, 1]) { const z = S[i].z; arm(i, x, y - .055, z * .105, -.3, -1, z * .55); hand(o, i, [.35, 1, -z * .1], [-.8, .3, -z * .5], w); grip(o, i, .5 * w); } nod(o, .06 * w); return; }
  if (k === 'study') { const h = B.pelvis * 3, x = P[h] + .34, y = P[h + 1] + .2; bend(o, B.spine1, .16 * w); for (const i of [0, 1]) { const z = S[i].z; arm(i, x - .03, y + .015, z * .125, -.3, -1, z * .6); hand(o, i, [.9, .35, -z * .3], [-.15, .55, z * .8], w); grip(o, i, .3 * w); } nod(o, (.42 + Math.sin(clock * .5) * .03) * w); axis(0, 1, 0, Math.sin(clock * .83) * .08 * w); spin(o, B.head); return; }
  if (k === 'carry') { const h = B.pelvis * 3; bend(o, B.spine1, -.1 * w); const y = P[h + 1] + .17, x = P[h] + .36; for (const i of [0, 1]) { const z = S[i].z; arm(i, x, y, z * .235, -.6, -.8, z * .7); hand(o, i, [.8, -.15, -z * .35], [-.1, 1, z * .1], w); grip(o, i, .28 * w); } return; }
  if (k === 'glide') { const y = P[S[0].arm * 3 + 1]; bend(o, B.spine, -.16 * w); for (const i of [0, 1]) { const z = S[i].z; arm(i, P[S[i].arm * 3] + .13, y + .3 + Math.sin(clock * 1.3 + i) * .025, z * .3, -.3, -.4, z); hand(o, i, [.1, 1, 0], [-.5, 0, -z], w); grip(o, i, 1.15 * w); } return; }
  if (k === 'kite') { const y = P[S[0].arm * 3 + 1], tug = Math.max(0, Math.sin(clock * 1.7)) ** 3 * .13; bend(o, B.spine1, -.08 * w); arm(1, .4 - tug, y - .04 + tug * .5, .1, -.2, -1, .5); hand(o, 1, [.7, .7, -.3], [-.4, .6, -.4], w); grip(o, 1, 1 * w); arm(0, .3, y - .26, -.03, -.2, -1, -.5); hand(o, 0, [.6, .2, .8], [0, 1, -.1], w); grip(o, 0, .9 * w); nod(o, -.3 * w); return; }
  const e = ease(t / .55) * (1 - ease((t - 1.25) / .6)) * w; bend(o, B.spine, .42 * e); bend(o, B.spine1, .34 * e); bend(o, B.chest, .12 * e); nod(o, .12 * e); const c = B.spine1 * 3; arm(1, P[c] + .2, P[c + 1] + .02, -.04, -.2, -.6, 1, e); hand(o, 1, [.25, .1, -1], [.1, 1, 0], e); arm(0, P[c] - .19, P[c + 1] - .06, .03, -.7, .2, -1, e);
}

/** Out of breath: sitting on the ground, arms on the knees. t: seconds since sitting down began. */
export function catchBreath(o: Body, t: number, rest: { ankle: number }) {
  const P = o.p, S = SIDE, breath = Math.sin(t * 3.4), h = B.pelvis * 3; shift(o, 0, .125 - P[h + 1], 0); bend(o, B.spine1, .3 + breath * .03); bend(o, B.chest, .12); shoulders(o, .05 + breath * .05); nod(o, .22 - breath * .05 - .35 * ease((t - 3.2) / .7) * (1 - ease((t - 5) / .7)));
  for (const i of [0, 1]) { const a = S[i]; reach(o, a.thigh, a.calf, a.foot, P[h] + .5 + a.z * .03, rest.ankle, a.z * .17, .2, 1, a.z * .15, 1, false); const k = a.calf * 3; reach(o, a.arm, a.fore, a.hand, P[k] + .13, P[k + 1] + .03, P[k + 2] - a.z * .05, -.2, -.5, a.z, 1, false); }
}
