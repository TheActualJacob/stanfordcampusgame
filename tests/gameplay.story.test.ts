import { describe, expect, it } from 'vitest'; import { finish, rig } from './gameplay.bot';
const done = (ids: string[], choices = {}) => ({ v: 1, cash: 500, seenIntro: true, done: Object.fromEntries(ids.map(i => [i, { n: 1 }])), choices });
const ALL = ['s01', 's02', 's03', 's04', 's05', 's06', 's07', 's08', 's09', 's10', 's11', 's12', 's13', 's14'];
describe('story passes', () => {
  for (const id of ALL) it(id, async () => { const t = await rig({ save: done(ALL.filter(x => x !== id)) }), d = t.gp.engine.defs.get(id)!, p = d.at(); t.tp(p); await t.play(0.6); t.g.missions.start(id); const t0 = Date.now(); const ok = await finish(t); console.log(id, ok, 'game s', Math.round(t.g.time.now), 'wall', Date.now() - t0, t.ui.big.slice(-1), ok ? '' : JSON.stringify([t.gp.engine.run?.stage, t.gp.engine.run?.m.hint?.kind, t.ui.objective])); expect(ok).toBe(true); expect(t.errors).toEqual([]); }, 120000);
});
