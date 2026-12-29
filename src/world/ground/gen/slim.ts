/**
 * The part of the map the generator needs, as a few flat arrays. The main thread hands it to the workers, so that they never download, unpack or parse the map themselves: in Safari's engine a parsed copy per worker cost hundreds of megabytes.
 * Left out: trees, places, names, most props and all buildings except the ones a creek could run under.
 */
import { MapData, type Area, type Building, type Cut, type LineFeature, type RoadEdge } from '../../../core/mapdata';
import { loadingSpots, spotsOf } from './zones';

/** Rings or lines end to end: `n` holds the number of coordinates of each. */
interface Runs { v: Float32Array; n: Uint32Array }
export interface SlimMap {
  heights: Float32Array; minH: number; maxH: number; nodes: { xz: Float64Array; control: Uint8Array };
  edges: { pts: Runs; cum: Float32Array; y: Runs; /** cls, a, b, oneway, lanes, layer, flags */ i: Int32Array; w: Float64Array; tags: Int16Array };
  areas: { kind: Int16Array; name: Int16Array; sport: Int16Array; surface: Int16Array; rings: Runs; count: Uint16Array };
  lines: { kind: Int16Array; h: Float64Array; tunnel: Uint8Array; pts: Runs }; props: { kind: Int16Array; xz: Float64Array };
  /** outlines of the buildings beside creeks */ buildings: { rings: Runs; count: Uint16Array }; /** yellow curbs, see zones.ts */ loading: Float32Array; words: string[]; /** underpasses, as they are */ cuts: Cut[];
}
const ROW = 7, FLAG = { bridge: 1, tunnel: 2, link: 4, roundabout: 8, private: 16, over: 32, low: 64 } as const;

const runs = (all: ArrayLike<number>[]): Runs => { let k = 0; for (const a of all) k += a.length; const v = new Float32Array(k), n = new Uint32Array(all.length); k = 0; all.forEach((a, i) => { v.set(a, k); n[i] = a.length; k += a.length; }); return { v, n }; };
const split = (r: Runs): Float32Array[] => { let k = 0; return Array.from(r.n, n => r.v.subarray(k, (k += n))); };

/** Call before `writeDecks`, which changes the edges. */
export function packMap(map: MapData): SlimMap {
  const words: string[] = [], known = new Map<string, number>(), word = (s: string | undefined) => { if (s === undefined) return -1; let i = known.get(s); if (i === undefined) { i = words.length; words.push(s); known.set(s, i); } return i; };
  const E = map.edges, i = new Int32Array(E.length * ROW), tags = new Int16Array(E.length * 4), beside = new Set<Building>();
  E.forEach((e, k) => { i.set([e.cls, e.a, e.b, e.oneway, e.lanes, e.layer, (e.bridge ? FLAG.bridge : 0) | (e.tunnel ? FLAG.tunnel : 0) | (e.link ? FLAG.link : 0) | (e.roundabout ? FLAG.roundabout : 0) | (e.private ? FLAG.private : 0) | (e.over ? FLAG.over : 0) | (e.low ? FLAG.low : 0)], k * ROW); tags.set([word(e.surface), word(e.sidewalk), word(e.cycle), word(e.crossing)], k * 4); });
  for (const l of map.lines) if (l.kind === 'stream') for (let k = 0; k < l.pts.length; k += 2) { const n = Math.max(0, k - 2), x0 = Math.min(l.pts[k], l.pts[n]), x1 = Math.max(l.pts[k], l.pts[n]), z0 = Math.min(l.pts[k + 1], l.pts[n + 1]), z1 = Math.max(l.pts[k + 1], l.pts[n + 1]); for (const b of map.buildingGrid.query(x0, z0, x1, z1)) if (!b.part) beside.add(b); }
  const xz = (a: { x: number; z: number }[]) => { const o = new Float64Array(a.length * 2); a.forEach((p, k) => { o[k * 2] = p.x; o[k * 2 + 1] = p.z; }); return o; }, near = [...beside], props = map.props.filter(spotsOf);
  return {
    heights: map.heights /* the array itself: postMessage copies it */, minH: map.minH, maxH: map.maxH, nodes: { xz: xz(map.nodes), control: Uint8Array.from(map.nodes, n => n.control) },
    edges: { pts: runs(E.map(e => e.pts)), cum: runs(E.map(e => e.cum)).v, y: runs(E.map(e => e.y ?? [])), i, w: Float64Array.from(E, e => e.w), tags },
    areas: { kind: Int16Array.from(map.areas, a => word(a.kind)), name: Int16Array.from(map.areas, a => word(a.name)), sport: Int16Array.from(map.areas, a => word(a.sport)), surface: Int16Array.from(map.areas, a => word(a.surface)), rings: runs(map.areas.flatMap(a => a.rings)), count: Uint16Array.from(map.areas, a => a.rings.length) },
    lines: { kind: Int16Array.from(map.lines, l => word(l.kind)), h: Float64Array.from(map.lines, l => l.h ?? NaN), tunnel: Uint8Array.from(map.lines, l => (l.tunnel ? 1 : 0)), pts: runs(map.lines.map(l => l.pts)) },
    props: { kind: Int16Array.from(props, p => word(p.kind)), xz: xz(props) }, buildings: { rings: runs(near.flatMap(b => b.rings)), count: Uint16Array.from(near, b => b.rings.length) }, loading: loadingSpots(map), words, cuts: map.cuts,
  };
}

/** A map with everything the generator asks for. Coordinates stay in the flat arrays; edges and areas only look into them. */
export function unpackMap(s: SlimMap): MapData {
  const m = new MapData(), W = (i: number) => (i < 0 ? undefined : s.words[i]); m.heights = s.heights; m.minH = s.minH; m.maxH = s.maxH; m.cuts = s.cuts;
  m.nodes = Array.from(s.nodes.control, (control, i) => ({ i, x: s.nodes.xz[i * 2], z: s.nodes.xz[i * 2 + 1], control, edges: [] }));
  const pts = split(s.edges.pts), ys = split(s.edges.y), I = s.edges.i, T = s.edges.tags; let k = 0;
  m.edges = pts.map((p, i): RoadEdge => {
    const o = i * ROW, n = p.length / 2, cum = s.edges.cum.subarray(k, (k += n)), f = I[o + 6];
    return { i, cls: I[o], a: I[o + 1], b: I[o + 2], pts: p, cum, len: cum[n - 1], w: s.edges.w[i], oneway: I[o + 3], lanes: I[o + 4], speed: 0, layer: I[o + 5], bridge: !!(f & FLAG.bridge), tunnel: !!(f & FLAG.tunnel), link: !!(f & FLAG.link), roundabout: !!(f & FLAG.roundabout), private: !!(f & FLAG.private), over: !!(f & FLAG.over), low: !!(f & FLAG.low), y: ys[i].length ? ys[i] : undefined, surface: W(T[i * 4]), sidewalk: W(T[i * 4 + 1]), cycle: W(T[i * 4 + 2]), crossing: W(T[i * 4 + 3]) };
  });
  for (const e of m.edges) { m.nodes[e.a].edges.push(e.i); if (e.b !== e.a) m.nodes[e.b].edges.push(e.i); }
  const box = (r: Float32Array): [number, number, number, number] => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); d = Math.max(d, r[i + 1]); } return [a, b, c, d]; };
  const group = (all: Float32Array[], count: Uint16Array) => { let at = 0; return Array.from(count, n => all.slice(at, (at += n))); };
  m.areas = group(split(s.areas.rings), s.areas.count).map((rings, i): Area => ({ kind: W(s.areas.kind[i]) as Area['kind'], rings, name: W(s.areas.name[i]), sport: W(s.areas.sport[i]), surface: W(s.areas.surface[i]), bbox: box(rings[0]) })); for (const a of m.areas) m.areaGrid.add(a, ...a.bbox);
  m.lines = split(s.lines.pts).map((p, i): LineFeature => ({ kind: W(s.lines.kind[i]) as LineFeature['kind'], pts: p, h: Number.isNaN(s.lines.h[i]) ? undefined : s.lines.h[i], tunnel: !!s.lines.tunnel[i] }));
  m.props = Array.from(s.props.kind, (q, i) => ({ kind: W(q)!, x: s.props.xz[i * 2], z: s.props.xz[i * 2 + 1] }));
  for (const rings of group(split(s.buildings.rings), s.buildings.count)) { const b = { rings, bbox: box(rings[0]), part: false } as unknown as Building; m.buildings.push(b); m.buildingGrid.add(b, ...b.bbox); }
  loadingSpots.known.set(m, s.loading); return m;
}
