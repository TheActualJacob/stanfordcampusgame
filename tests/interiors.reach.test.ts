/** Every button in every room can be found: the player is walked round each point on the floor he can really get to. Once with the rooms alone, once with gameplay, which takes over some of the points. */
import * as THREE from 'three'; import { describe, expect, it } from 'vitest'; import { headless, type Headless } from './harness';
import vehicles from '../src/vehicles/index'; import characters from '../src/characters/index'; import player from '../src/player/index'; import gameplay from '../src/gameplay/index'; import interiors from '../src/interiors/index'; import { ENTRIES } from '../src/interiors/doors'; import type { Plan } from '../src/interiors/plan';
const CELL = .15, BODY = .3; type Cell = [number, number];
/** Floor that can be walked to from the door: everything a body wide fits through, between the solid things. */
function floor(p: Plan): Cell[] {
  const [a, b] = p.box, nx = Math.floor((b[0] - a[0]) / CELL), nz = Math.floor((b[2] - a[2]) / CELL), solid = p.mesh.solids.filter(s => s.y - s.h / 2 < 1.7 && s.y + s.h / 2 > .3), at = (i: number, j: number): Cell => [a[0] + (i + .5) * CELL, a[2] + (j + .5) * CELL];
  const free = (x: number, z: number) => x > a[0] + BODY && x < b[0] - BODY && z > a[2] + BODY && z < b[2] - BODY && !solid.some(s => { const c = Math.cos(s.ry), n = Math.sin(s.ry), dx = x - s.x, dz = z - s.z, u = Math.max(0, Math.abs(dx * c - dz * n) - s.w / 2), v = Math.max(0, Math.abs(dx * n + dz * c) - s.d / 2); return u * u + v * v < BODY * BODY; });
  const seen = new Set<number>(), out: Cell[] = [], I = Math.floor((p.spawn[0] - a[0]) / CELL), J = Math.floor((p.spawn[2] - a[2]) / CELL), todo = [-2, -1, 0, 1, 2].flatMap(i => [-2, -1, 0, 1, 2].map(j => [I + i, J + j])); while (todo.length) { const [i, j] = todo.pop()!, k = i * 4096 + j; if (i < 0 || j < 0 || i >= nx || j >= nz || seen.has(k)) continue; seen.add(k); const c = at(i, j); if (!free(...c)) continue; out.push(c); todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); } return out;
}
const settle = async (t: Headless, s = .5) => { for (let i = 0; i < 12; i++) { t.run(s / 12); await t.flush(); } };
describe.each([['the rooms alone', []], ['with gameplay', [gameplay]]] as const)('%s', (_, more) => {
  it.each(Object.keys(ENTRIES))('%s: every button shows where people stand', async id => {
    const d = ENTRIES[id].door, t = await headless([vehicles, characters, player, ...more, interiors], { at: [d.x + Math.cos(d.heading) * 2, d.z + Math.sin(d.heading) * 2, d.heading] }), g = t.g; g.env.setTod(13); let help = ''; g.ui.help = s => { help = s ?? ''; }; await settle(t);
    let done = false; void g.interiors.enter(id).then(() => (done = true)); for (let i = 0; i < 400 && !done; i++) { t.run(1 / 30); await t.flush(); } expect(done).toBe(true); await settle(t, 1);
    const { plan: p, origin: o } = g.interiors.room!, cells = floor(p), c = g.player.char, now = () => (g.interact as unknown as { current: { pos: THREE.Vector3 } | null }).current?.pos, dist = (x: number, z: number, s: { at: readonly number[] }) => Math.hypot(x - s.at[0], z - s.at[2]), bad: string[] = [], points = [...p.spots, { id: 'door', label: 'Leave', at: p.exit }]; expect(cells.length).toBeGreaterThan(150);
    for (const s of points) {
      const mine = () => { const q = now(); return !!q && Math.hypot(q.x - o.x - s.at[0], q.z - o.z - s.at[2]) < .01 && help.length > 3; }, look = (x: number, z: number) => { g.player.camera.yaw = Math.atan2(s.at[2] - z, s.at[0] - x); };
      const near = cells.map(q => ({ q, d: dist(q[0], q[1], s) })).filter(q => q.d < 2.6).sort((m, n) => m.d - n.d), first = near[0]?.d ?? 9; let shown = 0, far = 0, close = 0; const other = new Map<string, number>();
      for (const { q, d: r } of near) { if (r > first + 1.4) break; c.teleport(new THREE.Vector3(q[0] + o.x, o.y + .02, q[1] + o.z), 0); look(...q); t.run(1 / 30); const step = r < first + .45, yes = c.pos.y - o.y < .3 && mine(); if (step) { close++; if (yes) shown++; else other.set(help, (other.get(help) ?? 0) + 1); } if (yes) far = Math.max(far, r - first); }
      // half a step further back than the closest one can get, it still has to show on most places; and on foot: straight at the thing from a good step away
      let foot = false; for (const { q } of near.filter(q => q.d > first + .9 && q.d < first + 1.5).filter((_, i) => i % 5 === 0).slice(0, 8)) { c.teleport(new THREE.Vector3(q[0] + o.x, o.y + .02, q[1] + o.z), 0); t.input.moveY = 1; for (let i = 0; i < 30 && !foot; i++) { look(c.pos.x - o.x, c.pos.z - o.z); t.run(1 / 15); foot = mine(); } t.input.moveY = 0; t.run(.1); if (foot) break; }
      const share = close ? shown / close : 0; if (process.env.TABLE) process.stderr.write('\n' + `${id.padEnd(8)} ${s.id.padEnd(8)} nearest ${first.toFixed(2)} | shows on ${(share * 100).toFixed(0)}% of ${close} places near it, up to ${far.toFixed(2)} m back | on foot ${foot} | instead: ${[...other].map(([k, n]) => `${k || 'nothing'} ${n}`).join(', ')}`);
      if (share < .6 || !foot) bad.push(`${s.id}: ${(share * 100).toFixed(0)}% of the places near it, on foot ${foot}`);
    }
    expect(bad).toEqual([]); expect(t.errors).toEqual([]);
  }, 60000);
});
