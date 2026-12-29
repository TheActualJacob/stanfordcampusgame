/** Campus core: ids and places, geometry quality and budgets of the full build, and a player who really walks up the steps, through the arcades and round the courts. */
import fs from 'node:fs'; import * as THREE from 'three'; import { beforeAll, describe, expect, it } from 'vitest'; import { headless, loadMap, type Headless } from './harness'; import landmarks, { REPLACED } from '../src/world/landmarks/index'; import characters from '../src/characters/index'; import vehicles from '../src/vehicles/index'; import player from '../src/player/index'; import fx from '../src/fx/index'; import { groundOf, loc, wor } from '../src/world/landmarks/frame'; import { floorOf } from '../src/world/landmarks/quad';

describe('landmarks: data', () => {
  it('takes over real buildings and names its places', async () => {
    const t = await headless([landmarks]), ids = new Set(loadMap().buildings.map(b => b.id)); for (const id of REPLACED) { expect(ids.has(id), id).toBe(true); expect(t.g.landmarks.replaces.has(id)).toBe(true); }
    const names = t.g.landmarks.places.map(p => p.id); for (const id of ['quad', 'memchu', 'memcourt', 'hoover', 'green', 'gallery', 'oval']) expect(names).toContain(id); for (const p of t.g.landmarks.places) expect(Number.isFinite(p.x + p.z)).toBe(true); expect(t.errors).toEqual([]);
    expect(t.g.scene.getObjectByName('landmarks')).toBeUndefined(); // no visuals without a page
  });
  it('is the same every time', async () => { const a = await headless([landmarks], { params: 'landmarks=full' }), b = await headless([landmarks], { params: 'landmarks=full' }), sum = (t: Headless) => { let s = 0; t.g.scene.traverse(o => { const p = (o as THREE.Mesh).geometry?.getAttribute('position'); if (p) for (let i = 0; i < p.array.length; i += 97) s += p.array[i]; }); return s; }; expect(sum(a)).toBe(sum(b)); });
});
describe('landmarks: full build', () => {
  let t: Headless, root: THREE.Object3D; beforeAll(async () => { t = await headless([landmarks], { params: 'landmarks=full' }); root = t.g.scene.getObjectByName('landmarks')!; });
  it('has clean geometry', () => {
    let meshes = 0, calls = 0; root.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; meshes++; calls++; const p = m.geometry.getAttribute('position'), n = m.geometry.getAttribute('normal'), ix = m.geometry.index!; let bad = 0, short = 0; for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) bad++; for (let i = 0; i < n.count; i++) if (Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) > .08) short++; for (let i = 0; i < ix.count; i++) if (ix.getX(i) >= p.count) bad++; expect(bad, m.name).toBe(0); expect(short / n.count, m.name).toBeLessThan(.002); }); expect(meshes).toBeGreaterThan(20); expect(calls).toBeLessThan(40);
  });
  it('keeps the triangle budget wherever you stand', () => {
    const P = (u: number, v: number, h = 1.7) => { const [x, z] = wor(u, v); return [x, t.g.map.height(x, z) + h, z]; }, seen: Record<string, number> = {}, sys = t.g.systems.get('landmarks') as unknown as { update(dt: number): void; triangles(): number };
    for (const [name, p] of Object.entries({ oval: P(0, -330), beds: P(3, -284), front: P(0, -160), arcade: P(-60, -122), memcourt: P(0, -90), group: P(-14, -64), gate: P(0, -41), inner: P(0, 0), corner: P(105, -128), side: P(-100, -20), church: P(0, 30), hoover: P(255, -125), library: P(180, 0), air: P(0, -260, 70), high: P(100, -100, 200) })) { t.g.camera.position.set(p[0], p[1], p[2]); t.g.camera.updateMatrixWorld(true); sys.update(0); seen[name] = Math.round(sys.triangles()); }
    if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(seen, null, 1)); for (const [k, n] of Object.entries(seen)) expect(n, k).toBeLessThan(350000);
  });
  it('puts the tops where they belong', () => { let top = 0; root.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return; const p = m.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i)); }); const [x, z] = wor(276, -89), h = top - t.g.map.height(x, z); expect(h).toBeGreaterThan(85); expect(h).toBeLessThan(90); });
});
describe('landmarks: on foot', () => {
  let t: Headless, F = 0; beforeAll(async () => { t = await headless([fx, vehicles, characters, player, landmarks], { at: [...wor(0, -135), 1.8] as [number, number, number] }); t.run(.4); F = floorOf(groundOf(t.g.map)); });
  const at = () => loc(t.g.player.char.pos.x, t.g.player.char.pos.z), y = () => t.g.player.char.pos.y;
  const walk = (path: [number, number][], limit = 40) => { for (const [u, v] of path) { const [x, z] = wor(u, v); let d = 9; t.input.moveX = 0; t.input.moveY = 1; t.run(limit, () => { const p = t.g.player.char.pos; d = Math.hypot(x - p.x, z - p.z); t.g.player.camera.yaw = Math.atan2(z - p.z, x - p.x); return d < .7; }); t.input.moveY = 0; if (d >= .7) return `stuck at ${at().map(n => n.toFixed(1))} on the way to ${u},${v}`; } return 'ok'; };
  const go = async (u: number, v: number) => { const [x, z] = wor(u, v); await t.g.player.teleport(x, z, 0); t.run(.4); };
  it('goes from Memorial Court through the gate to the church doors', async () => { await go(0, -100); expect(walk([[0, -60], [0, -40], [0, -20], [0, 20], [0, 33]])).toBe('ok'); expect(y()).toBeGreaterThan(F - .6); });
  it('steps up into the front arcade and walks along it', async () => { await go(-60, -133); expect(walk([[-60, -129.5], [-60, -122.3]])).toBe('ok'); expect(Math.abs(y() - F)).toBeLessThan(.35); });
  it('is stopped by walls', async () => { await go(0, -100); expect(walk([[60, -100]], 14)).toContain('stuck'); });
  it('climbs the tower steps, the library steps and the gallery steps', async () => { await go(276, -121); const a = y(); expect(walk([[276, -113.2]])).toBe('ok'); expect(y() - a).toBeGreaterThan(.2); await go(194, 0); expect(walk([[202.6, 0]])).toBe('ok'); await go(188.5, -133); const b = y(); expect(walk([[188.5, -127.2]])).toBe('ok'); expect(y() - b).toBeGreaterThan(.1); });
});
