/** Every button of every room pressed once, with gameplay installed: something happens, it looks right, and the player is free again afterwards. */
import * as THREE from 'three'; import { expect, it } from 'vitest'; import { headless } from './harness'; import { floor } from './interiors-floor';
import vehicles from '../src/vehicles/index'; import characters from '../src/characters/index'; import player from '../src/player/index'; import gameplay from '../src/gameplay/index'; import interiors from '../src/interiors/index'; import { ENTRIES } from '../src/interiors/doors';
const TAKEN: Record<string, string[]> = { dorm: ['shelf'], flat: ['shelf'], office: ['board'], library: ['desk'] }; // gameplay puts its own button there
it.each(Object.keys(ENTRIES))('%s: every button does what it says', async id => {
  const d = ENTRIES[id].door, t = await headless([vehicles, characters, player, gameplay, interiors], { at: [d.x + Math.cos(d.heading) * 2, d.z + Math.sin(d.heading) * 2, d.heading] }), g = t.g, c = g.player.char; let help = '', menu: string | null = null, notes = 0, sounds: string[] = []; let shot: unknown = null;
  g.ui.help = s => { help = s ?? ''; }; g.ui.notify = () => { notes++; }; g.ui.menu = o => { menu = o.title; return { close() { menu = null; o.onClose?.(); }, refresh() {} } as never; }; const play = g.audio.play.bind(g.audio); g.audio.play = (n, o) => { sounds.push(n); return play(n, o); }; const cam = g.player.camera.shot.bind(g.player.camera); g.player.camera.shot = s => { shot = s; return cam(s); };
  const run = async (s: number, until?: () => boolean) => { for (let i = 0; i < s * 10; i++) { t.run(.1); await new Promise(r => setTimeout(r, until ? 12 : 0)); if (until?.()) return; } }; g.env.setTod(14); (g.systems.get('gameplay') as unknown as { gp: { kit: { state: { d: { owned: string[] } } } } }).gp.kit.state.d.owned.push('home:evgr'); await run(1); let done = false; void g.interiors.enter(id).then(() => (done = true)); await run(20, () => done); await run(.5);
  const { plan: p, origin: o } = g.interiors.room!, cells = floor(p), press = async () => { t.input.tap('interact'); await run(.6); };
  for (const s of p.spots) {
    if (s.deed === 'lift' || TAKEN[id]?.includes(s.id)) continue; const near = cells.map(q => ({ q, d: Math.hypot(q[0] - s.at[0], q[1] - s.at[2]) })).sort((m, n) => m.d - n.d), { q } = near.find(n => n.d > near[0].d + .2)!; c.teleport(new THREE.Vector3(q[0] + o.x, o.y + .02, q[1] + o.z), 0); g.player.camera.yaw = Math.atan2(s.at[2] - q[1], s.at[0] - q[0]); await run(.3);
    const at = `${id} ${s.id}`, was = c.pos.clone(), tod = g.env.tod, on = g.interiors.light!(); menu = null; notes = 0; sounds = []; shot = null; expect(help, at).toMatch(/^E: /); await press();
    const free = () => { expect(g.player.locked, at + ' lets go').toBe(false); expect(shot, at).toBe(null); expect(c.pos.y - o.y, at).toBeLessThan(.2); };
    switch (s.deed) {
      case 'sit': { const w = s.stand ?? s.at; expect(['sit', 'study'], at).toContain(c.action); await run(1.5); expect(Math.hypot(c.pos.x - o.x - w[0], c.pos.z - o.z - w[2]), at + ' stays on the seat').toBeLessThan(.12); expect(c.pos.y - o.y - w[1], at + ' sits on it, not on the table').toBeLessThan(.06); expect(help, at).toBe('E: Get up'); await press(); expect(c.action, at).toBe(null); expect(c.pos.distanceTo(was), at).toBeLessThan(.3); free(); break; }
      case 'lamp': { await run(8); expect(g.interiors.light!(), at).toBe(!on); expect(help, at).toContain(on ? 'on' : 'off'); await press(); await run(8); expect(g.interiors.light!(), at).toBe(on); break; }
      case 'sleep': await run(8, () => !g.player.locked); expect(Math.abs((g.env.tod - tod + 24) % 24 - 8), at).toBeLessThan(.3); free(); break;
      case 'wear': case 'shop': case 'garage': expect(menu, at).not.toBe(null); break;
      case 'coffee': expect(c.action, at).toBe('drink'); await run(4); free(); break;
      default: if (s.shot) { expect(shot, at).not.toBe(null); expect(help, at).toBe('E: Step back'); await press(); free(); } else { expect(notes, at).toBeGreaterThan(0); free(); }
    }
  }
  expect(t.errors).toEqual([]);
}, 90_000);
