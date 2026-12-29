/** Friends and rooms: whoever enters the same place stands in the same room, on every screen, over a bad network. */
import * as THREE from 'three'; import { expect, it } from 'vitest'; import { avatarOf, BAD_NETWORK, INSTALLED, party, type Peer } from './net-party'; import interiors from '../src/interiors/index'; import { ENTRIES } from '../src/interiors/doors';
const D = ENTRIES.cafe.door, near = (i: number): [number, number, number] => [D.x + Math.cos(D.heading) * (2 + i), D.z + Math.sin(D.heading) * (2 + i), D.heading];
it('two friends in the cafe see each other, a third one outside sees nobody pop up in the street', async () => {
  const p = await party(3, { world: INSTALLED, extra: [interiors], at: near, conditions: BAD_NETWORK }), [a, b, c] = p.peers, go = async (q: Peer, f: Promise<unknown>) => { let done = false; void f.then(() => (done = true)); await p.run(12, () => done); expect(done, q.name).toBe(true); };
  // the timers inside the rooms are real ones
  const breathe = async (s: number) => { for (let i = 0; i < s * 5; i++) { await p.run(.2); await new Promise(r => setTimeout(r, 0)); } }; const enter = async (q: Peer) => { let done = false; void q.g.interiors.enter('cafe').then(() => (done = true)); for (let i = 0; i < 60 && !done; i++) await breathe(.2); expect(done).toBe(true); expect(q.g.interiors.current).toBe('cafe'); }; void go;
  await enter(a); await enter(b); expect(a.g.interiors.room!.origin.toArray()).toEqual(b.g.interiors.room!.origin.toArray()); a.g.player.camera.yaw = -Math.PI / 2 - .8; a.t.input.moveY = 1; await breathe(1.2); a.t.input.moveY = 0; await breathe(1.5);
  const seen = avatarOf(b, a)!; expect(seen).toBeTruthy(); expect(seen.pos.distanceTo(a.g.player.char.pos)).toBeLessThan(.4); expect(a.g.player.char.pos.distanceTo(b.g.player.char.pos)).toBeGreaterThan(.5);
  const far = avatarOf(c, a); if (far) expect(far.pos.y).toBeLessThan(-100); // on the outside he is under the ground, not standing in the street
  // the staff belongs to each player alone and is not sent to anybody
  const staff = (q: Peer) => [...q.g.characters.all].filter(x => x.data.room).length; expect(staff(a)).toBeGreaterThan(1); expect(Math.abs(staff(b) - staff(a))).toBeLessThan(2); expect(staff(c)).toBe(0); expect([...c.g.characters.all].length).toBeLessThanOrEqual(3);
  let out = false; void a.g.interiors.exit().then(() => (out = true)); for (let i = 0; i < 60 && !out; i++) await breathe(.2); await breathe(1.5); const back = avatarOf(c, a)!; expect(back.pos.y).toBeGreaterThan(0); expect(Math.hypot(back.pos.x - D.x, back.pos.z - D.z)).toBeLessThan(4); void THREE;
}, 90_000);
