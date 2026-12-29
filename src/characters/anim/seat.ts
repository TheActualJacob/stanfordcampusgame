/**
 * Sitting, riding and climbing in. The root of a seated person is its seat (SEAT_DROP below the hips) in vehicle space, facing +X.
 * Poses are built from where the hands and feet have to be, so they fit any vehicle the specs describe.
 */
import type { Vehicle } from '../../core/types';
import { axis, Body, fk, mix, Pose, reach, sample, settle, shift, spin, unfk } from '../rig/pose';
import { ALL, B, SIDE } from '../rig/skeleton';
import type { Animator, Drive } from './animator';

/** Distance from the hips down to `Character.object` while seated. */
export const SEAT_DROP = .75;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), ease = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
type V3 = [number, number, number];
/** Contact points relative to the hips (vehicle axes): hands, feet, and how the torso sits. */
interface Fit { hands: [V3 | null, V3 | null]; feet: [V3, V3]; /** lean back + / forward - (rad) */ back: number; /** sideways stance (rad) */ yaw: number; knees: number; elbows: V3; /** sink into the seat so the head clears a low roof */ sink: number; slide: number }
const fit: Fit = { hands: [null, null], feet: [[0, 0, 0], [0, 0, 0]], back: 0, yaw: 0, knees: .12, elbows: [-.2, -1, .6], sink: 0, slide: 0 };
const set = (v: V3 | null, x: number, y: number, z: number): V3 => { if (!v) return [x, y, z]; v[0] = x; v[1] = y; v[2] = z; return v; };
const HL: V3 = [0, 0, 0], HR: V3 = [0, 0, 0];

/** Hips to crown, with some hair. */ const TALL = .92;
const recline = (hip: number) => { const d = hip - .2; return d < .26 ? .34 : d < .36 ? .2 : .13; }, headroom = (v: Vehicle, i: number) => { const s = v.spec.seats[i], h = v.spec.size[1]; return h > 2 ? 9 : h - .09 - Math.abs(s.pos[2]) * .1 - s.pos[1]; };
/** People in low cars are drawn up to 8 % smaller; nobody can tell through the glass and heads stay under the roof. */
export const seatScale = (v: Vehicle, i: number) => (v.spec.seats[i].pose === 'car' ? clamp(headroom(v, i) / (Math.cos(recline(v.spec.seats[i].pos[1])) * TALL), .92, 1) : 1);
/** Real steering wheel position when the vehicle model knows it. */
const steerOf = (v: Vehicle): V3 | undefined => (v as unknown as { model?: { asset?: { steer?: { pivot?: V3 } } } }).model?.asset?.steer?.pivot;
/** Where things are on this vehicle. Falls back to the proportions in its spec. */
function measure(v: Vehicle, seat: number, time: number): Fit {
  const s = v.spec.seats[seat], [, h, w] = v.spec.size, [sx, sy] = s.pos, f = fit, W = v.wheels, xf = W?.[0]?.x ?? v.spec.size[0] / 2 - .3, steer = v.steerAngle ?? 0; f.hands[0] = f.hands[1] = null; f.yaw = f.sink = f.slide = 0; f.knees = .12; f.elbows[0] = -.2; f.elbows[1] = -1; f.elbows[2] = .6;
  if (s.pose === 'car' || s.pose === 'cart') {
    const drop = clamp(sy - (s.pose === 'cart' ? .3 : .2), .16, .43), reachX = Math.sqrt(.74 * .74 - drop * drop) * (s.pose === 'cart' ? .82 : .98), press = seat === 0 ? clamp(v.throttle ?? 0, 0, 1) * .03 : 0; f.back = s.pose === 'cart' ? .1 : recline(sy); if (s.pose === 'car') { f.sink = clamp(Math.cos(f.back) * TALL * seatScale(v, seat) - headroom(v, seat), 0, .09); f.slide = .04; }
    set(f.feet[0], reachX - .06, -drop, -.13); set(f.feet[1], reachX + press, -drop + (seat === 0 ? .03 : 0), seat === 0 ? .1 : .13);
    if (seat === 0) { const turn = clamp((v.controls?.steer ?? 0) * 1.1, -1.1, 1.1), pivot = steerOf(v), wheel: V3 = pivot ? [clamp(pivot[0] - sx, .3, .56), clamp(pivot[1] - sy, .22, .5), clamp(pivot[2] - s.pos[2], -.12, .12)] : [.42, .4, 0], r = .165; for (const i of [0, 1]) { const a = (i ? 0 : Math.PI) + .12 * (i ? 1 : -1) + turn * .8; f.hands[i] = set(i ? HR : HL, wheel[0] - Math.sin(a) * r * .35 * -1, wheel[1] - Math.sin(a) * r * -.9 * -1, wheel[2] + Math.cos(a) * r); } f.elbows[2] = .9; }
  } else if (s.pose === 'bike' || s.pose === 'moto') {
    const moto = s.pose === 'moto', bx = xf - .16 - sx, by = h - (moto ? .06 : .03) - sy, half = w / 2 - .05, cs = Math.cos(steer), sn = Math.sin(steer); f.back = moto ? -.24 : -.2; f.knees = .3; f.elbows[2] = .8; f.elbows[1] = -.7;
    if (seat === 0) for (const i of [0, 1]) { const z = i ? half : -half; f.hands[i] = set(i ? HR : HL, bx - .05 - sn * z, by, cs * z); } else { f.back = -.12; f.hands[0] = set(HL, .36, .08, -.17); f.hands[1] = set(HR, .36, .08, .17); }
    if (moto) { set(f.feet[0], .02, -(sy - .36), -.2); set(f.feet[1], .02, -(sy - .36), .2); } else { const a = (v.stride ?? 0) * Math.PI * 2, cx = .1, cy = .3 - sy; for (const i of [0, 1]) { const q = a + (i ? 0 : Math.PI); set(f.feet[i], cx + Math.cos(q) * .165, cy - Math.sin(q) * .165 + .09, i ? .12 : -.12); } f.knees = .1; }
  } else if (v.spec.id === 'skateboard' || v.spec.cls === 'skateboard') {
    f.yaw = 1.25; f.back = 0; const top = h - sy, push = (v.stride ?? 0) < .5 && (v.throttle ?? 0) > .05 && (v.stride ?? 0) > 0 ? Math.sin((v.stride ?? 0) * 2 * Math.PI) : 0; set(f.feet[0], .2, top, 0); set(f.feet[1], -.22, top, 0); if (push > 0) { const u = (v.stride ?? 0) * 2; set(f.feet[1], .28 - u * .75, top - .06 * push, .2); } f.knees = .35; void time;
  } else { const bx = xf - .08 - sx, by = h - sy, half = w / 2 - .05, cs = Math.cos(steer), sn = Math.sin(steer), deck = .17 - sy; f.back = -.03; for (const i of [0, 1]) { const z = i ? half : -half; f.hands[i] = set(i ? HR : HL, bx - .04 - sn * z, by, cs * z); } set(f.feet[0], .14, deck, -.03); set(f.feet[1], -.17, deck, .05); f.yaw = .22; f.knees = .1; f.elbows[1] = -.9; }
  return f;
}
const stand = new Pose(), sat = new Pose(), shape = new Body();
const breathe = (t: number) => Math.sin(t * 1.7) * .012;

export function seatPose(a: Animator, d: Drive, dt: number, bones: readonly number[]) {
  const { bank, time } = a, v = d.vehicle!, seat = v.spec.seats[d.seat], o = a.body, P = o.p, rest = a.rest, f = measure(v, d.seat, time), stands = seat.pose === 'stand'; void dt;
  // 1. torso and limbs roughly right from a clip, then placed
  if (stands) sample(a.pose, bank.get('idle2', rest.sex), time, 1, ALL, true); else if (d.seat === 0 && seat.pose !== 'bike' && seat.pose !== 'moto') sample(a.pose, bank.get('drive'), time, 1, ALL, true); else sample(a.pose, bank.get('sit', rest.sex), time, 1, ALL, true); settle(a.pose, ALL);
  fk(rest, a.pose, o, ALL); pin(o, (SEAT_DROP - f.sink) / d.fit); shift(o, f.slide, 0, 0); lean(o, f, v, stands, time);
  limbs(a, o, f, d.fit);
  if (d.enter >= 1) { unfk(rest, o, a.pose, ALL); return; }
  // 2. climbing in: from standing at the door to the pose above, leading with the inner foot
  unfk(rest, o, sat, ALL); shape.copy(o); const e = d.enter, side = seat.side, two = seat.pose === 'bike' || seat.pose === 'moto' || stands, S = seat.pos, u = ease((e - (two ? .1 : .22)) / (two ? .6 : .55)), low = two ? 0 : Math.sin(clamp((e - .1) / .8, 0, 1) * Math.PI);
  sample(stand, bank.get('idle1', rest.sex), time, 1, ALL, true); settle(stand, ALL); a.pose.copy(stand); mix(a.pose, sat, ease((e - .25) / .7), ALL, null, 0); fk(rest, a.pose, o, ALL);
  // hips travel from the door point to the seat; root is the seat, so the start is an offset
  const hip = rest.hip * .97, x0 = d.door.x - S[0], z0 = d.door.z - S[2], y0 = d.door.y + hip - S[1] + SEAT_DROP, hop = two ? Math.sin(clamp(e, 0, 1) * Math.PI) * .1 : 0, hx = x0 * (1 - u), hz = z0 * (1 - u), hy = y0 + (SEAT_DROP - y0) * ease((e - .15) / .7) + hop; shift(o, hx - P[0], hy - P[1], hz - P[2]);
  if (low > 0) { axis(0, 0, 1, -.62 * low); spin(o, B.spine1); axis(1, 0, 0, -side * .34 * low); spin(o, B.spine); axis(0, 0, 1, .3 * low); spin(o, B.neck); }
  const floor = d.door.y - S[1] + SEAT_DROP + rest.ankle, first = side > 0 ? 0 : 1;
  for (const i of [0, 1]) { const L = SIDE[i], t = i === first ? ease((e - .06) / .42) : ease((e - .5) / .42), sx = x0 + (i === first ? .05 : -.05), sz = z0 + L.z * .1, C = L.foot * 3, tx = shape.p[C], ty = shape.p[C + 1], tz = shape.p[C + 2], arcY = Math.sin(t * Math.PI) * (two ? (i === first ? .42 : .08) : .2); reach(o, L.thigh, L.calf, L.foot, sx + (tx - sx) * t, floor + (ty - floor) * t + arcY, sz + (tz - sz) * t, 1, .5, L.z * .15); }
  // near hand on the door frame or bars
  const N = SIDE[side > 0 ? 1 : 0], hold = Math.sin(clamp(e / .85, 0, 1) * Math.PI); if (hold > .05) { const hw = v.spec.size[2] / 2, y = two ? f.hands[0]?.[1] ?? .2 : Math.min(v.spec.size[1] - .08, S[1] + .75) - S[1]; reach(o, N.arm, N.fore, N.hand, two ? .35 : .34, y + SEAT_DROP, two ? side * .15 : side * (hw - Math.abs(S[2])) + 0, -.2, -.6, side, hold * .85, false); }
  unfk(rest, o, a.pose, ALL); void bones;
}
/** Put the hips at height y above the root, x = z = 0. */
function pin(o: Body, y: number) { const P = o.p; shift(o, -P[0], y - P[1], -P[2]); }
function lean(o: Body, f: Fit, v: Vehicle, stands: boolean, time: number) {
  if (f.yaw) { axis(0, 1, 0, -f.yaw); spin(o, B.pelvis); axis(0, 1, 0, f.yaw * .55); spin(o, B.chest); axis(0, 1, 0, f.yaw * .4); spin(o, B.neck); }
  // bring the trunk from wherever the clip has it to the wanted slope
  const P = o.p, c = B.neck * 3, now = Math.atan2(-(P[c] - P[0]), P[c + 1] - P[1]); axis(0, 0, 1, f.back + breathe(time) - now); if (!stands) spin(o, B.pelvis); else { axis(0, 0, 1, f.back + breathe(time)); spin(o, B.spine); }
  const level = f.back * .8; if (Math.abs(level) > .02) { axis(0, 0, 1, -level); spin(o, B.neck); } const g = clamp((v.lean ?? 0) * .35, -.25, .25); if (g) { axis(1, 0, 0, -g); spin(o, B.neck); }
}
function limbs(a: Animator, o: Body, f: Fit, k: number) {
  const up = SEAT_DROP; for (const i of [0, 1]) {
    const L = SIDE[i], t = f.feet[i]; reach(o, L.thigh, L.calf, L.foot, t[0] / k, (up + t[1]) / k + a.rest.ankle * .9, t[2] / k, 1, .75, L.z * f.knees, 1, false); level(o, L.foot, L.toe, f.yaw, L.z);
    const h = f.hands[i]; if (h) { reach(o, L.arm, L.fore, L.hand, h[0] / k - .06, (up + h[1]) / k + .02, h[2] / k, f.elbows[0], f.elbows[1], L.z * f.elbows[2], 1, false); grip(o, i); }
  }
}
/** Point the foot forward and flat, slightly turned out. */
function level(o: Body, foot: number, toe: number, yaw: number, z: number) { const P = o.p, x = P[toe * 3] - P[foot * 3], y = P[toe * 3 + 1] - P[foot * 3 + 1], w = P[toe * 3 + 2] - P[foot * 3 + 2], l = Math.hypot(x, w), a = Math.atan2(w, x), want = yaw + z * .1, d = Math.atan2(Math.sin(want - a), Math.cos(want - a)); axis(0, 1, 0, -d); spin(o, foot); const pitch = Math.atan2(y, l) + .42; axis(-Math.sin(want), 0, Math.cos(want), clamp(-pitch, -1.2, 1.2)); spin(o, foot); }
/** Close the fingers round a bar. */
export function grip(o: Body, i: number, much = .75) { const s = i ? 'R' : 'L'; for (const n of ['i', 'm', 'r', 'p']) for (let j = 0; j < 3; j++) { const b = B[`${n}${j}${s}`], q = b * 4, x = o.q[q], y = o.q[q + 1], z = o.q[q + 2], w = o.q[q + 3]; axis(2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y), much); spin(o, b, b + 3 - j); } }
