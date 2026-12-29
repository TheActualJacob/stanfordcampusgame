/** Surfaces and objects that follow the terrain. */
import type { Game } from '../../../core/types';
import type { Builder, P2, V3 } from './builder';
/** Height of the ground at a local x, z of the current frame; over an underpass, of the ground above it. */
export const hAt = (b: Builder, g: Game, x: number, z: number) => { const w = b.world([x, 0, z]); return g.map.over(w[0], w[2]); };
/** Paving laid on the terrain: ring sector round (cx, cz). */
export function drapeRing(b: Builder, g: Game, mat: string, cx: number, cz: number, r0: number, r1: number, a0 = 0, a1 = Math.PI * 2, lift = .03) {
  if (!b.visual) return; const step = b.lod ? 3 : 1.1, nr = Math.max(1, Math.round((r1 - r0) / step)), na = Math.max(6, Math.round((a1 - a0) * r1 / step)), rows: V3[][] = [];
  for (let i = 0; i <= nr; i++) { const r = r0 + (r1 - r0) * i / nr, row: V3[] = []; for (let k = 0; k <= na; k++) { const a = a0 + (a1 - a0) * k / na, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; row.push([x, hAt(b, g, x, z) + lift, z]); } rows.push(row); }
  b.withSolid(() => b.grid(mat, rows, () => [0, 1, 0], (i, k) => [rows[i][k][0], -rows[i][k][2]]), false);
}
/** Paving laid on the terrain between two opposite sides (each a pair of corners). */
export function drapeQuad(b: Builder, g: Game, mat: string, p: P2, q: P2, r: P2, s: P2, lift = .03) {
  if (!b.visual) return; const st = b.lod ? 6 : 1.3, L = Math.max(Math.hypot(q[0] - p[0], q[1] - p[1]), Math.hypot(r[0] - s[0], r[1] - s[1])), W = Math.max(Math.hypot(s[0] - p[0], s[1] - p[1]), Math.hypot(r[0] - q[0], r[1] - q[1])), n = Math.max(1, Math.ceil(L / st)), m = Math.max(1, Math.ceil(W / st)), rows: V3[][] = [];
  for (let i = 0; i <= n; i++) { const row: V3[] = [], t = i / n; for (let k = 0; k <= m; k++) { const u = k / m, x = (p[0] * (1 - t) + q[0] * t) * (1 - u) + (s[0] * (1 - t) + r[0] * t) * u, z = (p[1] * (1 - t) + q[1] * t) * (1 - u) + (s[1] * (1 - t) + r[1] * t) * u; row.push([x, hAt(b, g, x, z) + lift, z]); } rows.push(row); }
  b.withSolid(() => b.grid(mat, rows, () => [0, 1, 0], (i, k) => [rows[i][k][0], -rows[i][k][2]]), false);
}
