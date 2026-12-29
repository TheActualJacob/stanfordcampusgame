/** Generates ground chunks off the main thread, from the slim map it is handed at the start. */
import { generateChunk, makeSource, transferables, type ChunkBounds, type ChunkGeometry, type GroundSource, type Lod } from './gen/chunk';
import { unpackMap, type SlimMap } from './gen/slim';

export type Request = { type: 'init'; map: SlimMap } | { type: 'chunk'; id: number; bounds: ChunkBounds; lod: Lod };
export type Reply = { type: 'chunk'; id: number; geometry: ChunkGeometry } | { type: 'error'; id: number; error: string };

const post = (m: Reply, t: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, t);
let source: GroundSource | null = null, broken = '';
const say = (e: unknown) => `${String(e)}\n${(e as Error)?.stack ?? ''}`; // Safari leaves the message out of the stack

self.onmessage = (e: MessageEvent<Request>) => {
  const m = e.data; if (m.type === 'init') { try { source = makeSource(unpackMap(m.map)); } catch (err) { broken = say(err); } return; }
  try { if (!source) throw new Error(broken || 'no map yet'); const geometry = generateChunk(source, m.bounds, m.lod); post({ type: 'chunk', id: m.id, geometry }, transferables(geometry)); } catch (err) { post({ type: 'error', id: m.id, error: say(err) }); }
};
