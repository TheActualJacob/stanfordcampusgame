/** Pure tyre and surface maths: no state, no physics engine. */
import type { Surface } from '../core/types';

export interface SurfaceInfo { /** grip multiplier dry / soaked */ dry: number; wet: number; /** rolling resistance, fraction of weight */ roll: number; /** height of small bumps, m */ rough: number; /** what a sliding tyre throws up */ fx: 'tireSmoke' | 'dust' | 'splash' | null; /** leaves skid marks */ marks: number }
export const SURFACES: Record<Surface, SurfaceInfo> = {
  asphalt: { dry: 1, wet: .77, roll: .012, rough: 0, fx: 'tireSmoke', marks: 1 },
  concrete: { dry: .98, wet: .75, roll: .012, rough: 0, fx: 'tireSmoke', marks: .8 },
  brick: { dry: .93, wet: .68, roll: .018, rough: .004, fx: 'tireSmoke', marks: .5 },
  wood: { dry: .85, wet: .55, roll: .016, rough: .004, fx: null, marks: .3 },
  metal: { dry: .8, wet: .5, roll: .012, rough: 0, fx: null, marks: .2 },
  turf: { dry: .78, wet: .55, roll: .04, rough: .006, fx: 'dust', marks: .6 },
  grass: { dry: .7, wet: .46, roll: .055, rough: .014, fx: 'dust', marks: .8 },
  dirt: { dry: .74, wet: .5, roll: .045, rough: .014, fx: 'dust', marks: .8 },
  gravel: { dry: .7, wet: .55, roll: .06, rough: .01, fx: 'dust', marks: .5 },
  sand: { dry: .56, wet: .6, roll: .12, rough: .01, fx: 'dust', marks: .7 },
  water: { dry: .5, wet: .5, roll: .15, rough: .01, fx: 'splash', marks: 0 },
};
/** What a collider says it is made of. Anything the table does not know counts as concrete, so a new name can never stop a vehicle. */
export const known = (s: unknown): Surface => (typeof s === 'string' && Object.hasOwn(SURFACES, s) ? (s as Surface) : 'concrete');
export const isLoose = (s: Surface) => SURFACES[s]?.fx === 'dust';

/** Grip multiplier. `offroad` 0..1 recovers most of what loose ground takes away. */
export function surfaceGrip(s: Surface, wet: number, offroad: number): number {
  const k = SURFACES[s] ?? SURFACES.asphalt, g = k.dry + (k.wet - k.dry) * wet;
  return g < 1 && k.fx === 'dust' ? 1 - (1 - g) * (1 - .6 * offroad) : g;
}

/**
 * Normalised tyre force against slip s, where s = 1 is the peak: rises smoothly to 1, then falls to `slide`.
 * Continuous with a continuous rise, so the car never snaps from grip to slide.
 */
export function gripCurve(s: number, slide: number): number {
  if (s <= 0) return 0;
  if (s < 1) return s * (2 - s);
  return slide + (1 - slide) * Math.exp(-(s - 1) * (s - 1) * .5);
}
/** Heavier loaded tyres give slightly less grip per newton: this is what makes weight transfer cost grip. */
export const loadFactor = (load: number, rest: number) => 1 - .08 * Math.max(-1, Math.min(2, load / Math.max(1, rest) - 1));

/** Lateral grip left when `use` (0..1+) of the tyre is spent on braking or drive: friction ellipse, softened so steering never dies completely. */
export function lateralShare(use: number): number {
  const u = Math.min(1, use) * .93, e = Math.sqrt(1 - u * u);
  return use > 1 ? e * (1 - .3 * Math.min(1, use - 1)) : e;
}
