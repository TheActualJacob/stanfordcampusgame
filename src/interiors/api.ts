/** Additions to the contract, merged from here so that no shared file changes. */
import type * as THREE from 'three';
import type { Plan } from './plan';
declare module '../core/types' {
  interface InteriorsApi {
    /** The room the player is in. */ readonly room?: { id: string; origin: THREE.Vector3; plan: Plan } | null;
    /** Everything that can be entered. */ list?(): { id: string; name: string; door: { x: number; z: number; heading: number } }[];
    /** Switches the lamps; returns whether they are on. */ light?(on?: boolean): boolean;
    /** New pictures for the windows, after a jump in time. */ refresh?(): void;
    /** Leaves the room to a point in the world instead of its door (the lift of the tower). y is above sea level. */ leaveTo?(x: number, y: number, z: number, heading: number): Promise<void>;
  }
}
export {};
