/** Every repeatable job, race and activity: finish it, fail it in every way it can fail, leave nothing behind. */
import { describe, expect, it } from 'vitest'; import { bot, finish, leaks, rig, sabotage } from './gameplay.bot'; import { RACES } from '../src/gameplay/activities/races';
const save = () => ({ v: 1, cash: 500, seenIntro: true, done: Object.fromEntries(Array.from({ length: 14 }, (_, i) => ['s' + String(i + 1).padStart(2, '0'), { n: 1 }])) });
const open = async (id: string) => { const t = await rig({ save: save() }); t.ui.answer = (_p, o) => o.length - 1; t.tp(t.gp.engine.defs.get(id)!.at()); await t.play(0.6); t.g.missions.start(id); return t; };
export const JOBS = ['delivery', 'shuttle-p', 'shuttle-x', 'taxi', 'theft', 'fountains', 'fragile', 'foodtruck', 'tour'], PRANKS = ['p-ducks', 'p-notes', 'p-scarves', 'p-eyes', 'p-art', 'p-flock', 'p-gnome', 'p-balloons'], COURSES = RACES.map(r => r.id);
/** Split over files so they run in parallel processes: two physics worlds in one process may not overlap. */
export const activitySuite = (ids: string[], o: { /** some activities cannot be failed */ failable?: boolean } = {}) => describe.each(ids)('%s', id => {
  it('finishes, pays and cleans up', async () => { const t = await open(id), cash = t.g.economy.cash; expect(await finish(t), `${t.ui.big.slice(-2)} / ${t.ui.objective}`).toBe(true); expect(t.g.economy.cash).toBeGreaterThan(cash); expect(await leaks(t)).toEqual([]); expect(t.errors).toEqual([]); }, 60000);
  it('fails for every reason it can', async () => {
    const reasons = new Set<string>(), t = await open(id), n = t.log.missionEnd?.length ?? 0, b = bot(t); await t.play(900, () => { for (const q of t.gp.engine.run?.m.guards ?? []) reasons.add(q.reason); b(); return (t.log.missionEnd?.length ?? 0) > n; }); if (o.failable !== false) expect(reasons.size).toBeGreaterThan(0);
    for (const r of reasons) { const q = await open(id); expect(await sabotage(q, r), r).toBe(true); expect(q.log.missionEnd!.at(-1)!.passed, r).toBe(false); expect(q.ui.big.at(-1)).toContain(r); expect(await leaks(q), r).toEqual([]); expect(q.errors).toEqual([]); }
  }, 90000);
});
