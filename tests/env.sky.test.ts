import { expect, it } from 'vitest';
import { Atmosphere } from '../src/render/atmosphere';
it('a time jump during a sky update shows the new hour, not the old one', () => {
  const want = new Atmosphere(), a = new Atmosphere(); want.update(.02); a.update(.9); a.update(.3, 8); // part way to another hour
  expect(a.update(.02, 64, true)).toBe(true); expect(a.skyIrradiance([0, 0, 0])).toEqual(want.skyIrradiance([0, 0, 0])); expect([...a.ray]).toEqual([...want.ray]);
});
it('without a jump the update is spread over frames', () => { const a = new Atmosphere(); a.update(.9); let n = 1; while (!a.update(.3, 8)) n++; expect(n).toBe(8); expect(a.update(.3, 8)).toBe(false); });
