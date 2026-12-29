import sharp from 'sharp'; import path from 'node:path';
export const ROOT = path.resolve(import.meta.dirname, '../../..'), RAW = path.join(ROOT, 'tools/raw/ground'), OUT = path.join(ROOT, 'public/assets/ground');
export const toLin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), toSrgb = c => (c <= 0 ? 0 : c <= 0.0031308 ? c * 12.92 : Math.min(1, 1.055 * c ** (1 / 2.4) - 0.055));
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Decodes to interleaved 0..1 floats. */
export async function load(file, size, channels = 3) { let s = sharp(file, { limitInputPixels: false }).removeAlpha(); if (size) s = s.resize(size, size, { fit: 'fill', kernel: 'lanczos3' }); if (channels === 1) s = s.grayscale(); const { data, info } = await s.raw().toBuffer({ resolveWithObject: true }), n = info.width * info.height, o = new Float32Array(n * channels); for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) o[i * channels + c] = data[i * info.channels + c] / 255; return { data: o, w: info.width, h: info.height }; }
/** Separable box blur, `wrap` for tiling images. Three passes come close to a gaussian. */
export function blur(src, w, h, r, passes = 3, wrap = false) {
  let a = Float32Array.from(src), b = new Float32Array(src.length); r = Math.max(1, Math.round(r)); const n = 2 * r + 1, at = (i, m) => (wrap ? ((i % m) + m) % m : i < 0 ? 0 : i >= m ? m - 1 : i);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) { let s = 0; for (let k = -r; k <= r; k++) s += a[y * w + at(k, w)]; for (let x = 0; x < w; x++) { b[y * w + x] = s / n; s += a[y * w + at(x + r + 1, w)] - a[y * w + at(x - r, w)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let k = -r; k <= r; k++) s += b[at(k, h) * w + x]; for (let y = 0; y < h; y++) { a[y * w + x] = s / n; s += b[at(y + r + 1, h) * w + x] - b[at(y - r, h) * w + x]; } }
  }
  return a;
}
export const plane = (img, c, k = 3) => { const n = img.w * img.h, o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = img.data[i * k + c]; return o; };
export const percentile = (a, p) => { const s = Float32Array.from(a).sort(); return s[Math.floor((s.length - 1) * p)]; };
export const bytes = (planes, n) => { const k = planes.length, o = Buffer.alloc(n * k); for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) o[i * k + c] = Math.round(clamp(planes[c][i]) * 255); return o; };
