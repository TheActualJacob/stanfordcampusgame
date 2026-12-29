import { expect, it } from 'vitest';
import characters from '../src/characters/index';
import { headless } from './harness';
/** One pedestrian wedged between two walls once took a quarter of the time downtown: Rapier's controller was asked 60 times a second and is slowest just then. */
it('somebody who is wedged in costs little, and walks on as soon as there is a way', async () => {
  const t = await headless([characters]), { g } = t, h = g.map.height(-484, -318), c = g.characters.spawn({ kind: 'npc', pos: { x: -484, z: -318 } }), box = (x: number, z: number, hx: number, hz: number) => g.physics.addBox({ x, y: h + 1, z }, { x: hx, y: 2, z: hz });
  const walls = [box(-483, -318, .3, 2), box(-484, -317, 2, .3), box(-484, -319, 2, .3)]; t.run(.2);
  let calls = 0; const k = [...g.physics.world.characterControllers][0], real = k.computeColliderMovement; k.computeColliderMovement = function (...a) { calls++; return real.apply(this, a); };
  g.focus.set(c.pos.x + 2, c.pos.y, c.pos.z); t.run(2, () => c.move(1.4, 0)); calls = 0; const x = c.pos.x; t.run(4, () => c.move(1.4, 0)); expect(Math.abs(c.pos.x - x)).toBeLessThan(.1); expect(calls, 'tries in 4 seconds').toBeLessThan(45); expect(calls).toBeGreaterThan(10);
  t.run(1.5, () => c.move(-1.4, 0)); expect(x - c.pos.x, 'the other way at once').toBeGreaterThan(1.5);
  t.run(3, () => c.move(1.4, 0)); g.physics.removeCollider(walls[0]); const w = c.pos.x; t.run(2, () => c.move(1.4, 0)); expect(c.pos.x - w, 'the wall is gone').toBeGreaterThan(1.5);
}, 60000);
