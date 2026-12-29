/** 60 mixed vehicles in traffic near the Main Quad must cost under 2 ms per 60 Hz step, physics engine included. */
import { describe, expect, it } from 'vitest'; import { ground, press } from './vehicles.util'; import buildings from '../src/world/buildings/index'; import { MASK } from '../src/core/mapdata'; import { rng } from '../src/core/rng'; import type { Vehicle } from '../src/core/types';
const median = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
async function crowd(active: boolean) {
  const G = await ground({ surface: null, extra: [buildings], at: [-62, -330] }), { t } = G, { g } = t, r = rng(11), vs: Vehicle[] = []; t.run(1); for (let n = 0; vs.length < 60 && n < 4000; n++) { const x = -62 + (r() - .5) * 460, z = -330 + (r() - .5) * 460, e = g.map.nearestEdge(x, z, MASK.street, 60); if (!e || vs.some(v => Math.hypot(v.pos.x - e.x, v.pos.z - e.z) < 9)) continue; vs.push(g.vehicles.spawn(g.vehicles.pick('traffic', r), { x: e.x, z: e.z }, e.heading, { role: active ? 'traffic' : 'parked' })); } expect(vs.length).toBe(60);
  const real = g.physics.step.bind(g.physics), sys = g.systems.get('vehicles')!, cost: number[] = []; let ms = 0; const wrap = (k: 'fixed' | 'postFixed' | 'update') => { const f = sys[k]!.bind(sys); (sys as any)[k] = (dt: number) => { const a = performance.now(); f(dt); ms += performance.now() - a; }; }; wrap('fixed'); wrap('postFixed'); wrap('update'); g.physics.step = () => { const a = performance.now(); real(); ms += performance.now() - a; };
  t.run(10, s => { cost.push(ms); ms = 0; if (active) for (const v of vs) { const k = Math.sin(s * .9 + v.id); press(v, { throttle: Math.abs(v.speed) < 11 ? .7 : 0, steer: k * .5, brake: k > .97 ? .6 : 0 }); } }); const w: number[] = []; for (let i = 120; i + 80 <= cost.length; i += 80) w.push(median(cost.slice(i, i + 80))); return w.sort((x, y) => x - y)[1]; // after warm-up, the second-best 1.3 s window: other test processes share these cores
}
describe('performance', () => {
  it('60 driving vehicles stay under 2 ms per step', async () => { const ms = await crowd(true); console.log(`60 driving: ${ms.toFixed(2)} ms per step`); expect(ms).toBeLessThan(2); }, 30000);
  it('60 parked vehicles cost next to nothing', async () => { const ms = await crowd(false); console.log(`60 parked: ${ms.toFixed(3)} ms per step`); expect(ms).toBeLessThan(.35); }, 30000);
});
