/**
 * Nobody can hurt an animal. Cars that pass through everything are aimed straight at them, from every side, at every speed, and keep steering
 * after them. No car may ever overlap an animal, not even for one frame.
 */
import { beforeAll, describe, expect, it } from 'vitest'; import * as THREE from 'three'; import { headless, type Headless } from './harness';
import ground from '../src/world/ground/index'; import vegetation from '../src/world/vegetation/index'; import wildlife from '../src/wildlife/index'; import characters from '../src/characters/index';
const AT: [number, number] = [-62, -330]; let h: Headless; const rnd = (() => { let s = 7; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296; })();
type Fake = { pos: THREE.Vector3; vel: THREE.Vector3; heading: number; spec: { size: [number, number, number]; cls: string }; controls: { horn: boolean }; siren: boolean };
beforeAll(async () => { h = await headless([ground, vegetation, wildlife, characters], { at: [...AT, 1.57] }); h.g.env.setTod(9); h.g.camera.position.set(AT[0], h.g.map.height(...AT) + 2, AT[1]); h.run(4); await h.flush(); h.run(8); }, 120000);
/** Overlap of a car and an animal, in metres; below zero = clear of each other. */
const overlap = (v: Fake, p: { x: number; y: number; z: number }) => { const dx = p.x - v.pos.x, dz = p.z - v.pos.z, c = Math.cos(v.heading), s = Math.sin(v.heading), a = Math.abs(dx * c + dz * s) - v.spec.size[0] / 2, b = Math.abs(-dx * s + dz * c) - v.spec.size[2] / 2, up = p.y - v.pos.y - v.spec.size[1]; return -Math.max(a, b, up); };
/** A trunk in the way stops the car, as it does in the game. */
const blocked = (v: Fake) => { const w = h.g.physics.world, R = h.g.physics.R; let hit = false; w.intersectionsWithShape({ x: v.pos.x, y: v.pos.y + .7, z: v.pos.z }, { x: 0, y: Math.sin(-v.heading / 2), z: 0, w: Math.cos(-v.heading / 2) }, new R.Cuboid(v.spec.size[0] / 2, .4, v.spec.size[2] / 2), c => { if (h.g.physics.tagOf(c)?.name === 'tree') hit = true; return !hit; }); return hit; };
describe('cars and animals', () => {
  it('never touch, whatever the driver tries', () => {
    const { g } = h, pop = (globalThis as any).__wild.pop as { all: any[] }, worst: Record<string, number> = {}, tried: Record<string, number> = {}; let runs = 0;
    for (let k = 0; k < 110; k++) {
      const live = pop.all.filter(c => Math.hypot(c.S.x - AT[0], c.S.z - AT[1]) < 90 && c.S.y - g.map.height(c.S.x, c.S.z) < 1.2); if (!live.length) { h.run(3); continue; } const c = live[Math.floor(rnd() * live.length)], sp = [4, 8, 14, 20, 28, 38][k % 6], a = rnd() * 6.283, size = ([[4.6, 1.5, 1.8], [1.8, 1.7, .6], [12, 3.2, 2.5]] as [number, number, number][])[k % 3], d0 = Math.max(16, sp * (1.2 + rnd())), chase = k % 2 === 0; tried[c.sp.id] = (tried[c.sp.id] ?? 0) + 1;
      const v: Fake = { pos: new THREE.Vector3(c.S.x + Math.cos(a) * d0, 0, c.S.z + Math.sin(a) * d0), vel: new THREE.Vector3(), heading: a + Math.PI, spec: { size, cls: size[2] < 1 ? 'bicycle' : 'sedan' }, controls: { horn: false }, siren: false }; v.pos.y = g.map.height(v.pos.x, v.pos.z); g.vehicles.all.add(v as any); runs++;
      h.run((d0 * 2.2) / sp, t => { if (chase && Math.hypot(c.S.x - v.pos.x, c.S.z - v.pos.z) > size[0] * .7) { const e = Math.atan2(c.S.z - v.pos.z, c.S.x - v.pos.x) - v.heading, q = Math.atan2(Math.sin(e), Math.cos(e)); v.heading += Math.max(-1.2 / 60, Math.min(1.2 / 60, q)); } v.vel.set(Math.cos(v.heading) * sp, 0, Math.sin(v.heading) * sp); v.pos.addScaledVector(v.vel, 1 / 60); v.pos.y = g.map.height(v.pos.x, v.pos.z); if (blocked(v)) return true; if (t < .02) return; /* it was just put there */ for (const o of pop.all) { if (Math.abs(o.S.x - v.pos.x) > 14 || Math.abs(o.S.z - v.pos.z) > 14) continue; const q = overlap(v, o.S); if (q > (worst[`${o.sp.id} ${o.state}`] ?? -9)) worst[`${o.sp.id} ${o.state}`] = q; } });
      g.vehicles.all.delete(v as any); h.run(.6);
    }
    console.log(runs, 'runs at', tried, 'closest (m, below zero = clear)', Object.fromEntries(Object.entries(worst).map(([k, x]) => [k, +x.toFixed(2)]))); expect(h.errors).toEqual([]); expect(runs).toBeGreaterThan(60); for (const [k, x] of Object.entries(worst)) expect(x, k).toBeLessThan(0);
  }, 240000);
});
