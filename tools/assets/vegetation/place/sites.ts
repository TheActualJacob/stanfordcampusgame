/** What the hand-modelled landmarks put on the ground, so that no plant grows through a terrace, a bench or a wall. Runs their builders without a GPU. */
import type { MapData } from '../../../../src/core/mapdata'; import { Builder } from '../../../../src/world/landmarks2/kit/builder'; import { reseed } from '../../../../src/world/landmarks2/kit/arch'; import { SITES } from '../../../../src/world/landmarks2/sites/index';
const CELL = .5;
/** 0 free, 1 a bed of the site's own (trees may stand there), 2 paving or a thing. `r` widens the test. */
export type OnSite = (x: number, z: number, r?: number) => number;
export function siteMask(map: MapData): OnSite {
  const g: any = { map, settings: { quality: 'high' }, landmarks: { replaces: new Set(), places: [] }, events: { on() {} } }, cells = new Map<number, number>(), key = (i: number, j: number) => (i + 8192) * 16384 + j + 8192;
  for (const s of SITES) { const b = new Builder(true, 0, [s.x, 0, s.z], s.yaw); reseed(7919 + s.id.length * 131); const it = s.build(b, g); if (it) for (const _ of it);
    for (const [k, q] of b.bufs) { const P = q.pos, v = k === 'mulch' ? 1 : 2; for (let i = 0; i < q.idx.length; i += 3) {
      const [a, c, d] = [q.idx[i] * 3, q.idx[i + 1] * 3, q.idx[i + 2] * 3], lo = Math.min(P[a + 1], P[c + 1], P[d + 1]), h = lo - map.top(P[a], P[a + 2]); if (h > 2.4 || Math.max(P[a + 1], P[c + 1], P[d + 1]) - map.top(P[a], P[a + 2]) < -.6) continue;
      // points across the triangle, half a cell apart: also catches walls, which have no area from above
      const L = Math.max(Math.hypot(P[c] - P[a], P[c + 2] - P[a + 2]), Math.hypot(P[d] - P[a], P[d + 2] - P[a + 2]), Math.hypot(P[d] - P[c], P[d + 2] - P[c + 2])), n = Math.max(1, Math.ceil(L / CELL * 1.5)); for (let u = 0; u <= n; u++) for (let w = 0; w <= n - u; w++) { const e = u / n, f = w / n, x = P[a] + (P[c] - P[a]) * e + (P[d] - P[a]) * f, z = P[a + 2] + (P[c + 2] - P[a + 2]) * e + (P[d + 2] - P[a + 2]) * f, t = key(Math.floor(x / CELL), Math.floor(z / CELL)); if ((cells.get(t) ?? 0) < v) cells.set(t, v); } } } }
  return (x, z, r = 0) => { let m = 0; const n = Math.ceil(r / CELL), i = Math.floor(x / CELL), j = Math.floor(z / CELL); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) m = Math.max(m, cells.get(key(i + a, j + b)) ?? 0); return m; };
}
