/** The animals in a real map with real physics: they live, stay above ground, and get away. */
import { beforeAll, describe, expect, it } from 'vitest'; import { headless, type Headless } from './harness';
import ground from '../src/world/ground/index'; import vegetation from '../src/world/vegetation/index'; import wildlife from '../src/wildlife/index'; import vehicles from '../src/vehicles/index';
let h: Headless; const at: [number, number] = [-62, -330];
beforeAll(async () => { h = await headless([ground, vegetation, wildlife, vehicles], { at: [at[0], at[1], 1.57] }); h.g.env.setTod(9); h.g.camera.position.set(at[0], h.g.map.height(...at) + 2, at[1]); h.run(6); await h.flush(); h.run(6); }, 120000);
describe('wildlife', () => {
  it('fills the lawns', () => { const w = h.g.wildlife!, all = w.near({ x: at[0], z: at[1] }, 200), by: Record<string, number> = {}; for (const s of all) by[s.kind] = (by[s.kind] ?? 0) + 1; console.log(by, w.stats); expect(all.length).toBeGreaterThan(8); expect(h.errors).toEqual([]); });
  it('keeps everybody on the ground, a trunk, a perch or in the air', () => { h.run(20, () => { for (const s of h.g.wildlife!.near({ x: at[0], z: at[1] }, 150)) { const y = h.g.map.height(s.pos.x, s.pos.z); expect(s.pos.y, `${s.kind} ${s.state}`).toBeGreaterThan(y - .35); expect(s.pos.y).toBeLessThan(y + 90); } }); expect(h.errors).toEqual([]); });
});
