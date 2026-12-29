import { describe, expect, it } from 'vitest';
import { loadMap } from './harness'; import { packMap, unpackMap } from '../src/ui/map/pack'; import { MODE_MASK, RouteTracker } from '../src/ui/logic/route';

describe('the map a worker gets', () => {
  const m = loadMap(), p = packMap(m), q = unpackMap(structuredClone(p));
  it('holds the same shapes in the same places', () => { expect([q.nodes.length, q.edges.length, q.areas.length, q.buildings.length]).toEqual([m.nodes.length, m.edges.length, m.areas.length, m.buildings.length]); for (const [x, z] of [[0, 0], [700, -2000], [-900, 200], [1500, 1200]]) { const a = [x, z, x + 256, z + 256] as const; expect(q.edgeGrid.query(...a).size).toBe(m.edgeGrid.query(...a).size); expect(q.areaGrid.query(...a).size).toBe(m.areaGrid.query(...a).size); expect([...q.buildingGrid.query(...a)].map(b => b.area)).toEqual([...m.buildingGrid.query(...a)].map(b => Math.fround(b.area))); } expect([...q.edges[77].pts]).toEqual([...m.edges[77].pts]); });
  it('plans exactly the same routes', () => { let r = 5; const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) % 4000) - 2000; for (let i = 0; i < 25; i++) { const a = { x: rnd(), z: rnd() }, b = { x: rnd(), z: rnd() }; for (const mode of ['drive', 'foot'] as const) { const o = { oneway: mode === 'drive' }; expect([...(q.findPath(a, b, MODE_MASK[mode], o)?.pts ?? [])]).toEqual([...(m.findPath(a, b, MODE_MASK[mode], o)?.pts ?? [])]); } } });
  it('stays small', () => { const bytes = [p.pts, p.at, p.nodes, p.edges, p.widths, p.areas, p.lines, p.buildings, p.sizes].reduce((n, a) => n + a.byteLength, 0); expect(bytes / 1e6).toBeLessThan(12); });
});
describe('planning elsewhere', () => {
  const m = loadMap(), start = { x: -62, z: -330 }, goal = { x: 700, z: 400 }, wait = () => new Promise(r => setTimeout(r, 0));
  it('keeps the old line until the answer comes, and ignores late answers', async () => {
    const r = new RouteTracker(m), asks: ((p: Float32Array | null | undefined) => void)[] = []; r.planner = () => new Promise(res => asks.push(res)); r.set(goal); r.update(start, 'drive', 0); expect([r.pts, asks.length]).toEqual([null, 1]); r.update(start, 'drive', 1); expect(asks.length).toBe(1);
    const line = m.findPath(start, goal, MODE_MASK.drive)!.pts; asks[0](line); await wait(); expect(r.pts).toBe(line); expect(r.remaining).toBeGreaterThan(300); r.set(null); r.set({ x: -900, z: 200 }); r.update(start, 'drive', 9); r.set(null); r.set(goal); r.update(start, 'drive', 10); asks[1](new Float32Array([0, 0, 1, 1])); await wait(); expect(r.pts).toBeNull(); asks[2](line); await wait(); expect(r.pts).toBe(line);
  });
  it('does it here when the worker cannot say', async () => { const r = new RouteTracker(m); r.planner = async () => undefined; r.set(goal); r.update(start, 'drive', 0); await wait(); expect(r.pts!.length).toBeGreaterThan(8); });
});

describe('tile cache', () => {
  it('keeps the tile that was just asked for when it is full, and never piles up pictures', async () => {
    const made: { closed: boolean }[] = [], drafter = { alive: true, tile: async () => { const b = { closed: false, close() { this.closed = true; } }; made.push(b); return b; } };
    const { TileCache } = await import('../src/ui/map/tiles'); const c = new TileCache(null as never, drafter as never, 12);
    // a long drive: three rows of tiles around a point that moves over the map, 60 frames per step
    for (let step = 0; step < 17; step++) for (let f = 0; f < 60; f++) { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c.get(0, step + i, 4 + j, true); c.work(1); await Promise.resolve(); await Promise.resolve(); if (f === 59) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(c.get(0, step + i, 4 + j)!.ready).toBe(true); }
    expect(made.length).toBeLessThan(80); expect(made.filter(b => !b.closed).length).toBeLessThanOrEqual(13);
  });
});
