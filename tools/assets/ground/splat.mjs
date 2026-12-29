#!/usr/bin/env node
// Reads the aerial photo (public/world/ground.webp) and the map, writes two maps over the world square:
//   splat.webp  2048²  R irrigated green, G bare or trodden, B leaf litter under canopy; what is left is dry grass
//   macro.webp  1024²  local ground colour with roofs, roads, cars, trees and shadows removed and filled from their surroundings (albedo, sRGB)
// Re-run after a new bake of the world.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import sharp from 'sharp';
import { ROOT, OUT, blur, bytes, toLin, toSrgb, clamp, mix, smooth } from './lib.mjs'; import { WORLD } from '../../bake/geo.mjs';
const N = 2048, n = N * N, s = N / WORLD.size, j = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'public/world/map.bin'))));

const X = v => ((v / 100 - WORLD.x0) * s).toFixed(1), Z = v => ((v / 100 - WORLD.z0) * s).toFixed(1), d = r => { let o = ''; for (let i = 0; i < r.length; i += 2) o += (i ? 'L' : 'M') + X(r[i]) + ' ' + Z(r[i + 1]); return o; };
/** Map polygons and lines as 0..1 coverage. grow and widths in metres. */
async function mask(polys, lines = [], grow = 0) {
  const g = polys.map(r => `<path d="${r.map(d).join('')}Z" fill="#fff" fill-rule="evenodd"${grow ? ` stroke="#fff" stroke-width="${(grow * 2 * s).toFixed(2)}"` : ''}/>`).join('') + lines.map(l => `<path d="${d(l.pts)}" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="${(l.w * s).toFixed(2)}"/>`).join('');
  const { data, info } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}"><rect width="${N}" height="${N}"/>${g}</svg>`), { unlimited: true, limitInputPixels: false }).removeAlpha().raw().toBuffer({ resolveWithObject: true }), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = data[i * info.channels] / 255; return o;
}
const area = (...k) => j.areas.filter(a => k.includes(a.k)).map(a => a.r);
const built = await mask(j.buildings.map(b => b.r), [], 2.5), ways = await mask([], j.edges.map(e => ({ pts: e.pts, w: e.w + 2 }))), hard = await mask(area('parking', 'stall', 'plaza', 'pool', 'fountain', 'track', 'playground', 'pitch', 'stadium'), [], 1), wood = blur(await mask(area('wood')), N, N, 2), lawnArea = await mask(area('grass', 'park', 'cemetery')), scrub = blur(await mask(area('scrub')), N, N, 2);
/** Where sprinklers run, whatever the photo shows: it was taken in a dry month and at 1.25 m per pixel. World metres, [share added, ring].
 * The campus inside Campus Drive, then lawns that are green in reality: Old Union courtyard, the front of the Quad, Memorial Court, both sides of the museum. */
const WATERED = [
  [.42, [-760, -480, -470, -700, -115, -742, 230, -716, 480, -560, 640, -270, 800, -90, 880, 120, 840, 330, 640, 460, 420, 620, 200, 640, -60, 560, -250, 470, -560, 420, -860, 380, -1000, 0, -900, -300]],
  [.9, [-58, 236, -30, 246, 4, 256, -6, 292, -34, 288, -66, 278]], [.7, [-92, -182, 72, -140, 62, -118, -100, -160]], [.8, [-44, -116, 0, -106, -20, -36, -64, -48]], [.65, [586, -700, 600, -640, 700, -640, 745, -662, 640, -780, 600, -760]], [.7, [-76, -612, -52, -606, -34, -530, -60, -536]], [.7, [-70, -660, -42, -654, -54, -618, -80, -622]],
];
const zones = async (...k) => blur(await mask(area(...k)), N, N, 3), home = await zones('zone_residential'), trade = await zones('zone_retail', 'zone_commercial'), water = new Float32Array(n);
for (const [w, r] of WATERED) { const m = blur(await mask([[r.map(v => v * 100)]]), N, N, 1); for (let i = 0; i < n; i++) water[i] = Math.max(water[i], w * m[i]); }

const raw = await sharp(path.join(ROOT, 'public/world/ground.webp')).removeAlpha().resize(N, N, { kernel: 'cubic' }).raw().toBuffer();
const HAZE = [0.03, 0.043, 0.055], GAIN = [1.04, 1.02, 0.92]; // the photo is veiled and cool; this is also what the shader applies to it (materials/glsl/common.ts)
const rgb = [0, 1, 2].map(c => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = Math.max(0.004, (toLin(raw[i * 3 + c] / 255) - HAZE[c]) * GAIN[c]); return o; });
const lum = new Float32Array(n); for (let i = 0; i < n; i++) lum[i] = 0.2126 * rgb[0][i] + 0.7152 * rgb[1][i] + 0.0722 * rgb[2][i];

const shade = blur(lum.map(L => 1 - smooth(0.085, 0.14, L)), N, N, 1, 2); // crowns, their shadows and the fringe around them
const lawn = new Float32Array(n), bare = new Float32Array(n), leaf = new Float32Array(n), ok = new Float32Array(n);
for (let i = 0; i < n; i++) {
  const r = rgb[0][i], g = rgb[1][i], b = rgb[2][i], L = lum[i], gi = (g - r) / (g + r), paved = smooth(0.74, 0.9, b / r), open = 1 - Math.max(built[i], ways[i], hard[i]), dark = 1 - smooth(0.075, 0.125, L);
  lawn[i] = smooth(-0.035, 0.055, gi) * (1 - paved) * (1 - dark); leaf[i] = Math.max(dark * open, 0); bare[i] = (Math.max(paved * smooth(0.12, 0.2, L) * 0.7, smooth(0.27, 0.36, L) * smooth(-0.02, -0.08, gi) * 0.8)) * (1 - dark);
  ok[i] = open * (1 - smooth(0.06, 0.3, shade[i])) * (1 - paved) * (1 - smooth(0.34, 0.45, L));
}
/** Fills where weight is low from coarser and coarser averages. */
function fill(planes, w, floor = 0) {
  const lv = [{ p: planes.map(a => a.map((v, i) => v * w[i])), w: Float32Array.from(w), n: N }];
  while (lv.at(-1).n > 4) { const a = lv.at(-1), m = a.n / 2, W = new Float32Array(m * m), P = planes.map(() => new Float32Array(m * m)); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const k = y * m + x, q = [y * 2 * a.n + x * 2, y * 2 * a.n + x * 2 + 1, (y * 2 + 1) * a.n + x * 2, (y * 2 + 1) * a.n + x * 2 + 1]; for (const t of q) { W[k] += a.w[t]; P.forEach((o, c) => (o[k] += a.p[c][t])); } const u = W[k] > 1 ? 1 / W[k] : 1; W[k] *= u; P.forEach(o => (o[k] *= u)); } lv.push({ p: P, w: W, n: m }); }
  let up = lv.at(-1).p.map(o => o.map((v, i) => v / Math.max(1e-4, lv.at(-1).w[i])));
  for (let l = lv.length - 2; l >= 0; l--) { const a = lv[l], m = a.n, h = m / 2, o = planes.map(() => new Float32Array(m * m)); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const k = y * m + x, u = clamp((x - 0.5) / 2, 0, h - 1.001), v = clamp((y - 0.5) / 2, 0, h - 1.001), i = u | 0, q = v | 0, fa = u - i, fb = v - q, t = q * h + i; for (let c = 0; c < o.length; c++) { const e = (up[c][t] * (1 - fa) + up[c][t + 1] * fa) * (1 - fb) + (up[c][t + h] * (1 - fa) + up[c][t + h + 1] * fa) * fb; o[c][k] = a.p[c][k] + e * (1 - Math.min(1, a.w[k])); } } up = o; }
  return up;
}
const w = blur(ok, N, N, 1).map((v, i) => Math.min(v, ok[i])), [mr, mg, mb, gl, gb] = fill([...rgb, lawn, bare], w);

const crowns = blur(shade, N, N, 4, 2), R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
for (let i = 0; i < n; i++) {
  // under canopy and on masked pixels the class comes from the surroundings; woods always have a leaf floor
  const c = Math.max(leaf[i], wood[i] * (0.06 + 0.49 * smooth(0.05, 0.25, crowns[i]))); // mapped woods have glades: litter only where crowns are near
   B[i] = clamp(c); const wet = Math.max(water[i], home[i] * .1, trade[i] * .45) * (1 - wood[i] * .7); R[i] = clamp(mix(gl[i] + wet, 1, lawnArea[i] * .8)); G[i] = clamp(gb[i] * (1 - wet) * (1 - lawnArea[i] * .6) + scrub[i] * 0.18);
}
const splat = [blur(R, N, N, 1, 2), blur(G, N, N, 1, 2), blur(B, N, N, 1, 3)];
await sharp(bytes(splat, n), { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 74, effort: 6, smartSubsample: true }).toFile(path.join(OUT, 'splat.webp'));
// a little more colour, and dry ground pulled towards straw
for (let i = 0; i < n; i++) { const L = 0.2126 * mr[i] + 0.7152 * mg[i] + 0.0722 * mb[i], y = smooth(0.0, -0.09, (mg[i] - mr[i]) / (mg[i] + mr[i])), f = (v, t) => Math.max(0.01, (L + (v - L) * 1.3) * mix(1, t, y)); mr[i] = f(mr[i], 1.04); mg[i] = f(mg[i], 1.02); mb[i] = f(mb[i], 0.78); }
const M = [mr, mg, mb].map(p => blur(p, N, N, 2, 2).map(toSrgb)); await sharp(bytes(M, n), { raw: { width: N, height: N, channels: 3 } }).resize(1024, 1024, { kernel: 'cubic' }).webp({ quality: 82, effort: 6 }).toFile(path.join(OUT, 'macro.webp'));
for (const f of ['splat.webp', 'macro.webp']) console.log(f, (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0), 'KB');
