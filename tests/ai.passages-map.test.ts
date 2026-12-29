import { expect, it } from 'vitest';
import landmarks from '../src/world/landmarks/index'; import landmarks2 from '../src/world/landmarks2/index'; import ground from '../src/world/ground/index'; import buildings from '../src/world/buildings/index'; import ai from '../src/ai/index';
import type { Ai } from '../src/ai/ai';
import { isDrive } from '../src/ai/road/graph';
import { FOOT_MASK } from '../src/ai/peds/walker';
import { headless } from './harness';

/** Looks along every footpath of the map once. Prints how many are walled off, the longest first, and what falls off the network because of it. */
it('footpaths through walls, all over the map', async () => {
  const t = await headless([ground, landmarks, landmarks2, buildings, ai], { at: [0, 0, 0] }), { g } = t, { ctx } = g.systems.get('ai') as unknown as Ai, { map } = g;
  const town = g.systems.get('buildings')!, floor = g.systems.get('ground')!, ready = (g as { buildings?: { ready?(x: number, z: number, r?: number): boolean } }).buildings?.ready;
  const left = new Set(map.edges.filter(e => FOOT_MASK & (1 << e.cls)).map(e => e.i)), all = left.size, walled: number[] = [];
  for (let x = -2400; x <= 2400; x += 400) for (let z = -2400; z <= 2400; z += 400) {
    g.focus.set(x, 0, z);
    for (let k = 0; k < 80 && !(ready && k && ready(x, z, 300) && g.ground.ready(x, z, 200)); k++) { town.update?.(0.016); floor.update?.(0.016); await t.flush(); }
    g.physics.world.step();
    for (const e of map.edgeGrid.query(x - 290, z - 290, x + 290, z + 290)) {
      const w = left.has(e.i) ? ctx.passages.walls(e.i) : undefined;
      if (w !== undefined) { left.delete(e.i); if (w) walled.push(e.i); }
    }
  }
  const inside = walled.filter(i => { const p = map.edges[i].pts; return Math.abs(p[0]) < 2450 && Math.abs(p[1]) < 2450; }), shut = new Set(walled);
  // the network that is left, starting from every piece
  const pieces = (skip: Set<number>) => {
    const of = new Int32Array(map.nodes.length).fill(-1), len: number[] = [];
    for (let s = 0; s < of.length; s++) {
      if (of[s] >= 0) continue;
      const work = [s], k = len.push(0) - 1; of[s] = k;
      while (work.length) { const n = work.pop()!; for (const q of map.nodes[n].edges) { const e = map.edges[q], m = e.a === n ? e.b : e.a; if (!(FOOT_MASK & (1 << e.cls)) || skip.has(q)) continue; len[k] += e.len / 2; if (of[m] < 0) { of[m] = k; work.push(m); } } }
    }
    return { of, len, main: len.indexOf(Math.max(...len)) };
  };
  const a = pieces(new Set()), b = pieces(shut), off = new Map<number, string>();
  map.nodes.forEach((n, i) => { if (a.of[i] === a.main && b.of[i] !== b.main && !off.has(b.of[i])) off.set(b.of[i], `${b.len[b.of[i]].toFixed(0)} m at ${n.x.toFixed(0)},${n.z.toFixed(0)}`); });
  const lost = [...off.keys()].reduce((s, k) => s + b.len[k], 0);
  console.log(`${walled.length} of ${all} footpaths are walled off, ${inside.length} of them inside the border, ${inside.filter(i => !isDrive(map.edges[i].cls)).length} of these for people only. ${left.size} never loaded.`);
  console.log(`Cut off: ${lost.toFixed(0)} m of ${a.len[a.main].toFixed(0)} m. The longest pieces: ${[...off].sort((p, q) => b.len[q[0]] - b.len[p[0]]).slice(0, 8).map(q => q[1]).join('; ')}`);
  if (process.env.PASSAGES) console.log(inside.map(i => { const e = map.edges[i]; return `${i} class ${e.cls} at ${e.pts[0].toFixed(0)},${e.pts[1].toFixed(0)}, ${e.len.toFixed(0)} m, wall ${ctx.passages.known(i)!.map(w => `${w.lo.toFixed(1)}-${w.hi.toFixed(1)}`).join(' ')}`; }).join('\n'));
  expect(left.size).toBeLessThan(all * 0.01);
  expect(walled.length).toBeGreaterThan(50);
  expect(walled.length).toBeLessThan(all * 0.08);
  expect(lost).toBeLessThan(a.len[a.main] * 0.02);
  expect(t.errors).toEqual([]);
}, 240000);
