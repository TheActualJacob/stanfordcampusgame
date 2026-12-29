import { MapData, type Area, type Building, type LineFeature, type RoadEdge } from '../../core/mapdata';
/**
 * The part of the map that drawing and routing need, as a few typed arrays that move to a worker without copying.
 * `unpackMap` builds a real MapData from it, so the worker runs the same drawing and the same findPath as the page.
 */
export interface PackedMap { pts: Float32Array; /** start of each line in pts, in numbers; one extra at the end */ at: Uint32Array; nodes: Float64Array; /** cls, a, b, oneway, flags (1 tunnel, 2 private), line */ edges: Int32Array; widths: Float64Array; kinds: string[]; /** kind, first ring, rings */ areas: Int32Array; /** kind, tunnel, line */ lines: Int32Array; /** flags (1 campus, 2 part), first ring, rings */ buildings: Int32Array; sizes: Float32Array }

export function packMap(m: MapData): PackedMap {
  const all: Float32Array[] = [], kinds: string[] = [], kind = (k: string) => { const i = kinds.indexOf(k); return i < 0 ? kinds.push(k) - 1 : i; }, line = (p: Float32Array) => all.push(p) - 1, rings = (r: Float32Array[]) => { const first = all.length; for (const p of r) all.push(p); return first; };
  const nodes = new Float64Array(m.nodes.length * 2); m.nodes.forEach((n, i) => { nodes[i * 2] = n.x; nodes[i * 2 + 1] = n.z; });
  const edges = new Int32Array(m.edges.length * 6), widths = new Float64Array(m.edges.length); m.edges.forEach((e, i) => { edges.set([e.cls, e.a, e.b, e.oneway, (e.tunnel ? 1 : 0) | (e.private ? 2 : 0), line(e.pts)], i * 6); widths[i] = e.w; });
  const areas = new Int32Array(m.areas.length * 3); m.areas.forEach((a, i) => areas.set([kind(a.kind), rings(a.rings), a.rings.length], i * 3));
  const ways = m.lines.filter(l => l.kind === 'stream' || l.kind === 'rail'), lines = new Int32Array(ways.length * 3); ways.forEach((l, i) => lines.set([kind(l.kind), l.tunnel ? 1 : 0, line(l.pts)], i * 3));
  const buildings = new Int32Array(m.buildings.length * 3), sizes = new Float32Array(m.buildings.length); m.buildings.forEach((b, i) => { buildings.set([(b.campus ? 1 : 0) | (b.part ? 2 : 0), rings(b.rings), b.rings.length], i * 3); sizes[i] = b.area; });
  const at = new Uint32Array(all.length + 1); let n = 0; all.forEach((p, i) => { at[i] = n; n += p.length; }); at[all.length] = n; const pts = new Float32Array(n); all.forEach((p, i) => pts.set(p, at[i]));
  return { pts, at, nodes, edges, widths, kinds, areas, lines, buildings, sizes };
}
export const transferList = (p: PackedMap): ArrayBuffer[] => [p.pts, p.at, p.nodes, p.edges, p.widths, p.areas, p.lines, p.buildings, p.sizes].map(a => a.buffer as ArrayBuffer);

const box = (r: Float32Array): [number, number, number, number] => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); d = Math.max(d, r[i + 1]); } return [a, b, c, d]; };
export function unpackMap(p: PackedMap): MapData {
  const m = new MapData(), line = (i: number) => p.pts.subarray(p.at[i], p.at[i + 1]), rings = (first: number, n: number) => Array.from({ length: n }, (_, k) => line(first + k));
  for (let i = 0; i < p.nodes.length / 2; i++) m.nodes.push({ i, x: p.nodes[i * 2], z: p.nodes[i * 2 + 1], control: 0, edges: [] });
  for (let i = 0; i < p.widths.length; i++) {
    const [cls, a, b, oneway, f, l] = p.edges.subarray(i * 6, i * 6 + 6), pts = line(l), cum = new Float32Array(pts.length / 2); for (let k = 1; k < cum.length; k++) cum[k] = cum[k - 1] + Math.hypot(pts[k * 2] - pts[k * 2 - 2], pts[k * 2 + 1] - pts[k * 2 - 1]);
    const e = { i, cls, a, b, pts, cum, len: cum[cum.length - 1], w: p.widths[i], oneway, tunnel: !!(f & 1), private: !!(f & 2), lanes: 1, speed: 0, bridge: false, layer: 0, link: false, roundabout: false } as RoadEdge, q = box(pts), r = e.w / 2;
    m.edges.push(e); m.nodes[a].edges.push(i); if (b !== a) m.nodes[b].edges.push(i); m.edgeGrid.add(e, q[0] - r, q[1] - r, q[2] + r, q[3] + r);
  }
  for (let i = 0; i < p.areas.length; i += 3) { const r = rings(p.areas[i + 1], p.areas[i + 2]), a: Area = { kind: p.kinds[p.areas[i]] as Area['kind'], rings: r, bbox: box(r[0]) }; m.areas.push(a); m.areaGrid.add(a, ...a.bbox); }
  for (let i = 0; i < p.lines.length; i += 3) m.lines.push({ kind: p.kinds[p.lines[i]] as LineFeature['kind'], tunnel: !!p.lines[i + 1], pts: line(p.lines[i + 2]) });
  for (let i = 0; i < p.sizes.length; i++) { const f = p.buildings[i * 3], r = rings(p.buildings[i * 3 + 1], p.buildings[i * 3 + 2]), b = { rings: r, bbox: box(r[0]), area: p.sizes[i], campus: !!(f & 1), part: !!(f & 2) } as Building; m.buildings.push(b); m.buildingGrid.add(b, ...b.bbox); }
  return m;
}
