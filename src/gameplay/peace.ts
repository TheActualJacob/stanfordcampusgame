/**
 * Where gameplay leaves the world alone. `isQuiet` (core) covers the three places nothing may touch. On top of that, nothing playful is put next to
 * memorial stones, cemeteries, places of worship, a garden made for a survivor, or small children: no collectables, pranks, targets, deliveries or jobs.
 */
import type { MapData } from '../core/mapdata';
import { isQuiet } from '../core/quiet';
import type { XZ } from './places';

const KINDS = /^(memorial|place_of_worship|kindergarten|childcare|school|prep_school|clinic|doctors|social_facility)$/;
const NAMES = /Contemplative|In Memory|Memorial Tablet|Gay Liberation|Angel of Grief|Eternal Repose|\bChurch\b|First Hospital|Chapel|Cemetery/i;
const cache = new WeakMap<MapData, XZ[]>();
function spots(m: MapData): XZ[] {
  let l = cache.get(m); if (l) return l; l = m.pois.filter(p => KINDS.test(p.kind) || NAMES.test(p.name)).map(p => ({ x: p.x, z: p.z }));
  for (const b of m.buildings) if (b.use === 'church' || (b.name && NAMES.test(b.name))) l.push({ x: b.cx, z: b.cz });
  for (const a of m.areas) if (a.kind === 'cemetery' || a.kind === 'playground') l.push({ x: (a.bbox[0] + a.bbox[2]) / 2, z: (a.bbox[1] + a.bbox[3]) / 2 });
  cache.set(m, l); return l;
}
/** May something playful go here? */
export function playful(m: MapData, p: XZ, r = 28): boolean { if (isQuiet(p.x, p.z, 25)) return false; for (const q of spots(m)) if (Math.abs(q.x - p.x) < r && Math.abs(q.z - p.z) < r && Math.hypot(q.x - p.x, q.z - p.z) < r) return false; return true; }
