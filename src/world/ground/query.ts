/** Fast point queries on the main thread. Uses the same shapes as the mesh generator, binned lazily in 64 m tiles. */
import { WORLD, stripAt, type MapData } from '../../core/mapdata';
import type { Surface } from '../../core/types';
import { insideAt, rasterArea, type CellArea, binAreas } from './gen/areas';
import { contains, type Shape } from './gen/convex';
import { LAYERS, LAYER_SURFACE } from './gen/layers';
import type { Chain, Net } from './gen/net';
import { chunkShapes, type ShapeSet } from './gen/shapes';
import { cutsIn } from './gen/underpass';
import { cellOf, creekAt, waterBodies, waterDepth, type WaterBody } from './gen/water';

const TILE = 64, CELL = 4, N = TILE / CELL, TILES = WORLD.size / TILE;
interface WaterCell { w: WaterBody; edges: number[] | null; ref: boolean }
interface Tile { shapes: (Shape[] | undefined)[]; /** the two levels of an underpass */ two: { low: (Shape[] | undefined)[]; up: (Shape[] | undefined)[] } | null; areas: (CellArea[] | undefined)[]; rough: Uint8Array; water: (WaterCell[] | undefined)[] | null }

export class SurfaceIndex {
  private tiles: (Tile | undefined)[] = new Array(TILES * TILES); readonly water: WaterBody[]; private count = 0; private order: number[] = [];
  constructor(private map: MapData, private net: Net, private maxTiles = 900) { this.water = waterBodies(map); }

  /** Shapes by 4 m cell, in the order in which they cover each other. */
  private bin(set: ShapeSet, x0: number, z0: number): Tile['shapes'] {
    const shapes: Tile['shapes'] = new Array(N * N);
    // a verge yields to paths and driveways that cross it, so it is looked up last
    for (const list of [set.road, set.raised.filter(s => s.prio < 3), set.flat, set.raised.filter(s => s.prio >= 3)]) for (const s of list) {
      const i0 = Math.max(0, Math.floor((s.x0 - x0) / CELL)), i1 = Math.min(N - 1, Math.floor((s.x1 - x0) / CELL)), j0 = Math.max(0, Math.floor((s.z0 - z0) / CELL)), j1 = Math.min(N - 1, Math.floor((s.z1 - z0) / CELL)), h = s.h;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const ax = x0 + i * CELL, az = z0 + j * CELL; let hit = true; for (let e = 0; e < h.length; e += 3) if (h[e] * (h[e] > 0 ? ax + CELL : ax) + h[e + 1] * (h[e + 1] > 0 ? az + CELL : az) + h[e + 2] <= 0) { hit = false; break; } if (hit) (shapes[j * N + i] ??= []).push(s); }
    }
    return shapes;
  }
  private build(tx: number, tz: number): Tile {
    const x0 = WORLD.x0 + tx * TILE, z0 = WORLD.z0 + tz * TILE, x1 = x0 + TILE, z1 = z0 + TILE, cut = cutsIn(this.map, x0, z0, x1, z1).length > 0, sort = (pick?: (c: Chain) => boolean) => this.bin(chunkShapes(this.net, x0, z0, x1, z1, true, true, pick), x0, z0), shapes = sort(), two = cut ? { low: sort(c => c.low), up: sort(c => !c.low) } : null, near = [...this.map.areaGrid.query(x0, z0, x1, z1)], rough = new Uint8Array(N * N); let water: Tile['water'] = null;
    for (const a of near) if (a.kind === 'wood' || a.kind === 'scrub') rasterArea(a.rings, x0, z0, CELL, N, (k, _e, ref) => { if (ref) rough[k] = 1; });
    for (const w of this.water) { const b = w.area.bbox, pad = w.cells ? 44 : 0; if (b[2] + pad < x0 || b[0] - pad > x1 || b[3] + pad < z0 || b[1] - pad > z1) continue; water ??= new Array(N * N); const list = water;
      if (w.cells) { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (w.cells.has(cellOf(x0 + i * CELL + 1, z0 + j * CELL + 1))) (list[j * N + i] ??= []).push({ w, edges: null, ref: true }); continue; }
      rasterArea(w.area.rings, x0, z0, CELL, N, (k, edges, ref) => (list[k] ??= []).push({ w, edges, ref })); }
    return { shapes, two, areas: binAreas(this.map, near, x0, z0, CELL, N), rough, water };
  }
  private tile(x: number, z: number): Tile | null {
    const tx = Math.floor((x - WORLD.x0) / TILE), tz = Math.floor((z - WORLD.z0) / TILE); if (tx < 0 || tz < 0 || tx >= TILES || tz >= TILES) return null; const k = tz * TILES + tx, t = this.tiles[k]; if (t) return t;
    if (this.count >= this.maxTiles) { const old = this.order.shift()!; this.tiles[old] = undefined; this.count--; }
    this.count++; this.order.push(k); return (this.tiles[k] = this.build(tx, tz));
  }
  /** Builds the tiles under a chunk ahead of use, one with every call of `work`: sixteen at once took 45 ms on a slow machine. Whoever asks for one earlier gets it at once. */
  warm(x0: number, z0: number, x1: number, z1: number) { for (let z = z0 + TILE / 2; z < z1; z += TILE) for (let x = x0 + TILE / 2; x < x1; x += TILE) this.due.push(x, z); }
  private due: number[] = [];
  /** Makes one tile, if any is due. */
  work() { while (this.due.length) { const z = this.due.pop()!, x = this.due.pop()!, k = Math.floor((z - WORLD.z0) / TILE) * TILES + Math.floor((x - WORLD.x0) / TILE); if (this.tiles[k]) continue; this.tile(x, z); return; } }

  /** `y` tells the levels of an underpass apart; without it the answer is for what one sees from above. */
  surfaceAt(x: number, z: number, y?: number): Surface {
    const t = this.tile(x, z); if (!t) return 'grass'; const u = x - WORLD.x0, v = z - WORLD.z0, i = Math.floor(u / CELL) % N, j = Math.floor(v / CELL) % N, k = j * N + i;
    if (t.water && this.waterIn(t, k, x, z)) return 'water';
    let s = t.shapes[k]; if (t.two) { const c = this.map.cutAt(x, z), on = c && stripAt(c, x, z); if (on && (!on.covered || (y !== undefined && y < this.map.over(x, z) - 1.2))) { s = t.two.low[k]; if (!s?.some(q => contains(q, x, z))) return 'concrete'; } else if (c) s = t.two.up[k]; }
    if (s) for (let q = 0; q < s.length; q++) if (contains(s[q], x, z)) return LAYER_SURFACE[LAYERS[s[q].layer]];
    const a = t.areas[k]; if (a) for (const c of a) if (!c.edges || insideAt(c.edges, c.ref, WORLD.x0 + Math.floor(u / CELL) * CELL, WORLD.z0 + Math.floor(v / CELL) * CELL, x, z)) return LAYER_SURFACE[LAYERS[c.style.layer]];
    return creekAt(this.net, this.map, x, z) ? 'water' : t.rough[k] ? 'dirt' : 'grass';
  }
  private waterIn(t: Tile, k: number, x: number, z: number): WaterBody | null {
    const list = t.water![k]; if (!list) return null; const cx = WORLD.x0 + Math.floor((x - WORLD.x0) / CELL) * CELL, cz = WORLD.z0 + Math.floor((z - WORLD.z0) / CELL) * CELL;
    for (const c of list) if ((!c.edges || insideAt(c.edges, c.ref, cx, cz, x, z)) && waterDepth(c.w, this.map.height(x, z)) > 0.02) return c.w; return null;
  }
  waterAt(x: number, z: number): { y: number; depth: number } | null {
    const t = this.tile(x, z); if (!t) return null; const creek = creekAt(this.net, this.map, x, z); if (creek || !t.water) return creek; const k = (Math.floor((z - WORLD.z0) / CELL) % N) * N + (Math.floor((x - WORLD.x0) / CELL) % N), w = this.waterIn(t, k, x, z); return w ? { y: w.y, depth: waterDepth(w, this.map.height(x, z)) } : null;
  }
}
