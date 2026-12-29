import { describe, expect, it } from 'vitest';
import ground from '../src/world/ground/index';
import vehicles from '../src/vehicles/index';
import characters from '../src/characters/index';
import player from '../src/player/index';
import { headless } from './harness';

describe('ground runtime', () => {
  it('streams colliders around the focus and lets the player walk and drive on them', async () => {
    const t = await headless([ground, vehicles, characters, player], { at: [1600, 300, 0.6] }), { g, input } = t;
    expect(g.ground.ready(1600, 300, 60)).toBe(true); expect(g.ground.ready(-1600, -300, 60)).toBe(false);
    const a = g.player.char.pos.clone(); input.moveY = 1; t.run(3); input.moveY = 0; expect(g.player.char.pos.distanceTo(a)).toBeGreaterThan(4);
    const p = g.player.char.pos, y = g.map.height(p.x, p.z); expect(p.y).toBeGreaterThan(y - 0.1); expect(p.y).toBeLessThan(y + 0.6);
    const car = g.vehicles.spawn('sedan', { x: 1602, z: 296 }, 0.6); car.controls.throttle = 1; t.run(6); expect(car.pos.distanceTo(a)).toBeGreaterThan(20); expect(Number.isFinite(car.pos.y)).toBe(true); expect(car.pos.y).toBeGreaterThan(g.map.height(car.pos.x, car.pos.z) - 0.3);
    expect(t.errors).toEqual([]);
  }, 30000);
});
