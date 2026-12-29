/** The first five minutes with the real systems: a new player does the first mission, and the UI teaches along the way. */
import { expect, it } from 'vitest'; import { headless } from './harness'; import { bot, type Rig } from './gameplay.bot'; import { driverBot } from './gameplay.driver';
import ui from '../src/ui/index'; import vehicles from '../src/vehicles/index'; import characters from '../src/characters/index'; import player from '../src/player/index'; import gadgets from '../src/gadgets/index'; import ai from '../src/ai/index'; import gameplay from '../src/gameplay/index';
import type { UiCore } from '../src/ui/core';

it('hints come one at a time, when they are needed, and stay out of the way', async () => {
  const h = await headless([vehicles, characters, player, gadgets, ai, gameplay, ui], { params: '' }), { g, input } = h, gp = (g.systems.get('gameplay') as unknown as Pick<Rig, 'gp'>).gp, core = (g.systems.get('ui') as unknown as { core: UiCore }).core;
  const tp = (p: { x: number; z: number }) => { const y = g.map.height(p.x, p.z), v = g.player.vehicle; if (v) { v.body.setTranslation({ x: p.x, y: y + .6, z: p.z }, true); v.body.setLinvel({ x: 0, y: 0, z: 0 }, true); } else g.player.char.teleport(g.player.pos.clone().set(p.x, y, p.z)); };
  // Rides like a person, and is lifted over anything it gets stuck on.
  const t = { g, input, gp, tp } as unknown as Rig, rides = driverBot(t, { pace: 9 }), jumps = bot(t); let stuck = 0, prev: unknown = null, now = 0; const shown: { id: string; at: number; obj: string }[] = [], clash: string[] = []; let line = 0, notes = 0; const crowded: string[] = [], early: string[] = [];
  const play = async (s: number, stop?: () => boolean) => { for (let i = 0; i < s * 20; i++) {
    h.run(.05); now += .05; await h.flush(); const m = gp.engine.run?.m, k = m?.hint; stuck = k && k === prev && !m!.inScene ? stuck + .05 : 0; prev = k; if (stuck > (k?.kind === 'enter' ? 9 : 26)) jumps(); else rides.step();
    const c = core.hints.current; if (c && shown.at(-1)?.id !== c.hint.id) shown.push({ id: c.hint.id, at: now, obj: core.objective ?? '' }); if (c && (core.help.tip || core.letterbox || core.cards.current)) clash.push(c.hint.id); if (/^Deliver/.test(core.objective ?? '') && core.jobRoute.pts) line += .05; const N = core.notices.list; if (N.length > notes && core.cards.current) crowded.push(N.at(-1)!.text); if (N.length && now < 2) early.push(N[0].text); notes = N.length; if (stop?.()) return;
  } };
  await play(1); g.state = 'menu'; g.setState('playing'); await play(400, () => (h.log.missionEnd?.length ?? 0) > 0); expect(h.log.missionEnd?.[0]?.passed).toBe(true); await play(45);
  const ids = shown.map(s => s.id); expect(new Set(ids).size).toBe(ids.length); expect(ids[0]).toBe('pedal'); for (const id of ['pedal', 'route', 'phone']) expect(ids).toContain(id); expect(ids.indexOf('phone')).toBe(ids.filter(i => i !== 'hands' && i !== 'gadgets').length - 1); expect(line).toBeGreaterThan(20); // three drops at once, and still a line to follow
  for (let i = 1; i < shown.length; i++) if (shown[i].id !== 'trouble') expect(shown[i].at - shown[i - 1].at).toBeGreaterThan(5); expect([...new Set(clash)]).toEqual([]); // a mission's own tip, a scene or a card always wins, within one step
  // One thing at a time: no note arrives under a card, and none in the first moments, before the opening scene.
  expect(crowded).toEqual([]); expect(early).toEqual([]);
  // The next story is a text from the person who has it, and one regular customer may write. Receipts, scores and campus events are not texts.
  const from = new Set(core.messages.items.map(m => m.from)); expect([...from]).toEqual(expect.arrayContaining(['Campus welcome desk', 'Dot'])); expect(from.size).toBeLessThanOrEqual(3); expect(core.hints.seen.has('ride')).toBe(true); expect(h.errors).toEqual([]);
}, 120000);
