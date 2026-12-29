/** The far west: the long hole, first light, the night at the Dish and the dirt race. */
import { describe, expect, it } from 'vitest'; import { bot, leaks, rig, type Rig } from './gameplay.bot'; import { fakeGolf } from './gameplay.golf'; import { DAWN, LONG, NIGHT } from '../src/gameplay/activities/west'; import { RACES, courseFor } from '../src/gameplay/activities/races'; import { dist } from '../src/gameplay/places'; import { MASK } from '../src/core/mapdata'; import wildlife from '../src/wildlife/index';
const DONE = Object.fromEntries(['s01', 's02', 's03', 's04', 's05'].map(k => [k, { n: 1 }])), open = async (systems: any[] = [], tod = 12) => { const t = await rig({ save: { v: 1, cash: 100, seenIntro: true, done: DONE }, systems }); t.g.env.setTod(tod); return t; };
const go = async (t: Rig, id: string) => { const d = t.gp.engine.defs.get(id)!; expect(t.gp.engine.unlocked(d), id).toBe(true); t.tp(d.at()); await t.play(0.8); t.g.missions.start(id); }, ended = (t: Rig) => !!t.log.missionEnd?.length;

describe('the long hole', () => {
  const play = async (reach: number) => { const t = await open(), f = fakeGolf(t, reach, 16); await go(t, 'longhole'); const b = bot(t); await t.play(500, () => { b(); f.tick(); return ended(t); }); return t; };
  it('starts by the lake and ends at the golf shop, on free ground', async () => { const t = await open(), P = t.gp.kit.places; expect(dist(LONG.tee, LONG.basket)).toBeGreaterThan(300); expect(dist(LONG.basket, P.foot('golf'))).toBeLessThan(80); for (const q of [LONG.tee, LONG.basket]) expect(P.open(q.x, q.z, 3)).toBe(true); });
  it('a good arm is there before Dev, and he pays', async () => { const t = await play(90); expect(t.log.missionEnd![0].passed).toBe(true); expect(t.ui.big.at(-1)).toContain('There first'); expect(t.gp.kit.state.d.done.longhole.medal).toBe(3); expect(await leaks(t)).toEqual([]); }, 60000);
  it('a weak one finds him waiting with a sandwich', async () => { const t = await play(24); expect(t.log.missionEnd![0].passed).toBe(true); expect(t.ui.notes.join()).toMatch(/sandwich/); expect(t.gp.kit.state.d.done.longhole.medal).toBeLessThan(2); expect((t.gp.regulars as any).busy.size).toBe(0); }, 60000);
});
describe('first light', () => {
  it('is there from five to eight, by the lake', async () => { const t = await open([wildlife], 6), d = t.gp.engine.defs.get('dawn')!; expect(d.when!()).toBe(true); expect(dist(d.at(), DAWN.hide)).toBeLessThan(20); for (const h of [9, 12, 23]) { t.g.env.setTod(h); expect(d.when!(), `${h}`).toBe(false); } });
  it('asks only for birds that are there, and a sunrise ends it', async () => {
    const t = await open([wildlife], 6); await go(t, 'dawn'); const b = bot(t), W = t.g.wildlife!, asked: string[] = []; let scene = 0;
    await t.play(400, () => { b(); const o = t.ui.objective ?? '', k = /^Find: (.*)$/.exec(o)?.[1]; if (k && asked.at(-1) !== k) { asked.push(k); expect(W.near(DAWN.hide, 210).some(s => s.name.toLowerCase() === k), k).toBe(true); } if (t.gp.engine.run?.m.inScene && /sit down/.test(o)) scene++; return ended(t); });
    expect(asked.length).toBeGreaterThan(0); expect(scene).toBeGreaterThan(5); expect(t.log.missionEnd![0].passed).toBe(true); expect(t.g.economy.stat('dawns')).toBe(1); expect(await leaks(t)).toEqual([]);
  }, 60000);
});
describe('a night at the Dish', () => {
  it('waits under the real dish, after dark only', async () => { const t = await open([], 22), d = t.gp.engine.defs.get('dishnight')!; expect(d.when!()).toBe(true); expect(dist(d.at(), { x: -890, z: 2116 })).toBeLessThan(60); expect(t.g.map.findPath(t.gp.kit.places.foot('hq'), NIGHT.at, MASK.all, { oneway: false })).toBeTruthy(); t.g.env.setTod(15); expect(d.when!()).toBe(false); });
  it('three voices, found by turning, then nothing, then home', async () => {
    const t = await open([], 22), found: number[] = []; await go(t, 'dishnight'); const b = bot(t); await t.play(300, () => { const h = t.gp.engine.run?.m.hint as any; if (h?.kind === 'listen') { if (!found.includes(h.yaw)) found.push(h.yaw); const cam = t.g.player.camera, d = Math.atan2(Math.sin(h.yaw - cam.yaw), Math.cos(h.yaw - cam.yaw)); cam.yaw += Math.sign(d) * Math.min(Math.abs(d), 0.04); } b(); return ended(t); });
    expect(found.length).toBe(3); expect(t.log.missionEnd![0].passed).toBe(true); expect(t.ui.said.join()).toMatch(/still/); expect(t.g.economy.stat('nights')).toBe(1); expect(dist(t.g.player.pos, t.gp.kit.places.foot('lagunita'))).toBeLessThan(6); expect(await leaks(t)).toEqual([]);
  }, 60000);
});
describe('the dirt race', () => {
  it('goes round the lake, mostly on dirt, never through the water', async () => { const t = await open(), c = courseFor(t.gp.kit, RACES.find(r => r.id === 'r-dust')!)!, m = t.g.map; let dirt = 0; for (let s = 0; s < c.len; s += 5) { const q = c.line.at(s), e = m.nearestEdge(q.x, q.z, MASK.all); if (/dirt|gravel|unpaved/.test(String(e?.edge.surface))) dirt += 5; } expect(c.len).toBeGreaterThan(1200); expect(dirt / c.len).toBeGreaterThan(0.5); });
  it('rivals follow the track, not the streets', async () => { const t = await open(); await go(t, 'r-dust'); const b = bot(t, { until: () => !!t.ui.objective?.match(/Win the race/) }), c = courseFor(t.gp.kit, RACES.find(r => r.id === 'r-dust')!)!; await t.play(60, () => { b(); return /Win the race/.test(t.ui.objective ?? ''); }); let far = 0, best = 0; await t.play(60, () => { for (let i = 0; i < 3; i++) { const v = (t.gp.engine.run?.m as any)?.cars.get('rival' + i); if (v) { const q = c.line.project(v.pos.x, v.pos.z); far = Math.max(far, q.dist); best = Math.max(best, q.s); } } }); expect(far).toBeLessThan(16); expect(best).toBeGreaterThan(280); t.g.missions.abort(); }, 60000);
});
