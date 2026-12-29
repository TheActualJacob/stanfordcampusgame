/** What other systems may ask about buildings. Installed as `g.buildings` (optional: check for it). Merged into Game from here, so no shared file changes. */
import type { Door } from './types';
export type { Door } from './types';
export interface BuildingsApi {
  /** Doors of one building, main door first; computed on demand and cached. Empty for unknown or landmark ids. */ doors(id: string): Door[];
  /** Doors of loaded chunks (about 330 m round the focus) within r of a point, nearest first. */ doorsNear(x: number, z: number, r: number): Door[];
  /** Windows of loaded chunks within r: x, y, z, outward heading, width, height, kind per entry. */ windowsNear(x: number, z: number, r: number): number[][];
  /** Colliders within r of the point are in place. */ ready(x: number, z: number, r?: number): boolean;
  /** Height of the roof top above sea level, or null if this system does not draw the building. */ roofTop(id: string): number | null;
  /** Triangles and draw calls of what shows now; near counts quarters of chunks, castTris what those draw into the shadow maps instead of their own. */
  stats(): { near: number; mid: number; far: number; solid: number; nearTris: number; castTris: number; midTris: number; farTris: number; drawCalls: number; nearRadius: number; pending: number };
}
declare module '../../core/types' { interface Game { buildings?: BuildingsApi } }
