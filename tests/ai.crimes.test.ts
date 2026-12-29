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
/** Somebody standing near the player with nothing in between. */
function bystander(t: Awaited<ReturnType<typeof stage>>, r = 9) {
  const { g } = t, p = g.player.pos;
  for (let a = 0; a < 6.28; a += 0.4) {
    const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = g.map.height(x, z);
    if (g.map.buildingAt(x, z) || !t.ai.ctx.clearSight(x, y + 1.6, z, p.x, p.y + 1.2, p.z)) continue;
    const c = g.characters.spawn({ kind: 'ped', pos: { x, z } });
    t.ai.people.take(c, false);
    return { c, ped: t.ai.people.peds.get(c)! };
  }
  throw new Error('no clear spot');
}

describe('crimes and witnesses', () => {
  it('nobody around: no heat', async () => {
    const t = await stage(), { g } = t;
    g.wanted.report('hitPed', g.player.pos, 3);
    await live(t, 8);
    expect(g.wanted.heat).toBe(0);
    expect(g.wanted.stars).toBe(0);
    expect(t.log.crime[0].heat).toBe(0);
  });
  it('a witness phones it in, and can be interrupted', async () => {
    const t = await stage(), { g } = t, a = bystander(t);
    g.wanted.report('hitPed', g.player.pos);
    expect(a.ped.state).toBe('call');
    expect(g.wanted.stars).toBe(0); // the call takes a moment
    expect(await live(t, 6, () => g.wanted.stars > 0)).toBe(true);
    g.wanted.clear();
    a.ped.settle('idleLook', 60);
    t.run(1);
    g.wanted.report('assault', g.player.pos, 2);
    expect(a.ped.state).toBe('call');
    a.c.knock(a.c.pos.clone().set(1, 2, 0), 2);
    await live(t, 6);
    expect(g.wanted.stars).toBe(0);
    expect(t.errors).toEqual([]);
  });
  it('friends may splash, bump and wreck each other; bystanders count as before', async () => {
    const t = await stage(), { g } = t, p = g.player.char!, at = p.pos.clone(), y = g.map.height(at.x + 4, at.z), v = await seatPlayer(t);
    const friend = g.characters.spawn({ kind: 'remote', pos: { x: at.x + 4, y, z: at.z } }), other = g.characters.spawn({ kind: 'ped', pos: { x: at.x + 5, y, z: at.z + 2 } });
    const splash = (c: typeof friend) => g.events.emit('gadgetHit', { id: 'water', by: p, target: { kind: 'character', ref: c }, pos: c.pos.clone() } as never), crimes = () => (t.log.crime ?? []).length;
    splash(friend);
    g.events.emit('knocked', { char: friend, by: p } as never);
    g.events.emit('knocked', { char: friend, by: v } as never);
    g.events.emit('hurt', { char: friend, by: v, amount: 20 } as never);
    g.events.emit('knocked', { char: p, by: friend } as never);
    const theirs = g.vehicles.spawn('sedan', { x: at.x + 12, z: at.z }, 0, { role: 'player' });
    theirs.occupants[0] = friend;
    g.events.emit('vehicleWrecked', { vehicle: theirs, by: v } as never);
    expect(crimes()).toBe(0);
    splash(other);
    expect(crimes()).toBe(1);
    g.events.emit('knocked', { char: other, by: p } as never);
    expect(crimes()).toBe(2);
    expect(t.errors).toEqual([]);
  });
  it('an officer needs no phone', async () => {
    const t = await stage(), { g } = t;
    g.wanted.report('hitCop', g.player.pos);
    expect(g.wanted.stars).toBeGreaterThan(0);
    g.wanted.clear();
    g.wanted.immune(5);
    g.wanted.report('hitCop', g.player.pos, 5);
    expect(g.wanted.stars).toBe(0);
  });
  it('stars follow heat and events are emitted', async () => {
    const t = await stage(), { g } = t;
    for (let i = 0; i < 12; i++) { g.wanted.report('hitCop', g.player.pos); t.run(0.7); }
    expect(g.wanted.stars).toBe(5);
    expect(t.log.wanted.map((e: any) => e.stars)).toEqual([1, 2, 3, 4, 5]);
    g.wanted.set(0);
    expect(g.wanted.stars).toBe(0);
    expect(t.log.wanted.at(-1)).toEqual({ stars: 0, prev: 5 });
  });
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
    expect(t.log.crime.some((c: any) => c.crime === 'stealCar')).toBe(true);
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
