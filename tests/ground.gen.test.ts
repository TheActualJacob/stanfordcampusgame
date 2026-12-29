import { describe, expect, it } from 'vitest';
import { WORLD } from '../src/core/mapdata';
import { chunkAt } from '../src/core/streaming';
import { plotSvg } from '../src/world/ground/debug/plot';
import { generateChunk, makeSource } from '../src/world/ground/gen/chunk';
import { farTerrain } from '../src/world/ground/gen/far';
import { loadMap } from './harness';

const map = loadMap(), src = makeSource(map), N = WORLD.size / WORLD.chunk;

describe('ground generator', () => {
  it('needs less than 60 ms per chunk on average', () => {
    // every 7th chunk of the map; processor time, so that other tests running next to this one do not count
    const picks = Array.from({ length: Math.ceil((N * N) / 7) }, (_, k) => k * 7); for (const k of picks.slice(0, 8)) generateChunk(src, chunkAt(k % N, Math.floor(k / N)));
    const t = process.cpuUsage(); for (const k of picks) generateChunk(src, chunkAt(k % N, Math.floor(k / N))); const u = process.cpuUsage(t); expect((u.user + u.system) / 1000 / picks.length).toBeLessThan(60);
  }, 120000);

  it('gives the same result every time', () => {
    const a = generateChunk(src, chunkAt(9, 9)), b = generateChunk(makeSource(map), chunkAt(9, 9)); expect(b.triangles).toBe(a.triangles); expect(b.meshes.map(m => m.layer)).toEqual(a.meshes.map(m => m.layer));
    a.meshes.forEach((m, k) => { expect(Buffer.compare(Buffer.from(m.position.buffer), Buffer.from(b.meshes[k].position.buffer))).toBe(0); expect(Buffer.compare(Buffer.from(m.index.buffer), Buffer.from(b.meshes[k].index.buffer))).toBe(0); });
  }, 60000);

  it('covers the map with coarse chunks whose skirts reach below every finer neighbour', () => {
    let broken = 0, open = 0, triangles = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const c = chunkAt(i, j), g = generateChunk(src, c, 1), low = new Map<string, number>(); triangles = Math.max(triangles, g.triangles); expect(g.collider).toBeNull();
      for (const m of g.meshes) for (let k = 0; k < m.position.length; k += 3) { const [x, y, z] = [m.position[k], m.position[k + 1], m.position[k + 2]]; if (!Number.isFinite(x + y + z)) broken++; if (x === 0 || z === 0 || x === WORLD.chunk || z === WORLD.chunk) { const id = `${x},${z}`; low.set(id, Math.min(low.get(id) ?? 1e9, y)); } }
      // between two coarse border points the true ground must stay above the line joining the feet of the skirt
      const foot = (x: number, z: number) => low.get(`${x},${z}`) ?? 1e9;
      for (let s = 0; s < WORLD.chunk; s += 16) for (let t = 4; t < 16; t += 4) for (const [ax, az, bx, bz] of [[s, 0, s + 16, 0], [s, WORLD.chunk, s + 16, WORLD.chunk], [0, s, 0, s + 16], [WORLD.chunk, s, WORLD.chunk, s + 16]]) { const f = t / 16, y = foot(ax, az) + (foot(bx, bz) - foot(ax, az)) * f; if (y > map.height(c.x0 + ax + (bx - ax) * f, c.z0 + az + (bz - az) * f)) open++; }
    }
    expect(broken).toBe(0); expect(open).toBe(0); expect(triangles).toBeLessThan(17000); // the heaviest has the Palm Drive / El Camino underpass
  }, 120000);

  it('lays a far sheet that follows the terrain and runs on past the border', () => {
    const f = farTerrain(map); let off = 0, reach = 0; expect(f.perChunk * N * N).toBeLessThanOrEqual(f.index.length);
    for (let i = 0; i < f.position.length; i += 3) { const [x, y, z] = [f.position[i], f.position[i + 1], f.position[i + 2]]; if (!Number.isFinite(x + y + z)) off++; reach = Math.max(reach, Math.abs(x)); if (i / 3 < (WORLD.size / 32 + 1) ** 2 && Math.abs(y - map.height(x, z)) > 0.01) off++; }
    expect(off).toBe(0); expect(reach).toBeGreaterThan(6000); expect(f.index.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(f.position.length / 3);
  });

  it('plots a chunk as SVG', () => { const svg = plotSvg([generateChunk(src, chunkAt(10, 10))], { x0: 0, z0: 0, x1: 100, z1: 100 }); expect(svg.startsWith('<svg')).toBe(true); expect(svg).not.toMatch(/NaN/); });
});
