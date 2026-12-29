import { describe, expect, it } from 'vitest';
import { chunkAt } from '../src/core/streaming';
import { WORLD } from '../src/core/mapdata';
import { generateChunk, makeSource, plainChunk } from '../src/world/ground/gen/chunk';
import { packMap, unpackMap } from '../src/world/ground/gen/slim';
import { loadMap } from './harness';

// Same map twice: once as the game loads it, once as the workers get it.
const map = loadMap(), slim = structuredClone(packMap(map)), full = makeSource(map), small = makeSource(unpackMap(slim));

describe('ground: slim map for the workers', () => {
  it('gives the same chunks as the full map', () => {
    const at = (x: number, z: number) => [Math.floor((x - WORLD.x0) / WORLD.chunk), Math.floor((z - WORLD.z0) / WORLD.chunk)] as const, places = [at(470, -1735), at(151, -760), at(28, 281), at(691, -505), at(386, -1600)];
    for (const l of map.lines.filter(l => l.kind === 'stream' && map.inWorld(l.pts[0], l.pts[1], 300)).filter((_, k) => k % 9 === 0).slice(0, 5)) places.push(at(l.pts[0], l.pts[1])); expect(places.length).toBeGreaterThan(6);
    for (const [i, j] of places) for (const lod of [0, 1] as const) {
      const a = generateChunk(full, chunkAt(i, j), lod), b = generateChunk(small, chunkAt(i, j), lod); expect(b.meshes.map(m => m.layer)).toEqual(a.meshes.map(m => m.layer)); expect(b.triangles).toBe(a.triangles);
      a.meshes.forEach((m, k) => { expect(b.meshes[k].position).toEqual(m.position); expect(b.meshes[k].color).toEqual(m.color); expect(b.meshes[k].index).toEqual(m.index); }); expect(b.curbs).toEqual(a.curbs);
    }
  }, 120000);
  it('stays small', () => { let bytes = 0; const walk = (v: unknown) => { if (ArrayBuffer.isView(v)) bytes += v.byteLength; else if (v && typeof v === 'object' && !Array.isArray(v)) Object.values(v).forEach(walk); }; walk(slim); expect(bytes).toBeLessThan(16e6); });
  it('has bare terrain to fall back on', () => { const c = plainChunk(map, chunkAt(9, 9), 0), m = c.meshes[0]; expect(c.meshes.length).toBe(1); expect(m.index.length / 3).toBe(64 * 64 * 2); for (let i = 0; i < m.position.length; i += 3 * 97) expect(m.position[i + 1]).toBeCloseTo(map.height(c.x0 + m.position[i], c.z0 + m.position[i + 2]), 3); for (let i = 1; i < m.normal.length; i += 4) expect(m.normal[i]).toBeGreaterThan(0); });
});
