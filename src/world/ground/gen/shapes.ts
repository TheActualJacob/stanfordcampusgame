/** Convex shapes for everything built from centrelines around one chunk: carriageways, gutters, curbs, sidewalks, verges, driveways, paths. */
import { Cls } from '../../../core/mapdata';
import { at, project, type Pts } from './geom';
import { makeShape, type Poly, type Shape } from './convex';
import { L, WHITE, type Tint } from './layers';
import { CURB_W, GUTTER_W, WALK_W, cornerShape, isRoad, type Arm, type Chain, type Corner, type Net } from './net';

/** road: always on top, never raised. raised: curb-high surfaces. flat: driveways and paths at terrain level. Each list is sorted by priority. */
export interface ShapeSet { road: Shape[]; raised: Shape[]; flat: Shape[] }

type Out = NonNullable<Shape['out']>;
const OVERLAP = 0.12;
const LEFT = 1, RIGHT = 2, CAP0 = 4, CAP1 = 8;

/** Part of a centreline segment between lateral offsets d0 < d1 (right positive). */
export function stripShape(c: Chain, i: number, d0: number, d1: number, layer: number, prio: number, tint: Tint, free: number, over = 0): Shape | null {
  const p = c.pts, m = c.mit, a = i * 2 - 2, b = i * 2;
  const ax = m[a], az = m[a + 1], bx = m[b], bz = m[b + 1], dx = p[b] - p[a], dz = p[b + 1] - p[a + 1], l = Math.hypot(dx, dz); if (l < 1e-3) return null;
  // in a bend tighter than the strip is wide the two ends cross at this offset; the neighbours cover what lies beyond it
  const g = ((bx - ax) * dx + (bz - az) * dz) / l; if (Math.abs(g) > 1e-9) { const x = (-l / g) * 0.97; if (x > 0) d1 = Math.min(d1, x); else d0 = Math.max(d0, x); if (d1 - d0 < 1e-3) return null; }
  const out: Out = [];
  if (free & LEFT) out.push([0, -ax, -az, -bx, -bz]); if (free & RIGHT) out.push([2, bx, bz, ax, az]); if (free & CAP1) out.push([1, dx / l, dz / l, dx / l, dz / l]); if (free & CAP0) out.push([3, -dx / l, -dz / l, -dx / l, -dz / l]);
  // the ends of a chain run on by `over` so that surfaces meeting at a node overlap instead of leaving a hairline
  const u = over && a === 0 ? over / l : 0, v = over && b === p.length - 2 ? over / l : 0, x0 = p[a] - dx * u, z0 = p[a + 1] - dz * u, x1 = p[b] + dx * v, z1 = p[b + 1] + dz * v;
  return makeShape([x0 + ax * d0, z0 + az * d0, x1 + bx * d0, z1 + bz * d0, x1 + bx * d1, z1 + bz * d1, x0 + ax * d1, z0 + az * d1], layer, prio, tint, out.length ? out : null);
}

function fan(px: number, pz: number, rim: Pts, i0: number, i1: number, layer: number, prio: number, tint: Tint, to: Shape[]) {
  const n = rim.length / 2; if (n < 2) return; const nm = rimMiters(rim, px, pz);
  for (let i = 0; i < n - 1; i++) { const s = makeShape([px, pz, rim[i * 2], rim[i * 2 + 1], rim[i * 2 + 2], rim[i * 2 + 3]], layer, prio, tint, i >= i0 && i < i1 ? [[1, nm[i * 2], nm[i * 2 + 1], nm[i * 2 + 2], nm[i * 2 + 3]]] : null); if (s) to.push(s); }
}
/** Outward miters of an open rim; outward = away from the fan centre side (left-hand interior). */
function rimMiters(r: Pts, _px: number, _pz: number): Pts {
  const n = r.length / 2, o: Pts = [];
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = r[b * 2] - r[a * 2], dz = r[b * 2 + 1] - r[a * 2 + 1], l = Math.hypot(dx, dz) || 1; o.push(dz / l, -dx / l); }
  return o;
}
/** Band between two rims with the same number of points; `outer` is farther from the road. */
function ring(inner: Pts, outer: Pts, layer: number, prio: number, tint: Tint, free: boolean, to: Shape[]) {
  const n = Math.min(inner.length, outer.length) / 2, nm = rimMiters(outer, 0, 0);
  for (let i = 0; i < n - 1; i++) {
    const k = i * 2, e: Out | null = free ? [[2, nm[k], nm[k + 1], nm[k + 2], nm[k + 3]]] : null;
    // rims run clockwise seen from the pavement side, so the outer edge closes the loop backwards
    const s = makeShape([inner[k + 2], inner[k + 3], inner[k], inner[k + 1], outer[k], outer[k + 1], outer[k + 2], outer[k + 3]], layer, prio, tint, e); if (s) to.push(s);
  }
}

const armCurb = (a: Arm, side: 'R' | 'L') => a.chain.curb[(side === 'R') === (a.dir === 1) ? 1 : 0];
const armWalk = (a: Arm, side: 'R' | 'L') => a.chain.walk[(side === 'R') === (a.dir === 1) ? 1 : 0];
/** Is the first segment of a path arm a sidewalk raised with a curb? */
const armRaised = (a: Arm) => { const c = a.chain; if (!c.attach) return false; let i = 1; while (i < c.cum.length - 1 && c.cum[i] < a.s + (a.dir === 1 ? 0.01 : -0.01)) i++; return c.attach[i] >= 0; };
const FLAT_PRIO: Partial<Record<Cls, number>> = { [Cls.Driveway]: 10, [Cls.Pedestrian]: 12, [Cls.Cycleway]: 13, [Cls.Footway]: 14, [Cls.Sidewalk]: 14, [Cls.Steps]: 14, [Cls.Crossing]: 15, [Cls.Path]: 16, [Cls.Track]: 17 };

function cornerShapes(q: Corner, net: Net, detail: boolean, to: ShapeSet) {
  const { a, b } = q, A = a.chain, B = b.chain, minor = A.cls >= B.cls ? A : B; if (q.rim.length < 4) return;
  if (isRoad(A.cls) && isRoad(B.cls)) {
    const ca = detail && armCurb(a, 'R'), cb = detail && armCurb(b, 'L'), n = q.i1 - q.i0, prio = 0.5 + minor.cls * 0.01;
    if (!ca && !cb) { fan(q.px, q.pz, q.rim, q.i0, q.i1, minor.layer, prio, WHITE, to.road); return; }
    const base = q.rim.slice(q.i0 * 2, q.i1 * 2 + 2), rimAt = (ka: number, kb: number) => { const s = cornerShape(a, b, ka, kb, Math.max(0.6, q.r - (ka + kb) / 2), n); return s && s.i1 - s.i0 === n ? s.rim.slice(s.i0 * 2, s.i1 * 2 + 2) : null; };
    // asphalt reaches over the straight gutters inside the mouth; where both sides have curbs a gutter follows the curve
    const inner = cornerShape(a, b, ca ? -GUTTER_W : 0, cb ? -GUTTER_W : 0, q.r + (ca && cb ? GUTTER_W : GUTTER_W / 2), n); if (inner) fan(inner.px, inner.pz, inner.rim, -1, -1, minor.layer, prio, WHITE, to.road);
    fan(q.px, q.pz, q.rim, q.i0, q.i1, ca && cb ? L.concrete : minor.layer, 1.5, WHITE, to.road);
    const curb = rimAt(ca ? CURB_W : 0.01, cb ? CURB_W : 0.01); if (!curb) return;
    const wa = armWalk(a, 'R'), wb = armWalk(b, 'L'), straight = Math.cos(a.ang - b.ang) < -0.85, landing = !straight && ca && cb && A.cls <= Cls.Residential && B.cls <= Cls.Residential, w = Math.max(wa, wb, landing ? WALK_W : 0);
    const back = w > 0 ? rimAt(CURB_W + (ca ? w : 0), CURB_W + (cb ? w : 0)) : null;
    ring(base, back ?? curb, L.concrete, back ? 1.5 : 0.5, WHITE, true, to.raised);
    return;
  }
  const raised = detail && armRaised(a) && armRaised(b), prio = (FLAT_PRIO[minor.cls] ?? 14) + 0.5;
  fan(q.px, q.pz, q.rim, q.i0, q.i1, minor.layer, raised ? 1.4 : prio, WHITE, raised ? to.raised : to.flat); void net;
}

/** Strip of verge between a raised sidewalk segment and the curb it belongs to. */
function vergeShapes(net: Net, c: Chain, i: number, to: Shape[]) {
  const st = net.chains[c.attach![i]], p = c.pts, L0 = c.cum[i] - c.cum[i - 1], n = Math.max(1, Math.ceil(L0 / 10)); let prev: { x: number; z: number; s: number; qx: number; qz: number; side: number } | null = null;
  for (let k = 0; k <= n; k++) {
    const u = k / n, x = p[i * 2 - 2] + (p[i * 2] - p[i * 2 - 2]) * u, z = p[i * 2 - 1] + (p[i * 2 + 1] - p[i * 2 - 1]) * u, h = project(st.pts, st.cum, x, z), o = at(st.pts, st.cum, h.s), side = h.d > 0 ? 1 : -1;
    const cur = { x, z, s: h.s, qx: o.x - o.dz * st.half * side, qz: o.z + o.dx * st.half * side, side };
    if (prev && prev.side === side && Math.abs(cur.s - prev.s) < (L0 / n) * 1.6 + 0.5) {
      const q: Poly = [prev.x, prev.z, cur.x, cur.z, cur.qx, cur.qz, prev.qx, prev.qz], r: Poly = [prev.qx, prev.qz, cur.qx, cur.qz, cur.x, cur.z, prev.x, prev.z], free = (v: Poly): Out => { const o: Out = []; for (const e of [1, 3]) { const f = (e + 1) % 4, dx = v[f * 2] - v[e * 2], dz = v[f * 2 + 1] - v[e * 2 + 1], l = Math.hypot(dx, dz) || 1; o.push([e, dz / l, -dx / l, dz / l, -dx / l]); } return o; };
      const s = makeShape(q, L.lawn, 3, WHITE, free(q)) ?? makeShape(r, L.lawn, 3, WHITE, free(r)); if (s) to.push(s);
    }
    prev = cur;
  }
}

export function chunkShapes(net: Net, x0: number, z0: number, x1: number, z1: number, detail: boolean, decks = false): ShapeSet {
  const to: ShapeSet = { road: [], raised: [], flat: [] }, M = 7;
  const put = (s: Shape | null, list: Shape[]) => { if (s) list.push(s); };
  for (const id of net.segGrid.query(x0 - M, z0 - M, x1 + M, z1 + M)) {
    const c = net.chains[net.segChain[id]], i = net.segIndex[id], last = c.cum.length - 1, caps = (i === 1 ? CAP0 : 0) | (i === last ? CAP1 : 0), h = c.half;
    if (c.lift) { if (decks) put(stripShape(c, i, -h, h, isRoad(c.cls) ? c.layer : L.wood, -1, WHITE, 0), to.road); continue; } // drawn as a structure; only point queries see it here
    if (c.kind === 'drive' && isRoad(c.cls)) {
      const gl = detail && c.curb[0] ? GUTTER_W : 0, gr = detail && c.curb[1] ? GUTTER_W : 0, prio = c.cls * 0.01 - c.grade;
      put(stripShape(c, i, -h + gl, h - gr, c.layer, prio, WHITE, (gl ? 0 : LEFT) | (gr ? 0 : RIGHT) | caps, OVERLAP), to.road);
      if (gl) { put(stripShape(c, i, -h, -h + gl, L.concrete, 1, WHITE, LEFT), to.road); put(stripShape(c, i, -h - CURB_W - c.walk[0], -h, L.concrete, c.walk[0] ? 1 : 0, WHITE, LEFT | caps), to.raised); }
      if (gr) { put(stripShape(c, i, h - gr, h, L.concrete, 1, WHITE, RIGHT), to.road); put(stripShape(c, i, h, h + CURB_W + c.walk[1], L.concrete, c.walk[1] ? 1 : 0, WHITE, RIGHT | caps), to.raised); }
    } else if (detail && c.attach && c.attach[i] >= 0) {
      const f = LEFT | RIGHT | (i === 1 || c.attach[i - 1] < 0 ? CAP0 : 0) | (i === last || c.attach[i + 1] < 0 ? CAP1 : 0);
      put(stripShape(c, i, -h, h, c.layer, 1.2, WHITE, f), to.raised); vergeShapes(net, c, i, to.raised);
    } else put(stripShape(c, i, -h, h, c.layer, FLAT_PRIO[c.cls] ?? 14, WHITE, 0, OVERLAP), to.flat);
  }
  for (const k of net.cornerGrid.query(x0 - 2, z0 - 2, x1 + 2, z1 + 2)) { const q = net.corners[k]; if (!q.a.chain.lift || !q.b.chain.lift) cornerShapes(q, net, detail, to); }
  const hit = (s: Shape) => s.x1 > x0 && s.x0 < x1 && s.z1 > z0 && s.z0 < z1, byPrio = (p: Shape, q: Shape) => p.prio - q.prio || p.x0 - q.x0 || p.z0 - q.z0;
  to.road = to.road.filter(hit).sort(byPrio); to.raised = to.raised.filter(hit).sort(byPrio); to.flat = to.flat.filter(hit).sort(byPrio);
  return to;
}
