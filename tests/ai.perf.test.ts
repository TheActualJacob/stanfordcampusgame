import { expect, it } from 'vitest';
import { boot, median, PLACES, quantile, seatPlayer } from './ai.util';

it('45 vehicles and 70 pedestrians cost well under 2.5 ms a frame', async () => {
  const t = await boot(PLACES.downtown, 12), { g } = t, cost: number[] = [];
  // more than the normal budget, to reach the numbers in the brief
  g.ai.density.traffic = 2.2; g.ai.density.peds = 1.5;
  t.run(35);
  const cars = () => [...g.vehicles.all].filter(v => v.role === 'traffic').length;
  let vehicles = 0, people = 0;
  await seatPlayer(t);
  t.run(20, () => { cost.push(t.ai.lastCost); vehicles = Math.max(vehicles, cars()); people = Math.max(people, t.ai.people.peds.size); });
  console.log(`ai cost: median ${median(cost).toFixed(2)} ms, p95 ${quantile(cost, 0.95).toFixed(2)} ms, max ${Math.max(...cost).toFixed(1)} ms with ${vehicles} vehicles and ${people} people`);
  expect(vehicles).toBeGreaterThanOrEqual(45);
  expect(people).toBeGreaterThanOrEqual(70);
  expect(median(cost)).toBeLessThan(2.5);
  expect(t.errors).toEqual([]);
}, 120000);
