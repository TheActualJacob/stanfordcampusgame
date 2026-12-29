/** Railway: ballast bed, sleepers and rails. Where a road crosses, the bed stops and the rails lie flush in the surface. */
import type { MapData } from '../../../core/mapdata';
import type { Builder, P3 } from './build';
import { cumLen, dedupe, densify, miters } from './geom';
import { L, TINT, WHITE } from './layers';
import { onAnyWay } from './markings';
import type { Net } from './net';

const BED_H = 0.32, BED_TOP = 1.55, BED_FOOT = 2.3, GAUGE = 0.7175, RAIL_W = 0.036, RAIL_H = 0.16, SLEEPER_EVERY = 0.65, STEP = 4;

interface Track { p: number[]; m: number[]; cum: number[]; y: Float64Array; crossing: Uint8Array; box: [number, number, number, number] }
const tracksOf = new WeakMap<Net, Track[]>();
function tracks(net: Net, map: MapData): Track[] {
  let t = tracksOf.get(net); if (t) return t; t = [];
  for (const l of map.lines) {
    if (l.kind !== 'rail') continue; const p = densify(dedupe(l.pts, 0.1), STEP), m = miters(p), cum = cumLen(p), n = p.length / 2, y = new Float64Array(n), crossing = new Uint8Array(n), box: Track['box'] = [1e9, 1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++) {
      const x = p[i * 2], z = p[i * 2 + 1]; box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); let g = -1e9; for (const d of [-BED_TOP, 0, BED_TOP]) g = Math.max(g, map.height(x + m[i * 2] * d, z + m[i * 2 + 1] * d)); y[i] = g;
      // a path only counts when it runs over the rails: platforms lie right beside the bed
      for (const d of [-BED_FOOT, 0, BED_FOOT]) if (onAnyWay(net, x + m[i * 2] * d, z + m[i * 2 + 1] * d, 0.6, undefined, 'drive')) crossing[i] = 1;
      for (const d of [-0.8, 0, 0.8]) if (onAnyWay(net, x + m[i * 2] * d, z + m[i * 2 + 1] * d, 0.1, undefined, 'path')) crossing[i] = 1;
    }
    t.push({ p, m, cum, y, crossing, box });
  }
  tracksOf.set(net, t); return t;
}

export function railParts(net: Net, map: MapData, b: Builder, detail: boolean): void {
  for (const t of tracks(net, map)) {
    if (t.box[2] < b.x0 - STEP || t.box[0] > b.x1 + STEP || t.box[3] < b.z0 - STEP || t.box[1] > b.z1 + STEP) continue;
    for (let i = 1; i < t.cum.length; i++) {
      const j = i - 1, mx = (t.p[j * 2] + t.p[i * 2]) / 2, mz = (t.p[j * 2 + 1] + t.p[i * 2 + 1]) / 2; if (!b.owns(mx, mz)) continue; const flush = t.crossing[i] || t.crossing[j];
      const at = (k: number, d: number, y: number): P3 => [t.p[k * 2] + t.m[k * 2] * d, y, t.p[k * 2 + 1] + t.m[k * 2 + 1] * d], ground = (k: number, d: number, dy: number): P3 => { const q = at(k, d, 0); return [q[0], map.height(q[0], q[2]) + dy, q[2]]; }, bed = (k: number) => t.y[k] + BED_H;
      if (flush) { // a level crossing: thin steel strips and a dark flangeway in the road
        for (const s of [-1, 1]) { b.quad(L.metal, ground(j, s * GAUGE - RAIL_W, 0.016), ground(i, s * GAUGE - RAIL_W, 0.016), ground(i, s * GAUGE + RAIL_W, 0.016), ground(j, s * GAUGE + RAIL_W, 0.016), [0, 1, 0]); }
        for (const [q, other] of [[j, i], [i, j]]) if (!t.crossing[q]) b.quad(L.gravel, ground(other, -BED_TOP, -0.02), at(q, -BED_TOP, bed(q)), at(q, BED_TOP, bed(q)), ground(other, BED_TOP, -0.02), [0, 1, 0], WHITE, detail);
        continue;
      }
      b.quad(L.gravel, at(j, -BED_TOP, bed(j)), at(i, -BED_TOP, bed(i)), at(i, BED_TOP, bed(i)), at(j, BED_TOP, bed(j)), [0, 1, 0], WHITE, detail);
      for (const s of [-1, 1]) b.quad(L.gravel, at(j, s * BED_TOP, bed(j)), at(i, s * BED_TOP, bed(i)), ground(i, s * BED_FOOT, -0.1), ground(j, s * BED_FOOT, -0.1), [0, 1, 0], WHITE, detail);
      if (!detail) { for (const s of [-1, 1]) { const y = 0.02 + RAIL_H, u = s * GAUGE; b.quad(L.metal, at(j, u - RAIL_W, bed(j) + y), at(i, u - RAIL_W, bed(i) + y), at(i, u + RAIL_W, bed(i) + y), at(j, u + RAIL_W, bed(j) + y), [0, 1, 0]); } continue; }
      for (const s of [-1, 1]) b.beam(L.metal, at(j, s * GAUGE, bed(j) + 0.02), at(i, s * GAUGE, bed(i) + 0.02), RAIL_W, RAIL_H);
      // sleepers lie almost flush in the ballast, so a top face is enough
      const l = t.cum[i] - t.cum[j], ux = (t.p[i * 2] - t.p[j * 2]) / l, uz = (t.p[i * 2 + 1] - t.p[j * 2 + 1]) / l;
      for (let k = Math.ceil(t.cum[j] / SLEEPER_EVERY); k * SLEEPER_EVERY < t.cum[i]; k++) { const f = (k * SLEEPER_EVERY - t.cum[j]) / l, x = t.p[j * 2] + ux * l * f, z = t.p[j * 2 + 1] + uz * l * f, y = bed(j) + (bed(i) - bed(j)) * f + 0.025, v = (e: number, w: number): P3 => [x + ux * e - uz * w, y, z + uz * e + ux * w]; b.quad(L.concrete, v(-0.12, -1.28), v(0.12, -1.28), v(0.12, 1.28), v(-0.12, 1.28), [0, 1, 0], TINT.dark); }
    }
  }
}
