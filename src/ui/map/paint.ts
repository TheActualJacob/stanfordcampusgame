import { WORLD, type Area, type Building, type MapData, type RoadEdge } from '../../core/mapdata';
import { AREA, BUILDING, LAND, OFFMAP, ROAD } from './style';
/** Draws one map tile. Runs in the worker (raster.worker.ts); on the page, in small slices, only where workers cannot draw. */
export const TILE = 512, LEVELS = 5;
/** Level L covers 0.5 * 2^L metres per pixel; tiles are TILE pixels square, aligned to the world's top-left corner. */
export const metresPerPixel = (L: number) => .5 * 2 ** L;
const trace = (c: Path2D, r: ArrayLike<number>) => { c.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) c.lineTo(r[i], r[i + 1]); };

export function* paintTile(c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, m: MapData, L: number, i: number, j: number): Generator<void> {
  const mpp = metresPerPixel(L), size = TILE * mpp, x0 = WORLD.x0 + i * size, z0 = WORLD.z0 + j * size, x1 = x0 + size, z1 = z0 + size;
  c.fillStyle = OFFMAP; c.fillRect(0, 0, TILE, TILE); c.setTransform(1 / mpp, 0, 0, 1 / mpp, -x0 / mpp, -z0 / mpp); c.fillStyle = LAND; c.fillRect(WORLD.x0, WORLD.z0, WORLD.size, WORLD.size); yield;
  let n = 0; const slice = (k = 40) => ++n % k === 0;
  // areas, grouped by kind in paint order
  const areas = new Map<string, Area[]>(); for (const a of m.areaGrid.query(x0, z0, x1, z1)) { const s = AREA[a.kind]; if (!s || mpp > s.max) continue; if ((a.bbox[2] - a.bbox[0]) / mpp < 1 && (a.bbox[3] - a.bbox[1]) / mpp < 1) continue; const l = areas.get(a.kind); if (l) l.push(a); else areas.set(a.kind, [a]); } yield;
  for (const [k, l] of [...areas].sort((a, b) => AREA[a[0] as Area['kind']]!.z - AREA[b[0] as Area['kind']]!.z)) { c.fillStyle = AREA[k as Area['kind']]!.c; for (const a of l) { const p = new Path2D(); for (const r of a.rings) { trace(p, r); p.closePath(); } c.fill(p, 'evenodd'); if (slice(12)) yield; } }
  c.lineJoin = c.lineCap = 'round';
  for (const l of m.lines) if (l.kind === 'stream' && !l.tunnel && l.pts.length) { const p = new Path2D(); trace(p, l.pts); c.strokeStyle = '#2f5a6b'; c.lineWidth = Math.max(4, 1.3 * mpp); c.stroke(p); } yield;
  // roads: all edges of a class in one path per width bucket, casings first
  const roads = new Map<number, RoadEdge[]>(); for (const e of m.edgeGrid.query(x0 - 12, z0 - 12, x1 + 12, z1 + 12)) { const s = ROAD[e.cls]; if (!s || mpp > s.max || e.tunnel) continue; const l = roads.get(e.cls); if (l) l.push(e); else roads.set(e.cls, [e]); } yield;
  const order = [...roads].sort((a, b) => ROAD[a[0]].z - ROAD[b[0]].z), batches: { w: number; p: Path2D; cls: number }[] = [];
  for (const [cls, l] of order) { const by = new Map<number, Path2D>(); for (const e of l) { const w = Math.max(ROAD[cls].min * mpp, Math.round(e.w)); let p = by.get(w); if (!p) by.set(w, (p = new Path2D())); trace(p, e.pts); if (slice(120)) yield; } for (const [w, p] of by) batches.push({ w, p, cls }); }
  for (const b of batches) { const s = ROAD[b.cls]; if (!s.edge || mpp > 4) continue; c.strokeStyle = s.edge; c.lineWidth = b.w + 2 * mpp; c.stroke(b.p); yield; }
  for (const b of batches) { const s = ROAD[b.cls]; c.strokeStyle = s.c; c.lineWidth = b.w; c.lineCap = s.dash ? 'butt' : 'round'; c.setLineDash(s.dash ? s.dash.map(d => d * mpp) : []); c.stroke(b.p); yield; }
  c.setLineDash([]);
  for (const l of m.lines) if (l.kind === 'rail' && l.pts.length) { const p = new Path2D(); trace(p, l.pts); c.strokeStyle = '#1a1512'; c.lineWidth = Math.max(3, 2 * mpp); c.stroke(p); c.strokeStyle = '#9a8c78'; c.lineWidth = Math.max(1.4, mpp); c.setLineDash([6 * mpp, 4 * mpp]); c.stroke(p); c.setLineDash([]); } yield;
  // buildings
  const min = BUILDING.minArea[L] ?? 0; let path = new Path2D(), camp = new Path2D(), k = 0;
  const flush = () => { c.fillStyle = BUILDING.other; c.fill(path, 'evenodd'); c.fillStyle = BUILDING.campus; c.fill(camp, 'evenodd'); if (mpp <= 1) { c.lineWidth = .8 * mpp; c.strokeStyle = BUILDING.edge; c.stroke(path); c.strokeStyle = BUILDING.edgeCampus; c.stroke(camp); } path = new Path2D(); camp = new Path2D(); };
  for (const b of m.buildingGrid.query(x0, z0, x1, z1) as Set<Building>) { if (b.part || b.area < min) continue; const p = b.campus ? camp : path; for (const r of b.rings) { trace(p, r); p.closePath(); } if (++k % 90 === 0) { flush(); yield; } }
  flush();
}
