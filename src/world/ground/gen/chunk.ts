import type { MapData } from '../../../core/mapdata';
import { ColliderMesh, MeshSet, type ColliderData, type MeshData } from './mesh';
import { bridgeParts } from './bridges';
import { Builder } from './build';
import { buildCurbs } from './curbs';
import { buildNet, type Net } from './net';
import { railParts } from './rails';
import { stepParts } from './steps';
import { waterParts } from './water';
import { L, WHITE } from './layers';
import { roadMarks } from './markings';
import { cutsIn, skyAt, underpassParts } from './underpass';
import type { Chain } from './net';
import { pitchMarks } from './pitches';
import { Painter } from './paint';
import { chunkShapes } from './shapes';

/** Everything the generator needs, built once per thread. */
export interface GroundSource { map: MapData; net: Net }
export const makeSource = (map: MapData): GroundSource => ({ map, net: buildNet(map) });

export interface ChunkBounds { x0: number; z0: number; x1: number; z1: number }
/** 0 = full detail on the 4 m physics grid with curbs, markings and colliders; 1 = the same surfaces on a coarse grid. */
export type Lod = 0 | 1;
export const LOD_CELL = [4, 16] as const;
/** Paint sits this far above the surface; the material adds a depth offset for distance. */
const PAINT_LIFT = 0.012;
export interface ChunkGeometry { x0: number; z0: number; lod: Lod; meshes: MeshData[]; collider: ColliderData | null; /** walls and railings of underpasses */ walls?: ColliderData; triangles: number; /** curb lines, see curbs.ts */ curbs: Float32Array; /** see Painter.cover */ cover: Float64Array; /** triangles that throw shadows, relative to the chunk: only underpasses need them */ shade?: Float32Array }

/** What to generate: the painted surface, everything that does not lie on the terrain (decks, basins, rails, steps), or both. */
export type Part = 'all' | 'surface' | 'structures';
export function generateChunk(src: GroundSource, c: ChunkBounds, lod: Lod = 0, part: Part = 'all'): ChunkGeometry {
  const { map, net } = src, detail = lod === 0, size = c.x1 - c.x0, shapes = chunkShapes(net, c.x0, c.z0, c.x1, c.z1, detail);
  // where an underpass runs through, a second painter lays the ground above it
  const plans = detail ? cutsIn(map, c.x0, c.z0, c.x1, c.z1) : [], two = plans.length > 0, isLow = (q: Chain) => q.low, isUp = (q: Chain) => !q.low;
  const p = new Painter(map, net, shapes, c.x0, c.z0, LOD_CELL[lod], size, detail, two ? { up: false, low: chunkShapes(net, c.x0, c.z0, c.x1, c.z1, detail, false, isLow), floor: plans.flatMap(q => q.quads.filter(r => r.road).map(r => r.shape)), sky: (x, z) => skyAt(plans, x, z) } : undefined), up = two ? new Painter(map, net, chunkShapes(net, c.x0, c.z0, c.x1, c.z1, detail, false, isUp), c.x0, c.z0, LOD_CELL[lod], size, detail, { up: true, open: plans.flatMap(q => q.open) }, p.out) : null;
  if (part !== 'structures') { p.run(); up?.run(); }
  if (detail && part !== 'structures') {
    const m = roadMarks(net, map, c, up ? isUp : undefined); if (up) { p.within = 1; up.within = 2; } for (const q of [...m.road, ...m.lots]) { p.drape(q.p, PAINT_LIFT, L.paint, q.tint); up?.drape(q.p, PAINT_LIFT, L.paint, q.tint); }
    if (up) { p.within = 0; for (const q of roadMarks(net, map, c, isLow).road) p.drape(q.p, PAINT_LIFT, L.paint, q.tint); }
    for (const q of pitchMarks(map, c)) p.drape(q.p, PAINT_LIFT, L.paint, q.tint);
  }
  let shade: number[] | null = null; const walls = new ColliderMesh();
  if (part !== 'surface') {
    const b = new Builder(p.out, c.x0, c.z0, c.x1, c.z1);
    waterParts(net, map, b, detail, (q, lift, layer, tint) => p.drape(q, lift, layer, tint)); bridgeParts(net, map, b); railParts(net, map, b, detail); if (detail) stepParts(net, map, b); if (two) { b.shade = shade = []; b.walls = walls; for (const q of plans) underpassParts(map, q, b); for (let i = 0; i < shade.length; i += 3) { shade[i] -= c.x0; shade[i + 2] -= c.z0; } }
  }
  const meshes = p.out.finish(), curbs = buildCurbs(up ? [...p.curbs, ...up.curbs] : p.curbs, c.x0, c.z0); if (curbs.mesh) meshes.push(curbs.mesh); let triangles = 0; for (const m of meshes) triangles += m.index.length / 3;
  return { x0: c.x0, z0: c.z0, lod, meshes, collider: detail ? p.out.solid.finish() : null, walls: walls.finish() ?? undefined, triangles, curbs: curbs.lines, cover: p.cover, shade: shade?.length ? Float32Array.from(shade) : undefined };
}
/** Terrain and nothing else, for a chunk whose generation failed: the world stays whole and nobody waits for it. */
export function plainChunk(map: MapData, c: ChunkBounds, lod: Lod): ChunkGeometry {
  const out = new MeshSet(), m = out.get(L.terrain), s = LOD_CELL[lod], n = Math.round((c.x1 - c.x0) / s), at = (i: number, j: number) => { const x = c.x0 + i * s, z = c.z0 + j * s; return m.vert(i * s, map.height(x, z), j * s, map.height(x - s, z) - map.height(x + s, z), 2 * s, map.height(x, z - s) - map.height(x, z + s), x, z, WHITE, 0); };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = at(i, j), b = at(i + 1, j), d = at(i, j + 1), e = at(i + 1, j + 1); m.tri(a, d, b); m.tri(b, d, e); }
  const meshes = out.finish(); return { x0: c.x0, z0: c.z0, lod, meshes, collider: null, triangles: n * n * 2, curbs: new Float32Array(0), cover: new Float64Array(0) };
}
/** Buffers to hand over when posting a chunk between threads. */
export function transferables(g: ChunkGeometry): ArrayBuffer[] { const o: ArrayBuffer[] = [g.curbs.buffer as ArrayBuffer]; for (const m of g.meshes) o.push(m.position.buffer as ArrayBuffer, m.normal.buffer as ArrayBuffer, m.uv.buffer as ArrayBuffer, m.color.buffer as ArrayBuffer, m.index.buffer as ArrayBuffer); if (g.shade) o.push(g.shade.buffer as ArrayBuffer); if (g.walls) o.push(g.walls.verts.buffer as ArrayBuffer, g.walls.indices.buffer as ArrayBuffer); if (g.collider) o.push(g.collider.verts.buffer as ArrayBuffer, g.collider.indices.buffer as ArrayBuffer); return o; }
