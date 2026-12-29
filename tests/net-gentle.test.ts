/** Players cannot harm each other: gadgets, cars and messages leave everybody's health, feet and paint alone. */
import * as THREE from 'three'; import { expect, it } from 'vitest'; import { BAD_NETWORK, avatarOf, drive, flat, halt, party, problems, twin, type Peer } from './net-party';
const id = (q: Peer) => q.g.net.selfId, hit = (body: object) => new TextEncoder().encode('\u0023' + JSON.stringify(body));

it('whatever is done to another player costs them nothing but a step aside', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, target = avatarOf(a, b)!, me = b.g.player.char, was = me.pos.clone();
  target.hurt(40, a.g.player.char); target.knock(new THREE.Vector3(8, 4, 0)); await p.run(1); expect(me.health).toBe(100); expect(me.down).toBe(false); expect(target.down).toBe(false); expect(b.t.log.knocked ?? []).toEqual([]); expect(flat(me.pos, was)).toBeGreaterThan(.3); expect(flat(me.pos, was)).toBeLessThan(2);
  const n = me.netId, send = (k: string, extra: object = {}) => a.net.running()!.mesh.send(id(b), hit({ n, k, v: [20, 9, 20], a: 100, ...extra }), true); for (let i = 0; i < 30; i++) { send('hurt'); send('knock'); await p.run(.1); } expect(me.health).toBe(100); expect(me.dead).toBe(false); expect(b.t.log.ko ?? []).toEqual([]); expect(b.t.log.hurt ?? []).toEqual([]); expect(flat(me.pos, was)).toBeLessThan(10);
  await p.run(1.5); me.hurt(30, null); expect(me.health).toBe(70); me.knock(new THREE.Vector3(2, 2, 0)); expect(me.down).toBe(true); // our own clumsiness still counts
  b.g.net.leave(); a.g.net.leave(); expect(Object.hasOwn(a.g.player.char, 'hurt')).toBe(true); a.g.player.char.hurt(10, b.g.player.char); expect(a.g.player.char.health).toBe(90);
});

it('a player who is driven into steps aside and walks on', async () => {
  const p = await party(2, { conditions: BAD_NETWORK, at: i => (i ? [-62, -330, 0] : [-92, -330, 0]) }), [a, b] = p.peers, me = b.g.player.char, car = await drive(p, a, 'sedan', { x: -90, z: -330 }, 0); me.move(0, 0); a.t.input.throttle = 1; let felt = 0; b.g.events.on('impact', () => felt++);
  await p.run(4, () => { if (twin(b, car)!.pos.x > me.pos.x + 6) return true; }); b.g.events.emit('impact', { a: { kind: 'vehicle', ref: twin(b, car) }, b: { kind: 'character', ref: me }, pos: me.pos.clone(), strength: 12 }); me.knock(new THREE.Vector3(9, 3, 0), 3); me.hurt(60, twin(b, car)!); await p.run(1); expect(me.health).toBe(100); expect(me.down).toBe(false); expect(b.t.log.knocked ?? []).toEqual([]);
});

it('two players\' cars push each other softly: no damage, no wall, no ghosts afterwards', async () => {
  const p = await party(2, { conditions: BAD_NETWORK, at: i => [-110 + i * 60, -330, i * Math.PI] }), [a, b] = p.peers, one = await drive(p, a, 'sedan', { x: -110, z: -330 }, 0), two = await drive(p, b, 'sedan', { x: -60, z: -330 }, Math.PI); await p.run(1); a.t.input.throttle = b.t.input.throttle = .7;
  let hardest = 0, last = one.vel.x, near = 99, sensed = 0; await p.run(4, () => { hardest = Math.max(hardest, Math.abs(one.vel.x - last)); last = one.vel.x; near = Math.min(near, flat(one.pos, twin(a, two)!.pos)); sensed += +twin(a, two)!.body.collider(0).isSensor(); if (one.pos.x > -80) a.t.input.throttle = 0; if (two.pos.x < -90) b.t.input.throttle = 0; });
  expect(near).toBeLessThan(5); expect(sensed).toBeGreaterThan(5); expect(hardest * 60).toBeLessThan(60); expect(one.health).toBe(1); expect(two.health).toBe(1); await halt(p, a, one); await halt(p, b, two); expect(flat(one.pos, two.pos)).toBeGreaterThan(1.8);
  await a.g.characters.alight(a.g.player.char, { instant: true }); await p.run(1); expect(twin(a, two)!.body.collider(0).isSensor()).toBe(false); // solid again for people on foot
  twin(a, two)!.damage(.4, undefined, a.g.player.char); await p.run(1); expect(two.health).toBe(1); two.damage(.1, undefined, avatarOf(b, a)!); expect(two.health).toBe(1); two.damage(.1); expect(two.health).toBeCloseTo(.9); expect(problems(p)).toEqual([]);
});

it('a resting car is pushed along by a gentle shove', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, van = await drive(p, a, 'van', { x: -110, z: -330 }, 0), cart = await drive(p, b, 'golfcart', { x: -98, z: -330 }, 0); await halt(p, b, cart); const x = cart.pos.x; a.t.input.throttle = .35; await p.run(3.5); a.t.input.throttle = 0; await halt(p, a, van); expect(cart.pos.x).toBeGreaterThan(x + .8); expect(cart.health).toBe(1);
});

it('traffic and passers-by of another player still react to us', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, ped = b.g.characters.spawn({ kind: 'ped', pos: { x: -50, z: -330 } }), car = b.g.vehicles.spawn('sedan', { x: -45, z: -320 }, 0, { role: 'parked' }); await p.run(1.5);
  const other = [...a.g.characters.all].find(c => c.netId === ped.netId)!; other.knock(new THREE.Vector3(3, 2, 0)); await p.run(.6); expect(ped.down).toBe(true); twin(a, car)!.damage(.25, undefined, a.g.player.char); await p.run(.6); expect(car.health).toBeCloseTo(.75, 2);
});

it('nobody is pulled out of a car they have only just entered, and a blow hands over a car nobody saw coming', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, car = await drive(p, a); await p.run(.5); await b.g.characters.board(b.g.player.char, twin(b, car)!, 0, { instant: true, force: true }); await p.run(1.5); expect(a.g.player.char.vehicle).toBe(car); expect(b.g.player.char.vehicle).toBeNull(); expect(problems(p)).toEqual([]);
  const mine = await drive(p, b, 'sedan', { x: -40, z: -330 }), parked = a.g.vehicles.spawn('sedan', { x: -36, z: -326 }, 0, { role: 'parked' }); await p.run(1); expect(twin(b, parked)!.remote).toBe(true); b.g.events.emit('impact', { a: { kind: 'vehicle', ref: mine }, b: { kind: 'vehicle', ref: twin(b, parked) }, pos: mine.pos.clone(), strength: 6 }); await p.run(1); expect(twin(b, parked)!.remote).toBe(false); expect(parked.remote).toBe(true); expect(problems(p)).toEqual([]);
});
