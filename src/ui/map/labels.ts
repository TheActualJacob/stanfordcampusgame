import type { MapData, Poi } from '../../core/mapdata';
import { placeList } from '../logic/places';
/** Street and place labels for the full map: candidates are computed once, collisions resolved per view. */
interface Street { name: string; x: number; z: number; a: number; len: number; cls: number }
export interface Label { text: string; x: number; y: number; a: number; kind: 'street' | 'place' | 'area' }
export class Labels {
  private streets: Street[] = []; readonly places: Poi[]; private areas: { name: string; x: number; z: number; size: number }[] = []; private rank: Map<Poi, number>;
  constructor(map: MapData) {
    const seen = new Map<string, { x: number; z: number }[]>();
    for (const e of [...map.edges].filter(e => e.name && e.cls <= 6 && e.len > 25).sort((a, b) => b.len - a.len)) { const p = map.along(e, e.len / 2), at = seen.get(e.name!) ?? []; if (at.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 420)) continue; at.push(p); seen.set(e.name!, at); let a = p.heading; if (Math.cos(a) < 0) a += Math.PI; this.streets.push({ name: e.name!, x: p.x, z: p.z, a, len: e.len, cls: e.cls }); }
    this.streets.sort((a, b) => a.cls - b.cls || b.len - a.len);
    for (const a of map.areas) if (a.name && !/^stanford university$/i.test(a.name) && /^(park|stadium|golf|cemetery|wood|zone_school|zone_retail|zone_hospital|zone_university|grass|plaza)$/.test(a.kind)) { const w = a.bbox[2] - a.bbox[0], h = a.bbox[3] - a.bbox[1]; this.areas.push({ name: a.name.split(';')[0], x: (a.bbox[0] + a.bbox[2]) / 2, z: (a.bbox[1] + a.bbox[3]) / 2, size: Math.sqrt(w * h) }); } this.areas.sort((a, b) => b.size - a.size);
    this.places = placeList(map); this.rank = new Map(this.places.map(p => { const b = p.building ? map.buildingById.get(p.building) : undefined; return [p, (b ? Math.sqrt(b.area) + b.h * 2 : 0) + (/Tower|Church|Chapel|Stadium|Library|Museum|Union|Quad|Hospital/i.test(p.name) ? 90 : 0) + (p.kind === 'building' ? 0 : 12)]; }));
    this.places.sort((a, b) => this.rank.get(b)! - this.rank.get(a)!);
  }
  /** Pick non-overlapping labels for a view: centre, px per metre, size in px. `measure` returns text width. */
  layout(cx: number, cz: number, k: number, w: number, h: number, o: { places: boolean; unit: number; measure(t: string, kind: Label['kind']): number }): Label[] {
    const out: Label[] = [], G = 26 * o.unit, cell = new Map<number, number[]>(), X = (x: number) => (x - cx) * k + w / 2, Y = (z: number) => (z - cz) * k + h / 2, id = (x: number, y: number) => Math.floor(x / G) * 5000 + Math.floor(y / G);
    // A label is a row of discs along its baseline, which also works for rotated street names.
    const claim = (x: number, y: number, tw: number, th: number, a: number) => {
      const c = Math.cos(a), s = Math.sin(a), r = th * .56, n = Math.max(1, Math.ceil(tw / (th * .9))), pts: number[] = [];
      for (let i = 0; i <= n; i++) { const q = (i / n - .5) * Math.max(0, tw - th), px = x + c * q, py = y + s * q; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const l = cell.get(id(px + u * G, py + v * G)); if (l) for (let j = 0; j < l.length; j += 3) if (Math.hypot(l[j] - px, l[j + 1] - py) < l[j + 2] + r) return false; } pts.push(px, py); }
      for (let i = 0; i < pts.length; i += 2) { const q = id(pts[i], pts[i + 1]), l = cell.get(q); if (l) l.push(pts[i], pts[i + 1], r); else cell.set(q, [pts[i], pts[i + 1], r]); } return true;
    };
    const put = (text: string, wx: number, wz: number, a: number, kind: Label['kind'], th: number, room = Infinity) => { const x = X(wx), y = Y(wz); if (x < -40 || y < -20 || x > w + 40 || y > h + 20) return; const tw = o.measure(text, kind) + 8 * o.unit; if (tw > room) return; if (claim(x, y, tw, th * o.unit, a)) out.push({ text, x, y, a, kind }); };
    let n = 0; for (const a of this.areas) { if (a.size * k < 70 || n > 40) break; if (a.size * k < 1800) { put(a.name, a.x, a.z, 0, 'area', 15, a.size * k * 1.7); n++; } }
    if (o.places && k > .3) { n = 0; const need = k > 1.6 ? 0 : k > .9 ? 28 : k > .5 ? 60 : 110; for (const p of this.places) { if (n > 90) break; if (this.rank.get(p)! < need) break; const l = out.length; put(p.name, p.x, p.z, 0, 'place', 14); if (out.length > l) n++; } }
    const maxCls = k > .9 ? 6 : k > .42 ? 5 : k > .22 ? 4 : 3; n = 0; for (const s of this.streets) { if (s.cls > maxCls || n > 70) break; const l = out.length; put(s.name, s.x, s.z, s.a, 'street', 13); if (out.length > l) n++; }
    return out;
  }
}
