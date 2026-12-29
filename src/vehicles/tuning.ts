/**
 * All handling numbers, one row per spec id. Start from a class preset and override what makes the vehicle itself.
 * Change a row, reload, drive: nothing else depends on these values. Engine power, drag, spring rates and inertia are derived.
 */
import type { VehicleSpec } from '../core/types';
import { gearSpeeds, solvePower, type DriveSpec, type EngineKind } from './drivetrain';

export interface Tune {
  /** car = 4 wheels; bike and board use the lean model. */ kind: 'car' | 'bike' | 'board';
  // geometry (m)
  /** front / rear axle x */ axle: [number, number]; /** half track */ track: number; radius: number; tyre: number; /** ground to floor */ clear: number;
  /** centre of mass: x forward, y above ground */ com: [number, number];
  // suspension
  /** body bounce frequency, Hz: 1.2 floaty, 1.6 normal, 2.4 race */ ride: number; /** damping ratio */ damp: number; /** bump travel before the stops, m */ bump: number;
  /** anti-roll bar, fraction of spring rate */ arb: number;
  /** 0 = cornering force acts at the road (full roll), 1 = at the centre of mass (none) */ flat: number; /** same for squat and dive */ level: number;
  // tyres
  /** friction coefficient on dry asphalt */ grip: number; /** grip left in a full slide */ slide: number; /** slip angle of peak grip, degrees */ peak: number; /** rear grip relative to front; < 1 = tail-happy */ rear: number; /** 0 road tyres, 1 all-terrain */ offroad: number; /** two-wheelers without a big engine: sine of the steepest slope the rider still gets up at a crawl, on foot power; 0 = engine only */ climb: number;
  // engine and gearbox
  engine: EngineKind; gears: number; /** first gear tops out at this fraction of top speed */ first: number; /** s per change */ shift: number; /** drive to the front axle, 0 rwd, 1 fwd */ front: number;
  /** [target m/s, seconds] from standstill; power is solved from this */ sprint: [number, number]; /** m/s */ reverse: number; /** four-wheelers: extra push while boosting, m/s² (two-wheelers get 40% more power instead) */ boost: number;
  // brakes and electronics
  /** g */ brake: number; /** 0..1 */ abs: number; /** traction control 0..1 */ tc: number; /** stability control 0..1 */ esc: number;
  // steering
  /** full lock, degrees */ lock: number; /** full deflections per second, in and out */ turnIn: number; turnOut: number; /** how much of the grip full steering asks for at speed: < 1 calm, > 1 can overdrive the front */ bite: number; /** automatic opposite lock 0..1 */ counter: number;
  /** roll angle (rad) where the anti-rollover help starts */ tip: number; /** N per (m/s)² */ downforce: number;
  /** impact resistance, 1 = family car */ tough: number;
  // two-wheelers and boards
  /** tightest turn, m */ tight: number; /** deg */ lean: number; /** lean response, 1/s */ flick: number; /** m/s upward */ hop: number; /** rad, 0 = cannot */ wheelie: number; /** m/s of impact that throws the rider */ throwAt: number;
}

const car: Tune = {
  kind: 'car', axle: [1.38, -1.36], track: .78, radius: .33, tyre: .22, clear: .22, com: [.08, .52],
  ride: 1.55, damp: .42, bump: .13, arb: .45, flat: .34, level: .3,
  grip: 1.06, slide: .8, peak: 7.5, rear: 1.05, offroad: .3, climb: 0,
  engine: 'petrol', gears: 5, first: .27, shift: .22, front: 1, sprint: [26.8, 8.2], reverse: 9, boost: 2.8,
  brake: 1.05, abs: 1, tc: .7, esc: .75, lock: 37, turnIn: 3.6, turnOut: 5.5, bite: .95, counter: .45, tip: .2, downforce: 0, tough: 1,
  tight: 3, lean: 0, flick: 0, hop: 0, wheelie: 0, throwAt: 99,
};
const bike: Tune = {
  ...car, kind: 'bike', axle: [.52, -.52], track: 0, radius: .33, tyre: .05, clear: .26, com: [-.05, .75], ride: 3, damp: .6, bump: .08, arb: 0,
  grip: .95, slide: .75, peak: 7, rear: 1, offroad: .5, climb: .36, engine: 'human', gears: 1, first: 1, shift: 0, front: 0, sprint: [8, 3.3], reverse: 1.4,
  brake: .62, abs: 1, tc: 1, lock: 45, turnIn: 5, turnOut: 7, bite: .8, tough: .35, tight: 2, lean: 32, flick: 8, hop: 2.9, wheelie: .5, throwAt: 4.6,
};
const TUNES: Record<string, Partial<Tune> & { base?: Tune }> = {
  sedan: {},
  compact: { axle: [1.2, -1.2], track: .75, radius: .31, com: [.1, .53], ride: 1.65, sprint: [26.8, 9.2], lock: 39, turnIn: 4, grip: 1.03, shift: .25, tough: .9 },
  ev: { axle: [1.47, -1.45], track: .83, radius: .35, com: [0, .44], ride: 1.6, flat: .55, engine: 'electric', gears: 1, first: 1, shift: 0, front: .45, sprint: [26.8, 4.4], grip: 1.12, brake: 1.08, tc: .95, tough: 1.1 },
  suv: { axle: [1.42, -1.4], track: .82, radius: .37, tyre: .25, clear: .28, com: [.06, .7], ride: 1.35, bump: .17, arb: .5, flat: .35, sprint: [26.8, 8.6], front: .45, grip: 1, offroad: .65, turnIn: 3.2, tip: .17, tough: 1.25 },
  pickup: { axle: [1.72, -1.72], track: .84, radius: .39, tyre: .27, clear: .3, com: [.22, .72], ride: 1.45, bump: .18, arb: .4, flat: .32, sprint: [26.8, 8.3], front: 0, grip: .98, rear: .97, offroad: .7, tc: .7, esc: .65, lock: 36, turnIn: 3.1, counter: .5, tip: .17, tough: 1.35 },
  sports: { axle: [1.32, -1.3], track: .83, radius: .34, tyre: .29, clear: .16, com: [-.12, .4], ride: 2.1, damp: .55, bump: .09, arb: .8, flat: .55, sprint: [26.8, 4.1], gears: 6, first: .25, shift: .09, front: 0, grip: 1.26, slide: .84, peak: 8, rear: 1, offroad: 0, brake: 1.25, tc: .3, esc: .35, lock: 38, turnIn: 4.6, turnOut: 7, bite: 1.05, counter: .65, downforce: .45, boost: 3.6, tough: .9 },
  van: { axle: [1.85, -1.75], track: .86, radius: .35, clear: .24, com: [.15, .86], ride: 1.3, bump: .16, arb: .45, flat: .3, sprint: [26.8, 12.5], front: 0, grip: .94, rear: 1.05, esc: .8, turnIn: 2.7, bite: .85, lock: 39, tip: .15, tough: 1.35, brake: .95 },
  icecream: { axle: [1.75, -1.7], track: .88, radius: .35, clear: .26, com: [0, 1], ride: 1.12, damp: .32, bump: .18, arb: .3, flat: .26, sprint: [22, 13.5], gears: 4, front: 0, grip: .9, rear: 1.06, esc: .8, turnIn: 2.5, bite: .8, lock: 40, tip: .16, tough: 1.4, brake: .9 },
  shuttle: { axle: [3.3, -2.5], track: 1.04, radius: .48, tyre: .3, clear: .32, com: [0, 1.15], ride: 1.05, damp: .34, bump: .2, arb: .4, flat: .28, engine: 'diesel', gears: 5, first: .22, shift: .38, front: 0, sprint: [20, 16.5], reverse: 5, boost: 1.4, grip: .9, rear: 1.08, brake: .82, esc: .85, lock: 44, turnIn: 1.9, turnOut: 2.8, bite: .78, tip: .13, tough: 2.4 },
  firetruck: { axle: [2.7, -2.1], track: 1.04, radius: .52, tyre: .32, clear: .36, com: [.05, 1.2], ride: 1.15, damp: .4, bump: .2, arb: .6, flat: .32, engine: 'diesel', gears: 6, first: .18, shift: .32, front: 0, sprint: [26.8, 20], reverse: 6, boost: 1.5, grip: .94, rear: 1.08, brake: .86, esc: .85, lock: 42, turnIn: 2, turnOut: 3, bite: .82, tip: .13, tough: 3.4 },
  cruiser: { axle: [1.47, -1.45], track: .83, radius: .35, tyre: .25, com: [.06, .5], ride: 1.8, damp: .5, arb: .65, flat: .48, sprint: [26.8, 5.4], gears: 6, first: .23, shift: .14, front: .35, grip: 1.15, rear: 1.02, brake: 1.14, tc: .55, esc: .55, turnIn: 4, counter: .55, tough: 1.55 },
  golfcart: { axle: [.82, -.8], track: .46, radius: .23, tyre: .19, clear: .2, com: [-.08, .57], ride: 1.75, damp: .26, bump: .1, arb: .25, flat: .12, engine: 'electric', gears: 1, first: 1, shift: 0, front: 0, sprint: [10, 5], reverse: 4, grip: .92, rear: 1, peak: 9, offroad: .8, brake: .75, abs: 0, tc: .4, esc: .2, lock: 42, turnIn: 5, turnOut: 7, bite: 1.05, counter: .2, tip: .34, tough: .55 },
  utility: { axle: [1, -.98], track: .52, radius: .27, tyre: .22, clear: .22, com: [-.02, .6], ride: 1.6, damp: .3, bump: .12, arb: .3, flat: .16, engine: 'electric', gears: 1, first: 1, shift: 0, front: 0, sprint: [10, 4.4], reverse: 4.5, grip: .93, peak: 9, offroad: .85, brake: .8, abs: 0, tc: .5, esc: .3, lock: 41, turnIn: 4.6, turnOut: 6.5, counter: .25, tip: .3, tough: .7 },
  bicycle: { base: bike },
  ebike: { base: bike, axle: [.54, -.54], engine: 'electric', first: 1, sprint: [11, 3.8], radius: .34, tyre: .07, lean: 34, hop: 2.4, throwAt: 4.8 },
  scooter: { base: bike, kind: 'board', axle: [.42, -.42], radius: .11, clear: .16, com: [0, .7], ride: 4, bump: .05, engine: 'electric', sprint: [8, 2.5], brake: .55, grip: .85, offroad: .1, tight: 1.6, lean: 16, flick: 9, hop: 2.2, wheelie: 0, throwAt: 3.8, tough: .3 },
  skateboard: { base: bike, kind: 'board', axle: [.32, -.32], radius: .04, tyre: .05, clear: .07, com: [0, .55], ride: 5, bump: .03, sprint: [6, 2.82], brake: .4, grip: .85, offroad: 0, climb: .24, reverse: .8, tight: 2.4, lean: 12, flick: 7, hop: 3.6, wheelie: 0, throwAt: 3.4, tough: .5 },
  motorcycle: { base: bike, axle: [.72, -.7], radius: .32, tyre: .17, clear: .24, com: [-.02, .62], ride: 2.2, damp: .5, bump: .11, engine: 'petrol', gears: 6, first: .27, shift: .1, sprint: [26.8, 3.9], brake: 1.05, grip: 1.12, offroad: .35, climb: 0, tight: 3, turnIn: 4.5, bite: .92, lean: 47, flick: 7.5, hop: 0, wheelie: .62, throwAt: 6.8, tough: .5 },
};
export const tuneOf = (id: string): Tune => { const { base = car, ...o } = TUNES[id] ?? {}; return { ...base, ...o }; };

/** Everything the simulation needs that follows from the tune; shared by all vehicles of a spec. */
export interface Rig {
  tune: Tune; drive: DriveSpec; mass: number; /** principal inertia: roll, yaw, pitch */ inertia: [number, number, number];
  wheelbase: number; /** share of the weight on the front axle */ frontLoad: number; /** static spring compression, m */ sag: number;
  /** per wheel: spring rate, damper, static load */ kF: number; kR: number; cF: number; cR: number; loadF: number; loadR: number;
  /** tan of the peak slip angle */ tanPeak: number; lock: number; /** ray start above the ground plane */ top: number;
}
export function makeRig(spec: VehicleSpec, tune = tuneOf(spec.id)): Rig {
  const [l, h, w] = spec.size, m = spec.mass, two = tune.kind !== 'car', [xf, xr] = tune.axle, L = xf - xr, frontLoad = (tune.com[0] - xr) / L, wheels = two ? 1 : 2;
  const om = 2 * Math.PI * tune.ride, sag = 9.81 / (om * om), mF = m * frontLoad / wheels, mR = m * (1 - frontLoad) / wheels;
  const drive: DriveSpec = { kind: tune.engine, gears: gearSpeeds(tune.gears, tune.first * spec.topSpeed, spec.topSpeed), shift: tune.shift, power: 0, drag: 0, roll: .013, mass: m, reverse: tune.reverse };
  // share of the weight the driven wheels can use while accelerating: squat loads the rear axle and unloads the front
  const shift = tune.sprint[0] / tune.sprint[1] / 9.81 * tune.com[1] / L, f = frontLoad - shift, driven = two ? .85 : (tune.front > .2 && tune.front < .8 ? 1 : tune.front >= .8 ? f : 1 - f) * .92;
  solvePower(drive, spec.topSpeed, tune.sprint[0], tune.sprint[1], tune.grip * driven);
  return {
    tune, drive, mass: m, wheelbase: L, frontLoad, sag, inertia: [m / 12 * (h * h + w * w) * 1.15, m / 12 * (l * l + w * w), m / 12 * (l * l + h * h)],
    kF: mF * om * om, kR: mR * om * om, cF: 2 * tune.damp * mF * om, cR: 2 * tune.damp * mR * om, loadF: mF * 9.81, loadR: mR * 9.81,
    tanPeak: Math.tan(tune.peak * Math.PI / 180), lock: tune.lock * Math.PI / 180, top: tune.radius + tune.bump + .25,
  };
}
