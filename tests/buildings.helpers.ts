/** Shared by the buildings tests: the whole catalogue, chunk by chunk, and brute-force ray casts on generated arrays. */
import { loadMap } from './harness';
import { Catalog } from '../src/world/buildings/catalog'; import { Context } from '../src/world/buildings/site'; import { MeshBuilder } from '../src/world/buildings/mesh'; import { design, generateBuilding, type Design } from '../src/world/buildings/generate';
import type { Bld, ChunkJob, SlotMesh } from '../src/world/buildings/types';
export const catalog = () => new Catalog(loadMap());
export const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
export const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
/** Every drawn building once, meshes relative to its chunk. The builder is reused, so read `m` before the next call. `body` leaves out everything added to the main body. */
export function forEachBuilding(lod: 'near' | 'mid' | 'far', cb: (b: Bld, m: MeshBuilder, d: Design, job: ChunkJob) => void, cat = catalog(), body = false) { const m = new MeshBuilder(0, 0, lod === 'mid'); m.bodyOnly = body; for (let k = 0; k < cat.chunks.length; k++) { if (!cat.chunks[k].length) continue; const job = cat.job(k), ctx = new Context(job); for (const b of job.buildings) { m.reset(job.ox, job.oz); generateBuilding(b, job, lod, m); cb(b, m, design(b, ctx), job); } } }
export interface Hit { t: number; /** Ray direction · triangle normal from winding: negative = front face. */ facing: number; slot: number }
/** Nearest hit and number of crossings of a ray (chunk-relative origin) with the given slots. */
export function cast(slots: SlotMesh[], ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, use: (slot: number) => boolean = () => true): { hit: Hit | null; crossings: number } {
  let hit: Hit | null = null, crossings = 0; for (const s of slots) { if (!use(s.slot)) continue; const p = s.position, ix = s.index; for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2], e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2], hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-9) continue; const f = 1 / det, sx = ox - p[a], sy = oy - p[a + 1], sz = oz - p[a + 2], u = f * (sx * hx + sy * hy + sz * hz); if (u < -1e-6 || u > 1 + 1e-6) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (dx * qx + dy * qy + dz * qz); if (v < -1e-6 || u + v > 1 + 1e-6) continue; const t = f * (e2x * qx + e2y * qy + e2z * qz); if (t < 1e-4) continue; crossings++; if (!hit || t < hit.t) hit = { t, facing: -det, slot: s.slot }; } }
  return { hit, crossings };
}
