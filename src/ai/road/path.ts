import { Cls } from '../../core/mapdata';
import { clamp, smooth, wrap } from '../geom';
import { isDrive, type Mode, type RoadGraph } from './graph';
import type { Junction, Junctions } from './junctions';

const CAP = 320, ends = { x: 0, z: 0, h: 0 };
/** One junction ahead on the path: where to stop, which rule applies and the exact curve the vehicle will sweep. */
export interface Gate { /** the front bumper must not pass this until cleared */ stop: number; start: number; end: number; j: Junction; approach: number; /** -1 left, 0 straight, 1 right */ turn: number; pts: Float32Array; cleared: boolean; stopped: boolean; wait: number }
/** Marked pedestrian crossing over the carriageway. */
export interface Zebra { s: number; node: number; /** seconds spent waiting here */ wait: number }
/** Where a cyclist leaves a path and rides onto or across a street. */
export interface Merge { s: number; node: number; clear: boolean; wait: number }
export interface Leg { d: number; lane: number }
/** Supplies the route: next directed edge after `last`, or -1 when the route is over. */
export interface RouteSource { next(last: number): number }

/**
 * Rolling lane-level path: a dense polyline with a speed limit per point, grown a few edges at a time and trimmed behind the
 * vehicle. Junctions are bridged with one cubic so turns are smooth whatever the shape of the OSM nodes inside.
 */
export class LanePath {
  n = 0;
  readonly x = new Float32Array(CAP); readonly z = new Float32Array(CAP); readonly s = new Float64Array(CAP);
  /** Road speed limit and corner limit in one number. */
  readonly v = new Float32Array(CAP);
  gates: Gate[] = []; zebras: Zebra[] = []; merges: Merge[] = []; legs: Leg[] = [];
  /** True when the route has a final point and it has been laid down. */
  ended = false;
  latAccel = 2.6;
  private s0 = 0; // arc length already used on legs[0]
  private dry = false;
  private legStart: { s: number; d: number }[] = [];
  private tmp = { x: 0, z: 0 };

  /** Cyclists do not all ride on the same line: metres further to the right on paths of their own, as far as there is room. */
  aside = 0;
  /** Metres to the right of the centreline for a lane of directed edge d. */
  offset(d: number, k: number): number {
    const o = this.graph.offset(d, k, this.mode), e = this.graph.edge(d);
    return this.aside && (e.cls >= Cls.Cycleway || this.graph.mall[e.i]) ? clamp(o + this.aside, 0.4, Math.max(o, e.w / 2 - 0.6)) : o;
  }
  constructor(private graph: RoadGraph, private junctions: Junctions, readonly mode: Mode, private route: RouteSource) {}

  /** Start on directed edge d at arc length s. `endS` limits the last edge of a finite route. */
  reset(d: number, s: number, lane: number, route?: RouteSource) {
    if (route) this.route = route;
    this.n = 0; this.gates = []; this.zebras = []; this.merges = []; this.legs = [{ d, lane }]; this.legStart = []; this.s0 = s; this.ended = this.dry = false;
  }
  endAt: { d: number; s: number } | null = null;

  get length() { return this.n ? this.s[this.n - 1] : 0; }
  /** Directed edge under arc length s of this path. */
  edgeAt(s: number): number { let d = this.legStart[0]?.d ?? this.legs[0]?.d ?? -1; for (const l of this.legStart) { if (l.s > s + 0.01) break; d = l.d; } return d; }

  private push(x: number, z: number, v: number) {
    const n = this.n;
    if (n >= CAP) return;
    let s = 0;
    if (n) { const l = Math.hypot(x - this.x[n - 1], z - this.z[n - 1]); if (l < 0.35) return; s = this.s[n - 1] + l; }
    this.x[n] = x; this.z[n] = z; this.s[n] = s; this.v[n] = v; this.n = n + 1;
  }
  /** Forget everything more than `back` metres behind arc length s. */
  trim(s: number, back = 14) {
    let k = 0;
    while (k < this.n - 2 && this.s[k + 1] < s - back) k++;
    if (k > 24) { for (const a of [this.x, this.z, this.s, this.v]) a.copyWithin(0, k, this.n); this.n -= k; } else k = 0;
    while (this.gates.length && this.gates[0].end < s - 25) this.gates.shift();
    while (this.zebras.length && this.zebras[0].s < s - 10) this.zebras.shift();
    while (this.merges.length && this.merges[0].s < s - 10) this.merges.shift();
    while (this.legStart.length > 1 && this.legStart[1].s < s - back) this.legStart.shift();
    return k;
  }

  private plan(count: number) {
    while (!this.dry && this.legs.length < count) {
      const last = this.legs[this.legs.length - 1], d = this.route.next(last.d);
      if (d < 0) { this.dry = true; break; }
      this.legs.push({ d, lane: 0 });
    }
  }
  /** Extend until the path covers arc length `want`. */
  grow(want: number) {
    let guard = 0;
    while (!this.ended && this.length < want && this.n < CAP - 48 && guard++ < 24) this.step();
  }

  private step() {
    const g = this.graph;
    this.plan(9);
    const A = this.legs[0], ea = g.edge(A.d), limA = this.limit(A.d);
    this.legStart.push({ s: this.length, d: A.d });
    // skip over the short edges inside a junction: one curve covers them all
    let k = 1;
    const j = this.junctions.of(g.to(A.d));
    if (j) while (this.legs[k] && this.junctions.internal(this.legs[k].d) && k < 6) { k++; this.plan(9 + k); }
    const B = this.legs[k];
    if (!B) { // end of the route
      const end = this.endAt && this.endAt.d === A.d ? clamp(this.endAt.s, this.s0, ea.len) : ea.len;
      this.body(A, this.s0, end, A.lane, limA);
      this.ended = true;
      return;
    }
    const eb = g.edge(B.d), turn = wrap(g.headStart[B.d] - g.headEnd[A.d]), aTurn = Math.abs(turn);
    const kind = aTurn < 0.6 ? 0 : turn > 0 ? 1 : -1, nA = g.lanes(A.d), nB = g.lanes(B.d);
    const laneOut = this.mode === 'car' ? this.pickLane(A, nA) : 0, offA = this.offset(A.d, laneOut);
    B.lane = kind < 0 ? Math.min(laneOut, nB - 1) : kind > 0 ? clamp(nB - nA + laneOut, 0, nB - 1) : this.nearestLane(A, offA, B, nB);
    const offB = this.offset(B.d, B.lane);

    // how far before and after the node the curve starts and ends
    const roomA = Math.max(0, ea.len - this.s0), roomB = eb.len;
    let ta: number, tb: number;
    if (aTurn > 0.22) {
      const X = this.corner(A.d, offA, B.d, offB), r = (this.mode === 'bike' ? 3.2 : kind > 0 ? 6.5 : 9) * Math.tan(Math.min(aTurn, 2.3) / 2);
      ta = clamp(X.a + r, 0.4, Math.max(0.4, roomA * 0.85));
      tb = clamp(X.b + r, 0.4, roomB * (this.legs.length > k + 1 ? 0.48 : 0.8));
    } else {
      const shift = Math.abs(offB - offA), w = Math.max(j ? 3 : 1.5, shift * 5);
      ta = Math.min(w, roomA * 0.6); tb = Math.min(w, roomB * 0.45);
    }
    this.body(A, this.s0, ea.len - ta, laneOut, limA);
    // the junction curve
    const i0 = this.n - 1, start = this.length, lim = Math.min(limA, this.limit(B.d));
    const p0 = { x: this.x[i0], z: this.z[i0] }, p1 = g.point(B.d, tb, offB, { x: 0, z: 0 }), chord = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    const ha = g.heading(A.d, ea.len - ta), hb = g.heading(B.d, tb), bend = Math.abs(wrap(hb - ha)), handle = chord / 3 / Math.max(0.2, Math.cos(bend / 4) ** 2);
    const ax = p0.x + Math.cos(ha) * handle, az = p0.z + Math.sin(ha) * handle, bx = p1.x - Math.cos(hb) * handle, bz = p1.z - Math.sin(hb) * handle, m = clamp(Math.ceil(chord / 1.6), 2, 16);
    const before = this.n;
    for (let i = 1; i <= m; i++) {
      const t = i / m, u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t;
      this.push(c0 * p0.x + c1 * ax + c2 * bx + c3 * p1.x, c0 * p0.z + c1 * az + c2 * bz + c3 * p1.z, lim);
    }
    this.corners(Math.max(1, before - 3), this.n - 1);
    this.crossings(A.d, B.d, start + ta);
    if (j) this.gate(j, A.d, start, ta, kind, i0);
    this.legs.splice(0, k);
    this.s0 = tb;
  }

  private limit(d: number): number {
    const e = this.graph.edge(d);
    if (this.mode === 'bike') return e.cls === Cls.Crossing ? 3 : e.cls === Cls.Pedestrian ? (e.w >= 5 ? 4.3 : 3) : 6.2; // the malls are wide
    return e.cls === Cls.ParkingAisle ? 4 : Math.max(4, e.speed || 7);
  }
  private body(A: Leg, from: number, to: number, laneOut: number, lim: number) {
    const g = this.graph, a0 = this.offset(A.d, A.lane), a1 = this.offset(A.d, laneOut), e = g.edge(A.d), rev = (A.d & 1) === 1, first = this.n;
    const span = Math.max(4, Math.min(to - from, 14 + Math.abs(a1 - a0) * 8)), at = (s: number) => { const o = a0 === a1 ? a0 : a0 + (a1 - a0) * smooth((s - from) / span); g.point(A.d, s, o, this.tmp); this.push(this.tmp.x, this.tmp.z, lim); };
    if (!this.n) at(from);
    // original vertices plus filler so no gap exceeds 5 m
    const c = e.cum, k = c.length;
    let last = from;
    const fill = (s: number) => { const gap = s - last, parts = Math.max(1, Math.ceil(gap / 5)); for (let i = 1; i <= parts; i++) at(last + (gap * i) / parts); last = s; };
    for (let i = 0; i < k; i++) { const s = rev ? e.len - c[k - 1 - i] : c[i]; if (s > last + 0.6 && s < to - 0.6) fill(s); }
    if (to > last + 0.05) fill(to);
    A.lane = laneOut;
    this.corners(Math.max(1, first - 1), this.n - 1);
  }
  /** Lower the speed limit at interior points by curvature. */
  private corners(from: number, to: number) {
    for (let i = from; i < to; i++) {
      const ax = this.x[i] - this.x[i - 1], az = this.z[i] - this.z[i - 1], bx = this.x[i + 1] - this.x[i], bz = this.z[i + 1] - this.z[i];
      const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz), turn = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
      if (turn < 0.02) continue;
      const v = Math.max(2.4, Math.sqrt((this.latAccel * Math.max(1.6, (la + lb) / 2)) / turn));
      if (v < this.v[i]) this.v[i] = v;
    }
    // several gentle kinks in a row are still a hairpin: judge the turning over a few metres as well
    for (let i = Math.max(1, from - 4); i < to; i++) {
      let turn = 0, k = i;
      for (; k < to && this.s[k] - this.s[i] < 7; k++) turn += wrap(this.course(k + 1) - this.course(k));
      if (Math.abs(turn) < 0.7) continue;
      const v = Math.max(2.4, Math.sqrt((this.latAccel * (Math.max(1, this.s[k - 1] - this.s[i]) + 2)) / Math.abs(turn)));
      for (let q = i; q < k; q++) if (v < this.v[q]) this.v[q] = v;
    }
  }
  private course(i: number) { return Math.atan2(this.z[i] - this.z[i - 1], this.x[i] - this.x[i - 1]); }
  /** Where the two offset lane lines meet, as signed distances before the end of A and after the start of B. */
  private corner(a: number, offA: number, b: number, offB: number) {
    const g = this.graph, ha = g.headEnd[a], hb = g.headStart[b], P = g.point(a, 1e9, offA, { x: 0, z: 0 }), Q = g.point(b, 0, offB, { x: 0, z: 0 });
    const ux = Math.cos(ha), uz = Math.sin(ha), wx = Math.cos(hb), wz = Math.sin(hb), det = ux * wz - uz * wx;
    if (Math.abs(det) < 0.15) return { a: 1, b: 1 };
    const dx = Q.x - P.x, dz = Q.z - P.z, t = (dx * wz - dz * wx) / det, r = (dx * uz - dz * ux) / det;
    return { a: clamp(-t, -20, 25), b: clamp(r, -20, 25) };
  }
  private nearestLane(A: Leg, offA: number, B: Leg, nB: number) {
    const g = this.graph, P = g.point(A.d, 1e9, offA, { x: 0, z: 0 }), h = g.headStart[B.d], C = g.point(B.d, 0, 0, { x: 0, z: 0 }), lat = -(P.x - C.x) * Math.sin(h) + (P.z - C.z) * Math.cos(h);
    let best = 0, bd = 1e9;
    for (let i = 0; i < nB; i++) { const q = Math.abs(g.offset(B.d, i, this.mode) - lat); if (q < bd) { bd = q; best = i; } }
    return best;
  }
  /** Lane wanted at the end of A: look ahead for the next real turn and be in the right lane for it. */
  private pickLane(A: Leg, nA: number): number {
    if (nA === 1) return 0;
    let len = 0;
    for (let i = 0; i + 1 < this.legs.length && len < 170; i++) {
      const t = wrap(this.graph.headStart[this.legs[i + 1].d] - this.graph.headEnd[this.legs[i].d]);
      if (t < -0.6) return this.shift(A, 0);
      if (t > 0.6) return this.shift(A, nA - 1);
      len += this.graph.edge(this.legs[i + 1].d).len;
    }
    return clamp(A.lane, 0, nA - 1);
  }
  /** One lane at a time, and only when the edge is long enough to do it calmly. */
  private shift(A: Leg, want: number) { const room = this.graph.edge(A.d).len - this.s0; if (want === A.lane) return want; const steps = room > 55 ? 2 : room > 16 ? 1 : 0; return A.lane + clamp(want - A.lane, -steps, steps); }

  private gate(j: Junction, a: number, start: number, ta: number, turn: number, i0: number) {
    const g = this.graph, node = g.to(a), h = g.headEnd[a];
    let half = 0;
    for (const q of g.map.nodes[node].edges) { const e = g.map.edges[q]; if (!isDrive(e.cls) || q === a >> 1) continue; const o = g.headStart[e.a === node ? q * 2 : q * 2 + 1]; if (Math.abs(Math.sin(o - h)) > 0.5) half = Math.max(half, e.w / 2); }
    let stop = Math.max(0, Math.min(start + 0.5, start + ta - (half + 1.2)));
    const z = this.zebras.filter(q => q.s < stop + 6 && q.s > stop - 9)[0];
    if (z) stop = Math.max(0, Math.min(stop, z.s - 2.4));
    const pts = new Float32Array((this.n - i0) * 2);
    for (let i = i0; i < this.n; i++) { pts[(i - i0) * 2] = this.x[i]; pts[(i - i0) * 2 + 1] = this.z[i]; }
    this.gates.push({ stop, start, end: this.length, j, approach: a, turn, pts, cleared: false, stopped: false, wait: 0 });
  }
  /** Register pedestrian crossings that meet the carriageway at the node between a and b. */
  private crossings(a: number, b: number, s: number) {
    const g = this.graph, node = g.to(a), n = g.map.nodes[node];
    if (this.mode === 'bike' && g.edge(a).cls >= Cls.Cycleway) { if (n.edges.some(q => isDrive(g.map.edges[q].cls))) this.merges.push({ s, node, clear: false, wait: 0 }); return; }
    if (node === g.from(b) && n.edges.length > 2 && n.edges.some(q => g.map.edges[q].cls === Cls.Crossing || g.map.edges[q].cls === Cls.Cycleway)) this.zebras.push({ s, node, wait: 0 });
  }

  /** Nearest point on the path, searching forward from the previous answer. */
  project(x: number, z: number, hint: number, out: { i: number; s: number; lat: number }, far = 26) {
    let best = 1e9, bi = 1, bs = 0, bl = 0;
    for (let i = Math.max(1, hint - 4), end = Math.min(this.n, hint + far); i < end; i++) {
      const ax = this.x[i - 1], az = this.z[i - 1], dx = this.x[i] - ax, dz = this.z[i] - az, l2 = dx * dx + dz * dz || 1e-6, t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez;
      if (d < best) { best = d; bi = i; bs = this.s[i - 1] + (this.s[i] - this.s[i - 1]) * t; bl = Math.sqrt(d) * Math.sign(dx * ez - dz * ex || 1); }
    }
    out.i = bi; out.s = bs; out.lat = bl;
    return out;
  }
  /** Direction of the path around arc length s, smoothed over the kinks of the polyline. */
  headingNear(s: number, hint: number): number {
    this.sample(s - 0.8, hint, 0, ends);
    const x = ends.x, z = ends.z;
    this.sample(s + 0.8, hint, 0, ends);
    return Math.hypot(ends.x - x, ends.z - z) < 0.2 ? ends.h : Math.atan2(ends.z - z, ends.x - x);
  }
  /** Position at arc length s, shifted `off` to the right. */
  sample(s: number, hint: number, off: number, out: { x: number; z: number; h: number }) {
    let i = Math.max(1, hint);
    while (i > 1 && this.s[i - 1] > s) i--;
    while (i < this.n - 1 && this.s[i] < s) i++;
    const l = this.s[i] - this.s[i - 1] || 1, t = clamp((s - this.s[i - 1]) / l, 0, this.ended && i === this.n - 1 ? 3 : 1), dx = (this.x[i] - this.x[i - 1]) / l, dz = (this.z[i] - this.z[i - 1]) / l;
    out.x = this.x[i - 1] + dx * l * t - dz * off;
    out.z = this.z[i - 1] + dz * l * t + dx * off;
    out.h = Math.atan2(dz, dx);
    return out;
  }
}
