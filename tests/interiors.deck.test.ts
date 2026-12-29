/** The observation deck of Hoover Tower is the real one: this checks that people can stand and walk on it. */
import { expect, it } from 'vitest'; import { headless } from './harness'; import landmarks from '../src/world/landmarks/index'; import { loc, wor } from '../src/world/landmarks/frame';
it('has a floor, a wall round it and room to walk', async () => {
  const t = await headless([landmarks], { at: [246, -36, 0] }), ph = t.g.physics, C = [276.35, -88.8]; t.run(.1);
  for (const [name, du, dv] of [['west', -1, 0], ['north', 0, -1], ['east', 1, 0], ['south', 0, 1]] as const) {
    const [x, z] = wor(C[0] + du * 8.3, C[1] + dv * 8.3), floor = ph.groundY(x, z, 92.5, 0)!, [ox, oz] = wor(C[0] + du * 20, C[1] + dv * 20), d = { x: (ox - x) / 11.7, y: 0, z: (oz - z) / 11.7 }, back = { x: -d.x, y: 0, z: -d.z };
    let top = 0; for (let h = .1; h < 3; h += .02) if (ph.raycast({ x, y: floor + h, z }, d, 2)) top = h; const behind = ph.raycast({ x, y: floor + .9, z }, back, 8)?.dist ?? 9, wall = ph.raycast({ x, y: floor + .5, z }, d, 3)?.dist ?? 9;
    if (process.env.SHOW) console.log(name, 'floor', floor.toFixed(3), 'parapet', top.toFixed(2), 'to wall', wall.toFixed(2), 'behind', behind.toFixed(2), 'heading', Math.atan2(d.z, d.x).toFixed(4), x.toFixed(2), z.toFixed(2));
    expect(Math.abs(floor - 90.77)).toBeLessThan(.05); expect(top).toBeGreaterThan(.9); expect(top).toBeLessThan(1.2); expect(behind).toBeGreaterThan(.8);
  }
  expect(loc(...wor(1, 2))[0]).toBeCloseTo(1);
}, 60000);
