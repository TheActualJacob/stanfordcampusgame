/** Party games in general, and freeze tag in particular, played by bots over a bad network. */
import { expect, it } from 'vitest'; import { BAD_NETWORK, avatarOf, party, type Party, type Peer } from './net-party'; import { agree, begin, clean, closest, game, id, idle, me, metered, sees, walk } from './net-bots';
import { outside, toWorld } from '../src/net/games/fields'; import type { NetGameField } from '../src/net/api'; import { isQuiet } from '../src/core/quiet';

const others = (q: Peer, f: (role: string, state: string) => boolean) => Object.entries(game(q)!.players).filter(([k, x]) => k !== id(q) && f(x.role, x.state)).map(([k]) => k);
/** Catchers chase, runners run from the nearest catcher and free friends on the way. */
function play(q: Peer) {
  const g = game(q), m = me(q); if (!g || g.state !== 'running' || !m) return idle(q); const p = q.g.player.pos, f = g.field!;
  if (m.role === 'catcher') { const t = closest(q, others(q, (r, s) => r === 'runner' && s !== 'frozen')); return walk(q, t?.at ?? null); }
  const danger = closest(q, others(q, r => r === 'catcher')), d = danger ? Math.hypot(danger.at!.x - p.x, danger.at!.z - p.z) : 99, help = closest(q, others(q, (r, s) => r === 'runner' && s === 'frozen')); if (help && d > 9) return walk(q, help.at!);
  if (d > 14) return walk(q, null); const a = Math.atan2(p.z - danger!.at!.z, p.x - danger!.at!.x), to = { x: p.x + Math.cos(a) * 6, z: p.z + Math.sin(a) * 6 }; walk(q, outside(f, to.x, to.z) ? f : to, false);
}
/** The corner of the field that is farthest from a point. */
const far = (f: NetGameField, at: { x: number; z: number }): [number, number] => { const l = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([u, v]) => toWorld(f, u * f.l * .9, v * f.w * .9)).sort((a, b) => Math.hypot(b.x - at.x, b.z - at.z) - Math.hypot(a.x - at.x, a.z - at.z))[0]; return [l.x, l.z]; };
const everyone = (p: Party) => { for (const q of p.peers) play(q); };

it('two players: lobby, field, two rounds with swapped roles, one winner, and the way back', async () => {
  const p = await party(2, { conditions: BAD_NETWORK, at: i => [420 + i * 3, 120, 0] }), [a, b] = p.peers, from = a.g.player.pos.clone(); await begin(p, 'freeze'); const f = game(a)!.field!; expect(isQuiet(f.x, f.z, 60)).toBe(false); expect(b.notes.join('|')).toMatch(/Waiting for others/); expect(a.notes.join('|')).toMatch(/P1 opens freeze tag at .*Press interact to join/);
  for (const q of p.peers) expect(outside(f, q.g.player.pos.x, q.g.player.pos.z)).toBe(0); const first = me(a)!.role; expect([first, me(b)!.role].sort()).toEqual(['catcher', 'runner']); await agree(p);
  await p.run(60, () => { everyone(p); return game(a)!.round === 2; }); expect(game(a)!.round).toBe(2); await p.run(1); expect(me(a)!.role).not.toBe(first); const runner = first === 'catcher' ? b : a, catcher = runner === a ? b : a; expect(me(catcher)!.score).toBeGreaterThanOrEqual(4); // one catch and everybody frozen
  await p.run(80, () => { everyone(p); return game(a)!.state === 'done'; }); await p.run(1); expect(game(b)!.state).toBe('done'); await agree(p); clean(p); for (const q of p.peers) expect(q.notes.at(-1)).toMatch(/You and P\d win|P\d and you win|P\d wins|You win/);
  idle(a); expect(Math.hypot(a.g.player.pos.x - from.x, a.g.player.pos.z - from.z)).toBeGreaterThan(120); let asked = ''; a.g.ui.help = t => { asked = t ?? ''; }; await p.run(1); expect(asked).toBe('E: Go back to where you were'); a.t.input.tap('interact'); await p.run(1); expect(Math.hypot(a.g.player.pos.x - from.x, a.g.player.pos.z - from.z)).toBeLessThan(2); await p.run(30); expect(game(a)).toBeUndefined();
}, 60_000);

it('eight players: being caught holds you, a friend frees you, late guests and leavers fit in, the host may go', async () => {
  const p = await party(8, { conditions: BAD_NETWORK }), P = p.peers; await begin(p, 'freeze', P.slice(0, 7)); const roles = (g = game(P[0])!) => Object.values(g.players).map(x => x.role).sort().join(' '); expect(roles()).toBe('catcher catcher runner runner runner runner runner'); await p.run(12, () => P.every(q => game(q)?.phase === 'play')); await p.run(.5); expect(game(P[0])!.phase).toBe('play');
  const by = (q: Peer) => P.find(x => id(x) === Object.keys(game(q)!.players).find(k => game(q)!.players[k].role === 'catcher'))!, catcher = by(P[0]), runner = P.slice(0, 7).find(q => me(q)!.role === 'runner')!, friend = P.slice(0, 7).find(q => me(q)!.role === 'runner' && q !== runner)!;
  await p.run(25, () => { walk(catcher, sees(catcher, id(runner))); return me(runner)!.state === 'frozen'; }); idle(catcher); expect(me(runner)!.state).toBe('frozen'); await p.run(.5); const at = runner.g.player.pos.clone(); walk(runner, { x: at.x + 20, z: at.z }); await p.run(1.5); expect(runner.g.player.pos.distanceTo(at)).toBeLessThan(.6); expect(runner.g.player.locked).toBe(true); expect(runner.g.player.char.health).toBe(100);
  const f = game(catcher)!.field!; for (const q of P.slice(0, 7)) if (me(q)!.role === 'catcher') await q.g.player.teleport(...far(f, at)); await p.run(30, () => { walk(friend, sees(friend, id(runner))); return me(runner)!.state === 'free'; }); idle(friend); expect(me(runner)!.state).toBe('free'); await p.run(.6); walk(runner, { x: at.x + 9, z: at.z }); await p.run(1.5); expect(runner.g.player.pos.distanceTo(at)).toBeGreaterThan(2); idle(runner);
  P[7].g.net.games!.join(game(P[7])!.id); await p.run(2); expect(me(P[7])!.role).toBe('runner'); expect(outside(game(P[7])!.field!, P[7].g.player.pos.x, P[7].g.player.pos.z)).toBe(0); await agree(p);
  const was = JSON.stringify(Object.fromEntries(Object.entries(game(P[1])!.players).filter(([k]) => k !== id(P[0])).map(([k, v]) => [k, v.score]))); P[0].g.net.leave(); p.peers.shift(); expect(P[0]).not.toBe(undefined); await p.run(4); expect(game(P[0])!.state).toBe('running'); expect(JSON.stringify(Object.fromEntries(Object.entries(game(P[2])!.players).map(([k, v]) => [k, v.score])))).toBe(was); expect(Object.values(game(P[1])!.players).some(x => x.role === 'catcher')).toBe(true); await agree(p);
  const quit = p.peers.find(q => me(q)?.role === 'runner')!; quit.g.net.chat('/leave'); await p.run(1); expect(me(quit)).toBeUndefined(); expect(quit.g.player.locked).toBe(false); expect(quit.g.net.active).toBe(true); expect(avatarOf(p.peers[1], quit) ?? p.peers[1].g.player.char).toBeTruthy(); await agree(p);
}, 60_000);

it('twelve players stay within the upload budget and see the same game', async () => {
  const p = await party(12, { conditions: BAD_NETWORK, seed: 5 }); await begin(p, 'freeze'); const up = await metered(p, 45, () => everyone(p)); console.log('# 12 players, upload of the busiest', (up.mean / 1000).toFixed(1), 'KB/s, worst', (up.worst / 1000).toFixed(1)); expect(up.worst).toBeLessThan(25_000); expect(Object.values(game(p.peers[0])!.players).reduce((s, x) => s + x.score, 0)).toBeGreaterThan(2); await p.run(.7); for (const q of p.peers) idle(q); await p.run(.7); await agree(p);
}, 90_000);

it('what is not true is not accepted', async () => {
  const p = await party(3, { conditions: BAD_NETWORK }), [a, b, c] = p.peers; await begin(p, 'freeze'); await p.run(12, () => p.peers.every(q => game(q)?.phase === 'play')); await p.run(.5); const g = () => game(a)!, runners = p.peers.filter(q => me(q)!.role === 'runner'), catcher = p.peers.find(q => me(q)!.role === 'catcher')!, f = g().field!;
  const say = (q: Peer, m: object) => { const d = new TextEncoder().encode('\u0024' + JSON.stringify(m)); if (q === a) q.net.running()!.games.request(m as never); else q.net.running()!.mesh.send(id(a), d, true); }; await runners[0].g.player.teleport(f.x + f.l * .8 * Math.cos(f.h), f.z + f.l * .8 * Math.sin(f.h)); await catcher.g.player.teleport(f.x - f.l * .5 * Math.cos(f.h), f.z - f.l * .5 * Math.sin(f.h)); await runners[1].g.player.teleport(f.x, f.z); await p.run(1); const before = JSON.stringify(g().players);
  say(catcher, { op: 'act', id: g().id, what: 'catch', who: id(runners[0]) }); say(runners[0], { op: 'act', id: g().id, what: 'catch', who: id(catcher) }); say(runners[1], { op: 'act', id: g().id, what: 'free', who: id(runners[1]) }); say(b, { op: 'act', id: g().id, what: 'win' }); say(c, { op: 'cancel', id: g().id, n: 1 }); if (c !== p.peers.find(q => id(q) === g().by)) { await p.run(1); expect(JSON.stringify(g().players)).toBe(before); }
  b.g.net.games!.open('freeze'); await p.run(.6); expect([...a.g.net.games!.all.values()].length).toBe(1); // one at a time
});
