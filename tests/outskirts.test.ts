import { describe, expect, it } from 'vitest';
import { WORLD } from '../src/core/mapdata';
import { outskirts } from '../src/world/buildings/outskirts';
import { beyondBorder } from '../src/world/vegetation/outside';
import { farTerrain } from '../src/world/ground/gen/far';
import { loadMap } from './harness';

const map = loadMap(), past = (x: number, z: number) => Math.hypot(Math.max(WORLD.x0 - x, 0, x - WORLD.x0 - WORLD.size), Math.max(WORLD.z0 - z, 0, z - WORLD.z0 - WORLD.size));
describe('the town past the border', () => {
  it('has houses outside the map only, faces that look outwards, and few triangles', () => {
    const parts = outskirts(map); let tris = 0, roads = 0, most = 0; expect(parts.length).toBeGreaterThan(10);
    for (const p of parts) { tris += p.index.length / 3; most = Math.max(most, p.index.length / 3); for (let i = 0; i < p.index.length; i += 3) { const a = p.index[i], road = p.color[a * 4] === 27 && p.color[a * 4 + 1] === 27 && p.normal[a * 4 + 1] > 120; if (road) roads++; else { expect(past(p.position[a * 3] + p.x, p.position[a * 3 + 2] + p.z), 'house parts stay outside').toBeGreaterThan(.5); const down = p.normal[a * 4 + 1] < -5; if (down) expect(p.color[a * 4], 'only soffits look down').toBe(112); } } }
    console.info(`outskirts: ${parts.length} pieces, ${tris} triangles, largest ${most}, roads ${roads}`); expect(roads).toBeGreaterThan(50); expect(tris).toBeLessThan(120_000); expect(most).toBeLessThan(12_000);
  });
  it('has trees between the houses, never in one', () => {
    const T = beyondBorder(map), parts = outskirts(map); expect(T.length).toBeGreaterThan(5000); expect(T.length).toBeLessThan(24_000); for (const t of T) { expect(past(t.x, t.z)).toBeGreaterThan(0); expect(past(t.x, t.z)).toBeLessThan(600); expect(t.b).toHaveLength(9); }
    const grid = new Set<string>(); for (const p of parts) for (let i = 0; i < p.index.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => p.index[i + k] * 3), y = p.normal[p.index[i] * 4 + 1]; if (y < 60 || p.color[p.index[i] * 4] === 27) continue; for (const [u, v] of [[.33, .33], [.1, .8], [.8, .1], [.1, .1]]) grid.add(`${Math.floor((p.position[a] * (1 - u - v) + p.position[b] * u + p.position[c] * v + p.x) / 2)},${Math.floor((p.position[a + 2] * (1 - u - v) + p.position[b + 2] * u + p.position[c + 2] * v + p.z) / 2)}`); }
    const inside = T.filter(t => grid.has(`${Math.floor(t.x / 2)},${Math.floor(t.z / 2)}`)).length; console.info(`trees ${T.length}, on a roof ${inside}`); expect(inside / T.length).toBeLessThan(.02);
  });
  it('keeps the land flat for the first half kilometre, and raises mountains only in the south-west', () => {
    const f = farTerrain(map); let flat = 0, high = 0; for (let i = 0; i < f.position.length; i += 3) { const [x, y, z] = [f.position[i], f.position[i + 1], f.position[i + 2]]; expect(Number.isFinite(y)).toBe(true); const d = past(x, z), side = (z - x) / Math.SQRT2; if (d > 30 && d < 480 && side < 0) { flat = Math.max(flat, Math.abs(y - map.height(x, z))); } if (d > 4000 && side > 2500) high = Math.max(high, y); if (d > 3500 && side < -1500) expect(y).toBeLessThan(40); }
    console.info(`flat within ${flat.toFixed(2)} m, highest ridge ${high.toFixed(0)} m`); expect(flat).toBeLessThan(2.5); expect(high).toBeGreaterThan(400); expect(high).toBeLessThan(800);
  });
});
