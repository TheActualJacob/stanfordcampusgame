/**
 * Curbs. The painter reports every stretch of road edge that has something raised behind it. Here the stretches are joined into lines with a running length, straight runs are merged,
 * and each line gets a rounded, slightly leaning face. The lines also go to the materials, which draw gutter pans, joints, stains and painted zones from the distance to them,
 * so all of that follows the curb around every corner.
 */
import type { MeshData } from './mesh';
import { CURB_H } from './net';

/** Numbers per stretch: ax az bx bz, unit miters at a and b pointing away from the road, running length at a and b, curb height at a and b, painted zone. */
export const CURB_STRIDE = 13;
export interface CurbStretch { ax: number; az: number; bx: number; bz: number; max: number; maz: number; mbx: number; mbz: number; /** terrain height */ ya: number; yb: number; /** curb height, 0 at ramps */ ea: number; eb: number; /** see zones.ts */ zone: number }

/** Cross-section from the top edge down: distance towards the road, drop below the top (null = under the pan), and the normal (towards the road, up). The first point hides under the surface behind it. */
const PROFILE: [number, number | null, number, number][] = [[-0.008, 0.001, 0, 1], [0.0135, 0.0055, 0.5, 0.866], [0.0265, 0.028, 0.96, 0.28], [0.038, null, 0.993, 0.12]];
/** Way down the profile to each point, for the texture. */
const DOWN = [0, 0.022, 0.048, 0.19];
const FOOT = 0.04, JOIN = 0.02, LOW = 0.004;
/** Where a street changes its width or bends, its edge jogs by a few centimetres and overlaps. Such steps stay in the mesh, but the running length goes on across them (up to GAP) and the materials never see pieces shorter than STEP, which point anywhere. */
const GAP = 0.14, STEP = 0.08;
/** Runs are merged while no point strays farther than this from the straight line, in plan and in height. */
const STRAY = 0.002, LONGEST = 9;

const length = (c: CurbStretch) => Math.hypot(c.bx - c.ax, c.bz - c.az);
/** The pavement must be on the right. */
function orient(c: CurbStretch) {
  if ((c.max + c.mbx) * -(c.bz - c.az) + (c.maz + c.mbz) * (c.bx - c.ax) >= 0) return;
  [c.ax, c.bx] = [c.bx, c.ax]; [c.az, c.bz] = [c.bz, c.az]; [c.max, c.mbx] = [c.mbx, c.max]; [c.maz, c.mbz] = [c.mbz, c.maz]; [c.ya, c.yb] = [c.yb, c.ya]; [c.ea, c.eb] = [c.eb, c.ea];
}
/** At sharp corners a miter may point along the curb or behind it; there the stretch's own perpendicular is used. */
function square(c: CurbStretch) { const l = length(c) || 1, x = -(c.bz - c.az) / l, z = (c.bx - c.ax) / l; if (c.max * x + c.maz * z < 0.5) { c.max = x; c.maz = z; } if (c.mbx * x + c.mbz * z < 0.5) { c.mbx = x; c.mbz = z; } }

/** Index of the stretch that starts where each one ends, or -1. */
function follow(list: CurbStretch[]): { next: Int32Array; prev: Int32Array } {
  const n = list.length, cell = (v: number) => Math.floor(v / JOIN), starts = new Map<string, number[]>(), next = new Int32Array(n).fill(-1), prev = new Int32Array(n).fill(-1);
  list.forEach((c, i) => { const k = `${cell(c.ax)},${cell(c.az)}`, l = starts.get(k); if (l) l.push(i); else starts.set(k, [i]); });
  list.forEach((c, i) => {
    let best = -1, d = JOIN;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of starts.get(`${cell(c.bx) + a},${cell(c.bz) + b}`) ?? []) { const e = Math.hypot(list[j].ax - c.bx, list[j].az - c.bz); if (j !== i && prev[j] < 0 && e < d) { best = j; d = e; } }
    if (best >= 0) { next[i] = best; prev[best] = i; }
  });
  return { next, prev };
}

/** One stretch in place of run[0..], or null when a point in between strays too far. */
function merged(run: CurbStretch[]): CurbStretch | null {
  const a = run[0], b = run[run.length - 1], dx = b.bx - a.ax, dz = b.bz - a.az, l = Math.hypot(dx, dz); if (l > LONGEST || l < 1e-3) return null;
  for (let i = 0; i < run.length - 1; i++) { const c = run[i], x = c.bx - a.ax, z = c.bz - a.az, t = (x * dx + z * dz) / (l * l); if (Math.abs(x * dz - z * dx) / l > STRAY || t < 0 || t > 1 || Math.abs(a.ya + (b.yb - a.ya) * t - c.yb) > STRAY || Math.abs(a.ea + (b.eb - a.ea) * t - c.eb) > STRAY) return null; }
  return { ax: a.ax, az: a.az, bx: b.bx, bz: b.bz, max: a.max, maz: a.maz, mbx: b.mbx, mbz: b.mbz, ya: a.ya, yb: b.yb, ea: a.ea, eb: b.eb, zone: a.zone };
}

/** Lines in walking order: each holds stretches that follow one another. */
function chains(list: CurbStretch[]): CurbStretch[][] {
  const { next, prev } = follow(list), seen = new Uint8Array(list.length), out: CurbStretch[][] = [];
  const walk = (i: number) => {
    if (seen[i]) return; const line: CurbStretch[] = []; let run: CurbStretch[] = [], kept: CurbStretch | null = null;
    for (; i >= 0 && !seen[i]; i = next[i]) { seen[i] = 1; const c = list[i]; run.push(c); const m: CurbStretch | null = kept && kept.zone === c.zone ? merged(run) : null; if (m) kept = m; else { if (kept) line.push(kept); run = [c]; kept = c; } }
    if (kept) line.push(kept);
    // neighbours share their miter unless they meet at a sharp corner
    for (let k = 0; k + 1 < line.length; k++) { const a = line[k], b = line[k + 1]; if (a.mbx * b.max + a.mbz * b.maz > 0.6) { const x = a.mbx + b.max, z = a.mbz + b.maz, l = Math.hypot(x, z); a.mbx = b.max = x / l; a.mbz = b.maz = z / l; } }
    line.forEach(square); out.push(line);
  };
  for (let i = 0; i < list.length; i++) if (prev[i] < 0) walk(i); for (let i = 0; i < list.length; i++) walk(i); return out;
}

/** Running length at which each line starts: lines that go on behind a small step count on from the one before. */
function startsOf(all: CurbStretch[][]): number[] {
  const long = (l: CurbStretch[]) => l.filter(c => length(c) >= STEP), info = all.map(l => { const q = long(l); if (!q.length) return null; const a = q[0], b = q[q.length - 1], u = length(a), v = length(b); return { a, b, dax: (a.bx - a.ax) / u, daz: (a.bz - a.az) / u, dbx: (b.bx - b.ax) / v, dbz: (b.bz - b.az) / v, run: l.reduce((s, c) => s + length(c), 0) }; });
  const grid = new Map<string, number[]>(), cell = (v: number) => Math.floor(v / GAP), prev = new Int32Array(all.length).fill(-1), next = new Int32Array(all.length).fill(-1), gap = new Float64Array(all.length), at = new Array<number>(all.length).fill(0);
  info.forEach((q, i) => { if (!q) return; const k = `${cell(q.a.ax)},${cell(q.a.az)}`, l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); });
  info.forEach((q, i) => {
    if (!q) return; let best = -1, d = GAP; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of grid.get(`${cell(q.b.bx) + a},${cell(q.b.bz) + b}`) ?? []) { const w = info[j]!, e = Math.hypot(w.a.ax - q.b.bx, w.a.az - q.b.bz); if (j !== i && prev[j] < 0 && e < d && w.dax * q.dbx + w.daz * q.dbz > 0.7) { best = j; d = e; } }
    if (best >= 0) { const w = info[best]!; next[i] = best; prev[best] = i; gap[best] = (w.a.ax - q.b.bx) * q.dbx + (w.a.az - q.b.bz) * q.dbz; }
  });
  const done = new Uint8Array(all.length), walk = (i: number) => { let s = 0; for (; i >= 0 && !done[i]; i = next[i]) { done[i] = 1; at[i] = s += gap[i]; s += info[i]?.run ?? 0; } };
  for (let i = 0; i < all.length; i++) if (prev[i] < 0) walk(i); return at;
}

export function buildCurbs(raw: CurbStretch[], x0: number, z0: number): { lines: Float32Array; mesh: MeshData | null } {
  for (const c of raw) { orient(c); square(c); } const all = chains(raw), list = all.flat(), n = list.length; if (!n) return { lines: new Float32Array(0), mesh: null };
  const starts = startsOf(all), lines = new Float32Array(n * CURB_STRIDE), R = PROFILE.length, tall = list.filter(c => c.ea > LOW || c.eb > LOW).length, position = new Float32Array(tall * R * 6), normal = new Int16Array(tall * R * 8), uv = new Float32Array(tall * R * 4), color = new Uint8Array(tall * R * 8).fill(255) /* blue: sky in view */, index: number[] = []; let v = 0, i = 0;
  for (const [k, line] of all.entries()) {
    let s = starts[k];
    for (const c of line) {
      const s1 = s + length(c), base = v; if (length(c) >= STEP) lines.set([c.ax, c.az, c.bx, c.bz, c.max, c.maz, c.mbx, c.mbz, s, s1, c.ea, c.eb, c.zone], i++ * CURB_STRIDE);
      if (c.ea > LOW || c.eb > LOW) {
        for (const [x, z, mx, mz, y, e, at] of [[c.ax, c.az, c.max, c.maz, c.ya, c.ea, s], [c.bx, c.bz, c.mbx, c.mbz, c.yb, c.eb, s1]]) for (let r = 0; r < R; r++) {
          const [d, drop, na, nu] = PROFILE[r];
          const k = Math.min(1, e / CURB_H), h = drop === null ? -FOOT : e - drop * k, out = d * (drop === null ? 1 : k);
          position.set([x - mx * out - x0, y + h, z - mz * out - z0], v * 3); normal.set([-mx * na * 32767, nu * 32767, -mz * na * 32767, 0], v * 4); uv.set([at, DOWN[r]], v * 2); color[v * 4] = c.zone * 80; color[v * 4 + 3] = Math.round(k * 255); v++;
        }
        for (let k = 0; k < R - 1; k++) { const a = base + k, b = base + R + k; index.push(a, b, a + 1, b, b + 1, a + 1); }
      }
      s = s1;
    }
  }
  return { lines: lines.slice(0, i * CURB_STRIDE), mesh: tall ? { layer: 'curb', position, normal, uv, color, index: v > 65535 ? new Uint32Array(index) : new Uint16Array(index) } : null };
}
