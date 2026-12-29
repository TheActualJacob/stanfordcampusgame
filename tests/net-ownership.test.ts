/** Who simulates what: races for a car, crashes, players leaving, crashing or falling asleep, and the host role. */
import { expect, it } from 'vitest'; import type { Character, Vehicle } from '../src/core/types';
import { BAD_NETWORK, avatarOf, drive, flat, party, problems, twin, type Party, type Peer, others } from './net-party';

const owners = (p: Party, v: { netId: string }) => p.census().get(v.netId)?.owners ?? [];
const drivers = (p: Party, v: Vehicle) => p.peers.filter(q => q.g.player.char.vehicle?.netId === v.netId && q.g.player.char.seat === 0).map(q => q.name);
const board = (q: Peer, v: Vehicle, force = true) => q.g.characters.board(q.g.player.char, twin(q, v)!, 0, { instant: true, force });
const hosts = (p: Party) => p.peers.filter(q => q.g.net.active && q.g.net.isHost).map(q => q.name);

it('getting into a car someone else simulates moves it to the driver without a jolt', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, car = a.g.vehicles.spawn('sedan', { x: -60, z: -334 }, -1.3); await p.run(1); expect(owners(p, car)).toEqual(['P0']);
  const mine = twin(b, car)!; await board(b, car); b.t.input.throttle = 1; await p.run(4); expect(owners(p, car)).toEqual(['P1']); expect(mine.role).toBe('player'); expect(mine.speed).toBeGreaterThan(8); expect(car.remote).toBe(true); expect(car.driver).toBe(avatarOf(a, b)); expect(flat(car.pos, mine.pos)).toBeLessThan(mine.speed * .5); expect(problems(p)).toEqual([]);
});

it('steal races end with one owner and one driver, whoever simulated the car before', async () => {
  const p = await party(4, { conditions: BAD_NETWORK }), [a, b, c] = p.peers, results = new Set<string>();
  for (let round = 0; round < 16; round++) {
    const gap = [0, 40, 130, 250][round % 4], car = a.g.vehicles.spawn('sedan', { x: -60, z: -334 }, -1.3), note = `round ${round}, ${gap} ms apart`; await p.run(.8); // P0 simulates it
    const [first, second] = round & 4 ? [b, c] : [c, b]; await board(first, car); await p.run(gap / 1000); await board(second, car); await p.run(3.5); // two others jump in at (almost) the same time
    expect(owners(p, car).length, note).toBe(1); expect(drivers(p, car), note).toEqual(owners(p, car)); const winner = p.peers.find(q => q.name === owners(p, car)[0])!; results.add(winner.name);
    for (const q of p.peers) expect(twin(q, car)!.driver?.netId, note).toBe(winner.g.player.char.netId); expect(problems(p), note).toEqual([]); await winner.g.characters.alight(winner.g.player.char, { instant: true }); winner.g.vehicles.remove(twin(winner, car)!); await p.run(.8); expect(p.census().get(car.netId), note).toBeUndefined(); for (const q of [b, c]) await q.g.player.teleport(-60, -331);
  }
  expect(results.size).toBeGreaterThan(0); expect(p.peers.flatMap(q => q.t.errors)).toEqual([]);
}, 30_000);

it('a race between the owner and somebody else has one winner too', async () => {
  const p = await party(3, { conditions: BAD_NETWORK }), [a, b] = p.peers;
  for (let round = 0; round < 8; round++) {
    const car = a.g.vehicles.spawn('sedan', { x: -60, z: -334 }, -1.3), note = `round ${round}`; await p.run(.8); for (const q of round & 1 ? [b, a] : [a, b]) { await board(q, car); await p.run(round * .03); } await p.run(3.5);
    expect(owners(p, car).length, note).toBe(1); expect(drivers(p, car), note).toEqual(owners(p, car)); expect(problems(p), note).toEqual([]); const w = p.peers.find(q => q.name === owners(p, car)[0])!; await w.g.characters.alight(w.g.player.char, { instant: true }); w.g.vehicles.remove(twin(w, car)!); await p.run(.5); for (const q of [a, b]) await q.g.player.teleport(-60, -331);
  }
}, 30_000);

it('a player can be pulled out of a standing car but not out of a fast one', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, car = await drive(p, a); await p.run(4); await board(b, car); await p.run(1.5); expect(drivers(p, car)).toEqual(['P1']); expect(a.g.player.char.vehicle).toBeNull(); expect(a.notes.join()).toMatch(/took your ride/);
  const fast = await drive(p, a, 'sports'); a.t.input.throttle = 1; await p.run(4); const g = b.g.characters; await g.alight(b.g.player.char, { instant: true }); await b.g.player.teleport(twin(b, fast)!.pos.x + 3, twin(b, fast)!.pos.z); await board(b, fast); await p.run(2); expect(drivers(p, fast)).toEqual(['P0']); expect(b.notes.join()).toMatch(/taken/); expect(b.g.player.char.vehicle).toBeNull(); expect(problems(p)).toEqual([]);
});

it('hitting a remote car hard takes it over and moves it', async () => {
  const p = await party(2, { conditions: BAD_NETWORK, at: i => [-62 + i * 6, -330, -1.3] }), [a, b] = p.peers, h = b.g.player.char.heading, dir = { x: Math.cos(h), z: Math.sin(h) }, target = a.g.vehicles.spawn('compact', { x: b.g.player.pos.x + dir.x * 17, z: b.g.player.pos.z + dir.z * 17 }, h); await p.run(1); const from = target.pos.clone(), car = await drive(p, b, 'sedan', { x: b.g.player.pos.x + dir.x * 3, z: b.g.player.pos.z + dir.z * 3 }, h);
  b.t.input.throttle = 1; await p.run(5); expect(flat(from, target.pos)).toBeGreaterThan(1.5); expect(owners(p, target)).toEqual(['P1']); expect(car.speed).toBeGreaterThan(0); b.t.input.throttle = 0; b.t.input.hold('handbrake'); await p.run(20, () => twin(b, target)!.vel.length() < .05); await p.run(1.5); expect(flat(twin(b, target)!.pos, target.pos)).toBeLessThan(.1); expect(problems(p)).toEqual([]);
});

it('when somebody leaves, the nearest player keeps the surroundings alive', async () => {
  const p = await party(3, { conditions: BAD_NETWORK }), [a, b, c] = p.peers; await c.g.player.teleport(-62, -240); const cars = Array.from({ length: 6 }, (_, i) => a.g.vehicles.spawn('sedan', { x: -80 + i * 6, z: -350 }, 0, { role: 'parked' })), ped = a.g.characters.spawn({ kind: 'ped', pos: { x: -58, z: -340 } }), rider = a.g.characters.spawn({ kind: 'ped', pos: { x: -50, z: -345 } }); await a.g.characters.board(rider, cars[5], 0, { instant: true }); await p.run(1.5);
  const own = await drive(p, a); await p.run(1); a.g.net.leave(); await p.run(3); expect([others(b), others(c)]).toEqual([1, 1]); expect(hosts(p)).toEqual(['P1']); p.peers.splice(0, 1);
  for (const v of [...cars, own]) expect(owners(p, v), v.netId).toEqual(['P1']); expect(owners(p, ped)).toEqual(['P1']); expect(owners(p, rider)).toEqual(['P1']); expect(twin(b, cars[5])!.driver?.netId).toBe(rider.netId); expect(twin(c, cars[5])!.driver?.netId).toBe(rider.netId); expect(problems(p)).toEqual([]);
  expect(a.g.vehicles.all.size).toBe(7); expect([...a.g.vehicles.all].every(v => !v.remote)).toBe(true); expect([...a.g.characters.all].some(x => x.remote)).toBe(false); expect(a.g.net.active).toBe(false); // the one who left keeps their own world
});

it('a player whose tab dies is noticed, replaced as host, and nothing is orphaned', async () => {
  const p = await party(4, { conditions: BAD_NETWORK }), [a, b, c, d] = p.peers, car = a.g.vehicles.spawn('sedan', { x: -60, z: -350 }, 0), clock = () => [b, c, d].map(q => q.g.net.now()); a.g.env.setTod(18); a.g.env.setWeather('rain', 0); await p.run(2); const before = clock()[0]; p.network.frozen.add(a.transport.id); a.awake = false; p.peers.shift(); let last = clock(), back = 0; await p.run(16, () => { const t = clock(); t.forEach((x, i) => { back = Math.max(back, last[i] - x); }); last = t; });
  expect(hosts(p)).toEqual(['P1']); expect(others(b)).toBe(2); expect(owners(p, car).length).toBe(1); expect(problems(p)).toEqual([]); expect(back).toBe(0); const t = clock(); expect(Math.max(...t) - Math.min(...t)).toBeLessThan(.06); expect(t[0] - before).toBeCloseTo(16, 0); for (const q of p.peers) { expect(q.g.env.weather).toBe('rain'); expect(Math.abs(q.g.env.tod - b.g.env.tod)).toBeLessThan(.06); }
  // It was only frozen, not dead: it comes back into the same game without splitting it.
  p.network.frozen.delete(a.transport.id); a.awake = true; p.peers.unshift(a); await p.run(8); expect(hosts(p).length).toBe(1); for (const q of p.peers) expect(others(q)).toBe(3); expect(problems(p)).toEqual([]);
}, 20_000);

it('a sleeping tab hands over its surroundings and the host role, and takes part again when it wakes', async () => {
  const p = await party(3, { conditions: BAD_NETWORK }), [a, b] = p.peers, car = a.g.vehicles.spawn('sedan', { x: -60, z: -350 }, 0), ped = a.g.characters.spawn({ kind: 'ped', pos: { x: -58, z: -340 } }); await p.run(1); const run = a.net.running()!; run.sleep(true); a.awake = false; // no frames, but the one-second background timer still runs
  let n = 0; await p.run(15, () => { if (++n % 60 === 0) run.update(); }); expect(hosts(p)).toEqual(['P1']); expect(owners(p, car)).toEqual(['P1']); expect(owners(p, ped)).toEqual(['P1']); expect(others(b)).toBe(2); expect(problems(p)).toEqual([]);
  a.awake = true; run.sleep(false); a.t.input.moveY = 1; await p.run(3); a.t.input.moveY = 0; await p.run(1.5); expect(hosts(p)).toEqual(['P1']); expect(avatarOf(b, a)!.pos.distanceTo(a.g.player.char.pos)).toBeLessThan(.06); expect(problems(p)).toEqual([]);
}, 20_000);

it('the host role survives several departures in a row', async () => {
  const p = await party(5, { conditions: BAD_NETWORK }); for (let i = 1; i < 5; i++) { p.peers.shift()!.g.net.leave(); await p.run(1.5); expect(hosts(p)).toEqual(['P' + i]); for (const q of p.peers) expect(others(q)).toBe(4 - i); } expect(problems(p)).toEqual([]);
  const late = await p.add('Late', [-60, -332]); await p.run(1); expect(late.g.net.isHost).toBe(false); expect(others(late)).toBe(1);
});

it('two halves of a split game merge again under one host', async () => {
  const p = await party(5, { conditions: BAD_NETWORK }), t = p.peers.map(q => q.transport); for (const i of [0, 1]) for (const j of [2, 3, 4]) p.network.block(t[i], t[j]); await p.run(14); expect(hosts(p)).toEqual(['P0', 'P2']); expect(p.peers.map(q => others(q))).toEqual([1, 1, 2, 2, 2]);
  for (const i of [0, 1]) for (const j of [2, 3, 4]) p.network.block(t[i], t[j], false); await p.run(8); expect(hosts(p).length).toBe(1); for (const q of p.peers) expect(others(q)).toBe(4); expect(problems(p)).toEqual([]);
}, 20_000);

it('a car deleted by its owner far away goes on living next to whoever stands there', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, car = a.g.vehicles.spawn('sedan', { x: -60, z: -350 }, 0), npc = a.g.characters.spawn({ kind: 'npc', pos: { x: -61, z: -352 } }) as Character; await p.run(1); await a.g.player.teleport(-62, -120); await p.run(.5); a.g.vehicles.remove(car); a.g.characters.remove(npc); await p.run(1); expect(owners(p, car)).toEqual(['P1']); expect(p.census().get(npc.netId)).toBeUndefined(); expect(b.g.vehicles.all.size).toBe(1); expect(problems(p)).toEqual([]);
});

it('a deleted car is not brought back by a late announcement of a player who lost the race for it', async () => {
  const p = await party(4, { conditions: BAD_NETWORK }), [a, b, c, d] = p.peers, car = a.g.vehicles.spawn('sedan', { x: -70, z: -345 }, 0, { role: 'traffic' }); await p.run(1.5); const e = (q: Peer) => q.net.running()!.entities.all.get(car.netId)!, own = (q: Peer) => (q.net.running() as unknown as { ownership: { take(e: unknown): void } }).ownership;
  for (const q of [b, c, d]) p.network.block(a.transport, q.transport, true); const [first, late] = b.g.net.selfId < c.g.net.selfId ? [b, c] : [c, b]; own(first).take(e(first)); own(late).take(e(late)); await p.run(.07); first.g.vehicles.remove(twin(first, car)!); await p.run(1.5); for (const q of [b, c, d]) expect(twin(q, car), q.name).toBeUndefined();
});

it('something adopted and deleted right away does not stay behind on a third screen', async () => {
  const p = await party(3, { conditions: BAD_NETWORK }), [a, b, c] = p.peers, cars = Array.from({ length: 5 }, (_, i) => a.g.vehicles.spawn('sedan', { x: -95 + i * 6, z: -350 }, 0, { role: 'traffic' })); await p.run(1.5); a.g.net.leave(); p.peers.shift(); const mine = () => cars.map(v => twin(b, v)).filter(v => v && !v.remote);
  await p.run(3, () => mine().length === 5); expect(mine().length).toBe(5); for (const v of mine()) b.g.vehicles.remove(v!); await p.run(1); for (const v of cars) expect(twin(c, v)).toBeUndefined(); expect(problems(p)).toEqual([]);
});
