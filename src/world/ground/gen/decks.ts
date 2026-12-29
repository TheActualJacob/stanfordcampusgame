/**
 * Bridge profiles. A deck is the tightest line that stays on or above the ground between its two ends, so it is straight across a valley
 * and never cuts into a bank. Bridges over ground that the height map shows as flat stay painted on the terrain like any other road.
 */
import type { MapData } from '../../../core/mapdata';
import { project } from './geom';
import type { Chain, Net } from './net';

/** Smallest gap under the deck that makes it a structure instead of a painted road. */
const MIN_GAP = 0.4;
/** Highest ground under a chain around each of its points: across its width and half way to both neighbours, where the terrain may crease. */
function groundLine(map: MapData, c: Chain): number[] {
  const o: number[] = [], n = c.cum.length - 1, p = c.pts, m = c.mit;
  const across = (i: number, k: number, f: number) => {
    const x = p[i * 2] + (p[k * 2] - p[i * 2]) * f, z = p[i * 2 + 1] + (p[k * 2 + 1] - p[i * 2 + 1]) * f; let top = map.height(x, z);
    for (const s of [-1, -0.5, 0.5, 1]) top = Math.max(top, map.height(x + m[i * 2] * c.half * s, z + m[i * 2 + 1] * c.half * s)); return top;
  };
  for (let i = 0; i <= n; i++) o.push(Math.max(across(i, i, 0), ...[Math.max(0, i - 1), Math.min(n, i + 1)].flatMap(k => [across(i, k, 0.25), across(i, k, 0.5)])) + 0.03);
  for (const i of [0, n]) o[i] = map.height(p[i * 2], p[i * 2 + 1]) + 0.02; return o;
}
/** Upper hull of the ground line over arc length: the deck profile. */
function deckLine(c: Chain, ground: number[]): Float64Array {
  const s = c.cum, hull: number[] = [];
  for (let i = 0; i < ground.length; i++) {
    while (hull.length > 1) { const a = hull[hull.length - 2], b = hull[hull.length - 1]; if ((ground[b] - ground[a]) * (s[i] - s[a]) > (ground[i] - ground[a]) * (s[b] - s[a])) break; hull.pop(); }
    hull.push(i);
  }
  const y = new Float64Array(ground.length); for (let h = 1; h < hull.length; h++) { const a = hull[h - 1], b = hull[h]; for (let i = a; i <= b; i++) y[i] = ground[a] + ((ground[b] - ground[a]) * (s[i] - s[a])) / (s[b] - s[a] || 1); }
  return y;
}
function slab(map: MapData, c: Chain): void {
  const y = new Float64Array(c.cum.length); for (let i = 0; i < y.length; i++) { let best = 1e9; for (const k of c.edges) { const e = map.edges[k], h = project(Array.from(e.pts), Array.from(e.cum), c.pts[i * 2], c.pts[i * 2 + 1]); if (h.dist >= best || !e.y) continue; best = h.dist; let q = 1; while (q < e.cum.length - 1 && e.cum[q] < h.s) q++; y[i] = e.y[q - 1] + (e.y[q] - e.y[q - 1]) * Math.max(0, Math.min(1, (h.s - e.cum[q - 1]) / (e.cum[q] - e.cum[q - 1] || 1))); } }
  c.deck = y; c.lift = true;
}
/** Gives every bridge chain its deck profile and marks the ones that need a structure. */
export function liftBridges(map: MapData, chains: Chain[]): void {
  for (const c of chains) {
    if (c.low && c.bridge) { slab(map, c); continue; } // a path in an underpass: its heights come with the map
    if (!c.bridge || c.len < 4) continue; const ground = groundLine(map, c), y = deckLine(c, ground); let gap = 0;
    for (let i = 0; i < y.length; i++) gap = Math.max(gap, y[i] - map.height(c.pts[i * 2], c.pts[i * 2 + 1]));
    c.deck = y; c.lift = gap > MIN_GAP;
  }
}
export function deckAt(c: Chain, s: number): number {
  const y = c.deck!, t = c.cum; let i = 1; while (i < t.length - 1 && t[i] < s) i++; const f = Math.max(0, Math.min(1, (s - t[i - 1]) / (t[i] - t[i - 1] || 1))); return y[i - 1] + (y[i] - y[i - 1]) * f;
}
/** Copies the finished deck heights back to the map's bridge edges, so everything that drives along `edge.y` stays on the deck. */
export function writeDecks(map: MapData, net: Net): void {
  for (const e of map.edges) {
    if (!e.bridge) continue; const c = net.chains[net.chainOf[e.i]]; if (!c?.deck) continue;
    // enough points for straight interpolation to follow the profile
    const pts: number[] = []; for (let i = 0; i < e.pts.length; i += 2) { if (i) { const ax = e.pts[i - 2], az = e.pts[i - 1], n = Math.ceil(Math.hypot(e.pts[i] - ax, e.pts[i + 1] - az) / 6); for (let k = 1; k < n; k++) pts.push(ax + ((e.pts[i] - ax) * k) / n, az + ((e.pts[i + 1] - az) * k) / n); } pts.push(e.pts[i], e.pts[i + 1]); }
    const n = pts.length / 2, cum = new Float32Array(n), y = new Float32Array(n); for (let i = 0; i < n; i++) { if (i) cum[i] = cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]); y[i] = deckAt(c, project(c.pts, c.cum, pts[i * 2], pts[i * 2 + 1]).s); }
    e.pts = Float32Array.from(pts); e.cum = cum; e.y = y;
  }
}
