/** Peers are untrusted and networks are bad: garbage, floods, impersonation, blocked pairs, reconnects, versions, full rooms. */
import { describe, expect, it } from 'vitest'; import { rng } from '../src/core/rng';
import { BitWriter } from '../src/net/bits'; import { blankCharacter, blankVehicle, writeCharacter, writeSpawn, writeVehicle } from '../src/net/codec'; import { Msg, packJson } from '../src/net/wire'; import { PROTOCOL } from '../src/net/config'; import { createNet } from '../src/net/net';
import { headless } from './harness'; import vehicles from '../src/vehicles/index'; import characters from '../src/characters/index'; import player from '../src/player/index';
import { BAD_NETWORK, avatarOf, drive, flat, party, problems, twin, type Peer } from './net-party';

const random = rng(99), raw = (q: Peer, to: Peer, data: Uint8Array, reliable = true) => q.transport.send(to.transport.id, data, reliable);
/** Everything about a game that a hostile peer must never be able to change. */
const private_ = (q: Peer) => JSON.stringify([q.g.economy.cash, q.g.settings, q.g.player.char.look, q.g.player.char.kind, q.g.wanted.stars]);
const spawnOp = (netId: string, o: { epoch?: number; avatar?: boolean; handle?: number; spec?: string } = {}) => {
  const w = new BitWriter().uint(Msg.Entities, 8), s = new BitWriter(); if (o.avatar) writeCharacter(s, { ...blankCharacter(), p: [-62, 5, -330] }); else writeVehicle(s, { ...blankVehicle(), p: [-62, 5, -320] });
  writeSpawn(w, o.handle ?? 900, netId, o.epoch ?? 0, o.avatar ? { kind: 'c', char: 'player', look: 'look1', name: '<b>x', avatar: true, veh: '', seat: 0 } : { kind: 'v', spec: o.spec ?? 'sedan', color: 1, role: 'traffic', locked: false, lights: 'auto' }, s.finish()); return w.finish();
};

describe('hostile peers', () => {
  it('garbage of every message type changes nothing, breaks nothing and gets its sender ignored', async () => {
    const p = await party(3, { conditions: BAD_NETWORK }), [a, b, evil] = p.peers, car = await drive(p, a), before = [a, b].map(private_); a.t.input.throttle = .5; let sent = 0;
    await p.run(5, () => { for (const to of [a, b]) for (let k = 0; k < 2; k++) { const d = new Uint8Array(1 + Math.floor(random() * 200)); for (let i = 0; i < d.length; i++) d[i] = random() * 256; d[0] = Math.floor(random() * 40); if (d[0] === Msg.Bye) continue; raw(evil, to, d, random() < .5); sent++; } });
    expect(sent).toBeGreaterThan(1000); expect([a, b].map(private_)).toEqual(before); expect([...a.t.errors, ...b.t.errors]).toEqual([]); expect(a.net.running()!.mesh.up(evil.g.net.selfId)).toBe(false); expect(a.g.net.players.size).toBe(1); a.t.input.throttle = 0; a.t.input.hold('handbrake'); await p.run(4); expect(twin(b, car)!.pos.distanceTo(car.pos)).toBeLessThan(.1); for (const q of [a, b]) for (const v of q.g.vehicles.all) expect(Number.isFinite(v.pos.lengthSq())).toBe(true);
  });
  it('real messages with flipped bytes never throw or put anything at a non-finite place', async () => {
    const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers; await drive(p, a); a.t.input.throttle = 1; a.t.input.moveX = .4; const send = a.transport.send.bind(a.transport);
    a.transport.send = (to, d, r) => { if (random() < .1 && d[0] >= 20) { d = d.slice(); d[1 + Math.floor(random() * (d.length - 1))] = random() * 256; } send(to, d, r); }; await p.run(6); expect(b.t.errors).toEqual([]); for (const v of [...b.g.vehicles.all, ...b.g.characters.all]) { expect(Number.isFinite(v.pos.lengthSq())).toBe(true); expect(Math.abs(v.pos.x)).toBeLessThan(2801); }
  });
  it('nobody can become, move, take or remove another player', async () => {
    const p = await party(3, { conditions: BAD_NETWORK }), [a, b, evil] = p.peers, id = a.g.player.char.netId, car = await drive(p, a); a.t.input.throttle = 1; await p.run(3); const own = (n: string, e: number, o: string) => packJson(Msg.Own, [{ n, e, o }]);
    for (const m of [spawnOp(id, { avatar: true, epoch: 50 }), own(id, 60, evil.g.net.selfId), packJson(Msg.Claim, { n: id, why: 'drive' }), packJson(Msg.Claim, { n: car.netId, why: 'drive' }), packJson(Msg.Claim, { n: car.netId, why: 'hit' }), packJson(Msg.Hello, { v: PROTOCOL, id: a.g.net.selfId, name: 'P0', inc: 5, ack: false, host: a.g.net.selfId, term: 9, n: 3, peers: [] })]) for (const to of [a, b]) raw(evil, to, m);
    await p.run(1.5); expect(a.g.player.char.remote).toBe(false); expect(a.g.player.char.vehicle).toBe(car); expect(car.remote).toBe(false); expect(avatarOf(b, a)!.netId).toBe(id); expect(b.net.running()!.entities.all.get(id)!.owner).toBe(a.g.net.selfId); expect(twin(b, car)!.driver).toBe(avatarOf(b, a)); expect(p.census().get(id)!.owners).toEqual(['P0']);
    // Writing itself in as the owner without asking works for an instant at most; the driver insists.
    raw(evil, a, own(car.netId, 5, evil.g.net.selfId)); raw(evil, b, own(car.netId, 5, evil.g.net.selfId)); await p.run(2); expect(car.remote).toBe(false); expect(b.net.running()!.entities.all.get(car.netId)!.owner).toBe(a.g.net.selfId);
  });
  it('floods of entities, chat, damage and shots are capped', async () => {
    const p = await party(2, { conditions: { latency: 20, jitter: 0, loss: 0 } }), [a, evil] = p.peers; let n = 0; await p.run(3, () => { for (let k = 0; k < 4; k++) { raw(evil, a, spawnOp('evil' + n, { handle: 1000 + n })); n++; } }); expect(n).toBeGreaterThan(700); expect(a.g.vehicles.all.size).toBeLessThanOrEqual(200);
    const q = await party(2, { conditions: { latency: 20, jitter: 0, loss: 0 } }), [c, bad] = q.peers, chats = () => c.t.log.chat?.length ?? 0; for (let i = 0; i < 60; i++) raw(bad, c, packJson(Msg.Chat, { t: 'spam ' + i })); await q.run(.5); expect(chats()).toBeLessThanOrEqual(9); expect(chats()).toBeGreaterThan(3); expect(evil.t.errors).toEqual([]);
  });
  it('unknown models, looks and hostile text are neutralised', async () => {
    const p = await party(2, { conditions: { latency: 20, jitter: 0, loss: 0 } }), [a, evil] = p.peers; for (const [i, spec] of ['constructor', '__proto__', 'nope'].entries()) raw(evil, a, spawnOp('weird' + i, { handle: 800 + i, spec })); evil.g.settings.name = '<img src=x onerror=alert(1)>'; evil.g.net.chat('<script>x</script>\u202e hello'); evil.g.player.char.look = '<look>'; await p.run(2.5);
    expect(a.g.vehicles.all.size).toBe(0); expect(a.net.running()!.mesh.up(evil.g.net.selfId)).toBe(true); const seen = a.g.net.players.get(evil.g.net.selfId)!; expect(seen.name).not.toMatch(/[<>]/); expect(seen.char!.name).toBe(seen.name); const chat = a.t.log.chat!.at(-1)!; expect(chat.text).toBe('‹script›x‹/script› hello'); expect(chat.from).toBe(evil.g.net.selfId); expect(chat.name).not.toMatch(/[<>]/); expect(a.t.errors).toEqual([]);
  });
  it('time, weather and the player list only come from the host', async () => {
    const p = await party(3, { conditions: { latency: 20, jitter: 0, loss: 0 } }), [a, b, evil] = p.peers, w = b.g.env.weather; for (const to of [a, b]) { raw(evil, to, packJson(Msg.World, { tod: 3, day: 60, w: 'fog', at: 0 })); raw(evil, to, packJson(Msg.Roster, { term: 1, host: evil.g.net.selfId, members: [{ id: evil.g.net.selfId, order: 0, slot: 0 }] })); } await p.run(1); expect([a.g.env.weather, b.g.env.weather]).toEqual([w, w]); expect(p.peers.map(q => q.g.net.isHost)).toEqual([true, false, false]); expect(b.g.net.players.size).toBe(2);
  });
  it('messages of other systems arrive as plain data under their own type only', async () => {
    const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, got: unknown[] = []; const off = a.g.net.on('shop:buy', (d, from) => got.push([d, from])); b.g.net.send('shop:buy', { n: 1, s: '<b>' }); b.g.net.send('other', 5); raw(b, a, packJson(Msg.App, ['shop:buy', { __proto__x: 1 }, 'extra'])); await p.run(1); expect(got).toEqual([[{ n: 1, s: '<b>' }, b.g.net.selfId]]); off(); b.g.net.send('shop:buy', 1, a.g.net.selfId); await p.run(1); expect(got.length).toBe(1);
  });
});

describe('bad networks', () => {
  it('two players whose networks refuse a direct connection play through a third', async () => {
    const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers; const c = await p.add('P2', [-64, -334, 0]); p.network.block(b.transport, c.transport); await p.run(6); expect(b.net.running()!.mesh.links.get(c.g.net.selfId)!.via).toBe(a.g.net.selfId);
    const car = await drive(p, c); c.t.input.throttle = 1; await p.run(3); expect(flat(twin(b, car)!.pos, car.pos)).toBeLessThan(car.speed * .8); c.t.input.throttle = 0; c.t.input.hold('handbrake'); await p.run(4); expect(twin(b, car)!.pos.distanceTo(car.pos)).toBeLessThan(.08); c.g.net.chat('hello over there'); await p.run(1); expect(b.t.log.chat!.at(-1)).toMatchObject({ text: 'hello over there', name: 'P2' }); expect(problems(p)).toEqual([]);
    // The relay leaves: the two lose each other, but both games go on.
    p.peers.splice(0, 1); a.g.net.leave(); await p.run(8); expect([b.g.net.active, c.g.net.active]).toEqual([true, true]); expect([b.g.net.players.size, c.g.net.players.size]).toEqual([0, 0]); expect(c.g.player.char.vehicle).toBe(car); expect(car.remote).toBe(false); expect([...b.t.errors, ...c.t.errors]).toEqual([]);
  }, 20_000);
  it('a short outage goes unnoticed, a long one ends in a clean reunion', async () => {
    const p = await party(3, { conditions: BAD_NETWORK }), [a, b, c] = p.peers, car = await drive(p, b), cut = (on: boolean) => { p.network.block(a.transport, b.transport, on); p.network.block(c.transport, b.transport, on); }; await p.run(1); cut(true); await p.run(1.5); cut(false); await p.run(3); expect(a.t.log.playerLeave ?? []).toEqual([]); expect(problems(p)).toEqual([]);
    cut(true); b.t.input.throttle = 1; await p.run(12); expect(a.g.net.players.size).toBe(1); expect(b.g.net.players.size).toBe(0); expect(b.g.net.active).toBe(true); b.t.input.throttle = 0; b.t.input.hold('handbrake'); cut(false); await p.run(8); for (const q of p.peers) expect(q.g.net.players.size).toBe(2); expect(p.peers.filter(q => q.g.net.isHost).length).toBe(1); expect(problems(p)).toEqual([]); expect(b.g.player.char.vehicle).toBe(car); expect(car.remote).toBe(false); expect(twin(a, car)!.pos.distanceTo(car.pos)).toBeLessThan(.1); expect(avatarOf(c, b)!.vehicle).toBe(twin(c, car));
  }, 20_000);
  it('the thirteenth player is told that the game is full', async () => {
    const p = await party(12, { conditions: BAD_NETWORK }); for (const q of p.peers) expect(q.g.net.players.size).toBe(11); expect(new Set([...p.peers[0].g.net.players.values()].map(x => x.color)).size).toBe(11); await expect(p.add('P12', [-70, -320, 0])).rejects.toThrow('full'); const last = p.peers.pop()!; expect(last.g.net.status).toBe('error'); expect(last.g.net.error).toMatch(/full/); expect(last.g.net.active).toBe(false); expect(problems(p)).toEqual([]);
    p.peers.pop()!.g.net.leave(); await p.run(1); expect((await p.add('P13', [-70, -320, 0])).g.net.players.size).toBe(11);
  }, 30_000);
  it('another version is refused with a clear message, an empty room too', async () => {
    const p = await party(1), odd = p.network.transport(); odd.onPeer = id => odd.send(id, packJson(Msg.Hello, { v: PROTOCOL + 1, id: 'aaaaaaaa', name: 'New', inc: 1, ack: false, host: 'aaaaaaaa', term: 1, n: 1, peers: [] }), true); await odd.open('BCDFG'); p.code = 'BCDFG'; const late = p.add('Old', [-62, -330]).catch((e: Error) => e.message); void late; await p.run(30); expect(p.peers[1].g.net.error).toMatch(/different version/); expect(p.peers[1].g.net.active).toBe(false);
    let why = ''; p.peers[1].g.net.join('XXXXX').catch((e: Error) => { why = e.message; }); await p.run(27); expect(why).toMatch(/No game found/); await expect(p.peers[1].g.net.join('nonsense!')).rejects.toThrow('valid'); expect(p.peers[0].g.net.active).toBe(true);
  }, 20_000);
});

describe('offline', () => {
  it('nothing touches the network and nothing changes until somebody hosts or joins', async () => {
    let opened = 0; const t = await headless([vehicles, characters, player, g => createNet(g, { transport: () => { opened++; throw new Error('no network here'); } })]), n = t.g.net; const v = t.g.vehicles.spawn('sedan', { x: -60, z: -334 }, 0); await t.g.characters.board(t.g.player.char, v, 0, { instant: true }); t.input.throttle = 1; t.run(3); n.chat('hi'); n.send('x', 1); n.leave();
    expect(opened).toBe(0); expect([n.active, n.isHost, n.status, n.room, n.players.size, n.link!(), n.games]).toEqual([false, true, 'offline', null, 0, null, undefined]); expect(v.speed).toBeGreaterThan(5); expect(v.netId.startsWith(n.selfId)).toBe(true); expect(n.now()).toBeGreaterThan(0); expect(t.errors).toEqual([]);
    await expect(n.host()).rejects.toThrow('no network'); expect([n.active, n.status, n.error]).toEqual([false, 'error', 'no network here']); t.run(1); expect(v.speed).toBeGreaterThan(8); expect(t.errors).toEqual([]);
  });
  it('leaving puts the world back to normal and allows joining again', async () => {
    const p = await party(2, { conditions: BAD_NETWORK }), [a, b] = p.peers, car = await drive(p, a); await p.run(1); expect(b.g.vehicles.all.size).toBe(1); b.g.net.leave(); await p.run(1); expect(b.g.vehicles.all.size).toBe(0); expect(b.g.characters.all.size).toBe(1); expect(b.g.net.players.size).toBe(0); expect(a.g.net.players.size).toBe(0); let ok = false; void b.g.net.join(p.code).then(() => { ok = true; }); await p.run(4); expect(ok).toBe(true); expect(avatarOf(b, a)!.vehicle).toBe(twin(b, car)); expect(problems(p)).toEqual([]);
  });
});
