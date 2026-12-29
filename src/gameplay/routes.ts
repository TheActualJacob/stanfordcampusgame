/** Polyline helpers and road/bike routes for races, chases, shuttles and trials. */
import { MASK, type MapData } from '../core/mapdata';
import { angDiff, dist, type Spot, type XZ } from './places';

export class Polyline {
  readonly cum: Float32Array; readonly len: number;
  constructor(readonly pts: ArrayLike<number>) { const n = pts.length / 2; this.cum = new Float32Array(n); for (let i = 1; i < n; i++) this.cum[i] = this.cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]); this.len = this.cum[n - 1] ?? 0; }
  at(s: number): XZ & { heading: number } { const c = this.cum, p = this.pts; if (c.length < 2) return { x: p[0], z: p[1], heading: 0 }; s = Math.max(0, Math.min(this.len, s)); let lo = 1, hi = c.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] < s) lo = m + 1; else hi = m; } const i = lo, L = c[i] - c[i - 1] || 1, t = (s - c[i - 1]) / L, dx = p[i * 2] - p[i * 2 - 2], dz = p[i * 2 + 1] - p[i * 2 - 1]; return { x: p[i * 2 - 2] + dx * t, z: p[i * 2 - 1] + dz * t, heading: Math.atan2(dz, dx) }; }
  /** Arc length of the closest point, searching only [from, to] so self-crossing routes do not jump. */
  project(x: number, z: number, from = 0, to = this.len): { s: number; dist: number } { const p = this.pts, c = this.cum; let s = from, d = 1e9; for (let i = 1; i < c.length; i++) { if (c[i] < from || c[i - 1] > to) continue; const ax = p[i * 2 - 2], az = p[i * 2 - 1], dx = p[i * 2] - ax, dz = p[i * 2 + 1] - az, L2 = dx * dx + dz * dz || 1e-6, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), e = Math.hypot(x - ax - dx * t, z - az - dz * t); if (e < d) { d = e; s = c[i - 1] + Math.sqrt(L2) * t; } } return { s, dist: d }; }
}

export interface Course { line: Polyline; len: number; /** Checkpoints in order; the last one is the finish. */ gates: (XZ & { heading: number; /** metres along the line */ s: number })[]; start: Spot }

const joined = (map: MapData, stops: XZ[], mask: number): Float32Array | null => {
  const out: number[] = [];
  for (let i = 1; i < stops.length; i++) { const p = map.findPath(stops[i - 1], stops[i], mask, { oneway: mask === MASK.drive }); if (!p) return null; for (let k = out.length ? 2 : 0; k < p.pts.length; k++) out.push(p.pts[k]); }
  return new Float32Array(out);
};
/** Cut stretches that go up a street and straight back down it, so racers never meet head-on. A loop is also trimmed where its ends overlap. */
export function noRetrace(pts: ArrayLike<number>, loop: boolean): number[] {
  const s: number[][] = [], same = (a: number[] | undefined, b: number[]) => !!a && Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.6;
  for (let i = 0; i < pts.length; i += 2) { const p = [pts[i], pts[i + 1]]; if (same(s[s.length - 1], p)) continue; if (same(s[s.length - 2], p)) { s.pop(); continue; } s.push(p); }
  if (loop) while (s.length > 6 && same(s[1], s[s.length - 2])) { s.pop(); s.shift(); }
  return s.flat();
}
export function routeLength(map: MapData, a: XZ, b: XZ, mask: number = MASK.drive): number { return map.findPath(a, b, mask, { oneway: false })?.len ?? dist(a, b) * 1.4; }

/** Route through stops. `loop` returns to the first stop. Gates sit about `gap` metres apart, nudged off sharp corners. */
export function buildCourse(map: MapData, stops: XZ[], o: { loop?: boolean; gap?: number; mask?: number } = {}): Course | null {
  const raw = joined(map, o.loop ? [...stops, stops[0]] : stops, o.mask ?? MASK.drive); if (!raw || raw.length < 4) return null; const pts = noRetrace(raw, !!o.loop); if (pts.length < 6) return null;
  const line = new Polyline(pts), n = Math.max(2, Math.round(line.len / (o.gap ?? 170))), step = line.len / n, gates: Course['gates'] = [];
  for (let i = 1; i <= n; i++) {
    let s = Math.min(line.len, i * step);
    if (i < n) for (const d of [0, 14, -14, 28, -28, 45, -45]) { const q = line.at(s + d); if (map.buildingAt(q.x, q.z)) continue; const h0 = line.at(s + d - 8).heading, h1 = line.at(s + d + 8).heading; if (Math.abs(angDiff(h0, h1)) < 0.35) { s += d; break; } }
    // Out-and-back spurs can put two gates side by side; one is enough.
    const p = { ...line.at(s), s: Math.min(line.len, s) }, last = gates[gates.length - 1]; if (last && dist(last, p) < 40) { if (i < n) continue; gates.pop(); } gates.push(p);
  }
  const a = line.at(2), nm = stops[0] as Partial<Spot>; return { line, len: line.len, gates, start: { ...a, name: nm.name ?? '' } };
}
