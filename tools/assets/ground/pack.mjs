#!/usr/bin/env node
// Packs each slot into two WebPs:  <id>_c  albedo divided by its mean (linear ratio x 0.22, sRGB encoded), cavity already multiplied in
//                                  <id>_n  tangent normal x, y (GL) and height
// Large blotches are flattened so that a repeat cannot be recognised; the shader brings its own variation at larger scales.
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
import { SLOTS, CREDIT, EXTRA } from './sources.mjs'; import { RAW, OUT, load, blur, plane, percentile, bytes, toLin, toSrgb, clamp, mix } from './lib.mjs';
const only = process.argv[2]?.split(','); fs.mkdirSync(OUT, { recursive: true }); let total = 0;
for (const s of SLOTS) {
  if (only && !only.includes(s.id)) continue; const S = s.size ?? 1024, n = S * S, d = path.join(RAW, s.asset), f = k => path.join(d, k + '.jpg');
  const c = await load(f('color'), S), nr = await load(f('normal'), S), h0 = plane(await load(f('height'), S), 0), ao = fs.existsSync(f('ao')) ? plane(await load(f('ao'), S), 0) : null, lin = [0, 1, 2].map(k => plane(c, k).map(toLin)), R = S / 7, h = s.heightFromColor ? plane(c, 1) : h0;
  const mean = lin.map(p => p.reduce((a, b) => a + b, 0) / n), low = lin.map(p => blur(p, S, S, R / 2, 3, true)); let rgb = [0, 1, 2].map(k => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = (lin[k][i] * mix(mean[k] / low[k][i], 1, s.keep)) / mean[k]; return o; });
  const hl = blur(h, S, S, R / 2, 3, true), hm = h.reduce((a, b) => a + b, 0) / n, H = new Float32Array(n); for (let i = 0; i < n; i++) H[i] = h[i] - (hl[i] - hm) * (1 - s.keep); const a0 = percentile(H, 0.01), a1 = percentile(H, 0.99); for (let i = 0; i < n; i++) H[i] = clamp((H[i] - a0) / (a1 - a0 || 1));
  const out = [0, 1, 2].map(() => new Float32Array(n)); for (let i = 0; i < n; i++) { const l = 0.2126 * rgb[0][i] + 0.7152 * rgb[1][i] + 0.0722 * rgb[2][i], cav = (ao ? mix(1, ao[i], 0.7) : 1) * mix(0.9, 1.04, H[i]); for (let k = 0; k < 3; k++) out[k][i] = Math.max(0, l + (rgb[k][i] - l) * s.sat) * cav; }
  // renormalise after cavity so the mean ratio is exactly 1, then clip rare sparkles
  for (const p of out) { const m = p.reduce((a, b) => a + b, 0) / n; for (let i = 0; i < n; i++) p[i] = toSrgb(Math.min(4.4, p[i] / m) * 0.22); }
  const fc = path.join(OUT, s.id + '_c.webp'), fn = path.join(OUT, s.id + '_n.webp'); await sharp(bytes(out, n), { raw: { width: S, height: S, channels: 3 } }).webp({ quality: s.q ?? 70, effort: 6 }).toFile(fc);
  await sharp(bytes([plane(nr, 0), plane(nr, 1), H], n), { raw: { width: S, height: S, channels: 3 } }).webp({ quality: s.nq ?? 62, effort: 6, smartSubsample: true }).toFile(fn);
  const kb = [fc, fn].map(x => fs.statSync(x).size / 1024); total += kb[0] + kb[1]; console.log(s.id.padEnd(9), S, kb.map(x => x.toFixed(0) + ' KB').join('  '), 'source mean', mean.map(x => x.toFixed(3)).join(' '));
}
console.log('total', (total / 1024).toFixed(2), 'MB');
const credits = SLOTS.map(CREDIT).concat(EXTRA.map(a => CREDIT({ src: 'acg', asset: a })), [{ name: 'NAIP aerial imagery', author: 'USDA / USGS National Map', license: 'Public domain', url: 'https://imagery.nationalmap.gov' }, { name: 'OpenStreetMap (area masks used while baking the splat map)', author: 'OpenStreetMap contributors', license: 'ODbL-1.0', url: 'https://www.openstreetmap.org/copyright' }]);
fs.writeFileSync(path.join(OUT, 'CREDITS.json'), JSON.stringify(credits, null, 1) + '\n');
