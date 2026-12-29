/**
 * Optional members gameplay looks for on `g.player`, declared here by module augmentation so src/core/types.ts stays untouched.
 * Whoever builds disc flight or the paraglider installs them; until then the activities that need them stay hidden.
 * The camera needs no call: it sends the `photo` event, and a gadget with the id `camera` switches the album goals on.
 */
import type * as THREE from 'three';

export interface DiscApi {
  /** Put a golf disc in the player's hand, ready to throw from where they stand. `basket` is where they should aim. `null` puts it away. */
  ready(o: { basket: THREE.Vector3; /** radians, towards the basket */ heading: number } | null): void;
  /** The disc has left the hand. */ onThrow(cb: () => void): () => void;
  /** It lies still. `basket`: the chains caught it. */ onRest(cb: (e: { pos: THREE.Vector3; basket: boolean }) => void): () => void;
  /** For the scorecard, e.g. "3 m/s from the west". */ wind?: string;
}
export interface GliderApi {
  /** Under the wing and off the ground. */ readonly active: boolean;
  /** Hand the pack over for a job, or take it back. Does nothing to a pack the player owns. */ lend?(on: boolean): void;
}
declare module '../core/types' {
  interface InteriorsApi { /** Where a named thing stands inside a room, in world coordinates, or null if the room or the thing does not exist. Names are listed in docs/notes/gameplay.md. */ spot?(room: string, name: string): THREE.Vector3 | null }
  interface PlayerApi { /** Disc golf flight. */ disc?: DiscApi; /** Paraglider. */ glider?: GliderApi }
}
