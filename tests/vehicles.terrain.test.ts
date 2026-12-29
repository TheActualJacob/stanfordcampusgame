/** Terrain traps: hairline gaps between the cells of the heightfield, tiny slopes, hard landings on cell seams, walls met at any angle. */
import { describe, expect, it } from 'vitest'; import * as THREE from 'three'; import { loadMap } from './harness'; import { ground, hold, press, upright, PAD, type Ground } from './vehicles.util'; import { WORLD } from '../src/core/mapdata'; import { hullPoints, lyingPoints } from '../src/vehicles/body'; import type { Vehicle } from '../src/core/types';
const TWO = ['bicycle', 'ebike', 'scooter', 'skateboard', 'motorcycle'], yard = () => ground({ at: [PAD.x, PAD.z] });
/** Offset of the heightfield collider from round coordinates (`core/physics.ts`): a grid line of the collider passes through PAD.x + GAP.x and PAD.z + GAP.z. */ const GAP = { x: 4.3e-4, z: 7.1e-4 };
/** Height of the origin above the terrain. */ const above = (G: Ground, v: Vehicle) => v.pos.y - G.t.g.map.height(v.pos.x, v.pos.z);
/** Turn the levelled ground around PAD into a plane with these grades. */
function tilt(gx: number, gz: number) { const m = loadMap(), n = WORLD.n, y = m.height(PAD.x, PAD.z), i0 = (PAD.x - WORLD.x0) / WORLD.cell, j0 = (PAD.z - WORLD.z0) / WORLD.cell; for (let j = j0 - 40; j <= j0 + 40; j++) for (let i = i0 - 40; i <= i0 + 40; i++) m.heights[j * n + i] = y + (gx * (i - i0) + gz * (j - j0)) * WORLD.cell; }
/** Ride a straight line for `sec`; returns the worst upright value and the largest distance from the terrain surface. */
function ride(G: Ground, id: string, x: number, z: number, h: number, speed: number, sec: number) { const { t } = G, v = G.spawn(id, x, z, h); t.g.focus.copy(v.pos); t.run(.1); v.body.setLinvel({ x: speed * Math.cos(h), y: 0, z: speed * Math.sin(h) }, true); let up = 1, off = 0; t.run(sec, () => { t.g.focus.copy(v.pos); press(v, { throttle: v.speed < speed ? .4 : 0 }); hold(v, x, z, h); up = Math.min(up, upright(v)); off = Math.max(off, Math.abs(above(G, v))); }); const fell = !!v.fallen; t.g.vehicles.remove(v); return { up, off, fell }; }
describe('vehicles on the terrain grid', () => {
  it('two-wheelers ride along the grid lines, beside them and across them without falling through', async () => {
    const G = await yard(); for (const id of TWO) for (const speed of [3.5, 7]) for (const h of [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI / 4, .003, 1.1]) for (const e of [0, 5e-5, -5e-5]) { const r = ride(G, id, PAD.x + GAP.x + e, PAD.z + GAP.z + e, h, speed, 2.5), tell = `${id} at ${speed} m/s, heading ${h.toFixed(3)}, ${e} m beside the line`; expect(r.fell, tell).toBe(false); expect(r.up, tell).toBeGreaterThan(.98); expect(r.off, tell).toBeLessThan(.06); }
  }, 60000);
  it('everything parked on a grid line stays where it is when something wakes it', async () => {
    const G = await yard(), { t } = G, all = Object.keys(t.g.vehicles.specs).flatMap((id, k) => [0, Math.PI / 2, .7].map((h, i) => G.spawn(id, PAD.x + GAP.x + k * 12, PAD.z + GAP.z + i * 12, h, 'parked'))); t.g.focus.set(PAD.x + 100, all[0].pos.y, PAD.z); const at = all.map(v => v.pos.clone()); t.run(.1); for (let k = 0; k < 4; k++) { for (const v of all) (v as any).wake(); t.run(1); } all.forEach((v, i) => { expect(upright(v), v.spec.id).toBeGreaterThan(.98); expect(v.pos.distanceTo(at[i]), v.spec.id).toBeLessThan(.05); });
  });
  it('two-wheelers stay up on slopes from a hair to one in ten, in every direction', async () => {
    await yard(); try { for (const [gx, gz] of [[.0005, 0], [0, -.002], [.01, .01], [-.03, .02], [.1, 0]]) { tilt(gx, gz); const G = await yard(); for (const id of TWO) for (let k = 0; k < 8; k++) { const h = k * Math.PI / 4 + (k & 1 ? .02 : 0), r = ride(G, id, PAD.x + GAP.x, PAD.z + GAP.z, h, 5, 2), tell = `${id}, grade ${gx}/${gz}, heading ${h.toFixed(2)}`; expect(r.fell, tell).toBe(false); expect(r.up, tell).toBeGreaterThan(.98); expect(r.off, tell).toBeLessThan(.12); } } } finally { tilt(0, 0); }
  }, 60000);
  it('two-wheelers get up a steep grassy bank from a standstill, slowly', async () => {
    await yard(); try { tilt(.25, 0); const G = await ground({ at: [PAD.x, PAD.z], surface: 'grass' }), { t } = G; for (const id of TWO) { const v = G.spawn(id, PAD.x - 60, PAD.z + 1.3, 0); t.g.focus.copy(v.pos); t.run(.3); const x = v.pos.x; t.run(8, () => { t.g.focus.copy(v.pos); press(v, { throttle: 1 }); }); expect(v.pos.x - x, id).toBeGreaterThan(6); if (id !== 'motorcycle') expect(v.speed, id).toBeLessThan(5); } } finally { tilt(0, 0); }
  });
  it('hard landings end on the wheels, wherever they are and whatever the heading', async () => {
    const G = await yard(), { t } = G; for (const id of ['motorcycle', 'scooter', 'skateboard', 'sedan', 'sports', 'golfcart']) for (const drop of [2, 4]) for (const h of [0, .02, Math.PI / 4, Math.PI / 2, 2.3]) for (const o of id === 'skateboard' ? Array.from({ length: 24 }, (_, k) => k * .173) : [0, 1.3, 2.71]) {
      const v = G.spawn(id, PAD.x + 100 + o, PAD.z + o * .6, h), sp = v.spec.topSpeed * .45, tell = `${id} from ${drop} m, heading ${h.toFixed(2)}, offset ${o}`; v.driver = { kind: 'npc', vehicle: v, seat: 0, data: {}, pos: v.pos, vel: v.vel, hurt() {}, knock() {} } as any; t.g.focus.copy(v.pos); t.run(.1); v.body.setTranslation({ x: v.pos.x, y: v.pos.y + drop, z: v.pos.z }, true); v.body.setLinvel({ x: sp * Math.cos(h), y: 0, z: sp * Math.sin(h) }, true);
      t.run(Math.sqrt(2 * drop / 9.81) + 1.2, () => { press(v); }); expect(v.driver, tell).toBeTruthy(); expect(v.fallen ?? false, tell).toBe(false); expect(upright(v), tell).toBeGreaterThan(.95); expect(v.health, tell).toBeGreaterThan(.95); expect(v.speed / sp, tell).toBeGreaterThan(.7); v.driver = null; t.g.vehicles.remove(v);
    }
  }, 60000);
  it('no part of a two-wheeler ends up inside a wall or the ground, riding or fallen', async () => {
    const G = await yard(), { t } = G; t.run(.1); const X = PAD.x + 60, y = t.g.map.height(X, PAD.z), p = new THREE.Vector3(); t.g.physics.addTrimesh(new Float32Array([X, y - 3, PAD.z - 40, X, y - 3, PAD.z + 40, X, y + 6, PAD.z + 40, X, y + 6, PAD.z - 40]), new Uint32Array([0, 1, 2, 0, 2, 3]));
    for (const id of ['motorcycle', 'ebike', 'skateboard']) for (const dz of [0, .37]) for (const f of [.3, .8, 1.1]) for (const h of [0, .15, .6]) {
      const v = G.spawn(id, PAD.x + 30, PAD.z + dz, h) as any, sp = v.spec.topSpeed * f, tell = `${id} at ${sp.toFixed(0)} m/s, heading ${h}, offset ${dz}`; t.g.focus.copy(v.pos); t.run(.1); v.body.setLinvel({ x: sp * Math.cos(h), y: 0, z: sp * Math.sin(h) }, true); let into = -9; t.run(6, () => { press(v, { throttle: 1 }); into = Math.max(into, v.pos.x - X); }); expect(into, tell).toBeLessThan(.06);
      press(v); v.topple(); t.run(3); const pts = v.spec.size[1] < .3 ? lyingPoints(v.spec, v.rig) : [...hullPoints(v.spec, v.rig), ...lyingPoints(v.spec, v.rig)]; let deep = 0, past = 0; for (let i = 0; i < pts.length; i += 3) { p.set(pts[i], pts[i + 1], pts[i + 2]).applyQuaternion(v.quat).add(v.pos); past = Math.max(past, p.x - X); deep = Math.max(deep, t.g.map.height(p.x, p.z) - p.y); } expect(v.fallen, tell).toBe(true); expect(past, tell).toBeLessThan(.06); expect(deep, tell).toBeLessThan(.06); t.g.vehicles.remove(v);
    }
  }, 60000);
});
