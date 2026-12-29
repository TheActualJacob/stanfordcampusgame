import { describe, expect, it } from 'vitest';
import { boot, live, PLACES, police, seatPlayer } from './ai.util';
import { push } from './ai.dodge.util';

describe('campus safety keeps its hands to itself', () => {
  it('boxes a car in and follows it without ramming', async () => {
    const t = await boot(PLACES.elCamino), { g } = t, v = await seatPlayer(t);
    let hits = 0, close = 0, frames = 0;
    g.events.on('impact', e => { const o = (e.a?.ref === v ? e.b : e.b?.ref === v ? e.a : null) as { ref?: { role?: string } } | null; if (o?.ref?.role === 'police' && e.strength > 2) hits++; });
    t.ai.tasks.driveTo(v, { x: v.pos.x - 1500, z: v.pos.z - 1500 }, { aggressive: true, speed: 13 });
    await live(t, 75, () => {
      t.ai.tasks.fixed(1 / 60);
      if (v.speed > 8 && g.wanted.stars < 3) g.wanted.set(3);
      frames++;
      if (police(t).some(u => Math.hypot(u.pos.x - v.pos.x, u.pos.z - v.pos.z) < 14)) close++;
      return false;
    });
    expect(close / frames).toBeGreaterThan(0.15); // they do stay with us
    expect(hits).toBe(0);
    expect(t.log.hurt?.some((e: any) => e.char === g.player.char) ?? false).toBe(false);
    expect(t.errors).toEqual([]);
  }, 120000);

  it('officers ask, never knock anybody over, and jump clear of cars themselves', async () => {
    const t = await boot(PLACES.westCampus), { g } = t, said: string[] = [];
    g.ui.subtitle = async (who, text) => { if (who === 'Campus safety') said.push(text); };
    t.run(2);
    g.wanted.set(4);
    let knocked = false;
    g.events.on('knocked', e => { if (e.char === g.player.char) knocked = true; });
    const p = g.player.char, h = 0.4;
    await live(t, 45, () => { p.move(Math.cos(h + g.time.now * 0.5) * 4.5, Math.sin(h + g.time.now * 0.5) * 4.5); return said.length > 0; });
    expect(said.length).toBeGreaterThan(0);
    expect(knocked).toBe(false);
    // straight at one of them
    const o = [...t.ai.dispatch.officers.values()].find(q => q.state === 'foot' && q.able)!, c = o.c, car = g.vehicles.spawn('sedan', { x: c.pos.x - 28, z: c.pos.z }, 0, { role: 'mission' });
    let dodged = false, down = false;
    await live(t, 3, () => { car.heading = 0; push(car, 13); dodged ||= t.ai.evade.busy(c); down ||= c.down; return false; });
    expect(dodged || Math.abs(c.pos.z - car.pos.z) > 1.4).toBe(true);
    expect(down).toBe(false);
    expect(t.errors).toEqual([]);
  }, 90000);

  it('a gadget slows them for a few seconds and raises trouble', async () => {
    const t = await boot(PLACES.westCampus), { g } = t;
    t.run(2);
    g.wanted.set(2);
    let o: any = null;
    await live(t, 40, () => { o = [...t.ai.dispatch.officers.values()].find(q => q.state === 'foot' && q.able); return !!o; });
    expect(o).toBeTruthy();
    const heat = g.wanted.heat;
    g.events.emit('gadgetHit', { id: 'foam', pos: o.c.pos.clone(), target: { kind: 'character', ref: o.c }, by: g.player.char });
    expect(o.slowUntil).toBeGreaterThan(g.time.now + 2);
    expect(g.wanted.heat).toBeGreaterThan(heat);
    expect(o.c.down).toBe(false);
  }, 60000);
});

describe('drivers', () => {
  it('asked nicely, a driver pulls up, gets out and leaves you the car', async () => {
    const t = await boot(PLACES.downtown), { g } = t;
    let car: any = null;
    await live(t, 40, () => { for (const c of t.ai.traffic.cars.values()) if (c.mode === 'car' && c.mood === 'drive' && c.person?.vehicle === c.v && c.v.speed > 3) { car = c; return true; } return false; });
    const v = car.v, who = car.person;
    let answer: boolean | null = null;
    void g.ai.askOut!(v).then(ok => { answer = ok; });
    expect(await live(t, 25, () => answer !== null)).toBe(true);
    expect(answer).toBe(true);
    await live(t, 1);
    expect(v.occupants[0]).toBeNull();
    expect(who.down).toBe(false);
    expect(who.health).toBe(100);
    expect(who.action).toBe('wave');
    expect(t.ai.traffic.cars.has(v)).toBe(false);
    expect(await g.ai.askOut!(v)).toBe(false);
  }, 60000);
});
