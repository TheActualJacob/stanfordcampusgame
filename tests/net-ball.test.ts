/** Cart ball: one ball, one owner at a time, no jumps, goals that everybody agrees on. */
import * as THREE from 'three'; import { expect, it } from 'vitest'; import { BAD_NETWORK, party, type Party, type Peer } from './net-party'; import { agree, begin, clean, game, id, idle, me, metered, steer } from './net-bots'; import { toField, toWorld } from '../src/net/games/fields'; import type { SharedBall } from '../src/net/games/shared-ball';

const ball = (q: Peer) => q.net.running()!.games.ball as SharedBall, owners = (p: Party) => p.peers.filter(q => ball(q)?.mine);
/** Where this player sees the ball. */
const seen = (q: Peer, out = new THREE.Vector3()) => { const b = ball(q); out.copy(b.pos); return b.mine ? out.add(b.offset) : out; };
/** Line up behind the ball with the goal in front, then drive through it; every third player keeps goal. */
function play(q: Peer) {
  const g = game(q), m = me(q), v = q.g.player.vehicle; if (!g || !m || !v || (g.phase !== 'play' && g.phase !== 'golden')) return idle(q); const f = g.field!, s = seen(q), bv = ball(q).vel, b = toField(f, s.x + bv.x * .35, s.z + bv.z * .35), dir = m.team ? -1 : 1, mates = Object.keys(g.players).filter(k => g.players[k].team === m.team).sort(), n = mates.indexOf(id(q)), c = toField(f, v.pos.x, v.pos.z);
  if (n === 2) { steer(q, toWorld(f, -dir * (f.l - 4), Math.max(-6, Math.min(6, b.v))), .7); return; }
  const gu = dir * f.l - b.u, gv = -b.v, gl = Math.hypot(gu, gv) || 1, au = gu / gl, av = gv / gl, cu = b.u - c.u, cv = b.v - c.v, d = Math.hypot(cu, cv) || 1, straight = (cu * au + cv * av) / d; if (straight > .9 || (straight > .6 && d < 5)) { steer(q, toWorld(f, b.u + au * 2, b.v + av * 2)); return; }
  const side = cu * av - cv * au > 0 ? -1 : 1, back = straight > 0 ? 9 : 5, u = Math.max(-f.l - 3, Math.min(f.l + 3, b.u - au * back - av * side * (straight > 0 ? 0 : 6))), w = Math.max(-f.w - 3, Math.min(f.w + 3, b.v - av * back + au * side * (straight > 0 ? 0 : 6))); steer(q, toWorld(f, u, w), .9);
}
/** Whoever owns the ball gets it at this place on the field, rolling along it. */
function shoot(p: Party, u: number, v: number, speed: number) { const o = owners(p)[0], b = ball(o) as unknown as { pos: THREE.Vector3; vel: THREE.Vector3; put(): void }, f = game(o)!.field!, at = toWorld(f, u, v); b.pos.set(at.x, o.g.map.height(at.x, at.z) + 1.55, at.z); b.vel.set(Math.cos(f.h) * speed, 0, Math.sin(f.h) * speed); b.put(); }
/** A handover may be under way; it is over within a second. */
const settled = async (p: Party) => { await p.run(1, () => owners(p).length === 1); expect(owners(p).length).toBe(1); };
/** The same owner on every screen for a while. Two carts that both touch the ball hand it to and fro, and what `shoot` does would get lost in between. */
const calm = async (p: Party) => { let n = 0; await p.run(4, () => { n = new Set(p.peers.map(q => `${ball(q).owner}/${ball(q).epoch}`)).size === 1 ? n + 1 : 0; return n > 20; }); };
/** What a player would notice: how long the ball had no or two owners, the largest jump on any screen, and how far apart the screens are. */
function watch(p: Party) {
  let odd = 0; const s = { oddFor: 0, jump: 0, how: '', apart: 0, changes: 0 }, last = new Map<Peer, THREE.Vector3>(); let owner = '', phase = '';
  return { s, step() {
    const n = owners(p).length; odd = n === 1 ? 0 : odd + 1 / 60; s.oddFor = Math.max(s.oddFor, odd); if (n === 1) { const o = owners(p)[0].name; if (o !== owner) { s.changes++; owner = o; } } const g = game(p.peers[0]), moved = g?.phase !== phase; phase = g?.phase ?? '';
    for (const q of p.peers) { const b = ball(q); if (!b) continue; const l = last.get(q), at = seen(q); if (l && !moved && game(q)!.phase === 'play' && g?.phase === 'play') { const j = at.distanceTo(l) - Math.max(b.vel.length(), 4) / 60; if (j > s.jump) { s.jump = j; s.how = `${q.name} ${b.mine ? 'owns' : 'sees'} ${l.toArray().map(x => x.toFixed(1))} > ${at.toArray().map(x => x.toFixed(1))} v ${b.vel.length().toFixed(1)}`; } } last.set(q, at); }
    const o = owners(p)[0]; if (o && n === 1 && g?.phase === 'play' && g.phaseEnd - o.g.net.now() > 0) for (const q of p.peers) if (q !== o && game(q)!.phase === 'play') s.apart = Math.max(s.apart, seen(q).distanceTo(ball(o).pos) - ball(o).vel.length() * .5);
  } };
}

it('two players: carts in team colours, kick-off, goals, and an end with everything put away', async () => {
  const p = await party(2, { conditions: BAD_NETWORK, at: i => [30 + i * 3, -200, 0] }), [a, b] = p.peers; await begin(p, 'ball'); expect(game(a)!.field!.name).toBe('The Oval'); await p.run(1.5); for (const q of p.peers) { const v = q.g.player.vehicle!; expect(v.spec.id).toBe('golfcart'); expect(v.remote).toBe(false); expect(q.g.player.locked).toBe(true); expect(Math.sign(toField(game(a)!.field!, v.pos.x, v.pos.z).u)).toBe(me(q)!.team ? 1 : -1); } expect(a.g.player.vehicle!.color).not.toBe(b.g.player.vehicle!.color); await agree(p);
  const at = ball(a).pos.clone(); await p.run(2); expect(ball(b).pos.distanceTo(at)).toBeLessThan(.4); expect(owners(p).length).toBe(1); await p.run(8, () => game(a)!.phase === 'play'); const w = watch(p); await p.run(60, () => { for (const q of p.peers) play(q); w.step(); }); console.log('# two players', JSON.stringify(w.s), 'goals', game(a)!.teams.join(':'));
  expect(w.s.oddFor).toBeLessThan(.7); expect(w.s.jump).toBeLessThan(.3); expect(w.s.changes).toBeGreaterThan(3); expect(a.g.player.char.health).toBe(100); expect(b.g.player.vehicle?.health ?? 1).toBeGreaterThan(.8); for (const q of p.peers) idle(q);
  // Orange scores until the game is over; each goal counts once and is followed by a kick-off with the ball in the middle.
  for (let k = 0; k < 6 && game(a)!.state !== 'done'; k++) {
    await p.run(15, () => game(a)!.phase === 'play'); await p.run(.5); const f = game(a)!.field!, was = game(a)!.teams[0]; for (let i = 0; i < 4 && game(b)!.phase === 'play'; i++) { await calm(p); shoot(p, f.l - 6, 2, 14); await p.run(3, () => game(b)!.phase === 'goal'); } expect(game(b)!.phase).toBe('goal'); expect(game(b)!.teams[0]).toBe(was + 1); if (game(a)!.teams[0] >= 5) { await p.run(6, () => game(a)!.state === 'done'); break; }
    await p.run(6, () => game(b)!.phase === 'ready'); await p.run(1); for (const q of p.peers) { expect(Math.hypot(ball(q).pos.x - f.x, ball(q).pos.z - f.z)).toBeLessThan(.3); expect(q.g.player.vehicle!.vel.length()).toBeLessThan(.5); } }
  expect(game(a)!.state).toBe('done'); expect(game(a)!.teams[0]).toBe(5); await p.run(1.5); for (const q of p.peers) expect(q.notes.join('|')).toContain('Orange wins'); expect(game(b)!.state).toBe('done'); await agree(p); clean(p); for (const q of p.peers) expect(q.g.player.vehicle).toBeNull();
}, 90_000);

it('six players: one owner at a time, a steady ball on every screen, and it survives its owner and the host leaving', async () => {
  const p = await party(6, { conditions: BAD_NETWORK, seed: 11 }); await begin(p, 'ball'); await p.run(10, () => game(p.peers[0])!.phase === 'play'); const w = watch(p); await p.run(40, () => { for (const q of p.peers) play(q); w.step(); }); console.log('# six players', JSON.stringify(w.s), 'goals', game(p.peers[0])!.teams.join(':')); expect(w.s.oddFor).toBeLessThan(.7); expect(w.s.jump).toBeLessThan(.3); expect(w.s.changes).toBeGreaterThan(5);
  await p.run(12, () => game(p.peers[0])!.phase === 'play'); const o = owners(p).find(q => !q.g.net.isHost) ?? p.peers[3]; idle(o); o.g.net.leave(); p.peers.splice(p.peers.indexOf(o), 1); await p.run(2, () => { for (const q of p.peers) play(q); }); await settled(p); const teams = Object.values(game(p.peers[1])!.players).map(x => x.team); expect(Math.abs(teams.filter(t => !t).length - teams.filter(t => t).length)).toBeLessThan(2);
  p.peers.shift()!.g.net.leave(); const before = game(p.peers[0])!.teams.join(); await p.run(4, () => { for (const q of p.peers) play(q); }); await p.run(1); await settled(p); expect(game(p.peers[0])!.state).toBe('running'); expect(game(p.peers[0])!.teams.join() >= before).toBe(true); for (const q of p.peers) idle(q); await p.run(1); await agree(p); for (const q of p.peers) expect([...q.g.vehicles.all].filter(v => v.netId.startsWith('pg:')).length).toBe(4);
}, 90_000);

it('twelve players, two late, stay within the upload budget', async () => {
  const p = await party(12, { conditions: BAD_NETWORK, seed: 8 }); await begin(p, 'ball', p.peers.slice(0, 10)); for (const q of p.peers.slice(10)) q.g.net.games!.join(game(q)!.id); await p.run(10, () => game(p.peers[0])!.phase === 'play'); const w = watch(p), up = await metered(p, 30, () => { for (const q of p.peers) play(q); w.step(); }); console.log('# twelve players', JSON.stringify(w.s), (up.mean / 1000).toFixed(1), 'KB/s, worst', (up.worst / 1000).toFixed(1)); expect(up.worst).toBeLessThan(25_000); expect(w.s.oddFor).toBeLessThan(.8); expect(w.s.jump).toBeLessThan(.3); for (const q of p.peers) idle(q); await p.run(1); await agree(p); expect(Object.values(game(p.peers[0])!.players).filter(x => x.team === 0).length).toBe(6);
}, 90_000);
