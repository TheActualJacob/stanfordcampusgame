/** Generates ground chunks off the main thread. Loads its own copy of the map (served from the HTTP cache). */
import { MapData } from '../../core/mapdata';
import { generateChunk, makeSource, transferables, type ChunkBounds, type ChunkGeometry, type GroundSource, type Lod } from './gen/chunk';

export type Request = { type: 'init'; base: string } | { type: 'chunk'; id: number; bounds: ChunkBounds; lod: Lod };
export type Reply = { type: 'ready' } | { type: 'failed'; error: string } | { type: 'chunk'; id: number; geometry: ChunkGeometry } | { type: 'error'; id: number; error: string };

const post = (m: Reply, t: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, t);
let source: GroundSource | null = null; const queue: Extract<Request, { type: 'chunk' }>[] = [];

function run(q: Extract<Request, { type: 'chunk' }>) { try { const geometry = generateChunk(source!, q.bounds, q.lod); post({ type: 'chunk', id: q.id, geometry }, transferables(geometry)); } catch (e) { post({ type: 'error', id: q.id, error: `${String(e)}\n${(e as Error)?.stack ?? ''}` }); } } // Safari leaves the message out of the stack

self.onmessage = (e: MessageEvent<Request>) => {
  const m = e.data; if (m.type === 'chunk') { if (source) run(m); else queue.push(m); return; }
  MapData.load(m.base).then(map => { source = makeSource(map); post({ type: 'ready' }); for (const q of queue.splice(0)) run(q); }, err => post({ type: 'failed', error: String(err) }));
};
