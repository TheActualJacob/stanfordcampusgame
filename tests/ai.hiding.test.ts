import { describe, expect, it } from 'vitest';
import { act } from '../src/ai/contract';
import type { TrafficCar } from '../src/ai/traffic/car';
import { boot, live, PLACES } from './ai.util';

type Sim = Awaited<ReturnType<typeof boot>>;
/** Wanted, but nobody has the player in view. */
const search = (t: Sim) => { t.g.wanted.set(1); t.ai.wanted.state = 'search'; (t.ai.wanted as any).lastSeen = t.g.time.now - 10; };

describe('hiding in plain sight', () => {
  it('a book on a bench, unless they come close', async () => {
    const t = await boot(PLACES.westCampus), { g } = t, w = t.ai.wanted, b = g.map.props.filter(p => p.kind === 'bench' && !g.map.buildingAt(p.x, p.z))[0];
    g.player.char.teleport(g.player.pos.clone().set(b.x, g.map.height(b.x, b.z) + 0.1, b.z));
    t.run(1);
    search(t);
    t.run(0.5);
    const full = w.visibility;
    g.player.char.play(act('study'), { hold: true });
    t.run(0.6);
    expect(g.ai.cover!()).toBe('bench');
    expect(w.visibility).toBeLessThan(full * 0.2);
    w.sighted(); // an officer walked right up to them
    t.run(0.6);
    expect(g.ai.cover!()).toBeNull();
    g.player.char.stopAction();
    expect(t.errors).toEqual([]);
  }, 30000);

  it('visitors on a tour walk, stop, listen, and take somebody more along', async () => {
    const t = await boot(PLACES.westCampus, 11.4), { g } = t, { tours } = t.ai.people;
    expect(await live(t, 60, () => tours.list.length > 0)).toBe(true);
    const tour = tours.list[0], start = tour.guide.c.pos.clone(), size = tour.visitors.length;
    let talked = false, most = 0;
    await live(t, 170, () => { // the nearest sight that can be reached may be 140 m away, at an amble
      talked ||= tour.talk > g.time.now;
      most = Math.max(most, tour.guide.c.pos.distanceTo(start));
      const v = tour.visitors[2]?.c.pos;
      if (v) g.player.char.teleport(v.clone().set(v.x + 0.9, v.y + 0.05, v.z)); // tagging along
      return talked && most > 20;
    });
    expect(size).toBeGreaterThan(4);
    expect(most).toBeGreaterThan(20);
    expect(talked).toBe(true);
    expect(tours.list).toContain(tour);
    search(t);
    const v = tour.visitors[1].c.pos;
    g.player.char.teleport(v.clone().set(v.x + 0.9, v.y + 0.05, v.z));
    t.run(0.6);
    expect(g.ai.cover!()).toBe('tour');
    expect(t.errors).toEqual([]);
  }, 150000);

  it('a crowd hides those who walk with it, not those who run through', async () => {
    const t = await boot(PLACES.westCampus), { g } = t, p = g.player.pos;
    for (let i = 0; i < 6; i++) { const c = g.characters.spawn({ kind: 'ped', pos: { x: p.x + Math.cos(i) * 3, z: p.z + Math.sin(i) * 3 } }); t.ai.people.take(c, false); t.ai.people.peds.get(c)!.settle('idleLook', 60); }
    search(t);
    t.run(0.6);
    expect(g.ai.cover!()).toBe('crowd');
    g.player.char.vel.set(5, 0, 0);
    t.ai.wanted.hiding.update(1, 9, false);
    expect(g.ai.cover!()).not.toBe('crowd');
  }, 30000);

  it('other clothes, put on out of sight', async () => {
    const t = await boot(PLACES.westCampus), { g } = t, w = t.ai.wanted;
    search(t);
    t.run(0.6);
    const full = w.visibility;
    g.player.char.setLook(g.characters.looks.find(l => l.id !== g.player.char.look && !l.tags.includes('cop'))!.id);
    t.run(0.6);
    expect(g.ai.cover!()).toBe('outfit');
    expect(w.visibility).toBeLessThan(full * 0.5);
  }, 30000);

  it('shuttles stop at bus stops, and nobody looks for you inside', async () => {
    const t = await boot(PLACES.downtown), { g } = t, stop = g.map.props.filter(p => p.kind === 'bus_stop').map(p => ({ p, e: g.map.nearestEdge(p.x, p.z, 0b11_1111, 9)! })).filter(q => q.e && q.e.edge.len > 60 && Math.abs(q.p.x) < 2000 && Math.abs(q.p.z) < 2000)
      // no junction on the last 45 m: they are free to turn off there
      .filter(({ p, e }) => (-(p.x - e.x) * Math.sin(e.heading) + (p.z - e.z) * Math.cos(e.heading) > 0 ? e.s : e.edge.len - e.s) > 45)[0];
    // on the near side, far enough back to brake
    const { p, e } = stop, side = -(p.x - e.x) * Math.sin(e.heading) + (p.z - e.z) * Math.cos(e.heading) > 0 ? 0 : Math.PI, h = e.heading + side, x = e.x - Math.cos(h) * 34 - Math.sin(h) * 1.8, z = e.z - Math.sin(h) * 34 + Math.cos(h) * 1.8;
    g.player.char.teleport(g.player.pos.clone().set(p.x, g.map.height(p.x, p.z) + 0.1, p.z));
    g.ai.density.traffic = 0; g.ai.density.peds = 0;
    g.ai.clearArea(g.player.pos, 400);
    const v = g.vehicles.spawn('shuttle', { x, z }, h, { role: 'traffic', remote: true });
    const d = g.characters.spawn({ kind: 'ped', pos: { x, z } });
    await g.characters.board(d, v, 0, { instant: true });
    v.setRemote(false); // handed over by another player: ours to drive now
    let bus: TrafficCar | undefined, waited = 0;
    expect(await live(t, 60, () => { bus = t.ai.traffic.cars.get(v); if (Math.abs(v.speed) < 0.3 && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < 11) waited += 1 / 60; return waited > 4; })).toBe(true);
    expect(await g.characters.board(g.player.char, v, 1, { instant: true })).toBe(true);
    expect(await live(t, 40, () => v.speed > 4)).toBe(true); // and on it goes, with us inside
    search(t); // now, not at the stop, where an officer may come by and see us get in
    t.run(0.6);
    expect(bus!.person).toBe(v.occupants[0]);
    expect(g.ai.cover!()).toBe('shuttle');
    expect(t.errors).toEqual([]);
  }, 60000);
});
