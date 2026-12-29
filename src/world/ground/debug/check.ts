/** Debug only (tests and scripts): measures generated chunks against the map. Not imported by the game. */
import { WORLD, type MapData } from '../../../core/mapdata';
import { chunkAt } from '../../../core/streaming';
import { generateChunk, type ChunkGeometry, type GroundSource } from '../gen/chunk';
import { onRoad } from '../gen/markings';
import type { Layer } from '../gen/layers';

export interface Report {
  ms: number; triangles: number; colliderTriangles: number;
  /** non-finite numbers and indices out of range */ broken: number;
  /** triangles whose winding disagrees with their normal */ flipped: number;
  /** m² by which the painted surfaces miss or double-cover the chunk */ coverError: number;
  /** m² of carriageway */ road: number;
  /** m² of kerbside standing on a carriageway */ raisedOnRoad: number; /** how far below the physics terrain any carriageway, and anything else, goes */ roadBelow: number; flatError: number; /** largest height error of paint, and of the slopes beside raised verges */ paintError: number; apronError: number;
  /** largest height of a raised surface over the terrain */ raisedMax: number;
  /** curb faces standing inside a carriageway, m */ curbInRoad: number; curbLength: number;
}
/** What lies along a chunk border: layer and height every 25 cm. */
export interface Border { layer: (Layer | '')[]; y: Float32Array }
const SAMPLES = WORLD.chunk * 4;

export function inspect(src: GroundSource, ci: number, cj: number): { report: Report; borders: Border[]; surface: ChunkGeometry } {
  const { map, net } = src, c = chunkAt(ci, cj), t0 = performance.now(), g = generateChunk(src, c, 0, 'surface'), extra = generateChunk(src, c, 0, 'structures'), ms = performance.now() - t0;
  const r: Report = { ms, triangles: g.triangles + extra.triangles, colliderTriangles: ((g.collider?.indices.length ?? 0) + (extra.collider?.indices.length ?? 0)) / 3, broken: 0, flipped: 0, coverError: Math.abs(g.cover.reduce((a, b) => a + b, 0) - WORLD.chunk ** 2), road: g.cover[0], raisedOnRoad: 0, roadBelow: 0, flatError: 0, paintError: 0, apronError: 0, raisedMax: 0, curbInRoad: 0, curbLength: 0 };
  for (const q of [g, extra]) for (const m of q.meshes) {
    const p = m.position, n = p.length / 3; for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) r.broken++; for (let i = 0; i < m.uv.length; i++) if (!Number.isFinite(m.uv[i])) r.broken++;
    for (let i = 0; i < m.index.length; i += 3) {
      const [a, b, d] = [m.index[i], m.index[i + 1], m.index[i + 2]]; if (a >= n || b >= n || d >= n) { r.broken++; continue; }
      const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[d * 3] - p[a * 3], vy = p[d * 3 + 1] - p[a * 3 + 1], vz = p[d * 3 + 2] - p[a * 3 + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz), skirt = [0, 2].some(k => [0, WORLD.chunk].some(v => [a, b, d].every(o => Math.abs(p[o * 3 + k] - v) < 1e-3))); if (!skirt && l > 1e-4 && nx * m.normal[a * 4] + ny * m.normal[a * 4 + 1] + nz * m.normal[a * 4 + 2] < -0.5 * l * 32767) r.flipped++;
    }
  }
  for (const q of [g, extra]) for (const v of q.collider?.verts ?? []) if (!Number.isFinite(v)) r.broken++;

  for (const m of g.meshes) {
    const p = m.position;
    for (let i = 0; i < m.index.length; i += 3) {
      const [a, b, d] = [m.index[i] * 3, m.index[i + 1] * 3, m.index[i + 2] * 3], x = (p[a] + p[b] + p[d]) / 3 + g.x0, y = (p[a + 1] + p[b + 1] + p[d + 1]) / 3, z = (p[a + 2] + p[b + 2] + p[d + 2]) / 3 + g.z0, e = y - map.height(x, z);
      if (m.layer === 'paint') { r.paintError = Math.max(r.paintError, Math.abs(e)); continue; }
      const steep = m.normal[m.index[i] * 4 + 1] < 3000;
      if (steep) { if (m.layer === 'concrete') { const l = Math.max(Math.hypot(p[a] - p[b], p[a + 2] - p[b + 2]), Math.hypot(p[b] - p[d], p[b + 2] - p[d + 2])) / 2; r.curbLength += l; if (onRoad(net, x, z, 0.03)) r.curbInRoad += l; } continue; }
      if (m.layer === 'terrain') { if (e > 0.001) r.flatError = Math.max(r.flatError, e); continue; } // the hidden underlay is part of this layer
      // a slope down from a raised verge ends 2 cm under the ground; it bridges creases, so it is measured apart
      if (m.layer !== 'asphalt' && [a, b, d].some(k => p[k + 1] - map.height(p[k] + g.x0, p[k + 2] + g.z0) < -0.015)) { r.apronError = Math.max(r.apronError, -e, e - 0.13); continue; }
      const way = onRoad(net, x, z, 0.02); if (way) { r.roadBelow = Math.max(r.roadBelow, -e); if (e > 0.05) r.raisedOnRoad += Math.abs((p[b] - p[a]) * (p[d + 2] - p[a + 2]) - (p[b + 2] - p[a + 2]) * (p[d] - p[a])) / 2; } else { r.flatError = Math.max(r.flatError, -e); r.raisedMax = Math.max(r.raisedMax, e); }
    }
  }
  return { report: r, borders: [0, 1, 2, 3].map(side => border(map, g, side)), surface: g };
}

/** Sides: 0 north, 1 east, 2 south, 3 west. North/south run along x, east/west along z, always increasing. */
function border(map: MapData, g: ChunkGeometry, side: number): Border {
  const S = WORLD.chunk, o: Border = { layer: new Array(SAMPLES).fill(''), y: new Float32Array(SAMPLES).fill(-1e9) }, axis = side % 2 ? 0 : 2, along = side % 2 ? 2 : 0, line = side === 1 || side === 2 ? S : 0;
  for (const m of g.meshes) { if (m.layer === 'paint') continue; const p = m.position;
    for (let i = 0; i < m.index.length; i += 3) { if (m.normal[m.index[i] * 4 + 1] < 3000 || [0, 1, 2].every(k => Math.abs(p[m.index[i + k] * 3 + axis] - line) < 1e-3)) continue; // skirts stand on the border
      for (let k = 0; k < 3; k++) { const a = m.index[i + k] * 3, b = m.index[i + ((k + 1) % 3)] * 3; if (Math.abs(p[a + axis] - line) > 1e-3 || Math.abs(p[b + axis] - line) > 1e-3) continue; const u = p[a + along], v = p[b + along], lo = Math.min(u, v), hi = Math.max(u, v); for (let s = Math.ceil(lo * 4 - 0.37); (s + 0.37) / 4 < hi; s++) { if (s < 0 || s >= SAMPLES) continue; const y = p[a + 1] + (p[b + 1] - p[a + 1]) * (((s + 0.37) / 4 - u) / (v - u)); if (y > o.y[s]) { o.y[s] = y; o.layer[s] = m.layer; } } } } }
  // over a pool there is no surface, only the hidden underlay
  for (let s = 0; s < SAMPLES; s++) { const t = (s + 0.37) / 4, x = g.x0 + (axis ? t : line), z = g.z0 + (axis ? line : t); if (o.y[s] < map.height(x, z) - 0.1) { o.layer[s] = ''; o.y[s] = 0; } }
  return o;
}
/** Metres of border where two neighbours disagree on the surface or by more than 5 mm in height. */
export function mismatch(a: Border, b: Border): number { let n = 0; for (let s = 0; s < SAMPLES; s++) if (a.layer[s] !== b.layer[s] || Math.abs(a.y[s] - b.y[s]) > 0.005) n++; return n / 4; }

/** Runs a band of chunk rows, including the border to the row after it, and adds everything up. `triangles` runs two rows further, for 3×3 sets. */
export function inspectRows(src: GroundSource, from: number, to: number): { total: Report; worst: Report; borderMismatch: number; triangles: number[][] } {
  const total = {} as Report, worst = {} as Report, triangles: number[][] = []; let north: Border[] = [], borderMismatch = 0; const n = WORLD.size / WORLD.chunk;
  for (let j = from; j <= Math.min(to + 2, n - 1); j++) {
    const extra = j > to, south: Border[] = [], row: number[] = []; let west: Border | null = null;
    for (let i = 0; i < n; i++) {
      if (extra) { const g = generateChunk(src, chunkAt(i, j)); row.push(g.triangles); if (j === to + 1) borderMismatch += mismatch(north[i], border(src.map, g, 0)); continue; }
      const { report, borders } = inspect(src, i, j); for (const k of Object.keys(report) as (keyof Report)[]) { total[k] = (total[k] ?? 0) + report[k]; worst[k] = Math.max(worst[k] ?? -1e9, report[k]); }
      if (west) borderMismatch += mismatch(west, borders[3]); if (north[i]) borderMismatch += mismatch(north[i], borders[0]); west = borders[1]; south.push(borders[2]); row.push(report.triangles);
    }
    north = south; triangles.push(row);
  }
  return { total, worst, borderMismatch, triangles };
}
