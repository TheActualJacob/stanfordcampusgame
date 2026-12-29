/** What a room file describes. Everything here is plain data, so the baker, the tests and the game read the same thing. */
import type { Mesh } from './kit/mesh';

export type V3 = [number, number, number];
/** A window (or any opening to the sky): centre, half width vector, half height vector, normal into the room. */
export interface Portal { c: V3; u: V3; v: V3; n: V3; /** share of open sky, .3 under trees … 1 */ open?: number }
/** A light that belongs to the furniture. Baked, so there may be many. `cone` in degrees makes it a downlight or a desk lamp. */
export interface Lamp { p: V3; /** linear colour */ c: V3; /** strength: irradiance at 1 m */ w: number; /** radius, softens shadows */ r: number; dir?: V3; cone?: number; /** 1 = accent group: string lights, screens, signs */ g?: 0 | 1; /** strip lights: half length vector */ l?: V3 }
export type Deed = 'sit' | 'sleep' | 'wear' | 'shop' | 'window' | 'telescope' | 'coffee' | 'board' | 'lamp' | 'look' | 'lift' | 'garage' | 'book' | 'photos' | 'exit';
/** Something to do. `at` is where the prompt lives, `stand` where the player ends up, `seat` the height of a seat. */
export interface Spot { id: string; deed: Deed; label: string; at: V3; r?: number; stand?: V3; heading?: number; seat?: number; text?: string[]; shot?: { pos: V3; look: V3; fov?: number }; data?: string }
/** People who belong here: staff and guests. */
export interface Extra { at: V3; heading: number; do: 'sit' | 'study' | 'talk' | 'phone' | 'stand' | 'drink' | 'idleLook'; look?: string; /** somebody from the story: dressed by gameplay, so they look the same everywhere */ cast?: { name: string; tags: string[]; seed: string }; name?: string; says?: string[]; /** hours they are there */ from?: number; to?: number }
export interface Plan {
  mesh: Mesh; /** inner box, for reflections: min and max */ box: [V3, V3];
  portals: Portal[]; lamps: Lamp[]; spots: Spot[]; people: Extra[];
  spawn: V3; heading: number; /** prompt to leave */ exit: V3;
  /** Lamps by day: 0 off until dusk … 1 always on. */ day?: number;
  /** Photographic gain of the daylight that comes in. Deep rooms with small windows need more. */ gain?: number; /** and of the lamps */ lampGain?: number;
  /** Clear glass panes (own draw call). */ glass?: Mesh;
  /** Shows and hides parts for what the player owns. */ state?: (own: Own) => Record<string, boolean>;
  /** Where the camera that films the view outside stands: world metres, height above the ground. */ view?: ViewPoint; /** other places per side of the room, by where the window looks: n, e, s, w, u(p) */ views?: Partial<Record<'n' | 'e' | 's' | 'w' | 'u', ViewPoint>>;
  /** Real mirrors: centre, half width, half height, normal into the room. Drawn while the player is near. */ mirrors?: Portal[];
  /** Parking places for the player's vehicles: middle and heading. */ bays?: { x: number; z: number; h: number }[];
  /** Colour of light that bounces off the floor. */ warm?: V3;
}
/** What the player has done, as far as rooms show it. */
export interface Own { looks: string[]; acorns: number; photos: number; fountains: number; medals: number; missions: string[]; goodwill: number; vehicles: { spec: string; color: number }[]; cash: number; stats: Record<string, number> }
/** World metres, y above the ground; h = look this way instead of the window's own direction (radians) */ export interface ViewPoint { x: number; y: number; z: number; h?: number }
export interface RoomFile { id: string; name: string; build(): Plan }
/** Hours for which the bounce of the sun is baked. Between them it is mixed. */
export const SUN_HOURS = [7.2, 8.4, 9.8, 11.4, 13.2, 15, 16.6, 17.9] as const;
