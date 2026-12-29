import { describe, expect, it } from 'vitest';
import type { Character, Vehicle } from '../src/core/types';
import { boot, live, PLACES, police, seatPlayer } from './ai.util';
import { push } from './ai.dodge.util';

describe('campus safety keeps its hands to itself', () => {
  it('heads a car off, boxes it in and never drives into it', async () => {
    const t = await boot(PLACES.elCamino), { g } = t, v = await seatPlayer(t);
    let hits = 0, close = 0, frames = 0, front = 0;
    g.events.on('impact', e => { // their doing only if they were moving towards us: running into a cruiser that blocks the lane is ours
      const u = (e.a?.ref === v ? e.b?.ref : e.b?.ref === v ? e.a?.ref : null) as Vehicle | null, dx = v.pos.x - (u?.pos.x ?? 0), dz = v.pos.z - (u?.pos.z ?? 0), l = Math.hypot(dx, dz) || 1;
      if (u?.role === 'police' && e.strength > 2 && (before.get(u)?.x ?? 0) * (dx / l) + (before.get(u)?.z ?? 0) * (dz / l) > 3) hits++;
    });
    const before = new Map<Vehicle, { x: number; z: number }>();
    t.ai.tasks.driveTo(v, { x: v.pos.x - 1500, z: v.pos.z - 1500 }, { aggressive: true, speed: 13 });
    await live(t, 75, () => {
      t.ai.tasks.fixed(1 / 60);
      if (v.speed > 8 && g.wanted.stars < 3) g.wanted.set(3);
      if (t.log.busted) return true;
      if (!g.wanted.stars) return false; // not yet
      frames++;
      for (const u of police(t)) before.set(u, { x: u.vel.x, z: u.vel.z });
      if (police(t).some(u => { const dx = u.pos.x - v.pos.x, dz = u.pos.z - v.pos.z; return Math.hypot(dx, dz) < 60 && dx * v.vel.x + dz * v.vel.z > 0; })) front++;
      if (police(t).some(u => Math.hypot(u.pos.x - v.pos.x, u.pos.z - v.pos.z) < 14)) close++;
      return false;
    });
    expect(t.log.busted ? 1 : close / frames).toBeGreaterThan(0.15); // they do stay with us, or have already stopped us
    expect(front / frames).toBeGreaterThan(0.1); // and not only behind us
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
    // straight at one of them, from wherever nothing is in between
    let c = null as Character | null, h0 = 0;
    const free = (q: Character, a: number) => [-1.1, 0, 1.1].every(k => !g.physics.raycast({ x: q.pos.x - Math.cos(a) * 1.2 - Math.sin(a) * k, y: q.pos.y + 0.8, z: q.pos.z - Math.sin(a) * 1.2 + Math.cos(a) * k }, { x: -Math.cos(a), y: 0, z: -Math.sin(a) }, 30, 2 | 4 | 16));
    await live(t, 40, () => {
      for (const o of t.ai.dispatch.officers.values()) if (o.state === 'foot' && o.able && !t.ai.evade.busy(o.c)) for (let k = 0; k < 16; k++) if (free(o.c, k * 0.39)) { c = o.c; h0 = k * 0.39; o.state = 'moving'; o.c.move(0, 0); return true; } // busy for a moment: stands still
      return false;
    });
    expect(c).not.toBeNull();
    const who = c!, car = g.vehicles.spawn('sedan', { x: who.pos.x - Math.cos(h0) * 27, z: who.pos.z - Math.sin(h0) * 27 }, h0, { role: 'mission' });
    let dodged = false, down = false, touched = false;
    await live(t, 3, () => {
      const dx = who.pos.x - car.pos.x, dz = who.pos.z - car.pos.z, c1 = Math.cos(car.heading), s1 = Math.sin(car.heading);
      push(car, 13);
      dodged ||= t.ai.evade.busy(who); down ||= who.down;
      touched ||= Math.abs(dx * c1 + dz * s1) < car.spec.size[0] / 2 + 0.1 && Math.abs(dz * c1 - dx * s1) < car.spec.size[2] / 2 + 0.1;
      return false;
    });
    expect(dodged).toBe(true);
    expect(touched).toBe(false);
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
    expect(o.c.dead).toBe(false); // slipping on foam is up to the gadget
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
