import { expect, it } from 'vitest';
import { THRIFT } from '../src/core/thrift';
/** `low` may do less. The other levels must stay exactly as they were tuned: these are the numbers that stood in the systems before the table existed. */
it('medium, high and ultra spare nothing that they did not spare before', () => {
  const same = { shadowFast: 1, shadowMid: 3, calm: 120, slower: 1.6, wheels: [55, 120], animals: 70, animalsSeen: Infinity, models: 80, sky: 1, glow: 7, hud: 1 };
  expect(THRIFT.medium).toEqual({ ...same, shadow: 2, crowd: .8, pose: [12, 44, 100], ground: 165 });
  expect(THRIFT.high).toEqual({ ...same, shadow: 1, crowd: 1, pose: [20, 60, 130], ground: 200 });
  expect(THRIFT.ultra).toEqual({ ...same, shadow: 1, crowd: 1, pose: [20, 60, 130], ground: 340 });
});
it('low never asks for more than medium', () => {
  const { low, medium } = THRIFT; for (const k of ['shadow', 'shadowFast', 'shadowMid', 'slower', 'sky', 'hud'] as const) expect(low[k], k).toBeGreaterThanOrEqual(medium[k]);
  for (const k of ['crowd', 'calm', 'animals', 'animalsSeen', 'models', 'ground', 'glow'] as const) expect(low[k], k).toBeLessThanOrEqual(medium[k]);
});
