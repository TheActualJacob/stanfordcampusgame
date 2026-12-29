/**
 * Contact sheets of posed animals without a browser: a small software rasteriser (sun, sky, occlusion, vertex colours; no hair).
 *   node tools/assets/wildlife/preview.ts out.png '[{"id":"squirrel","cam":[90,8,1]}]' [cols] [width] [height]
 * Cells are the same as in view.ts. Bundled first, because the game's modules import each other without file endings.
 */
import path from 'node:path'; import { fileURLToPath } from 'node:url'; import fs from 'node:fs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..'), { rolldown } = await import('rolldown'), tmp = path.join(ROOT, 'tools/raw/wildlife/preview.mjs');
const b = await rolldown({ input: path.join(HERE, 'raster.ts'), platform: 'node', external: ['sharp', 'meshoptimizer', 'three', /^node:/], logLevel: 'silent' }); await b.write({ file: tmp }); fs.writeFileSync(tmp, fs.readFileSync(tmp)); const m = await import(tmp + '?' + Date.now()); const [, , out, cells, cols, w, h] = process.argv; await m.sheet(path.resolve(out), cells.startsWith('[') ? JSON.parse(cells) : (0, eval)('(' + fs.readFileSync(cells, 'utf8') + ')'), +(cols ?? 3), +(w ?? 1500), +(h ?? 1000));
