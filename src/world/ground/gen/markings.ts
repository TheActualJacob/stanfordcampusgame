/** Painted road markings as flat convex polygons. US rules: yellow separates opposing traffic, white separates lanes going the same way. */
import { isMall } from './fixes';
import { Cls, pointInRings, type Area, type MapData } from '../../../core/mapdata';
import { at, project } from './geom';
import { area2, type Poly } from './convex';
import { TINT, WHITE, type Tint } from './layers';
import { GUTTER_W, isRoad, isStreet, type Chain, type Net } from './net';

export interface Mark { p: Poly; tint: Tint }
export interface Bounds { x0: number; z0: number; x1: number; z1: number }

const LINE = 0.12, STALL_W = 2.65, STALL_D = 5, STALL_LINE = 0.1;

/** Is a point on a carriageway at ground level, at least `margin` inside its edge? */
export function onRoad(net: Net, x: number, z: number, margin = 0, not?: Chain): boolean {
  for (const id of net.segGrid.at(x, z)) {
    const c = net.chains[net.segChain[id]]; if (c === not || c.lift || c.low || c.kind !== 'drive' || !isRoad(c.cls)) continue; const i = net.segIndex[id], p = c.pts, ax = p[i * 2 - 2], az = p[i * 2 - 1], dx = p[i * 2] - ax, dz = p[i * 2 + 1] - az, L2 = dx * dx + dz * dz || 1e-9, t = ((x - ax) * dx + (z - az) * dz) / L2, slack = 0.05 / Math.sqrt(L2); if (t < -slack || t > 1 + slack) continue;
    if (Math.abs(dx * (z - az) - dz * (x - ax)) / Math.sqrt(L2) <= c.half - margin) return true;
  }
  return false;
}

/** Is a point on any carriageway or path at ground level, with every edge pushed out by `grow`? */
export function onAnyWay(net: Net, x: number, z: number, grow = 0, not?: Chain, kind?: Chain['kind']): boolean {
  for (const id of net.segGrid.at(x, z)) { const c = net.chains[net.segChain[id]]; if (c !== not && !c.lift && !c.low && (!kind || c.kind === kind) && project(c.pts, c.cum, x, z).dist < c.half + (c.curb[0] || c.curb[1] ? 0.15 : 0) + Math.max(c.walk[0], c.walk[1]) + grow) return true; }
  return false;
}

/** Collects marks that touch the chunk. */
class Pen {
  marks: Mark[] = []; constructor(readonly b: Bounds) {}
  poly(p: Poly, tint: Tint = WHITE) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } const b = this.b; if (x1 <= b.x0 || x0 >= b.x1 || z1 <= b.z0 || z0 >= b.z1) return; if (area2(p) < 0) { const r: Poly = []; for (let i = p.length - 2; i >= 0; i -= 2) r.push(p[i], p[i + 1]); p = r; } this.marks.push({ p, tint }); }
  /** Line of the given width following a chain at lateral offset d, between arc lengths. */
  along(c: Chain, d: number, w: number, s0: number, s1: number, tint: Tint = WHITE) {
    s0 = Math.max(0, s0); s1 = Math.min(c.len, s1); if (s1 - s0 < 0.05) return; const p = c.pts, m = c.mit, a = d - w / 2, b = d + w / 2;
    for (let i = 1; i < c.cum.length; i++) { const c0 = c.cum[i - 1], c1 = c.cum[i]; if (c1 <= s0 + 1e-6) continue; if (c0 >= s1 - 1e-6) break; const L = c1 - c0, q: Poly = [], pt = (s: number, o: number) => { const u = (s - c0) / L, k = i * 2, x = (j: number) => p[j] + m[j] * o; q.push(x(k - 2) + (x(k) - x(k - 2)) * u, x(k - 1) + (x(k + 1) - x(k - 1)) * u); }, u0 = Math.max(s0, c0), u1 = Math.min(s1, c1); pt(u0, a); pt(u1, a); pt(u1, b); pt(u0, b); this.poly(q, tint); }
  }
  /** Marks in a local frame at a point of the chain: u forward along travel, v to the right of travel. */
  local(c: Chain, s: number, d: number, dir: 1 | -1, shapes: number[][], tint: Tint = WHITE) { const q = at(c.pts, c.cum, s), fx = q.dx * dir, fz = q.dz * dir, ox = q.x - q.dz * d, oz = q.z + q.dx * d; for (const g of shapes) { const p: Poly = []; for (let i = 0; i < g.length; i += 2) p.push(ox + fx * g[i] - fz * g[i + 1], oz + fz * g[i] + fx * g[i + 1]); this.poly(p, tint); } }
}

const HEAD = (u: number, v: number) => [u, v - 0.32, u + 0.95, v, u, v + 0.32], ARROW = {
  through: [[0, -0.07, 2.2, -0.07, 2.2, 0.07, 0, 0.07], HEAD(2.2, 0)],
  left: [[0, -0.07, 1.9, -0.07, 1.9, 0.07, 0, 0.07], [1.76, -0.55, 1.9, -0.55, 1.9, -0.07, 1.76, -0.07], [2.15, -0.55, 1.51, -0.55, 1.83, -1.3]],
  right: [[0, -0.07, 1.9, -0.07, 1.9, 0.07, 0, 0.07], [1.76, 0.07, 1.9, 0.07, 1.9, 0.55, 1.76, 0.55], [2.15, 0.55, 1.51, 0.55, 1.83, 1.3]],
};

/** How a street's width is divided. Offsets are to the right of the chain's direction. */
export interface LaneLayout { lane: number; perDir: number; turn: boolean; bike: number; edge: number }
export function laneLayout(c: Chain): LaneLayout {
  const edge = c.curb[0] || c.curb[1] ? GUTTER_W : 0.35, n = Math.max(1, c.lanes), two = !c.oneway, turn = two && n >= 3 && n % 2 === 1, wide = c.w - 2 * edge, bikeOk = c.cycle === 'lane' && isStreet(c.cls), sides = two ? 2 : 1, bike = bikeOk && (wide - sides * 1.4) / Math.max(two ? 2 : 1, n) >= 2.75 ? 1.4 : 0;
  return { lane: (wide - sides * bike) / Math.max(two ? 2 : 1, n), perDir: two ? Math.max(1, turn ? (n - 1) / 2 : n / 2) : n, turn, bike, edge };
}

const coveredOf = new WeakMap<Chain, Chain['mouths']>();
/** Stretches of a street that pass under another one painted at the same height, in the form of mouths on both sides (side 0). */
function covered(net: Net, c: Chain): Chain['mouths'] {
  let o = coveredOf.get(c); if (o) return o; o = []; coveredOf.set(c, o); if (c.grade > 0 || c.low) return o;
  const seen = new Set<Chain>([c]);
  for (let i = 1; i < c.cum.length; i++) for (const id of net.segGrid.query(Math.min(c.pts[i * 2 - 2], c.pts[i * 2]), Math.min(c.pts[i * 2 - 1], c.pts[i * 2 + 1]), Math.max(c.pts[i * 2 - 2], c.pts[i * 2]), Math.max(c.pts[i * 2 - 1], c.pts[i * 2 + 1]))) {
    const b = net.chains[net.segChain[id]]; if (seen.has(b)) continue; seen.add(b); if (b.grade <= c.grade || b.lift || b.kind !== 'drive' || !isRoad(b.cls) || b.nodeS.some(q => c.nodeS.some(r => r.n === q.n))) continue;
    let from = -1; for (let s = 0; s <= c.len + 0.5; s += 0.5) { const q = at(c.pts, c.cum, Math.min(s, c.len)), h = project(b.pts, b.cum, q.x, q.z), on = s <= c.len && h.dist < b.half + 0.4 && h.s > 0.01 && h.s < b.len - 0.01; if (on && from < 0) from = s; if (!on && from >= 0) { o.push([from - 0.5, s, 0, -1]); from = -1; } }
  }
  return o;
}
/** Stretches of [s0, s1] outside the mouths of joining streets on the given sides. */
function clearRuns(net: Net, c: Chain, s0: number, s1: number, side: -1 | 0 | 1, maxCls: Cls): [number, number][] {
  let runs: [number, number][] = s1 > s0 ? [[s0, s1]] : [];
  for (const [a, b, sd, cls] of [...c.mouths, ...covered(net, c)]) { if ((side && sd && sd !== side) || cls > maxCls) continue; const o: [number, number][] = []; for (const [p, q] of runs) { if (b <= p || a >= q) { o.push([p, q]); continue; } if (a > p) o.push([p, a]); if (b < q) o.push([b, q]); } runs = o; }
  return runs.filter(([a, b]) => b - a > 1);
}

interface Crossing { s: number; /** half extent along the road at its centre line */ hw: number; /** the same over the full width of the road, which is more for a slanted crosswalk */ reach: number }
const crossingNodes = new WeakMap<Net, Map<number, { chain: Chain; s: number }>>();
/** Mapped crosswalks on a chain. */
function crossingsOf(net: Net, c: Chain): Crossing[] {
  let nodes = crossingNodes.get(net);
  if (!nodes) { nodes = new Map(); for (const w of net.chains) if (w.cls === Cls.Crossing) for (const q of w.nodeS) nodes.set(q.n, { chain: w, s: q.s }); crossingNodes.set(net, nodes); }
  const o: Crossing[] = [];
  for (const q of c.nodeS) {
    const w = nodes.get(q.n); if (!w) continue; const u = at(c.pts, c.cum, q.s), v = at(w.chain.pts, w.chain.cum, w.s), sin = Math.max(0.5, Math.abs(u.dx * v.dz - u.dz * v.dx)), hw = w.chain.half / sin;
    o.push({ s: q.s, hw, reach: hw + (Math.sqrt(1 - Math.min(1, sin * sin)) / sin) * c.half });
  }
  return o;
}

/** What an approach meets at the end of a chain: 0 nothing, 1 lights, 2 stop, 3 yield. Signs are often mapped at the stop line instead of the junction. */
function endControl(net: Net, map: MapData, c: Chain, end: 0 | 1): number {
  const node = c.nodeS[end ? c.nodeS.length - 1 : 0].n; if (net.signals.has(node)) return 1; if (map.nodes[node].control) return map.nodes[node].control;
  const from = end ? c.len : 0, reach = (end ? c.set1 : c.set0) + 12; for (const q of c.nodeS) if (Math.abs(q.s - from) < reach && map.nodes[q.n].control > 1) return map.nodes[q.n].control; return 0;
}

function streetLines(net: Net, map: MapData, c: Chain, pen: Pen, lo: number, hi: number) {
  const L = laneLayout(c), two = !c.oneway, major = c.cls <= Cls.Tertiary || c.lanes > 2, s0 = c.set0, s1 = c.len - c.set1; if (s1 - s0 < 2) return;
  const ctl0 = endControl(net, map, c, 0), ctl1 = endControl(net, map, c, 1), walks = major || ctl0 || ctl1 ? crossingsOf(net, c) : [];
  // stop lines sit behind the crosswalk nearest to the junction
  const stopAt = (end: 0 | 1) => { let s = end ? s1 - 0.6 : s0 + 0.6; for (const w of walks) if (end ? w.s > c.len - c.set1 - 9 : w.s < c.set0 + 9) s = end ? Math.min(s, w.s - w.reach - 1.2) : Math.max(s, w.s + w.reach + 1.2); return s; };
  const long = s1 - s0 > (ctl0 && ctl1 ? 14 : 5), stop1 = ctl1 && c.set1 > 0 && long ? stopAt(1) : null, stop0 = ctl0 && c.set0 > 0 && long && two ? stopAt(0) : null, a = stop0 ?? (c.set0 ? s0 + 0.5 : 0), b = stop1 ?? (c.set1 ? s1 - 0.5 : c.len), inner = L.turn ? L.lane / 2 : 0;
  const runs = (side: -1 | 0 | 1, cls: Cls) => clearRuns(net, c, Math.max(a, lo), Math.min(b, hi), side, cls), skipWalk = (r: [number, number][]) => { let o = r; for (const w of walks) o = o.flatMap(([p, q]): [number, number][] => { const x = w.s - w.hw - 0.3, y = w.s + w.hw + 0.3; return y <= p || x >= q ? [[p, q]] : [[p, x], [y, q]].filter(([m, n]) => n - m > 0.5) as [number, number][]; }); return o; };
  const solid = (d: number, w: number, tint: Tint, side: -1 | 0 | 1, cls: Cls = Cls.Residential) => { for (const [p, q] of skipWalk(runs(side, cls))) pen.along(c, d, w, p, q, tint); };
  const dashed = (d: number, on: number, off: number, tint: Tint) => { const cyc = on + off; for (const [p, q] of skipWalk(runs(0, Cls.Tertiary))) for (let k = Math.floor((p - a) / cyc); a + k * cyc < q; k++) { const u = Math.max(p, a + k * cyc), v = Math.min(q, a + k * cyc + on); if (v - u > 0.8) pen.along(c, d, LINE, u, v, tint); } };
  const fast = c.cls <= Cls.Trunk, on = fast ? 3.6 : 2.4, off = fast ? 9 : 4.9;
  if (major && two) {
    if (L.turn) for (const sd of [-1, 1]) { solid(sd * (inner + 0.09), 0.1, TINT.yellow, 0); dashed(sd * (inner - 0.13), 1.5, 4.5, TINT.yellow); } else { solid(-0.14, 0.1, TINT.yellow, 0); solid(0.14, 0.1, TINT.yellow, 0); }
    for (const sd of [-1, 1]) for (let k = 1; k < L.perDir; k++) dashed(sd * (inner + k * L.lane), on, off, WHITE);
  }
  if (major && !two) { const left = -(c.half - L.edge); for (let k = 1; k < L.perDir; k++) dashed(left + k * L.lane, on, off, WHITE); if (!c.curb[0]) solid(left, LINE, TINT.yellow, -1, Cls.Service); if (!c.curb[1]) solid(c.half - L.edge, LINE, WHITE, 1, Cls.Service); }
  if (major && two && !c.curb[0] && !c.curb[1]) for (const sd of [-1, 1] as const) solid(sd * (c.half - L.edge), LINE, WHITE, sd, Cls.Service);
  if (L.bike) for (const sd of two ? ([-1, 1] as const) : ([1] as const)) solid(sd * (c.half - L.edge - L.bike), LINE, WHITE, sd, Cls.Service);
  // stop lines and arrows on the approach to signals and stop signs
  for (const end of [1, 0] as const) {
    const s = end ? stop1 : stop0; if (s === null) continue; const dir = end ? 1 : -1, ctl = end ? ctl1 : ctl0, v0 = two ? (L.turn && L.perDir >= 1 ? -inner : 0.3) : -(c.half - L.edge), v1 = c.half - L.edge; if (v1 - v0 < 1) continue;
    pen.local(c, s, 0, dir, [[-0.4, v0, 0, v0, 0, v1, -0.4, v1]]);
    if (ctl !== 1 || !major || s1 - s0 < 30) continue; const lanes = L.perDir + (L.turn ? 1 : 0); if (lanes < 2) continue;
    for (let k = 0; k < lanes; k++) { const v = two ? (L.turn ? k * L.lane : (k + 0.5) * L.lane) : v0 + (k + 0.5) * L.lane, kind = k === 0 ? 'left' : k === lanes - 1 && lanes > 2 ? 'right' : 'through'; for (const back of [7, 21]) pen.local(c, s - dir * back, dir * v, dir, ARROW[kind]); }
  }
}

/** Markings of one street, for decks that are drawn separately. */
export function streetMarks(net: Net, map: MapData, c: Chain, b: Bounds): Mark[] { const pen = new Pen(b); streetLines(net, map, c, pen, 0, c.len); return pen.marks; }

function crosswalk(net: Net, map: MapData, c: Chain, pen: Pen) {
  const tag = map.edges[c.edges[0]].crossing ?? map.edges[c.edges[c.edges.length - 1]].crossing ?? 'marked'; if (/^(no|unmarked)$/.test(tag)) return; const bars = /ladder|zebra|marked|yes/.test(tag);
  const step = 0.25; let from = -1;
  const flush = (sa: number, sb: number) => {
    if (sb - sa < 2.5) return;
    if (!bars) { for (const d of [-1, 1]) { const off = d * (c.half - 0.15); let run = -1; for (let s = sa + 0.3; ; s += 0.5) { const e = Math.min(s, sb - 0.3), q = at(c.pts, c.cum, e), ok = onRoad(net, q.x - q.dz * (off + d * 0.2), q.z + q.dx * (off + d * 0.2), 0.06) && e >= s; if (ok && run < 0) run = e; if (!ok && run >= 0) { pen.along(c, off, 0.3, run, e - 0.5 > run ? s - 0.5 : run); run = -1; } if (e < s) { break; } } } return; }
    const mid = at(c.pts, c.cum, (sa + sb) / 2); let tx = -mid.dz, tz = mid.dx, bd = 1e9; for (const id of net.segGrid.at(mid.x, mid.z)) { const r = net.chains[net.segChain[id]]; if (r.kind !== 'drive' || !isRoad(r.cls)) continue; const h = project(r.pts, r.cum, mid.x, mid.z); if (h.dist - r.half < bd) { bd = h.dist - r.half; const o = at(r.pts, r.cum, h.s); tx = o.dx; tz = o.dz; } }
    const sin = Math.abs(mid.dx * tz - mid.dz * tx); if (sin < 0.5) { tx = -mid.dz; tz = mid.dx; } const k = c.half / Math.max(0.5, sin), n = Math.floor((sb - sa - 0.5) / 1.05), lead = (sb - sa - (n - 1) * 1.05) / 2;
    for (let i = 0; i < n; i++) { const p: Poly = []; let ok = true; for (const [ds, t] of [[-0.22, -k], [0.22, -k], [0.22, k], [-0.22, k]]) { const q = at(c.pts, c.cum, sa + lead + i * 1.05 + ds), x = q.x + tx * t, z = q.z + tz * t; p.push(x, z); if (!onRoad(net, x, z, 0.05)) ok = false; } if (ok) pen.poly(p); }
  };
  for (let s = 0; ; s += step) { const e = Math.min(s, c.len), q = at(c.pts, c.cum, e), ok = e >= s && onRoad(net, q.x, q.z, 0.1); if (ok && from < 0) from = e; if (!ok && from >= 0) { flush(from, e >= s ? e - step : e); from = -1; } if (e < s) break; }
}

/** Angle-free parking bays along aisles inside mapped lots that have no mapped bays of their own. */
function parkingBays(net: Net, map: MapData, c: Chain, lots: Area[], stalls: Area[], pen: Pen, lo: number, hi: number) {
  const inLot = (x: number, z: number) => lots.some(a => x >= a.bbox[0] && x <= a.bbox[2] && z >= a.bbox[1] && z <= a.bbox[3] && pointInRings(a.rings, x, z)), pt = (s: number, d: number) => { const q = at(c.pts, c.cum, s); return [q.x - q.dz * d, q.z + q.dx * d]; };
  for (const side of [-1, 1]) {
    const n = Math.floor((c.len - 1) / STALL_W); if (n < 1) continue; const off = (c.len - n * STALL_W) / 2; let prev = false;
    for (let k = Math.max(0, Math.floor((lo - off) / STALL_W)); k <= n; k++) {
      const s = off + k * STALL_W; if (s > hi + STALL_W) break; let ok = k < n;
      if (ok) { const [cx, cz] = pt(s + STALL_W / 2, side * (c.half + STALL_D / 2)); ok = inLot(cx, cz) && !stalls.some(a => cx >= a.bbox[0] - 1 && cx <= a.bbox[2] + 1 && cz >= a.bbox[1] - 1 && cz <= a.bbox[3] + 1);
        if (ok) { const u = at(c.pts, c.cum, s), v = at(c.pts, c.cum, s + STALL_W); if (u.dx * v.dx + u.dz * v.dz < 0.985 || project(c.pts, c.cum, cx, cz).dist < c.half + STALL_D / 2 - 0.2) ok = false; }
        if (ok) for (const id of net.segGrid.query(cx - 6, cz - 6, cx + 6, cz + 6)) { const r = net.chains[net.segChain[id]]; if (r === c || r.kind !== 'drive') continue; const h = project(r.pts, r.cum, cx, cz), gap = h.dist - r.half, o = at(r.pts, r.cum, h.s), m = at(c.pts, c.cum, s), parallel = Math.abs(o.dx * m.dx + o.dz * m.dz) > 0.9, need = r.cls !== Cls.ParkingAisle ? 1.4 : parallel ? STALL_D / 2 + (r.id < c.id ? 0.05 : -0.05) : r.id < c.id ? STALL_D + 1.4 : 1.4; if (gap < need) { ok = false; break; } }
        if (ok) for (const [ds, d] of [[0.15, 0.3], [STALL_W - 0.15, 0.3], [0.15, STALL_D], [STALL_W - 0.15, STALL_D]]) { const [x, z] = pt(s + ds, side * (c.half + d)); if (!inLot(x, z) || onRoad(net, x, z, -0.1, c)) { ok = false; break; } } }
      if (ok || prev) { const q = at(c.pts, c.cum, s), ux = (q.dx * STALL_LINE) / 2, uz = (q.dz * STALL_LINE) / 2, [ax, az] = pt(s, side * (c.half + 0.1)), [bx, bz] = pt(s, side * (c.half + STALL_D)); pen.poly([ax - ux, az - uz, ax + ux, az + uz, bx + ux, bz + uz, bx - ux, bz - uz]); }
      prev = ok;
    }
  }
}

/** Outline of mapped parking bays. */
function stallLines(a: Area, pen: Pen) { const r = a.rings[0]; for (let i = 2; i < r.length; i += 2) { const dx = r[i] - r[i - 2], dz = r[i + 1] - r[i - 1], l = Math.hypot(dx, dz); if (l < 0.5) continue; const nx = (-dz / l) * STALL_LINE * 0.5, nz = (dx / l) * STALL_LINE * 0.5; pen.poly([r[i - 2] - nx, r[i - 1] - nz, r[i] - nx, r[i + 1] - nz, r[i] + nx, r[i + 1] + nz, r[i - 2] + nx, r[i - 1] + nz]); } }

export function roadMarks(net: Net, map: MapData, b: Bounds, pick?: (c: Chain) => boolean): { road: Mark[]; lots: Mark[] } {
  const pen = new Pen(b), lot = new Pen(b), span = new Map<number, [number, number]>();
  for (const id of net.segGrid.query(b.x0 - 6, b.z0 - 6, b.x1 + 6, b.z1 + 6)) { const c = net.chains[net.segChain[id]], i = net.segIndex[id], s = span.get(c.id); if (s) { s[0] = Math.min(s[0], c.cum[i - 1]); s[1] = Math.max(s[1], c.cum[i]); } else span.set(c.id, [c.cum[i - 1], c.cum[i]]); }
  let lots: Area[] | null = null, stalls: Area[] = [];
  for (const [id, [s0, s1]] of [...span].sort((p, q) => p[0] - q[0])) {
    const c = net.chains[id]; if (c.lift || (pick && !pick(c))) continue;
    if (isMall(c.name)) continue;
    if (c.kind === 'drive' && c.cls <= Cls.Residential) streetLines(net, map, c, pen, s0, s1); else if (c.cls === Cls.Crossing) crosswalk(net, map, c, pen);
    else if (c.cls === Cls.ParkingAisle && c.len > 6) { if (!lots) { const near = [...map.areaGrid.query(b.x0 - 8, b.z0 - 8, b.x1 + 8, b.z1 + 8)]; lots = near.filter(a => a.kind === 'parking'); stalls = near.filter(a => a.kind === 'stall'); } if (lots.length) parkingBays(net, map, c, lots, stalls, lot, s0, s1); }
  }
  for (const a of map.areaGrid.query(b.x0, b.z0, b.x1 - 0.01, b.z1 - 0.01)) if (a.kind === 'stall') stallLines(a, lot);
  return { road: pen.marks, lots: lot.marks };
}
