/** Additive, optional members the fx system puts on `g.fx`, declared by module augmentation so src/core/types.ts stays untouched. */
import type * as THREE from 'three';

export type StickKind = 'foam' | 'paint' | 'water';
declare module '../core/types' {
  interface FxApi {
    /** Current camera trauma 0..1. The camera squares it for the shake; it decays by itself. */ trauma?: number;
    /** A blob that stays on a surface or on a moving object (`to`) until it dries up. */
    stick?(o: { kind: StickKind; pos: THREE.Vector3; normal: THREE.Vector3; size: number; color?: number; life?: number; to?: THREE.Object3D }): void;
    /** Short glow that brightens nearby surfaces without adding a light. */ flash?(pos: THREE.Vector3, color: number, radius: number, strength: number, seconds: number): void;
    /** Short breath of compressed air from a nozzle. `vel` in m/s. */ air?(pos: THREE.Vector3, vel: THREE.Vector3, scale?: number): void;
    /** What is alive right now, for tests and the budget. */ stats?(): { live: number; draws: number; tris: number; dropped: number };
  }
}
export {};
