/** Water: where it stands, how deep it is, and its geometry. Lakes fill the terrain up to a level; pools and fountains are basins with an edge; creeks are shallow ribbons. */
import { WORLD, pointInRings, type Area, type MapData } from '../../../core/mapdata';
import { fountainLevel, isModelled, isStar, isStarPool, rasterArea, splitByArea } from './areas';
import type { Builder, P3 } from './build';
import { contains, makeShape, type Poly, type Shape } from './convex';
import { Buckets, dedupe, densify, miters } from './geom';
import { L, WHITE, type Tint } from './layers';
import { onAnyWay } from './markings';
import type { Net } from './net';

export interface WaterBody {
  area: Area; kind: 'lake' | 'pool' | 'fountain'; /** surface height */ y: number;
  /** nominal depth of pools and fountains, whose basin the physics terrain does not have */ depth: number | null;
  /** top of the coping or basin wall */ rim: number;
  /** lakes: 4 m terrain cells that hold water, so the shore follows the ground instead of the mapped outline */ cells: Set<number> | null; /** drawn by the landmarks, not here */ modelled?: boolean;
}
const POOL_DEPTH = 1.5, FOUNTAIN_DEPTH = 0.35, FLOOR = 0.22, POOL_FLOOR: Tint = [120, 190, 205], COPING = 0.35, FOUNTAIN_WALL = 0.3;
const STREAM_W = 1.1, STREAM_LIFT = 0.03; export const STREAM_DEPTH = 0.15;
/** Share of the bank height a named lake is filled to. Lagunita is a seasonal lake that is mostly dry. */
const LEVEL: Record<string, number> = { 'Lake Lagunita': 0.18 };
const N = WORLD.n - 1, cellX = (k: number) => WORLD.x0 + (k % N) * WORLD.cell, cellZ = (k: number) => WORLD.z0 + Math.floor(k / N) * WORLD.cell;

/** Cells reached by water at level y starting inside the area, or null when it runs away over the bank. */
function flood(map: MapData, a: Area, y: number): Set<number> | null {
  const cs = WORLD.cell, i0 = Math.floor((a.bbox[0] - 40 - WORLD.x0) / cs), i1 = Math.floor((a.bbox[2] + 40 - WORLD.x0) / cs), j0 = Math.floor((a.bbox[1] - 40 - WORLD.z0) / cs), j1 = Math.floor((a.bbox[3] + 40 - WORLD.z0) / cs), H = map.heights, W = WORLD.n;
  const wet = (i: number, j: number) => { const k = j * W + i; return Math.min(H[k], H[k + 1], H[k + W], H[k + W + 1]) < y - 0.01; }, out = new Set<number>(), todo: number[] = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (i > 0 && j > 0 && i < N && j < N && wet(i, j) && pointInRings(a.rings, WORLD.x0 + (i + 0.5) * cs, WORLD.z0 + (j + 0.5) * cs)) { out.add(j * N + i); todo.push(j * N + i); }
  while (todo.length) { const k = todo.pop()!, i = k % N, j = (k / N) | 0; for (const [u, v] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { const q = v * N + u; if (out.has(q) || !wet(u, v)) continue; if (u <= i0 || v <= j0 || u >= i1 || v >= j1) return null; out.add(q); todo.push(q); } }
  return out.size ? out : null;
}

const cache = new WeakMap<MapData, WaterBody[]>();
export function waterBodies(map: MapData): WaterBody[] {
  const known = cache.get(map); if (known) return known; const out: WaterBody[] = [];
  for (const area of map.areas) {
    if (area.kind !== 'water' && area.kind !== 'pool' && area.kind !== 'fountain') continue; if (isStar(area)) continue;
    if (isStarPool(area)) { const star = map.areas.find(isStar) ?? area, o = star.rings[0]; let top = -1e9; for (let i = 0; i < o.length; i += 2) top = Math.max(top, map.height(o[i], o[i + 1])); out.push({ area, kind: 'fountain', y: top + 0.3, depth: FOUNTAIN_DEPTH, rim: top + 0.42, cells: null, modelled: true }); continue; }
    const r = area.rings[0], rim: number[] = []; for (let i = 0; i < r.length; i += 2) rim.push(map.height(r[i], r[i + 1])); rim.sort((a, b) => a - b); const q = (f: number) => rim[Math.floor((rim.length - 1) * f)];
    if (area.kind === 'pool') { const top = Math.min(q(1), q(0.5) + 0.15); out.push({ area, kind: 'pool', y: top - 0.05, depth: POOL_DEPTH, rim: top + 0.06, cells: null }); continue; }
    if (area.kind === 'fountain') { const top = q(1), level = top + fountainLevel(area); out.push({ area, kind: 'fountain', y: level, depth: FOUNTAIN_DEPTH, rim: level + 0.12, cells: null, modelled: isModelled(area) }); continue; }
    let lo = 1e9; const st = Math.max(3, (area.bbox[2] - area.bbox[0]) / 60); for (let x = area.bbox[0]; x <= area.bbox[2]; x += st) for (let z = area.bbox[1]; z <= area.bbox[3]; z += st) if (pointInRings(area.rings, x, z)) lo = Math.min(lo, map.height(x, z)); if (lo > 1e8) lo = rim[0];
    // fill from the lowest point up to a share of the typical bank height, then down again until it holds
    let y = Math.max(lo + 0.35, Math.min(lo + 3, lo + (q(0.5) - lo) * (LEVEL[area.name ?? ''] ?? 0.5))), cells = flood(map, area, y); for (let t = y - 0.1; !cells && t > lo + 0.25; t -= 0.1) if ((cells = flood(map, area, t))) y = t;
    if (!cells) y = Math.max(lo + 0.3, Math.min(y, q(0.3) + 0.2)); // flat ground: a pond held by a low edge
    out.push({ area, kind: 'lake', y, depth: null, rim: y + 0.08, cells });
  }
  cache.set(map, out); return out;
}
export function waterDepth(w: WaterBody, ground: number): number { return w.depth ?? w.y - ground; }
export const cellOf = (x: number, z: number) => Math.floor((z - WORLD.z0) / WORLD.cell) * N + Math.floor((x - WORLD.x0) / WORLD.cell);

// ───────────── creeks ─────────────

export interface Creeks { quads: Shape[]; grid: Buckets }
const creekCache = new WeakMap<Net, Creeks>();
/** Open creeks as short quads, interrupted wherever a road or path crosses (they run through culverts there). */
export function creeks(net: Net, map: MapData): Creeks {
  const known = creekCache.get(net); if (known) return known; const o: Creeks = { quads: [], grid: new Buckets(32) };
  for (const l of map.lines) {
    if (l.kind !== 'stream' || l.tunnel) continue; const p = densify(dedupe(l.pts, 0.1), 3), m = miters(p);
    for (let i = 2; i < p.length; i += 2) {
      const mx = (p[i] + p[i - 2]) / 2, mz = (p[i + 1] + p[i - 1]) / 2; if ([[p[i - 2], p[i - 1]], [mx, mz], [p[i], p[i + 1]]].some(([x, z]) => onAnyWay(net, x, z, STREAM_W + 0.4) || map.buildingAt(x, z))) continue;
      const s = makeShape([p[i - 2] - m[i - 2] * STREAM_W, p[i - 1] - m[i - 1] * STREAM_W, p[i] - m[i] * STREAM_W, p[i + 1] - m[i + 1] * STREAM_W, p[i] + m[i] * STREAM_W, p[i + 1] + m[i + 1] * STREAM_W, p[i - 2] + m[i - 2] * STREAM_W, p[i - 1] + m[i - 1] * STREAM_W], L.water, 0, WHITE, null); if (!s) continue; o.grid.add(o.quads.length, s.x0, s.z0, s.x1, s.z1); o.quads.push(s);
    }
  }
  creekCache.set(net, o); return o;
}
export function creekAt(net: Net, map: MapData, x: number, z: number): { y: number; depth: number } | null { const c = creeks(net, map); for (const i of c.grid.at(x, z)) if (contains(c.quads[i], x, z)) return { y: map.height(x, z) + STREAM_LIFT, depth: STREAM_DEPTH }; return null; }

// ───────────── geometry ─────────────

export function waterParts(net: Net, map: MapData, b: Builder, detail: boolean, drape: (p: Poly, lift: number, layer: number, tint: Tint) => void): void {
  const n = Math.round((b.x1 - b.x0) / WORLD.cell);
  for (const w of waterBodies(map)) {
    if (w.modelled) continue; const q = w.area.bbox, pad = w.cells ? 44 : 1; if (q[2] + pad < b.x0 || q[0] - pad > b.x1 || q[3] + pad < b.z0 || q[1] - pad > b.z1) continue;
    if (w.cells) { lakeSheet(map, w, b, n); continue; } if (!detail && w.kind !== 'lake') continue; // far pools are painted on the terrain
    const sheet = (y: number, layer: number, tint: Tint, a: number) => rasterArea(w.area.rings, b.x0, b.z0, WORLD.cell, n, (k, edges, ref) => {
      const x = b.x0 + (k % n) * WORLD.cell, z = b.z0 + Math.floor(k / n) * WORLD.cell, c = WORLD.cell, hit: Poly[] = []; splitByArea([x, z, x + c, z, x + c, z + c, x, z + c], { edges, ref }, x, z, hit, []); const m = b.out.get(layer);
      for (const p of hit) { const v: number[] = []; for (let i = 0; i < p.length; i += 2) v.push(m.vert(p[i] - b.x0, y, p[i + 1] - b.z0, 0, 1, 0, p[i], p[i + 1], tint, Math.round(y * 100) & 0xffffff, a)); for (let i = 1; i < v.length - 1; i++) m.tri(v[0], v[i + 1], v[i]); }
    });
    sheet(w.y, L.water, WHITE, alpha(w.depth ?? 0.4)); if (w.kind === 'pool') sheet(w.y - FLOOR, L.concrete, POOL_FLOOR, 255);
    for (const r of w.area.rings) edge(map, w, r, b, detail);
  }
  if (detail) { const c = creeks(net, map); for (const i of c.grid.query(b.x0, b.z0, b.x1, b.z1)) drape(c.quads[i].p, STREAM_LIFT, L.water, WHITE); }
}
/** The vertex alpha of water carries its depth, 0..4 m, for the material. */
const alpha = (depth: number) => Math.max(8, Math.min(255, Math.round((depth / 4) * 255)));

function lakeSheet(map: MapData, w: WaterBody, b: Builder, n: number): void {
  const m = b.out.get(L.water), first = cellOf(b.x0 + 1, b.z0 + 1), v = (x: number, z: number) => m.vert(x - b.x0, w.y, z - b.z0, 0, 1, 0, x, z, WHITE, 0, alpha(w.y - map.height(x, z)));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = first + j * N + i; if (!w.cells!.has(k)) continue; const x = cellX(k), z = cellZ(k), c = WORLD.cell, p = v(x, z), q = v(x + c, z), r = v(x, z + c), s = v(x + c, z + c); m.tri(p, r, q); m.tri(q, r, s); }
}

/** Coping of a pool, wall of a fountain, or the stone lip of a pond on flat ground. */
function edge(map: MapData, w: WaterBody, ring: Float32Array, b: Builder, detail: boolean): void {
  const p = densify(dedupe(ring, 0.05), 6), m = miters(p, true), side = testSide(p, m, w.area.rings) < 0 ? -1 : 1, wide = w.kind === 'fountain' ? FOUNTAIN_WALL : COPING, at = (i: number, d: number, y: number): P3 => [p[i * 2] + m[i * 2] * d, y, p[i * 2 + 1] + m[i * 2 + 1] * d], layer = w.kind === 'lake' ? L.gravel : L.concrete;
  for (let i = 1; i < p.length / 2; i++) {
    const j = i - 1; if (!b.owns((p[i * 2] + p[j * 2]) / 2, (p[i * 2 + 1] + p[j * 2 + 1]) / 2)) continue; const e = side * wide, g = (k: number, d: number) => { const q = at(k, d, 0); return map.height(q[0], q[2]); }, dx = p[i * 2] - p[j * 2], dz = p[i * 2 + 1] - p[j * 2 + 1], ox = -dz * side, oz = dx * side;
    const hj = Math.max(w.rim, w.kind === 'pool' ? g(j, 0) + 0.02 : -1e9), hi = Math.max(w.rim, w.kind === 'pool' ? g(i, 0) + 0.02 : -1e9);
    b.quad(layer, at(j, 0, w.y - FLOOR), at(i, 0, w.y - FLOOR), at(i, 0, hi), at(j, 0, hj), [-ox, 0, -oz], WHITE, detail && w.kind === 'fountain');
    b.quad(layer, at(j, 0, hj), at(i, 0, hi), at(i, e, hi), at(j, e, hj), [0, 1, 0], WHITE, detail);
    b.quad(layer, at(j, e, hj), at(i, e, hi), at(i, e, Math.min(hi, g(i, e)) - 0.15), at(j, e, Math.min(hj, g(j, e)) - 0.15), [ox, 0, oz], WHITE, detail);
  }
}
/** +1 when the miters point away from the water. */
function testSide(p: number[], m: number[], rings: Float32Array[]): number { let s = 0; for (let i = 0; i < p.length / 2 - 1; i++) { const x = (p[i * 2] + p[i * 2 + 2]) / 2, z = (p[i * 2 + 1] + p[i * 2 + 3]) / 2, nx = (m[i * 2] + m[i * 2 + 2]) / 2, nz = (m[i * 2 + 1] + m[i * 2 + 3]) / 2; s += pointInRings(rings, x + nx * 0.05, z + nz * 0.05) ? -1 : 1; } return s; }
