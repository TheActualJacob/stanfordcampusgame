/**
 * Paved places that the map does not know: without them the gaps between its paths and buildings would be dry grass. Traced from public/world/ground.webp.
 * They have the lowest priority of all areas, so mapped lawns, beds, pools and car parks inside them stay as they are.
 */
import { pointInRing, type Area, type MapData } from '../../../core/mapdata';
import { area2 } from './convex';
import { L } from './layers';

export interface Paved { name: string; layer: number; /** also the strip between curb and sidewalk */ street?: boolean; /** round beds of the map (kind `wood`) are left out */ beds?: boolean; /** paths across it are paved alike and do not show */ whole?: boolean; ring: number[]; /** round openings: x, z, radius */ holes?: number[][] }
export const PAVED: Paved[] = [
  { name: 'approach to the Quad', layer: L.paver, whole: true, ring: [-33, -166, -38, -172, 20, -156, 18, -151, 11, -146, 4, -143, 1, -131, -2, -119, -32, -127, -30, -141, -26, -156], holes: [[-21, -146, 4.6], [0, -141, 4.2]] },
  { name: 'White Plaza', layer: L.paver, whole: true, ring: [19, 236, 30, 230, 40, 240, 46, 246, 54, 250, 62, 268, 57, 276, 54, 306, 56, 318, 58, 326, 46, 345, 33, 372, 24, 372, 24, 345, -14, 338, -17, 326, -9, 323, -2, 318, 8, 278, 12, 262] },
  { name: 'library court', layer: L.paver, whole: true, ring: [127.35, 46.9, 127.08, 48.96, 126.28, 50.88, 125.02, 52.52, 123.38, 53.78, 121.46, 54.58, 119.4, 54.85, 117.34, 54.58, 115.43, 53.78, 113.78, 52.52, 112.52, 50.88, 111.72, 48.96, 111.45, 46.9, 111.72, 44.84, 112.52, 42.92, 113.78, 41.28, 115.42, 40.02, 117.34, 39.22, 119.4, 38.95, 121.46, 39.22, 123.38, 40.02, 125.02, 41.28, 126.28, 42.92, 127.08, 44.84] },
  { name: 'student union patio', layer: L.concrete, whole: true, ring: [-90, 318, -72, 320, -67, 330, -67, 348, -70, 362, -73, 380, -72, 398, -84, 402, -92, 398] },
  { name: 'engineering quad', layer: L.concrete, beds: true, ring: [-556, -140, -543, -137, -501, -130, -494, -158, -437, -143, -352, -120, -361, -115, -367, -86, -385, -78, -396, -52, -412, -50, -516, -78, -508, -107, -550, -118] },
  { name: 'stadium concourse', layer: L.concrete, whole: true, ring: [647, -827, 723, -895, 783, -900, 898, -780, 876, -727, 799, -661, 747, -661, 639, -780] },
  { name: 'stadium forecourt', layer: L.paver, whole: true, ring: [604, -668, 616, -652, 668, -690, 720, -716, 700, -750, 650, -762, 640, -712] },
  { name: 'downtown', layer: L.concrete, street: true, ring: [427, -1914, 797, -2387, 1033, -2203, 663, -1730] },
  { name: 'California Avenue', layer: L.concrete, street: true, ring: [2015, 325, 2331, -143, 2405, -93, 2089, 375] },
  { name: 'shopping center', layer: L.paver, street: true, ring: [-296, -1772, -225, -1875, -132, -1890, -2, -1848, 49, -1814, 7, -1755, -18, -1713, 49, -1662, -86, -1524, -145, -1574, -191, -1536, -225, -1507, -296, -1511, -300, -1700] },
];
/** The malls of the campus: streets in the map, but closed to cars. No lines, no car signs, no painted curbs; bollards, benches and bike racks instead. */
export const isMall = (name?: string): boolean => !!name && / Mall$/.test(name);
/** Is the strip beside a curb paved here? */
export const pavedVerge = (x: number, z: number): boolean => PAVED.some(p => p.street && pointInRing(p.ring, x, z));

/** Paving of the square that a piece of path (x, z pairs) lies in, or its own. */
export function pathLayer(p: ArrayLike<number>, own: number): number { let x = 0, z = 0; const n = p.length / 2; for (let i = 0; i < n; i++) { x += p[i * 2] / n; z += p[i * 2 + 1] / n; } for (const q of PAVED) if (q.whole && pointInRing(q.ring, x, z)) return q.layer; return own; }

const cache = new WeakMap<MapData, { area: Area; layer: number }[]>();
export function pavedAreas(map: MapData): { area: Area; layer: number }[] {
  let o = cache.get(map); if (o) return o; o = PAVED.map(p => {
    const r = p.ring, ring = Float32Array.from([...r, r[0], r[1]]), rings: Float32Array[] = [ring]; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); }
    for (const [x, z, q] of p.holes ?? []) { const c: number[] = []; for (let k = 0; k <= 20; k++) c.push(x + Math.cos((k % 20) * Math.PI / 10) * q, z + Math.sin((k % 20) * Math.PI / 10) * q); rings.push(Float32Array.from(c)); }
    if (p.beds) for (const w of map.areaGrid.query(x0, z0, x1, z1)) { if (w.kind !== 'wood') continue; const b = w.rings[0], size = Math.abs(area2(b)) / 2; let all = size > 40 && size < 600; for (let i = 0; i < b.length && all; i += 2) all = pointInRing(ring, b[i], b[i + 1]); if (all) rings.push(b); }
    return { area: { kind: 'plaza', rings, bbox: [x0, z0, x1, z1] } as Area, layer: p.layer };
  }); cache.set(map, o); return o;
}
