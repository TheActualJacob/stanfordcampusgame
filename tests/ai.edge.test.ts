import { describe, expect, it } from 'vitest';
import type { TrafficCar } from '../src/ai/traffic/car';
import { boot, live, PLACES, police, seatPlayer } from './ai.util';

describe('special situations', () => {
  it('traffic pulls over for a siren coming up from behind', async () => {
    const t = await boot(PLACES.elCamino), { g } = t;
    let car: TrafficCar | null = null;
    await live(t, 40, () => { for (const c of t.ai.traffic.cars.values()) if (c.mode === 'car' && c.mood === 'drive' && c.v.speed > 7 && Math.abs(c.driver.nudge) < 0.05 && c.driver.path.gates.every(q => q.start - c.driver.s > 70 || q.end < c.driver.s - 10)) { car = c; return true; } return false; });
    expect(car).toBeTruthy();
    const c = car! as TrafficCar, u = g.vehicles.spawn('cruiser', { x: c.v.pos.x, z: c.v.pos.z + 400 }, c.v.heading, { role: 'police', remote: true });
    u.siren = true;
    let gave = false, slowest = 99;
    await live(t, 5, () => { const h = c.v.heading; u.applyNet({ ...u.getNet(), p: [c.v.pos.x - Math.cos(h) * 28, c.v.pos.y, c.v.pos.z - Math.sin(h) * 28], v: [Math.cos(h) * 20, 0, Math.sin(h) * 20], f: 1 }); u.siren = true; gave ||= c.driver.pullOver > 0; slowest = Math.min(slowest, c.v.speed); return false; });
    expect(gave).toBe(true);
    expect(slowest).toBeLessThan(4);
    g.vehicles.remove(u);
    // and carries on afterwards
    expect(await live(t, 45, () => c.v.speed > 5 || !t.ai.traffic.cars.has(c.v))).toBe(true);
    expect(t.errors).toEqual([]);
  }, 60000);

  it('going indoors counts as hiding and leaves the street outside alone', async () => {
    const t = await boot(PLACES.downtown), { g } = t;
    t.run(8);
    const before = t.ai.traffic.cars.size;
    g.wanted.set(1);
    (g.interiors as { current: string | null }).current = 'cafe';
    g.player.char.teleport(g.player.pos.clone().set(4000, -500, 4000));
    await live(t, 45, () => g.wanted.stars === 0);
    expect(g.wanted.stars).toBe(0);
    expect(t.log.busted).toBeUndefined();
    expect(t.ai.traffic.cars.size).toBeGreaterThan(before * 0.4);
    expect(t.errors).toEqual([]);
  }, 60000);

  it('lays roadblocks in front of a fast car at four stars and leaves room to get by', async () => {
    const t = await boot(PLACES.elCamino), { g } = t, v = await seatPlayer(t);
    t.ai.tasks.driveTo(v, { x: v.pos.x - 1500, z: v.pos.z - 1500 }, { aggressive: true, speed: 20 });
    // the player system rewrites the pedals every frame, so put the stand-in driver's back
    const wheel = () => t.ai.tasks.fixed(1 / 60);
    let blocks = 0;
    // the chase starts on the open road: a car that has yet to get going is simply boxed in
    for (let i = 0; i < 480 && !blocks; i++) { t.run(0.25, wheel); if (v.speed > 15 && g.wanted.stars < 4) g.wanted.set(4); await t.flush(); blocks = [...t.ai.dispatch.units].filter(u => u.kind === 'roadblock').length; }
    expect(blocks).toBeGreaterThan(0);
    for (const u of t.ai.dispatch.units) if (u.kind === 'roadblock') expect(Math.hypot(u.v.pos.x - v.pos.x, u.v.pos.z - v.pos.z)).toBeGreaterThan(50);
    expect(police(t).length).toBeLessThanOrEqual(12);
    expect(t.errors).toEqual([]);
  }, 120000);
});
