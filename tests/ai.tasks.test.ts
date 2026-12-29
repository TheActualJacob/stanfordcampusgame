import { describe, expect, it } from 'vitest';
import landmarks from '../src/world/landmarks/index';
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

  it('walkTo gets there and tells us: out of the inner Quad, through its arches', async () => {
    const t = await boot(PLACES.quad, 14, [landmarks]), { g } = t, p = g.player.pos, c = g.characters.spawn({ kind: 'npc', pos: { x: p.x + 2, z: p.z } });
    let arrived = 0;
    const e = g.map.nearestEdge(p.x + 90, p.z - 70, 0b1_1111_1100_0000_0000, 80)!;
    g.ai.walkTo(c, { x: e.x, z: e.z }, { run: true, onArrive: () => { arrived++; } });
    await live(t, 120, () => arrived > 0);
    expect(arrived).toBe(1);
    expect(Math.hypot(c.pos.x - e.x, c.pos.z - e.z)).toBeLessThan(2);
    expect(t.errors).toEqual([]);
  }, 60000);

  it('driveTo turns round without leaving the road at speed, then keeps to its side', async () => {
    const t = await boot(PLACES.westCampus), { g } = t, v = spawnCar(t), h = v.heading;
    const at = (d: number) => { const e = g.map.nearestEdge(v.pos.x + Math.cos(h) * d, v.pos.z + Math.sin(h) * d, 0b11111, 600)!; return { x: e.x, z: e.z }; };
    let target = at(400), wild = 0, away = 0;
    g.ai.driveTo(v, () => target, { aggressive: true });
    expect(await live(t, 40, () => v.speed > 10)).toBe(true); // well under way
    target = at(-250);
    const near = await live(t, 100, () => {
      const e = g.map.nearestEdge(v.pos.x, v.pos.z, 0b1111111, 60), off = e ? Math.hypot(e.x - v.pos.x, e.z - v.pos.z) - e.edge.w / 2 : 60;
      away = Math.max(away, off);
      if (off > 3) wild = Math.max(wild, v.speed);
      return Math.hypot(v.pos.x - target.x, v.pos.z - target.z) < 25;
    });
    expect(near).toBe(true);
    expect(away).toBeLessThan(14);
    expect(wild).toBeLessThan(9);
    expect(v.health).toBeGreaterThan(0.8);
    expect(t.errors).toEqual([]);
  }, 120000);

  it('driveTo finds the way out of a courtyard when the closest road is behind a building', async () => {
    const t = await boot(PLACES.quad), { g } = t;
    t.run(2);
    const v = g.vehicles.spawn('cruiser', { x: 60, z: 86 }, 2.1, { role: 'mission' });
    let arrived = 0;
    g.ai.driveTo(v, { x: 51, z: 203 }, { aggressive: true, onArrive: () => { arrived++; } });
    await live(t, 110, () => arrived > 0);
    expect(arrived).toBe(1);
    expect(v.health).toBeGreaterThan(0.6);
    expect(t.errors).toEqual([]);
  }, 120000);

  it('walkTo stops trying when there is no way through', async () => {
    const t = await boot(PLACES.westCampus), { g } = t, p = g.player.pos, c = g.characters.spawn({ kind: 'npc', pos: { x: p.x + 6, z: p.z } }), at = { x: c.pos.x, y: g.map.height(c.pos.x, c.pos.z), z: c.pos.z };
    for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) g.physics.addBox({ x: at.x + dx, y: at.y, z: at.z + dz }, { x: dx ? 0.3 : 4.3, y: 5, z: dz ? 0.3 : 4.3 });
    let arrived = 0, still = 0;
    g.ai.walkTo(c, { x: p.x + 80, z: p.z + 30 }, { onArrive: () => { arrived++; } });
    expect(await live(t, 60, () => { still = Math.hypot(c.vel.x, c.vel.z) < 0.05 ? still + 1 / 60 : 0; return still > 3; })).toBe(true);
    expect(arrived).toBe(0);
    expect(Math.hypot(c.pos.x - at.x, c.pos.z - at.z)).toBeLessThan(6);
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
