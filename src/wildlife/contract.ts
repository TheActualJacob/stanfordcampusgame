/** What other systems may ask of the animals. Installed as `g.wildlife` (optional: check for it). Merged into Game from here, so no shared file changes. See docs/notes/wildlife.md. */
import type * as THREE from 'three';
/** One animal somebody can see. `pos` is live. */
export interface Sighting { /** stays the same while the animal is about */ id: number; kind: string; name: string; pos: THREE.Vector3; /** metres from the point asked about */ distance: number; /** what it is doing: ground, perch, fly, trunk, graze, ... */ state: string; /** 0 at ease, 1 about to leave */ alarm: number }
export interface Census { /** individuals counted so far, by kind */ readonly counts: Record<string, number>; readonly total: number; readonly kinds: number; readonly seconds: number; stop(): Record<string, number> }
export interface LostDog { readonly name: string; readonly breed: string; readonly pos: THREE.Vector3; readonly state: 'waiting' | 'following' | 'home'; /** seconds it has followed without losing sight of you */ readonly trust: number; /** starts to follow; also happens when the player pets it */ follow(): void; stay(): void; /** runs to its owner's side and stays there wagging */ home(at: { x: number; z: number }): void; bark(): void; remove(): void }
export interface WildlifeApi {
  /** Nearest animal of a kind ('squirrel', 'deer', 'bird', 'owl', 'any' ...) within r metres (default 120). */ find(kind: string, near: { x: number; z: number }, r?: number): Sighting | null;
  /** Everything alive within r, nearest first. */ near(at: { x: number; z: number }, r: number, kind?: string): Sighting[];
  /** Every kind there is, for albums and check lists. `where` lists places that suit it. */ kinds(): { id: string; name: string; hint: string; rare: number; bird: boolean; seen: number }[];
  /** A good place to look for a kind, by map and hour; null if there is none now. */ where(kind: string, near?: { x: number; z: number }): { x: number; z: number; r: number } | null;
  /** Counts each animal once when the player has had a clear look at it. */ census(o?: { birds?: boolean; r?: number }): Census;
  /** A dog without its owner. */ lostDog(o: { x: number; z: number; name?: string; breed?: string }): LostDog;
  /** Something loud: animals within r leave. */ startle(x: number, z: number, r: number): void;
  /** Animals on the move near the camera, as boxes for the anti-aliasing filter: `object.matrixWorld` at the feet, x forward and y away from what it stands on (bark for a squirrel); length, height and width in metres. */ readonly movers: { object: THREE.Object3D; l: number; h: number; w: number }[];
  readonly stats: { alive: number; drawn: number; draws: number; tris: number; ms: number; lost: number };
}
declare module '../core/types' { interface Game { wildlife?: WildlifeApi } }
declare module '../core/events' { interface Events { /** the player had a good look at an animal; `first` = never before in this save */ sighting: { kind: string; name: string; id: number; first: boolean; pos: THREE.Vector3 }; /** a dog was petted or let itself be greeted */ dogGreeted: { name: string; breed: string; lost: boolean; pos: THREE.Vector3 } } }
export {};
