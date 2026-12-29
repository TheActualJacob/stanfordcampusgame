import { describe, expect, it } from 'vitest';
import { loadMap } from './harness';
import { RoadGraph } from '../src/ai/road/graph'; import { Junctions } from '../src/ai/road/junctions'; import { Router } from '../src/ai/road/router'; import { MASK } from '../src/core/mapdata';

describe('road network', () => {
  const map = loadMap(), graph = new RoadGraph(map), junctions = new Junctions(graph);
  it('ambient routes never dead-end', () => {
    const good = graph.good('car');
    let n = 0;
    for (let d = 0; d < good.length; d++) if (good[d]) { n++; if (!graph.successors(d, MASK.drive).some(s => good[s])) throw new Error('dead end at ' + d); }
    expect(n).toBeGreaterThan(8000);
  });
  it('signals never show green to crossing phases, and are a pure function of time', () => {
    for (const j of junctions.all) {
      if (!j.plan) continue;
      for (let t = 0; t < j.plan.cycle; t += 0.5) {
        const a = junctions.light(j, 0, t).light, b = junctions.light(j, 1, t).light;
        expect(a === 'red' || b === 'red').toBe(true);
        expect(junctions.light(j, 0, t + j.plan.cycle * 7).light).toBe(a);
      }
    }
  });
  it('routes quickly and legally', () => {
    const router = new Router(graph), r = router.route({ x: 98, z: -556 }, { x: 746, z: -2081 }, { mask: MASK.drive, oneway: true })!;
    expect(r.len).toBeGreaterThan(1500);
    for (let i = 1; i < r.d.length; i++) { expect(graph.from(r.d[i])).toBe(graph.to(r.d[i - 1])); expect(graph.legal(r.d[i])).toBe(true); }
  });
});
