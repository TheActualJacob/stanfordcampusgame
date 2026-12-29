/** Pranks, fountains and other harmless fun. */
import { describe, expect, it } from 'vitest'; import { activitySuite, PRANKS } from './gameplay.activities'; import { bot, finish, leaks, rig, type Rig } from './gameplay.bot'; import { dist } from '../src/gameplay/places'; import { playful } from '../src/gameplay/peace';
const ALL = Object.fromEntries(Array.from({ length: 14 }, (_, i) => ['s' + String(i + 1).padStart(2, '0'), { n: 1 }]));
const open = async (id: string | null, o: any = {}, feeds = new Map<string, () => any>()) => { const t = await rig({ save: { v: 1, cash: 500, seenIntro: true, done: ALL, ...o }, before: g => { g.ui.feed = ((k: string, f: () => any) => { feeds.set(k, f); return () => { feeds.delete(k); }; }) as any; } }); if (id) { t.tp(t.gp.engine.defs.get(id)!.at()); await t.play(0.6); t.g.missions.start(id); } return Object.assign(t, { feeds }); };
activitySuite(PRANKS, { failable: false });
describe('pranks', () => {
  it('tidying pays more, is remembered, and people like it', async () => {
    const t = await open('p-eyes'), cash = t.g.economy.cash, good = t.g.economy.goodwill!; expect(await finish(t)).toBe(true); const clean = t.g.economy.cash - cash; expect(t.gp.kit.state.found('tidied')).toEqual(['p-eyes']); expect(t.g.economy.goodwill!).toBeGreaterThan(good); const row = t.feeds.get('pranks')!().items.find((q: any) => q.id === 'p-eyes'); expect(row).toMatchObject({ done: true, tidied: true });
    const u = await open('p-eyes'), b = bot(u), before = u.g.economy.cash, liked = u.g.economy.goodwill!; await u.play(400, () => { if (!/Tidy up/.test(u.ui.objective ?? '')) b(); return !!u.log.missionEnd?.length; }); expect(u.log.missionEnd![0].passed).toBe(true); expect(u.g.economy.cash - before).toBeLessThan(clean); expect(u.g.economy.goodwill!).toBeLessThan(liked); expect(u.feeds.get('pranks')!().items.find((q: any) => q.id === 'p-eyes')).toMatchObject({ done: true, tidied: false }); expect(await leaks(u)).toEqual([]);
  }, 40000);
  it('are never next to a place that should be left alone, and stay hidden until they open', async () => { const t = await open(null, { done: {} }); expect(t.feeds.get('pranks')!()).toBeNull(); for (const id of PRANKS) { const d = t.gp.engine.defs.get(id)!; expect(playful(t.g.map, d.at(), 20), id).toBe(true); expect(t.gp.engine.unlocked(d)).toBe(false); } });
});
describe('fountain hopping', () => {
  it('needs the right order', async () => {
    const t: Rig = await open('fountains'), H = () => (t.gp.engine.run!.m.hint as any).target; await t.play(0.5); const first = H(), other = t.gp.finds.fountains.find(f => dist(f.at, first) > 150 && Math.abs(f.at.x) < 700)!; t.tp(other.at); await t.play(0.5); expect(dist(H(), first)).toBe(0); expect(t.ui.notes.some(n => /not this one yet/.test(n))).toBe(true); t.tp(first); await t.play(0.5); expect(dist(H(), first)).toBeGreaterThan(20);
  });
});
