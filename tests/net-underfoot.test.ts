/** A vehicle can disappear while somebody stands on it: its driver leaves the session, a game ends, traffic is tidied up. */
import * as THREE from 'three'; import { expect, it } from 'vitest'; import { headless } from './harness'; import { INSTALLED } from './net-party';
it('nobody falls through the physics engine when the van under their feet is removed', async () => {
  const t = await headless(INSTALLED, { at: [-62, -330, 0] }), { g } = t, van = g.vehicles.spawn('van', { x: -56, z: -330 }, 0, { role: 'parked' }); t.run(1); const top = van.pos.y + van.spec.size[1]; g.player.char.teleport(new THREE.Vector3(van.pos.x - .5, top + .3, van.pos.z)); t.run(1); expect(g.player.char.pos.y).toBeGreaterThan(top - .5); expect(g.player.char.grounded).toBe(true);
  g.vehicles.remove(van); t.run(1.5); expect(t.errors).toEqual([]); expect(g.player.char.pos.y).toBeLessThan(top - .8); expect(g.player.char.grounded).toBe(true); g.vehicles.spawn('sedan', { x: -50, z: -330 }, 0); t.run(.5); expect(t.errors).toEqual([]);
});
