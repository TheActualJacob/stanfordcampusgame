import { describe, expect, it } from 'vitest';
import { PEDS, TRAFFIC } from '../src/ai/config';
import { rush } from '../src/ai/traffic/classes';
import { isBike } from '../src/ai/traffic/traffic';
import { boot, live, quantile } from './ai.util';

/** On Escondido Mall, where most ways to the Quad pass. */
const MALL = [-83, 127, 0] as const;

async function watch(tod: number, seconds: number) {
  const t = await boot(MALL, tod), { g } = t, cars = t.ai.traffic.cars, by = new Set<object>(), speeds: number[] = [];
  let hit = 0, n = 0, seen = 0, still = 0, vehicles = 0, people = 0;
  g.events.on('knocked', e => { const v = e.by as { spec?: { cls: string } } | undefined; if (/bicycle|ebike|scooter|skateboard/.test(v?.spec?.cls ?? '')) hit++; });
  await live(t, 15, () => false); // set off
  await live(t, seconds, () => {
    if (n++ % 20) return false;
    const p = g.player.pos;
    for (const c of cars.values()) {
      if (c.mode !== 'bike') continue;
      const d = Math.hypot(c.v.pos.x - p.x, c.v.pos.z - p.z), v = Math.abs(c.v.speed);
      if (d < 25) by.add(c.v);
      if (d < 80) { seen++; if (v < 0.5) still++; else speeds.push(v); }
    }
    vehicles = Math.max(vehicles, [...g.vehicles.all].filter(v => v.role === 'traffic').length);
    people = Math.max(people, [...g.characters.all].filter(c => c.kind === 'ped').length);
    return false;
  });
  return { t, by: by.size, speeds, hit, still: still / Math.max(1, seen), vehicles, people };
}

describe('between classes', () => {
  it('happens from ten to nine until ten to five', () => {
    for (const h of [8.87, 9.0, 11.9, 16.87, 16.98]) expect(rush(h), `${h}`).toBeGreaterThan(0.95);
    for (const h of [3, 7.9, 8.5, 9.3, 12.5, 17.5, 17.9, 22]) expect(rush(h), `${h}`).toBe(0);
  });

  it('a stream of bicycles flows past, in groups, at different speeds, within the limits', async () => {
    const calm = await watch(9.5, 60), busy = await watch(9.87, 60);
    console.log(`passed by in a minute: ${calm.by} between, ${busy.by} at the change of classes; ${(busy.still * 100).toFixed(0)} % standing, ${quantile(busy.speeds, 0.1).toFixed(1)} to ${quantile(busy.speeds, 0.9).toFixed(1)} m/s; at most ${busy.vehicles} vehicles and ${busy.people} people`);
    expect(busy.by).toBeGreaterThanOrEqual(10);
    expect(busy.by).toBeGreaterThan(calm.by * 2);
    expect(busy.still, 'it flows, apart from waiting for people and at crossings').toBeLessThan(0.4);
    expect(quantile(busy.speeds, 0.9) - quantile(busy.speeds, 0.1)).toBeGreaterThan(1.2);
    expect(busy.hit + calm.hit).toBe(0);
    expect(busy.vehicles).toBeLessThanOrEqual(TRAFFIC.maxCars + TRAFFIC.maxBikes + 4);
    expect(busy.people, 'on foot, riding and driving').toBeLessThanOrEqual(PEDS.max + TRAFFIC.maxBikes + TRAFFIC.maxCars);
    expect([...calm.t.errors, ...busy.t.errors]).toEqual([]);
  }, 240000);

  it('riders know where they are going', async () => {
    const t = await boot(MALL, 9.87), { classes } = t.ai.traffic, { graph } = t.ai.ctx;
    await live(t, 14, () => false);
    let ways = 0;
    for (let i = 0; i < 60; i++) {
      const s = classes.start(true);
      if (!s) continue;
      ways++;
      const route = classes.route(s.way);
      for (let k = 1; k < s.way.length; k++) { expect(graph.from(s.way[k])).toBe(graph.to(s.way[k - 1])); expect(route.next(s.way[k - 1])).toBe(s.way[k]); }
      expect(route.next(s.way[s.way.length - 1]), 'and they ride on from there').toBeGreaterThanOrEqual(-1);
    }
    expect(ways).toBeGreaterThan(10);
  }, 60000);

  it('somebody who fell off gets up, gets on and rides on', async () => {
    const t = await boot(MALL, 9.87), { g } = t;
    await live(t, 15, () => false);
    const c = [...t.ai.traffic.cars.values()].find(c => isBike(c.v) && c.person?.vehicle === c.v && Math.abs(c.v.speed) > 1.5)!;
    expect(c).toBeTruthy();
    const p = c.person!;
    await g.characters.alight(p, { instant: true });
    expect(p.vehicle).toBeNull();
    let far = 0; const from = { x: 0, z: 0 };
    expect(await live(t, 25, () => p.vehicle === c.v)).toBe(true);
    from.x = c.v.pos.x; from.z = c.v.pos.z;
    await live(t, 30, () => (far = Math.hypot(c.v.pos.x - from.x, c.v.pos.z - from.z)) > 15);
    expect(far, 'and does not stand there for ever').toBeGreaterThan(15);
    expect(t.errors).toEqual([]);
  }, 90000);
});
