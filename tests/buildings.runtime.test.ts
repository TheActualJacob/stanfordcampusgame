import { describe, expect, it } from 'vitest'; import * as THREE from 'three'; import { headless, loadMap } from './harness'; import buildings, { TUNING } from '../src/world/buildings/index'; import { Catalog } from '../src/world/buildings/catalog'; import type { SystemFactory } from '../src/core/types';
const root = (g: any) => g.scene.children.find((c: any) => c.name === 'buildings') as THREE.Group;
describe('streaming', () => {
  it('keeps the near set in budget and shows each chunk once', async () => {
    const t = await headless([buildings], { params: 'buildings=full', at: [700, -1900] }), { g } = t;
    for (const [x, z] of [[700, -1900], [1500, -1500], [-60, -330], [600, -760]]) { g.focus.set(x, g.map.height(x, z), z); t.run(1.2); const s = g.buildings!.stats(); console.info(x, z, JSON.stringify(s)); expect(s.near).toBeGreaterThan(0); expect(s.nearTris + s.midTris).toBeLessThanOrEqual(TUNING.budget); expect(s.drawCalls).toBeLessThanOrEqual(300);
      const seen = new Map<string, string>(); for (const m of root(g).children) { if (!m.visible || m.name === 'buildings-far') continue; const [, lod, key] = m.name.split('-'); expect(seen.get(key) ?? lod, 'chunk ' + key).toBe(lod); seen.set(key, lod); } }
    expect(t.errors).toEqual([]); const sys = g.systems.get('buildings')!; sys.dispose!(); expect(root(g)).toBeUndefined();
  }, 60000);
  it('skips landmark ids with their parts, also when the list grows later', async () => {
    const land: SystemFactory = g => ({ id: 'landmarks', init() { g.landmarks.replaces.add('w232805688'); } }), t = await headless([land, buildings], { at: [225, -90] }), { g } = t, hit = (x: number, z: number) => g.physics.raycast({ x, y: 400, z }, { x: 0, y: -1, z: 0 }, 500)!; t.run(.6); const h = g.map.buildingById.get('w232805688')!; expect(hit(h.cx, h.cz).point.y).toBeLessThan(h.hi + 1); expect(g.buildings!.doors('w232805688')).toEqual([]);
    const b = g.map.buildings.find(q => !q.part && !q.hasParts && q.use === 'campus' && Math.hypot(q.cx - 225, q.cz + 90) < 220 && g.map.buildingAt(q.cx, q.cz) === q)!; expect(hit(b.cx, b.cz).point.y).toBeGreaterThan(b.hi + 1); g.landmarks.replaces.add(b.id); t.run(.6); expect(hit(b.cx, b.cz).point.y).toBeLessThan(b.hi + 1); expect(t.errors).toEqual([]); });
});
describe('physics and doors', () => {
  it('stands on roofs, is stopped by walls, and frees colliders when leaving', async () => {
    const t = await headless([buildings], { at: [-62, -330] }), { g } = t, before = g.physics.world.colliders.len(); t.run(1); expect(g.buildings!.ready(-62, -330, 100)).toBe(true); expect(g.physics.world.colliders.len()).toBeGreaterThan(before + 3); let walls = 0; const list = new Catalog(loadMap()).chunks.flat().filter(b => b.use !== 'canopy' && b.use !== 'stadium' && Math.hypot(b.cx + 62, b.cz + 330) < 260 && b.area > 100);
    for (const b of list) { const d = g.buildings!.doors(b.id)[0]; if (!d) continue; const h = g.physics.raycast({ x: d.x + Math.cos(d.heading) * 6, y: d.y + 1.8, z: d.z + Math.sin(d.heading) * 6 }, { x: -Math.cos(d.heading), y: 0, z: -Math.sin(d.heading) }, 14); expect(h, b.id).not.toBeNull(); expect(h!.tag?.name).toBe('building'); walls++; } expect(walls).toBeGreaterThan(8);
    g.focus.set(-2000, 0, 2000); t.run(1); expect(g.buildings!.stats().solid).toBeLessThan(16); g.systems.get('buildings')!.dispose!(); expect(g.physics.world.colliders.len()).toBe(before); });
  it('gives nearly every real building a reachable main door', async () => {
    const t = await headless([buildings]), g = t.g, map = loadMap(), list = [...new Catalog(map).byId.values()].filter(b => !['canopy', 'stadium', 'garage', 'shed'].includes(b.use) && !b.part && b.area > 60).filter((_, i) => i % 7 === 0); let ok = 0, inside = 0; for (const b of list) { const d = g.buildings!.doors(b.id)[0]; if (d?.kind !== 'main') continue; ok++; const x = d.x + Math.cos(d.heading) * .8, z = d.z + Math.sin(d.heading) * .8, o = map.buildingAt(x, z); if (o && o.id !== b.id) inside++; expect(Math.abs(d.y - map.height(d.x, d.z)), b.id).toBeLessThan(2.5); } expect(ok / list.length).toBeGreaterThan(.98); expect(inside / ok).toBeLessThan(.02); });
});
