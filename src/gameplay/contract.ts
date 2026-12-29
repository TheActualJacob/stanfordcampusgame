/** Optional members gameplay looks for, declared here by module augmentation so src/core/types.ts stays untouched. */
import type * as THREE from 'three';

/** Filled in by the gadgets system. */
export interface GliderApi {
  /** Under the wing and off the ground. */ readonly active: boolean;
  /** Hand the pack over for a job, or take it back. Does nothing to a pack the player owns. */ lend?(on: boolean): void;
}
declare module '../core/types' {
  interface PlayerApi { /** Paraglider, see also `g.gadgets.glider`. */ glider?: GliderApi }
  interface InteriorsApi { /** Where a named thing stands inside a room, in world coordinates, or null if the room or the thing does not exist. Names are listed in docs/notes/gameplay.md. */ spot?(room: string, name: string): THREE.Vector3 | null }
}
