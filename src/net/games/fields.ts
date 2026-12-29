/** Where the games are played: lawns and pitches of the real map, fitted with a rectangle that is level, clear and away from the quiet places. */
import { Cls, pointInRings, type Area, type MapData } from '../../core/mapdata';
import { isQuiet } from '../../core/quiet';
import type { NetGameField } from '../api';

export type FieldUse = /** level and empty: wheels and a rolling ball */ 'ball' | /** grass to run on, a few trees are fine */ 'run' | /** a round zone with corners to hide behind */ 'hide';
/** Half sizes in metres: a field may not be smaller than `min` and is cut down to `max`. */
const SIZE = { ball: { min: [30, 17], max: [44, 27] }, run: { min: [26, 17], max: [48, 34] } } as const;
/** Where players start and where the flags stand, seen from the ends of a field, and the middle: nothing at all may stand there. */ const BASE = { deep: 9, wide: 10, middle: 5 };
/** Planted beds that are drawn larger than the map has them: the ring in the middle of the Oval and the one at its tip. */ const BEDS = [{ x: 20.1, z: -260.2, r: 17 }, { x: 55.4, z: -392.7, r: 13 }];
/** Metres to keep from a quiet place, measured from the edge of the game. */ const QUIET_MARGIN = 60;
const HIDE_RADIUS = 70, KINDS = new Set(['pitch', 'grass', 'park', 'stadium']), WHEELS = (1 << Cls.Service) * 2 - 1;

/** Something that may turn out to be a field; looking closer costs a few milliseconds, so it waits until it is needed. */
interface Candidate { x: number; z: number; field(): NetGameField | null }
const cache = new WeakMap<MapData, Partial<Record<FieldUse, Candidate[]>>>();
function candidates(map: MapData, use: FieldUse): Candidate[] {
  let c = cache.get(map); if (!c) cache.set(map, (c = {})); return (c[use] ??= use === 'hide' ? hidingPlaces(map) : lawns(map, use));
}
const lazy = (x: number, z: number, make: () => NetGameField | null): Candidate => { let f: NetGameField | null | undefined; return { x, z, field: () => (f === undefined ? (f = make()) : f) }; };
/** Every usable field. Slow the first time. */
export function fields(map: MapData, use: FieldUse): NetGameField[] {
  const out: NetGameField[] = []; for (const c of candidates(map, use)) { const f = c.field(); if (f && !out.some(o => Math.hypot(o.x - f.x, o.z - f.z) < 60)) out.push(f); } return out;
}
/** The closest one to a point. */
export function nearestField(map: MapData, use: FieldUse, x: number, z: number): NetGameField | null {
  const near = [...candidates(map, use)].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)); for (const c of near) { const f = c.field(); if (f) return f; } return null;
}

/** Field coordinates: u along the length, v across. */
export const toWorld = (f: NetGameField, u: number, v: number) => { const c = Math.cos(f.h), s = Math.sin(f.h); return { x: f.x + u * c - v * s, z: f.z + u * s + v * c }; };
export const toField = (f: NetGameField, x: number, z: number) => { const c = Math.cos(f.h), s = Math.sin(f.h), dx = x - f.x, dz = z - f.z; return { u: dx * c + dz * s, v: -dx * s + dz * c }; };
/** Metres outside the field, 0 inside. A field without width is a circle. */
export function outside(f: NetGameField, x: number, z: number): number {
  if (!f.w) return Math.max(0, Math.hypot(x - f.x, z - f.z) - f.l); const { u, v } = toField(f, x, z); return Math.hypot(Math.max(0, Math.abs(u) - f.l), Math.max(0, Math.abs(v) - f.w));
}

/** Not for games: works of art, flower beds, nets, sand and places of remembrance. */
const NOT_HERE = /garden|sculpture|memorial|cemetery|tennis|volleyball|diamond|softball|dog/i;
function lawns(map: MapData, use: 'ball' | 'run'): Candidate[] {
  return map.areas.filter(a => KINDS.has(a.kind) && (a.bbox[2] - a.bbox[0]) * (a.bbox[3] - a.bbox[1]) > 1500 && !NOT_HERE.test(`${a.name ?? ''} ${a.sport ?? ''}`) && !/tennis|basketball|equestrian|baseball/.test(a.sport ?? '') && (a.kind !== 'stadium' || a.name))
    .map(a => lazy((a.bbox[0] + a.bbox[2]) / 2, (a.bbox[1] + a.bbox[3]) / 2, () => fit(map, a, use)));
}
/** What players see. The game never shows the university's name. */
function title(a: Area): string {
  const name = (a.name ?? '').replace(/^Stanford\s+/i, '') || (a.sport && !/;|multi/.test(a.sport) ? `${a.sport.replace(/_/g, ' ')} pitch` : 'the playing field'); return name[0].toUpperCase() + name.slice(1);
}
/** Largest usable rectangle in an area: try the directions of its longest edges and shrink until everything is fine. */
function fit(map: MapData, a: Area, use: 'ball' | 'run'): NetGameField | null {
  const r = a.rings[0], n = r.length / 2 - 1, { min, max } = SIZE[use]; let best: NetGameField | null = null;
  const edges = Array.from({ length: n }, (_, i) => ({ d: Math.hypot(r[i * 2 + 2] - r[i * 2], r[i * 2 + 3] - r[i * 2 + 1]), h: Math.atan2(r[i * 2 + 3] - r[i * 2 + 1], r[i * 2 + 2] - r[i * 2]) })).sort((p, q) => q.d - p.d).slice(0, 4);
  for (const h of [...edges.map(e => e.h), 0, Math.PI / 4]) for (const turn of [0, Math.PI / 2]) {
    const H = h + turn, c = Math.cos(H), s = Math.sin(H); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let i = 0; i < n; i++) { const u = r[i * 2] * c + r[i * 2 + 1] * s, v = -r[i * 2] * s + r[i * 2 + 1] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2, name = title(a);
    for (const [du, dv] of [[0, 0], [.18, 0], [-.18, 0], [0, .15], [0, -.15]]) {
      const cu = um + du * (u1 - u0), cv = vm + dv * (v1 - v0), f: NetGameField = { name, x: cu * c - cv * s, z: cu * s + cv * c, h: Math.atan2(s, c), l: Math.min(max[0], (u1 - u0) / 2 - 1), w: Math.min(max[1], (v1 - v0) / 2 - 1) };
      while (f.l >= min[0] && f.w >= min[1] && f.l * f.w > (best ? best.l * best.w : 0)) { if (f.l >= f.w && usable(map, a, f, use)) { best = { ...f }; break; } f.l -= 1; f.w -= f.w / f.l * .8; }
    }
  }
  return best;
}
function usable(map: MapData, a: Area, f: NetGameField, use: 'ball' | 'run'): boolean {
  const R = Math.hypot(f.l, f.w); if (isQuiet(f.x, f.z, R + QUIET_MARGIN) || !map.inWorld(f.x, f.z, R + 40)) return false;
  // Inside the area, on one plane, nothing built, paved for cars or under water.
  let h0 = 0; const hs: number[] = [], us: number[] = [], vs: number[] = [];
  for (let i = -4; i <= 4; i++) for (let j = -3; j <= 3; j++) { const u = (i / 4) * f.l, v = (j / 3) * f.w, p = toWorld(f, u, v); if (!pointInRings(a.rings, p.x, p.z) || map.buildingAt(p.x, p.z)) return false; const h = map.height(p.x, p.z); hs.push(h); us.push(u); vs.push(v); h0 += h; }
  h0 /= hs.length; let su = 0, sv = 0, uu = 0, vv = 0; hs.forEach((h, i) => { su += us[i] * (h - h0); sv += vs[i] * (h - h0); uu += us[i] ** 2; vv += vs[i] ** 2; }); const gu = su / uu, gv = sv / vv, slope = Math.hypot(gu, gv), rough = Math.max(...hs.map((h, i) => Math.abs(h - h0 - gu * us[i] - gv * vs[i])));
  if (slope > (use === 'ball' ? .022 : .05) || rough > (use === 'ball' ? .45 : 1.2)) return false;
  const inside = (x: number, z: number, m: number) => { const q = toField(f, x, z); return Math.abs(q.u) < f.l + m && Math.abs(q.v) < f.w + m; }, x0 = f.x - R, x1 = f.x + R, z0 = f.z - R, z1 = f.z + R;
  for (const b of map.buildingGrid.query(x0, z0, x1, z1)) for (let i = 0; i < b.rings[0].length; i += 2) if (inside(b.rings[0][i], b.rings[0][i + 1], 2)) return false;
  for (const w of map.areaGrid.query(x0, z0, x1, z1)) if (w.kind === 'water' || w.kind === 'pool' || w.kind === 'fountain' || w.kind === 'flowerbed') for (let i = 0; i < w.rings[0].length; i += 2) if (inside(w.rings[0][i], w.rings[0][i + 1], 3)) return false;
  for (const b of BEDS) { const q = toField(f, b.x, b.z); if (Math.hypot(Math.max(0, Math.abs(q.u) - f.l), Math.max(0, Math.abs(q.v) - f.w)) < b.r) return false; }
  for (const e of map.edgeGrid.query(x0, z0, x1, z1)) if (WHEELS & (1 << e.cls)) for (let s = 0; s <= e.len; s += 4) { const p = map.along(e, s); if (inside(p.x, p.z, e.w / 2)) return false; }
  // A few trees and benches make a running game better, but not walls and fences, and nothing where people start.
  const o = obstacles(map); let few = 0; const allowed = use === 'ball' ? 0 : 10;
  for (const i of o.near(x0, z0, x1, z1)) { const x = o.x[i], z = o.z[i]; if (!inside(x, z, 1.5)) continue; if (o.what[i] === LONG || ++few > allowed) return false; const q = toField(f, x, z); if ((Math.abs(q.u) > f.l - BASE.deep && Math.abs(q.v) < BASE.wide) || Math.hypot(q.u, q.v) < BASE.middle) return false; }
  return true;
}

/** Lying flat. */ const FLAT = new Set(['manhole', 'cattle_grid']), TREE = 0, THING = 1, LONG = 2;
/** Everything one can run into: trees, street furniture, and walls, hedges and fences as a row of points. Sorted into 64 m cells once, because there are more than a hundred thousand. */
class Obstacles {
  readonly x: number[] = []; readonly z: number[] = []; readonly what: number[] = []; private cells = new Map<number, number[]>();
  constructor(map: MapData) {
    for (let i = 0; i < map.trees.count; i++) this.add(map.trees.x[i], map.trees.z[i], TREE); for (const p of map.props) if (!FLAT.has(p.kind)) this.add(p.x, p.z, THING);
    for (const { pts: p, tunnel } of map.lines) if (!tunnel) for (let i = 2; i < p.length; i += 2) { const n = Math.ceil(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / 1.5) || 1; for (let k = 0; k <= n; k++) this.add(p[i - 2] + ((p[i] - p[i - 2]) * k) / n, p[i - 1] + ((p[i + 1] - p[i - 1]) * k) / n, LONG); }
  }
  private add(x: number, z: number, what: number) { const k = cell(x, z), l = this.cells.get(k), i = this.x.push(x) - 1; this.z.push(z); this.what.push(what); if (l) l.push(i); else this.cells.set(k, [i]); }
  *near(x0: number, z0: number, x1: number, z1: number): Generator<number> { for (let x = Math.floor(x0 / 64); x <= Math.floor(x1 / 64); x++) for (let z = Math.floor(z0 / 64); z <= Math.floor(z1 / 64); z++) yield* this.cells.get((x + 512) * 1024 + z + 512) ?? []; }
  /** Is there room for a person? */ free(x: number, z: number, r = 1.3) { for (const i of this.near(x - r, z - r, x + r, z + r)) if (Math.hypot(this.x[i] - x, this.z[i] - z) < r) return false; return true; }
}
const cell = (x: number, z: number) => (Math.floor(x / 64) + 512) * 1024 + Math.floor(z / 64) + 512, known = new WeakMap<MapData, Obstacles>();
function obstacles(map: MapData) { let o = known.get(map); if (!o) known.set(map, (o = new Obstacles(map))); return o; }
/** Can somebody stand here: outdoors, on dry ground, not in a bed, a hedge or a fountain? */
export function standable(map: MapData, x: number, z: number): boolean {
  return !map.buildingAt(x, z) && !BEDS.some(b => Math.hypot(b.x - x, b.z - z) < b.r) && !map.areasAt(x, z).some(w => w.kind === 'water' || w.kind === 'pool' || w.kind === 'fountain' || w.kind === 'flowerbed') && obstacles(map).free(x, z);
}

/** Round zones among campus buildings and trees, spread over the map and named after what stands there. */
function hidingPlaces(map: MapData): Candidate[] {
  const R = HIDE_RADIUS, found: { x: number; z: number; score: number; name: string }[] = [], out: Candidate[] = [];
  for (let x = -1300; x <= 1500; x += 50) for (let z = -1100; z <= 1100; z += 50) {
    let built = 0, homes = 0, name = '', closest = R; for (const b of map.buildingGrid.query(x - R, z - R, x + R, z + R)) { const d = Math.hypot(b.cx - x, b.cz - z); if (b.part || d > R + 15) continue; if (b.use === 'house' || b.use === 'medical' || !b.campus) homes++; else if (b.area > 150) built++; if (b.name && b.use !== 'dorm' && b.name.length < 34 && !/stanford|church|memorial|police|safety|medical|hospital/i.test(b.name) && d < closest) { closest = d; name = b.name; } }
    if (built < 3 || homes || !name || isQuiet(x, z, R + QUIET_MARGIN)) continue; let trees = 0; const o = obstacles(map); for (const i of o.near(x - R, z - R, x + R, z + R)) if (o.what[i] === TREE && Math.hypot(o.x[i] - x, o.z[i] - z) < R) trees++; if (trees < 3) continue; found.push({ x, z, score: Math.min(built, 9) + Math.min(trees, 24) / 4, name });
  }
  found.sort((a, b) => b.score - a.score);
  for (const { x, z, name } of found) {
    if (out.some(o => Math.hypot(o.x - x, o.z - z) < R * 1.6)) continue; const f = { name, x, z, h: 0, l: R, w: 0 }; if (calm(map, f) && freeSpots(f, map, 14).length === 14) out.push(lazy(x, z, () => f));
  }
  return out;
}
/** No through traffic, no lake, no cliffs. */
function calm(map: MapData, { x, z, l: R }: NetGameField): boolean {
  let lo = 1e9, hi = -1e9; for (let k = 0; k < 24; k++) { const r = (R * ((k % 3) + 1)) / 3, h = map.height(x + Math.cos(k) * r, z + Math.sin(k) * r); lo = Math.min(lo, h); hi = Math.max(hi, h); } if (hi - lo > 9) return false;
  for (const e of map.edgeGrid.query(x - R, z - R, x + R, z + R)) if (e.cls <= Cls.Secondary) for (let s = 0; s <= e.len; s += 8) { const p = map.along(e, s); if (Math.hypot(p.x - x, p.z - z) < R - 8) return false; }
  for (const w of map.areaGrid.query(x - R, z - R, x + R, z + R)) if (w.kind === 'water' && Math.hypot((w.bbox[0] + w.bbox[2]) / 2 - x, (w.bbox[1] + w.bbox[3]) / 2 - z) < R) return false; return true;
}
/** Up to n places to stand, spread over the field. The same on every computer. */
export function freeSpots(f: NetGameField, map: MapData, n: number): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i < n * 14 && out.length < n; i++) { const a = i * 2.39996, r = f.l * .75 * Math.sqrt((i + .5) / (n * 1.4) % 1), p = f.w ? toWorld(f, Math.cos(a) * r, Math.sin(a) * r * (f.w / f.l)) : { x: f.x + Math.cos(a) * r, z: f.z + Math.sin(a) * r }; if (standable(map, p.x, p.z) && !out.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 3)) out.push(p); }
  return out;
}
