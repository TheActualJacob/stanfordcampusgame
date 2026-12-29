/** The rules of docs/PLAY.md as far as gameplay can break them: nobody is hurt for profit, quiet places stay quiet, and being caught has a kind way out. */
import fs from 'node:fs'; import path from 'node:path'; import { describe, expect, it } from 'vitest';
import { bot, finish, leaks, rig, type Rig } from './gameplay.bot'; import { isQuiet } from '../src/core/quiet'; import { courseFor, RACES } from '../src/gameplay/activities/races'; import { serviceJob } from '../src/gameplay/activities/service'; import { TALK } from '../src/gameplay/caught'; import { playful } from '../src/gameplay/peace'; import { PLACES, type PlaceId } from '../src/gameplay/places'; import { rng } from '../src/core/rng';
const ALL = Object.fromEntries(Array.from({ length: 14 }, (_, i) => ['s' + String(i + 1).padStart(2, '0'), { n: 1 }]));
const open = (o: any = {}) => rig({ save: { v: 1, cash: 1000, seenIntro: true, done: ALL, ...o } });

describe('words', () => {
  const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? files(path.join(d, f.name)) : [path.join(d, f.name)]));
  it('no sentence on screen talks about weapons, injuries or lockdowns', () => {
    const bad: string[] = []; for (const f of files('src/gameplay')) for (const m of fs.readFileSync(f, 'utf8').matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) { const s = (m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, ''); if (/\s/.test(s) && /\b(guns?|weapons?|bombs?|ammo|kill\w*|attack\w*|shoot\w*|blood\w*|lockdown|evacuat\w*|busted|wasted|hospitali\w*|knocked out|beat up|punch\w*|murder\w*|dead heat|drugs?|medical bill|your stars|getaway|health(?! cent))\b/i.test(s)) bad.push(`${path.basename(f)}: ${s.slice(0, 80)}`); }
    expect(bad).toEqual([]);
  });
});
describe('quiet places', () => {
  it('nothing starts, waits, hides, races or delivers there', async () => {
    const t = await open(), { kit, engine, sites, finds, network } = t.gp, P = kit.places, m = t.g.map, bad: string[] = [], no = (what: string, p: { x: number; z: number }, r: number) => { if (isQuiet(p.x, p.z, r)) bad.push(what); };
    for (const id of Object.keys(PLACES) as PlaceId[]) { no('foot ' + id, P.foot(id), 10); no('road ' + id, P.road(id), 10); } for (const d of engine.defs.values()) no('start ' + d.id, d.at(), 10); for (const id of sites.ids()) no('site ' + id, sites.point(id)!, 10); for (const f of finds.fountains) no('fountain ' + f.name, f.at, 10);
    for (const d of RACES) { const c = courseFor(kit, d)!; expect(c, d.id).toBeTruthy(); for (let s = 0; s < c.len; s += 5) no('course ' + d.id, c.line.at(s), 5); } const r = rng('quiet'); for (let i = 0; i < 300; i++) { const o = network.order(r, i, { x: r() * 1600 - 700, z: r() * 1600 - 900 }, 5); no('pickup ' + o.from.name, o.from, 10); no('drop ' + o.to.name, o.to, 10); }
    expect([...new Set(bad)]).toEqual([]); expect(finds.acorns.filter(a => !playful(m, a)).map(a => a.hint)).toEqual([]); expect(finds.acorns.length).toBe(50); expect(playful(m, { x: -383, z: 739 })).toBe(false);
  });
});
describe('contact never pays', () => {
  it('bumping does not finish a chase, and the chased car does not break', async () => {
    const t = await open(), { g } = t; t.tp(t.gp.engine.defs.get('theft')!.at()); await t.play(0.5); g.missions.start('theft'); const b = bot(t), hint = () => t.gp.engine.run?.m.hint as any; await t.play(200, () => { b(); return hint()?.kind === 'chase'; }); const v = hint().target; await t.play(0.2);
    if (g.player.vehicle) await g.characters.alight(g.player.char, { instant: true }); t.tp({ x: v.pos.x + 60, z: v.pos.z }); const before = parseInt((t.ui.stats.get('gp:catch') as any)?.value ?? '0'); for (let i = 0; i < 12; i++) { g.events.emit('impact', { a: { kind: 'character', ref: g.player.char }, b: { kind: 'vehicle', ref: v }, strength: 9, pos: v.pos } as any); v.damage(0.2); await t.play(0.1); }
    expect(hint().kind).toBe('chase'); expect(parseInt((t.ui.stats.get('gp:catch') as any).value)).toBeLessThanOrEqual(before); expect(v.wrecked).toBe(false); g.missions.abort(); await t.play(0.5); expect(await leaks(t)).toEqual([]);
  }, 30000);
  it('counts no people knocked over', async () => { const t = await open({ stats: { knockdowns: 7 } }), c = t.g.characters.spawn({ kind: 'ped', pos: { x: 590, z: 420 } }); t.g.events.emit('knocked', { char: c, by: t.g.player.char, vel: c.vel }); expect(Object.keys(t.g.economy.stats).filter(k => /knock|hit|hurt/i.test(k))).toEqual([]); });
});
describe('written up', () => {
  const caught = async (t: Rig, pick: number) => { t.ui.answer = (p, o) => (p === 'What now?' ? pick : o.length - 1); t.tp({ x: 60, z: 300 }); await t.play(0.4); t.g.missions.start('taxi'); await t.play(1); t.g.wanted.set(2); await t.play(0.2); t.g.events.emit('busted', {}); };
  /** Presses when the bar says so, or never. */
  const tell = (t: Rig, good: boolean) => { let cool = 0; return () => { cool -= 0.05; const s = t.ui.stats.get('gp:talk') as any; if (s && cool <= 0 && (s.value === 'Now') === good) { t.input.tap('interact'); cool = 0.4; } return !t.gp.caught.active; }; };
  it('the fine costs money and the mission', async () => { const t = await open(); await caught(t, 0); await t.play(6); expect(t.log.caught).toEqual([{ how: 'fine' }]); expect(t.g.economy.cash).toBeLessThan(1000); expect(t.g.missions.active).toBeNull(); expect(t.g.wanted.stars).toBe(0); expect(t.g.player.locked).toBe(false); expect(t.g.time.scale).toBe(1); expect(t.ui.big).toContain('Written up | Campus safety would like a word'); });
  it('a good story keeps the money and the mission, and its clock stood still', async () => { const t = await open(); await caught(t, 1); const time = t.gp.engine.run!.m.time; await t.play(40, tell(t, true)); expect(t.log.caught).toEqual([{ how: 'talk' }]); expect(t.g.economy.cash).toBe(1000); expect(t.g.missions.active?.id).toBe('taxi'); expect(t.gp.engine.run!.m.time - time).toBeLessThan(0.3); await t.play(0.2); expect(t.ui.stats.has('gp:talk')).toBe(false); });
  it('a bad story costs a little more than the fine', async () => { const a = await open(), b = await open(); await caught(a, 0); await a.play(6); await caught(b, 1); await b.play(40, tell(b, false)); expect(b.log.caught).toEqual([{ how: 'fine' }]); expect(b.g.economy.cash).toBeLessThan(a.g.economy.cash); });
  it('gets harder each time, but never impossible', async () => { const t = await open(); for (let i = 0; i < 8; i++) { await caught(t, 1); await t.play(40, tell(t, true)); t.g.missions.abort(); await t.play(3); } expect(t.log.caught!.every((e: any) => e.how === 'talk')).toBe(true); expect(TALK.zoneMin / TALK.speedMax).toBeGreaterThan(0.12); });
  it.each([0, 1, 2])('community service %s can be done in time and pays no fine', async n => {
    const t = await open({ stats: { service: n } }); await caught(t, 2); await t.play(12, () => t.g.missions.active?.id === 'service'); expect(await finish(t, 120), t.ui.big.at(-1)).toBe(true); expect(t.log.caught).toEqual([{ how: 'service' }]); expect(t.g.economy.cash).toBe(1000); expect(t.gp.engine.done('service')).toBe(false); expect(t.gp.engine.canRetry).toBe(true); expect(await leaks(t)).toEqual([]); expect(t.errors).toEqual([]);
  }, 30000);
  it('walking out on it brings the fine back', async () => { const t = await open(); await caught(t, 2); await t.play(12, () => t.g.missions.active?.id === 'service'); t.tp({ x: 700, z: 400 }); await t.play(16); expect(t.log.caught).toEqual([{ how: 'fine' }]); expect(t.g.economy.cash).toBeLessThan(1000); });
  it('service moves away from quiet places', async () => { const t = await open(); t.tp({ x: -67, z: 80 }); await t.play(0.2); expect(playful(t.g.map, serviceJob(t.gp.kit, 100).at(), 5)).toBe(true); });
});
describe('calm mode', () => {
  it.each(['s03', 's04', 's07', 's10', 's11', 's12', 's13', 's14', 'theft'])('%s works without trouble or anybody after the player', async id => {
    const t = await open({ done: Object.fromEntries(Object.entries(ALL).filter(([k]) => k !== id)) }); (t.g.settings as any).calm = true; t.ui.answer = (_p, o) => (o.includes('Leave it') ? o.length - 1 : 0); let hunted = 0, stars = 0; const b = bot(t); t.tp(t.gp.engine.defs.get(id)!.at()); await t.play(0.6); t.g.missions.start(id);
    await t.play(900, () => { b(); const h = t.gp.engine.run?.m.hint as any; if (h?.kind === 'shake' || h?.kind === 'heat' || h?.foes?.size) hunted++; stars = Math.max(stars, t.g.wanted.stars); return !!t.log.missionEnd?.length; }); expect(t.log.missionEnd?.[0]?.passed, t.ui.big.at(-1)).toBe(true); expect(hunted).toBe(0); expect(stars).toBe(0); expect(await leaks(t)).toEqual([]);
  }, 40000);
});
