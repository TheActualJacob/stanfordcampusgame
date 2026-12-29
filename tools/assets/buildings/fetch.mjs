#!/usr/bin/env node
/** Downloads the CC0 sources of the architectural materials into tools/raw/buildings/<asset>/ (not committed). Run: node tools/assets/buildings/fetch.mjs */
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const RAW = path.resolve(import.meta.dirname, '../../raw/buildings');
export const POLYHAVEN = ['sandstone_cracks', 'painted_plaster_wall', 'concrete_wall_008', 'oak_veneer_01', 'tarred_gravel'], AMBIENT = [['Marble012', '1K-JPG'], ['Rock029', '1K-JPG'], ['Leaking001', '1K-PNG'], ['Leaking004', '1K-PNG']];
const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return Buffer.from(await r.arrayBuffer()); };
for (const id of POLYHAVEN) {
  const dir = path.join(RAW, id); fs.mkdirSync(dir, { recursive: true }); const f = JSON.parse(await get(`https://api.polyhaven.com/files/${id}`));
  for (const [map, out] of [['Diffuse', 'color'], ['nor_gl', 'normal'], ['Rough', 'rough'], ['Displacement', 'height'], ['AO', 'ao']]) { const e = f[map]?.['2k']?.jpg, to = path.join(dir, out + '.jpg'); if (!e) { console.log(id, 'has no', map); continue; } if (!fs.existsSync(to)) fs.writeFileSync(to, await get(e.url)); }
  console.log(id);
}
for (const [id, res] of AMBIENT) {
  const dir = path.join(RAW, id); if (fs.existsSync(dir)) continue; const zip = await get(`https://ambientcg.com/get?file=${id}_${res}.zip`); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'a.zip'), zip);
  execFileSync('/usr/bin/unzip', ['-q', '-o', '-j', path.join(dir, 'a.zip'), '-d', dir]); fs.rmSync(path.join(dir, 'a.zip')); console.log(id, fs.readdirSync(dir).join(' '));
}
