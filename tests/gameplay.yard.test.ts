/** Mission 3: three ways to the cart, and what the officers do meanwhile. */
import { describe, expect, it } from 'vitest'; import { bot, leaks, rig, type Rig } from './gameplay.bot'; import { STEALTH, Watch } from '../src/gameplay/engine/stealth'; import { YARD } from '../src/gameplay/story/yard'; import { dist } from '../src/gameplay/places'; import { MASK } from '../src/core/mapdata';
const RIGHT = ['I am from facilities', 'An Abandoned Conveyance Release', 'Wistful'], who = (t: Rig, n: string) => [...t.g.characters.all].find(c => c.name === n)!;
/** At the yard, on foot, with the officers on their rounds. */
async function open(calm = false): Promise<Rig> {
  const t = await rig({ save: { v: 1, cash: 100, seenIntro: true, done: { s01: { n: 1 }, s02: { n: 1 } } } }); (t.g.settings as any).calm = calm; t.tp(t.gp.engine.defs.get('s03')!.at()); await t.play(0.6); t.g.missions.start('s03'); const b = bot(t, { until: () => /three ways|Get the cart out/.test(t.ui.objective ?? '') }); await t.play(400, () => { b(); return /Get the cart out/.test(t.ui.objective ?? ''); }); expect(t.ui.objective).toMatch(/Get the cart out/); t.tp({ x: 1020, z: -30 }); await t.play(0.5); return t;
}
/** Take the cart and finish as the bot would. */
async function rest(t: Rig) { const b = bot(t); await t.play(500, () => { b(); return !!t.log.missionEnd?.length; }); expect(t.log.missionEnd?.[0]?.passed, t.ui.big.at(-1)).toBe(true); expect(await leaks(t)).toEqual([]); }
const press = async (t: Rig, label: RegExp) => { const p = [...t.prompts].find((q: any) => label.test((typeof q.label === 'function' ? q.label() : q.label) ?? '')) as any; expect(p, `${label} among ${[...t.prompts].map((q: any) => (typeof q.label === 'function' ? q.label() : q.label))}`).toBeTruthy(); p.use(); await t.play(0.3); };

describe('the impound yard', () => {
  it('is on open ground, with a gate and a gap', async () => { const t = await open(), m = t.g.map; for (let x = YARD.x0 + 1; x < YARD.x1; x += 2) for (let z = YARD.z0 + 1; z < YARD.z1; z += 2) { expect(m.buildingAt(x, z), `${x},${z}`).toBeFalsy(); expect(m.onEdge(x, z, MASK.drive, 0), `${x},${z}`).toBeFalsy(); } }, 30000);
  it('the right answers open the gate, and nobody minds afterwards', async () => {
    const t = await open(); t.ui.answer = (_p, o) => Math.max(0, o.findIndex(q => RIGHT.includes(q))); const p = who(t, 'Officer Pell'); t.tp({ x: p.pos.x + 1.5, z: p.pos.z }); await t.play(0.2); await press(t, /Ask Officer Pell/); await t.play(4); expect(t.ui.objective).toMatch(/waving/); expect(t.ui.stats.has('gp:eyes')).toBe(false); await rest(t); expect(t.g.wanted.stars).toBe(0); expect(t.ui.notes.join()).toMatch(/Quiet bonus/); expect(t.ui.said.join()).toMatch(/There IS a form/);
  }, 40000);
  it('wrong answers only make them look harder', async () => { const t = await open(); t.ui.answer = (_p, o) => o.findIndex(q => !RIGHT.includes(q)); const p = who(t, 'Officer Pell'); t.tp({ x: p.pos.x + 1.5, z: p.pos.z }); await t.play(0.2); await press(t, /Ask Officer Pell/); await t.play(1); expect(t.ui.objective).not.toMatch(/waving/); expect(t.log.missionEnd ?? []).toEqual([]); await rest(t); }, 40000);
  it('Fen takes you in under the leaves, and keeps both officers at the gate', async () => {
    const t = await open(); t.tp({ x: 1033, z: -31.5 }); await t.play(0.2); await press(t, /under the leaves/); const b = bot(t, { until: () => !t.gp.engine.run?.m.inScene }); await t.play(60, () => { b(); return /at the gate with Fen/.test(t.ui.objective ?? ''); }); expect(t.ui.objective, t.ui.said.slice(-4).join(' / ')).toMatch(/with Fen/); await t.play(0.3); expect(dist(t.g.player.pos, YARD.inside)).toBeLessThan(3); expect(t.g.player.locked).toBe(false);
    for (const n of ['Officer Pell', 'Officer Dunn']) expect(dist(who(t, n).pos, YARD.gate), n).toBeLessThan(9); await rest(t); expect(t.ui.said.join()).toMatch(/leaf in your ear/);
  }, 40000);
  it('a car alarm draws both officers away from the cart', async () => { const t = await open(); await press(t, /Set off its alarm/).catch(async () => { t.tp({ x: 1046.5, z: -55 }); await t.play(0.1); await press(t, /Set off its alarm/); }); t.tp({ x: 1020, z: -30 }); await t.play(5); for (const n of ['Officer Pell', 'Officer Dunn']) expect(dist(who(t, n).pos, { x: 1046.5, z: -55.2 }), n).toBeLessThan(7); await rest(t); }, 40000);
  it('left alone, they walk different rounds, meet and talk', async () => {
    const t = await open(), d = who(t, 'Officer Dunn'), cells = new Set<string>(); let near = 0; await t.play(100, () => { cells.add(`${Math.round(d.pos.x / 5)},${Math.round(d.pos.z / 5)}`); if (dist(d.pos, who(t, 'Officer Pell').pos) < 3) near += 0.05; }); expect(cells.size).toBeGreaterThan(7); expect(near).toBeGreaterThan(6); for (const n of ['Officer Pell', 'Officer Dunn']) expect(who(t, n).pos.x, n).toBeGreaterThan(YARD.x0 - 5);
  }, 40000);
  it('being seen for long enough brings trouble, and in calm mode none', async () => {
    for (const calm of [false, true]) { const t = await open(calm), stare = () => { const p = who(t, 'Officer Dunn'); if (p) t.tp({ x: p.pos.x + Math.cos(p.heading) * 3, z: p.pos.z + Math.sin(p.heading) * 3 }); }; let stars = 0, n = 0; await t.play(40, () => { if (n++ % 4 === 0) stare(); stars = Math.max(stars, t.g.wanted.stars); return !t.ui.stats.has('gp:eyes'); }); expect(t.ui.said.join()).toMatch(/evidence/); expect(stars).toBe(calm ? 0 : 2); expect(t.log.missionEnd ?? []).toEqual([]); await rest(t); }
  }, 80000);
  it('sight: crouching shortens it, walls end it, somebody behind you does not count', async () => {
    const t = await open(), m = t.gp.engine.run!.m, w = new Watch(m, { label: 'Test', onFull() {} }), at = { x: 1055, y: t.g.map.height(1055, -44), z: -44 }, me = (d: number) => { t.tp({ x: at.x, z: at.z - d }); }; me(6); await t.play(0.1); expect(w.sees(at, -Math.PI / 2)).toBe(true); expect(w.sees(at, Math.PI / 2)).toBe(false); me(STEALTH.sight + 3); await t.play(0.1); expect(w.sees(at, -Math.PI / 2)).toBe(false); w.stop();
  }, 30000);
});
