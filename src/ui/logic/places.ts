import { MASK, type MapData, type Poi } from '../../core/mapdata';
/** Street and place names from the map. Areas are in areas.ts. No DOM. */
const tidy = (s: string) => s.split(/[;:|]/)[0].replace(/\s*\([^)]*\)\s*/g, ' ').trim();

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
