import { describe, expect, it } from 'vitest';
import { boot, live, PLACES, seatPlayer } from './ai.util';

/** An empty stage: the crowd is switched off, people are added by hand. */
async function stage(place: keyof typeof PLACES = 'westCampus') {
  const t = await boot(PLACES[place]);
  t.g.ai.enabled = false;
  t.run(0.5);
  t.g.ai.clearArea(t.g.player.pos, 1000);
  t.run(0.5);
  return t;
}
describe('bad manners', () => {
  it('each one is noticed once, and not during a race or a scene', async () => {
    const t = await stage(), { g } = t, seen = () => (t.log.misdeed ?? []).map((e: any) => e.what);
    g.conduct.report('redLight', g.player.pos);
    g.conduct.report('redLight', g.player.pos);
    expect(seen()).toEqual(['redLight']);
    g.conduct.immune(5);
    g.conduct.report('stealCar', g.player.pos);
    expect(seen()).toEqual(['redLight']);
    t.run(7);
    g.conduct.report('stealCar', g.player.pos);
    expect(seen()).toEqual(['redLight', 'stealCar']);
    expect(t.errors).toEqual([]);
  });
  it('speeding and driving where people walk count; a borrowed scooter does not', async () => {
    const t = await stage(), { g } = t, v = await seatPlayer(t), seen = new Set<string>();
    g.events.on('misdeed', e => { seen.add(e.what); });
    t.run(3, () => { const h = v.heading; v.body.setLinvel({ x: Math.cos(h) * 34, y: 0, z: Math.sin(h) * 34 }, true); });
    expect(seen.has('recklessDriving')).toBe(true);
    await g.characters.alight(g.player.char, { instant: true });
    seen.clear();
    const s = g.vehicles.spawn('scooter', { x: g.player.pos.x + 2, z: g.player.pos.z }, 0, { role: 'parked' });
    s.data.ai = 'parked';
    t.run(0.2);
    await g.characters.board(g.player.char, s, 0, { instant: true });
    t.run(0.5);
    expect([...seen]).toEqual([]);
    expect(t.errors).toEqual([]);
  });
  it('nobody comes after the player, whatever they do', async () => {
    const t = await boot(PLACES.downtown), { g } = t, v = await seatPlayer(t), seen = new Set<string>();
    g.events.on('misdeed', e => { seen.add(e.what); });
    let officers = 0, sirens = 0, locked = false;
    for (let i = 0; i < 90; i++) {
      for (const k of ['stealCar', 'recklessDriving', 'pathDriving', 'redLight'] as const) g.conduct.report(k, g.player.pos);
      if (i % 9 === 0) for (const c of g.characters.all) if (c.kind === 'ped' && c.pos.distanceTo(g.player.pos) < 60) { g.events.emit('knocked', { char: c, by: v, vel: c.vel }); break; }
      await live(t, 1);
      for (const c of g.characters.all) if (c.kind === 'cop') officers++;
      for (const q of g.vehicles.all) if (q.siren || q.spec.cls === 'police') sirens++;
      locked ||= g.player.locked;
    }
    expect([...seen].sort()).toEqual(['pathDriving', 'recklessDriving', 'redLight', 'stealCar']);
    expect([officers, sirens, locked]).toEqual([0, 0, false]);
    expect(g.player.vehicle).toBe(v);
    expect(t.errors).toEqual([]);
  }, 120000);
});

describe('drivers', () => {
  const trafficCar = async (t: Awaited<ReturnType<typeof boot>>) => {
    let car: any = null;
    await live(t, 30, () => { for (const c of t.ai.traffic.cars.values()) if (c.mode === 'car' && c.mood === 'drive' && c.person?.vehicle === c.v && Math.abs(c.v.speed) > 2) { car = c; return true; } return false; });
    expect(car).toBeTruthy();
    return car as { v: any; person: any; mood: string; driver: any };
  };
  it('a stolen car puts its driver on the pavement', async () => {
    const t = await boot(PLACES.downtown), { g } = t, car = await trafficCar(t), driver = car.person;
    g.player.char.teleport(car.v.doorPoint(0));
    await g.characters.board(g.player.char, car.v, 0, { force: true, instant: true });
    await live(t, 1);
    expect(car.v.occupants[0]).toBe(g.player.char);
    expect(driver.vehicle).toBeNull();
    expect(t.ai.traffic.cars.has(car.v)).toBe(false);
    expect(t.ai.people.peds.has(driver)).toBe(true);
    expect(t.log.misdeed.some((c: any) => c.what === 'stealCar')).toBe(true);
    // nothing steers it but the player from now on
    car.v.controls.steer = 0.123;
    t.ai.fixed(1 / 60);
    expect(car.v.controls.steer).toBe(0.123);
    expect(t.errors).toEqual([]);
  }, 60000);
  it('after a crash the driver stops, gets out, complains and drives on', async () => {
    const t = await boot(PLACES.downtown), { g } = t, car = await trafficCar(t), moods = new Set<string>();
    // keep the player close by, on the pavement side
    const near = () => { const h = car.v.heading, p = car.v.pos; g.player.char.teleport(p.clone().set(p.x - Math.sin(h) * 6, p.y + 0.2, p.z + Math.cos(h) * 6)); };
    for (let i = 0; i < 6 && !moods.has('out'); i++) { near(); car.v.damage(0.05, undefined, g.player.char); await live(t, 5, () => { moods.add(car.mood); return car.mood === 'out'; }); }
    expect(moods.has('shaken')).toBe(true);
    expect(moods.has('out')).toBe(true);
    await live(t, 1);
    expect(car.person.vehicle).toBeNull();
    expect(await live(t, 30, () => car.mood === 'drive' && car.person?.vehicle === car.v)).toBe(true);
    expect(t.errors).toEqual([]);
  }, 60000);
});
