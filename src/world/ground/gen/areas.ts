/** Mapped areas binned to the cells of a chunk: whole-cell coverage plus the few boundary edges that cross each cell. No polygon clipping library needed. */
import type { Area, MapData } from '../../../core/mapdata';
import { split, inside, outside, type Poly } from './convex';
import { courtArea } from './court';
import { pavedAreas } from './fixes';
import { infields } from './pitches';
import { AREA_LAYER, AREA_ORDER, L, TINT, WHITE, layerOfTag, type Tint } from './layers';

export interface AreaStyle { layer: number; tint: Tint }
export interface CellArea { area: Area; style: AreaStyle; prio: number; /** boundary edges in this cell, x0,z0,x1,z1 each; null = fully covered */ edges: number[] | null; /** is the cell's reference point inside? */ ref: boolean }
const REF = 0.01371, REFZ = 0.00713;

const covers = (a: Area, x: number, z: number) => a.bbox[0] < x && a.bbox[2] > x && a.bbox[1] < z && a.bbox[3] > z;
/** The mapped "fountain" at White Plaza is the paved star around the pool; the pool itself is the unnamed water area inside it. */
export const isStar = (a: Area) => a.kind === 'fountain' && a.name === 'White Memorial Fountain';
export const isStarPool = (a: Area) => a.kind === 'water' && covers(a, 28, 281) && a.bbox[2] - a.bbox[0] < 20;
/** Other fountains modelled there: a point inside, and how far the water stands above the highest ground along the outline. Old Union, the roundabout by Computer Science, Memorial Hall, the library court. */
const MODELLED: [x: number, z: number, level: number][] = [[-22, 268, 0.3], [-295.5, -242.1, 0.36], [261.3, -93.9, 0.45], [119.4, 46.9, 0.42]];
const modelled = (a: Area) => (a.kind === 'fountain' ? MODELLED.find(m => covers(a, m[0], m[1])) : undefined);
const FOUNTAIN_LEVEL = 0.3;
export const fountainLevel = (a: Area) => modelled(a)?.[2] ?? FOUNTAIN_LEVEL;
/** Fountains modelled in detail by `src/world/landmarks2`. Their water still answers `waterAt`, but no water, wall or basin is drawn by the ground, which paves the spot instead. */
export const isModelled = (a: Area) => isStar(a) || isStarPool(a) || !!modelled(a);
export function areaStyle(a: Area): AreaStyle {
  if (a.kind === 'fountain' && isModelled(a)) return { layer: L.paver, tint: WHITE };
  const sport = a.sport ?? '', tag = layerOfTag(a.surface);
  if (a.kind === 'pitch') {
    if (/tennis|pickleball|racquet/.test(sport)) return { layer: L.court, tint: /decoturf/.test(a.surface ?? '') ? TINT.courtBlue : TINT.courtGreen };
    if (/basketball|handball|four_square|tetherball|badminton/.test(sport)) return tag === L.lawn || tag === L.turf ? { layer: tag, tint: WHITE } : tag === L.asphalt ? { layer: L.asphalt, tint: WHITE } : { layer: L.court, tint: TINT.courtGrey };
    if (/beach|equestrian/.test(sport)) return { layer: tag ?? L.sand, tint: WHITE }; if (/boules|bocce|bowls/.test(sport)) return { layer: L.gravel, tint: WHITE };
    return { layer: tag === L.court ? L.court : tag ?? L.turf, tint: tag === L.court ? TINT.courtGreen : WHITE };
  }
  if (a.kind === 'track') return /horse/.test(sport) || tag === L.soil ? { layer: L.soil, tint: WHITE } : { layer: L.court, tint: TINT.track };
  if (a.kind === 'playground') return tag !== undefined && tag !== L.court ? { layer: tag, tint: WHITE } : { layer: L.court, tint: TINT.play };
  if (a.kind === 'golf') return { layer: L.lawn, tint: TINT.golf }; if (a.kind === 'farm') return { layer: L.soil, tint: TINT.farm }; if (a.kind === 'flowerbed') return { layer: L.soil, tint: TINT.flower };
  return { layer: (a.kind === 'parking' || a.kind === 'stall' || a.kind === 'plaza' ? tag : undefined) ?? AREA_LAYER[a.kind] ?? L.terrain, tint: WHITE };
}

/** Calls `cell(i, j, edges | null, ref)` for every cell of an n×n grid that the rings touch or cover. */
export function rasterArea(rings: ArrayLike<number>[], x0: number, z0: number, cs: number, n: number, cell: (k: number, edges: number[] | null, ref: boolean) => void): void {
  const size = cs * n, rows: number[][] = [], local = new Map<number, number[]>(); let i0 = n, i1 = -1, j0 = n, j1 = -1;
  for (const r of rings) for (let q = 2; q < r.length; q += 2) {
    const ax = r[q - 2] - x0, az = r[q - 1] - z0, bx = r[q] - x0, bz = r[q + 1] - z0, lo = Math.min(az, bz), hi = Math.max(az, bz);
    if (hi >= 0 && lo <= size) for (let j = Math.max(0, Math.floor((lo - REFZ) / cs)); j < n; j++) { const z = j * cs + REFZ; if (z > hi) break; if (az > z !== bz > z) (rows[j] ??= []).push(ax + ((bx - ax) * (z - az)) / (bz - az)); }
    const u0 = Math.max(0, Math.floor(Math.min(ax, bx) / cs)), u1 = Math.min(n - 1, Math.floor(Math.max(ax, bx) / cs)), v0 = Math.max(0, Math.floor(lo / cs)), v1 = Math.min(n - 1, Math.floor(hi / cs));
    for (let j = v0; j <= v1; j++) for (let i = u0; i <= u1; i++) if (segHitsBox(ax, az, bx, bz, i * cs, j * cs, cs)) { const k = j * n + i; let e = local.get(k); if (!e) local.set(k, (e = [])); e.push(r[q - 2], r[q - 1], r[q], r[q + 1]); i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
  }
  for (let j = 0; j < n; j++) {
    const xs = rows[j]; if (!xs && (j < j0 || j > j1)) continue; xs?.sort((a, b) => a - b); let c = 0;
    for (let i = 0; i < n; i++) { const x = i * cs + REF; while (xs && c < xs.length && xs[c] < x) c++; const ref = (c & 1) === 1, e = local.get(j * n + i); if (e) cell(j * n + i, e, ref); else if (ref) cell(j * n + i, null, true); }
  }
}
function segHitsBox(ax: number, az: number, bx: number, bz: number, x: number, z: number, s: number): boolean {
  let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
  for (const [d, lo, hi, a] of [[dx, x, x + s, ax], [dz, z, z + s, az]]) { if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) return false; continue; } let u = (lo - a) / d, v = (hi - a) / d; if (u > v) { const t = u; u = v; v = t; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return false; }
  return true;
}

const extra = new WeakMap<MapData, ReturnType<typeof infields>>();
export function binAreas(map: MapData, areas: Iterable<Area>, x0: number, z0: number, cs: number, n: number): CellArea[][] {
  const cells: CellArea[][] = new Array(n * n), near = (a: Area) => a.bbox[2] > x0 && a.bbox[0] < x0 + cs * n && a.bbox[3] > z0 && a.bbox[1] < z0 + cs * n;
  const list = [...areas].filter(a => AREA_LAYER[a.kind] !== undefined && near(a)).map(a => ({ a, prio: AREA_ORDER.indexOf(a.kind), style: areaStyle(a) }));
  let f = extra.get(map); if (!f) extra.set(map, (f = infields(map))); const P = AREA_ORDER.indexOf('pitch'); for (const a of f.grass) if (near(a)) list.push({ a, prio: -2, style: { layer: L.turf, tint: WHITE } }); for (const a of f.dirt) if (near(a)) list.push({ a, prio: P - 0.1, style: { layer: L.soil, tint: WHITE } });
  const court = courtArea(map); if (near(court)) list.push({ a: court, prio: -3, style: { layer: L.paver, tint: WHITE } });
  for (const p of pavedAreas(map)) if (near(p.area)) list.push({ a: p.area, prio: 99, style: { layer: p.layer, tint: WHITE } });
  list.sort((p, q) => p.prio - q.prio || size(p.a) - size(q.a));
  for (const { a, prio, style } of list) { rasterArea(a.rings, x0, z0, cs, n, (k, edges, ref) => { const c = (cells[k] ??= []); if (c.length && !c[c.length - 1].edges) return; c.push({ area: a, style, prio, edges, ref }); }); }
  return cells;
}
const size = (a: Area) => (a.bbox[2] - a.bbox[0]) * (a.bbox[3] - a.bbox[1]);

/** Splits a convex fragment along the area's boundary; (cx, cz) is the origin of the cell the edges belong to. */
export function splitByArea(p: Poly, c: { edges: number[] | null; ref: boolean }, cx: number, cz: number, hit: Poly[], miss: Poly[], from = 0): void {
  const e = c.edges; if (!e) { hit.push(p); return; }
  for (let k = from; k < e.length; k += 4) {
    if (!crossesInterior(p, e[k], e[k + 1], e[k + 2], e[k + 3])) continue;
    const dx = e[k + 2] - e[k], dz = e[k + 3] - e[k + 1], l = Math.hypot(dx, dz) || 1; split(p, -dz / l, dx / l, (dz * e[k] - dx * e[k + 1]) / l);
    const a = inside, b = outside; if (a && b) { splitByArea(a, c, cx, cz, hit, miss, k + 4); splitByArea(b, c, cx, cz, hit, miss, k + 4); return; }
  }
  let mx = 0, mz = 0; const n = p.length / 2; for (let i = 0; i < p.length; i += 2) { mx += p[i] / n; mz += p[i + 1] / n; }
  (insideAt(e, c.ref, cx, cz, mx, mz) ? hit : miss).push(p);
}
/** Parity test against a cell's own edges only. */
export function insideAt(e: number[], ref: boolean, cx: number, cz: number, x: number, z: number): boolean {
  const ax = cx + REF, az = cz + REFZ, dx = x - ax, dz = z - az; let q = ref;
  for (let k = 0; k < e.length; k += 4) { const s0 = dx * (e[k + 1] - az) - dz * (e[k] - ax) > 0, s1 = dx * (e[k + 3] - az) - dz * (e[k + 2] - ax) > 0; if (s0 === s1) continue; const ex = e[k + 2] - e[k], ez = e[k + 3] - e[k + 1], t0 = ex * (az - e[k + 1]) - ez * (ax - e[k]) > 0, t1 = ex * (z - e[k + 1]) - ez * (x - e[k]) > 0; if (t0 !== t1) q = !q; }
  return q;
}
function crossesInterior(p: Poly, ax: number, az: number, bx: number, bz: number): boolean {
  let t0 = 0, t1 = 1; const n = p.length, L = Math.hypot(bx - ax, bz - az);
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], l = Math.hypot(dx, dz); if (l < 1e-7) continue; const d0 = (dx * (az - p[j + 1]) - dz * (ax - p[j])) / l - 1e-5, d1 = (dx * (bz - p[j + 1]) - dz * (bx - p[j])) / l - 1e-5; if (d0 <= 0 && d1 <= 0) return false; if (d0 < 0) t0 = Math.max(t0, d0 / (d0 - d1)); else if (d1 < 0) t1 = Math.min(t1, d0 / (d0 - d1)); }
  return (t1 - t0) * L > 1e-4;
}
