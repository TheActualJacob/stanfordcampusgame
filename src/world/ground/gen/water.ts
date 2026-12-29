/** Water bodies: levels, depths and point lookup. */
import { pointInRings, type Area, type MapData } from '../../../core/mapdata';

export interface WaterBody { area: Area; kind: 'lake' | 'pool' | 'fountain'; /** surface height */ y: number; /** basin floor for pools and fountains, which have no hole in the physics terrain */ depth: number | null; /** top of the coping or basin rim */ rim: number }
const POOL_DEPTH = 1.5, FOUNTAIN_DEPTH = 0.35;

/** Lakes that are full. The rest of the mapped water in this map is a small pond filled to its lowest bank. */
const LEVEL: Record<string, number> = { 'Lake Lagunita': 0.18 };

export function waterBodies(map: MapData): WaterBody[] {
  const out: WaterBody[] = [];
  for (const area of map.areas) {
    if (area.kind !== 'water' && area.kind !== 'pool' && area.kind !== 'fountain') continue;
    const r = area.rings[0], rim: number[] = []; for (let i = 0; i < r.length; i += 2) rim.push(map.height(r[i], r[i + 1])); rim.sort((a, b) => a - b); const top = rim[rim.length - 1];
    if (area.kind === 'pool') { const y = top - 0.06; out.push({ area, kind: 'pool', y, depth: POOL_DEPTH, rim: top + 0.05 }); continue; }
    if (area.kind === 'fountain') { out.push({ area, kind: 'fountain', y: top + 0.3, depth: FOUNTAIN_DEPTH, rim: top + 0.42 }); continue; }
    let lo = 1e9; const st = Math.max(3, (area.bbox[2] - area.bbox[0]) / 60); for (let x = area.bbox[0]; x <= area.bbox[2]; x += st) for (let z = area.bbox[1]; z <= area.bbox[3]; z += st) if (pointInRings(area.rings, x, z)) lo = Math.min(lo, map.height(x, z)); if (lo > 1e8) lo = rim[0];
    // fill from the lowest point up to a share of the typical bank height
    const mid = rim[rim.length >> 1], share = LEVEL[area.name ?? ''] ?? 0.5, y = Math.max(lo + 0.35, Math.min(lo + 3, lo + (mid - lo) * share)); out.push({ area, kind: 'lake', y, depth: null, rim: y });
  }
  return out;
}
export function waterDepth(w: WaterBody, ground: number): number { return w.depth ?? w.y - ground; }
