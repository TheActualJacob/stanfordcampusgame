import { describe, expect, it } from 'vitest';
import { MASK, type RoadEdge } from '../src/core/mapdata';
import { loadMap } from './harness';

const map = loadMap(), mall = (e: RoadEdge) => e.name === 'Lasuen Mall';
/** Routes across the middle of campus, and how many metres of the Mall each one uses between its first and its last road. */
function across(mask: number, oneway: boolean) {
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, out: { on: number; len: number }[] = [];
  while (out.length < 120) { const a = { x: -250 + r() * 650, z: -350 + r() * 950 }, b = { x: -250 + r() * 650, z: -350 + r() * 950 }; if (Math.hypot(a.x - b.x, a.z - b.z) < 250) continue; const p = map.findPath(a, b, mask, { oneway }); if (!p) { out.push({ on: 0, len: NaN }); continue; } if (mall(p.edges[0].e) || mall(p.edges.at(-1)!.e)) continue; out.push({ on: p.edges.reduce((n, q) => n + (mall(q.e) ? q.e.len : 0), 0), len: p.len }); }
  return out;
}
describe('routes and Lasuen Mall, which is closed to cars', () => {
  it('cars are led round it, without long detours', () => {
    const c = across(MASK.drive, true), used = c.filter(q => q.on > 20), mean = c.reduce((n, q) => n + q.len, 0) / c.length; console.info(`MALL cars: ${used.length} of ${c.length} routes, mean ${mean.toFixed(0)} m`);
    expect(c.every(q => Number.isFinite(q.len))).toBe(true); expect(used.length).toBeLessThan(25); /* 49 before; for the 18 that are left, one-way streets leave no other legal way */ expect(mean).toBeLessThan(1650);
  });
  it('bicycles still use it, and a goal on it is reached by car', () => {
    expect(across(MASK.bike, false).filter(q => q.on > 20).length).toBeGreaterThan(5);
    const e = map.edges.find(q => mall(q) && q.len > 60 && q.cls < 9)!, p = map.along(e, e.len / 2), car = map.findPath({ x: 205, z: -370 }, p, MASK.drive, { oneway: true })!, n = car.pts.length; expect(Math.hypot(car.pts[n - 2] - p.x, car.pts[n - 1] - p.z)).toBeLessThan(2);
  });
});
