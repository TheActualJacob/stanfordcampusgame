import type { MapData } from '../../core/mapdata';
import { paintTile, TILE } from './paint';
import { unpackMap, type PackedMap } from './pack';
/** Draws map tiles and plans routes away from the page, so driving never waits for either. */
export type Ask = { type: 'map'; map: PackedMap } | { type: 'tile'; id: number; L: number; i: number; j: number } | { type: 'route'; id: number; from: { x: number; z: number }; to: { x: number; z: number }; mask: number; oneway: boolean };
export type Answer = { type: 'ready' } | { type: 'tile'; id: number; image: ImageBitmap } | { type: 'route'; id: number; pts: Float32Array | null } | { type: 'error'; id: number; error: string };
const post = (m: Answer, t: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, t);
let map: MapData | null = null;
self.onmessage = (e: MessageEvent<Ask>) => {
  const q = e.data;
  try {
    // Drawing in memory (not on the graphics card): thousands of short lines are what a card is slow at, and it has a game to draw.
    if (q.type === 'map') { map = unpackMap(q.map); new OffscreenCanvas(1, 1).getContext('2d')!.fillRect(0, 0, 1, 1); post({ type: 'ready' }); }
    else if (!map) throw new Error('no map yet');
    else if (q.type === 'tile') { const cv = new OffscreenCanvas(TILE, TILE), c = cv.getContext('2d', { alpha: false, willReadFrequently: true })!; for (const _ of paintTile(c, map, q.L, q.i, q.j)); const image = cv.transferToImageBitmap(); post({ type: 'tile', id: q.id, image }, [image]); }
    else { const r = map.findPath(q.from, q.to, q.mask, { oneway: q.oneway }); post({ type: 'route', id: q.id, pts: r?.pts ?? null }, r ? [r.pts.buffer as ArrayBuffer] : []); }
  } catch (err) { post({ type: 'error', id: 'id' in q ? q.id : 0, error: String(err) }); }
};
