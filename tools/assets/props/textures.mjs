#!/usr/bin/env node
/**
 * Detail textures for props: 16 layers of 512², stored as two vertical WebP strips that the game loads as texture arrays.
 *   detail_c.webp  colour divided by its mean, encoded sqrt(ratio / 2)      (tint comes from the model)
 *   detail_n.webp  R,G tangent normal (GL), B roughness ratio encoded ratio / 2
 * Run: node tools/assets/props/textures.mjs   (downloads Poly Haven CC0 sources to tools/raw/props once)
 */
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
const ROOT = path.resolve(import.meta.dirname, '../../..'), RAW = ROOT + '/tools/raw/props/tex', OUT = ROOT + '/public/assets/props', S = 512, UA = { 'User-Agent': 'asset-fetch/1.0' };
/** Order is the layer index used by tools/assets/props/kit.ts and material.ts. k = contrast of the colour detail, n = normal strength, rot = turn 90 degrees so the grain runs along u. */
const LAYERS = [
  { id: 'paint', ph: 'green_metal_rust', k: .55, n: .7 }, { id: 'galv', gen: 'galv' }, { id: 'brushed', gen: 'brushed' }, { id: 'rust', ph: 'rust_coarse_01', k: .7, n: 1 },
  { id: 'cast', ph: 'granular_concrete', k: .6, n: .8 }, { id: 'concrete', ph: 'concrete_wall_008', k: 1.1, n: 1 }, { id: 'wood', ph: 'plywood', k: 1.25, n: 1.2 }, { id: 'timber', ph: 'rough_wood', k: 1, n: 1, rot: true },
  { id: 'plastic', gen: 'plastic' }, { id: 'rubber', ph: 'rubberized_track', k: .7, n: 1 }, { id: 'fabric', ph: 'denim_fabric_04', k: .8, n: 1 }, { id: 'stucco', ph: 'white_stucco', k: 1.3, n: 1.2 },
  { id: 'stone', ph: 'white_sandstone_blocks_02', k: 1, n: 1 }, { id: 'straw', ph: 'thatch_roof_angled', k: 1, n: 1, rot: true }, { id: 'peel', ph: 'wood_peeling_paint_weathered', k: 1, n: 1 }, { id: 'clean', gen: 'clean' },
];
async function get(slug) {
  const dir = `${RAW}/${slug}`; fs.mkdirSync(dir, { recursive: true }); const want = { c: ['Diffuse', 'diff'], n: ['nor_gl'], r: ['Rough', 'rough'] }, out = {};
  let files; for (const k in want) { const f = `${dir}/${k}.jpg`; out[k] = f; if (fs.existsSync(f)) continue; files ??= await (await fetch(`https://api.polyhaven.com/files/${slug}`, { headers: UA })).json(); const key = want[k].find(n => files[n]); const url = files[key]['1k'].jpg.url; const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error(url + ' ' + r.status); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); console.log('got', slug, k); }
  return out;
}
const raw = async (f, rot) => { const { data, info } = await sharp(f).rotate(rot ? 90 : 0).resize(S, S, { kernel: 'lanczos3' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }); return { d: data, ch: info.channels }; };
const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Tileable value noise. */
function noise(px, py, seed) { const h = (x, y) => { x = ((x % px) + px) % px; y = ((y % py) + py) % py; let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(seed + 7, 1442695041); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; }; return (u, v) => { const x = u * px, y = v * py, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; }; }
function generated(kind) {
  const c = new Float32Array(S * S * 3), r = new Float32Array(S * S), hgt = new Float32Array(S * S), n1 = noise(8, 8, 1), n2 = noise(32, 32, 2), n3 = noise(128, 128, 3), n4 = noise(256, 256, 4), st = noise(3, 256, 5), st2 = noise(9, 128, 6), blot = noise(5, 5, 9);
  const pts = []; if (kind === 'galv') { let s = 12345; const q = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 620; i++) pts.push([q(), q(), q(), q() * 6.28]); }
  const cells = 24, grid = new Map(); pts.forEach((p, i) => { const k = Math.floor(p[0] * cells) * 100 + Math.floor(p[1] * cells); (grid.get(k) ?? grid.set(k, []).get(k)).push(i); });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x; let l = 1, ro = 1, h = 0;
    if (kind === 'galv') { let bd = 9, bi = 0; const cx = Math.floor(u * cells), cy = Math.floor(v * cells); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const k of grid.get(((cx + a + cells) % cells) * 100 + ((cy + b + cells) % cells)) ?? []) { let dx = Math.abs(pts[k][0] - u), dy = Math.abs(pts[k][1] - v); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); const d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = k; } } const p = pts[bi], streak = Math.sin((Math.cos(p[3]) * u + Math.sin(p[3]) * v) * 900) * .03; l = .86 + p[2] * .22 + streak + (n1(u, v) - .5) * .22 + (n2(u, v) - .5) * .1; ro = .85 + (1 - p[2]) * .35 + (n1(u, v) - .5) * .5; h = n3(u, v) * .15; }
    else if (kind === 'brushed') { const s1 = st(u, v), s2 = st2(u, v); l = .93 + (s1 - .5) * .2 + (s2 - .5) * .12 + (n1(u, v) - .5) * .12; ro = .9 + (s1 - .5) * .5 + (n1(u, v) - .5) * .5; h = s1 * .35; }
    else if (kind === 'plastic') { l = 1 + (n1(u, v) - .5) * .1 + (n3(u, v) - .5) * .05; const sc = Math.pow(st(v, u), 8) * .35; l += sc * .35; ro = .95 + (n2(u, v) - .5) * .35 + (blot(u, v) - .5) * .4 + sc * .5; h = n4(u, v) * .55 + n3(u, v) * .35; }
    else { l = 1 + (blot(u, v) - .5) * .07 + (n3(u, v) - .5) * .03; ro = 1 + (n1(u, v) - .5) * .4 + (n2(u, v) - .5) * .15; h = n2(u, v) * .15 + n3(u, v) * .05; }
    c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = l; r[i] = ro; hgt[i] = h;
  }
  const n = new Float32Array(S * S * 2), a = (x, y) => hgt[((y + S) % S) * S + ((x + S) % S)]; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x; n[i * 2] = clamp((a(x - 1, y) - a(x + 1, y)) * .9, -1, 1); n[i * 2 + 1] = clamp((a(x, y + 1) - a(x, y - 1)) * .9, -1, 1); }
  return { c, r, n };
}
async function sourced(l) {
  const f = await get(l.ph), C = await raw(f.c, l.rot), N = await raw(f.n, l.rot), R = await raw(f.r, l.rot), c = new Float32Array(S * S * 3), r = new Float32Array(S * S), n = new Float32Array(S * S * 2), m = [0, 0, 0]; let mr = 0;
  for (let i = 0; i < S * S; i++) { for (let k = 0; k < 3; k++) { const v = lin(C.d[i * C.ch + k]); c[i * 3 + k] = v; m[k] += v / (S * S); } r[i] = R.d[i * R.ch] / 255; mr += r[i] / (S * S); { const a = (N.d[i * N.ch] / 127.5 - 1) * l.n, b = (N.d[i * N.ch + 1] / 127.5 - 1) * l.n; n[i * 2] = l.rot ? b : a; n[i * 2 + 1] = l.rot ? -a : b; } }
  for (let i = 0; i < S * S; i++) { for (let k = 0; k < 3; k++) c[i * 3 + k] = Math.max(0, 1 + (c[i * 3 + k] / m[k] - 1) * l.k); r[i] /= mr; }
  return { c, r, n };
}
const A = Buffer.alloc(S * S * 16 * 3), B = Buffer.alloc(S * S * 16 * 3), avg = [];
for (let L = 0; L < 16; L++) { const l = LAYERS[L], t = l.gen ? generated(l.gen) : await sourced(l), o = L * S * S * 3; for (let i = 0; i < S * S; i++) { for (let k = 0; k < 3; k++) A[o + i * 3 + k] = Math.round(255 * Math.sqrt(clamp(t.c[i * 3 + k] / 2))); B[o + i * 3] = Math.round(127.5 + 127.5 * clamp(t.n[i * 2], -1, 1)); B[o + i * 3 + 1] = Math.round(127.5 + 127.5 * clamp(t.n[i * 2 + 1], -1, 1)); B[o + i * 3 + 2] = Math.round(255 * clamp(t.r[i] / 2)); } avg.push(l.id); }
fs.mkdirSync(OUT, { recursive: true }); const im = b => sharp(b, { raw: { width: S, height: S * 16, channels: 3 } });
await im(A).webp({ quality: 72, effort: 6 }).toFile(OUT + '/detail_c.webp'); await im(B).webp({ quality: 78, effort: 6, smartSubsample: true }).toFile(OUT + '/detail_n.webp');
console.log(avg.join(' '), fs.statSync(OUT + '/detail_c.webp').size, fs.statSync(OUT + '/detail_n.webp').size);
const CREDITS = LAYERS.filter(l => l.ph).map(l => ({ name: `Texture: ${l.ph}`, author: 'Poly Haven', license: 'CC0', url: `https://polyhaven.com/a/${l.ph}` })); fs.writeFileSync(OUT + '/CREDITS.json', JSON.stringify(CREDITS, null, 1) + '\n');
await sharp({ create: { width: 2048, height: 1024, channels: 3, background: '#000' } }).composite((await Promise.all(LAYERS.map(async (_, i) => ({ input: await im(A).extract({ left: 0, top: i * S, width: S, height: S }).resize(256, 256).png().toBuffer(), left: (i % 8) * 256, top: (i >> 3) * 512 }))).then(async a => [...a, ...(await Promise.all(LAYERS.map(async (_, i) => ({ input: await im(B).extract({ left: 0, top: i * S, width: S, height: S }).resize(256, 256).png().toBuffer(), left: (i % 8) * 256, top: (i >> 3) * 512 + 256 }))))]))).png().toFile(ROOT + '/tools/raw/props/preview.png');
