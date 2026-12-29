import { defineConfig } from 'vitest/config';
// Many people and agents test on one machine at once: keep each run small. Override with --maxWorkers.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], maxWorkers: 3, minWorkers: 1 } });
