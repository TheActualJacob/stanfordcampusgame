/**
 * Additive, optional members the vehicles system puts on every Vehicle, declared by module augmentation so that
 * src/core/types.ts stays untouched. Other systems see them through `Vehicle` without importing anything from here.
 */
import type * as THREE from 'three';
import type { Vehicle } from '../core/types';

export type PanelId = 'front' | 'rear' | 'left' | 'right' | 'top';
export type LampId = 'fl' | 'fr' | 'rl' | 'rr';
export type GlassId = 'front' | 'rear' | 'left' | 'right';
/** Indicator stalk. 'auto' blinks from sustained steering at town speeds. */
export type Indicator = 'auto' | 'off' | 'left' | 'right' | 'hazard';

/** Per-part damage, for the visual pass and fx. All numbers 0 (fine) → 1 (destroyed). */
export interface VehicleParts {
  panels: Record<PanelId, number>;
  glass: Record<GlassId, number>;
  lamps: Record<LampId, boolean>;
  /** One per wheel, same order as `wheels`: bent rim 0..1, punctured tyre, rolled away after a breakdown. */
  wheels: { bent: number; flat: boolean; lost: boolean }[];
  /** 0 clean → 1 thick smoke. */ smoke: number;
  /** The engine is overheating: it breaks down when `fireTime` (s) runs out, unless foam cools it. Says nothing about visible flames. */ fire: boolean; fireTime: number;
  /** Small flames show right now. Only while nobody is near, and never in rain. */ flame: boolean;
  /** Bumped on every visible change, so models can update lazily. */ version: number;
}
/** What is lit right now (blinking already applied). */
export interface VehicleLights { head: boolean; brake: boolean; reverse: boolean; left: boolean; right: boolean; /** 0 off, 1/2 alternating beacon phase */ siren: 0 | 1 | 2 }
export interface WheelView {
  /** Hub position in vehicle space at rest. */ x: number; z: number; radius: number;
  /** Suspension offset, metres, + = wheel pushed up into the body. */ y: number;
  /** Radians. */ steer: number; roll: number;
  onGround: boolean; /** 0..1 */ slip: number; surface: string;
}

/**
 * Where cargo goes, in vehicle space (origin on the ground at the centre, +X forward, +Z right). The floor and walls are solid for things in the
 * physics group `G.PROP`: put a dynamic body on the floor and it rides along, slides and falls off by itself. Vehicles of players and missions stay solid
 * at any distance; for others set `data.cargo = true`, or cargo falls through once the player is more than 75 m away.
 */
export interface LoadArea {
  /** centre of the floor */ pos: [number, number, number];
  /** room inside the walls: length (x), height (y), width (z) */ size: [number, number, number];
  /** height of each wall above the floor, 0 = open */ walls: { front: number; rear: number; left: number; right: number };
  /** closed at the top, like a van */ roof: boolean;
  /** sensible load, kg */ capacity: number;
}

declare module '../core/types' {
  interface VehicleSpec { /** Missing on vehicles that carry nothing but people. */ load?: LoadArea }
  interface Vehicle {
    parts?: VehicleParts; lights?: VehicleLights; wheels?: WheelView[];
    indicator?: Indicator;
    /** Two-wheelers and boards: lying on the ground, nobody riding. Boarding stands it up again. */ fallen?: boolean;
    /** Radians, + = leaning right. */ lean?: number;
    /** Front wheel angle now, and what |steer| = 1 gives at this speed (radians). Path followers: steer = atan(wheelbase * curvature) / steerLimit. */
    steerAngle?: number; steerLimit?: number; wheelbase?: number;
    /** 0..1 store for controls.boost; refills by itself. */ boostCharge?: number;
    /** 0..1 pedal / push-off cycle for rider animation (two-wheelers, boards). */ stride?: number;
    /** Set after remove(); every method is then a no-op. */ removed?: boolean;
    /** Seconds since the last wheel touched the ground. */ airTime?: number;
    /** Car alarm seconds left. */ alarm?: number;
    /** How far a crash is throwing the people inside about right now: metres in vehicle space (+x = forward), for seated poses and cameras. Swings back within a second. */ sway?: { x: number; y: number; z: number };
    /** Set an upgrade level 0..3 ('engine' | 'brakes' | 'tyres' | 'armour'). Writing `upgraded` directly works too. */ upgrade?(kind: string, level: number): void;
    /** Open (1) or close (0) the door of a seat; animated by the model. */ setDoor?(seat: number, open: number): void;
    /** Two-wheelers and boards: pick it up off the ground. Seen as a swing upright over a third of a second. */ standUp?(): void;
    /** Draw it swinging into its place from this pose for a third of a second. */ riseFrom?(p: THREE.Vector3, q: THREE.Quaternion): void;
  }
}
export type { Vehicle };
