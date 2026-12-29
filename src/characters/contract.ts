/** Additive, optional members the characters system puts on `g.characters`, by module augmentation so src/core/types.ts stays untouched. */
import type { Character, Vehicle } from '../core/types';
declare module '../core/types' {
  interface Character {
    /** Dye whatever they wear on top, e.g. in the colour of their team; null gives them their own clothes back. Only on this screen, and `look` stays the same. */
    shirt?(color: number | null): void;
  }
  interface CharactersApi {
    /** The way somebody would take into a seat from where they stand (side: -1 left, 1 right, 0 from behind; seconds), or null when no door can be reached. For prompts; a handful of rays, so not every frame. */
    reach?(c: Character, v: Vehicle, seat: number): { side: number; seconds: number } | null;
    /** Change of mind while walking to a door or half way in. False once they are as good as seated. */
    quit?(c: Character): boolean;
  }
}
export type { Character, Vehicle };
