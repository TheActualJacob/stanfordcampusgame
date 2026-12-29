import { MASK, type AreaKind, type MapData, type Poi } from '../../core/mapdata';
/** "Where am I": street, area and place names from the map. No DOM. */
const NAMED: Partial<Record<AreaKind, number>> = { plaza: 6, park: 5, stadium: 6, pitch: 5, cemetery: 5, golf: 4, fountain: 6, pool: 5, grass: 5, wood: 4, zone_school: 3, zone_retail: 3, zone_hospital: 3, zone_residential: 3, zone_university: 1 };
const tidy = (s: string) => s.split(/[;:|]/)[0].replace(/\s*\([^)]*\)\s*/g, ' ').trim();

export function zoneName(map: MapData, x: number, z: number): string {
  let best = '', score = 0, size = Infinity;
  for (const a of map.areasAt(x, z)) {
    const p = a.name ? NAMED[a.kind] ?? 0 : 0; if (!p) continue;
    const s = (a.bbox[2] - a.bbox[0]) * (a.bbox[3] - a.bbox[1]); if (p > score || (p === score && s < size)) { best = tidy(a.name!); score = p; size = s; }
  }
  if (score > 1) return best;
  const b = map.buildingAt(x, z); if (b?.name) return tidy(b.name);
  return best;
}

export function streetName(map: MapData, x: number, z: number, driving: boolean): string {
  const h = map.nearestEdge(x, z, driving ? MASK.drive : MASK.all, driving ? 28 : 22, e => !!e.name);
  return h && h.dist < h.edge.w / 2 + (driving ? 14 : 12) ? tidy(h.edge.name!) : '';
}

/** Places worth a label: leaves out offices and medical practices, which are mostly people's names. */
const GROUPS: Record<string, string> = { building: 'building', cafe: 'cafe', restaurant: 'food', fast_food: 'food', ice_cream: 'cafe', bar: 'food', library: 'book', theatre: 'ticket', events_venue: 'ticket', attraction: 'eye', monument: 'eye', gallery: 'eye', arts_centre: 'ticket', fountain: 'fountain', park: 'tree', bus_station: 'bus', police: 'shield', hotel: 'home', fitness_centre: 'heart', sports_centre: 'heart', marketplace: 'bag', university: 'cap', college: 'cap', fuel: 'bolt', post_office: 'box', shop: 'bag' };
export const poiIcon = (p: Poi) => GROUPS[p.kind.split(';')[0]] ?? null;
export function placeList(map: MapData): Poi[] { const seen = new Set<string>(); return map.pois.filter(p => { if (!poiIcon(p) || p.name.length < 3) return false; const k = p.name + '|' + Math.round(p.x / 120) + '|' + Math.round(p.z / 120); if (seen.has(k)) return false; seen.add(k); return true; }); }
/** Ranked name search: prefix, then word start, then anywhere; nearer first on ties. */
export function searchPlaces(list: Poi[], q: string, near: { x: number; z: number }, max = 8): Poi[] {
  const s = q.trim().toLowerCase(); if (s.length < 2) return [];
  const r: { p: Poi; k: number }[] = [];
  for (const p of list) { const n = p.name.toLowerCase(), i = n.indexOf(s); if (i < 0) continue; r.push({ p, k: (i === 0 ? 0 : /[\s'&-]/.test(n[i - 1]) ? 1e5 : 2e5) + Math.hypot(p.x - near.x, p.z - near.z) - (p.building ? 3e4 : 0) }); }
  return r.sort((a, b) => a.k - b.k).slice(0, max).map(q => q.p);
}
