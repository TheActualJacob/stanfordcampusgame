/** Bundles src/interiors/rooms for Node, so the tools use exactly the geometry the game builds. */
import { rolldown } from 'rolldown'; import path from 'node:path'; import os from 'node:os'; import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
export async function bundle() { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'farmrun-rooms-')), file = path.join(dir, 'rooms.mjs'), b = await rolldown({ input: path.resolve('src/interiors/rooms/index.ts'), platform: 'node', logLevel: 'silent' }); await b.write({ file, format: 'esm', codeSplitting: false }); await b.close(); return file; }
export const load = f => import(pathToFileURL(f).href);
export async function build(file, id) { const { ROOMS } = await load(file), r = ROOMS.find(q => q.id === id); if (!r) throw new Error(`no room ${id}: ${ROOMS.map(q => q.id)}`); const p = r.build(); p.mesh.finish(); p.glass?.finish(); return p; }
