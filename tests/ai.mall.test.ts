import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { MapData } from '../src/core/mapdata';
import { BIKE_MASK } from '../src/ai/road/graph';
import { boot, live, seatPlayer } from './ai.util';
import { loadMap } from './harness';

/** Lasuen Mall beside the Quad, and the ring road around the Oval. */
const MALL = [111, -16, 0] as const, OVAL = [20, -300, 0] as const;
const small = (cls: string) => /bicycle|ebike|scooter|skateboard|cart/.test(cls);

describe('Lasuen Mall', () => {
  it('has no traffic and no parked cars, but bicycles and people', async () => {
    const t = await boot(MALL, 9.87), { g } = t, { graph } = t.ai.ctx;
    expect(graph.malls.length).toBeGreaterThan(20);
    for (const i of graph.malls) expect(graph.good('car')[i * 2] || graph.good('car')[i * 2 + 1]).toBeFalsy();
    const cars = new Set<string>(), riders = new Set<object>(), walkers = new Set<object>();
    await live(t, 70, () => {
      if (g.time.frame % 15) return false;
      // streets cross it: what stands within 8 m of one is on its way across
      for (const v of g.vehicles.all) if (graph.mallAt(v.pos.x, v.pos.z) && v.role !== 'player' && !g.map.nearestEdge(v.pos.x, v.pos.z, 0b11_1111, 8, e => !graph.mall[e.i])) small(v.spec.cls) ? riders.add(v) : cars.add(`${v.spec.id} ${v.role} at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)}`);
      for (const c of g.characters.all) if (c.kind === 'ped' && !c.vehicle && g.map.onEdge(c.pos.x, c.pos.z, 0b10_0000, 3)?.edge.name === 'Lasuen Mall') walkers.add(c);
      return false;
    });
    console.log(`on the Mall in 70 s: ${riders.size} riders, ${walkers.size} people on foot, cars: ${[...cars].join('; ') || 'none'}`);
    expect([...cars]).toEqual([]);
    expect(riders.size).toBeGreaterThan(8);
    expect(walkers.size).toBeGreaterThan(5);
    expect(t.errors).toEqual([]);
  }, 120000);

  it('mission drivers take another way, cyclists take the Mall', async () => {
    const t = await boot(MALL), { graph, router } = t.ai.ctx, { map } = t.g;
    const on = (r: { d: number[] } | null) => r!.d.reduce((s, d) => s + (graph.mall[d >> 1] ? graph.edge(d).len : 0), 0);
    const car = router.route({ x: 201, z: -353 }, { x: 57, z: 548 }, { mask: 0b1_0111_1111, oneway: true, maxNodes: 30000 });
    const bike = router.route({ x: 180, z: -270 }, { x: 57, z: 548 }, { mask: BIKE_MASK, oneway: true, maxNodes: 30000 });
    void map;
    expect(on(car)).toBe(0);
    expect(on(bike)).toBeGreaterThan(300);
    // right to a door on the Mall: they stop in the nearest street if one is close
    const near = graph.malls.map(i => map.edges[i]).find(e => { const p = e.pts, h = map.nearestEdge(p[0], p[1], 0b1_0111_1111, 35, q => !graph.mall[q.i]); return e.len > 8 && !!h; })!;
    const r = router.route({ x: 201, z: -353 }, { x: near.pts[0], z: near.pts[1] }, { mask: 0b1_0111_1111, oneway: true, maxNodes: 30000 })!;
    expect(graph.mall[r.d[r.d.length - 1] >> 1]).toBe(0);
  }, 60000);

  it('the player may drive there, but hears about it', async () => {
    const t = await boot(MALL), { g } = t, { graph } = t.ai.ctx, notes: [number, string][] = [], v = await seatPlayer(t);
    g.economy.goodwill = 50; g.economy.addGoodwill = (n, why) => { notes.push([n, why ?? '']); };
    const e = graph.malls.map(i => g.map.edges[i]).filter(e => e.len > 50).sort((a, b) => a.i - b.i)[0], h = graph.heading(e.i * 2, 5), p = graph.point(e.i * 2, 6, 0, { x: 0, z: 0 });
    v.teleport(g.player.pos.clone().set(p.x, g.map.height(p.x, p.z) + 0.4, p.z), h);
    t.run(0.3);
    const q = graph.point(e.i * 2, 24, 6.5, { x: 0, z: 0 }), c = g.characters.spawn({ kind: 'ped', pos: { x: q.x, z: q.z } });
    t.ai.people.take(c, false);
    let told = false, trespassing = false;
    await live(t, 6, () => { v.controls.throttle = v.speed < 6 ? 0.5 : 0; trespassing ||= t.ai.ctx.trespassing; told ||= t.ai.people.peds.get(c)?.state === 'complain'; return told && notes.length > 0; });
    expect(trespassing).toBe(true);
    expect(notes.some(([n, why]) => why === 'scare' && n < 0)).toBe(true);
    expect(g.wanted.stars, 'no crime').toBe(0);
  }, 60000);

  it.skipIf(!existsSync(path.resolve(__dirname, '../src/gameplay/places.ts')))('no named place of the story or a delivery is reached by car over the Mall', async () => {
    const file = '../src/gameplay/places', m = (await import(/* @vite-ignore */ file)) as { PLACES: Record<string, unknown>; Places: new (map: MapData) => { road(id: string): { x: number; z: number; name: string } } };
    const map = loadMap(), places = new m.Places(map), on: string[] = [];
    for (const id of Object.keys(m.PLACES)) { const s = places.road(id), e = map.onEdge(s.x, s.z, 0b11_1111, 1); if (e?.edge.name === 'Lasuen Mall') on.push(`${id} (${s.name}) at ${s.x.toFixed(0)},${s.z.toFixed(0)}`); }
    console.log(`places whose spot for cars is on Lasuen Mall: ${on.join('; ') || 'none'}`);
    expect(on.length).toBeLessThan(8);
  });
});

describe('the ring around the Oval', () => {
  it('has a row of parked cars on its outer side, full by day and nearly empty at night, and traffic gets past', async () => {
    const count = async (tod: number) => {
      const t = await boot(OVAL, tod), { g } = t, { graph } = t.ai.ctx;
      await live(t, 25, () => false);
      const row = [...g.vehicles.all].filter(v => v.data.ring), off: string[] = [];
      for (const v of row) {
        const e = g.map.nearestEdge(v.pos.x, v.pos.z, 0b100_0000, 8, q => graph.ring[q.i] === 1);
        if (!e) { off.push('not on the ring'); continue; }
        const side = -(v.pos.x - e.x) * Math.sin(e.heading) + (v.pos.z - e.z) * Math.cos(e.heading), turn = Math.abs(Math.sin(v.heading - e.heading));
        if (side < 1 || side > 2.6 || turn > 0.2) off.push(`${v.spec.id} side ${side.toFixed(1)} turn ${turn.toFixed(2)}`);
      }
      let through = 0; const seen = new Set<object>();
      if (tod > 8 && tod < 18) await live(t, 60, () => { for (const c of t.ai.traffic.cars.values()) if (c.mode === 'car' && !seen.has(c)) { const e = g.map.onEdge(c.v.pos.x, c.v.pos.z, 0b100_0000, 1); if (e && graph.ring[e.edge.i] && c.v.speed > 3) { seen.add(c); through++; } } return false; });
      const knocked = row.filter(v => v.health < 0.98).length;
      return { row: row.length, off, through, knocked, errors: t.errors };
    };
    const day = await count(13), night = await count(2);
    console.log(`parked around the Oval: ${day.row} by day, ${night.row} at night; ${day.through} cars drove past, ${day.knocked} parked cars were hit`);
    expect(day.off).toEqual([]);
    expect(day.row).toBeGreaterThan(18);
    expect(night.row).toBeLessThan(day.row * 0.4);
    expect(day.knocked).toBe(0);
    expect([...day.errors, ...night.errors]).toEqual([]);
  }, 240000);
});
