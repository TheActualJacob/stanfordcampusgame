/**
 * Nobody can hurt an animal. Cars that pass through everything are aimed straight at them, from every side, at every speed, and keep steering
 * after them. No car may ever overlap an animal, not even for one frame.
 */
import { beforeAll, describe, expect, it } from 'vitest'; import * as THREE from 'three'; import { headless, type Headless } from './harness';
import ground from '../src/world/ground/index'; import vegetation from '../src/world/vegetation/index'; import wildlife from '../src/wildlife/index'; import characters from '../src/characters/index';
const AT: [number, number] = [-62, -330]; let h: Headless; const rnd = (() => { let s = 7; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296; })();
type Fake = { pos: THREE.Vector3; vel: THREE.Vector3; heading: number; spec: { size: [number, number, number]; cls: string }; controls: { horn: boolean }; siren: boolean };
beforeAll(async () => { h = await headless([ground, vegetation, wildlife, characters], { at: [...AT, 1.57] }); h.g.env.setTod(9); h.g.camera.position.set(AT[0], h.g.map.height(...AT) + 2, AT[1]); h.run(4); await h.flush(); h.run(8); }, 120000);
/** Overlap of a car and a point, in metres; below zero = clear of each other. Asked for chest, middle and rump. */
const overlap = (v: Fake, p: { x: number; y: number; z: number }) => { const dx = p.x - v.pos.x, dz = p.z - v.pos.z, c = Math.cos(v.heading), s = Math.sin(v.heading), a = Math.abs(dx * c + dz * s) - v.spec.size[0] / 2, b = Math.abs(-dx * s + dz * c) - v.spec.size[2] / 2, up = p.y - v.pos.y - v.spec.size[1]; return -Math.max(a, b, up); };
/** A trunk in the way stops the car, as it does in the game. */
const blocked = (v: Fake) => { const w = h.g.physics.world, R = h.g.physics.R; let hit = false; w.intersectionsWithShape({ x: v.pos.x, y: v.pos.y + .7, z: v.pos.z }, { x: 0, y: Math.sin(-v.heading / 2), z: 0, w: Math.cos(-v.heading / 2) }, new R.Cuboid(v.spec.size[0] / 2, .4, v.spec.size[2] / 2), c => { if (h.g.physics.tagOf(c)?.name === 'tree') hit = true; return !hit; }); return hit; };
/** Aims `runs` cars at animals that `pick` returns. Fills `worst` with the largest overlap seen for each kind and state. */
function hunt(runs: number, pick: () => any[], worst: Record<string, number>, tried: Record<string, number>) {
  const { g } = h, pop = (globalThis as any).__wild.pop as { all: any[] }; let done = 0;
  for (let k = 0; k < runs; k++) {
    const live = pick(); if (!live.length) { h.run(3); continue; } const c = live[Math.floor(rnd() * live.length)], sp = [4, 8, 14, 20, 28, 38][k % 6], a = rnd() * 6.283, size = ([[4.6, 1.5, 1.8], [1.8, 1.7, .6], [12, 3.2, 2.5]] as [number, number, number][])[k % 3], d0 = Math.max(16, sp * (1.2 + rnd())), chase = k % 2 === 0; tried[c.sp.id] = (tried[c.sp.id] ?? 0) + 1;
    const v: Fake = { pos: new THREE.Vector3(c.S.x + Math.cos(a) * d0, 0, c.S.z + Math.sin(a) * d0), vel: new THREE.Vector3(), heading: a + Math.PI, spec: { size, cls: size[2] < 1 ? 'bicycle' : 'sedan' }, controls: { horn: false }, siren: false }; v.pos.y = g.map.height(v.pos.x, v.pos.z); g.vehicles.all.add(v as any); done++;
    h.run((d0 * 2.2) / sp, t => {
      if (chase && Math.hypot(c.S.x - v.pos.x, c.S.z - v.pos.z) > size[0] * .7) { const e = Math.atan2(c.S.z - v.pos.z, c.S.x - v.pos.x) - v.heading, q = Math.atan2(Math.sin(e), Math.cos(e)); v.heading += Math.max(-1.2 / 60, Math.min(1.2 / 60, q)); } v.vel.set(Math.cos(v.heading) * sp, 0, Math.sin(v.heading) * sp); v.pos.addScaledVector(v.vel, 1 / 60); v.pos.y = g.map.height(v.pos.x, v.pos.z); if (blocked(v)) return true; if (t < .02) return; /* it was just put there */
      for (const o of pop.all) { if (Math.abs(o.S.x - v.pos.x) > 14 || Math.abs(o.S.z - v.pos.z) > 14) continue; const L = o.sp.size[1] * .85, q = Math.max(overlap(v, o.S), overlap(v, { x: o.S.x + o.S.fx * L, y: o.S.y, z: o.S.z + o.S.fz * L }), overlap(v, { x: o.S.x - o.S.fx * L, y: o.S.y, z: o.S.z - o.S.fz * L })), key = `${o.sp.id} ${o.state}`; if (q > (worst[key] ?? -9)) worst[key] = q; }
    });
    g.vehicles.all.delete(v as any); h.run(.6);
  } return done;
}
const say = (...a: unknown[]) => { if (process.env.SHOW) process.stderr.write(a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') + '\n'); };
const show = (o: Record<string, number>) => Object.entries(o).map(([k, x]) => `${k} ${x.toFixed(2)}`).join(', ');
describe('cars and animals', () => {
  it('never touch on the lawns, whatever the driver tries', () => {
    const pop = (globalThis as any).__wild.pop as { all: any[] }, worst: Record<string, number> = {}, tried: Record<string, number> = {}, n = hunt(110, () => pop.all.filter(c => Math.hypot(c.S.x - AT[0], c.S.z - AT[1]) < 90 && c.S.y - h.g.map.height(c.S.x, c.S.z) < 1.2), worst, tried);
    say(n, 'runs', tried, '\nlargest overlap, m (below zero = clear):', show(worst)); expect(h.errors).toEqual([]); expect(n).toBeGreaterThan(60); for (const [k, x] of Object.entries(worst)) expect(x, k).toBeLessThan(0);
  }, 240000);
  it('never touch in the hills, at the lake or in town either', () => {
    const { g } = h, pop = (globalThis as any).__wild.pop as { all: any[]; far: any[]; residents(): Iterable<any> }, worst: Record<string, number> = {}, tried: Record<string, number> = {}; g.env.setTod(8.2);
    const go = (x: number, z: number) => { g.focus.set(x, g.map.height(x, z), z); g.camera.position.set(x, g.map.height(x, z) + 2, z); h.run(4); }, missing: string[] = [];
    for (const k of ['deer', 'turkey', 'cow', 'coyote', 'mallard', 'hare', 'egret', 'burrowowl', 'lizard', 'pigeon', 'gull']) {
      let q = pop.far.find(r => r.sp.id === k); if (k === 'lizard') g.env.setTod(13); for (const [x, z] of k === 'egret' ? [[-576, 560], [-700, 420]] : k === 'pigeon' || k === 'gull' || k === 'lizard' ? [[20, 300], [470, -1735], [600, 300]] : [[-900, 1600], [-1500, 1500], [100, 1700], [-1900, 1000]]) { if (q) break; go(x, z); h.run(6); q = [...pop.residents()].find(r => r.sp.id === k); }
      if (!q) { missing.push(k); continue; } go(q.x + 12, q.z); hunt(9, () => pop.all.filter(c => (c.sp.id === k || (k === 'mallard' && c.sp.id === 'hen')) && c.S.y - g.map.height(c.S.x, c.S.z) < 1.5), worst, tried);
    }
    say(tried, 'nowhere found:', missing, '\nlargest overlap, m (below zero = clear):', show(worst)); expect(h.errors).toEqual([]); expect(Object.keys(tried).length).toBeGreaterThan(7); for (const [k, x] of Object.entries(worst)) expect(x, k).toBeLessThan(0);
  }, 240000);
  it('never touch dogs, on a lead or lost', () => {
    const { g } = h, W = (globalThis as any).__wild, worst: Record<string, number> = {}, tried: Record<string, number> = {}, [x, z] = AT; g.env.setTod(9); const go = (dx: number) => { g.focus.set(x + dx, g.map.height(x + dx, z), z); g.camera.position.set(x + dx, g.map.height(x + dx, z) + 2, z); h.run(4); }; go(60); /* a dog never appears beside the player */ W.walkers.share = 1;
    const peds = [0, 1, 2, 3, 4].map(i => g.characters.spawn({ kind: 'ped', pos: { x: x + 6 + i * 3, z: z + (i % 2) * 5 } })), lost = [g.wildlife!.lostDog({ x: x - 8, z, breed: 'corgi' }), g.wildlife!.lostDog({ x: x - 4, z: z + 9, breed: 'retriever' })]; h.run(3); expect(W.walkers.dogs.size).toBeGreaterThan(2); go(0);
    const n = hunt(48, () => { for (const [i, p] of peds.entries()) p.move(Math.cos(i + g.time.now * .2) * 1.2, Math.sin(i + g.time.now * .2) * 1.2); return W.pop.all.filter((c: any) => c.sp.postures === 'DOG'); }, worst, tried);
    say(n, 'runs', tried, '\nlargest overlap, m (below zero = clear):', show(worst)); W.walkers.share = .11; for (const d of lost) d.remove(); expect(h.errors).toEqual([]); expect(n).toBeGreaterThan(30); for (const [k, q] of Object.entries(worst)) expect(q, k).toBeLessThan(0);
  }, 240000);
  it('never touch owls at dusk', () => {
    const { g } = h, W = (globalThis as any).__wild, worst: Record<string, number> = {}, tried: Record<string, number> = {}; g.env.setTod(20.2); const go = (x: number, z: number) => { g.focus.set(x, g.map.height(x, z), z); g.camera.position.set(x, g.map.height(x, z) + 2, z); h.run(4); };
    for (const k of ['burrowowl', 'barnowl']) { let q: any; for (const [x, z] of [[-900, 1600], [-1500, 1500], [100, 1700], [-1900, 1000], [-1300, 1900], [-600, 1900], [-900, 1200]]) { q = [...W.pop.residents()].find((r: any) => r.sp.id === k); if (q) break; go(x, z); h.run(6); } if (!q) continue; for (let visit = 0; visit < 8 && (tried[k] ?? 0) < 8; visit++) { /* one that was chased off stays away for a while: leave, and come back later */ if (visit) { go(q.x + 420, q.z); h.run(25); } go(q.x + 12, q.z); hunt(16, () => W.pop.all.filter((c: any) => c.sp.id === k && c.S.y - g.map.height(c.S.x, c.S.z) < 5), worst, tried); } }
    say(tried, '\nlargest overlap, m (below zero = clear):', show(worst)); expect(h.errors).toEqual([]); expect(tried.burrowowl ?? 0).toBeGreaterThan(4); expect(tried.barnowl ?? 0).toBeGreaterThan(4); for (const [k, q] of Object.entries(worst)) expect(q, k).toBeLessThan(0);
  }, 240000);
});
