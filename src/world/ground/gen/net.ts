/**
 * Turns the map's edge graph into "chains" (continuous centrelines that run through minor junctions) plus the junction
 * corners between them. Pure and deterministic: every worker and the main thread build the same net from the same map.
 */
import { Cls, pointInRings, type MapData, type RoadEdge } from '../../../core/mapdata';
import { Buckets, at, cross, cumLen, dedupe, densify, miters, offset, project, reverse, simplify, slice, smooth, type Pts } from './geom';
import { liftBridges } from './decks';
import { L, layerOfTag } from './layers';

export const CURB_H = 0.13, CURB_W = 0.15, GUTTER_W = 0.4, WALK_W = 1.8;
/** Mapped sidewalks whose near edge is within this distance of a curb are raised with it, and the strip between becomes verge. */
const VERGE_MAX = 4.5;

export interface Chain {
  id: number; /** drive = carriageways and driveways, path = everything on foot or bike */ kind: 'drive' | 'path';
  pts: Pts; cum: number[]; len: number; /** unit miters, see geom.miters */ mit: Pts;
  w: number; half: number; cls: Cls; lanes: number; /** 1 = traffic runs start→end only */ oneway: 0 | 1; layer: number; name?: string; cycle?: string; link: boolean; bridge: boolean; /** runs in an underpass, below the level of everything else (see `Cut` in mapdata) */ low: boolean; /** 1 bridge, -1 underpass, 0 the rest: which street is on top where two are painted over each other */ grade: number; closed: boolean;
  /** curb along the left / right side */ curb: [boolean, boolean]; /** width of an attached (not separately mapped) sidewalk left / right */ walk: [number, number];
  edges: number[]; /** arc length at each graph node on the chain */ nodeS: { n: number; s: number }[];
  /** Junction setbacks at start and end: markings and stop bars begin after these. */ set0: number; set1: number;
  /** Side-street mouths along the chain: [s0, s1, side (-1 left, 1 right), class of the joining road]. */ mouths: [number, number, number, number][];
  /** Mapped sidewalks only: per segment, the curbed chain it is raised with (or -1). */ attach?: Int32Array;
  /** Bridges only: deck height at each point, and whether it stands clear of the ground and needs a structure. */ deck?: Float64Array; lift?: boolean;
}
export interface Arm { chain: Chain; s: number; dir: 1 | -1; ang: number; /** free length before the next junction */ avail: number; line: Pts; mit: Pts; /** setback on the right / left, outgoing */ setR: number; setL: number }
export interface Corner { a: Arm; b: Arm; /** fan centre */ px: number; pz: number; /** fan rim */ rim: Pts; /** rim index range that is the free outline */ i0: number; i1: number; minCls: Cls; maxCls: Cls; r: number }
export interface Ramp { x: number; z: number; dx: number; dz: number; /** half width of the flat opening */ hw: number }
export const RAMP_RUN = 1.4, RAMP_DEPTH = 1.1;
export interface Net { chains: Chain[]; corners: Corner[]; cornerGrid: Buckets; segGrid: Buckets; segChain: Int32Array; segIndex: Int32Array; ramps: Ramp[]; rampGrid: Buckets; /** chain of each edge */ chainOf: Int32Array; /** junction nodes run by traffic lights, including those whose lights are mapped at the stop lines */ signals: Set<number> }

const isPath = (c: Cls) => c >= Cls.Cycleway;
/** Streets that get curbs, gutters and full markings. */
export const isStreet = (c: Cls) => c >= Cls.Primary && c <= Cls.Residential;
/** Roads whose surface always wins over sidewalks and paths. */
export const isRoad = (c: Cls) => c <= Cls.Service || c === Cls.ParkingAisle;

function defaultLayer(e: RoadEdge): number {
  const t = layerOfTag(e.surface);
  if (t !== undefined) return t;
  switch (e.cls) { case Cls.Track: case Cls.Path: return L.soil; case Cls.Driveway: case Cls.Footway: case Cls.Sidewalk: case Cls.Crossing: case Cls.Steps: return L.concrete; case Cls.Pedestrian: return L.paver; default: return L.asphalt; }
}
/** Is this edge drawn as a bridge? Ways over an underpass lie on its lid like on any other ground. */
const isDeck = (e: RoadEdge) => e.bridge && !e.over;
/** Edges that have no visible surface: service tunnels deep under a hill. */
export const isHidden = (e: RoadEdge) => e.tunnel && e.layer < 0 && e.cls === Cls.Service && e.len > 150;

export function buildNet(map: MapData): Net {
  const chains: Chain[] = [], chainOf = new Int32Array(map.edges.length).fill(-1);
  const arms: Map<number, Arm[]>[] = [new Map(), new Map()];
  for (const kind of ['drive', 'path'] as const) linkChains(map, kind, chains, chainOf);
  liftBridges(map, chains);
  decideCurbs(map, chains);
  for (const c of chains) collectArms(map, c, arms[c.kind === 'drive' ? 0 : 1]);
  const corners: Corner[] = [];
  for (const g of arms) for (const list of g.values()) buildCorners(list, corners);
  markMouths(arms[0]);
  const net: Net = { chains, corners, cornerGrid: new Buckets(32), segGrid: new Buckets(32), segChain: new Int32Array(0), segIndex: new Int32Array(0), ramps: [], rampGrid: new Buckets(8), chainOf, signals: new Set() };
  for (const [n, list] of arms[0]) if (map.nodes[n].control === 1 || (list.length > 2 && list.some(a => a.chain.nodeS.some(q => (q.s - a.s) * a.dir > 0 && Math.abs(q.s - a.s) < 26 && map.nodes[q.n].control === 1)))) net.signals.add(n);
  corners.forEach((c, i) => { let x0 = c.px, x1 = c.px, z0 = c.pz, z1 = c.pz; for (let k = 0; k < c.rim.length; k += 2) { x0 = Math.min(x0, c.rim[k]); x1 = Math.max(x1, c.rim[k]); z0 = Math.min(z0, c.rim[k + 1]); z1 = Math.max(z1, c.rim[k + 1]); } net.cornerGrid.add(i, x0 - 5, z0 - 5, x1 + 5, z1 + 5); });
  const sc: number[] = [], si: number[] = [];
  for (const c of chains) for (let i = 1; i < c.cum.length; i++) { const r = c.half + 0.6, p = c.pts, id = sc.length; sc.push(c.id); si.push(i); net.segGrid.add(id, Math.min(p[i * 2 - 2], p[i * 2]) - r, Math.min(p[i * 2 - 1], p[i * 2 + 1]) - r, Math.max(p[i * 2 - 2], p[i * 2]) + r, Math.max(p[i * 2 - 1], p[i * 2 + 1]) + r); }
  net.segChain = Int32Array.from(sc); net.segIndex = Int32Array.from(si);
  attachSidewalks(net);
  buildRamps(map, net, arms);
  // lists that grew item by item hold room for half as many again
  for (const c of chains) { c.pts = c.pts.slice(); c.cum = c.cum.slice(); c.mit = c.mit.slice(); }
  const seen = new Set<Arm>(); for (const q of corners) { q.rim = q.rim.slice(); for (const a of [q.a, q.b]) if (!seen.has(a)) { seen.add(a); a.line = a.line.slice(); a.mit = a.mit.slice(); } }
  return net;
}

// ───────────── chains ─────────────

const endKey = (e: number, end: 0 | 1) => e * 2 + end;
/** Unit direction leaving an edge's end node. */
function outDir(e: RoadEdge, end: 0 | 1): [number, number] {
  const p = e.pts, n = p.length; let x = 0, z = 0;
  if (end === 0) { for (let i = 2; i < n; i += 2) { x = p[i] - p[0]; z = p[i + 1] - p[1]; if (Math.hypot(x, z) > 2) break; } } else for (let i = n - 4; i >= 0; i -= 2) { x = p[i] - p[n - 2]; z = p[i + 1] - p[n - 1]; if (Math.hypot(x, z) > 2) break; }
  const l = Math.hypot(x, z) || 1; return [x / l, z / l];
}
const rank = (c: Cls) => (c <= Cls.Residential ? c : c === Cls.Service ? 6 : c === Cls.ParkingAisle ? 7 : c === Cls.Track ? 8 : c === Cls.Driveway ? 9 : 10);

function linkChains(map: MapData, kind: 'drive' | 'path', out: Chain[], chainOf: Int32Array) {
  const mine = (e: RoadEdge) => isPath(e.cls) === (kind === 'path') && !isHidden(e) && e.len > 0.01, partner = new Map<number, number>();
  for (const node of map.nodes) {
    const ends: { k: number; e: RoadEdge; d: [number, number]; out: boolean }[] = [];
    for (const i of new Set(node.edges)) { const e = map.edges[i]; if (!mine(e)) continue; if (e.a === node.i) ends.push({ k: endKey(i, 0), e, d: outDir(e, 0), out: e.oneway === 1 }); if (e.b === node.i) ends.push({ k: endKey(i, 1), e, d: outDir(e, 1), out: e.oneway === -1 }); }
    if (ends.length < 2) continue;
    let best: [number, number] | null = null, bc = -0.5; // at least 120° between the two
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
      const p = ends[i], q = ends[j]; if (p.e === q.e && ends.length > 2) continue;
      if (Math.abs(p.e.w - q.e.w) > 0.05 || p.e.cls !== q.e.cls || p.e.lanes !== q.e.lanes || isDeck(p.e) !== isDeck(q.e) || !!p.e.low !== !!q.e.low || !!p.e.oneway !== !!q.e.oneway || defaultLayer(p.e) !== defaultLayer(q.e) || (p.e.cycle ?? '') !== (q.e.cycle ?? '')) continue;
      if (p.e.oneway && p.out === q.out) continue; // both leave or both enter
      if (kind === 'drive' && (p.e.sidewalk ?? '') !== (q.e.sidewalk ?? '')) continue;
      const c = p.d[0] * q.d[0] + p.d[1] * q.d[1]; if (c > bc) continue;
      if (ends.length > 2 && (kind === 'path' || node.control === 1 || ends.some((o, k) => k !== i && k !== j && (rank(o.e.cls) <= rank(p.e.cls) || p.e.cls >= Cls.Service)))) continue; // a real junction: both roads stop here
      bc = c; best = [i, j];
    }
    if (best) { const a = ends[best[0]].k, b = ends[best[1]].k; partner.set(a, b); partner.set(b, a); }
  }
  const seen = new Set<number>();
  for (const e0 of map.edges) {
    if (seen.has(e0.i) || !mine(e0)) continue;
    // walk back to the start of the chain, then forward; `end` is the end we enter by
    let cur = e0.i, enter: 0 | 1 = e0.oneway === -1 ? 1 : 0, guard = 0;
    for (; ;) { const p = partner.get(endKey(cur, enter)); if (p === undefined || p >> 1 === e0.i || guard++ > 2000) break; cur = p >> 1; enter = (p & 1 ? 0 : 1) as 0 | 1; }
    const pts: Pts = [], nodes: { n: number; x: number; z: number }[] = [], edges: number[] = [], first = map.edges[cur]; let e = first, from: 0 | 1 = enter;
    for (; ;) {
      seen.add(e.i); chainOf[e.i] = out.length; edges.push(e.i);
      const p = from === 0 ? Array.from(e.pts) : reverse(Array.from(e.pts)); if (!pts.length) { nodes.push({ n: from === 0 ? e.a : e.b, x: p[0], z: p[1] }); pts.push(p[0], p[1]); }
      for (let i = 2; i < p.length; i++) pts.push(p[i]); nodes.push({ n: from === 0 ? e.b : e.a, x: p[p.length - 2], z: p[p.length - 1] });
      const q = partner.get(endKey(e.i, from === 0 ? 1 : 0)); if (q === undefined || seen.has(q >> 1)) break; e = map.edges[q >> 1]; from = (q & 1) as 0 | 1;
    }
    const line = simplify(smooth(dedupe(pts), kind === 'drive' ? 0.35 : 0.25), kind === 'drive' ? 0.03 : 0.05), clean = isDeck(first) ? densify(line, 2) : line, cum = cumLen(clean), len = cum[cum.length - 1], closed = nodes.length > 1 && nodes[0].n === nodes[nodes.length - 1].n;
    out.push({ id: out.length, kind, pts: clean, cum, len, mit: miters(clean, closed && edges.length === 1), w: first.w, half: first.w / 2, cls: first.cls, lanes: first.lanes, oneway: first.oneway ? 1 : 0, layer: defaultLayer(first), name: first.name, cycle: first.cycle, link: first.link, bridge: isDeck(first), low: !!first.low, grade: isDeck(first) ? 1 : first.tunnel || first.low ? -1 : 0, closed, curb: [false, false], walk: [0, 0], edges, nodeS: nodes.map((q, i) => ({ n: q.n, s: i === 0 ? 0 : i === nodes.length - 1 ? len : project(clean, cum, q.x, q.z).s })), set0: 0, set1: 0, mouths: [] });
  }
}

/** Urban streets get curbs; attached sidewalks only where the map tags them and none is mapped separately. */
function decideCurbs(map: MapData, chains: Chain[]) {
  const rural = map.areas.filter(a => a.kind === 'meadow' || a.kind === 'wood' || a.kind === 'golf' || a.kind === 'farm' || a.kind === 'scrub'), urban = map.areas.filter(a => a.kind.startsWith('zone_'));
  const inAny = (list: typeof rural, x: number, z: number) => list.some(a => x >= a.bbox[0] && x <= a.bbox[2] && z >= a.bbox[1] && z <= a.bbox[3] && pointInRings(a.rings, x, z));
  const walks = new Buckets(16), wp: Pts = [];
  for (const c of chains) if (c.cls === Cls.Sidewalk) for (let s = Math.min(3, c.len / 2); s < c.len; s += 8) { const q = at(c.pts, c.cum, s); walks.add(wp.length / 2, q.x, q.z, q.x, q.z); wp.push(q.x, q.z); }
  for (const c of chains) {
    if (c.kind !== 'drive' || !isStreet(c.cls) || c.link || c.low || c.len < 1) continue;
    const e = map.edges[c.edges[0]], tag = e.sidewalk, mid = at(c.pts, c.cum, c.len / 2); if (tag === 'no' && c.cls === Cls.Residential) continue;
    let near = [0, 0], n = 0;
    for (let s = Math.min(6, c.len / 2); s < c.len; s += 12) { n++; const q = at(c.pts, c.cum, s), hit = [false, false]; for (const i of walks.query(q.x - 13, q.z - 13, q.x + 13, q.z + 13)) { const ex = wp[i * 2] - q.x, ez = wp[i * 2 + 1] - q.z, al = ex * q.dx + ez * q.dz, la = -q.dz * ex + q.dx * ez; if (Math.abs(al) < 8 && Math.abs(la) < c.half + VERGE_MAX + 1) hit[la > 0 ? 1 : 0] = true; } if (hit[0]) near[0]++; if (hit[1]) near[1]++; }
    const mapped = near.map(v => v / Math.max(1, n) > 0.34), tagged = /both|left|right|separate/.test(tag ?? '');
    const curbed = tagged || mapped[0] || mapped[1] || (tag !== 'no' && c.cls <= Cls.Tertiary && inAny(urban, mid.x, mid.z) && !inAny(rural, mid.x, mid.z)); if (!curbed) continue;
    c.curb = [true, true];
    // sidewalk=left/right follows the OSM way direction, which the baked edge keeps
    const flip = c.edges.length && e.oneway === -1, L0 = tag === 'both' || tag === (flip ? 'right' : 'left'), R0 = tag === 'both' || tag === (flip ? 'left' : 'right');
    c.walk = [L0 && !mapped[0] ? WALK_W : 0, R0 && !mapped[1] ? WALK_W : 0];
  }
}

// ───────────── junction corners ─────────────

function collectArms(map: MapData, c: Chain, arms: Map<number, Arm[]>) {
  const deg = (n: number) => { let k = 0; for (const i of map.nodes[n].edges) if (isPath(map.edges[i].cls) === (c.kind === 'path') && !isHidden(map.edges[i])) k++; return k; };
  const last = c.nodeS.length - 1, junction = c.nodeS.map((q, i) => i === 0 || i === last || deg(q.n) > 2);
  const push = (i: number, dir: 1 | -1) => {
    const q = c.nodeS[i]; let j = i + dir; while (j > 0 && j < last && !junction[j]) j += dir;
    const avail = Math.max(0.1, Math.abs(c.nodeS[Math.max(0, Math.min(last, j))].s - q.s)), reach = Math.min(avail, 48);
    const line = dir === 1 ? slice(c.pts, c.cum, q.s, Math.min(c.len, q.s + reach)) : reverse(slice(c.pts, c.cum, Math.max(0, q.s - reach), q.s)), far = at(line, cumLen(line), Math.min(reach, 3));
    const arm: Arm = { chain: c, s: q.s, dir, ang: Math.atan2(far.z - line[1], far.x - line[0]), avail, line, mit: miters(line), setR: 0, setL: 0 }, a = arms.get(q.n); if (a) a.push(arm); else arms.set(q.n, [arm]);
  };
  c.nodeS.forEach((_, i) => { if (!junction[i]) return; if (i < last) push(i, 1); if (i > 0) push(i, -1); });
}

function cornerRadius(a: Chain, b: Chain): number {
  const lo = Math.min(a.cls, b.cls), hi = Math.max(a.cls, b.cls);
  if (lo >= Cls.Cycleway) return hi === Cls.Steps ? 0 : lo === Cls.Cycleway ? 1.8 : 0.9;
  if (hi === Cls.Driveway) return 1.2;
  if (hi === Cls.Track) return 2;
  if (hi <= Cls.Residential) return a.link || b.link || hi <= Cls.Trunk ? 14 : hi <= Cls.Tertiary ? 9 : 6.5;
  return lo <= Cls.Residential ? 4.5 : 3;
}

/**
 * Fan that fills the corner between two arms, with both edges pushed out by ka / kb (0 = road edge, larger = sidewalk back).
 * `a` is the arm at the smaller angle, so its right side faces b's left side.
 */
export function cornerShape(a: Arm, b: Arm, ka: number, kb: number, r: number, steps = 0): { px: number; pz: number; rim: Pts; i0: number; i1: number; sa: number; sb: number } | null {
  let gap = b.ang - a.ang; while (gap <= 1e-9) gap += Math.PI * 2;
  const A = offset(a.line, a.mit, a.chain.half + ka), B = offset(b.line, b.mit, -(b.chain.half + kb)), nx = a.line[0], nz = a.line[1];
  if (gap > Math.PI + 0.03) { // outer side of a bend: fill the wedge between the two butt ends
    const ex = A[0], ez = A[1], fx = B[0], fz = B[1], ra = Math.hypot(ex - nx, ez - nz), rb = Math.hypot(fx - nx, fz - nz), t0 = Math.atan2(ez - nz, ex - nx), sweep = gap - Math.PI, n = Math.max(1, Math.ceil(sweep / 0.35)), rim: Pts = [ex, ez];
    for (let i = 1; i < n; i++) { const u = i / n, R = ra + (rb - ra) * u; rim.push(nx + Math.cos(t0 + sweep * u) * R, nz + Math.sin(t0 + sweep * u) * R); }
    rim.push(fx, fz); return { px: nx, pz: nz, rim, i0: 0, i1: rim.length / 2 - 1, sa: 0, sb: 0 };
  }
  // where the two facing edges separate
  let hit: { i: number; j: number; t: number; u: number; s: number; x: number; z: number } | null = null; const ca = cumLen(A), cb = cumLen(B);
  for (let i = 2; i < A.length; i += 2) for (let j = 2; j < B.length; j += 2) {
    const h = cross(A[i - 2], A[i - 1], A[i], A[i + 1], B[j - 2], B[j - 1], B[j], B[j + 1]); if (!h) continue;
    const s = ca[i / 2 - 1] + h[0] * (ca[i / 2] - ca[i / 2 - 1]) + cb[j / 2 - 1] + h[1] * (cb[j / 2] - cb[j / 2 - 1]); if (!hit || s < hit.s) hit = { i, j, t: h[0], u: h[1], s, x: A[i - 2] + (A[i] - A[i - 2]) * h[0], z: A[i - 1] + (A[i + 1] - A[i - 1]) * h[0] };
  }
  if (!hit) { // nearly straight on with different widths: taper the narrow side
    const wa = a.chain.half + ka, wb = b.chain.half + kb; if (gap < 2.4 || Math.abs(wa - wb) < 0.05) return null;
    const wide = wa > wb ? A : B, slim = wa > wb ? B : A, cs = wa > wb ? cb : ca, run = Math.min(cs[cs.length - 1] * 0.6, Math.abs(wa - wb) * 5), T = at(slim, cs, run), rim: Pts = wa > wb ? [wide[0], wide[1], T.x, T.z] : [T.x, T.z, wide[0], wide[1]];
    return { px: slim[0], pz: slim[1], rim, i0: 0, i1: 1, sa: wa > wb ? 0 : run, sb: wa > wb ? run : 0 };
  }
  const sa = ca[hit.i / 2 - 1] + hit.t * (ca[hit.i / 2] - ca[hit.i / 2 - 1]), sb = cb[hit.j / 2 - 1] + hit.u * (cb[hit.j / 2] - cb[hit.j / 2 - 1]);
  const ua = at(A, ca, sa + 0.05), ub = at(B, cb, sb + 0.05), ang = Math.acos(Math.max(-1, Math.min(1, ua.dx * ub.dx + ua.dz * ub.dz)));
  const t = Math.min(r / Math.tan(Math.max(0.2, ang) / 2), a.avail * 0.48 - sa, b.avail * 0.48 - sb, ca[ca.length - 1] - sa, cb[cb.length - 1] - sb); if (t < 0.12) return { px: hit.x, pz: hit.z, rim: [], i0: 0, i1: 0, sa, sb };
  const pa = slice(A, ca, sa, sa + t), pb = reverse(slice(B, cb, sb, sb + t)), ax = pa[pa.length - 2], az = pa[pa.length - 1], bx = pb[0], bz = pb[1], ta = at(A, ca, sa + t), tb = at(B, cb, sb + t);
  // control point: where the two end tangents meet, so the curve leaves both edges smoothly
  let qx = hit.x, qz = hit.z; { const k = ta.dx * tb.dz - ta.dz * tb.dx; if (Math.abs(k) > 0.05) { const v = ((bx - ax) * tb.dz - (bz - az) * tb.dx) / k; if (v < 0 && v > -3 * t) { qx = ax + ta.dx * v; qz = az + ta.dz * v; } } }
  const curbed = a.chain.curb[0] || a.chain.curb[1] || b.chain.curb[0] || b.chain.curb[1], n = steps || Math.max(2, Math.min(8, Math.ceil((t * (Math.PI - ang)) / (curbed ? 1.8 : 2.5)))), rim = pa.slice(2), i0 = rim.length / 2 - 1;
  for (let i = 1; i < n; i++) { const u = i / n, p = (1 - u) * (1 - u), q = 2 * u * (1 - u), w = u * u; rim.push(p * ax + q * qx + w * bx, p * az + q * qz + w * bz); }
  const i1 = rim.length / 2; for (let i = 0; i < pb.length - 2; i++) rim.push(pb[i]);
  return { px: hit.x, pz: hit.z, rim, i0, i1, sa: sa + t, sb: sb + t };
}

function buildCorners(list: Arm[], out: Corner[]) {
  if (list.length < 2) return;
  list.sort((p, q) => p.ang - q.ang || p.chain.id - q.chain.id || p.dir - q.dir);
  for (let i = 0; i < list.length; i++) {
    const a = list[i], b = list[(i + 1) % list.length]; if (a === b) continue; if (a.chain === b.chain && Math.abs(a.s - b.s) < 1e-6) { let g = b.ang - a.ang; while (g <= 1e-9) g += Math.PI * 2; if (g > 2.4) continue; } // the two directions of one through road
    const r = cornerRadius(a.chain, b.chain), q = cornerShape(a, b, 0, 0, r); if (!q) continue;
    a.setR = Math.max(a.setR, q.sa); b.setL = Math.max(b.setL, q.sb);
    out.push({ a, b, px: q.px, pz: q.pz, rim: q.rim, i0: q.i0, i1: q.i1, minCls: Math.min(a.chain.cls, b.chain.cls), maxCls: Math.max(a.chain.cls, b.chain.cls), r });
  }
}

function markMouths(arms: Map<number, Arm[]>) {
  for (const list of arms.values()) for (let i = 0; i < list.length; i++) {
    const a = list[i], c = a.chain;
    if (a.s < 1e-6 && a.dir === 1 && list.length > 1) { if (list.length > 2) c.set0 = Math.max(c.set0, a.setL, a.setR); continue; }
    if (a.s > c.len - 1e-6 && a.dir === -1 && list.length > 1) { if (list.length > 2) c.set1 = Math.max(c.set1, a.setL, a.setR); continue; }
    if (a.dir !== 1 || a.s < 1e-6 || a.s > c.len - 1e-6) continue; const back = list.find(b => b.chain === c && b.dir === -1 && Math.abs(b.s - a.s) < 1e-6); if (!back) continue; const k = list.indexOf(back), n = list.length;
    for (const side of [1, -1] as const) { let best = 99; for (let j = side === 1 ? (i + 1) % n : (k + 1) % n; j !== (side === 1 ? k : i); j = (j + 1) % n) best = Math.min(best, list[j].chain.cls); if (best < 99) c.mouths.push([a.s - (side === 1 ? back.setL : back.setR), a.s + (side === 1 ? a.setR : a.setL), side, best]); }
  }
}

// ───────────── sidewalks and ramps ─────────────

/** Nearest curbed street edge: the chain, arc length, side and distance outside its road edge. */
export function nearestCurb(net: Net, x: number, z: number, reach: number): { c: Chain; s: number; side: 1 | -1; out: number; dx: number; dz: number } | null {
  let best: ReturnType<typeof nearestCurb> = null; const R = reach + 12, done = new Set<number>();
  for (const id of net.segGrid.query(x - R, z - R, x + R, z + R)) { const c = net.chains[net.segChain[id]]; if (done.has(c.id) || !(c.curb[0] || c.curb[1])) continue; done.add(c.id); const p = project(c.pts, c.cum, x, z), out = p.dist - c.half; if (out < reach && (!best || out < best.out)) { const q = at(c.pts, c.cum, p.s); best = { c, s: p.s, side: p.d > 0 ? 1 : -1, out, dx: q.dx, dz: q.dz }; } }
  return best;
}

function attachSidewalks(net: Net) {
  for (const c of net.chains) {
    if (c.cls !== Cls.Sidewalk) continue; const n = c.cum.length - 1, a = (c.attach = new Int32Array(n + 1).fill(-1));
    for (let i = 1; i <= n; i++) { const x = (c.pts[i * 2 - 2] + c.pts[i * 2]) / 2, z = (c.pts[i * 2 - 1] + c.pts[i * 2 + 1]) / 2, h = nearestCurb(net, x, z, VERGE_MAX + c.half); if (h && h.out > -1.2) a[i] = h.c.id; }
  }
}

function buildRamps(map: MapData, net: Net, arms: Map<number, Arm[]>[]) {
  const add = (x: number, z: number, dx: number, dz: number, hw: number) => { const id = net.ramps.length, R = hw + RAMP_RUN + RAMP_DEPTH; net.ramps.push({ x, z, dx, dz, hw }); net.rampGrid.add(id, x - R, z - R, x + R, z + R); };
  const curbed = (c: Chain) => c.curb[0] || c.curb[1];
  for (const [n, drive] of arms[0]) {
    const streets = drive.filter(a => curbed(a.chain)), paths = arms[1].get(n) ?? [];
    if (!streets.length) continue; const on = streets.map(a => a.chain);
    // side roads without curbs of their own
    for (const a of drive) { if (curbed(a.chain)) continue; let best: Arm | null = null, dot = 2; for (const s of streets) { const d = Math.abs(Math.cos(s.ang - a.ang)); if (d < dot) { dot = d; best = s; } } if (!best) continue; const p = exitPoint(a.line, on); if (p) add(p.x, p.z, Math.cos(best.ang), Math.sin(best.ang), Math.min(12, a.chain.half + (a.chain.cls === Cls.Driveway ? 0.5 : cornerRadius(a.chain, best.chain) * 0.7))); }
    // paths and crossings that step off the curb here
    for (const a of paths) { const p = exitPoint(a.line, on); if (p) add(p.x, p.z, p.dx, p.dz, a.chain.half + 0.15); }
  }
  rampsAtSideRoads(map, net, add);
}
/** Where a side road without curbs cuts through a sidewalk that is raised with the main street, the walk comes down to the road on both sides. Such places are no junctions: both ways simply pass. */
function rampsAtSideRoads(map: MapData, net: Net, add: (x: number, z: number, dx: number, dz: number, hw: number) => void) {
  for (const c of net.chains) { if (!c.attach?.some(v => v >= 0)) continue; for (const q of c.nodeS) {
    const roads = map.nodes[q.n].edges.filter(i => map.edges[i].cls < Cls.Driveway).map(i => net.chains[net.chainOf[i]]).filter(r => r); if (!roads.length || roads.some(r => r.curb[0] || r.curb[1])) continue;
    for (const line of [q.s < c.len - .1 && slice(c.pts, c.cum, q.s, Math.min(c.len, q.s + 9)), q.s > .1 && reverse(slice(c.pts, c.cum, Math.max(0, q.s - 9), q.s))]) { const p = line && exitPoint(line, roads); if (p) add(p.x, p.z, p.dx, p.dz, c.half + 0.15); }
  } }
}
/** First point along a line leaving a junction that is outside every street, with the direction of the curb it crosses. */
function exitPoint(line: Pts, streets: Chain[]): { x: number; z: number; dx: number; dz: number } | null {
  const cum = cumLen(line), len = cum[cum.length - 1], out = (x: number, z: number) => { let m = 1e9, d: { dx: number; dz: number } = { dx: 1, dz: 0 }; for (const c of streets) { const p = project(c.pts, c.cum, x, z), o = p.dist - c.half; if (o < m) { m = o; d = at(c.pts, c.cum, p.s); } } return { m, dx: d.dx, dz: d.dz }; };
  for (let s = 0.5; ; s += 0.5) { const e = Math.min(s, len), q = at(line, cum, e), o = out(q.x, q.z); if (o.m >= 0) { const b = at(line, cum, Math.max(0, e - Math.min(0.5, o.m))); return { x: b.x, z: b.z, dx: o.dx, dz: o.dz }; } if (e >= len) return o.m > -0.6 ? { x: q.x, z: q.z, dx: o.dx, dz: o.dz } : null; if (s > 24) return null; }
}
/** Curb ramp factor at a point: 1 = full curb height, 0 = flush with the road. */
export function rampFactor(net: Net, x: number, z: number): number {
  let g = 1;
  for (const i of net.rampGrid.at(x, z)) { const r = net.ramps[i], ex = x - r.x, ez = z - r.z, u = Math.abs(ex * r.dx + ez * r.dz) - r.hw, v = Math.abs(-ex * r.dz + ez * r.dx) - RAMP_DEPTH, f = Math.max(u, v) / RAMP_RUN; if (f < g) g = f < 0 ? 0 : f; }
  return g;
}
