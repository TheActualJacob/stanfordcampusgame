/** Optional members gameplay looks for, declared here by module augmentation so src/core/types.ts stays untouched. */
/** Filled in by the gadgets system. */
export interface GliderApi {
  /** Under the wing and off the ground. */ readonly active: boolean;
  /** Hand the pack over for a job, or take it back. Does nothing to a pack the player owns. */ lend?(on: boolean): void;
}
declare module '../core/types' {
  interface MissionInfo { /** What the giver writes to call the player, for the phone. */ text?: string }
  interface PlayerApi { /** Paraglider, see also `g.gadgets.glider`. */ glider?: GliderApi }
}
