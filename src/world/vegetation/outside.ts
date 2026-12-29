/**
 * Trees past the border of the map, on the north and east side where the town goes on. They line the same streets as the houses out there
 * (src/world/buildings/outskirts.ts) and the colours of the ground (`town` in src/world/ground/materials/glsl/surfaces.ts): all three hold the grid below.
 * Nobody can walk there, so they need no colliders and are made when the page loads instead of being stored.
 */
import { Cls, WORLD, type MapData } from '../../core/mapdata'; import { SP, SPECIES } from './species';
/** How far cells reach past the border, metres; a multiple of the cell size. Trees end before that. */
export const OUTSIDE = 640;
const REACH = 560;
/** The streets: turned by AXIS, one every ROW metres, cross streets every BLOCK metres. A street runs in the middle of each strip. */
const AXIS = .663, ROW = 84, BLOCK = 190, C = Math.cos(AXIS), S = Math.sin(AXIS);
/** A tree in the form of veg.bin: position, and its nine bytes. */
export interface Outsider { x: number; z: number; b: number[] }
const rnd = (i: number, j: number, k: number) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const MIX = ['plane', 'elm', 'camphor', 'elm', 'plane', 'oak', 'redwood', 'camphor'];
export function beyondBorder(map: MapData): Outsider[] {
  const x0 = WORLD.x0, z0 = WORLD.z0, x1 = x0 + WORLD.size, z1 = z0 + WORLD.size, out: Outsider[] = [], u0 = 1e9, reach = REACH + 20; void u0;
  // roads that leave the map run on for a while: keep them free
  const roads: number[][] = []; for (const e of map.edges) { if (e.cls > Cls.Service) continue; const p = e.pts, n = p.length; for (const [i, j] of [[0, 2], [n - 2, n - 4]]) if (!map.inWorld(p[i], p[i + 1], 7)) { const l = Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]) || 1; roads.push([p[i], p[i + 1], (p[i] - p[j]) / l, (p[i + 1] - p[j + 1]) / l, e.w / 2 + 3]); } }
  const free = (x: number, z: number) => roads.every(([a, b, dx, dz, w]) => { const t = (x - a) * dx + (z - b) * dz; return t < -5 || t > 290 || Math.abs((x - a) * dz - (z - b) * dx) > w; });
  const put = (u: number, v: number, i: number, j: number, k: number, yard: boolean) => {
    const x = C * u - S * v, z = S * u + C * v, dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1), d = Math.hypot(dx, dz); if (d < 5 || d > REACH || (z - x) / Math.SQRT2 > 330 || (d > 300 && rnd(i, j, k + 3) < .5) || !free(x, z)) return;
    const id = yard ? MIX[Math.floor(rnd(i, j, k + 4) * 8)] : MIX[Math.floor(rnd(j, 7, 1) * 5)], sp = SP[id], q = SPECIES[sp], s = Math.max(q.lo, Math.min(q.hi, (3.1 + rnd(i, j, k + 5) * 2.6) / q.r)), h = Math.floor(rnd(i, j, k + 6) * 65536), g = Math.floor(rnd(i, j, k + 7) * 65536);
    out.push({ x, z, b: [h & 255, h >> 8, g & 255, g >> 8, sp * 8 + Math.floor(rnd(i, j, k + 8) * q.variants), Math.round(Math.min(1, s / 2.2) * 255), 0, 0, Math.floor(rnd(i, j, k + 9) * 256)] }); };
  const cu = [x0 - reach, x1 + reach].flatMap(x => [z0 - reach, z1 + reach].map(z => [C * x + S * z, C * z - S * x])), lo = (a: number) => Math.min(...cu.map(q => q[a])), hi = (a: number) => Math.max(...cu.map(q => q[a]));
  for (let j = Math.floor(lo(1) / ROW); j <= hi(1) / ROW; j++) { const mid = (j + .5) * ROW; for (let i = Math.floor(lo(0) / 13); i <= hi(0) / 13; i++) for (const side of [0, 1]) { const w = side ? 1 : -1;
    if (rnd(i, j, side) < .72) { const u = (i + rnd(i, j, side + 20) * .4) * 13; if (Math.abs((((u / BLOCK) % 1) + 1) % 1 - .5) * BLOCK > 9) put(u, mid + w * 8.4, i, j, side * 30 + 40, false); }
    if (rnd(i, j, side + 2) < .8) put((i + rnd(i, j, side + 22)) * 13, mid + w * (27 + rnd(i, j, side + 24) * 13), i, j, side * 30 + 100, true); } }
  return out;
}
