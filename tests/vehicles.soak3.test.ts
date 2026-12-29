import { it } from 'vitest'; import { soak } from './vehicles.soak.util';
it('30 minutes of random driving, group 3', () => soak(301, ['ev', 'cruiser', 'icecream', 'utility', 'ebike', 'scooter'], 30), 240000);
