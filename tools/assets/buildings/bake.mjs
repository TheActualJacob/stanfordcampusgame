#!/usr/bin/env node
/**
 * Bakes the sources in tools/raw/buildings into public/assets/buildings. Run fetch.mjs first, then: node tools/assets/buildings/bake.mjs [names]
 *   <layer>_c.webp   1024² colour divided by its own average: 0.5 (linear) = "exactly the tint". Low frequencies are flattened so tiles do not repeat visibly.
 *   <layer>_n.webp   2048² greyscale, four 1024² panels: normal x | normal y (GL) / cavity (height + occlusion, .5 = average) | roughness (.5 = average).
 *                    Grey panels avoid the chroma subsampling that ruins normals in WebP.
 *   grunge.webp      same four-panel layout: water streaks | large blotches / speckle | moss and lichen. All tile.
 */
import sharp from 'sharp'; import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '../../..'), RAW = path.join(ROOT, 'tools/raw/buildings'), OUT = path.join(ROOT, 'public/assets/buildings'), N = 1024; fs.mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2), want = n => !only.length || only.includes(n);
const lin = c => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4), srgb = c => (c <= .0031308 ? c * 12.92 : 1.055 * Math.max(c, 0) ** (1 / 2.4) - .055), u8 = v => Math.max(0, Math.min(255, Math.round(v * 255))), clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
async function read(file, ch) { const { data, info } = await sharp(file).removeAlpha().resize(N, N, { kernel: 'lanczos3' }).toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }); return Array.from({ length: ch }, (_, k) => { const o = new Float32Array(N * N); for (let i = 0; i < N * N; i++) o[i] = data[i * info.channels + Math.min(k, info.channels - 1)] / 255; return o; }); }
/** Box blur ×3 with wrap-around. */
function blur(a, r) { let s = Float32Array.from(a); const t = new Float32Array(N * N), w = 2 * r + 1; for (let p = 0; p < 3; p++) { for (let y = 0; y < N; y++) { let q = 0; for (let k = -r; k <= r; k++) q += s[y * N + ((k + N) % N)]; for (let x = 0; x < N; x++) { t[y * N + x] = q / w; q += s[y * N + ((x + r + 1) % N)] - s[y * N + ((x - r + N) % N)]; } } for (let x = 0; x < N; x++) { let q = 0; for (let k = -r; k <= r; k++) q += t[((k + N) % N) * N + x]; for (let y = 0; y < N; y++) { s[y * N + x] = q / w; q += t[((y + r + 1) % N) * N + x] - t[((y - r + N) % N) * N + x]; } } } return s; }
const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
const normal01 = (a, gain = 1) => { const m = avg(a), sd = Math.sqrt(avg(a.map(v => (v - m) ** 2))) || 1; return a.map(v => clamp(.5 + ((v - m) / sd) * .17 * gain)); };
async function saveColour(name, rgb, q = 80) { const b = Buffer.alloc(N * N * 3); for (let i = 0; i < N * N; i++) for (let k = 0; k < 3; k++) b[i * 3 + k] = u8(srgb(clamp(rgb[k][i]))); await sharp(b, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: q, smartSubsample: true, effort: 6 }).toFile(path.join(OUT, name + '_c.webp')); }
async function savePanels(file, p, q = 82) { const M = N * 2, b = Buffer.alloc(M * M * 3); for (let k = 0; k < 4; k++) { const ox = (k & 1) * N, oy = (k >> 1) * N; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = ((y + oy) * M + x + ox) * 3; b[i] = b[i + 1] = b[i + 2] = u8(p[k][y * N + x]); } } await sharp(b, { raw: { width: M, height: M, channels: 3 } }).webp({ quality: q, effort: 6 }).toFile(path.join(OUT, file)); }

/** flat = how much of the low-frequency colour and brightness to remove; sat = how much of the source hue variation to keep. */
async function layer(name, src, { flat = .8, sat = .8, contrast = 1, nq = 66, bump = 1, mix = null } = {}) {
  if (!want(name)) return; const f = src(name), c = (await read(f.color, 3)).map(a => a.map(lin)), n = await read(f.normal, 2), ao = f.ao ? (await read(f.ao, 1))[0] : null, h = (await read(f.height, 1))[0], r = (await read(f.rough, 1))[0], m = c.map(avg);
  const lum = new Float32Array(N * N).map((_, i) => c[0][i] / m[0] * .3 + c[1][i] / m[1] * .5 + c[2][i] / m[2] * .2), out = c.map((a, k) => { const ratio = a.map(v => v / m[k]), low = blur(ratio, 70); return ratio.map((v, i) => { const l = Math.max(lum[i], .02), hue = v / l; return l / (1 + (low[i] - 1) * flat) * (1 + (hue - 1) * sat); }); });
  for (const o of out) { const k = avg(o); for (let i = 0; i < o.length; i++) o[i] = .5 * Math.max(0, 1 + (o[i] / k - 1) * contrast); }
  const hl = blur(h, 40); let cav = normal01(h.map((v, i) => (v - hl[i]) * 2 + (ao ? (ao[i] - .8) * .5 : 0)));
  if (mix) { // second relief: big chiselled facets under the fine grain
    const g = mix.src(name), gn = await read(g.normal, 2), gh = (await read(g.height, 1))[0], gl = blur(gh, 60), gc = normal01(gh.map((v, i) => v - gl[i])); for (let k = 0; k < 2; k++) { const s = blur(gn[k], mix.soft), a = avg(s); n[k] = n[k].map((v, i) => .5 + (v - .5) * mix.keep + (s[i] - a) * mix.gain); } cav = normal01(cav.map((v, i) => v * mix.keep + gc[i] * .8)); }
  const [mx, my] = n.map(avg);
  await saveColour(name, out); await savePanels(name + '_n.webp', [n[0].map(v => clamp(.5 + (v - mx) * bump)), n[1].map(v => clamp(.5 + (v - my) * bump)), cav, normal01(r)], nq); console.log(name, m.map(v => v.toFixed(3)).join(' '));
}
const ph = id => () => ({ color: `${RAW}/${id}/color.jpg`, normal: `${RAW}/${id}/normal.jpg`, rough: `${RAW}/${id}/rough.jpg`, height: `${RAW}/${id}/height.jpg`, ao: `${RAW}/${id}/ao.jpg` }), acg = (id, r) => () => { const p = `${RAW}/${id}/${id}_${r}_`; return { color: p + 'Color.jpg', normal: p + 'NormalGL.jpg', rough: p + 'Roughness.jpg', height: p + 'Displacement.jpg' }; };
await layer('rock', ph('sandstone_cracks'), { flat: .85, sat: .8, mix: { src: acg('Rock029', '1K-JPG'), keep: .5, gain: 1.1, soft: 1 } });
await layer('stucco', ph('painted_plaster_wall'), { flat: .8, sat: .5, contrast: 1.2 });
await layer('concrete', ph('concrete_wall_008'), { flat: .75, sat: .6 });
await layer('wood', ph('oak_veneer_01'), { flat: .8, sat: .8 });
await layer('gravel', ph('tarred_gravel'), { flat: .9, sat: .8, contrast: .8 });
await layer('marble', acg('Marble012', '1K-JPG'), { flat: .3, sat: .7 });

if (want('grunge')) {
  const H = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695040); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const noise = (x, y, p, s) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), g = (q, w) => H(((q % p) + p) % p, ((w % p) + p) % p, s); return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; };
  const fbm = (x, y, f, o, s) => { let t = 0, a = .5, w = 0; for (let k = 0; k < o; k++) { t += noise(x * f, y * f, f, s + k) * a; w += a; a *= .5; f *= 2; } return t / w; };
  const map = fn => { const o = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) o[y * N + x] = fn(x / N, y / N, x, y); return o; };
  // streaks: photographed leaks, made to tile sideways by cross-fading, kept fading downwards; top of the image = where the water starts
  const load = async id => { const { data } = await sharp(`${RAW}/${id}/${id}_1K-PNG_Opacity.png`).extractChannel(0).resize(N, N).raw().toBuffer({ resolveWithObject: true }); return Float32Array.from(data, v => v / 255); };
  const A = await load('Leaking001'), B = await load('Leaking004'), at = (a, x, y) => a[y * N + Math.max(0, Math.min(N - 1, Math.round(x)))];
  const streak = map((u, v, x, y) => { const q = 60, L = N - 2 * q, p = x % (N / 2), side = x < N / 2 ? A : B, other = x < N / 2 ? B : A, e = 90, sx = q + (p / (N / 2)) * (L - e); const t = clamp(p / e), prev = at(other, q + (L - e) + p, y); return clamp(at(side, sx, y) * t + prev * (1 - t)); });
  const blotch = map((u, v) => { const w = fbm(u, v, 4, 5, 11); return fbm(u + w * .12, v + w * .12, 3, 6, 23); });
  const speck = map((u, v) => { const a = fbm(u, v, 24, 4, 41), b = fbm(u, v, 96, 3, 57); return a * .6 + b * .4; });
  const moss = map((u, v) => { const a = fbm(u, v, 6, 5, 71), b = fbm(u, v, 48, 4, 83); return clamp((a * .65 + b * .35 - .5) * 3.2 + .5); });
  await savePanels('grunge.webp', [streak, normal01(blotch, 1.15), normal01(speck), moss], 78); console.log('grunge');
}
fs.writeFileSync(path.join(OUT, 'CREDITS.json'), JSON.stringify([
  ['Sandstone Cracks', 'Rob Tuytel', 'https://polyhaven.com/a/sandstone_cracks'], ['Painted Plaster Wall', 'Amal Kumar', 'https://polyhaven.com/a/painted_plaster_wall'], ['Concrete Wall 008', 'Dario Barresi, Charlotte Baglioni', 'https://polyhaven.com/a/concrete_wall_008'], ['Oak Veneer 01', 'Jenelle van Heerden', 'https://polyhaven.com/a/oak_veneer_01'], ['Tarred Gravel', 'Dimitrios Savva', 'https://polyhaven.com/a/tarred_gravel'],
  ['Rock 029', 'ambientCG (Lennart Demes)', 'https://ambientcg.com/a/Rock029'], ['Marble 012', 'ambientCG (Lennart Demes)', 'https://ambientcg.com/a/Marble012'], ['Leaking 001', 'ambientCG (Lennart Demes)', 'https://ambientcg.com/a/Leaking001'], ['Leaking 004', 'ambientCG (Lennart Demes)', 'https://ambientcg.com/a/Leaking004']].map(([name, author, url]) => ({ name, author, license: 'CC0 1.0', url })), null, 1) + '\n');
for (const f of fs.readdirSync(OUT)) console.log(f, (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0) + ' KB');
