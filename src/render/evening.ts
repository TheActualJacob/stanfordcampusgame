/** No two evenings (or mornings) in a row look the same. Picked by day number, so players who agree on the day see the same sky. */
export interface Dusk { /** mid-level cloud that catches fire from below */ burn: number; /** thin high cloud */ cirrus: number; /** added to the cover of low heaps */ cover: number; /** haze multiplier */ haze: number }
const PLAIN: Dusk = { burn: 0, cirrus: 1, cover: 0, haze: 1 };
export const DUSKS: Dusk[] = [
  { burn: .85, cirrus: .7, cover: -.06, haze: 1 }, // burning clouds
  { burn: 0, cirrus: .12, cover: -.3, haze: .8 }, // clear, deep colours
  { burn: .35, cirrus: 1.25, cover: 0, haze: 1.1 }, // streaks
  { burn: 0, cirrus: .5, cover: .16, haze: 1.35 }, // heaps in warm haze
  { burn: 1, cirrus: .2, cover: -.2, haze: .85 }, // all of the sky
];
const ORDER = [0, 1, 4, 3, 2], smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, at = (i: number) => DUSKS[ORDER[((i % 5) + 5) % 5]];
/** Clouds at an hour of a day: ordinary at noon and by night, special around sunrise and sunset. */
export function dusk(day: number, tod: number, out: Dusk): Dusk {
  const e = smooth(14.5, 17, tod) * (1 - smooth(20.5, 23, tod)), m = smooth(3, 5, tod) * (1 - smooth(8, 10.5, tod)), E = at(day), M = at(day + 2); for (const k of ['burn', 'cirrus', 'cover', 'haze'] as const) out[k] = PLAIN[k] + (E[k] - PLAIN[k]) * e + (M[k] - PLAIN[k]) * m; return out;
}
