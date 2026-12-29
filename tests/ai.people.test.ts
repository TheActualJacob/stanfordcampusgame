import { describe, expect, it } from 'vitest';
import { isDrivable } from '../src/core/mapdata';
import { PEDS, TRAFFIC } from '../src/ai/config';
import { boot, live, median, PLACES, vanish } from './ai.util';

describe('pedestrians', () => {
  for (const place of ['quad', 'downtown'] as const) it(`walk the paths and stay out of walls and roads: ${place}`, async () => {
    const t = await boot(PLACES[place], 12), { g } = t, speeds: number[] = [];
    let n = 0, inside = 0, road = 0, most = 0, i = 0;
    const states = new Set<string>();
    t.run(75, () => {
      if (++i % 60 || i < 600) return;
      most = Math.max(most, t.ai.people.peds.size);
      for (const p of t.ai.people.peds.values()) {
        states.add(p.state);
        if (p.state !== 'walk' || p.c.down || p.lead) continue; // groups listening to a guide, and friends side by side, stand beside the path
        n++;
        if (!p.walker.waiting) speeds.push(Math.hypot(p.c.vel.x, p.c.vel.z));
        if (g.map.buildingAt(p.c.pos.x, p.c.pos.z) && !g.map.onEdge(p.c.pos.x, p.c.pos.z, undefined, 1.3)) inside++; // arcades are part of a footprint, and paths run through them
        const e = g.map.onEdge(p.c.pos.x, p.c.pos.z, 0b11111, -0.6);
        if (e && isDrivable(e.edge.cls)) road++;
      }
    });
    expect(t.errors).toEqual([]);
    expect(most).toBeGreaterThan(25);
    expect(most).toBeLessThanOrEqual(PEDS.max + 10);
    expect(median(speeds)).toBeGreaterThan(1);
    expect(median(speeds)).toBeLessThan(1.8);
    expect(inside / n).toBeLessThan(0.03);
    expect(road / n).toBeLessThan(0.15);
    expect(states.has('idle')).toBe(true); // some are standing about
  }, 120000);

  it('jump aside from a car driven at them, or get knocked down and get up again', async () => {
    const t = await boot(PLACES.westCampus), { g } = t;
    g.ai.enabled = false; t.run(0.3); g.ai.clearArea(g.player.pos, 1000);
    const e = g.map.nearestEdge(g.player.pos.x, g.player.pos.z)!, h = e.heading;
    let dived = 0, knocked = 0;
    for (let k = 0; k < 6; k++) {
      const c = g.characters.spawn({ kind: 'ped', pos: { x: e.x + Math.cos(h) * 16 - Math.sin(h) * 0.6, z: e.z + Math.sin(h) * 16 + Math.cos(h) * 0.6 } });
      t.ai.people.take(c, false);
      const p = t.ai.people.peds.get(c)!;
      p.settle('idleLook', 60);
      const v = g.vehicles.spawn('sedan', { x: e.x, z: e.z }, h, { role: 'mission' });
      let d = false, down = false;
      await live(t, 3, () => { v.controls.throttle = 1; v.vel.set(Math.cos(h) * 14, v.vel.y, Math.sin(h) * 14); v.body.setLinvel({ x: v.vel.x, y: v.vel.y, z: v.vel.z }, true); d ||= p.state === 'dive'; down ||= c.down; return false; });
      if (d) dived++;
      if (down) knocked++;
      expect(d || down).toBe(true);
      expect(c.dead).toBe(false);
      g.vehicles.remove(v);
      expect(await live(t, 8, () => !c.down)).toBe(true);
      t.ai.people.remove(c);
    }
    expect(dived).toBeGreaterThan(knocked - 1);
    expect(t.errors).toEqual([]);
  }, 60000);

  it('density follows the settings, the hour and the hour of class change', async () => {
    const t = await boot(PLACES.quad, 11.9), z = t.ai.ctx.zones;
    t.run(12);
    const noon = t.ai.people.peds.size;
    t.g.env.tod = 3.5;
    const night = z.people('campus');
    t.g.env.tod = 11.9;
    expect(night).toBeLessThan(z.people('campus') * 0.4);
    t.g.ai.density.peds = 0; t.g.ai.density.traffic = 0;
    vanish(t, 900, -1000);
    t.run(12);
    expect(noon).toBeGreaterThan(25);
    expect(t.ai.people.peds.size).toBeLessThan(4);
    expect(t.ai.traffic.cars.size).toBeLessThan(4);
  }, 60000);
});

describe('parked vehicles', () => {
  it('stand in the same slots every time, off the lanes', async () => {
    const spots = async () => { const t = await boot(PLACES.palm); t.run(6); return { t, list: [...t.g.vehicles.all].filter(v => v.role === 'parked') }; };
    const a = await spots(), b = await spots(), ids = new Map(b.list.map(v => [v.netId, v]));
    expect(a.list.length).toBeGreaterThan(8);
    expect(a.list.length).toBeLessThanOrEqual(TRAFFIC.maxParked + TRAFFIC.maxParkedBikes);
    let same = 0;
    for (const v of a.list) { const w = ids.get(v.netId); if (w) { same++; expect(w.spec.id).toBe(v.spec.id); expect(Math.hypot(w.pos.x - v.pos.x, w.pos.z - v.pos.z)).toBeLessThan(1); } }
    expect(same / a.list.length).toBeGreaterThan(0.8);
  }, 60000);
});
