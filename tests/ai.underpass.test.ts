import { describe, expect, it } from 'vitest';
import { stripAt, type RoadEdge } from '../src/core/mapdata';
import type { Vehicle } from '../src/core/types';
import ai from '../src/ai/index'; import type { Ai } from '../src/ai/ai';
import characters from '../src/characters/index'; import player from '../src/player/index'; import vehicles from '../src/vehicles/index';
import buildings from '../src/world/buildings/index'; import ground from '../src/world/ground/index'; import landmarks2 from '../src/world/landmarks2/index';
import { headless, loadMap, type Headless } from './harness';

// The avenue below, Alma Street, the station's street and the platforms above: everything keeps to its own level.
const map = loadMap(), cut = map.cuts[0], WEST = { x: 408, z: -1633 }, EAST = { x: 566, z: -1848 };
async function town(at: [number, number, number], density = 1): Promise<Headless & { ai: Ai }> {
  const t = await headless([ground, landmarks2, buildings, vehicles, characters, player, ai], { at }); t.g.net.now = () => t.g.time.now; t.g.env.tod = 17; t.g.ai.density = { traffic: density, peds: density }; for (let i = 0; i < 5; i++) { t.run(0.1); await t.flush(); } return Object.assign(t, { ai: t.g.systems.get('ai') as unknown as Ai });
}
/** Which floor something stands on inside the underpass, and how far off it is. */
function level(p: { x: number; y: number; z: number }): { up: boolean; off: number } | null {
  const c = map.cutAt(p.x, p.z); if (!c) return null; const s = stripAt(c, p.x, p.z), hi = map.over(p.x, p.z), lo = s ? (s.road ? map.height(p.x, p.z) : s.y) : hi; if (!s || (s.covered && p.y > hi - 1.2)) return { up: true, off: p.y - hi }; return { up: false, off: p.y - lo };
}

describe('University Avenue underpass in play', () => {
  it.each(['shuttle', 'firetruck'])('a %s drives through in both directions', async spec => {
    const t = await town([476, -1740, 0], 0), { g } = t; let v: Vehicle | null = null;
    for (const [from, to, h] of [[WEST, EAST, -0.88], [EAST, WEST, 2.26]] as const) {
      const hit = map.nearestEdge(from.x, from.z, 0b1111, 60, (e: RoadEdge) => e.name === 'University Avenue' && Math.cos(Math.atan2(e.pts[e.pts.length - 1] - e.pts[1], e.pts[e.pts.length - 2] - e.pts[0]) + (e.oneway < 0 ? Math.PI : 0) - h) > 0.7)!, dir = hit.heading; if (v) g.vehicles.remove(v); v = g.vehicles.spawn(spec, { x: hit.x, z: hit.z, y: map.height(hit.x, hit.z) + 0.1 }, dir, { role: 'mission' });
      let there = false, low = 99, through = 0, over = 0, tilt = 0, hop = 0, py = v.pos.y; g.ai.driveTo(v, to, { onArrive: () => { there = true; } });
      const took = t.run(120, () => { const l = level(v!.pos); if (l && map.over(v!.pos.x, v!.pos.z) - map.height(v!.pos.x, v!.pos.z) > 1.6) { if (l.up) over++; else through++; low = Math.min(low, v!.pos.y); } hop = Math.max(hop, Math.abs(v!.pos.y - py)); py = v!.pos.y; tilt = Math.max(tilt, Math.abs(Math.asin(Math.max(-1, Math.min(1, 2 * (v!.quat.x * v!.quat.y + v!.quat.w * v!.quat.z)))))); return there; });
      expect(there, `${spec} arrives within two minutes, took ${took.toFixed(0)} s`).toBe(true); expect(over, 'never on top').toBe(0); expect(through).toBeGreaterThan(120); expect(low).toBeLessThan(17); expect(hop, 'no jump').toBeLessThan(0.12); expect(tilt).toBeLessThan(0.3);
    }
    expect(t.errors).toEqual([]);
  }, 400000);

  it('keeps traffic and people on their own levels for three minutes', async () => {
    const t = await town([470, -1752, 0], 1.6), { g } = t, cars = { up: new Set<object>(), low: new Set<object>() }, folk = { up: new Set<object>(), low: new Set<object>() }, lost: string[] = [], astray = new Map<object, { n: number; at: string }>(), still = new Map<object, { x: number; z: number; t: number }>(), stuck: string[] = [];
    let n = 0; t.run(180, s => { if (n++ % 20) return; 
      for (const v of g.vehicles.all) { const l = level(v.pos); if (!l) continue; cars[l.up ? 'up' : 'low'].add(v); if (l.off < -0.4 || l.off > 1.2) lost.push(`${v.spec.id} at ${v.pos.x.toFixed(0)},${v.pos.y.toFixed(1)},${v.pos.z.toFixed(0)} off ${l.off.toFixed(2)}`);
        if (v.data.ai === 'traffic') { const q = still.get(v); if (!q || Math.hypot(q.x - v.pos.x, q.z - v.pos.z) > 2) still.set(v, { x: v.pos.x, z: v.pos.z, t: s }); else if (s - q.t > 75) { stuck.push(`${v.spec.id} at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)}`); q.t = s; } } }
      for (const c of g.characters.all) { if (c.vehicle || c.kind === 'player') continue; const l = level(c.pos); if (!l) continue; folk[l.up ? 'up' : 'low'].add(c); if (l.off < -0.4 || l.off > 1.4) { const a = astray.get(c) ?? { n: 0, at: '' }; a.n++; a.at = `${s.toFixed(0)}s ${c.kind}${c.down ? ' down' : ''} at ${c.pos.x.toFixed(1)},${c.pos.y.toFixed(1)},${c.pos.z.toFixed(1)} off ${l.off.toFixed(2)}`; astray.set(c, a); } } });
    const long = [...astray.values()].filter(a => a.n > 6); // two seconds: leaning over a wall does not count
    console.log(`cars above ${cars.up.size}, below ${cars.low.size}; people above ${folk.up.size}, below ${folk.low.size}; ${astray.size} people off their floor for a moment, ${long.length} for longer, ${stuck.length} cars stuck`, long.slice(0, 12), lost.slice(0, 6), stuck.slice(0, 8));
    expect(t.errors).toEqual([]); expect(cars.low.size, 'cars below').toBeGreaterThan(8); expect(cars.up.size, 'cars above').toBeGreaterThan(5); expect(folk.low.size, 'people below').toBeGreaterThan(1); expect(folk.up.size, 'people above').toBeGreaterThan(3); expect(lost).toEqual([]); expect(long.length, long.map(a => a.at).join(' | ')).toBeLessThan(folk.up.size * 0.02); expect(stuck.length).toBeLessThan(3);
  }, 600000);

  it('people walk from the platforms down to the avenue path and out on both sides', async () => {
    const t = await town([470, -1740, 0], 0), { g } = t; void cut;
    for (const [from, to] of [[{ x: 502.8, y: 21.2, z: -1695.7 }, { x: 452, z: -1692 }], [{ x: 443.3, y: 21.4, z: -1780 }, { x: 498, z: -1786 }]] as const) { const c = g.characters.spawn({ kind: 'ped', pos: from, heading: 0 }); let there = false, low = 99; g.ai.walkTo(c, to, { onArrive: () => { there = true; } }); t.run(170, () => { low = Math.min(low, c.pos.y); return there; }); expect(low, `goes down, is at ${c.pos.x.toFixed(1)},${c.pos.y.toFixed(1)},${c.pos.z.toFixed(1)}`).toBeLessThan(18.2); expect(there, `arrives, is at ${c.pos.x.toFixed(1)},${c.pos.y.toFixed(1)},${c.pos.z.toFixed(1)}`).toBe(true); }
    expect(t.errors).toEqual([]);
  }, 400000);
});
