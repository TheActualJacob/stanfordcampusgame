/** Texture arrays and uniforms shared by every architectural material. One set for the whole game, created on first use. Sources and layout: tools/assets/buildings/bake.mjs. */
import * as THREE from 'three';
import type { Game } from '../core/types';
import { WORLD } from '../core/mapdata';

/** Layer order of both arrays. */
export const LAYERS = ['rock', 'stucco', 'concrete', 'wood', 'gravel', 'marble'] as const;
export interface SharedUniforms { [k: string]: { value: any } }
const DIR = 'assets/buildings/', PANEL = 1024;
let shared: SharedUniforms | null = null, ready: Promise<void> = Promise.resolve();

const filter = <T extends THREE.Texture>(t: T, aniso: number, srgb = false, mips = true): T => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mips; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
/** Swaps the placeholder pixels of a texture for the real ones. The GL texture has fixed-size storage, so it is released first. */
function swap(t: THREE.DataTexture | THREE.DataArrayTexture, data: Uint8Array, size: number, depth?: number) { t.dispose(); (t as any).image = depth ? { data, width: size, height: size, depth } : { data, width: size, height: size }; t.needsUpdate = true; }
async function pixels(url: string, size: number, flip = false): Promise<Uint8ClampedArray> {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url} ${r.status}`); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: size, height: size }) : new OffscreenCanvas(size, size), x = (c as HTMLCanvasElement).getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; if (flip) { x.translate(0, size); x.scale(1, -1); } x.drawImage(b, 0, 0, size, size); b.close(); return x.getImageData(0, 0, size, size).data;
}
/** Four grey panels in a square → RGBA. flip puts the bottom row first, so v points up in the photograph. */
function unpack(d: Uint8ClampedArray, n: number, out: Uint8Array, at: number, flip = false) { const M = n * 2; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = at + ((flip ? n - 1 - y : y) * n + x) * 4, a = (y * M + x) * 4; out[o] = d[a]; out[o + 1] = d[a + n * 4]; out[o + 2] = d[a + n * M * 4]; out[o + 3] = d[a + n * M * 4 + n * 4]; } }

/** Terrain heights as a texture: lets any material find its height above the ground from the world position. */
function terrain(g: Game): THREE.DataTexture { const H = g.map?.overGrid(), n = H ? WORLD.n : 1, d = new Uint16Array(n * n); if (H) for (let i = 0; i < d.length; i++) d[i] = THREE.DataUtils.toHalfFloat(H[i] - 32); const t = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }

export function sharedUniforms(g: Game): SharedUniforms {
  if (shared) return shared; const n = LAYERS.length, aniso = Math.min(8, g.assets?.maxAniso ?? 4), px = (v: number[]) => new Uint8Array(Array.from({ length: n }, () => v).flat());
  const colour = filter(new THREE.DataArrayTexture(px([188, 188, 188, 255]), 1, 1, n), aniso, true), detail = filter(new THREE.DataArrayTexture(px([128, 128, 128, 128]), 1, 1, n), aniso), grunge = filter(new THREE.DataTexture(new Uint8Array([0, 128, 128, 128]), 1, 1), aniso), rooms = filter(new THREE.DataTexture(new Uint8Array([90, 86, 80, 255]), 1, 1), 1, true), people = filter(new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1), 1, true);
  shared = { uFrC: { value: colour }, uFrN: { value: detail }, uFrG: { value: grunge }, uFrRm: { value: rooms }, uFrSp: { value: people }, uFrT: { value: terrain(g) }, uFrTb: { value: new THREE.Vector4(WORLD.x0 - WORLD.cell / 2, WORLD.z0 - WORLD.cell / 2, 1 / (WORLD.cell * WORLD.n), 32) }, uFrSun: { value: g.env.sunDir }, uNight: g.env.uniforms.uNight, uWet: g.env.uniforms.uWet, uTime: g.env.uniforms.uTime };
  if (typeof document !== 'undefined') ready = load(g, colour, detail, grunge, rooms, people).catch(e => console.error('[materials]', e)); return shared;
}
/** Resolves when the real textures are in place. */
export const texturesReady = () => ready;

/** Every file on its own: one that fails leaves its layer plain (mid grey = the tint alone) and the rest still arrive. */
async function load(g: Game, colour: THREE.DataArrayTexture, detail: THREE.DataArrayTexture, grunge: THREE.DataTexture, rooms: THREE.DataTexture, people: THREE.DataTexture) {
  const low = g.settings?.quality === 'low', n = low ? PANEL / 2 : PANEL, L = LAYERS.length, B = n * n * 4, c = new Uint8Array(B * L).fill(188), d = new Uint8Array(B * L).fill(128); for (let i = 3; i < c.length; i += 4) c[i] = 255;
  const get = async (f: string, size: number, use: (p: Uint8ClampedArray) => void, flip = true) => { try { use(await pixels(g.assets.url(`${DIR}${f}.webp`), size, flip)); } catch (e) { console.warn(`[materials] ${f} is missing, using a plain colour`, e); } };
  await Promise.all([...LAYERS.flatMap((name, i) => [get(`${name}_c`, n, p => c.set(p, i * B)), get(`${name}_n`, n * 2, p => unpack(p, n, d, i * B, true))]), get('grunge', n * 2, p => { const o = new Uint8Array(B); unpack(p, n, o, 0); swap(grunge, o, n); }, false), get('rooms', n * 2, p => swap(rooms, new Uint8Array(p.buffer), n * 2)), get('people', n * 2, p => swap(people, new Uint8Array(p.buffer), n * 2))]);
  swap(colour, c, n, L); swap(detail, d, n, L);
}
