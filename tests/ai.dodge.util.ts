/** Drives the player's car straight at people, again and again, and counts who gets touched. */
import type { Character, Vehicle } from '../src/core/types';
import { expect, it } from 'vitest';
import { boot, PLACES, seatPlayer } from './ai.util';

export type Where = 'pavement' | 'crossing' | 'crowd';
export interface Tally { attempts: number; /** attempts in which the player's car reached somebody */ touched: number; knocked: number; dodged: number; /** steps of a jump that went through a wall */ intoWall: number; /** people touched by another car meanwhile */ intoTraffic: number; /** or by a bicycle or scooter */ brushed: number; /** people on foot who lost health */ hurt: number; /** riders who lost health falling off, which is up to the vehicles system */ riders: number; crashed: number; slowest: number; notes: string[] }
/** Hold a vehicle at a speed along its nose, whatever its pedals and its physics think of that. */
export function push(v: Vehicle, speed: number) {
  const x = Math.cos(v.heading) * speed, z = Math.sin(v.heading) * speed, y = Math.min(0, v.body.linvel().y);
  v.body.setLinvel({ x, y, z }, true); v.vel.set(x, y, z); v.speed = speed;
}
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const rolls = new Map<Character, () => void>();
/** Stand-in for Character.dodge of the finished characters system: a leap of 2.2 m that rolls on to 3.3 m, or a hop of 1.45 m, and no steering meanwhile. */
function teach(t: Awaited<ReturnType<typeof boot>>) {
  t.g.events.on('characterSpawn', c => {
    if (c.dodge) return;
    const move = c.move.bind(c);
    let until = -1, up = -1;
    c.move = (x, z) => { if (t.g.time.now >= until) move(x, z); };
    c.dodge = (d, how = 'step') => {
      if (c.down || c.vehicle || t.g.time.now < up) return false;
      const l = Math.hypot(d.x, d.z) || 1, x = d.x / l, z = d.z / l, fast = how === 'dive' ? 4.8 : 3.6;
      until = t.g.time.now + (how === 'dive' ? 0.95 : 0.4); up = until + (how === 'dive' ? 0.3 : 0.02);
      move(x * fast, z * fast);
      if (how === 'dive') rolls.set(c, () => { if (t.g.time.now > until - 0.48) { move(x * 2.2, z * 2.2); rolls.delete(c); } });
      return true;
    };
  });
}

/** `aim`: the car keeps turning towards its target until this close, then goes straight on. */
export async function hunt(place: keyof typeof PLACES, where: Where, attempts: number, o: { mps?: number; aim?: number; spec?: string; seed?: number; /** give people the dodge() of the finished characters system */ dodge?: boolean } = {}): Promise<{ t: Awaited<ReturnType<typeof boot>>; r: Tally }> {
  const mps = o.mps ?? 13.4, aim = o.aim ?? 12, t = await boot(PLACES[place], 12), { g } = t, r: Tally = { attempts: 0, touched: 0, knocked: 0, dodged: 0, intoWall: 0, intoTraffic: 0, brushed: 0, hurt: 0, riders: 0, crashed: 0, slowest: 99, notes: [] };
  for (let i = 0; i < (o.seed ?? 0); i++) t.ai.ctx.rnd();
  if (o.dodge) teach(t);
  g.ai.density.peds = 1.6;
  t.run(14);
  await t.flush();
  const v = await seatPlayer(t, o.spec ?? 'sedan'), home = v.pos.clone(), hx = v.spec.size[0] / 2, hz = v.spec.size[2] / 2;
  g.wanted.immune(1e9);
  let live = false;
  g.events.on('knocked', e => {
    if (!live) return;
    const p = e.char, hit = (q: Vehicle) => { const x = p.pos.x - q.pos.x, z = p.pos.z - q.pos.z, a = x * Math.cos(q.heading) + z * Math.sin(q.heading), b = z * Math.cos(q.heading) - x * Math.sin(q.heading); return Math.abs(a) < q.spec.size[0] / 2 + 1 && Math.abs(b) < q.spec.size[2] / 2 + 0.7; };
    if (hit(v)) r.knocked++; else if ([...g.vehicles.all].some(q => q.spec.size[2] > 1 && Math.abs(q.speed) > 1 && hit(q))) r.intoTraffic++; else r.brushed++;
  });
  const rode = new WeakMap<Character, number>();
  g.events.on('vehicleExit', e => { rode.set(e.char, g.time.now); });
  g.events.on('hurt', e => { if (e.char.vehicle || g.time.now - (rode.get(e.char) ?? -9) < 3) r.riders++; else r.hurt++; });
  const last = new Map<Character, { x: number; y: number; z: number }>();
  (g.events.on as (k: string, f: (e: { char: Character; gap: number }) => void) => void)('dodged', () => { r.dodged++; });
  let crash = false;
  g.events.on('impact', e => { const o = (e.a?.ref === v ? e.b : e.b?.ref === v ? e.a : null) as { kind?: string } | null; if (o && o.kind !== 'character' && o.kind !== 'ground' && e.strength > 2) crash = true; });
  const clear = (x: number, z: number, h: number, len: number) => [-1, 0, 1].every(k => !g.physics.raycast({ x: x - Math.sin(h) * k, y: g.map.height(x, z) + 0.8, z: z + Math.cos(h) * k }, { x: Math.cos(h), y: 0, z: Math.sin(h) }, len, 2 | 4 | 16, v.body));
  const people = () => [...g.characters.all].filter(c => c.kind === 'ped' && !c.vehicle && !c.down && Math.hypot(c.pos.x - home.x, c.pos.z - home.z) < 105);
  const fits = (c: Character) => {
    const near = people().filter(q => q !== c && q.pos.distanceTo(c.pos) < 4).length, e = g.map.onEdge(c.pos.x, c.pos.z, 0b11_1111, 0);
    return where === 'crowd' ? near >= 2 : where === 'crossing' ? !!e : !e;
  };
  for (let tries = 0; r.attempts < attempts && tries < attempts * 40; tries++) {
    const list = people().filter(fits);
    if (!list.length) { v.teleport(home, 0); t.run(1); continue; }
    const c = list[Math.floor(t.ai.ctx.rnd() * list.length)], h0 = t.ai.ctx.rnd() * Math.PI * 2, far = 34, x = c.pos.x - Math.cos(h0) * far, z = c.pos.z - Math.sin(h0) * far;
    if (g.map.buildingAt(x, z) || !clear(x, z, h0, far + 6) || Math.abs(g.map.height(x, z) - c.pos.y) > 2.5) continue;
    if ([...g.characters.all].some(q => q.kind !== 'player' && !q.vehicle && Math.hypot(q.pos.x - x, q.pos.z - z) < 7) || [...g.vehicles.all].some(q => q !== v && Math.hypot(q.pos.x - x, q.pos.z - z) < 8)) continue; // no appearing on top of anybody
    r.attempts++; crash = false;
    v.teleport(c.pos.clone().set(x, g.map.height(x, z) + 0.05, z), h0);
    v.vel.set(0, 0, 0);
    v.controls.handbrake = false;
    const before = r.knocked, hit = new Set<Character>();
    let lined = true;
    live = true;
    let gone = false;
    t.run(3, () => {
      if (crash) { gone = true; return true; } // hit a wall or another car: that is a different accident
      for (const f of rolls.values()) f();
      const dx = c.pos.x - v.pos.x, dz = c.pos.z - v.pos.z, d = Math.hypot(dx, dz);
      if (d < aim) lined = false;
      const turn = lined ? angle(Math.atan2(dz, dx) - v.heading) * 4 : 0;
      v.controls.throttle = 0.6; v.controls.brake = 0; v.controls.steer = 0;
      v.body.setAngvel({ x: 0, y: -turn, z: 0 }, true);
      const f = v.body.linvel(), sp = Math.hypot(f.x, f.z), k = r.knocked > before ? sp : mps; // hold the speed, unless somebody was touched
      if (r.knocked > before) r.slowest = Math.min(r.slowest, sp);
      push(v, k);
      for (const q of g.characters.all) {
        if (q.kind === 'player' || q.vehicle) continue;
        if (t.ai.evade.busy(q)) { // did this step of the jump go through a wall?
          const a0 = last.get(q), sx = a0 ? q.pos.x - a0.x : 0, sz = a0 ? q.pos.z - a0.z : 0, l = Math.hypot(sx, sz);
          if (a0 && l > 0.01 && l < 1 && g.physics.raycast({ x: a0.x, y: a0.y + 1, z: a0.z }, { x: sx / l, y: 0, z: sz / l }, l, 2)) r.intoWall++;
          last.set(q, { x: q.pos.x, y: q.pos.y, z: q.pos.z });
        } else last.delete(q);
        const px = q.pos.x - v.pos.x, pz = q.pos.z - v.pos.z, a = px * Math.cos(v.heading) + pz * Math.sin(v.heading), b = pz * Math.cos(v.heading) - px * Math.sin(v.heading);
        if (Math.abs(a) < hx + 0.1 && Math.abs(b) < hz + 0.1 && Math.abs(q.pos.y - v.pos.y) < 2) hit.add(q);
      }
    });
    if (gone && !hit.size && r.knocked === before) { r.attempts--; r.crashed++; } else if (hit.size || r.knocked > before) { r.touched++; r.notes.push(`${where} ${c.pos.x.toFixed(0)},${c.pos.z.toFixed(0)} heading ${h0.toFixed(1)}: ${hit.size} in the box, ${r.knocked - before} pushed`); }
    live = false;
    v.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    v.vel.set(0, 0, 0);
    Object.assign(v.controls, { throttle: 0, handbrake: true });
    t.run(0.6);
    await t.flush();
  }
  return { t, r };
}

/** docs/PLAY.md, rule 1: fewer than one contact in a hundred attempts, over the three files that call this. */
export function noContact(where: Where, runs: [keyof typeof PLACES, number][]) {
  it(`nobody on a ${where} is touched by a car driven straight at them at 30 mph`, async () => {
    let attempts = 0, dodged = 0, others = 0, brushed = 0, riders = 0;
    for (const [i, [place, n]] of runs.entries()) {
      const { t, r } = await hunt(place, where, n, { dodge: i % 2 === 1, spec: i % 2 ? 'suv' : 'sedan', seed: 40 + i });
      expect(r.touched, r.notes.join('; ')).toBe(0);
      expect(r.hurt).toBe(0);
      expect(r.intoWall).toBe(0);
      expect(t.errors).toEqual([]);
      attempts += r.attempts; dodged += r.dodged; others += r.intoTraffic; brushed += r.brushed; riders += r.riders;
    }
    console.log(`${where}: ${attempts} attempts, ${dodged} people got out of the way, ${others} touched by other cars, ${brushed} by bicycles and scooters, ${riders} riders hurt in falls`);
    expect(attempts).toBeGreaterThanOrEqual(30);
    expect(dodged).toBeGreaterThan(attempts); // they did have to move
    expect(others).toBe(0); // nobody jumps in front of somebody else
  }, 240000);
}
