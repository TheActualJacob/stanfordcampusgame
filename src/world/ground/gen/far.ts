/** Whole-map terrain at 32 m plus an apron beyond the world edge. One mesh; the index is laid out per chunk so chunks can be hidden as detail streams in. */
import { CHUNKS, WORLD, type MapData } from '../../../core/mapdata';

const CELL = 32, N = WORLD.size / CELL, PER = WORLD.chunk / CELL;
export interface FarTerrain { position: Float32Array; normal: Float32Array; uv: Float32Array; index: Uint32Array; /** indices per chunk; chunk k starts at k × this */ perChunk: number }

/** Where the town goes on past the border (1) and where the hills begin (0): the line runs from north-west to south-east. The shader has the same line, see gDistance in materials/glsl/surfaces.ts. */
const town = (x: number, z: number) => Math.max(0, Math.min(1, (500 - (z - x) / Math.SQRT2) / 400));
/** Height of the tree tops that stand for the town out there. They rise only where the last real trees end, half a kilometre out. */
const CROWNS = 8;
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const cell = (i: number, j: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j), a = cell(i, j), b = cell(i + 1, j), c = cell(i, j + 1), d = cell(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
const crest = (x: number, y: number) => 1 - Math.abs(noise(x, y) * 2 - 1);
/** Share of the mountains at a point: 0 on the side of the town and the bay, 1 in the south-west. */
const range = (x: number, z: number) => smooth(-200, 1500, (z - x) / Math.SQRT2);

/**
 * The mountains behind the foothills, metres above the border: rounded foothills, a middle ridge, and the long forested skyline behind. They run from north-west to south-east;
 * spurs come down towards the valley with creeks between them. `d` is the distance from the border.
 */
function mountains(x: number, z: number, d: number): number {
  const a = (x + z) / Math.SQRT2, o = (z - x) / Math.SQRT2, bend = 420 * (noise(a / 1900 + 3, o / 1900) - 0.5), spur = crest((a + bend) / 880, o / 3400 + 7), small = crest((a - bend) / 340 + 11, o / 760 + 2), rise = noise(a / 2600 + 5, 1.5);
  return 95 * smooth(60, 900, d) * (0.45 + 0.8 * spur) + 150 * Math.exp(-(((d - 2150 - bend) / 640) ** 2)) * (0.45 + 0.75 * spur) + (330 + 130 * rise) * smooth(2300, 4500, d) * (0.74 + 0.32 * spur) + 34 * small * smooth(250, 1500, d);
}
/** Heights past the border: mountains in the south-west. On the other sides the land stays flat, with trees and houses on it (outside.ts of the vegetation, outskirts.ts of the buildings); where those end, the sheet rises to their tree tops and sinks slowly to the bay. */
function beyond(map: MapData, x: number, z: number): number {
  const x1 = WORLD.x0 + WORLD.size, z1 = WORLD.z0 + WORLD.size, cx = Math.max(WORLD.x0, Math.min(x1, x)), cz = Math.max(WORLD.z0, Math.min(z1, z)), d = Math.hypot(x - cx, z - cz), edge = map.height(cx, cz); if (d < 1) return edge;
  const sw = range(x, z), base = edge + (110 * sw + 4 * (1 - sw) - edge) * smooth(700 * (1 - sw), 2600, d);
  return base + sw * mountains(x, z, d) + CROWNS * town(x, z) * smooth(500, 800, d) * (1 - smooth(1800, 3200, d));
}
/** How wooded the mountains are, 0 to 1: creeks and lower slopes first, north-eastern slopes more than the sunny ones, and nearly everything on the high ridges. */
function forest(map: MapData, x: number, z: number, d: number): number {
  if (d < 1) return 0; const B = (p: number, q: number) => beyond(map, p, q), r = 130, h = B(x, z), around = (B(x + r, z) + B(x - r, z) + B(x, z + r) + B(x, z - r)) / 4, hollow = (around - h) / 11, shady = ((B(x + r, z) - B(x - r, z)) - (B(x, z + r) - B(x, z - r))) / (2 * r) * -0.7;
  const high = smooth(1700, 3000, d) /* up there even the crests are wooded */, open = 1 - 0.85 * high; return Math.max(0, Math.min(1, 0.27 + 0.8 * smooth(350, 2000, d) + (0.5 * hollow * smooth(100, 600, d) + 0.45 * shady + 0.55 * (noise(x / 460, z / 460) - 0.5)) * open));
}

export function farTerrain(map: MapData): FarTerrain {
  const m = N + 1, rings = [0, 40, 160, 360, 620, 930, 1300, 1700, 2100, 2500, 2950, 3450, 4000, 4600, 5200], pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  /* the first texture coordinate is the share of forest beyond the border, -1 inside */ const add = (x: number, y: number, z: number, h: (a: number, b: number) => number, e: number, woods = -1) => { const gx = (h(x + e, z) - h(x - e, z)) / (2 * e), gz = (h(x, z + e) - h(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz); pos.push(x, y, z); nrm.push(-gx / l, 1 / l, -gz / l); uv.push(woods, 0); return pos.length / 3 - 1; };
  const H = (x: number, z: number) => map.over(x, z), B = (x: number, z: number) => beyond(map, x, z);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const x = WORLD.x0 + i * CELL, z = WORLD.z0 + j * CELL; add(x, H(x, z), z, H, CELL / 2); }
  for (let cz = 0; cz < CHUNKS; cz++) for (let cx = 0; cx < CHUNKS; cx++) for (let j = 0; j < PER; j++) for (let i = 0; i < PER; i++) { const k = (cz * PER + j) * m + cx * PER + i; idx.push(k, k + m, k + 1, k + 1, k + m, k + m + 1); }
  // apron: rings of the border polyline pushed outwards; the first ring starts just inside and below the border
  const border: [number, number][] = []; for (let i = 0; i < N; i++) border.push([i, 0]); for (let i = 0; i < N; i++) border.push([N, i]); for (let i = N; i > 0; i--) border.push([i, N]); for (let i = N; i > 0; i--) border.push([0, i]);
  let prev: number[] = [];
  rings.forEach((d, r) => {
    const cur = border.map(([i, j]) => { const x = WORLD.x0 + i * CELL, z = WORLD.z0 + j * CELL, c = WORLD.x0 + WORLD.size / 2, e = WORLD.z0 + WORLD.size / 2, h = WORLD.size / 2; if (!r) { const ix = c + (x - c) * (1 - 8 / h), iz = e + (z - e) * (1 - 8 / h); return add(ix, H(ix, iz) - 1.5, iz, H, 16); } const f = 1 + d / h, ox = c + (x - c) * f, oz = e + (z - e) * f; return add(ox, B(ox, oz) - (r === 1 ? 0.5 : 0), oz, B, Math.min(110, Math.max(16, d / 14)), forest(map, ox, oz, d)); });
    if (r) for (let i = 0; i < cur.length; i++) { const q = (i + 1) % cur.length; idx.push(prev[i], prev[q], cur[i], cur[i], prev[q], cur[q]); }
    prev = cur;
  });
  return { position: new Float32Array(pos), normal: new Float32Array(nrm), uv: new Float32Array(uv), index: new Uint32Array(idx), perChunk: PER * PER * 6 };
}
