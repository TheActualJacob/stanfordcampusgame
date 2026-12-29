import { describe, expect, it } from 'vitest';
import { WANTED } from '../src/ai/config';
import { boot, live, PLACES, police, seatPlayer, vanish } from './ai.util';

describe('campus safety: escaping', () => {
  for (const stars of [1, 2, 3, 4, 5]) it(`${stars} stars can be shaken by getting out of sight`, async () => {
    const t = await boot(PLACES.westCampus), { g } = t;
    await seatPlayer(t);
    t.run(2);
    g.wanted.set(stars);
    await live(t, 8);
    expect(police(t).length).toBeGreaterThan(0);
    const states = new Set<string>();
    vanish(t, g.player.pos.x + 520, g.player.pos.z - 120);
    const lost = await live(t, WANTED.evadeSeconds[stars] * 2.5 + 15, () => { states.add(g.wanted.state); return g.wanted.stars === 0; });
    expect(lost).toBe(true);
    expect(states.has('search')).toBe(true);
    expect(t.log.busted).toBeUndefined();
    expect(t.errors).toEqual([]);
  }, 120000);

  it('swapping vehicles unseen makes the description useless', async () => {
    const t = await boot(PLACES.westCampus), { g } = t, w = t.ai.wanted;
    const v = await seatPlayer(t);
    t.run(1);
    g.wanted.set(2);
    w.sighted();
    await live(t, 1);
    vanish(t, g.player.pos.x + 520, g.player.pos.z - 120);
    await live(t, 6);
    expect(g.wanted.state).toBe('search');
    expect(w.disguised).toBe(false);
    const full = w.visibility;
    await g.characters.alight(g.player.char, { instant: true });
    const e = g.vehicles.spawn('suv', { x: v.pos.x + 8, z: v.pos.z }, 0);
    await g.characters.board(g.player.char, e, 0, { instant: true });
    await live(t, 0.5);
    expect(w.disguised).toBe(true);
    expect(w.visibility).toBeLessThan(full * 0.5);
  }, 60000);
});
