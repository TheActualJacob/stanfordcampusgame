/** Detail arrays, the baked maps, and two generated tiling textures (noise and water waves). */
import * as THREE from 'three';
import { WORLD } from '../../../core/mapdata';
import type { Game } from '../../../core/types';
import { SLOTS } from './slots';

const DIR = 'assets/ground/';

/** A missing file must not take the ground down: it is reported once and replaced by a plain colour (0..255, as stored in the file). */
const warn = (path: string, e: unknown) => console.warn(`[ground] ${path} failed to load, using a plain colour:`, e instanceof Error ? e.message : e);
function plainBitmap(size: number, v: number): Promise<ImageBitmap> { const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d')!; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, 0, size, size); return createImageBitmap(c); }
function plainTexture(rgba: number[], srgb: boolean): THREE.Texture { const t = new THREE.DataTexture(new Uint8Array(rgba), 1, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; }

/** Uploads one WebP per slot into a texture array. Resolves when every layer and the mip chain are on the GPU. */
async function loadArray(g: Game, suffix: string, size: number, srgb: boolean, aniso: number): Promise<THREE.DataArrayTexture> {
  const t = new THREE.DataArrayTexture(null, size, size, SLOTS.length); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.generateMipmaps = true; t.source.dataReady = false; t.needsUpdate = true; t.name = `ground${suffix}`;
  const images = await Promise.all(SLOTS.map(async s => {
    const path = `${DIR}${s.id}${suffix}.webp`;
    try { const r = await fetch(g.assets.url(path)); if (!r.ok) throw new Error(`status ${r.status}`); return await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', resizeWidth: size, resizeHeight: size, resizeQuality: 'high' }); }
    catch (e) { warn(path, e); return plainBitmap(size, srgb ? 129 : 128); } // the stored mean, or a flat normal at half height
  }));
  g.renderer.initTexture(t); const at = new THREE.Vector3();
  images.forEach((image, i) => { const src = new THREE.Texture(image); src.flipY = false; t.generateMipmaps = i === images.length - 1; g.renderer.copyTextureToTexture(src, t, null, at.set(0, 0, i)); src.dispose(); image.close(); });
  return t;
}

const random = (seed: number) => { let s = seed; return () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; }; };
const tiling = (data: Uint8Array<ArrayBuffer>, n: number, aniso: number) => { const t = new THREE.DataTexture(data, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; };

/** Tiling noise, 256²: R and G broad fbm with different seeds, B finer fbm, A white. R, G and B have a flat histogram, so a threshold t covers the share t. */
function noiseTexture(): THREE.DataTexture {
  const N = 256, out = new Uint8Array(N * N * 4), rnd = random(1234567);
  const fbm = (first: number, octaves: number): Float32Array => {
    const o = new Float32Array(N * N); let amp = 1;
    for (let k = 0, f = first; k < octaves; k++, f *= 2, amp *= 0.55) {
      const lat = Float32Array.from({ length: f * f }, rnd), st = f / N;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x * st, v = y * st, i = u | 0, j = v | 0, a = u - i, b = v - j, sa = a * a * a * (a * (a * 6 - 15) + 10), sb = b * b * b * (b * (b * 6 - 15) + 10), i1 = (i + 1) % f, j1 = (j + 1) % f; o[y * N + x] += amp * ((lat[j * f + i] * (1 - sa) + lat[j * f + i1] * sa) * (1 - sb) + (lat[j1 * f + i] * (1 - sa) + lat[j1 * f + i1] * sa) * sb); }
    }
    const order = Uint32Array.from({ length: N * N }, (_, i) => i).sort((p, q) => o[p] - o[q]); order.forEach((p, r) => (o[p] = r / (N * N - 1))); return o;
  };
  const R = fbm(4, 5), G = fbm(4, 5), B = fbm(16, 4); for (let i = 0; i < N * N; i++) { out[i * 4] = R[i] * 255; out[i * 4 + 1] = G[i] * 255; out[i * 4 + 2] = B[i] * 255; out[i * 4 + 3] = rnd() * 255; }
  return tiling(out, N, 4);
}

/** Tiling wave normals: xz slope in RG, height in B, from a spread of small wind waves. */
function waveTexture(): THREE.DataTexture {
  const N = 256, out = new Uint8Array(N * N * 4), rnd = random(77), h = new Float32Array(N * N), sx = new Float32Array(N * N), sz = new Float32Array(N * N), T = Math.PI * 2;
  for (let k = 0; k < 42; k++) { const f = 2 + Math.floor(rnd() ** 1.6 * 22), a = (rnd() - 0.5) * 2.6, kx = Math.round(Math.cos(a) * f), kz = Math.round(Math.sin(a) * f), ph = rnd() * T, amp = 1 / (1 + Math.hypot(kx, kz)) ** 1.15; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const p = ((kx * x + kz * y) / N) * T + ph, i = y * N + x; h[i] += Math.sin(p) * amp; const c = Math.cos(p) * amp; sx[i] += c * kx; sz[i] += c * kz; } }
  let m = 0, s = 0; for (let i = 0; i < N * N; i++) { m = Math.max(m, Math.abs(h[i])); s = Math.max(s, Math.abs(sx[i]), Math.abs(sz[i])); }
  for (let i = 0; i < N * N; i++) { out[i * 4] = 127.5 + (sx[i] / s) * 127.5; out[i * 4 + 1] = 127.5 + (sz[i] / s) * 127.5; out[i * 4 + 2] = 127.5 + (h[i] / m) * 127.5; out[i * 4 + 3] = 255; }
  return tiling(out, N, 8);
}

/** Anisotropic filtering of colours and of normals. The road fills half the screen at a flat angle, so this is the dearest number of the whole ground: 8 instead of 4 costs about 2 ms at `high`. */
const ANISO = { low: [2, 1], medium: [2, 1], high: [4, 2], ultra: [8, 4] } as const;
export interface GroundTextures { albedo: THREE.DataArrayTexture; detail: THREE.DataArrayTexture; noise: THREE.Texture; waves: THREE.Texture; marks: THREE.Texture; aerial: THREE.Texture; splat: THREE.Texture; macro: THREE.Texture; foliage: THREE.Texture; height: THREE.DataTexture }
export async function loadTextures(g: Game): Promise<GroundTextures> {
  const q = g.settings.quality ?? 'high', size = q === 'low' || q === 'medium' ? 512 : 1024, [colour, fine] = ANISO[q].map(a => Math.min(g.assets.maxAniso, a));
  // straight to the GPU, first row at v = 0; the unpacked picture (64 MB for the aerial photo) is let go at once instead of staying in memory with the texture
  const load = async (p: string, plain: number[], o: { srgb?: boolean; repeat?: boolean; aniso: number; most?: number }) => {
    try {
      const r = await fetch(g.assets.url(p)); if (!r.ok) throw new Error(`status ${r.status}`); const file = await r.blob(), as = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } as const; let image = await createImageBitmap(file, as); if (o.most && image.width > o.most) { image.close(); image = await createImageBitmap(file, { ...as, resizeWidth: o.most, resizeHeight: o.most, resizeQuality: 'high' }); }
      const t = new THREE.Texture(image); t.flipY = false; if (o.srgb) t.colorSpace = THREE.SRGBColorSpace; if (o.repeat !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(g.assets.maxAniso, o.aniso); t.name = p; t.needsUpdate = true; g.renderer.initTexture(t); image.close(); return t;
    } catch (e) { warn(p, e); return plainTexture(plain, !!o.srgb); }
  };
  // the world maps are addressed by (x - x0, z - z0) / size, north at v = 0
  const world = (p: string, plain: number[], srgb: boolean, most?: number) => load(p, plain, { srgb, repeat: false, aniso: 4, most }), straw = [142, 127, 99, 255];
  const [albedo, detail, marks, aerial, splat, macro, foliage] = await Promise.all([loadArray(g, '_c', size, true, colour), loadArray(g, '_n', size, false, fine), load(DIR + 'marks.webp', [0, 0, 0, 255], { aniso: colour }), world('world/ground.webp', straw, true, size === 512 ? 2048 : undefined), world(DIR + 'splat.webp', [0, 0, 0, 255], false), world(DIR + 'macro.webp', straw, true), load(DIR + 'foliage.webp', [128, 100, 70, 0], { srgb: true, repeat: false, aniso: 2 })]);
  const height = new THREE.DataTexture(g.map.overGrid() as Float32Array<ArrayBuffer> /* the ground above underpasses */, WORLD.n, WORLD.n, THREE.RedFormat, THREE.FloatType); height.needsUpdate = true;
  return { albedo, detail, noise: noiseTexture(), waves: waveTexture(), marks, aerial, splat, macro, foliage, height };
}
