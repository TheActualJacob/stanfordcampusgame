/** The catalogue: what the wheel, the shop and the hands show, and how each thing flies. Prices in dollars, speeds in m/s. */
import type { GadgetDef } from '../core/types';
export interface Flight { /** key in models.thrown */ model: string; speed: number; gravity: number; drag: number; radius: number; bounce: number; life: number; fuse?: number; thrust?: number; top?: number }
export interface Gadget extends GadgetDef { /** seconds between uses */ gap: number; /** 'throw' leaves the hand after a wind-up, 'launch' at once, 'spray' while held, 'toot' makes a noise, 'line' pulls the player, 'lens' is the camera, 'golf' charges while held, 'fly' is the paraglider, 'string' the kite */ use: 'throw' | 'launch' | 'spray' | 'toot' | 'line' | 'hands' | 'lens' | 'golf' | 'fly' | 'string'; flight?: Flight; /** camera kick, radians */ kick?: number; starter?: number }
/** Toys, all of them (docs/PLAY.md, rule 4). `ammo...` are the shared field names; players read "refills". */
export const GADGETS: Gadget[] = [
  { id: 'fists', name: 'Hands', icon: 'hand', desc: 'Wave, high-five, knock, pick things up', price: 0, ammoPrice: 0, ammoPack: 0, maxAmmo: 0, gap: 0, use: 'hands', starter: 0 },
  { id: 'camera', name: 'Camera', icon: 'camera', desc: 'Hold aim to look through it, then wait for the light', price: 0, ammoPrice: 0, ammoPack: 0, maxAmmo: 0, gap: .6, use: 'lens', starter: 0 },
  { id: 'balloon', name: 'Water balloons', icon: 'balloon', desc: 'Everybody could do with cooling down', price: 60, ammoPrice: 25, ammoPack: 10, maxAmmo: 40, gap: .42, use: 'throw', starter: 10, flight: { model: 'balloon', speed: 18, gravity: 9.8, drag: .08, radius: .09, bounce: 0, life: 6 } },
  { id: 'tshirt-cannon', name: 'T-shirt cannon', icon: 'shirt', desc: 'One size fits all. Delivery included', price: 450, ammoPrice: 40, ammoPack: 12, maxAmmo: 48, gap: .62, use: 'launch', kick: .03, flight: { model: 'shirt', speed: 27, gravity: 9.8, drag: .35, radius: .11, bounce: 0, life: 5 } },
  { id: 'foam', name: 'Foam sprayer', icon: 'foam', desc: 'Slippery fun. Also puts out small fires', price: 300, ammoPrice: 30, ammoPack: 150, maxAmmo: 450, gap: .05, use: 'spray' },
  { id: 'tennis-launcher', name: 'Tennis-ball launcher', icon: 'dot', desc: 'Four balls a second. Dogs adore you', price: 380, ammoPrice: 30, ammoPack: 24, maxAmmo: 96, gap: .24, use: 'launch', kick: .01, flight: { model: 'ball', speed: 25, gravity: 9.8, drag: .16, radius: .05, bounce: .68, life: 9 } },
  { id: 'glitter-bomb', name: 'Glitter popper', icon: 'star', desc: 'You will find it in your socks in June', price: 220, ammoPrice: 60, ammoPack: 4, maxAmmo: 16, gap: .9, use: 'throw', flight: { model: 'popper', speed: 14, gravity: 9.8, drag: .05, radius: .06, bounce: .36, life: 6, fuse: 1.7 } },
  { id: 'fizz-rocket', name: 'Fizz rocket', icon: 'bolt', desc: 'Two litres of soda and a bad idea', price: 900, ammoPrice: 120, ammoPack: 3, maxAmmo: 12, gap: 1.25, use: 'launch', kick: .05, flight: { model: 'rocket', speed: 12, gravity: 1.2, drag: 0, radius: .08, bounce: 0, life: 4, thrust: 40, top: 34 } },
  { id: 'banana', name: 'Banana peels', icon: 'food', desc: 'An old joke that still works, also on tyres', price: 40, ammoPrice: 20, ammoPack: 5, maxAmmo: 20, gap: .5, use: 'throw', flight: { model: 'peel', speed: 7.5, gravity: 9.8, drag: .4, radius: .05, bounce: 0, life: 8 } },
  { id: 'airhorn', name: 'Air horn', icon: 'horn', desc: 'Says good morning to the whole quad', price: 90, ammoPrice: 15, ammoPack: 20, maxAmmo: 60, gap: 1.1, use: 'toot' },
  { id: 'frisbee', name: 'Frisbee', icon: 'expand', desc: 'Comes back, usually', price: 30, ammoPrice: 0, ammoPack: 0, maxAmmo: 0, gap: .5, use: 'throw', starter: 0, flight: { model: 'frisbee', speed: 19, gravity: 0, drag: .1, radius: .12, bounce: .5, life: 6 } },
  { id: 'disc', name: 'Golf discs', icon: 'disc', desc: 'Driver, midrange, putter. Hold to charge, let go to throw', price: 45, ammoPrice: 0, ammoPack: 0, maxAmmo: 0, gap: .4, use: 'golf' },
  { id: 'kite', name: 'Kite', icon: 'kite', desc: 'Best on the Oval, about an hour before sunset', price: 35, ammoPrice: 0, ammoPack: 0, maxAmmo: 0, gap: .5, use: 'string' },
  { id: 'glider', name: 'Paraglider', icon: 'glider', desc: 'For open slopes in the hills. Circle where the hawks do', price: 1200, ammoPrice: 0, ammoPack: 0, maxAmmo: 0, gap: .5, use: 'fly' },
  { id: 'grapple', name: 'Plunger line', icon: 'link', desc: 'Up onto low roofs, and gently down again', price: 1500, ammoPrice: 0, ammoPack: 0, maxAmmo: 0, gap: .7, use: 'line', kick: .02 },
];
export const REACT = {
  /** Starting speed of the little push people get, m/s. It dies out within a third of a metre. */ push: { balloon: .9, shirt: .8, ball: .4, frisbee: .3, glitter: .7, fizz: 1.6, horn: .9, }, /** a slip on something wet or yellow slides further */ slide: 3.4,
  fizzRadius: 6, glitterRadius: 5.5, /** seconds of foam before the feet go */ foamSlip: .7, hornRange: 15, hornCone: .62,
  /** velocity change of a 1500 kg car in m/s */ car: { balloon: .05, shirt: .2, ball: .03, fizz: 1.3, glitter: .15 }, peelSpin: 1.5,
};
/** The camera. Degrees at 1x, seconds to raise it, to focus, and between photos; zoom per wheel step and per button. `least`: marks below which a subject does not count. */
export const FINDER = { fov: 46, raise: .16, focus: .4, gap: .6, max: 10, wheel: 1.22, step: 1.6, least: 22 };
/** Paraglider, m/s and radians: airspeed hands off, what the bar adds and the brakes take away, least sink, drop while stalled, deepest turn, what a spiral adds to it and to the sinking; seconds of full brake before it stalls. `soft`: landings slower than this downwards stay on their feet. */
export const WING = { trim: 10.6, bar: 5, brake: 3.6, sink: .92, drop: 7.5, bank: .74, spiral: .3, dive: 3.6, patience: 1.3, soft: 3.4 };
/** The balloon: its place on the Oval, the side of the gate (towards the Quad), metres it rises and drifts, m/s, seconds it stays up by itself, height of the basket floor, and how high it must be before the gate opens for gliders. */
export const BALLOON = { at: { x: 42, z: -206 }, gate: 1.84, top: 150, drift: 36, rise: 3.4, stay: 150, floor: .2, glide: 70 };
/** Gliders start by themselves only on open slopes: at least this high above sea level, falling at least this much per metre and never more than `cliff`, with no building within `room` metres. */
export const HILL = { above: 42, fall: .1, cliff: .95, room: 28 };
/** The plunger line: metres above the ground it still holds, m/s on the way down. */
export const LINE = { high: 24, down: 2.6 };
/** Kite. Metres of line (shortest, usual, longest), m/s it runs out; m/s of wind it can count on, speed across the sky per m/s of wind, radians a second it turns; the tail in metres; points, seconds and brightness of the line of light. */
export const KITE = { short: 12, line: 26, long: 60, pay: 7, least: 3.4, gain: 3.1, turn: 2.7, tail: 2.6, marks: 300, stay: 11, glow: 5 };
/** Disc golf. Seconds to full power, most tilt (radians), wind in m/s per unit of weather wind, share of the flight the line shows and the power it assumes before charging, metres: how close to the lie to throw, how far before a ride is offered. */
export const GOLF = { charge: 1.15, bank: .75, wind: 2.3, hint: .62, guess: .8, reach: 2.6, walk: 9 };
/** Carrying and throwing by hand: metres, kg, m/s. `light`: part of the speed left for the heaviest thing. `lob`: upward share of an easy throw. */
export const CARRY = { reach: 1.25, heavy: 14, speed: 15, light: .6, lob: .3, bin: 1.5, catchR: 1.25 };
