import type { Game, Quality } from './types';
/**
 * What the processor is spared on a weak machine, in one table. `low` does less: fewer people and cars, slower thinking and coarser movement further away,
 * shadows redrawn less often. The other levels hold what the game always did; tests/thrift.test.ts keeps it that way. Nothing here changes how a vehicle
 * drives that a player sits in, because players on different machines meet in the same world.
 */
export interface Thrift {
  /** Shadows close to the camera are redrawn every so many frames: standing or walking, and moving fast. Then those at middle distance. */ shadow: number; shadowFast: number; shadowMid: number;
  /** Share of the people and vehicles around the player. */ crowd: number;
  /** Beyond this many metres drivers and people on foot think `slower` times less often. */ calm: number; slower: number;
  /** Vehicles beyond these distances look at the ground every second step, and every fourth step with fewer substeps and no effects. */ wheels: [number, number];
  /** People smaller than these sizes (metres at a normal field of view) are posed 30, 16 and 10 times a second. */ pose: [number, number, number];
  /** Animals beyond this, and out of sight, move every third frame. */ animals: number; /** the same for animals in sight */ animalsSeen: number;
  /** Wheels, doors and lamps of vehicles beyond this move every third frame. */ models: number;
  /** The light of the sky is worked out a little in every n-th frame. */ sky: number;
  /** Metres of ground in full detail. */ ground: number;
  /** Sizes of the glow around bright things. */ glow: number;
  /** The display is brought up to date every so many frames. */ hud: number;
}
const FULL: Omit<Thrift, 'shadow' | 'crowd' | 'pose' | 'ground'> = { shadowFast: 1, shadowMid: 3, calm: 120, slower: 1.6, wheels: [55, 120], animals: 70, animalsSeen: Infinity, models: 80, sky: 1, glow: 7, hud: 1 };
export const THRIFT: Record<Quality, Thrift> = {
  low: { shadow: 3, shadowFast: 2, shadowMid: 6, crowd: .35, calm: 40, slower: 2, wheels: [22, 50], pose: [8, 20, 45], animals: 25, animalsSeen: 45, models: 30, sky: 3, ground: 70, glow: 5, hud: 2 },
  medium: { ...FULL, shadow: 2, crowd: .8, pose: [12, 44, 100], ground: 165 },
  high: { ...FULL, shadow: 1, crowd: 1, pose: [20, 60, 130], ground: 200 },
  ultra: { ...FULL, shadow: 1, crowd: 1, pose: [20, 60, 130], ground: 340 },
};
export const thrift = (g: Game): Thrift => THRIFT[g.settings.quality] ?? THRIFT.high;
