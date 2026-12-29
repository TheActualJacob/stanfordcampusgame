#!/usr/bin/env node
/**
 * Builds public/assets/vegetation from generators and CC0 scans. Needs the dev server on :5199 and tools/raw/vegetation (sources in CREDITS.json).
 *   node tools/assets/vegetation/build.mjs [leaf[:name,..]] [bark[:name,..]] [mesh] [encode]     default: all; encode = compress the stored PNG layers again
 */
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import sharp from 'sharp';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..'), OUT = path.join(ROOT, 'public/assets/vegetation'), RAW = path.join(ROOT, 'tools/raw/vegetation/layers'); fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(RAW, { recursive: true });
const want = process.argv.slice(2), has = k => !want.length || want.some(w => w.split(':')[0] === k), only = k => want.find(w => w.startsWith(k + ':'))?.split(':')[1].split(',');
if (has('mesh')) {
  const { rolldown } = await import('rolldown'), { gzipSync } = await import('node:zlib'), B = await rolldown({ input: path.join(HERE, 'gen/pack.ts'), platform: 'node' }), f = path.join(RAW, '../pack.mjs'); await B.write({ file: f }); const { pack } = await import(f + '?' + Date.now()), t = Date.now(), r = await pack(), z = gzipSync(r.bytes, { level: 9 }); fs.writeFileSync(path.join(OUT, 'plants.bin'), z);
  for (const m of r.models) console.log(m.id.padEnd(11), m.v, 'h', m.h, 'r', m.r, m.lods.map(l => l[1] / 3).join(' / ')); console.log('mesh', r.nv, 'verts', r.ni / 3, 'tris', (z.length / 1024).toFixed(0) + ' kB', Date.now() - t + ' ms');
}
/** Pull single leaves apart: more light and dark inside a spray, the same average colour, so trees far away keep their tone. */
async function contrast(file, g) {
  const { data: d, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), n = d.length / 4, lin = Float32Array.from({ length: 256 }, (_, v) => (v / 255) ** 2.2), L = i => .2126 * lin[d[i * 4]] + .7152 * lin[d[i * 4 + 1]] + .0722 * lin[d[i * 4 + 2]]; let m = 0, c = 0; for (let i = 0; i < n; i++) if (d[i * 4 + 3] > 127) { m += L(i); c++; } m /= c; const k = i => Math.max(.3, Math.min(2.3, (L(i) / m) ** (g - 1))); let m2 = 0; for (let i = 0; i < n; i++) if (d[i * 4 + 3] > 127) m2 += L(i) * k(i); const e = m * c / m2;
  const out = Buffer.from(d); for (let i = 0; i < n; i++) { const q = k(i) * e; for (let j = 0; j < 3; j++) out[i * 4 + j] = Math.min(255, Math.round((lin[d[i * 4 + j]] * q) ** (1 / 2.2) * 255)); } return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } });
}
const SPREAD = { redwood: 2.3, pine: 2, cypress: 2, litter: 1, blossom: 1.1, fanpalm: 1.1, datepalm: 1.2, garden: 1.1 };
/** Layer PNG → WebP. Rarely seen or blurry layers get less. */
async function encode(kind, name) {
  const src = path.join(RAW, `${kind}_${name}`), f = path.join(OUT, `${kind}_${name}`), leaf = kind === 'leaf', low = ['litter', 'garden'].includes(name), q = leaf ? (low ? 44 : 65) : name === 'fanpalm' ? 46 : 64, qn = leaf ? (low ? 50 : 66) : name === 'plane' || name === 'eucalyptus' ? 60 : 41;
  if (leaf) await (await contrast(src + '.png', SPREAD[name] ?? 1.4)).webp({ quality: q, alphaQuality: 82, exact: true, effort: 6, smartSubsample: true }).toFile(f + '.webp'); else await sharp(src + '.png').removeAlpha().webp({ quality: q, effort: 6 }).toFile(f + '.webp');
  await sharp(src + '_n.png').removeAlpha().webp({ quality: qn, effort: 6, smartSubsample: true }).toFile(f + '_n.webp');
}
if (want.includes('encode')) { for (const p of fs.readdirSync(RAW)) { const m = /^(leaf|bark)_(\w+?)\.png$/.exec(p); if (m && !m[2].endsWith('_n')) await encode(m[1], m[2]); } }
if (!has('leaf') && !has('bark')) process.exit(0);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), kb = f => (fs.statSync(f).size / 1024).toFixed(0) + ' kB';
try {
  const page = await b.newPage(); page.on('console', m => { if (m.type() !== 'debug') console.log('  page:', m.text().slice(0, 900)); }); page.on('pageerror', e => console.log('PAGEERROR', String(e.stack || e).slice(0, 900))); const go = async u => { await page.goto('http://localhost:5199' + u); await page.waitForFunction('window.ready', null, { timeout: 60000 }); };
  if (has('leaf') || has('bark')) {
    await go('/tools/assets/vegetation/bake.html');
    for (const [kind, fn, list] of [['leaf', 'bakeLeaf', 'LEAFS'], ['bark', 'bakeBark', 'BARKS']]) if (has(kind)) for (const name of only(kind) ?? await page.evaluate(list)) {
      const r = await page.evaluate(([f, n]) => window[f](n), [fn, name]), raw = k => Buffer.from(r[k], 'base64'), f = path.join(OUT, `${kind}_${name}`), I = (buf, s) => sharp(buf, { raw: { width: s, height: s, channels: 4 } });
      await I(raw('color'), r.size).png().toFile(path.join(RAW, `${kind}_${name}.png`)); await I(raw('normal'), r.nsize).removeAlpha().png().toFile(path.join(RAW, `${kind}_${name}_n.png`));
await encode(kind, name); console.log(kind, name, r.count || '', kb(f + '.webp'), kb(f + '_n.webp'));
    }
  }
} finally { await b.close(); }
