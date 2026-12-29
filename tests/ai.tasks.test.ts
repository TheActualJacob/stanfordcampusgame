import { describe, expect, it } from 'vitest';
import { boot, live, PLACES } from './ai.util';

const spawnCar = (t: Awaited<ReturnType<typeof boot>>, spec = 'sedan') => { const { g } = t, e = g.map.nearestEdge(g.player.pos.x + 20, g.player.pos.z)!; return g.vehicles.spawn(spec, { x: e.x, z: e.z }, e.heading, { role: 'mission' }); };

describe('scripted journeys', () => {
  for (const aggressive of [false, true]) it(`driveTo gets there (${aggressive ? 'aggressive' : 'calm'})`, async () => {
    const t = await boot(PLACES.palm), { g } = t, v = spawnCar(t);
    let arrived = 0, top = 0;
    g.ai.driveTo(v, { x: 389, z: -1589 }, { aggressive, onArrive: () => { arrived++; } });
    await live(t, 280, () => { top = Math.max(top, v.speed); return arrived > 0; });
    expect(arrived).toBe(1);
    expect(Math.hypot(v.pos.x - 389, v.pos.z + 1589)).toBeLessThan(45);
    expect(top).toBeGreaterThan(aggressive ? 15 : 8);
    await live(t, 4);
    expect(Math.abs(v.speed)).toBeLessThan(0.5);
    expect(g.vehicles.all.has(v)).toBe(true); // mission cars are never recycled
    expect(t.errors).toEqual([]);
  }, 180000);

  it('driveTo follows a moving target and can be stopped', async () => {
    const t = await boot(PLACES.westCampus), { g } = t, v = spawnCar(t), target = { x: v.pos.x, z: v.pos.z };
    const nodes = g.map.nearestEdge(v.pos.x + 160, v.pos.z - 60, 0b11111, 200)!;
    target.x = nodes.x; target.z = nodes.z;
    const task = g.ai.driveTo(v, () => target, { aggressive: true });
    const d0 = Math.hypot(v.pos.x - target.x, v.pos.z - target.z);
    expect(await live(t, 80, () => Math.hypot(v.pos.x - target.x, v.pos.z - target.z) < 15)).toBe(true);
    const far = g.map.nearestEdge(v.pos.x - 200, v.pos.z + 40, 0b11111, 200)!;
    target.x = far.x; target.z = far.z;
    const d1 = Math.hypot(v.pos.x - target.x, v.pos.z - target.z);
    expect(await live(t, 90, () => Math.hypot(v.pos.x - target.x, v.pos.z - target.z) < Math.max(25, d1 * 0.3))).toBe(true);
    expect(d0).toBeGreaterThan(20);
    task.stop();
    await live(t, 6);
    expect(Math.abs(v.speed)).toBeLessThan(0.5);
    expect(t.errors).toEqual([]);
  }, 180000);

  it('walkTo gets there and tells us', async () => {
    const t = await boot(PLACES.quad), { g } = t, p = g.player.pos, c = g.characters.spawn({ kind: 'npc', pos: { x: p.x + 2, z: p.z } });
    let arrived = 0;
    const e = g.map.nearestEdge(p.x + 90, p.z - 70, 0b1_1111_1100_0000_0000, 80)!;
    g.ai.walkTo(c, { x: e.x, z: e.z }, { run: true, onArrive: () => { arrived++; } });
    await live(t, 120, () => arrived > 0);
    expect(arrived).toBe(1);
    expect(Math.hypot(c.pos.x - e.x, c.pos.z - e.z)).toBeLessThan(2);
    expect(t.errors).toEqual([]);
  }, 60000);

  it('clearArea empties the stage and enabled = false keeps it empty', async () => {
    const t = await boot(PLACES.downtown), { g } = t;
    t.run(8);
    const near = () => [...g.vehicles.all].filter(v => v.pos.distanceTo(g.player.pos) < 80).length + [...g.characters.all].filter(c => c !== g.player.char && c.pos.distanceTo(g.player.pos) < 80).length;
    expect(near()).toBeGreaterThan(5);
    g.ai.enabled = false;
    g.ai.clearArea(g.player.pos, 400);
    t.run(8);
    expect(near()).toBe(0);
    g.ai.enabled = true;
    t.run(10);
    expect(near()).toBeGreaterThan(3);
    expect(t.errors).toEqual([]);
  }, 60000);
});
