import { describe, expect, it } from 'vitest';
import { Cls, WORLD } from '../src/core/mapdata';
import { chunkAt } from '../src/core/streaming';
import { generateChunk, makeSource } from '../src/world/ground/gen/chunk';
import { deckAt, writeDecks } from '../src/world/ground/gen/decks';
import { at } from '../src/world/ground/gen/geom';
import { areaStyle } from '../src/world/ground/gen/areas';
import { L } from '../src/world/ground/gen/layers';
import { isRoad } from '../src/world/ground/gen/net';
import { waterBodies } from '../src/world/ground/gen/water';
import { SurfaceIndex } from '../src/world/ground/query';
import { loadMap } from './harness';

const map = loadMap(), src = makeSource(map), { net } = src, q = new SurfaceIndex(map, net), inside = (x: number, z: number, m = 40) => x > WORLD.x0 + m && z > WORLD.z0 + m && x < WORLD.x0 + WORLD.size - m && z < WORLD.z0 + WORLD.size - m;

describe('ground queries', () => {
  it('knows the surface of every road', () => {
    let hit = 0, n = 0; const other: Record<string, number> = {};
    for (const c of net.chains) { if (c.kind !== 'drive' || c.cls > Cls.Residential) continue; const p = at(c.pts, c.cum, c.len / 2); if (!inside(p.x, p.z)) continue; n++; const s = q.surfaceAt(p.x, p.z); if (s === 'asphalt') hit++; else other[s] = (other[s] ?? 0) + 1; }
    expect(n).toBeGreaterThan(2000); expect(hit / n, JSON.stringify(other)).toBeGreaterThan(0.97);
  });
  it('agrees with the generated geometry', () => {
    const c = chunkAt(10, 9), g = generateChunk(src, c, 0, 'surface'); let wrong = 0, n = 0; const want: Record<string, string> = { asphalt: 'asphalt', sand: 'sand', turf: 'turf', paver: 'brick' };
    for (const m of g.meshes) { const s = want[m.layer]; if (!s) continue; for (let i = 0; i < m.index.length; i += 3) { const [a, b, d] = [m.index[i] * 3, m.index[i + 1] * 3, m.index[i + 2] * 3], p = m.position, area = Math.abs((p[b] - p[a]) * (p[d + 2] - p[a + 2]) - (p[b + 2] - p[a + 2]) * (p[d] - p[a])) / 2; if (area < 0.5) continue; n++; if (q.surfaceAt(g.x0 + (p[a] + p[b] + p[d]) / 3, g.z0 + (p[a + 2] + p[b + 2] + p[d + 2]) / 3) !== s) wrong++; } }
    expect(n).toBeGreaterThan(500); expect(wrong / n).toBeLessThan(0.01);
  });
  it('answers in under 5 µs', () => {
    const pts = Array.from({ length: 4096 }, (_, k) => [((k * 37) % 512) - 256, ((k * 101) % 512) - 256]); for (const [x, z] of pts) q.surfaceAt(x, z); // builds the tiles, as streaming does
    let best = 1e9; for (let r = 0; r < 5; r++) { const t = performance.now(); for (const [x, z] of pts) q.surfaceAt(x, z); best = Math.min(best, performance.now() - t); } expect((best * 1000) / pts.length).toBeLessThan(5);
  });
  it('finds water in the lake, pools and creeks and nowhere on the roads', () => {
    let pools = 0, wet = 0; for (const a of map.areas) if (a.kind === 'pool') { const x = (a.bbox[0] + a.bbox[2]) / 2, z = (a.bbox[1] + a.bbox[3]) / 2; if (!inside(x, z)) continue; pools++; const w = q.waterAt(x, z); if (w && w.depth > 1 && q.surfaceAt(x, z) === 'water') wet++; } expect(pools).toBeGreaterThan(300); expect(wet / pools).toBeGreaterThan(0.9);
    const lake = map.areas.find(a => a.name === 'Lake Lagunita')!, w = q.waterAt((lake.bbox[0] + lake.bbox[2]) / 2, (lake.bbox[1] + lake.bbox[3]) / 2)!; expect(w.depth).toBeGreaterThan(0.2);
    let creek = 0; for (const l of map.lines) if (l.kind === 'stream') for (let i = 0; i < l.pts.length; i += 2) if (q.surfaceAt(l.pts[i], l.pts[i + 1]) === 'water') creek++; expect(creek).toBeGreaterThan(200);
    let flooded = 0; for (const c of net.chains) if (c.kind === 'drive' && isRoad(c.cls) && !c.lift) { const p = at(c.pts, c.cum, c.len / 2); if (inside(p.x, p.z) && q.surfaceAt(p.x, p.z) === 'water') flooded++; } expect(flooded).toBe(0);
  });
});

describe('ground bridges', () => {
  const lifted = net.chains.filter(c => c.lift && !c.low);
  it('carries decks over the ground, never through it, and meets the road at both ends', () => {
    expect(lifted.length).toBeGreaterThan(30); expect(lifted.some(c => { const p = at(c.pts, c.cum, c.len / 2); return Math.hypot(p.x - 386, p.z + 1600) < 25; }), 'El Camino crosses over Palm Drive').toBe(true); let high = 0, sunk = 0, step = 0;
    for (const c of lifted) {
      for (let s = 0; s <= c.len; s += 0.5) { const p = at(c.pts, c.cum, s), gap = deckAt(c, s) - map.height(p.x, p.z); high = Math.max(high, gap); sunk = Math.max(sunk, -gap); }
      for (const s of [0, c.len]) { const p = at(c.pts, c.cum, s); step = Math.max(step, Math.abs(deckAt(c, s) - map.height(p.x, p.z))); }
    }
    expect(high).toBeGreaterThan(2.5); expect(sunk).toBeLessThan(0.06); // ends are pinned to the ground, so a crease in the first metre may rise a little above the deck
    expect(step).toBeLessThan(0.05);
  });
  it('gives decks a floor to collide with', () => {
    for (const c of lifted) { const p = at(c.pts, c.cum, c.len / 2); if (!inside(p.x, p.z)) continue; const y = deckAt(c, c.len / 2); let found = false;
      const near = chunkAt(Math.floor((p.x - WORLD.x0) / WORLD.chunk), Math.floor((p.z - WORLD.z0) / WORLD.chunk)); const col = generateChunk(src, { x0: near.x0 - 60, z0: near.z0 - 60, x1: near.x1 + 60, z1: near.z1 + 60 }, 0, 'structures').collider!;
      for (let i = 0; i < col.indices.length && !found; i += 3) { const v = [0, 1, 2].map(k => col.indices[i + k] * 3), [ax, ay, az, bx, by, bz, cx, cy, cz] = v.flatMap(k => [col.verts[k], col.verts[k + 1], col.verts[k + 2]]), D = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(D) < 1e-6) continue; const u = ((bz - cz) * (p.x - cx) + (cx - bx) * (p.z - cz)) / D, w = ((cz - az) * (p.x - cx) + (ax - cx) * (p.z - cz)) / D; if (u < -0.01 || w < -0.01 || u + w > 1.01) continue; if (Math.abs(u * ay + w * by + (1 - u - w) * cy - y) < 0.06) found = true; }
      expect(found, `bridge ${c.id} at ${p.x | 0}, ${p.z | 0}`).toBe(true); }
  });
  it('keeps edge.y on the deck for everything that follows the road graph', () => {
    writeDecks(map, net); let n = 0;
    for (const e of map.edges) { if (!e.bridge || !e.y) continue; const c = net.chains[net.chainOf[e.i]]; expect(e.y.length).toBe(e.pts.length / 2); expect(e.cum.length).toBe(e.y.length); if (!c?.lift) continue; n++; for (let i = 0; i < e.y.length; i++) expect(e.y[i] - map.height(e.pts[i * 2], e.pts[i * 2 + 1])).toBeGreaterThan(-0.12); } expect(n).toBeGreaterThan(8);
  });
});

it('leaves the modelled fountains to the landmarks but still knows their water', () => {
  const bodies = waterBodies(map), pool = bodies.filter(w => w.modelled);
  expect(pool.length).toBe(4); expect(bodies.some(w => w.area.name === 'White Memorial Fountain')).toBe(false);
  const star = map.areas.find(a => a.name === 'White Memorial Fountain')!, claw = pool.find(w => w.area.kind === 'water')!; expect(claw.y).toBeGreaterThan(map.height(28, 281)); expect(areaStyle(star).layer).toBe(L.paver);
});
