import { it } from 'vitest'; import { soak } from './vehicles.soak.util';
it('30 minutes of random driving, group 2', () => soak(201, ['compact', 'suv', 'firetruck', 'motorcycle', 'skateboard', 'van'], 30), 240000);
