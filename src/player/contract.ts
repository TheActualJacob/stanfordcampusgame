/** Additive, optional members the player system puts on `g.player`, by module augmentation so src/core/types.ts stays untouched. */
import type * as THREE from 'three';
import type { Character, Vehicle } from '../core/types';
import type { Offer } from './gestures';

/** Where the player is pointing. Refreshed once per frame after the camera has settled. */
export interface Aim {
  /** Held aim (over the shoulder). */ active: boolean;
  /** Camera position and direction through the reticle. */ from: THREE.Vector3; dir: THREE.Vector3;
  /** First thing under the reticle, up to 120 m away. */ point: THREE.Vector3; dist: number;
  target: Character | Vehicle | null;
}
declare module '../core/types' {
  interface PlayerApi {
    aim?: Aim;
    /** What the camera is doing: the player's own choice, not scripted shots. */ view?: 'near' | 'far' | 'first' | 'hood' | 'cinematic';
    /** Turn to where the camera looks for a moment (a gadget used from the hip). */ square?(seconds?: number): void;
    /** Move the camera pivot kick: recoil in radians. */ kick?(pitch: number, yaw?: number): void;
    crouched?: boolean; /** Climbing or vaulting right now. */ climbing?: boolean;
    /** Keep moving on foot in a direction, m/s. */ coast?(heading: number, speed: number): void; /** Over in a roll; `hard` ends in the dizzy sit. */ tumble?(heading: number, hard: boolean): void;
  }
  interface GadgetsApi {
    /** Something to pick up, tidy away or put down here, if any. */ within?(c: Character, yaw: number): Offer | null;
    /** What is in the player's hands besides gadgets. `big` needs both arms. */ carrying?: { name: string; big: boolean } | null; /** Set it down gently. */ putDown?(): void;
  }
}
export {};
