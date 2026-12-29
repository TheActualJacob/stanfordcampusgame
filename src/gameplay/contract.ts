/** Optional members gameplay looks for, declared here by module augmentation so src/core/types.ts stays untouched. */
import type * as THREE from 'three';

declare module '../core/types' {
  interface InteriorsApi { /** Where a named thing stands inside a room, in world coordinates, or null if the room or the thing does not exist. Names are listed in docs/notes/gameplay.md. */ spot?(room: string, name: string): THREE.Vector3 | null }
}
export {};
