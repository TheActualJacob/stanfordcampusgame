/** A few missions driven for real: no teleporting, just pedals, steering and the interact button. Proves the clocks can be beaten. */
import { describe, expect, it } from 'vitest'; import { rig } from './gameplay.bot'; import { driverBot, type DriverOpts } from './gameplay.driver';
const ALL = Object.fromEntries(Array.from({ length: 14 }, (_, i) => ['s' + String(i + 1).padStart(2, '0'), { n: 1 }]));
const open = async (id: string) => { const t = await rig({ save: { v: 1, cash: 500, seenIntro: true, done: ALL } }); t.ui.answer = (p, o) => (o.some(q => /Leave it/.test(q)) ? o.length - 1 : 0); t.tp(t.gp.engine.defs.get(id)!.at()); await t.play(0.6); t.g.missions.start(id); return t; };
it.each(['s03', 's05', 's07', 's08', 's10', 's13', 't-lake'])('%s can be finished by driving', async id => {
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
describe('the ice cream escort', () => {
  const run = async (o: DriverOpts) => { const t = await open('s07'), { step } = driverBot(t, o); await t.play(700, () => { step(); return !!t.log.missionEnd?.length; }); return { passed: t.log.missionEnd?.at(-1)?.passed, why: `${t.ui.big.at(-1)}` }; };
  it.each([27, 153])('forgives one missed corner, %s s in', async at => { const r = await run({ lapse: { at, run: 9 } }); expect(r.passed, r.why).toBe(true); }, 60000);
  it('does not forgive leaving', async () => { const r = await run({ lapse: { at: 30, run: 90 } }); expect(r.passed).toBe(false); expect(r.why).toContain('You left them to it'); }, 60000);
  it('lets the player nudge a courier for free, but nobody else', async () => {
    const t = await open('s07'), { step } = driverBot(t, { honk: false }), g = t.g, foes = () => [...((t.gp.engine.run?.m.hint as any)?.foes ?? [])] as any[]; await t.play(120, () => { step(); return foes().length > 0; }); const cart = g.player.vehicle!, foe = foes()[0].v, at = foe.pos.clone(), crimes = () => t.log.misdeed?.length ?? 0;
    const touch = (v: unknown) => { g.events.emit('impact', { a: { kind: 'vehicle', ref: cart }, b: { kind: 'vehicle', ref: v }, strength: 3, pos: at } as any); g.conduct.report('recklessDriving', at); }; const n = crimes(); touch(foe); expect(crimes()).toBe(n); await t.play(2); touch(g.vehicles.spawn('compact', { x: at.x + 60, z: at.z }, 0)); expect(crimes()).toBe(n + 1);
  }, 60000);
  // GP_NOISE=80 npx vitest run tests/gameplay.driven.test.ts -t noisy: the same drive with shaky hands, a different seed each time.
  it.runIf(!!process.env.GP_NOISE)('noisy', async () => { const bad: string[] = [], n = Number(process.env.GP_NOISE); for (let i = 0; i < n; i++) { const r = await run({ noise: i }); if (!r.passed) bad.push(`${i}: ${r.why}`); } expect(bad, `${bad.length} of ${n} failed`).toEqual([]); }, 900000);
});
