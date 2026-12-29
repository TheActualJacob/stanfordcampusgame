import { expect, it } from 'vitest';
import { WORLD } from '../src/core/mapdata';
import { chunkAt } from '../src/core/streaming';
import { generateChunk, makeSource } from '../src/world/ground/gen/chunk';
import { courtArea } from '../src/world/ground/gen/court';
import { SurfaceIndex } from '../src/world/ground/query';
import { loadMap } from './harness';

// The landmarks pave the inner court of the Quad themselves; see gen/court.ts.
const map = loadMap(), src = makeSource(map), beds = courtArea(map).rings.slice(1).map(r => { let x = 0, z = 0; const n = r.length / 2; for (let i = 0; i < n; i++) { x += r[i * 2] / n; z += r[i * 2 + 1] / n; } return { x, z }; });
const TURN = 0.2611040895, at = (u: number, v: number) => ({ x: -49.869 + u * Math.cos(TURN) - v * Math.sin(TURN), z: 1.555 + u * Math.sin(TURN) + v * Math.cos(TURN) });

it('the court is paved everywhere but in its eight beds', () => {
  expect(beds.length).toBe(8); const q = new SurfaceIndex(map, src.net); for (const b of beds) expect(['grass', 'dirt']).toContain(q.surfaceAt(b.x, b.z));
  for (let u = -88; u <= 88; u += 4) for (let v = -36; v <= 36; v += 4) { const p = at(u, v); if (beds.some(b => Math.hypot(b.x - p.x, b.z - p.z) < 13)) continue; expect(q.surfaceAt(p.x, p.z), `${u} ${v}`).toBe('brick'); }
});
it('only paving is drawn there', () => {
  const a = at(0, 0), c = chunkAt(Math.floor((a.x - WORLD.x0) / WORLD.chunk), Math.floor((a.z - WORLD.z0) / WORLD.chunk)), g = generateChunk(src, c); let seen = 0;
  for (const m of g.meshes) for (let i = 0; i < m.index.length; i += 3) {
    let x = c.x0, z = c.z0, y = 0; for (let k = 0; k < 3; k++) { const v = m.index[i + k] * 3; x += m.position[v] / 3; y += m.position[v + 1] / 3; z += m.position[v + 2] / 3; } const dx = x + 49.869, dz = z - 1.555, u = dx * Math.cos(TURN) + dz * Math.sin(TURN), v = -dx * Math.sin(TURN) + dz * Math.cos(TURN);
    if (Math.abs(u) > 88 || Math.abs(v) > 36 || y < map.height(x, z) - 0.1 || beds.some(b => Math.hypot(b.x - x, b.z - z) < 13)) continue; seen++; expect(m.layer, `${u.toFixed(1)} ${v.toFixed(1)}`).toBe('paver');
  } expect(seen).toBeGreaterThan(100);
});
