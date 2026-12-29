/** A few missions driven for real: no teleporting, just pedals, steering and the interact button. Proves the clocks can be beaten. */
import { expect, it } from 'vitest'; import { rig } from './gameplay.bot'; import { driverBot } from './gameplay.driver';
const ALL = Object.fromEntries(Array.from({ length: 14 }, (_, i) => ['s' + String(i + 1).padStart(2, '0'), { n: 1 }]));
const open = async (id: string) => { const t = await rig({ save: { v: 1, cash: 500, seenIntro: true, done: ALL } }); t.ui.answer = (p, o) => (o.some(q => /Leave it/.test(q)) ? o.length - 1 : 0); t.tp(t.gp.engine.defs.get(id)!.at()); await t.play(0.6); t.g.missions.start(id); return t; };
it.each(['s03', 's07', 's08', 's10', 's13', 't-lake'])('%s can be finished by driving', async id => {
  const t = await open(id), { step } = driverBot(t); await t.play(700, () => { step(); return !!t.log.missionEnd?.length; }); expect(t.log.missionEnd?.at(-1)?.passed, `${t.ui.big.at(-1)} / ${t.ui.objective}`).toBe(true);
}, 60000);
it('keeps the car still while the grid counts down', async () => {
  const t = await open('r-lawn'), { step } = driverBot(t); let low = 0, seen = 0; await t.play(60, () => { step(); const v = t.g.player.vehicle; if (t.g.player.locked && v) { seen++; if (seen > 20) low = Math.min(low, v.speed); } return t.gp.engine.run?.m.hint?.kind === 'race'; }); expect(seen).toBeGreaterThan(20); expect(low).toBeGreaterThan(-1);
}, 60000);
it('offers the right bike when another one stands closer', async () => {
  const t = await open('theft'); await t.play(0.5); const h = t.gp.engine.run!.m.hint as any, right = h.vehicle; expect(h.kind).toBe('enter');
  t.tp({ x: right.pos.x + 2.6, z: right.pos.z }); const decoy = t.g.vehicles.spawn('ebike', { x: right.pos.x + 3.4, z: right.pos.z }, right.heading); await t.play(0.5); expect(t.g.vehicles.nearest(t.g.player.pos, 6)).toBe(decoy);
  t.input.tap('interact'); await t.play(3); expect(t.g.player.vehicle).toBe(right);
}, 60000);
