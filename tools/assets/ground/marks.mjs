#!/usr/bin/env node
// marks.webp   1024², tiles every 16 m: R cracks, G tar crack sealing, B oil drips and stains. Drawn, no source needed.
// foliage.webp 512x512 with alpha: top half 4x2 dead leaves, bottom half 4 oat seed heads (from the ambientCG sets).
import path from 'node:path'; import fs from 'node:fs'; import sharp from 'sharp'; import { OUT, RAW, blur, bytes, load, plane, clamp, toLin, toSrgb, mix } from './lib.mjs';
const S = 1024, n = S * S; let seed = 7; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, range = (a, b) => a + (b - a) * rnd();
async function draw(items) { // items: svg strings; repeated over the borders so the result tiles
  const g = items.join(''), use = []; for (const x of [-S, 0, S]) for (const y of [-S, 0, S]) use.push(`<g transform="translate(${x} ${y})">${g}</g>`);
  const { data, info } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><rect width="${S}" height="${S}"/>${use.join('')}</svg>`), { unlimited: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true }), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = data[i * info.channels] / 255; return o;
}
/** Wandering polyline with a preferred direction. */
function walk(x, y, a, len, step, wander, pull) { const p = [[x, y]]; let d = a; for (let l = 0; l < len; l += step) { d += range(-wander, wander) + Math.sin(a - d) * pull; x += Math.cos(d) * step; y += Math.sin(d) * step; p.push([x, y]); } return p; }
const line = (p, w, o) => `<polyline points="${p.map(q => q.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="#fff" stroke-opacity="${o.toFixed(2)}" stroke-width="${w.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"/>`;
const cracks = [], seals = [], oil = [];
for (let i = 0; i < 26; i++) { const a = rnd() < 0.7 ? (rnd() < 0.5 ? 0 : Math.PI / 2) + range(-0.35, 0.35) : range(0, 6.28), p = walk(range(0, S), range(0, S), a, range(90, 460), 5, 0.75, 0.32), w = range(0.7, 1.7), o = range(0.45, 1); cracks.push(line(p, w, o)); for (let b = 0; b < 4; b++) if (rnd() < 0.75) { const q = p[(rnd() * p.length) | 0], c = walk(q[0], q[1], a + range(0.6, 1.4) * (rnd() < 0.5 ? -1 : 1), range(20, 130), 4, 0.8, 0.25); cracks.push(line(c, w * 0.7, o * 0.8)); } }
// two patches of alligator cracking
for (let k = 0; k < 2; k++) { const cx = range(200, 800), cy = range(200, 800), pts = Array.from({ length: 60 }, () => { const r = Math.sqrt(rnd()) * 95, a = rnd() * 6.28; return [cx + Math.cos(a) * r * 1.5, cy + Math.sin(a) * r]; }); for (const p of pts) { const near = pts.filter(q => q !== p).sort((a, b) => Math.hypot(a[0] - p[0], a[1] - p[1]) - Math.hypot(b[0] - p[0], b[1] - p[1])).slice(0, 3); for (const q of near) { const m = [(p[0] + q[0]) / 2 + range(-4, 4), (p[1] + q[1]) / 2 + range(-4, 4)]; cracks.push(line([p, m, q], 1, 0.6)); } } }
for (let i = 0; i < 9; i++) { const a = (rnd() < 0.55 ? 0 : Math.PI / 2) + range(-0.2, 0.2); seals.push(line(walk(range(0, S), range(0, S), a, range(180, 620), 9, 0.6, 0.35), range(3.6, 6), range(0.75, 1))); }
for (let i = 0; i < 90; i++) { const x = range(0, S), y = range(0, S), r = rnd() < 0.8 ? range(1.5, 7) : range(10, 34); oil.push(`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * range(0.6, 1)}" transform="rotate(${range(0, 180)} ${x} ${y})" fill="#fff" fill-opacity="${range(0.25, 0.9) * (r > 9 ? 0.5 : 1)}"/>`); }
const c = await draw(cracks), g = await draw(seals), o = await draw(oil), rough = blur(Float32Array.from({ length: n }, () => rnd()), S, S, 2, 2, true), wob = v => clamp((v - 0.5) * 6 + 0.5);
const C = c.map((v, i) => clamp(v * mix(0.55, 1.15, wob(rough[i])))), O = blur(o, S, S, 2, 2, true).map((v, i) => clamp(v * mix(0.6, 1.2, wob(rough[i])))), G = g.map((v, i) => clamp((v - 0.35 + (wob(rough[i]) - 0.5) * 0.25) * 2));
await sharp(bytes([C, G, O], n), { raw: { width: S, height: S, channels: 3 } }).webp({ quality: 80, smartSubsample: true, effort: 6 }).toFile(path.join(OUT, 'marks.webp'));

// ── foliage atlas
const comp = [], cell = async (dir, box, w, h, left, top, grade) => {
  const f = k => path.join(RAW, dir, k + '.jpg'), cut = { left: box[0], top: box[1], width: box[2], height: box[3] }, col = await sharp(f('color')).removeAlpha().extract(cut).resize(w, h, { fit: 'fill' }).raw().toBuffer(), op = await sharp(f('opacity')).grayscale().extract(cut).resize(w, h, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true }), k = op.info.channels, out = Buffer.alloc(w * h * 4);
  let m = 0, c0 = 0; for (let i = 0; i < w * h; i++) if (op.data[i * k] > 200) { m += toLin(col[i * 3 + 1] / 255); c0++; } m /= c0 || 1; // recolour from luminance: every leaf here is dead or dry
  for (let i = 0; i < w * h; i++) { const l = Math.min(2.2, toLin(col[i * 3 + 1] / 255) / m) ** 0.8, on = op.data[i * k] > 40; for (let q = 0; q < 3; q++) out[i * 4 + q] = Math.round(toSrgb((on ? l : 1) * grade[q]) * 255); out[i * 4 + 3] = op.data[i * k]; }
  comp.push({ input: out, raw: { width: w, height: h, channels: 4 }, left, top });
};
const tones = [[0.3, 0.17, 0.08], [0.24, 0.15, 0.08], [0.34, 0.23, 0.12], [0.2, 0.11, 0.06], [0.27, 0.2, 0.11], [0.32, 0.18, 0.08], [0.22, 0.14, 0.09], [0.3, 0.22, 0.13]];
const A = await sharp(path.join(RAW, 'LeafSet016/opacity.jpg')).metadata(), q = A.width / 290; // boxes measured on a 290 px thumbnail
const L16 = [[6, 6, 74, 122], [98, 8, 78, 120], [190, 12, 90, 118], [6, 158, 88, 120], [104, 160, 80, 120], [192, 160, 74, 118]], L24 = [[8, 0, 82, 92], [104, 4, 82, 90]];
for (let i = 0; i < 6; i++) await cell('LeafSet016', L16[i].map(v => Math.round(v * q)), 128, 128, (i % 4) * 128, (i >> 2) * 128, tones[i]);
for (let i = 0; i < 2; i++) await cell('LeafSet024', L24[i].map(v => Math.round(v * q)), 128, 128, (i + 2) * 128, 128, tones[6 + i]);
const F = [[16, 36, 60, 250], [96, 20, 60, 266], [160, 28, 62, 258], [228, 18, 44, 268]]; for (let i = 0; i < 4; i++) await cell('Foliage002', F[i].map(v => Math.round(v * q)), 128, 256, i * 128, 256, [0.46, 0.34, 0.18]);
await sharp({ create: { width: 512, height: 512, channels: 4, background: { r: 120, g: 90, b: 60, alpha: 0 } } }).composite(comp).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(path.join(OUT, 'foliage.webp'));
for (const f of ['marks.webp', 'foliage.webp']) console.log(f, (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0), 'KB');
