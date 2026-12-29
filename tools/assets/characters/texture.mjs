/** Image helpers: UV rasteriser, island dilation, resampling. Images are { w, h, c, d } with 8-bit or float data. */
import sharp from 'sharp'; import { readTga } from './tga.mjs';
export async function load(file, w, h, c = 3) { const t = readTga(file); let s = sharp(t.data, { raw: { width: t.width, height: t.height, channels: t.channels } }); if (c === 3 && t.channels === 4) s = s.removeAlpha(); if (c === 4 && t.channels === 3) s = s.ensureAlpha(); const d = await s.resize(w, h, { kernel: 'lanczos3', fit: 'fill' }).raw().toBuffer(); return { w, h, c, d: new Uint8Array(d) }; }
/** Calls f(x, y, a, b, c, tri) for each texel a UV triangle covers (barycentric weights). */
export function raster(tris, uvOf, w, h, f) {
  for (let t = 0; t < tris.length; t += 3) {
    const [A, B, C] = [tris[t], tris[t + 1], tris[t + 2]].map(uvOf), ax = A[0] * w, ay = A[1] * h, bx = B[0] * w, by = B[1] * h, cx = C[0] * w, cy = C[1] * h, area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(area) < 1e-6) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - .5)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx) + .5)), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - .5)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy) + .5)), e = -.6 / Math.sqrt(Math.abs(area)) ;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + .5, py = y + .5, a = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area, b = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area, c = 1 - a - b; if (a >= e && b >= e && c >= e) f(x, y, a, b, c, t); }
  }
}
/** Spread covered texels outwards so mips and compression never see the empty background. */
export function dilate(img, cover, steps = 24) {
  const { w, h, c, d } = img; let edge = []; const cv = Uint8Array.from(cover); for (let i = 0; i < w * h; i++) if (cv[i]) edge.push(i); let sum = new Float64Array(c), n = 0; for (const i of edge) { for (let k = 0; k < c; k++) sum[k] += d[i * c + k]; n++; }
  for (let s = 0; s < steps && edge.length; s++) { const next = new Map(); for (const i of edge) { const x = i % w, y = (i / w) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (cv[j]) continue; let q = next.get(j); if (!q) next.set(j, (q = new Float64Array(c + 1))); for (let k = 0; k < c; k++) q[k] += d[i * c + k]; q[c]++; } } edge = []; for (const [j, q] of next) { for (let k = 0; k < c; k++) d[j * c + k] = q[k] / q[c]; cv[j] = 1; edge.push(j); } }
  for (let i = 0; i < w * h; i++) if (!cv[i]) for (let k = 0; k < c; k++) d[i * c + k] = sum[k] / Math.max(1, n); return img;
}
export function blur(src, w, h, r) { const t = new Float32Array(src.length), o = new Float32Array(src.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const X = x + k; if (X >= 0 && X < w) { s += src[y * w + X]; n++; } } t[y * w + x] = s / n; } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const Y = y + k; if (Y >= 0 && Y < h) { s += t[Y * w + x]; n++; } } o[y * w + x] = s / n; } return o; }
const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; export const LIN = Float32Array.from({ length: 256 }, (_, i) => lin(i));
const f = t => (t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
export function lab(r, g, b) { r = LIN[r]; g = LIN[g]; b = LIN[b]; const x = f((.4124 * r + .3576 * g + .1805 * b) / .9505), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
export function paste(dst, src, X, Y) { for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) for (let k = 0; k < dst.c; k++) dst.d[((y + Y) * dst.w + x + X) * dst.c + k] = src.d[(y * src.w + x) * src.c + k]; }
export const image = (w, h, c) => ({ w, h, c, d: new Uint8Array(w * h * c) });
export const toSharp = i => sharp(Buffer.from(i.d.buffer, i.d.byteOffset, i.d.byteLength), { raw: { width: i.w, height: i.h, channels: i.c } });
