import { Cls, type EdgeHit } from '../../core/mapdata';
import { wrap } from '../geom';
import { directed, type RoadGraph } from './graph';

export interface Route { /** directed edges in order */ d: number[]; /** arc length on the first and last directed edge */ s0: number; s1: number; len: number }
/** Metres from node a between which a path is walled off. */
export interface Wall { lo: number; hi: number }
/** Is there a wall between two points of a path? */
export const crosses = (w: Wall[] | null | undefined, a: number, b: number) => !!w?.some(q => q.hi > Math.min(a, b) + 0.3 && q.lo < Math.max(a, b) - 0.3);
export interface RouteOptions { /** cost of streets that are for walking and cycling: normally cars avoid them if there is another way, and cyclists like them */ mall?: number; /** paths with a wall across them, see passages.ts */ walls?: (edge: number) => Wall[] | null; mask: number; oneway: boolean; /** heading of the traveller: starting the other way costs extra */ heading?: number; maxNodes?: number; /** cost of going up a one-way street when that is allowed: meeting everybody head-on is only worth it for a short cut */ wrongWay?: number; /** edges found impassable: only used if there is no other way */ avoid?: ReadonlySet<number>; /** metres-equivalent multiplier per edge class */ cost?: (cls: number) => number; radius?: number }

/** A* over road nodes with typed arrays reused between calls: about ten times cheaper than the general map.findPath. */
export class Router {
  private gScore: Float32Array; private stamp: Int32Array; private closed: Int32Array; private came: Int32Array;
  private heapN: Int32Array; private heapF: Float32Array; private size = 0; private run = 0;

  constructor(private graph: RoadGraph) {
    const n = graph.map.nodes.length;
    this.gScore = new Float32Array(n); this.stamp = new Int32Array(n); this.closed = new Int32Array(n); this.came = new Int32Array(n);
    this.heapN = new Int32Array(n * 4); this.heapF = new Float32Array(n * 4);
  }
  private push(f: number, node: number) {
    let c = this.size++;
    if (c >= this.heapN.length) { this.size--; return; }
    while (c > 0) { const p = (c - 1) >> 1; if (this.heapF[p] <= f) break; this.heapF[c] = this.heapF[p]; this.heapN[c] = this.heapN[p]; c = p; }
    this.heapF[c] = f; this.heapN[c] = node;
  }
  private pop(): number {
    const top = this.heapN[0], f = this.heapF[--this.size], node = this.heapN[this.size];
    let c = 0;
    for (;;) { let k = c * 2 + 1; if (k >= this.size) break; if (k + 1 < this.size && this.heapF[k + 1] < this.heapF[k]) k++; if (this.heapF[k] >= f) break; this.heapF[c] = this.heapF[k]; this.heapN[c] = this.heapN[k]; c = k; }
    this.heapF[c] = f; this.heapN[c] = node;
    return top;
  }

  private defaultCost(cls: number) { return cls >= Cls.Sidewalk ? 1 : cls >= Cls.Cycleway ? 1.05 : cls === Cls.Track ? 4 : cls >= Cls.Service ? 1.9 : cls === Cls.Residential ? 1.2 : 1; }

  route(from: { x: number; z: number }, to: { x: number; z: number }, o: RouteOptions): Route | null {
    const map = this.graph.map, comp = map.components(o.mask), r = o.radius ?? 160, main = (e: { a: number }) => comp.of[e.a] === comp.main;
    let A = map.nearestEdge(from.x, from.z, o.mask, r), B = map.nearestEdge(to.x, to.z, o.mask, r);
    if (!A || !B) return null;
    // a car stops in the street next to a mall, not on it
    if (!(o.mask & (1 << Cls.Footway | 1 << Cls.Cycleway)) && (o.mall ?? 4) > 2 && this.graph.mall[B.edge.i]) B = map.nearestEdge(to.x, to.z, o.mask, 42, e => !this.graph.mall[e.i]) ?? B;
    if (comp.of[A.edge.a] !== comp.of[B.edge.a]) { A = map.nearestEdge(from.x, from.z, o.mask, 400, main); B = map.nearestEdge(to.x, to.z, o.mask, 400, main); }
    if (!A || !B) return null;
    return this.between(A, B, o) ?? (o.oneway ? this.between(A, B, { ...o, oneway: false }) : null);
  }

  /** Is the destination in a yard with walls all around? A short look from there saves a search through the whole town. */
  private enclosed(a: number, b: number, eb: EdgeHit['edge'], s: number, o: RouteOptions): boolean {
    const { map } = this.graph, w = o.walls!(eb.i), seen = new Set<number>(), work: number[] = [];
    if (!crosses(w, 0, s)) work.push(eb.a);
    if (!crosses(w, s, eb.len)) work.push(eb.b);
    while (work.length) {
      const n = work.pop()!;
      if (n === a || n === b) return false;
      if (seen.has(n)) continue;
      seen.add(n);
      if (seen.size > 60) return false;
      for (const k of map.nodes[n].edges) { const e = map.edges[k]; if (o.mask & (1 << e.cls) && !o.walls!(k)) work.push(e.a === n ? e.b : e.a); }
    }
    return true;
  }
  between(A: EdgeHit, B: EdgeHit, o: RouteOptions): Route | null {
    const { map } = this.graph, N = map.nodes, cost = o.cost ?? this.defaultCost, ea = A.edge, eb = B.edge, legal = (e: typeof ea, fwd: boolean) => e.oneway === 0 || (e.oneway === 1) === fwd, ok = (e: typeof ea, fwd: boolean) => !o.oneway || legal(e, fwd);
    const mall = o.mall ?? (o.mask & (1 << Cls.Footway) ? 1 : o.mask & (1 << Cls.Cycleway) ? 0.7 : 4), closed = this.graph.mall;
    const drive = !(o.mask & (1 << Cls.Footway)); // roads drawn through a building are walls to a car, but often an arcade to people
    const wrong = (e: typeof ea, fwd: boolean) => (drive && !legal(e, fwd) ? o.wrongWay ?? 4 : 1);
    const against = (h: number) => (o.heading === undefined ? 0 : Math.abs(wrap(h - o.heading)) > 1.9 ? 45 : 0);
    // something is in the way on the street we are on: prefer to turn round
    const shut = o.heading !== undefined && o.avoid?.has(ea.i) ? 400 : 0;
    const pf = against(A.heading) || shut, pb = against(A.heading + Math.PI) || shut;
    const wa = o.walls?.(ea.i), wb = o.walls?.(eb.i); // a wall on the first or last path only matters if it is between us and where we leave it
    if (ea === eb && !crosses(wa, A.s, B.s)) {
      const fwd = B.s >= A.s;
      if (ok(ea, fwd) && !(fwd ? pf : pb)) { const d = directed(ea.i, fwd); return { d: [d], s0: fwd ? A.s : ea.len - A.s, s1: fwd ? B.s : eb.len - B.s, len: Math.abs(B.s - A.s) }; }
    }
    if (o.walls && this.enclosed(ea.a, ea.b, eb, B.s, o)) return null;
    this.size = 0; this.run++;
    const run = this.run, h = (i: number) => Math.hypot(N[i].x - B.x, N[i].z - B.z) * 0.98;
    const seed = (i: number, g: number, d: number) => { if (this.stamp[i] !== run || g < this.gScore[i]) { this.stamp[i] = run; this.gScore[i] = g; this.came[i] = -1 - d; this.push(g + h(i), i); } };
    if (ok(ea, true) && !crosses(wa, A.s, ea.len)) seed(ea.b, (ea.len - A.s) * cost(ea.cls) * wrong(ea, true) + pf, directed(ea.i, true));
    if (ok(ea, false) && !crosses(wa, 0, A.s)) seed(ea.a, A.s * cost(ea.cls) * wrong(ea, false) + pb, directed(ea.i, false));
    const ga = ok(eb, true) && !crosses(wb, 0, B.s) ? B.s * cost(eb.cls) * wrong(eb, true) : 1e9, gb = ok(eb, false) && !crosses(wb, B.s, eb.len) ? (eb.len - B.s) * cost(eb.cls) * wrong(eb, false) : 1e9;
    let end = -1, best = 1e9, it = 0;
    const max = o.maxNodes ?? 9000;
    while (this.size && it++ < max) {
      if (this.heapF[0] >= best) break;
      const i = this.pop();
      if (this.closed[i] === run) continue;
      this.closed[i] = run;
      const g = this.gScore[i];
      if (i === eb.a && g + ga < best) { best = g + ga; end = i; }
      if (i === eb.b && g + gb < best) { best = g + gb; end = i; }
      for (const k of N[i].edges) {
        const e = map.edges[k];
        if (!(o.mask & (1 << e.cls)) || k === ea.i) continue; // never double back over the first edge
        if (o.walls?.(k)) continue;
        const fwd = e.a === i;
        if (!ok(e, fwd)) continue;
        const j = fwd ? e.b : e.a, ng = g + e.len * cost(e.cls) * (e.private ? 1.6 : 1) * (o.avoid?.has(k) ? 40 : 1) * (drive && this.graph.blocked(k) ? 6 : 1) * (closed[k] ? mall : 1) * wrong(e, fwd);
        if (this.stamp[j] !== run || ng < this.gScore[j]) { this.stamp[j] = run; this.gScore[j] = ng; this.came[j] = directed(k, fwd); this.push(ng + h(j), j); }
      }
    }
    if (end < 0) return null;
    const out: number[] = [], lastFwd = end === eb.a;
    out.push(directed(eb.i, lastFwd));
    let node = end, len = lastFwd ? B.s : eb.len - B.s, first = -1;
    for (let guard = 0; guard < 4000; guard++) {
      const c = this.came[node];
      if (c < 0) { first = -1 - c; break; }
      out.push(c);
      len += map.edges[c >> 1].len;
      node = this.graph.from(c);
    }
    out.push(first);
    out.reverse();
    const s0 = first & 1 ? ea.len - A.s : A.s;
    return { d: out, s0, s1: lastFwd ? B.s : eb.len - B.s, len: len + ea.len - s0 };
  }
}
