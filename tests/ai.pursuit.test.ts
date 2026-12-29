import { describe, expect, it } from 'vitest';
import { boot, live, PLACES, police, seatPlayer, vanish } from './ai.util';

describe('campus safety: catching', () => {
  for (const [stars, place, limit] of [[1, 'westCampus', 45], [3, 'westCampus', 50], [5, 'palm', 50]] as const) it(`an idle player on foot is busted at ${stars} stars`, async () => {
    const t = await boot(PLACES[place]), { g } = t;
    t.run(3);
    g.wanted.set(stars);
    expect(g.wanted.state).toBe('pursuit');
    expect(await live(t, limit, () => !!t.log.busted?.length)).toBe(true);
    expect(t.log.busted.length).toBe(1);
    expect(g.wanted.stars).toBe(0);
    expect(t.errors).toEqual([]);
    // everyone goes home afterwards
    vanish(t, g.player.pos.x + 600, g.player.pos.z);
    await live(t, 8);
    expect(police(t).length).toBe(0);
    expect(t.ai.dispatch.officers.size).toBe(0);
  }, 120000);

  it('a player parked in a car is held from any side and busted', async () => {
    const t = await boot(PLACES.westCampus), { g } = t;
    await seatPlayer(t);
    t.run(3);
    g.wanted.set(2);
    let top = 0;
    expect(await live(t, 60, () => { top = Math.max(top, g.wanted.bust); return !!t.log.busted?.length; })).toBe(true);
    expect(top).toBeGreaterThan(0.5);
    expect(t.errors).toEqual([]);
  }, 120000);
});
