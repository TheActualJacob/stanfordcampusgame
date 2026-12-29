/** Several real games under 120 ms latency, 40 ms jitter and 5% loss: do they show the same world? */
import * as THREE from 'three'; import { expect, it } from 'vitest';
import { BAD_NETWORK, avatarOf, drive, flat, party, problems, twin, type Peer, halt } from './net-party';
import type { System, SystemFactory } from '../src/core/types'; import { Msg } from '../src/net/wire';

const yaw = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

it('walking players converge, with names, colours and health', async () => {
  const p = await party(3, { conditions: BAD_NETWORK }), [a, b, c] = p.peers; expect(p.peers.map(q => q.g.net.status)).toEqual(['online', 'online', 'online']); expect(p.peers.filter(q => q.g.net.isHost)).toEqual([a]);
  a.t.input.moveY = 1; b.t.input.moveX = 1; b.t.input.hold('sprint'); await p.run(3); a.t.input.moveY = 0; b.t.input.moveX = 0; c.g.player.char.hurt(30); await p.run(1.5);
  for (const v of p.peers) for (const w of p.peers) if (v !== w) { const twin = avatarOf(v, w)!, real = w.g.player.char; expect(twin.pos.distanceTo(real.pos)).toBeLessThan(.05); expect(yaw(twin.heading, real.heading)).toBeLessThan(.05); expect(twin.health).toBe(real.health); expect(twin.remote).toBe(true); expect(v.g.net.players.get(w.g.net.selfId)!.name).toBe(w.name); expect(twin.name).toBe(w.name); }
  expect(new Set([...a.g.net.players.values()].map(x => x.color)).size).toBe(3); expect(b.g.net.players.get(c.g.net.selfId)!.color).toBe(a.g.net.players.get(c.g.net.selfId)!.color); expect(problems(p)).toEqual([]); expect(p.peers.flatMap(q => q.t.errors)).toEqual([]);
});

it('driving looks continuous: small error against the delayed truth, no jumps', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, car = await drive(p, a); await p.run(1);
  const truth: { t: number; p: THREE.Vector3; h: number }[] = [], errors: number[] = [], lags: number[] = [], jumps: number[] = [], turns: number[] = []; let last: THREE.Vector3 | null = null, frame = 0;
  a.t.input.throttle = 1; await p.run(12, t => {
    a.t.input.moveX = Math.sin(t * 1.3) * .35; if (t > 8) { a.t.input.throttle = 0; a.t.input.brake = t < 9.5 ? .8 : 0; } frame++;
    truth.push({ t: frame / 60, p: car.pos.clone(), h: car.heading }); const v = twin(b, car); if (!v || t < 1) return; let best = Infinity, lag = 0, bh = 0; for (const s of truth) { const d = s.p.distanceTo(v.pos); if (d < best) { best = d; lag = frame / 60 - s.t; bh = s.h; } }
    errors.push(best); if (car.speed > 6) { lags.push(lag); turns.push(yaw(v.heading, bh)); } if (last) jumps.push(Math.abs(v.pos.distanceTo(last) * 60 - v.vel.length())); last = v.pos.clone();
  }); const moved = flat(truth[0].p, car.pos); expect(moved).toBeGreaterThan(60);
  const q = (l: number[], f: number) => [...l].sort((x, y) => x - y)[Math.floor((l.length - 1) * f)]; console.log('path error max', q(errors, 1).toFixed(3), 'p95', q(errors, .95).toFixed(3), 'lag median', q(lags, .5).toFixed(3), 'max', q(lags, 1).toFixed(3), 'heading p99', q(turns, .99).toFixed(3), 'speed mismatch p99', q(jumps, .99).toFixed(2), 'max', q(jumps, 1).toFixed(2));
  expect(q(errors, 1)).toBeLessThan(.6); expect(q(lags, 1)).toBeLessThan(.45); expect(q(turns, .99)).toBeLessThan(.12); expect(q(jumps, .99)).toBeLessThan(6);
  await halt(p, a, car); expect(Math.abs(car.speed)).toBeLessThan(.05); expect(twin(b, car)!.pos.distanceTo(car.pos)).toBeLessThan(.06); expect(avatarOf(b, a)!.vehicle).toBe(twin(b, car)); expect(problems(p)).toEqual([]);
});

it('a late joiner gets the full state: cars, colours, passengers, damage, time and weather', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, car = await drive(p, a, 'pickup'), parked = a.g.vehicles.spawn('ev', { x: -70, z: -345 }, .4, { role: 'parked', color: 0x123456 }); parked.damage(.4); car.siren = true; const ped = a.g.characters.spawn({ kind: 'ped', pos: { x: -58, z: -340 }, look: a.g.characters.looks[5].id });
  await b.g.characters.board(b.g.player.char, twin(b, car) ?? (await p.run(1), twin(b, car)!), 1, { instant: true }); a.g.env.setTod(21.5); a.g.env.setWeather('fog', 0); a.g.wanted.stars = 3; await p.run(1.5);
  const c = await p.add('Late', [-64, -335, 0]); await p.run(2.5); const v = twin(c, car)!, w = twin(c, parked)!, who = [...c.g.characters.all].find(x => x.netId === ped.netId)!;
  expect(v.spec.id).toBe('pickup'); expect(v.siren).toBe(true); expect(avatarOf(c, a)!.vehicle).toBe(v); expect(v.occupants[1]).toBe(avatarOf(c, b)); expect(w.color).toBe(0x123456); expect(w.health).toBeCloseTo(.6, 1); expect(w.pos.distanceTo(parked.pos)).toBeLessThan(.06); expect(yaw(w.heading, parked.heading)).toBeLessThan(.02); expect(who.look).toBe(a.g.characters.looks[5].id); expect(who.kind).toBe('ped');
  expect(c.g.env.weather).toBe('fog'); expect(Math.abs(c.g.env.tod - a.g.env.tod)).toBeLessThan(.06); expect(c.g.net.players.get(a.g.net.selfId)!.stars).toBe(3); for (const q of [b, c]) expect(Math.abs(q.g.net.now() - a.g.net.now())).toBeLessThan(.06); expect(problems(p)).toEqual([]);
});

it('actions, horns, sirens, looks and passengers show on the other side', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, me = a.g.player.char; me.play('wave'); await p.run(.6); const seen = avatarOf(b, a)!; expect(seen.netId).toBe(me.netId); me.stopAction(); const other = a.g.characters.looks[7].id; me.setLook(other); await p.run(.6); expect(seen.look).toBe(other);
  const car = await drive(p, a); a.t.input.hold('horn'); car.siren = true; car.setColor(0x00ff00); await p.run(.8); const v = twin(b, car)!; expect(v.siren).toBe(true); expect(v.color).toBe(0x00ff00); expect(v.driver).toBe(seen); await a.g.characters.alight(me); await p.run(.8); expect(seen.vehicle).toBeNull(); expect(v.driver).toBeNull(); expect(seen.pos.distanceTo(me.pos)).toBeLessThan(.1);
  a.g.vehicles.remove(car); await p.run(.6); expect(twin(b, car)).toBeUndefined(); expect(problems(p)).toEqual([]);
});

it('far things disappear, players never do, and everything comes back when they return', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, car = a.g.vehicles.spawn('sedan', { x: -70, z: -345 }, 0, { role: 'parked' }), ped = a.g.characters.spawn({ kind: 'ped', pos: { x: -58, z: -340 } }); const sees = (q: Peer, id: string) => [...q.g.vehicles.all, ...q.g.characters.all].some(x => x.netId === id); await p.run(1); expect([sees(b, car.netId), sees(b, ped.netId)]).toEqual([true, true]);
  await b.g.player.teleport(700, 500); await p.run(1.5); expect([sees(b, car.netId), sees(b, ped.netId)]).toEqual([false, false]); expect(avatarOf(a, b)!.pos.distanceTo(b.g.player.char.pos)).toBeLessThan(.2); expect(avatarOf(b, a)).toBeTruthy(); await b.g.player.teleport(-62, -335); await p.run(1.5); expect([sees(b, car.netId), sees(b, ped.netId)]).toEqual([true, true]); expect(problems(p)).toEqual([]);
});

it.each([[true, 'uneven'], [false, 'even']])('the day passes the same for everybody without constant corrections (advance: %s, an %s day)', async own => {
  // Slower around sunset, faster at night, as the lighting system does it; with `advance` it says so, without it the day is even.
  const rate = (tod: number) => (own ? (tod > 18 && tod < 20 ? .3 : tod > 21 || tod < 5 ? 2.5 : 1) : 1), move = (day: number, tod: number, s: number) => { for (let k = s; k > 0; k -= .05) tod = (tod + (Math.min(k, .05) * 24 * rate(tod)) / day) % 24; return tod; };
  const sky: SystemFactory = g => { let sets = 0; g.env.dayLength = 480; g.env.tod = 17.5; g.env.setTod = h => { sets++; g.env.tod = h; }; if (own) (g.env as { advance?: unknown }).advance = (tod: number, s: number) => move(g.env.dayLength, tod, s); return { id: 'env', update(dt) { g.env.tod = move(g.env.dayLength, g.env.tod, dt); }, get sets() { return sets; } } as System; };
  const p = await party(3, { conditions: BAD_NETWORK, extra: [sky] }), [a, b, c] = p.peers, sent = () => a.net.running()!.mesh.sentByType[Msg.World] ?? 0; await p.run(3); const was = sent(), sets = [b, c].map(q => (q.g.systems.get('env') as unknown as { sets: number }).sets), one = JSON.stringify({ tod: 17.123456789, day: 480, w: 'clear', at: 12345.678 }).length * 2; let worst = 0;
  await p.run(100, () => { for (const q of [b, c]) worst = Math.max(worst, Math.abs(q.g.env.tod - a.g.env.tod) % 23.5); }); expect(worst).toBeLessThan(.07); expect((sent() - was) / one).toBeLessThan(13); expect(Math.max(...[b, c].map((q, i) => (q.g.systems.get('env') as unknown as { sets: number }).sets - sets[i]))).toBeLessThan(4); expect(a.g.env.tod).toBeGreaterThan(own ? 18.5 : 22);
}, 40_000);
