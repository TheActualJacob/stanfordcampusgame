/** Additive, optional members the gadgets system puts on `g.gadgets`, by module augmentation so src/core/types.ts stays untouched. */
import type * as THREE from 'three';

/** A small thing with real physics: pick it up, throw it, kick it along. */
export interface LooseThing { readonly pos: THREE.Vector3; /** tidied away, taken or removed */ readonly gone: boolean; remove(): void }
declare module '../core/types' {
  interface GadgetsApi { /** Balls and litter. `kinds`: soccer, basketball, beachball, cup, can, bottle, paper, pizza. */ loose?: { kinds: string[]; add(kind: string, x: number, z: number, y?: number): LooseThing | null } }
}
export {};
