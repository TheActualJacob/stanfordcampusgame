/** Worker entry: one chunk job in, transferable arrays out. */
import { generateChunk } from './generate';
import type { ChunkJob, ChunkMesh, Lod } from './types';

export const buffersOf = (r: ChunkMesh): ArrayBuffer[] => { const o: ArrayBuffer[] = []; for (const s of r.slots) for (const a of [s.position, s.normal, s.uv, s.color, s.aId, s.index, s.aGrid, s.aWin, s.aOrg, s.aTrim]) if (a) o.push(a.buffer as ArrayBuffer); if (r.cast) o.push(r.cast.position.buffer as ArrayBuffer, r.cast.index.buffer as ArrayBuffer); if (r.solid) o.push(r.solid.verts.buffer as ArrayBuffer, r.solid.indices.buffer as ArrayBuffer); if (r.windows) o.push(r.windows.buffer as ArrayBuffer); return o; };
self.onmessage = (e: MessageEvent<{ id: number; job: ChunkJob; lod: Lod }>) => {
  const { id, job, lod } = e.data;
  try { const r = generateChunk(job, lod); (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage({ id, r }, buffersOf(r)); } catch (err) { (self as unknown as { postMessage(m: unknown): void }).postMessage({ id, error: String((err as Error)?.stack ?? err) }); }
};
