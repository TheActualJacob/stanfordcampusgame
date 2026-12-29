import { it } from 'vitest'; import { soak } from './vehicles.soak.util';
it('30 minutes of random driving, group 1', () => soak(101, ['sedan', 'sports', 'shuttle', 'bicycle', 'golfcart', 'pickup'], 30), 240000);
