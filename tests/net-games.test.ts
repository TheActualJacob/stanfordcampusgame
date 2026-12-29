/** What players do to each other, chat commands, and the shared races, golden bike and deliveries. */
import * as THREE from 'three'; import { expect, it } from 'vitest'; import type { Character } from '../src/core/types'; import type { GameChange, NetGame } from '../src/net/api';
import { BAD_NETWORK, avatarOf, drive, party, problems, twin, type Peer } from './net-party';

const only = (q: Peer) => [...q.g.net.games!.all.values()][0] as NetGame | undefined, id = (q: Peer) => q.g.net.selfId;

it('gadget shots appear on the other side, from the shooter and nowhere else', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, seen: { id: string; from: THREE.Vector3; by: Character }[] = []; b.g.gadgets.fireRemote = (i, from, _d, by) => { seen.push({ id: i, from: from.clone(), by }); };
  const me = a.g.player.char, at = me.pos.clone().setY(me.pos.y + 1.4), dir = new THREE.Vector3(1, 0, 0); a.g.events.emit('gadgetFired', { id: 'balloon', from: at, dir, by: me }); a.g.events.emit('gadgetFired', { id: 'balloon', from: at.clone().setX(500), dir, by: me }); a.g.events.emit('gadgetFired', { id: 'balloon', from: at, dir, by: avatarOf(a, b)! }); await p.run(.6);
  expect(seen.length).toBe(2); expect(seen[0].by).toBe(avatarOf(b, a)); expect(seen[0].from.distanceTo(at)).toBeLessThan(.05); expect(seen[1].from.distanceTo(at)).toBeLessThan(.5);
});

it('knocking down or hurting another player is felt by them, once', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, target = avatarOf(a, b)!, me = b.g.player.char; target.knock(new THREE.Vector3(5, 2, 0)); await p.run(.5); expect(me.down).toBe(true); expect(b.t.log.knocked!.length).toBe(1); await p.run(5); expect(me.down).toBe(false); expect(a.t.log.knocked!.length).toBe(1);
  target.hurt(20, a.g.player.char); await p.run(.6); expect(me.health).toBe(80); expect(target.health).toBe(80); expect(b.t.log.hurt!.at(-1)!.by).toBe(avatarOf(b, a)); await p.run(1); expect(me.health).toBe(80); // no echo back and forth
  const car = await drive(p, b); await p.run(1); twin(a, car)!.damage(.25, undefined, a.g.player.char); await p.run(.6); expect(car.health).toBeCloseTo(.75, 2); expect(twin(a, car)!.health).toBeCloseTo(.75, 1); expect(problems(p)).toEqual([]);
});

it('no other player can knock us out by message, because that would cost our money and mission', async () => {
  const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, me = b.g.player.char; for (let i = 0; i < 40; i++) { avatarOf(a, b)!.hurt(30, a.g.player.char); await p.run(.25); } expect(me.health).toBeLessThan(40); expect(me.health).toBeGreaterThanOrEqual(1); expect(me.dead).toBe(false); expect(b.t.log.ko ?? []).toEqual([]);
});

it('chat reaches everybody, with names, and commands stay local', async () => {
  const p = await party(3, { conditions: BAD_NETWORK }), [a, b, c] = p.peers; b.g.net.chat('  meet at the   tower '); await p.run(.6); for (const q of [a, b, c]) expect(q.t.log.chat).toEqual([{ from: id(b), name: 'P1', text: 'meet at the tower' }]); b.g.net.chat('/who'); b.g.net.chat('/nonsense'); b.g.net.chat('/race'); b.g.net.chat('/join'); b.g.net.chat('/stop'); await p.run(.6); expect(a.t.log.chat!.length).toBe(1); expect(b.notes.join('|')).toMatch(/Here: you, P0, P2.*Commands.*waypoint.*Nothing to join.*Nothing is running/);
  b.g.settings.name = 'New name'; await p.run(2); expect(a.g.net.players.get(id(b))!.name).toBe('New name'); expect(avatarOf(c, b)!.name).toBe('New name');
});

it('a race runs from lobby to finish with checkpoints checked by the host', async () => {
  const p = await party(3, { conditions: BAD_NETWORK }), [a, b, c] = p.peers, seen: GameChange[] = []; c.g.net.games!.on((_g, ch) => { seen.push(ch); }); b.g.net.games!.race([[-62, -220], [-62, -120], [40, -120]], { title: 'Around <b>the</b> block', countdown: 4 }); await p.run(1); const g = only(c)!;
  expect(g.title).toBe('Around ‹b›the‹/b› block'); expect(g.state).toBe('lobby'); expect(g.by).toBe(id(b)); c.g.net.chat('/join'); await p.run(1); expect(Object.keys(only(a)!.players).sort()).toEqual([id(b), id(c)].sort()); expect(c.g.ui.waypoint).toBeFalsy();
  await p.run(3.5); expect(p.peers.map(q => only(q)!.state)).toEqual(['running', 'running', 'running']); b.net.running()!.mesh.send(id(a), new TextEncoder().encode('\u0024' + JSON.stringify({ op: 'step', id: g.id, n: 1 })), true); await p.run(1); expect(only(a)!.players[id(b)].step).toBe(0); // claims a checkpoint from afar
  for (const [x, z] of [[-62, -220], [-62, -120], [40, -120]]) { await b.g.player.teleport(x, z); await p.run(1.4); if (x !== 40) { await c.g.player.teleport(x + 5, z); await p.run(1.2); } } expect(only(c)!.players[id(b)].finished).toBeGreaterThan(0); await c.g.player.teleport(40, -120); await p.run(2); const end = p.peers.map(q => only(q)!); expect(end.map(x => x.state)).toEqual(['done', 'done', 'done']); expect(end[2].players[id(c)].finished).toBeGreaterThan(end[2].players[id(b)].finished); expect(seen[0]).toBe('new'); expect(seen.at(-1)).toBe('done'); expect(seen).toContain('start');
});

it('tag counts the seconds on the golden bike and survives the host leaving', async () => {
  const p = await party(3, { conditions: BAD_NETWORK }), [a, b, c] = p.peers, near = b.g.player.pos; b.g.net.games!.tag({ x: near.x + 3, z: near.z }, { goal: 8 }); await p.run(1.5); const veh = only(b)!.veh, bike = [...b.g.vehicles.all].find(v => v.netId === veh)!; expect(bike.spec.id).toBe('bicycle'); await b.g.characters.board(b.g.player.char, bike, 0, { instant: true }); await p.run(4); expect(only(c)!.holder).toBe(id(b)); expect(only(a)!.players[id(b)].score).toBeGreaterThan(2);
  a.g.net.leave(); p.peers.shift(); await p.run(3); expect(p.peers.map(q => q.g.net.isHost)).toEqual([true, false]); expect(only(c)!.players[id(b)].score).toBeGreaterThan(3); await p.run(5); expect(p.peers.map(q => only(q)!.state)).toEqual(['done', 'done']); expect(only(c)!.players[id(b)].score).toBeGreaterThanOrEqual(8); expect(problems(p)).toEqual([]);
});

it('co-op deliveries give each order to one player and end when all are done', async () => {
  const p = await party(3, { conditions: BAD_NETWORK }), [, b, c] = p.peers; b.g.net.games!.delivery([{ x: -62, z: -300, label: 'Two pizzas' }, { x: 0, z: -300, label: 'Soup' }]); await p.run(1); const gid = only(b)!.id; b.g.net.games!.takeOrder(gid, 0); c.g.net.games!.takeOrder(gid, 0); c.g.net.games!.takeOrder(gid, 1); await p.run(1); const o = () => only(c)!.orders; expect(o().filter(x => x.by).length).toBe(2); expect(o()[1].by).toBe(id(c)); const first = o()[0].by === id(b) ? b : c;
  c.g.net.games!.deliverOrder(gid, 1); await p.run(1); expect(o()[1].done).toBe(false); await c.g.player.teleport(0, -300); await p.run(1); c.g.net.games!.deliverOrder(gid, 1); await p.run(1); expect(o()[1].done).toBe(true); await first.g.player.teleport(-62, -300); await p.run(1); first.g.net.games!.deliverOrder(gid, 0); await p.run(1); expect(only(b)!.state).toBe('done'); expect(only(b)!.players[id(c)].score).toBeGreaterThan(0);
  const cash = p.peers.map(q => q.g.economy.cash); expect(new Set(cash).size).toBe(1); // games never pay anybody by themselves
});
