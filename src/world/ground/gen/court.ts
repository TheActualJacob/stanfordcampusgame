/** The inner court of the Main Quad. The landmarks lay its paving a hand's width above the terrain, so the ground keeps out of the way: plain paving, no paths, no grass, except in the eight round beds. */
import type { Area, MapData } from '../../../core/mapdata';
import { area2, contains, makeShape, overlaps, subtract, type Poly, type Shape } from './convex';
import { L, WHITE } from './layers';

const OUTLINE: Poly = [-126.18, -57.24, 45.6, -11.34, 26.44, 60.35, -145.33, 14.45];
const COURT = makeShape(OUTLINE, L.paver, 0, WHITE)!, closed = (p: ArrayLike<number>) => Float32Array.from([...Array.from(p), p[0], p[1]]);

const cache = new WeakMap<MapData, Area>();
/** The court as a map area with the beds cut out of it. */
export function courtArea(map: MapData): Area {
  let a = cache.get(map); if (a) return a; const { x0, z0, x1, z1 } = COURT, beds: Float32Array[] = [];
  for (const w of map.areaGrid.query(x0, z0, x1, z1)) { if (w.kind !== 'wood') continue; const r = w.rings[0], n = r.length / 2, size = Math.abs(area2(r)) / 2; let all = size > 40 && size < 600; for (let i = 0; i < n && all; i++) all = contains(COURT, r[i * 2], r[i * 2 + 1]); if (all) beds.push(r); }
  a = { kind: 'plaza', rings: [closed(OUTLINE), ...beds], bbox: [x0, z0, x1, z1] } as Area; cache.set(map, a); return a;
}
/** Cuts the court out of a list of paths. */
export function outsideCourt(list: Shape[]): Shape[] {
  if (!list.some(s => s.x1 > COURT.x0 && s.x0 < COURT.x1 && s.z1 > COURT.z0 && s.z0 < COURT.z1 && overlaps(s.p, COURT))) return list;
  return list.flatMap(s => (overlaps(s.p, COURT) ? subtract([s.p], COURT, []).map(p => makeShape(p, s.layer, s.prio, s.tint)).filter(q => q !== null) : [s]));
}
