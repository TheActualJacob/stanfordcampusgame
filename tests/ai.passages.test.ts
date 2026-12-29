import { describe, expect, it } from 'vitest';
import { Cls, type RoadEdge } from '../src/core/mapdata';
import landmarks from '../src/world/landmarks/index'; import landmarks2 from '../src/world/landmarks2/index';
import { FOOT_MASK } from '../src/ai/peds/walker';
import { boot, live, PLACES } from './ai.util';

type T = Awaited<ReturnType<typeof boot>>;
/** A straight footpath in the open that nobody has looked at yet. */
function straight(t: T, min = 24): RoadEdge {
  const { g } = t, p = g.player.pos;
  const e = g.map.edgeGrid.query(p.x - 220, p.z - 220, p.x + 220, p.z + 220);
  const list = [...e].filter(e => (e.cls === Cls.Footway || e.cls === Cls.Pedestrian) && !e.y && !e.bridge && !e.tunnel && e.pts.length === 4 && e.len > min && e.len < 60 && Math.hypot(e.pts[0] - p.x, e.pts[1] - p.z) > 180 && !t.ai.ctx.passages.known(e.i)
    && ![...g.map.buildingGrid.query(Math.min(e.pts[0], e.pts[2]) - 8, Math.min(e.pts[1], e.pts[3]) - 8, Math.max(e.pts[0], e.pts[2]) + 8, Math.max(e.pts[1], e.pts[3]) + 8)].some(b => b.bbox[0] < Math.max(e.pts[0], e.pts[2]) + 5 && b.bbox[2] > Math.min(e.pts[0], e.pts[2]) - 5 && b.bbox[1] < Math.max(e.pts[1], e.pts[3]) + 5 && b.bbox[3] > Math.min(e.pts[1], e.pts[3]) - 5));
  expect(list.length, 'a path to test on').toBeGreaterThan(0);
  return list.sort((a, b) => a.i - b.i)[0];
}
/** Something solid across a path, `s` metres from its start. */
function block(t: T, e: RoadEdge, s: number, width: number, height: number) {
  const { g } = t, p = t.ai.ctx.graph.point(e.i * 2, s, 0, { x: 0, z: 0 });
  g.physics.addBox({ x: p.x, y: g.map.height(p.x, p.z) + height / 2, z: p.z }, { x: 0.3, y: height / 2, z: width / 2 }, -t.ai.ctx.graph.heading(e.i * 2, s));
  g.physics.world.step();
}

/** Nothing is known about a path until the buildings around it are there. */
async function open() { const t = await boot(PLACES.westCampus); await live(t, 2, () => false); return t; }

describe('footpaths and walls', () => {
  it('finds a wall across a path, exactly where it is, and leads people another way', async () => {
    const t = await open(), { ctx } = t.ai, e = straight(t), s = e.len / 2;
    block(t, e, s, 14, 3);
    const w = ctx.passages.walls(e.i)!;
    expect(w).toHaveLength(1);
    expect(w[0].lo).toBeGreaterThan(s - 1.4); expect(w[0].lo).toBeLessThan(s);
    expect(w[0].hi).toBeGreaterThan(s); expect(w[0].hi).toBeLessThan(s + 1.4);
    // up to the wall, but not past it, in both directions
    for (const d of [e.i * 2, e.i * 2 + 1]) { expect(ctx.passages.ahead(d, 0, s - 2)).toBe(false); expect(ctx.passages.ahead(d, 0, s + 2)).toBe(true); expect(ctx.passages.ahead(d, s + 2)).toBe(false); }
    const at = (q: number) => ctx.graph.point(e.i * 2, q, 0, { x: 0, z: 0 }), o = { mask: FOOT_MASK, oneway: false };
    expect(ctx.passages.route(at(2), at(s - 3), o)!.d).toHaveLength(1);
    const r = ctx.passages.route(at(2), at(e.len - 2), o);
    if (r) { expect(r.d.length, 'all the way round').toBeGreaterThan(1); expect(r.len).toBeGreaterThan(e.len - 4); }
  }, 60000);

  it('knows stairs and slopes from ledges', async () => {
    const t = await open(), { ctx } = t.ai, { g } = t, e = straight(t, 30), h = ctx.graph.heading(e.i * 2, 1);
    // eight steps up to a terrace, and a straight drop at its other end
    const slab = (s0: number, s1: number, top: number) => { const p = ctx.graph.point(e.i * 2, (s0 + s1) / 2, 0, { x: 0, z: 0 }); g.physics.addBox({ x: p.x, y: base + top / 2 - 1, z: p.z }, { x: (s1 - s0) / 2, y: top / 2 + 1, z: 8 }, -h); };
    const base = g.map.height(e.pts[0], e.pts[1]), m = e.len / 2 - 5;
    for (let i = 0; i < 8; i++) slab(m + i * 0.32, m + 8, 0.16 * (i + 1));
    g.physics.world.step();
    const w = ctx.passages.walls(e.i)!, flat = Math.abs(g.map.height(e.pts[2], e.pts[3]) - base) < 0.4;
    if (!flat) return; // the slab would hang in the air or be buried
    expect(w).toHaveLength(1);
    expect(w[0].lo).toBeGreaterThan(m + 6.5); expect(w[0].hi).toBeLessThan(m + 9.5);
  }, 60000);

  it('walks round a pier that stands in the way', async () => {
    const t = await open(), { ctx } = t.ai, { g } = t, e = straight(t), s = e.len / 2;
    block(t, e, s, 2.6, 3);
    expect(ctx.passages.walls(e.i)).toBeNull();
    expect(ctx.passages.rounds(e.i)).toHaveLength(1);
    for (const [from, to] of [[2, e.len - 2], [e.len - 2, 2]]) {
      const a = ctx.graph.point(e.i * 2, from, 0, { x: 0, z: 0 }), b = ctx.graph.point(e.i * 2, to, 0, { x: 0, z: 0 }), c = g.characters.spawn({ kind: 'npc', pos: a });
      let there = false; const t0 = g.time.now;
      g.ai.walkTo(c, b, { run: true, onArrive: () => { there = true; } });
      await live(t, 40, () => there);
      expect(there).toBe(true);
      expect(g.time.now - t0, 'without bumping into it').toBeLessThan((e.len / 4.6) * 1.8 + 3);
    }
    expect(t.errors).toEqual([]);
  }, 60000);

  it('people get from anywhere to anywhere around the Quad', async () => {
    const t = await boot(PLACES.quad, 14, [landmarks, landmarks2]), { g } = t, { ctx } = t.ai;
    await live(t, 12, () => false); // time to get to know the place
    g.ai.density = { traffic: 0, peds: 0 };
    let seed = 7932; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const foot = [...g.map.edgeGrid.query(-130, -130, 130, 130)].filter(e => (e.cls === Cls.Footway || e.cls === Cls.Pedestrian) && !e.y && !e.tunnel && e.len > 6).sort((a, b) => a.i - b.i);
    const spot = () => { for (;;) { const e = foot[Math.floor(rnd() * foot.length)], p = ctx.graph.point(e.i * 2, e.len * (0.2 + 0.6 * rnd()), 0, { x: 0, z: 0 }); if (Math.hypot(p.x, p.z) < 130 && !g.map.buildingAt(p.x, p.z)) return p; } };
    let there = 0, all = 0, shut = 0;
    while (all < 14) {
      const a = spot(), b = spot();
      if (Math.hypot(a.x - b.x, a.z - b.z) < 50) continue;
      let r = ctx.passages.route(a, b, { mask: FOOT_MASK, oneway: false });
      for (let i = 0; i < 8 && r; i++) r = ctx.passages.route(a, b, { mask: FOOT_MASK, oneway: false }); // each time a few more paths are looked at
      if (!r || r.len > 600) { if (++shut > 40) break; continue; } // a closed yard, or the Quad without its gates
      all++;
      g.ai.walkTo(g.characters.spawn({ kind: 'npc', pos: a }), b, { run: true, onArrive: () => { there++; } });
    }
    await live(t, 150, () => there === all);
    expect(all).toBeGreaterThan(6);
    expect(there).toBeGreaterThanOrEqual(all - 1);
    expect(t.errors).toEqual([]);
  }, 180000);
});
