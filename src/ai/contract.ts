/**
 * Optional parts of the shared contract (docs/PLAY.md, "Shared code") that this system uses. They are declared here as well so
 * that it works with and without them; the declarations are identical to the ones in src/core and merge with them.
 */
import type * as THREE from 'three';
import type { Character, CharacterAction, Vehicle } from '../core/types';

declare module '../core/types' {
  interface Character { dodge?(dir: THREE.Vector3, how?: 'step' | 'dive'): boolean }
  interface EconomyApi { goodwill?: number; addGoodwill?(amount: number, reason?: string): void }
  interface AiApi {
    /** Ask the driver of an ambient vehicle to pull up, get out and leave it to you. Resolves false if they are not one of ours. */ askOut?(v: Vehicle): Promise<boolean>;
    /** Where the player is hiding in plain sight right now, for the HUD. */ cover?(): Cover | null;
  }
}
declare module '../core/events' {
  interface Events { dodged: { char: Character; vehicle: Vehicle; /** metres at the closest point */ gap: number } }
}
export type Cover = 'bench' | 'tour' | 'shuttle' | 'crowd' | 'outfit';

/** Actions added for docs/PLAY.md, usable before the shared type knows them. */
type Extra = 'dive' | 'tumble' | 'annoyed' | 'study' | 'photo' | 'shrug' | 'bow';
export const act = (a: Extra | CharacterAction) => a as CharacterAction;
export const doing = (c: Character, ...list: (Extra | CharacterAction)[]) => (list as (string | null)[]).includes(c.action);
