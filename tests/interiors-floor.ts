/** Where a person can stand in a room. Shared by the tests of the rooms. */
import type { Plan } from '../src/interiors/plan';
export const CELL = .15; const BODY = .3; export type Cell = [number, number];
/** Floor that can be walked to from the door: everything a body wide fits through, between the solid things. */
export function floor(p: Plan): Cell[] {
  const [a, b] = p.box, nx = Math.floor((b[0] - a[0]) / CELL), nz = Math.floor((b[2] - a[2]) / CELL), solid = p.mesh.solids.filter(s => s.y - s.h / 2 < 1.7 && s.y + s.h / 2 > .3), at = (i: number, j: number): Cell => [a[0] + (i + .5) * CELL, a[2] + (j + .5) * CELL];
  const free = (x: number, z: number) => x > a[0] + BODY && x < b[0] - BODY && z > a[2] + BODY && z < b[2] - BODY && !solid.some(s => { const c = Math.cos(s.ry), n = Math.sin(s.ry), dx = x - s.x, dz = z - s.z, u = Math.max(0, Math.abs(dx * c - dz * n) - s.w / 2), v = Math.max(0, Math.abs(dx * n + dz * c) - s.d / 2); return u * u + v * v < BODY * BODY; });
  const seen = new Set<number>(), out: Cell[] = [], I = Math.floor((p.spawn[0] - a[0]) / CELL), J = Math.floor((p.spawn[2] - a[2]) / CELL), todo = [-2, -1, 0, 1, 2].flatMap(i => [-2, -1, 0, 1, 2].map(j => [I + i, J + j])); while (todo.length) { const [i, j] = todo.pop()!, k = i * 4096 + j; if (i < 0 || j < 0 || i >= nx || j >= nz || seen.has(k)) continue; seen.add(k); const c = at(i, j); if (!free(...c)) continue; out.push(c); todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); } return out;
}
