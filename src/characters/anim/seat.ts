/**
 * Sitting, riding and climbing in. The root of a seated person is its seat (SEAT_DROP below the hips) in vehicle space, facing +X.
 * Poses are built from where the hands and feet have to be, so they fit any vehicle the specs describe.
 */
import { Quaternion, Vector3 } from 'three';
import type { Vehicle } from '../../core/types';
import { arc, axis, Body, fk, mix, Pose, reach, sample, settle, shift, spin, unfk } from '../rig/pose';
import { ALL, B, SIDE } from '../rig/skeleton';
import type { Animator, Drive } from './animator';

/** Distance from the hips down to `Character.object` while seated. */
export const SEAT_DROP = .75;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), ease = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
type V3 = [number, number, number];
/** Contact points relative to the hips (vehicle axes): hands, feet, and how the torso sits. */
interface Fit { hands: [V3 | null, V3 | null]; feet: [V3, V3]; /** lean back + / forward - (rad) */ back: number; /** sideways stance (rad) */ yaw: number; knees: number; elbows: V3; /** sink into the seat so the head clears a low roof */ sink: number; slide: number; /** sideways shift of the hips */ aside: number; /** hands close round something */ fists: boolean }
const fit: Fit = { hands: [null, null], feet: [[0, 0, 0], [0, 0, 0]], back: 0, yaw: 0, knees: .12, elbows: [-.2, -1, .6], sink: 0, slide: 0, aside: 0, fists: true };
const set = (v: V3 | null, x: number, y: number, z: number): V3 => { if (!v) return [x, y, z]; v[0] = x; v[1] = y; v[2] = z; return v; };
const HL: V3 = [0, 0, 0], HR: V3 = [0, 0, 0];

/** Hips to crown, with some hair. */ const TALL = .92;
const recline = (hip: number) => { const d = hip - .2; return d < .26 ? .34 : d < .36 ? .2 : .13; }, headroom = (v: Vehicle, i: number) => { const s = v.spec.seats[i], h = v.spec.size[1]; return h > 2 ? 9 : h - .09 - Math.abs(s.pos[2]) * .1 - s.pos[1]; };
/** People in low cars are drawn up to 8 % smaller; nobody can tell through the glass and heads stay under the roof. */
export const seatScale = (v: Vehicle, i: number) => (v.spec.seats[i].pose === 'car' ? clamp(headroom(v, i) / (Math.cos(recline(v.spec.seats[i].pos[1])) * TALL), .92, 1) : 1);
/** Real steering wheel position when the vehicle model knows it. */
const steerOf = (v: Vehicle): V3 | undefined => (v as unknown as { model?: { asset?: { steer?: { pivot?: V3 } } } }).model?.asset?.steer?.pivot;
/** Where things are on this vehicle. Falls back to the proportions in its spec. */
function measure(v: Vehicle, seat: number, r: Ride): Fit {
  const s = v.spec.seats[seat], [, h, w] = v.spec.size, [sx, sy] = s.pos, f = fit, W = v.wheels, xf = W?.[0]?.x ?? v.spec.size[0] / 2 - .3, steer = v.steerAngle ?? 0; f.hands[0] = f.hands[1] = null; f.yaw = f.sink = f.slide = f.aside = 0; f.fists = true; f.knees = .12; f.elbows[0] = -.2; f.elbows[1] = -1; f.elbows[2] = .6;
  if (s.pose === 'car' || s.pose === 'cart') {
    const drop = clamp(sy - (s.pose === 'cart' ? .3 : .2), .16, .43), reachX = Math.sqrt(.74 * .74 - drop * drop) * (s.pose === 'cart' ? .82 : .98), press = seat === 0 ? clamp(v.throttle ?? 0, 0, 1) * .03 : 0; f.back = s.pose === 'cart' ? .1 : recline(sy); if (s.pose === 'car') { f.sink = clamp(Math.cos(f.back) * TALL * seatScale(v, seat) - headroom(v, seat), 0, .09); f.slide = .04; }
    set(f.feet[0], reachX - .06, -drop, -.13); set(f.feet[1], reachX + press, -drop + (seat === 0 ? .03 : 0), seat === 0 ? .1 : .13);
    if (seat === 0) { const turn = clamp((v.controls?.steer ?? 0) * 1.1, -1.1, 1.1), pivot = steerOf(v), wheel: V3 = pivot ? [clamp(pivot[0] - sx, .3, .56), clamp(pivot[1] - sy, .22, .5), clamp(pivot[2] - s.pos[2], -.12, .12)] : [.42, .4, 0], r = .165; for (const i of [0, 1]) { const a = (i ? 0 : Math.PI) + .12 * (i ? 1 : -1) + turn * .8; f.hands[i] = set(i ? HR : HL, wheel[0] - Math.sin(a) * r * .35 * -1, wheel[1] - Math.sin(a) * r * -.9 * -1, wheel[2] + Math.cos(a) * r); } f.elbows[2] = .9; }
  } else if (s.pose === 'bike' || s.pose === 'moto') {
    const moto = s.pose === 'moto', bx = xf - .16 - sx, by = h - (moto ? .06 : .03) - sy, half = w / 2 - .05, cs = Math.cos(steer), sn = Math.sin(steer); f.back = moto ? -.24 : -.2; f.knees = .3; f.elbows[2] = .8; f.elbows[1] = -.7;
    if (seat === 0) for (const i of [0, 1]) { const z = i ? half : -half; f.hands[i] = set(i ? HR : HL, bx - .05 - sn * z, by, cs * z); } else { f.back = -.12; f.hands[0] = set(HL, .36, .08, -.17); f.hands[1] = set(HR, .36, .08, .17); }
    if (moto) { set(f.feet[0], .02, -(sy - .36), -.2); set(f.feet[1], .02, -(sy - .36), .2); } else { const a = (v.stride ?? 0) * Math.PI * 2, cx = .1, cy = .3 - sy; for (const i of [0, 1]) { const q = a + (i ? 0 : Math.PI); set(f.feet[i], cx + Math.cos(q) * .165, cy - Math.sin(q) * .165 + .09, i ? .12 : -.12); } f.knees = .1; }
    // standing still: left foot on the ground, hips towards it. In the air: up off the saddle
    if (seat === 0 && r.down > .01) { const k = ease(r.down), t = f.feet[0], out = Math.sin(k * Math.PI) * .1; set(t, t[0] + (.1 - t[0]) * k, t[1] + (-sy + .01 - t[1]) * k, t[2] + (-.33 - t[2]) * k - out); f.aside = -.05 * k; f.sink = (moto ? .02 : .05) * k; f.slide = .05 * k; } f.sink -= r.squat * .07;
  } else if (v.spec.cls === 'skateboard') {
    // side-on, left foot in front, knees soft, arms out for balance. The back foot pushes: off the deck, along the ground, and back up
    const w = push(r.kick), top = .118 - sy, k = ease(r.down) * (1 - w), wide = Math.min(1, Math.abs(steer) * 3 + r.squat * .7); f.yaw = 1.22 - .7 * w - .3 * k; f.back = -.1 - .2 * w - .12 * r.squat; f.sink = .09 + .05 * w + .05 * k + .2 * r.squat; f.aside = .07 * k; f.knees = .3; f.fists = false; f.elbows[0] = -.1; f.elbows[1] = -1; f.elbows[2] = .5;
    set(f.feet[0], .22, top, -.01); const b = set(f.feet[1], -.23, top, .01); if (w > 0) { b[0] += (.3 - .86 * ease((r.kick - .06) / .42) + .23) * w; b[1] += (-sy - top + .015) * w; b[2] += .19 * w; } if (k > 0) { b[0] += .25 * k; b[1] += (-sy - top + .01) * k; b[2] += .26 * k; }
    f.hands[0] = set(HL, .37 + .08 * wide - .2 * w, -.06 + .3 * wide, -.14 - .14 * w); f.hands[1] = set(HR, -.33 + .56 * w - .08 * wide, -.07 + .28 * wide, .1 + .2 * w);
  } else {
    const bx = xf - .08 - sx, by = h - sy, half = w / 2 - .05, cs = Math.cos(steer), sn = Math.sin(steer), deck = .17 - sy, u = push(r.kick), k = ease(r.down) * (1 - u); f.back = -.06 - .1 * u - .1 * r.squat; f.sink = .045 + .06 * u + .09 * k + .16 * r.squat; for (const i of [0, 1]) { const z = i ? half : -half; f.hands[i] = set(i ? HR : HL, bx - .04 - sn * z, by, cs * z); } f.yaw = .22 * (1 - u); f.knees = .12; f.elbows[1] = -.9; f.aside = .08 * k;
    set(f.feet[0], .14, deck, -.03); const b = set(f.feet[1], -.17, deck, .05); if (u > 0) { b[0] += (.32 - .84 * ease((r.kick - .06) / .42) + .17) * u; b[1] += (-sy - deck + .015) * u; b[2] += .2 * u; } if (k > 0) { b[0] += .2 * k; b[1] += (-sy - deck + .01) * k; b[2] += .24 * k; }
  }
  return f;
}
/** What a rider's body remembers from frame to frame. `down`: a foot on the ground, 0..1. `kick`: 0..1 through one push with the back foot. `squat`: before a hop and in the air. */
export interface Ride { down: number; kick: number; squat: number; of: Vehicle | null }
/** How much of the push is on the ground at this point of it. */ const push = (k: number) => ease(k / .1) * (1 - ease((k - .44) / .2));
function rider(a: Animator, d: Drive, dt: number): Ride {
  const r = a.ride, v = d.vehicle!; if (r.of !== v) { r.of = v; r.down = 1; r.kick = r.squat = 0; } const sp = Math.abs(v.speed), th = v.throttle ?? 0, near = (x: number, to: number, k: number) => x + (to - x) * (1 - Math.exp(-k * dt)); r.down = near(r.down, sp < (r.down > .5 ? .9 : .35) && (th < .05 || sp < .15) ? 1 : 0, r.down < .5 ? 7 : 11); if (r.down < .004) r.down = 0;
  // a board tells us its strokes; a scooter gets two kicks before the motor takes over
  if (v.spec.cls === 'skateboard') r.kick = th > .05 || (v.stride ?? 0) > .02 ? v.stride ?? 0 : 0; else if (v.spec.cls === 'scooter') { if (r.kick > 0 || (th > .1 && sp > .1 && sp < 3.2)) { r.kick += dt * 1.5; if (r.kick >= 1) r.kick = 0; } } else r.kick = 0;
  r.squat = near(r.squat, (v.airTime ?? 0) > .06 ? .75 : v.controls?.handbrake && sp > 1 && v.spec.cls === 'skateboard' ? 1 : 0, 12); return r;
}
const stand = new Pose(), sat = new Pose(), shape = new Body();
const breathe = (t: number) => Math.sin(t * 1.7) * .012;

export function seatPose(a: Animator, d: Drive, dt: number, bones: readonly number[]) {
  const { bank, time } = a, v = d.vehicle!, seat = v.spec.seats[d.seat], o = a.body, P = o.p, rest = a.rest, f = measure(v, d.seat, rider(a, d, dt)), stands = seat.pose === 'stand';
  // 1. torso and limbs roughly right from a clip, then placed
  if (stands) sample(a.pose, bank.get('idle2', rest.sex), time, 1, ALL, true); else if (d.seat === 0 && seat.pose !== 'bike' && seat.pose !== 'moto') sample(a.pose, bank.get('drive'), time, 1, ALL, true); else sample(a.pose, bank.get('sit', rest.sex), time, 1, ALL, true); settle(a.pose, ALL);
  fk(rest, a.pose, o, ALL); pin(o, (SEAT_DROP - f.sink) / d.fit); shift(o, f.slide, 0, f.aside); lean(o, f, v, stands, time);
  limbs(a, o, f, d.fit);
  if (d.enter >= 1) { unfk(rest, o, a.pose, ALL); soften(a, dt); return; }
  climbIn(a, d, f, stands); soften(a, dt); void bones;
}
/** Hide the change from whatever the body did before. */
function soften(a: Animator, dt: number) { if (!a.blending) return; a.bridged(dt, ALL); fk(a.rest, a.pose, a.body, ALL); }
/** Edge of the door right now, vehicle space, so a hand can hold on to it. */
function leaf(v: Vehicle, i: number): V3 | null { const m = (v as unknown as { model?: { asset?: { doors?: ({ at: V3; open: number } | null)[] }; doorV?: number[] } }).model, h = m?.asset?.doors?.[i]; if (!h) return null; const k = m?.doorV?.[i] ?? 0, t = h.open * k * k * (3 - 2 * k), L = 1.16; LEAF[0] = h.at[0] - Math.cos(t) * L; LEAF[2] = h.at[2] + Math.sin(t) * L; return LEAF; }
const LEAF: V3 = [0, 0, 0], tilt = new Quaternion(), up = new Vector3();
/** From standing beside the vehicle (d.enter = 0: exactly the spot and heading in d.door and d.turn) to the pose already in `o`. Backwards it is climbing out. */
function climbIn(a: Animator, d: Drive, f: Fit, stands: boolean) {
  const { bank, time } = a, v = d.vehicle!, seat = v.spec.seats[d.seat], S = seat.pos, o = a.body, P = o.p, rest = a.rest, k = d.fit, e = d.enter, two = seat.pose === 'bike' || seat.pose === 'moto' || stands, saddle = two && !stands, turn = d.turn ?? 0;
  unfk(rest, o, sat, ALL); shape.copy(o); const x0 = (d.door.x - S[0]) / k, y0 = (d.door.y - S[1] + SEAT_DROP) / k, z0 = (d.door.z - S[2]) / k, side = Math.abs(z0) < .15 ? seat.side : Math.sign(z0), far = !two && Math.abs(z0) > v.spec.size[2] / 2 + .6;
  sample(stand, bank.get('idle1', rest.sex), time, 1, ALL, true); settle(stand, ALL); a.pose.copy(stand); mix(a.pose, sat, two ? ease((e - .12) / .7) : ease((e - .22) / .62), ALL, null, 0); fk(rest, a.pose, o, ALL);
  // face the way they stood, then along the vehicle; upright while the feet are on the ground, whatever the slope of the vehicle
  const yaw = turn * (1 - ease((e - .04) / (two ? .55 : .5))), lean = 1 - ease((e - .1) / .6); if (yaw) { axis(0, 1, 0, -yaw); spin(o, B.pelvis); } if (lean > 0) { up.set(0, 1, 0).applyQuaternion(tilt.copy(v.object.quaternion).invert()); arc(0, 1, 0, up.x, up.y, up.z, lean); spin(o, B.pelvis); }
  // hips: along the car and down first, then in under the roof; astride in one go
  const hip = rest.hip * .97, seatY = shape.p[1], ux = two ? ease((e - .06) / .62) : ease((e - .1) / .5), uz = two ? ease((e - .1) / .6) : ease((e - .2) / .6), uy = two ? ease((e - .2) / .7) : ease((e - .08) / .52), rise = saddle ? Math.sin(clamp((e - .1) / .8, 0, 1) * Math.PI) * .09 : 0, low = two ? 0 : Math.sin(clamp((e - .06) / .84, 0, 1) * Math.PI) * (v.spec.size[1] > 2 ? .35 : 1);
  const hx = x0 * (1 - ux) + shape.p[0] * ux, hz = z0 * (1 - uz) + shape.p[2] * uz, hy = (y0 + hip) * (1 - uy) + seatY * uy + rise; shift(o, hx - P[0], hy - P[1], hz - P[2]); if (saddle && e < .85) { axis(0, 0, 1, -.42 * Math.sin(ease(e / .85) * Math.PI)); spin(o, B.spine1); } if (low > 0) { axis(0, 0, 1, -.5 * low); spin(o, B.spine1); axis(1, 0, 0, -side * .42 * low); spin(o, B.spine); axis(0, 0, 1, .16 * low); spin(o, B.neck); }
  // feet: the inner one leads. It goes over the saddle, or onto the deck, or into the footwell
  const first = side > 0 ? 0 : 1, floor = y0 + rest.ankle, cs = Math.cos(turn), sn = Math.sin(turn);
  for (const i of [0, 1]) {
    const L = SIDE[i], lead = i === first, t = lead ? ease((e - .06) / (saddle ? .56 : .42)) : ease((e - (two ? .42 : .4)) / .42), fx = lead ? .05 : -.05, fz = L.z * .1, sx = x0 + fx * cs - fz * sn, sz = z0 + fx * sn + fz * cs, C = L.foot * 3, tx = shape.p[C], ty = shape.p[C + 1], tz = shape.p[C + 2], s = Math.sin(t * Math.PI), over = lead && saddle ? Math.max(.3, SEAT_DROP + .1 - (floor + ty) / 2) * s /* above the saddle half way */ : s * (two ? .07 : .17), back = lead && saddle ? -.66 * s : 0;
    reach(o, L.thigh, L.calf, L.foot, sx + (tx - sx) * t + back, floor + (ty - floor) * t + over, sz + (tz - sz) * t, 1, .5, L.z * (lead && saddle ? .7 : .15));
  }
  // hands: on the bars as soon as they are near; at a car the outer hand pulls the door, then holds the frame while the body goes in
  if (two && f.fists) { const w = ease((e - .02) / .3); for (const i of [0, 1]) { const h = f.hands[i], L = SIDE[i]; if (h) reach(o, L.arm, L.fore, L.hand, h[0] / k - .06, (SEAT_DROP + h[1]) / k + .02, h[2] / k, f.elbows[0], f.elbows[1], L.z * f.elbows[2], i === first ? ease((e - .1) / .35) : w, false); } }
  else if (!two && !far) { const N = SIDE[side > 0 ? 1 : 0], edge = leaf(v, d.seat), pull = 1 - ease((e - .12) / .2), hold = Math.sin(clamp((e - .1) / .7, 0, 1) * Math.PI); if (edge && pull > .02) reach(o, N.arm, N.fore, N.hand, (edge[0] - S[0]) / k, (1.02 - S[1] + SEAT_DROP) / k, (edge[2] - S[2]) / k + side * .03, -.2, -1, side * .6, pull * .9, false); if (hold > .05 && e > .2) reach(o, N.arm, N.fore, N.hand, .36, (Math.min(v.spec.size[1] - .12, S[1] + .62) - S[1] + SEAT_DROP) / k, side * (v.spec.size[2] / 2 - Math.abs(S[2]) - .04) / k, -.2, -.6, side, hold * .8, false); }
  unfk(rest, o, a.pose, ALL);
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
    const h = f.hands[i]; if (h) { reach(o, L.arm, L.fore, L.hand, h[0] / k - .06, (up + h[1]) / k + .02, h[2] / k, f.elbows[0], f.elbows[1], L.z * f.elbows[2], 1, false); if (f.fists) grip(o, i); }
  }
}
/** Point the foot forward and flat, slightly turned out. */
function level(o: Body, foot: number, toe: number, yaw: number, z: number) { const P = o.p, x = P[toe * 3] - P[foot * 3], y = P[toe * 3 + 1] - P[foot * 3 + 1], w = P[toe * 3 + 2] - P[foot * 3 + 2], l = Math.hypot(x, w), a = Math.atan2(w, x), want = yaw + z * .1, d = Math.atan2(Math.sin(want - a), Math.cos(want - a)); axis(0, 1, 0, -d); spin(o, foot); const pitch = Math.atan2(y, l) + .42; axis(-Math.sin(want), 0, Math.cos(want), clamp(-pitch, -1.2, 1.2)); spin(o, foot); }
/** Close the fingers round a bar. */
export function grip(o: Body, i: number, much = .75) { const s = i ? 'R' : 'L'; for (const n of ['i', 'm', 'r', 'p']) for (let j = 0; j < 3; j++) { const b = B[`${n}${j}${s}`], q = b * 4, x = o.q[q], y = o.q[q + 1], z = o.q[q + 2], w = o.q[q + 3]; axis(2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y), much); spin(o, b, b + 3 - j); } }
