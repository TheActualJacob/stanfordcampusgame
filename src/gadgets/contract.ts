/** Additive, optional members the gadgets system puts on `g.gadgets`, by module augmentation so src/core/types.ts stays untouched. */
import type * as THREE from 'three';
import type { Character } from '../core/types';
import type { DiscKind } from './disc';
import type { PhotoResult } from './finder';
import type { GolfHole, GolfResult, HoleSpec } from './golf';
import type { PhotoSubject, SubjectKind } from './subjects';

/** A small thing with real physics: pick it up, throw it, kick it along. */
export interface LooseThing { readonly pos: THREE.Vector3; /** tidied away, taken or removed */ readonly gone: boolean; remove(): void }
declare module '../core/types' {
  interface GadgetsApi { /** Balls and litter. `kinds`: soccer, basketball, beachball, cup, can, bottle, paper, pizza. */ loose?: { kinds: string[]; add(kind: string, x: number, z: number, y?: number): LooseThing | null };
    /** The camera. Every photo also goes out as the `photo` event. */ photo?: { /** Something worth photographing; returns a remover. */ add(s: PhotoSubject): () => void; /** Every subject known by name, for album goals. */ list(): { id: string; name: string; kind: SubjectKind; hint?: string }[]; /** The last photo with its marks. */ readonly last: PhotoResult | null };
    /** Disc golf. One hole at a time; the course belongs to whoever calls `start`. */ golf?: { /** Puts up a basket and a tee, hands out the discs and counts. */ start(h: HoleSpec): GolfHole; readonly hole: GolfHole | null; /** A basket that just stands there, to practise. */ basket(x: number, z: number): { remove(): void }; readonly discs: readonly DiscKind[]; /** m/s, blowing towards (x, z) */ readonly wind: { readonly x: number; readonly z: number; readonly speed: number } };
    /** Inputs the gadget in hand uses for itself right now. */ keys?: { jump: boolean; feet: boolean; wheel: boolean };
    /** For the camera rig: the view through the lens. */ finder?: { on: boolean; fov: number; steady: number };
  }
}
declare module '../core/events' {
  interface Events { /** a disc came to rest; `landed` is a surface, 'basket', 'water' or 'quiet' */ disc: { by: Character; disc: string; metres: number; landed: string }; golfHole: GolfResult }
}
export {};
