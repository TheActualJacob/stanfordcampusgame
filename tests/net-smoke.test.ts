/** The net system together with whatever vehicles, characters and player are really installed. If only this file fails, a contract between systems broke. */
import { expect, it } from 'vitest'; import { BAD_NETWORK, INSTALLED, avatarOf, drive, flat, halt, others, party, problems, twin } from './net-party';

it('hosts and joins on a perfect network', async () => { const p = await party(2, { world: INSTALLED }); expect(problems(p)).toEqual([]); expect(p.peers.map(q => q.g.net.status)).toEqual(['online', 'online']); });
it('walks, drives, parks and leaves together with the installed systems', async () => {
  const p = await party(3, { conditions: BAD_NETWORK, world: INSTALLED }), [a, b, c] = p.peers; a.t.input.moveY = 1; await p.run(2); a.t.input.moveY = 0; await p.run(2); expect(flat(avatarOf(b, a)!.pos, a.g.player.char.pos)).toBeLessThan(.15);
  const car = await drive(p, a), from = car.pos.clone(); a.t.input.throttle = .7; await p.run(4); expect(flat(from, car.pos)).toBeGreaterThan(8); expect(flat(twin(b, car)!.pos, car.pos)).toBeLessThan(car.vel.length() * .5 + 1); expect(avatarOf(c, a)!.vehicle).toBe(twin(c, car)); await halt(p, a, car); expect(twin(b, car)!.pos.distanceTo(car.pos)).toBeLessThan(.15);
  a.g.net.leave(); await p.run(3); p.peers.shift(); expect([others(b), others(c)]).toEqual([1, 1]); expect(b.g.net.isHost).toBe(true); expect(problems(p)).toEqual([]); expect(p.peers.flatMap(q => q.t.errors)).toEqual([]);
});
