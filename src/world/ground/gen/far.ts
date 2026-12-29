/** Whole-map terrain at 32 m plus an apron beyond the world edge. One mesh; the index is laid out per chunk so chunks can be hidden as detail streams in. */
import { CHUNKS, WORLD, type MapData } from '../../../core/mapdata';

const CELL = 32, N = WORLD.size / CELL, PER = WORLD.chunk / CELL;
export interface FarTerrain { position: Float32Array; normal: Float32Array; uv: Float32Array; index: Uint32Array; /** indices per chunk; chunk k starts at k × this */ perChunk: number }

/** Where the town goes on past the border (1) and where the hills begin (0): the line runs from north-west to south-east. The shader has the same line, see gDistance in materials/glsl/surfaces.ts. */
const town = (x: number, z: number) => Math.max(0, Math.min(1, (500 - (z - x) / Math.SQRT2) / 400));
/** Height of the tree tops that stand for the town out there. They rise behind the last real trees and hide the empty plain. */
const CROWNS = 8;
/** Heights past the border: the edge height carried outwards, with low hills building up to the south-west and flat bay to the north-east. */
function beyond(map: MapData, x: number, z: number): number {
  const x1 = WORLD.x0 + WORLD.size, z1 = WORLD.z0 + WORLD.size, cx = Math.max(WORLD.x0, Math.min(x1, x)), cz = Math.max(WORLD.z0, Math.min(z1, z)), d = Math.hypot(x - cx, z - cz), edge = map.height(cx, cz); if (d < 1) return edge;
  const sw = Math.max(0, Math.min(1, ((z - x) / Math.SQRT2 - 500) / 3500)), t = Math.min(1, d / 2600), s = t * t * (3 - 2 * t), hills = 120 + 330 * sw + 60 * Math.sin(x * 0.0021 + z * 0.0013) + 45 * Math.sin(z * 0.0034 - x * 0.0009), target = sw > 0 ? hills * sw + 6 * (1 - sw) : 4;
  return edge + (target - edge) * s + CROWNS * (1 + .3 * Math.sin(x * .11 + z * .05) * Math.sin(z * .13 - x * .04) + .16 * Math.sin(x * .31 - z * .27)) * town(x, z) * Math.min(1, d / 40) * (1 - Math.max(0, Math.min(1, (d - 1800) / 1400)));
}

export function farTerrain(map: MapData): FarTerrain {
  const m = N + 1, rings = [0, 40, 160, 400, 900, 1800, 3200, 5200], pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  const add = (x: number, y: number, z: number, h: (a: number, b: number) => number, e: number) => { const gx = (h(x + e, z) - h(x - e, z)) / (2 * e), gz = (h(x, z + e) - h(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz); pos.push(x, y, z); nrm.push(-gx / l, 1 / l, -gz / l); uv.push(x, z); return pos.length / 3 - 1; };
  const H = (x: number, z: number) => map.over(x, z), B = (x: number, z: number) => beyond(map, x, z);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const x = WORLD.x0 + i * CELL, z = WORLD.z0 + j * CELL; add(x, H(x, z), z, H, CELL / 2); }
  for (let cz = 0; cz < CHUNKS; cz++) for (let cx = 0; cx < CHUNKS; cx++) for (let j = 0; j < PER; j++) for (let i = 0; i < PER; i++) { const k = (cz * PER + j) * m + cx * PER + i; idx.push(k, k + m, k + 1, k + 1, k + m, k + m + 1); }
  // apron: rings of the border polyline pushed outwards; the first ring starts just inside and below the border
  const border: [number, number][] = []; for (let i = 0; i < N; i++) border.push([i, 0]); for (let i = 0; i < N; i++) border.push([N, i]); for (let i = N; i > 0; i--) border.push([i, N]); for (let i = N; i > 0; i--) border.push([0, i]);
  let prev: number[] = [];
  rings.forEach((d, r) => {
    const cur = border.map(([i, j]) => { const x = WORLD.x0 + i * CELL, z = WORLD.z0 + j * CELL, c = WORLD.x0 + WORLD.size / 2, e = WORLD.z0 + WORLD.size / 2, h = WORLD.size / 2; if (!r) { const ix = c + (x - c) * (1 - 8 / h), iz = e + (z - e) * (1 - 8 / h); return add(ix, H(ix, iz) - 1.5, iz, H, 16); } const f = 1 + d / h, ox = c + (x - c) * f, oz = e + (z - e) * f; return add(ox, B(ox, oz) - (r === 1 ? 0.5 : 0), oz, B, Math.max(16, d / 4)); });
    if (r) for (let i = 0; i < cur.length; i++) { const q = (i + 1) % cur.length; idx.push(prev[i], prev[q], cur[i], cur[i], prev[q], cur[q]); }
    prev = cur;
  });
  return { position: new Float32Array(pos), normal: new Float32Array(nrm), uv: new Float32Array(uv), index: new Uint32Array(idx), perChunk: PER * PER * 6 };
}
