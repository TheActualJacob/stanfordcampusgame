/** What other systems build on: finding animals, the census, lost dogs, dogs on leads, and herds that are the same for everybody. */
import { describe, expect, it } from 'vitest'; import { headless, type Headless } from './harness';
import ground from '../src/world/ground/index'; import vegetation from '../src/world/vegetation/index'; import wildlife from '../src/wildlife/index'; import characters from '../src/characters/index';
const AT: [number, number] = [-62, -330];
async function world(x = AT[0], z = AT[1], tod = 9, clock?: () => number) { const h = await headless([ground, vegetation, wildlife, characters], { at: [x, z, 1.57] }), { g } = h; if (clock) g.net.now = clock; g.env.setTod(tod); g.camera.position.set(x, g.map.height(x, z) + 2, z); h.run(4); await h.flush(); h.run(6); return { h, g, w: g.wildlife!, pop: (globalThis as any).__wild.pop as { all: any[]; far: any[] } }; }
const me = (h: Headless, x: number, z: number) => { const c = h.g.characters.spawn({ kind: 'player', pos: { x, z } }); (h.g.player as any).char = c; return c; };
describe('hooks', () => {
  it('finds animals by kind, group and distance', async () => { const { w } = await world(), at = { x: AT[0], z: AT[1] }, q = w.find('squirrel', at)!; expect(q.kind).toBe('squirrel'); expect(q.distance).toBeLessThan(120); expect(w.find('bird', at)).not.toBeNull(); expect(w.find('unicorn', at)).toBeNull(); const l = w.near(at, 90); expect(l.every((s, i) => !i || s.distance >= l[i - 1].distance)).toBe(true); expect(w.kinds().length).toBeGreaterThan(20); expect(w.where('squirrel', at)).not.toBeNull(); }, 60000);
  it('counts each bird once, and only what can be seen', async () => { const { h, g, w } = await world(), c = w.census({ r: 60 }), b = w.find('bird', { x: AT[0], z: AT[1] })!; g.camera.position.set(b.pos.x + 6, b.pos.y + 1.2, b.pos.z); g.camera.lookAt(b.pos); g.camera.updateMatrixWorld(); h.run(2, () => { g.camera.lookAt(b.pos); g.camera.updateMatrixWorld(); }); const n = c.total; expect(n).toBeGreaterThan(0); expect(Object.values(c.counts).reduce((a, x) => a + x, 0)).toBe(n); expect(c.stop()).toBe(c.counts); expect((h.log.sighting ?? []).length).toBeGreaterThan(0); }, 60000);
  it('lets a lost dog wait, follow and go home', async () => {
    const { h, w } = await world(), c = me(h, AT[0], AT[1]), d = w.lostDog({ x: AT[0] + 7, z: AT[1] + 2, name: 'Waffles', breed: 'corgi' }); h.run(3); expect(d.state).toBe('waiting'); expect(Math.hypot(d.pos.x - AT[0] - 7, d.pos.z - AT[1] - 2)).toBeLessThan(.6); d.follow(); let far = 0; h.run(14, t => { c.move(3.2, t > 7 ? 2 : 0); if (t > 5) far = Math.max(far, Math.hypot(d.pos.x - c.pos.x, d.pos.z - c.pos.z)); }); expect(far).toBeLessThan(7); expect(d.trust).toBeGreaterThan(10);
    const home = { x: c.pos.x + 6, z: c.pos.z + 3 }; c.move(0, 0); d.home(home); h.run(6); expect(d.state).toBe('home'); expect(Math.hypot(d.pos.x - home.x, d.pos.z - home.z)).toBeLessThan(1.6); d.remove(); h.run(.1); expect(w.near(home, 5, 'corgi').length).toBe(0); expect(h.errors).toEqual([]);
  }, 60000);
  it('keeps a dog within its lead, tells the owner about it, and tidies up', async () => {
    const { h, g } = await world(), walkers = (globalThis as any).__wild.walkers; walkers.share = 1; const p = g.characters.spawn({ kind: 'ped', pos: { x: AT[0] + 5, z: AT[1] } }); h.run(1); const d = walkers.dogs.get(p); expect(d).toBeTruthy(); let most = 0; h.run(20, t => { p.move(t % 9 < 6 ? 1.3 : 0, t > 10 ? .5 : 0); if (t > 3) most = Math.max(most, Math.hypot(d.S.x - p.pos.x, d.S.z - p.pos.z)); }); expect(most).toBeLessThan(2.4); expect(p.data.dog.lead).toBe(1.7); g.characters.remove(p); h.run(1); expect(walkers.dogs.size).toBe(0); expect(p.data.dog).toBeUndefined(); expect(h.errors).toEqual([]);
  }, 60000);
  it('puts a herd in the same place for everybody', async () => {
    let t = 5000; const first = await world(-700, 1450, 8, () => t), q = first.pop.far.find(r => r.sp.id === 'deer')!, see = (o: Awaited<ReturnType<typeof world>>, seconds: number) => { o.g.focus.set(q.x + 15, o.g.map.height(q.x, q.z), q.z); o.g.camera.position.set(q.x + 15, o.g.map.height(q.x, q.z) + 2, q.z); o.h.run(seconds, () => { t += 1 / 60; }); const r = o.pop.far.find(r => r.seed === q.seed)!; return (r.group?.members ?? []).map((m: any) => [m.S.x, m.S.z] as [number, number]); };
    t = 5000; const a = see(first, 40), second = await world(-700, 1450, 8, () => t); t = 5020; const b = see(second, 20); expect(a.length).toBeGreaterThan(1); expect(b.length).toBe(a.length); const mid = (l: [number, number][]) => [l.reduce((s, p) => s + p[0], 0) / l.length, l.reduce((s, p) => s + p[1], 0) / l.length], [ax, az] = mid(a), [bx, bz] = mid(b); expect(Math.hypot(ax - bx, az - bz)).toBeLessThan(6);
  }, 90000);
});
describe('photographs', () => {
  it('can fill every animal page of the album', async () => {
    // the camera belongs to gadgets, so a stand-in collects what is offered to it
    const list: { id: string; kind: string; name: string; rare?: number; hint?: string }[] = [], h = await headless([ground, vegetation, ((g: any) => { g.gadgets = { ...g.gadgets, photo: { add: (s: any) => (list.push(s), () => {}) } }; return { id: 'gadgets' }; }) as any, wildlife], { at: [AT[0], AT[1], 0] }); h.run(1); expect(h.errors).toEqual([]); expect(list.length).toBeGreaterThan(20);
    // the patterns of src/gameplay/activities/album.ts, tried on `kind:id` and on the name, as it does
    const pages: Record<string, RegExp> = { squirrel: /squirrel/i, burrow: /burrow/i, coyote: /coyote/i, jay: /\bjay\b/i, crow: /\bcrow\b|raven/i, hummingbird: /hummingbird/i, hawk: /hawk/i, vulture: /vulture/i, duck: /animal:duck|mallard|^a duck$/i, turkey: /turkey(?!.?vulture)/i, barnowl: /barn.?owl/i, deer: /deer/i, egret: /egret|heron/i, lizard: /lizard/i, rabbit: /rabbit|hare/i, dog: /\bdog\b/i };
    for (const [page, see] of Object.entries(pages)) expect(list.filter(s => see.test(`${s.kind}:${s.id}`) || see.test(s.name)).map(s => s.id), page).not.toEqual([]);
    for (const s of list.filter(s => s.kind === 'animal')) { expect(s.hint, s.id).toBeTruthy(); expect(s.rare, s.id).toBeGreaterThanOrEqual(0); }
  }, 60000);
});
describe('drawing leaves the animals alone', () => {
  // a marker written past the type checker once replaced the method that says where a hawk is
  it('writes no undeclared fields onto them', async () => { const fs = await import('node:fs'); for (const f of ['index', 'population', 'residents']) expect(fs.readFileSync(`src/wildlife/${f}.ts`, 'utf8').replace(/\(globalThis as any\)/g, '')).not.toMatch(/\([a-z]\w* as any\)\.(?!__wild)\w+ (\+|\?\?)?=[^=]/); });
});
describe('one that fails', () => {
  it('is taken away quietly and never stops the others', async () => { const { h, w, pop } = await world(), n = pop.all.length, bad = pop.all[2]; bad.live = () => { throw new Error('test'); }; const odd = pop.all[4]; odd.live = () => { odd.S.x = NaN; }; h.run(1); expect(pop.all).not.toContain(bad); expect(pop.all).not.toContain(odd); expect(w.stats.lost).toBe(2); expect(pop.all.length).toBeGreaterThan(n - 8); expect(h.errors).toEqual([]); }, 60000);
  it('happens to nobody while the player jumps about in place and hour', async () => { const { h, g, w } = await world(); for (const [x, z, tod] of [[151, -740, 4], [-28, -238, 21], [62, -425, 9], [-700, 1450, 6.5], [-576, 560, 12], [470, -1735, 19], [-900, 1700, 17], [20, 300, 23.5], [-1040, -1010, 20.5], [151, -740, 10]] as const) { g.env.setTod(tod); g.focus.set(x, g.map.height(x, z), z); g.camera.position.set(x, g.map.height(x, z) + 2, z); g.camera.updateMatrixWorld(); h.run(6); await h.flush(); } expect(w.stats.lost).toBe(0); expect(h.errors).toEqual([]); }, 120000);
});
