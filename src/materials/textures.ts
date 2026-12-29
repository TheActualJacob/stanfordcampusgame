/** Texture arrays and uniforms shared by every architectural material. One set for the whole game, created on first use. Sources and layout: tools/assets/buildings/bake.mjs. */
import * as THREE from 'three';
import type { Game } from '../core/types';
import { WORLD } from '../core/mapdata'; import { squeezed, stack } from '../core/squeeze'; import { sendAwayPixels } from '../core/free';

/** Layer order of both arrays. */
export const LAYERS = ['rock', 'stucco', 'concrete', 'wood', 'gravel', 'marble'] as const;
export interface SharedUniforms { [k: string]: { value: any } }
const DIR = 'assets/buildings/', PANEL = 1024;
let shared: SharedUniforms | null = null, ready: Promise<void> = Promise.resolve();

const filter = <T extends THREE.Texture>(t: T, aniso: number, srgb = false, mips = true): T => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mips; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
/** Terrain heights as a texture: lets any material find its height above the ground from the world position. */
function terrain(g: Game): THREE.DataTexture { const H = g.map?.overGrid(), n = H ? WORLD.n : 1, d = new Uint16Array(n * n); if (H) for (let i = 0; i < d.length; i++) d[i] = THREE.DataUtils.toHalfFloat(H[i] - 32); const t = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return sendAwayPixels(t); }

export function sharedUniforms(g: Game): SharedUniforms {
  if (shared) return shared; const n = LAYERS.length, aniso = Math.min(8, g.assets?.maxAniso ?? 4), px = (v: number[]) => new Uint8Array(Array.from({ length: n }, () => v).flat());
  const colour = filter(new THREE.DataArrayTexture(px([188, 188, 188, 255]), 1, 1, n), aniso, true), detail = filter(new THREE.DataArrayTexture(px([128, 128, 128, 128]), 1, 1, n), aniso), grunge = filter(new THREE.DataTexture(new Uint8Array([0, 128, 128, 128]), 1, 1), aniso), rooms = filter(new THREE.DataTexture(new Uint8Array([90, 86, 80, 255]), 1, 1), 1, true), people = filter(new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1), 1, true);
  shared = { uFrC: { value: colour }, uFrN: { value: detail }, uFrG: { value: grunge }, uFrRm: { value: rooms }, uFrSp: { value: people }, uFrT: { value: terrain(g) }, uFrTb: { value: new THREE.Vector4(WORLD.x0 - WORLD.cell / 2, WORLD.z0 - WORLD.cell / 2, 1 / (WORLD.cell * WORLD.n), 32) }, uFrSun: { value: g.env.sunDir }, uNight: g.env.uniforms.uNight, uWet: g.env.uniforms.uWet, uTime: g.env.uniforms.uTime };
  if (typeof document !== 'undefined') ready = load(g, shared, aniso).catch(e => console.error('[materials]', e)); return shared;
}
/** Resolves when the real textures are in place. */
export const texturesReady = () => ready;

/**
 * Every file on its own: one that fails leaves its layer plain (mid grey = the tint alone) and the rest still arrive. Packed by src/core/squeeze.ts. The grain (four numbers
 * per pixel that have nothing to do with each other) loses the most by that, so `high` and `ultra` keep it as it is.
 */
async function load(g: Game, u: SharedUniforms, aniso: number) {
  const q = g.settings?.quality, n = q === 'low' ? PANEL / 2 : PANEL, exact = q === 'high' || q === 'ultra', url = (f: string) => g.assets.url(`${DIR}${f}.webp`), R = g.renderer, swap = (k: string, t: THREE.Texture) => { const old = u[k].value as THREE.Texture; u[k].value = t; old.dispose(); };
  const bad = (f: string, e: unknown) => console.warn(`[materials] ${f} is missing, using a plain colour`, e), one = async (k: string, f: string, look: Parameters<typeof squeezed>[2], shape: 'flip' | 'panels-down') => { try { swap(k, await squeezed(R, url(f), look, shape, n * 2)); } catch (e) { bad(f, e); } };
  await Promise.all([
    stack(R, n, LAYERS.map(l => url(`${l}_c`)), { srgb: true, aniso, opaque: true, name: 'materials.colour' }, [188, 188, 188, 255], 'flip', bad).then(t => swap('uFrC', t)), stack(R, n, LAYERS.map(l => url(`${l}_n`)), { aniso, raw: exact, name: 'materials.detail' }, [128, 128, 128, 128], 'panels', bad).then(t => swap('uFrN', t)),
    one('uFrG', 'grunge', { aniso, raw: exact }, 'panels-down'), one('uFrRm', 'rooms', { srgb: true, opaque: true }, 'flip'), one('uFrSp', 'people', { srgb: true }, 'flip'),
  ]);
}
