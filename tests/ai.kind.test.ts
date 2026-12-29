import { describe, expect, it } from 'vitest';
import { boot, live, PLACES, seatPlayer } from './ai.util';
import { push } from './ai.dodge.util';

type Sim = Awaited<ReturnType<typeof boot>>;
/** An empty stage with somebody keeping count of goodwill. */
async function stage(place: keyof typeof PLACES = 'westCampus') {
  const t = await boot(PLACES[place]), notes: [number, string | undefined][] = [];
  t.g.economy.goodwill = 50;
  t.g.economy.addGoodwill = (n, why) => { notes.push([n, why]); t.g.economy.goodwill = Math.max(0, Math.min(100, t.g.economy.goodwill! + n)); };
  t.g.ai.enabled = false;
  t.run(0.5);
  t.g.ai.clearArea(t.g.player.pos, 1000);
  t.run(0.5);
  return Object.assign(t, { notes });
}
function person(t: Sim, x: number, z: number) {
  const c = t.g.characters.spawn({ kind: 'ped', pos: { x, z } });
  t.ai.people.take(c, false);
  const ped = t.ai.people.peds.get(c)!;
  ped.settle('idleLook', 60);
  return { c, ped };
}
const roll = push;

describe('nobody is ever hurt', () => {
  it('somebody who cannot get away tumbles to the side unharmed, and the car loses speed', async () => {
    const t = await stage(), { g } = t, v = await seatPlayer(t), h = v.heading, at = (f: number, r: number) => ({ x: v.pos.x + Math.cos(h) * f - Math.sin(h) * r, y: v.pos.y, z: v.pos.z + Math.sin(h) * f + Math.cos(h) * r });
    // walls left, right and behind: nowhere to go
    const box = (f: number, r: number, hx: number, hz: number) => g.physics.addBox(at(f, r), { x: hx, y: 3, z: hz }, -h);
    box(24, 1.27, 9, 0.2); box(24, -1.27, 9, 0.2);
    const { c, ped } = person(t, at(24, 0.3).x, at(24, 0.3).z);
    let fell = 0, up = 0, slowest = 99, health = 100;
    const start = g.time.now;
    await live(t, 6, () => { if (!fell) roll(v, 11); else slowest = Math.min(slowest, Math.abs(v.speed)); if (c.down && !fell) fell = g.time.now; if (fell && !c.down && !up) up = g.time.now; health = Math.min(health, c.health); return false; });
    expect(fell).toBeGreaterThan(start);
    expect(up - fell).toBeLessThan(2.2);
    expect(health).toBe(100);
    expect(slowest).toBeLessThan(9);
    expect(['complain', 'call', 'watch', 'walk', 'idle']).toContain(ped.state);
    expect(t.notes.some(([n, why]) => why === 'bump' && n < -3)).toBe(true);
    expect(t.log.crime.some((e: any) => e.crime === 'hitPed')).toBe(true);
    expect(t.log.hurt).toBeUndefined();
    expect(t.errors).toEqual([]);
  }, 30000);

  it('scaring people costs goodwill and is no near miss', async () => {
    const t = await stage(), v = await seatPlayer(t), h = v.heading, { c } = person(t, v.pos.x + Math.cos(h) * 30, v.pos.z + Math.sin(h) * 30);
    t.run(2.6, () => roll(v, 13.4));
    await t.flush();
    t.run(1.5);
    expect(c.down).toBe(false);
    const jumped = (t.log as any).dodged as { char: unknown; vehicle: unknown; gap: number }[];
    expect(jumped.length).toBe(1);
    expect(jumped[0].char).toBe(c);
    expect(jumped[0].vehicle).toBe(v);
    expect(jumped[0].gap).toBeGreaterThan(0.1);
    expect(t.notes.length).toBe(1);
    expect(t.notes[0][0]).toBeLessThan(0);
    expect(t.log.nearMiss).toBeUndefined();
  }, 30000);

  it('waiting for somebody at a crossing is appreciated, once', async () => {
    const t = await stage('downtown'), { g } = t, { graph, zebras } = t.ai.ctx, p = g.player.pos;
    const node = g.map.nodes.map((n, i) => ({ n, i, d: Math.hypot(n.x - p.x, n.z - p.z) })).filter(q => q.d < 250 && q.n.edges.some(e => g.map.edges[e].cls === 13) && q.n.edges.some(e => g.map.edges[e].cls <= 5 && g.map.edges[e].len > 25)).sort((a, b) => a.d - b.d)[0];
    const e = g.map.edges[node.n.edges.find(k => g.map.edges[k].cls <= 5 && g.map.edges[k].len > 25)!], d = e.a === node.i ? e.i * 2 + 1 : e.i * 2, s = e.len - 9, q = graph.point(d, s, 1.6, { x: 0, z: 0 }), h = graph.heading(d, s), v = await seatPlayer(t);
    v.teleport(v.pos.clone().set(q.x, g.map.height(q.x, q.z) + 0.05, q.z), h);
    const half = graph.roadHalf(node.i), { c, ped } = person(t, node.n.x + Math.sin(h) * half, node.n.z - Math.cos(h) * half);
    t.ai.people.peds.delete(c); void ped; // walked by hand
    const cross = (from: number) => { const start = g.time.now; t.run(half * 2 / 1.4, () => { c.move(-Math.sin(h) * 1.4 * from, Math.cos(h) * 1.4 * from); zebras.use(node.i, c, g.time.now + 0.3); v.controls.throttle = 0; void start; }); c.move(0, 0); zebras.leave(node.i, c); t.run(1.5); };
    cross(1);
    const thanks = () => t.notes.filter(([, why]) => why === 'crossing').length;
    expect(thanks()).toBe(1);
    expect(t.notes.every(([n]) => n > 0)).toBe(true);
    cross(-1); // no farming the same crossing
    expect(thanks()).toBe(1);
    expect(t.errors).toEqual([]);
  }, 30000);

  it('people who like the player look the other way more often', async () => {
    const tell = async (goodwill: number) => {
      const t = await stage(), { g } = t, p = g.player.pos;
      let calls = 0;
      for (let i = 0; i < 24; i++) {
        const a = person(t, p.x + 5, p.z + 5);
        g.economy.goodwill = goodwill;
        t.run(1.2);
        g.wanted.report('propDamage', p);
        if (a.ped.state === 'call') calls++;
        t.ai.people.remove(a.c);
        g.wanted.clear();
      }
      return calls;
    };
    const liked = await tell(100), disliked = await tell(20);
    expect(disliked).toBeGreaterThan(20);
    expect(liked).toBeLessThan(disliked * 0.5);
  }, 60000);
});
