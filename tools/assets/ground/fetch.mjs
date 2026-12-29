#!/usr/bin/env node
// Downloads the source textures into tools/raw/ground/<asset>/ (not committed). Archives are only unzipped, nothing in them is run.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { SLOTS, EXTRA } from './sources.mjs';
const RAW = path.resolve(import.meta.dirname, '../../raw/ground'), UA = { headers: { 'User-Agent': 'campus-game-assets/1.0' } };
const get = async (url, file) => { if (fs.existsSync(file)) return; const r = await fetch(url, UA); if (!r.ok) throw new Error(`${r.status} ${url}`); fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); console.log(path.relative(RAW, file)); };
async function polyhaven(a) {
  const d = path.join(RAW, a); fs.mkdirSync(d, { recursive: true }); const j = await (await fetch(`https://api.polyhaven.com/files/${a}`, UA)).json(), pick = (k, f = 'jpg') => j[k]?.['2k']?.[f]?.url;
  await get(pick('Diffuse'), path.join(d, 'color.jpg')); await get(pick('nor_gl'), path.join(d, 'normal.jpg')); await get(pick('Displacement'), path.join(d, 'height.jpg')); if (pick('AO')) await get(pick('AO'), path.join(d, 'ao.jpg'));
}
async function ambient(a) {
  const d = path.join(RAW, a); fs.mkdirSync(d, { recursive: true }); if (fs.existsSync(path.join(d, 'color.jpg'))) return; const z = path.join(d, 'a.zip'); await get(`https://ambientcg.com/get?file=${a}_2K-JPG.zip`, z); execFileSync('unzip', ['-qo', z, '-d', d]); fs.rmSync(z);
  for (const [k, n] of [['Color', 'color'], ['NormalGL', 'normal'], ['Displacement', 'height'], ['AmbientOcclusion', 'ao'], ['Opacity', 'opacity']]) { const f = path.join(d, `${a}_2K-JPG_${k}.jpg`); if (fs.existsSync(f)) fs.renameSync(f, path.join(d, n + '.jpg')); }
}
for (const s of SLOTS) await (s.src === 'ph' ? polyhaven : ambient)(s.asset); for (const e of EXTRA) await ambient(e);
