/** Shared suite, run once per act so the acts run in parallel: every mission start to finish by a bot, then failed in every way it can be failed. */
import { describe, expect, it } from 'vitest'; import { bot, finish, leaks, rig, sabotage } from './gameplay.bot';
export const STORY = ['s01', 's02', 's03', 's04', 's05', 's06', 's07', 's08', 's09', 's10', 's11', 's12', 's13', 's14'];
const save = (id: string, choices = {}) => ({ v: 1, cash: 500, seenIntro: true, done: Object.fromEntries(STORY.filter(x => x !== id).map(i => [i, { n: 1 }])), choices });
const open = async (id: string, answer: 0 | 1 = 0, choices = {}) => { const t = await rig({ save: save(id, choices) }); t.ui.answer = (_p, o) => (o.includes('Leave it') ? o.length - 1 : answer); const d = t.gp.engine.defs.get(id)!; t.tp(d.at()); await t.play(0.6); t.g.missions.start(id); return t; };
export const storySuite = (ids: string[]) => describe.each(ids)('%s', id => {
  it('passes both ways and cleans up', async () => { for (const a of [0, 1] as const) { const t = await open(id, a, { moss: a, termsheet: a }), cash = t.g.economy.cash; expect(await finish(t), `${t.ui.big.slice(-2)} / ${t.ui.objective}`).toBe(true); expect(t.g.economy.cash).toBeGreaterThan(cash); expect(t.gp.engine.done(id)).toBe(true); expect(await leaks(t)).toEqual([]); expect(t.errors).toEqual([]); if (!t.ui.asked.length) break; } }, 60000);
  it('fails every way it can, with the right reason, and cleans up', async () => {
    const reasons = new Set<string>(); for (const a of [0, 1] as const) { const t = await open(id, a, { termsheet: a }), n = t.log.missionEnd?.length ?? 0, b = bot(t); await t.play(900, () => { for (const q of t.gp.engine.run?.m.guards ?? []) reasons.add(`${a}|${q.reason}`); b(); return (t.log.missionEnd?.length ?? 0) > n; }); if (!t.ui.asked.length) for (const r of [...reasons]) if (r.startsWith('1')) reasons.delete(r); if (!t.ui.asked.length) break; }
    expect(reasons.size).toBeGreaterThan(0); const seen = new Set<string>(); for (const r of reasons) { const [a, reason] = [+r[0] as 0 | 1, r.slice(2)]; if (seen.has(reason)) continue; seen.add(reason); const t = await open(id, a, { termsheet: a }); expect(await sabotage(t, reason), reason).toBe(true); expect(t.log.missionEnd!.at(-1)!.passed, reason).toBe(false); expect(t.ui.big.at(-1)).toContain(reason); expect(await leaks(t), reason).toEqual([]); expect(t.errors).toEqual([]); }
  }, 120000);
  it('ends cleanly when cancelled or wiped out', async () => {
    for (const how of ['abort', 'wasted'] as const) { const t = await open(id); await t.play(how === 'abort' ? 0.4 : 2.5); if (how === 'abort') t.g.missions.abort(); else t.g.player.char.hurt(1000); await t.play(4); expect(t.gp.engine.run).toBe(null); expect(t.log.missionEnd!.at(-1)!.passed).toBe(false); expect(t.g.time.scale).toBe(1); expect(t.ui.faded).toBe(0); expect(t.g.player.char.health).toBe(100); expect(await leaks(t), how).toEqual([]); }
  }, 30000);
});
