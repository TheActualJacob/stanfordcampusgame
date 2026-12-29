/** Every place a game can be played at, on the real map: big enough, level, clear, and away from the quiet places. */
import { describe, expect, it } from 'vitest'; import { headless, loadMap } from './harness'; import landmarks from '../src/world/landmarks/index'; import { G } from '../src/core/physics'; import { baseOf } from '../src/net/games/flag'; import { QUIET_PLACES, isQuiet } from '../src/core/quiet'; import { fields, freeSpots, nearestField, outside, standable, toField, toWorld } from '../src/net/games/fields';
const map = loadMap(), spots = [[22, -283], [-60, 0], [600, 600], [1000, -500], [-1200, -600]] as const;

describe('fields', () => {
  for (const use of ['ball', 'run', 'hide'] as const) it(`${use}: there are plenty, all of them fit for it`, () => {
    const all = fields(map, use); expect(all.length).toBeGreaterThan(use === 'hide' ? 7 : 25); if (process.env.SHOW) console.log(use, all.map(f => `${f.name} (${f.x.toFixed(0)}, ${f.z.toFixed(0)}) ${(f.l * 2).toFixed(0)} x ${(f.w * 2).toFixed(0)}`).join('; '));
    for (const f of all) {
      const R = Math.hypot(f.l, f.w); for (const q of QUIET_PLACES) expect(Math.hypot(f.x - q.x, f.z - q.z), f.name).toBeGreaterThan(q.r + R + 50); expect(f.name).not.toMatch(/stanford|undefined|church|mausoleum/i); expect(f.name.length).toBeGreaterThan(3);
      const at = freeSpots(f, map, 12); expect(at.length, f.name).toBe(12); for (const p of at) { expect(map.buildingAt(p.x, p.z), f.name).toBeNull(); expect(outside(f, p.x, p.z)).toBe(0); expect(isQuiet(p.x, p.z, 40)).toBe(false); } for (let i = 1; i < 12; i++) expect(Math.min(...at.slice(0, i).map(q => Math.hypot(q.x - at[i].x, q.z - at[i].z))), f.name).toBeGreaterThan(3);
      if (use === 'hide') { expect(f.w).toBe(0); continue; } expect(f.l).toBeGreaterThanOrEqual(f.w); expect(f.w).toBeGreaterThanOrEqual(17); for (let u = -1; u <= 1; u += .1) for (let v = -1; v <= 1; v += .2) { const p = toWorld(f, u * f.l, v * f.w); expect(map.buildingAt(p.x, p.z), f.name).toBeNull(); }
      if (use === 'ball') for (let i = 0; i < map.trees.count; i++) { const q = toField(f, map.trees.x[i], map.trees.z[i]); if (Math.abs(q.u) < f.l && Math.abs(q.v) < f.w) throw new Error(`a tree stands on ${f.name}`); }
    }
  }, 30_000);
  it('nobody starts, and no flag stands, in a bed, a hedge, a fountain or a bench', () => {
    for (const f of fields(map, 'run')) for (const t of [0, 1]) { const b = baseOf(f, t); for (const [x, z] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [0, 8], [0, -4]]) { const p = toWorld(f, (t ? 1 : -1) * (f.l - 5) + x, z); expect(standable(map, p.x, p.z), `${f.name} ${b.x.toFixed(0)}, ${b.z.toFixed(0)}`).toBe(true); } }
    for (const use of ['run', 'ball'] as const) for (const f of fields(map, use)) for (const l of map.lines) if (!l.tunnel) for (let i = 2; i < l.pts.length; i += 2) for (const k of [0, .5, 1]) { const x = l.pts[i - 2] + (l.pts[i] - l.pts[i - 2]) * k, z = l.pts[i - 1] + (l.pts[i + 1] - l.pts[i - 1]) * k; if (Math.abs(x - f.x) < 60 && Math.abs(z - f.z) < 60 && !outside(f, x, z)) throw new Error(`a ${l.kind} crosses ${f.name}`); }
  }, 30_000);
  it('the beds in the middle of the Oval, as they are really built, are outside of its fields', async () => {
    const { g, run } = await headless([landmarks], { at: [22, -283, 0] }); run(.5); const down = (x: number, z: number) => { const y = map.height(x, z), h = g.physics.raycast({ x, y: y + 5, z }, { x: 0, y: -1, z: 0 }, 5.5, G.STATIC | G.PROP); return h ? h.point.y - y : 0; }; let beds = 0; for (let x = 4; x < 37; x++) for (let z = -277; z < -244; z++) if (down(x, z) > .12) beds++; expect(beds, 'the test sees them').toBeGreaterThan(20);
    for (const use of ['run', 'ball'] as const) { const f = nearestField(map, use, 22, -283)!; expect(f.name).toBe('The Oval'); for (let u = -f.l; u <= f.l; u += 1) for (let v = -f.w; v <= f.w; v += 1) { const p = toWorld(f, u, v); expect(down(p.x, p.z), `${use} ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeLessThan(.12); } }
  }, 60_000);
  it('a game started on the Oval is played on the Oval', () => { expect(nearestField(map, 'ball', 22, -283)!.name).toBe('The Oval'); expect(nearestField(map, 'run', 22, -283)!.name).toBe('The Oval'); });
  it('from anywhere on campus the next field is not far', () => { for (const [x, z] of spots) for (const use of ['ball', 'run', 'hide'] as const) { const f = nearestField(map, use, x, z)!; expect(Math.hypot(f.x - x, f.z - z)).toBeLessThan(use === 'hide' ? 1500 : 500); } });
  it('field coordinates convert both ways', () => { const f = { name: '', x: 40, z: -12, h: .7, l: 40, w: 20 }, p = toWorld(f, 13, -7), q = toField(f, p.x, p.z); expect(q.u).toBeCloseTo(13); expect(q.v).toBeCloseTo(-7); expect(outside(f, p.x, p.z)).toBe(0); const o = toWorld(f, 43, -24); expect(outside(f, o.x, o.z)).toBeCloseTo(5); expect(outside({ ...f, w: 0 }, 40, 48)).toBeCloseTo(20); });
});
