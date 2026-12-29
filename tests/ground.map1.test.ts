import { expect, it } from 'vitest';
import { inspectRows, violations } from '../src/world/ground/debug/check';
import { makeSource } from '../src/world/ground/gen/chunk';
import { loadMap } from './harness';

// the whole map is checked in four files so that they run side by side; limits are in debug/check.ts
it('ground: chunk rows 0 to 3 keep to every limit', () => { expect(violations(inspectRows(makeSource(loadMap()), 0, 3))).toEqual([]); }, 240000);
