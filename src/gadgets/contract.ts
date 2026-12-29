/** Additive, optional members the gadgets system puts on `g.gadgets`, by module augmentation so src/core/types.ts stays untouched. */
import type * as THREE from 'three';
import type { PhotoResult } from './finder';
import type { PhotoSubject, SubjectKind } from './subjects';

/** A small thing with real physics: pick it up, throw it, kick it along. */
export interface LooseThing { readonly pos: THREE.Vector3; /** tidied away, taken or removed */ readonly gone: boolean; remove(): void }
declare module '../core/types' {
  interface GadgetsApi { /** Balls and litter. `kinds`: soccer, basketball, beachball, cup, can, bottle, paper, pizza. */ loose?: { kinds: string[]; add(kind: string, x: number, z: number, y?: number): LooseThing | null };
    /** The camera. Every photo also goes out as the `photo` event. */ photo?: { /** Something worth photographing; returns a remover. */ add(s: PhotoSubject): () => void; /** Every subject known by name, for album goals. */ list(): { id: string; name: string; kind: SubjectKind; hint?: string }[]; /** The last photo with its marks. */ readonly last: PhotoResult | null };
    /** For the camera rig: the view through the lens. */ finder?: { on: boolean; fov: number; steady: number };
  }
}
export {};
