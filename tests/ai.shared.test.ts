import { describe, expect, it } from 'vitest';
import { boot, live, PLACES } from './ai.util';

/** What another player's client would have put here. */
function guests(t: Awaited<ReturnType<typeof boot>>, cars: number, peds: number) {
  const { g } = t, p = g.player.pos, graph = t.ai.ctx.graph, good = graph.good('car'), list = [...g.map.edgeGrid.query(p.x - 180, p.z - 180, p.x + 180, p.z + 180)].filter(e => e.cls <= 5 && e.len > 25 && good[e.i * 2]), out = { cars: [] as any[], peds: [] as any[] };
  for (let i = 0; out.cars.length < cars && i < list.length * 3; i++) { const e = list[i % list.length], s = 6 + ((i / list.length) | 0) * 9; if (s > e.len - 4) continue; const q = graph.point(e.i * 2, s, 2, { x: 0, z: 0 }); out.cars.push(g.vehicles.spawn('sedan', { x: q.x, z: q.z }, graph.heading(e.i * 2, s), { role: 'traffic', remote: true, netId: 'other:v' + i })); }
  for (let i = 0; i < peds; i++) out.peds.push(g.characters.spawn({ kind: 'ped', pos: { x: p.x + 20 + (i % 10) * 3, z: p.z + 20 + ((i / 10) | 0) * 3 }, remote: true, netId: 'other:c' + i }));
  return out;
}
describe('sharing the streets with other players', () => {
  it('counts what others brought, never controls it, and takes over what they leave', async () => {
    const alone = await boot(PLACES.downtown);
    alone.run(10);
    const t = await boot(PLACES.downtown), { g } = t, them = guests(t, 14, 40), moved: number[] = [];
    for (const v of them.cars) Object.assign(v.controls, { throttle: 0.31, steer: 0.17 });
    const spy = them.peds.map(c => { const m = c.move; let n = 0; c.move = function (this: any, x: number, z: number) { n++; m.call(this, x, z); }; return () => n; });
    t.run(10, () => { for (const v of them.cars) if (v.remote && (v.controls.throttle !== 0.31 || v.controls.steer !== 0.17)) moved.push(v.id); });
    expect(moved).toEqual([]);
    expect(spy.reduce((a, f) => a + f(), 0)).toBe(0);
    for (const v of them.cars) expect(t.ai.traffic.cars.has(v)).toBe(false);
    // one crowd between us, not two
    expect(t.ai.traffic.cars.size).toBeLessThan(alone.ai.traffic.cars.size);
    expect(t.ai.people.peds.size).toBeLessThan(alone.ai.people.peds.size - 20);
    // the other player leaves; the net system hands their entities to us
    const v = them.cars.find(q => g.vehicles.all.has(q))!, c = them.peds[0];
    v.setRemote(false); c.setRemote(false); v.remote = false; c.remote = false;
    await live(t, 4);
    expect(t.ai.traffic.cars.has(v)).toBe(true);
    expect(t.ai.people.peds.has(c)).toBe(true);
    // and the other way round: something of ours is claimed by somebody else
    const mine = [...t.ai.traffic.cars.keys()].find(q => q !== v)!;
    mine.setRemote(true); mine.remote = true;
    t.run(1);
    expect(t.ai.traffic.cars.has(mine)).toBe(false);
    expect(t.errors).toEqual([]);
  }, 60000);
  it('two clients agree on every light', async () => {
    const a = await boot(PLACES.elCamino), b = await boot(PLACES.palm), nodes = a.g.map.nodes.filter(n => n.control === 1).slice(0, 60);
    for (const now of [0, 17.3, 1e6 + 0.25]) { a.g.net.now = b.g.net.now = () => now; for (const n of nodes) for (const e of n.edges) expect(a.g.ai.signal(n.i, e)).toBe(b.g.ai.signal(n.i, e)); }
  });
});
