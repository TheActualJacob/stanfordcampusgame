import { describe, expect, it } from 'vitest';
import type { Vehicle } from '../src/core/types';
import { boot, live, PLACES, police, seatPlayer } from './ai.util';

type T = Awaited<ReturnType<typeof boot>>;
const search = (t: T) => { t.g.wanted.set(2); t.ai.wanted.state = 'search'; (t.ai.wanted as any).lastSeen = t.g.time.now - 10; };
/** Put the player's car on the nearest road of some classes, moving, with somebody on the pavement who can see it. */
function onRoad(t: T, v: Vehicle, mask: number) {
  const { g } = t, p = g.player.pos, e = g.map.nearestEdge(p.x, p.z, mask, 900, e => e.len > 60 && !e.bridge && !e.tunnel)!, q = t.ai.ctx.graph.point(e.edge.i * 2, e.edge.len / 2, 0, { x: 0, z: 0 }), h = t.ai.ctx.graph.heading(e.edge.i * 2, e.edge.len / 2);
  v.teleport(g.player.pos.clone().set(q.x, g.map.height(q.x, q.z) + 0.4, q.z), h);
  t.run(0.3);
  v.vel.set(Math.cos(h) * 13, 0, Math.sin(h) * 13);
  for (let a = 0; a < 6.3; a += 0.4) {
    const x = q.x + Math.cos(a) * 12, z = q.z + Math.sin(a) * 12, y = g.map.height(x, z);
    if (g.map.buildingAt(x, z) || !t.ai.ctx.clearSight(x, y + 1.6, z, v.pos.x, v.pos.y + 1.2, v.pos.z)) continue;
    const c = g.characters.spawn({ kind: 'ped', pos: { x, z } });
    t.ai.people.take(c, false);
    return;
  }
  throw new Error('nobody can see the road');
}
function tip(t: T): boolean { const w = t.ai.wanted as any, n = w.tips; w.nextTip = 0; w.tip(); return w.tips > n; }

describe('keeping up with a car', () => {
  it('a cruiser stays with somebody who just drives on, already at two stars', async () => {
    const t = await boot(PLACES.elCamino), { g } = t;
    for (let i = 0; i < 11; i++) t.ai.ctx.rnd();
    const v = await seatPlayer(t);
    t.ai.tasks.driveTo(v, { x: v.pos.x - 1100, z: v.pos.z - 1080 }, { aggressive: true, speed: 13 });
    let on = 0, near = 0, cruisers = 0, free = false;
    await live(t, 90, () => {
      t.ai.tasks.fixed(1 / 60);
      if (!on && v.speed > 9) g.wanted.set(2);
      if (!g.wanted.stars) { free = on > 0 && !t.log.busted; return on > 0; }
      on++;
      const d = police(t).map(u => Math.hypot(u.pos.x - v.pos.x, u.pos.z - v.pos.z));
      if (Math.min(...d, 999) < 25) near++;
      cruisers = Math.max(cruisers, police(t).filter(u => u.spec.id === 'cruiser').length);
      return !!t.log.busted;
    });
    expect(cruisers).toBeGreaterThan(0);
    expect(free, 'nobody shakes them off by going straight on').toBe(false);
    expect(t.log.busted ? 1 : near / on).toBeGreaterThan(0.3);
    expect(t.errors).toEqual([]);
  }, 120000);

  it('on a busy road somebody tells them which way you went; in a quiet street, slowly or in another car, nobody does', async () => {
    const t = await boot(PLACES.elCamino), { g } = t;
    g.ai.enabled = false; t.run(0.5); g.ai.clearArea(g.player.pos, 1500);
    const v = await seatPlayer(t), said: string[] = [];
    g.ui.subtitle = async (_who, text) => { said.push(text); };
    onRoad(t, v, 0b0_0001_1111);
    search(t);
    expect(tip(t)).toBe(true);
    expect(t.ai.wanted.known.distanceTo(v.pos)).toBeLessThan(1);
    v.vel.multiplyScalar(0.4);
    expect(tip(t), 'slowly').toBe(false);
    v.vel.multiplyScalar(2.5);
    t.ai.wanted.disguised = true;
    expect(tip(t), 'in a car they do not look for').toBe(false);
    t.ai.wanted.disguised = false;
    onRoad(t, v, 0b0_0010_0000);
    expect(tip(t), 'in a quiet street').toBe(false);
  }, 60000);

  it('cruisers for drivers, bikes and carts for everybody else', async () => {
    const t = await boot(PLACES.westCampus), { g } = t, kinds = () => new Set(police(t).map(u => u.spec.id));
    t.run(1);
    g.wanted.set(1);
    await live(t, 14, () => false);
    expect(kinds().has('cruiser')).toBe(false);
    expect(kinds().size).toBeGreaterThan(0);
  }, 60000);
});
