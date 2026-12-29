/** Deliveries go to people: somebody waits at the door, waves, catches the bag and goes home. */
import { describe, expect, it } from 'vitest'; import { bot, leaks, rig, type Rig } from './gameplay.bot'; import { pointInRing } from '../src/core/mapdata'; import { dist } from '../src/gameplay/places';
const run = async (id: string, done: any, names: RegExp, limit = 400) => {
  const t = await rig({ save: { v: 1, cash: 200, seenIntro: true, done } }), b = bot(t), seen = new Map<string, { near: number; acts: Set<string>; bag: boolean; at: { x: number; z: number }; street: boolean }>(); t.tp(t.gp.engine.defs.get(id)!.at()); await t.play(0.5); t.g.missions.start(id);
  await t.play(limit, () => { for (const [k, c] of t.gp.engine.run?.m.people ?? []) { if (!k.startsWith('door:') || !names.test(c.name)) continue; let s = seen.get(k); if (!s) seen.set(k, (s = { near: 1e9, acts: new Set(), bag: false, at: { x: c.pos.x, z: c.pos.z }, street: !!t.g.map.onEdge(c.pos.x, c.pos.z, undefined, 0.2) })); s.near = Math.min(s.near, dist(c.pos, t.g.player.pos)); if (c.action) s.acts.add(c.action); if (c.bone('handR').children.length) s.bag = true; } b(); return !!t.log.missionEnd?.length; });
  return { t, seen };
};
const all = async (t: Rig) => { expect(await leaks(t)).toEqual([]); expect(t.errors).toEqual([]); };
describe('customers', () => {
  it('the first three deliveries reach three people, one of them in the fountain', async () => {
    const { t, seen } = await run('s01', {}, /Law|fountain|guide/); expect(t.log.missionEnd![0].passed).toBe(true); expect(seen.size).toBe(3); for (const [k, s] of seen) { expect(s.street, k).toBe(false); expect(s.bag, k + ' has the bag').toBe(true); expect(s.near, k).toBeLessThan(9); }
    const w = [...seen].find(([k]) => k.includes('fountain'))![1]; expect(t.g.map.areas.some(a => a.kind === 'fountain' && pointInRing(a.rings[0], w.at.x, w.at.z))).toBe(true); expect([...seen.values()].some(s => s.acts.has('wave'))).toBe(true); await all(t);
  }, 60000);
  it('a shift has somebody at every door, and nobody is left standing', async () => { const { t, seen } = await run('delivery', { s01: { n: 1 } }, /./, 620); expect(seen.size).toBeGreaterThan(3); expect([...seen.values()].filter(s => s.bag).length).toBeGreaterThan(2); await t.play(3); for (const c of t.g.characters.all) expect(c.action === 'wave' && !!c.name && dist(c.pos, t.g.player.pos) < 5, c.name).toBe(false); await all(t); }, 90000);
});
