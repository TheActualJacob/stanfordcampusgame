/** The catalogue: what the wheel, the shop and the hands show, and how each thing flies. Prices in dollars, speeds in m/s. */
import type { GadgetDef } from '../core/types';
export interface Flight { /** key in models.thrown */ model: string; speed: number; gravity: number; drag: number; radius: number; bounce: number; life: number; fuse?: number; thrust?: number; top?: number }
export interface Gadget extends GadgetDef { /** seconds between shots */ gap: number; /** 'throw' leaves the hand after a wind-up, 'shoot' at once, 'spray' while held, 'hold' is not a projectile */ use: 'throw' | 'shoot' | 'spray' | 'blast' | 'hook' | 'fist'; flight?: Flight; /** camera kick, radians */ kick?: number; /** degrees of help on near misses */ help?: number; starter?: number }
export const GADGETS: Gadget[] = [
  { id: 'fists', name: 'Fists', icon: 'fist', desc: 'Free, and always with you', price: 0, ammoPrice: 0, ammoPack: 0, maxAmmo: 0, gap: 0, use: 'fist', starter: 0 },
  { id: 'balloon', name: 'Water balloons', icon: 'balloon', desc: 'Soaks people and windscreens', price: 60, ammoPrice: 25, ammoPack: 10, maxAmmo: 40, gap: .42, use: 'throw', help: 2.4, starter: 10, flight: { model: 'balloon', speed: 18, gravity: 9.8, drag: .08, radius: .09, bounce: 0, life: 6 } },
  { id: 'tshirt-cannon', name: 'T-shirt cannon', icon: 'shirt', desc: 'One size fits all. Flattens at thirty metres', price: 450, ammoPrice: 40, ammoPack: 12, maxAmmo: 48, gap: .62, use: 'shoot', kick: .035, help: 2, flight: { model: 'shirt', speed: 36, gravity: 9.8, drag: .35, radius: .11, bounce: 0, life: 5 } },
  { id: 'foam', name: 'Foam sprayer', icon: 'foam', desc: 'Covers people, cars and small fires', price: 300, ammoPrice: 30, ammoPack: 150, maxAmmo: 450, gap: .05, use: 'spray' },
  { id: 'tennis-launcher', name: 'Tennis-ball launcher', icon: 'target', desc: 'Four balls a second, all of them in', price: 380, ammoPrice: 30, ammoPack: 24, maxAmmo: 96, gap: .24, use: 'shoot', kick: .012, help: 1.6, flight: { model: 'ball', speed: 40, gravity: 9.8, drag: .16, radius: .05, bounce: .68, life: 9 } },
  { id: 'glitter-bomb', name: 'Glitter bomb', icon: 'star', desc: 'You will find it in your socks in June', price: 220, ammoPrice: 60, ammoPack: 4, maxAmmo: 16, gap: .9, use: 'throw', flight: { model: 'bomb', speed: 14, gravity: 9.8, drag: .05, radius: .06, bounce: .36, life: 6, fuse: 1.7 } },
  { id: 'fizz-rocket', name: 'Fizz rocket', icon: 'bolt', desc: 'Two litres of soda and a bad idea', price: 900, ammoPrice: 120, ammoPack: 3, maxAmmo: 12, gap: 1.25, use: 'shoot', kick: .07, flight: { model: 'rocket', speed: 16, gravity: 1.2, drag: 0, radius: .08, bounce: 0, life: 4, thrust: 62, top: 48 } },
  { id: 'banana', name: 'Banana peels', icon: 'food', desc: 'An old joke that still works, also on tyres', price: 40, ammoPrice: 20, ammoPack: 5, maxAmmo: 20, gap: .5, use: 'throw', flight: { model: 'peel', speed: 7.5, gravity: 9.8, drag: .4, radius: .05, bounce: 0, life: 8 } },
  { id: 'airhorn', name: 'Air horn', icon: 'horn', desc: 'Clears a bike lane', price: 90, ammoPrice: 15, ammoPack: 20, maxAmmo: 60, gap: 1.1, use: 'blast' },
  { id: 'frisbee', name: 'Frisbee', icon: 'expand', desc: 'Comes back, usually', price: 30, ammoPrice: 0, ammoPack: 0, maxAmmo: 0, gap: .5, use: 'throw', help: 3, starter: 0, flight: { model: 'frisbee', speed: 19, gravity: 0, drag: .1, radius: .12, bounce: .5, life: 6 } },
  { id: 'grapple', name: 'Grappling hook', icon: 'link', desc: 'Up is a direction too', price: 1500, ammoPrice: 0, ammoPack: 0, maxAmmo: 0, gap: .7, use: 'hook', kick: .02 },
];
export const REACT = {
  /** m/s given to people */ balloon: 2.6, shirt: 5.2, ball: 2.4, blast: 8.5, slip: 3.2, blastRadius: 6, glitterRadius: 5.5, /** seconds of foam before the feet go */ foamSlip: .7, hornRange: 15, hornCone: .62,
  /** velocity change of a 1500 kg car in m/s */ car: { balloon: .15, shirt: .7, ball: .12, rocket: 4.2, glitter: .5 }, peelSpin: 2.3,
};
