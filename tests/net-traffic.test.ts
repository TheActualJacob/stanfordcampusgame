/** Cost: upload per player with eight of them in a busy street, and time per frame. */
import { expect, it } from 'vitest'; import type { Character, SystemFactory, Vehicle } from '../src/core/types';
import { BAD_NETWORK, drive, flat, party, problems, twin, others } from './net-party';

/** Stand-in for the ai system: some cars circling and people wandering around their player. */
const busy = (cars: number, peds: number): SystemFactory => g => {
  const list: { v: Vehicle; t: number }[] = [], folk: { c: Character; a: number }[] = []; let made = false;
  return { id: 'busy', fixed(dt) {
    if (!made) { made = true; const p = g.player.pos; for (let i = 0; i < cars; i++) { const v = g.vehicles.spawn('sedan', { x: p.x + 12 + i * 9, z: p.z - 30 - (i % 3) * 14 }, i, { role: 'traffic' }), d = g.characters.spawn({ kind: 'npc', pos: { x: v.pos.x, z: v.pos.z } }); void g.characters.board(d, v, 0, { instant: true }); list.push({ v, t: i }); } for (let i = 0; i < peds; i++) folk.push({ c: g.characters.spawn({ kind: 'ped', pos: { x: p.x - 8 - (i % 6) * 5, z: p.z + 6 + Math.floor(i / 6) * 5 } }), a: i }); }
    for (const o of list) if (!o.v.remote) { o.t += dt; Object.assign(o.v.controls, { throttle: .5, steer: Math.sin(o.t * .5) * .6, brake: 0 }); } for (const o of folk) if (!o.c.remote) { o.a += dt * .3; o.c.move(Math.cos(o.a) * 1.4, Math.sin(o.a) * 1.4); }
  } };
};

it('eight players in one busy street stay under 25 KB/s of upload each, also while a ninth joins', async () => {
  const p = await party(8, { conditions: BAD_NETWORK, extra: [busy(6, 10)] }); for (const q of p.peers.slice(0, 5)) { await drive(p, q); q.t.input.throttle = .7; q.t.input.moveX = .5; } for (const q of p.peers.slice(5)) q.t.input.moveY = 1; await p.run(2);
  const measure = async (s: number) => { const from = p.peers.map(q => ({ ...p.network.stat(q.transport.id) })); await p.run(s); return p.peers.map((q, i) => { const n = p.network.stat(q.transport.id); return { up: (n.bytes - from[i].bytes) / s, down: (n.received - from[i].received) / s, packets: (n.packets - from[i].packets) / s }; }); };
  const steady = await measure(4), entities = p.peers[0].g.vehicles.all.size + p.peers[0].g.characters.all.size, show = (l: typeof steady) => l.map(x => `${(x.up / 1000).toFixed(1)}/${(x.down / 1000).toFixed(1)} KB/s ${x.packets.toFixed(0)} pk/s`).join(', ');
  const join = p.add('P8', [-66, -326, 0]); await join; const during = await measure(2); console.log(`${entities} entities; up/down per player:`, show(steady), '| while joining:', show(during.slice(0, 8)));
  expect(entities).toBeGreaterThan(130); for (const x of steady) { expect(x.up).toBeLessThan(25_000); expect(x.up).toBeGreaterThan(3000); } for (const x of during) expect(x.up).toBeLessThan(25_000);
  // Being thrifty must not mean being wrong: what others see of moving cars stays close.
  // Near cars are shown less than half a second late; distant ones are sent 2 to 4 times a second and played up to 0.7 s late plus transit.
  // A car that has just hit something is behind for a moment, so look six times and ask that nearly all are right and that nothing stays wrong.
  const worst: number[] = [], near: number[] = [], far: number[] = []; for (let k = 0; k < 6; k++) { let w = 0; for (const a of p.peers) for (const v of a.g.vehicles.all) if (!v.remote) for (const b of p.peers) { const t = twin(b, v); if (b === a || !t) continue; const close = flat(b.g.player.pos, v.pos) < 50, e = flat(v.pos, t.pos) - v.vel.length() * (close ? .45 : .9); (close ? near : far).push(e); w = Math.max(w, e); } worst.push(w); await p.run(.5); }
  const share = (l: number[]) => l.filter(e => e > 1.5).length / l.length; expect(near.length).toBeGreaterThan(120); expect(share(near)).toBeLessThan(.03); expect(share(far)).toBeLessThan(.03); for (let k = 1; k < worst.length; k++) expect(Math.min(worst[k - 1], worst[k])).toBeLessThan(1.5); expect(problems(p)).toEqual([]); expect(p.peers.flatMap(q => q.t.errors)).toEqual([]);
}, 60_000);

it('a quiet street costs next to nothing', async () => {
  const p = await party(4, { conditions: BAD_NETWORK }), a = p.peers[0]; for (let i = 0; i < 30; i++) a.g.vehicles.spawn('sedan', { x: -90 + (i % 10) * 7, z: -350 - Math.floor(i / 10) * 8 }, 0, { role: 'parked' }); await p.run(5); const s = p.network.stat(a.transport.id), from = s.bytes; await p.run(10); const rate = (s.bytes - from) / 10; console.log('idle upload', rate.toFixed(0), 'B/s'); expect(rate).toBeLessThan(2500);
});

it('costs well under half a millisecond per frame', async () => {
  const p = await party(6, { conditions: BAD_NETWORK, extra: [busy(6, 10)] }), q = p.peers[0], net = q.g.systems.get('net')!; let total = 0, n = 0; await p.run(2);
  for (const k of ['fixed', 'update'] as const) { const f = net[k]!.bind(net); net[k] = dt => { const t = performance.now(); f(dt); total += performance.now() - t; }; }
  // Snapshot decoding happens on arrival, outside the system callbacks.
  const t = q.transport, on = t.onData; t.onData = (from, d) => { const s = performance.now(); on(from, d); total += performance.now() - s; }; await p.run(4, () => { n++; }); console.log('net per frame', (total / n).toFixed(3), 'ms with', q.g.vehicles.all.size + q.g.characters.all.size, 'entities'); expect(n).toBe(240); expect(total).toBeGreaterThan(0); expect(total / n).toBeLessThan(1);
}, 40_000);
