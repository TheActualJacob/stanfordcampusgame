/**
 * Shared architectural PBR materials (owner: buildings visual agent). Landmarks and props use these so stone and tile match everywhere.
 *
 *   material(g, 'sandstone_ashlar', { tint, seed, doubleSide, vertexColors, scale, weather })
 *
 * UVs are in metres: walls u along the wall, v up; roofs u along the eave, v up the slope. Without UVs a flat world mapping is used.
 * `tint` multiplies the base colour. Materials are cached: do not mutate the returned object. `clone()` loses the shader, ask for another variant instead.
 * Rain, dirt near the ground and night-lit windows work by themselves (world position, g.env uniforms). Patterns are computed, so nothing tiles.
 */
import * as THREE from 'three';
import type { Game } from '../core/types';
import { applySurface, type Surface } from './patch';
import { FINISHES, MASONRY, METALS, ROOFS, TIMBER } from './glsl';
import { ROOMS } from './rooms';
export { texturesReady } from './textures';

export type MaterialName = 'sandstone_ashlar' | 'sandstone_rough' | 'sandstone_trim' | 'stucco' | 'brick_red' | 'concrete' | 'concrete_smooth' | 'roof_tile' | 'roof_flat' | 'wood_dark' | 'wood_door' | 'wood_light' | 'metal_dark' | 'metal_painted' | 'metal_brushed' | 'copper_green' | 'bronze' | 'gold_mosaic' | 'marble' | 'terrazzo' | 'paver_brick' | 'paver_stone' | 'glass_window' | 'glass_clear' | 'glass_stained' | 'plaster_white' | 'asphalt_shingle' | 'fabric';
export interface MaterialOptions { /** Multiplies the base colour (sRGB hex). */ tint?: number; doubleSide?: boolean; /** Changes block layout, stains and tones. */ seed?: number; /** Use the geometry's colour attribute (linear) as an extra tint. */ vertexColors?: boolean; /** UV multiplier, for geometry whose UVs are not in metres. */ scale?: number; /** Dirt and streaks, 0 none (interiors) … 1 normal … 1.5 neglected. */ weather?: number }

interface Def { color: number; rough: number; metal: number; blocks: string; code: string; weather?: number; porous?: number; parallax?: boolean }
const D = 'mtUv, mtDx, mtDy, mtFw, mtSeed', def = (color: number, blocks: string, code: string, o: Partial<Def> = {}): Def => ({ color, rough: .9, metal: 0, blocks, code, ...o });
const metal = (color: number, rough: number, m: number, brush: number, o: Partial<Def> = {}) => def(color, METALS, `mtS = fr_metal(${D}, ${brush.toFixed(1)}); mtS.r += roughness;`, { rough, metal: m, porous: .2, weather: .35, ...o });
const DEFS: Record<MaterialName, Def> = {
  sandstone_ashlar: def(0xc2ab87, MASONRY, `mtS = fr_ashlar(${D}, vec2(.62, .30), .8);`, { weather: 1 }),
  sandstone_rough: def(0xb7a07b, MASONRY, `mtS = fr_ashlar(${D}, vec2(.88, .44), 1.35);`, { weather: 1 }),
  sandstone_trim: def(0xcbb795, FINISHES, `mtS = fr_dressed(${D}, .5);`, { weather: .8 }),
  stucco: def(0xd9c9a6, MASONRY, `mtS = fr_stucco(${D}, 1.);`, { weather: 1 }),
  plaster_white: def(0xdfd9cc, MASONRY, `mtS = fr_stucco(${D}, .6);`, { weather: .7 }),
  brick_red: def(0x966656, MASONRY, `mtS = fr_brick(${D}, vec2(.2125, .0765));`, { weather: .9 }),
  concrete: def(0xa8a398, MASONRY, `mtS = fr_concrete(${D}, vec2(0.));`, { weather: 1 }),
  concrete_smooth: def(0xb7b2a7, MASONRY, `mtS = fr_concrete(${D}, vec2(2.4, 1.2)); mtS.r -= .12; mtS.n *= .5;`, { weather: .8 }),
  roof_tile: def(0xa06850, ROOFS, `mtS = fr_tile(${D}, mtVt, mtLt, 14, mtShade);`, { parallax: true }),
  roof_flat: def(0x9b978d, ROOFS, `mtS = fr_roofing(${D});`),
  asphalt_shingle: def(0x6a645b, ROOFS, `mtS = fr_shingle(${D});`),
  wood_dark: def(0x5a3d2a, TIMBER, `mtS = fr_wood(${D}, .16, 0.);`, { weather: .4, porous: .7 }),
  wood_door: def(0x6a4228, TIMBER, `mtS = fr_wood(${D}, 9., 0.); mtS.r -= .14;`, { weather: .35, porous: .5 }),
  wood_light: def(0xa8845a, TIMBER, `mtS = fr_wood(${D}, .16, 0.);`, { weather: .4, porous: .7 }),
  metal_dark: metal(0x34363a, .5, .6, 0), metal_painted: metal(0x4a4f52, .48, 0, 0), metal_brushed: metal(0xb4b6b8, .34, 1, 1), bronze: metal(0x6b4d30, .46, .9, 0, { weather: .6 }),
  copper_green: def(0x7fa694, FINISHES, `mtS = fr_patina(${D}); mtS.r += .72;`, { rough: .72, metal: .1, porous: .3 }),
  gold_mosaic: def(0xd2a24a, FINISHES, `mtS = fr_mosaic(${D}, .014); mtMetal = .75;`, { rough: .3, metal: .75, porous: 0 }),
  marble: def(0xe2ddd2, FINISHES, `mtS = fr_marble(${D});`, { porous: .2, weather: .25 }),
  terrazzo: def(0xbcb4a6, FINISHES, `mtS = fr_terrazzo(${D});`, { porous: .2 }),
  paver_brick: def(0x94685a, FINISHES, `mtS = fr_paver(${D}, vec2(.205, .102), .5, 0.);`),
  paver_stone: def(0xb3a68f, FINISHES, `mtS = fr_paver(${D}, vec2(.92, .61), .5, 2.);`),
  fabric: def(0x7a2a24, METALS, `mtS = fr_fabric(${D}, 0.);`),
  // rooms 3.4 m wide and 3.9 m high, found from the world position, so any window geometry works
  glass_window: def(0xffffff, ROOMS, `{ vec3 T = normalize(vec3(mtWn.z, 0., -mtWn.x) + 1e-5), V = normalize(cameraPosition - mtWp); vec2 G = vec2(3.4, 3.9), w = vec2(dot(mtWp, T), mtH), q = w / G; ivec2 i = ivec2(floor(q)); vec3 vt = vec3(dot(V, T), V.y, dot(V, mtWn)), lt = vec3(dot(uFrSun, T), uFrSun.y, dot(uFrSun, mtWn)); float k = floor(fr_h1(i, 3. + mtSeed) * 255.);
    mtS.n = fr_pane(w, ivec2(floor(w / vec2(.85, 1.2))), mtSeed, 1.); FrR r = fr_room((q - vec2(i)) * G, G, vec3(1.9, .7, 3.3), i, k, 1., 3, 17. + mtSeed, vt, lt, mtFw); mtOver = vec4(r.c * vec3(.86, .92, .89), 1.); mtShade = r.sun; mtGloss = 1.; mtEmit = r.e; mtS.r = .05; mtF0 = .10; mtPorous = 0.;
    vec3 N = normalize(mtWn + T * mtS.n.x + vec3(0., mtS.n.y, 0.)); mtMirror = fr_skyline(mtWp, reflect(-V, N), mtH); }`, { rough: .06, porous: 0 }),
  glass_clear: def(0xffffff, METALS, `mtS.r = .04; mtF0 = .06; mtPorous = 0.;`, { rough: .04, porous: 0 }),
  glass_stained: def(0x8a7aa0, FINISHES, `{ vec2 q = mtUv / .13; q.x += .5 * mod(floor(q.y), 2.); vec2 i = floor(q), f = q - i, e = min(f, 1. - f) * .13; vec3 h = fr_h3(ivec2(i), 3.); float lead = fr_line(min(e.x, e.y), .005, mtFw); vec3 t = h.x < .25 ? vec3(.10, .22, .62) : h.x < .45 ? vec3(.62, .09, .07) : h.x < .65 ? vec3(.85, .55, .12) : h.x < .8 ? vec3(.10, .40, .20) : vec3(.75, .68, .5); t *= .6 + .7 * h.y; mtS.c = mix(t, vec3(.06), lead); mtS.n = (h.yz - .5) * .08; mtS.r = mix(.16, .6, lead); mtF0 = .07; mtEmit = t * (1. - lead) * uNight * .9; }`, { rough: .16, porous: 0 }),
};
const cache = new Map<string, THREE.MeshStandardMaterial>();
export function material(g: Game, name: MaterialName, o: MaterialOptions = {}): THREE.MeshStandardMaterial {
  const k = [name, o.tint ?? '', +!!o.doubleSide, o.seed ?? 0, +!!o.vertexColors, o.scale ?? 1, o.weather ?? ''].join('|'); let m = cache.get(k); if (m) return m;
  const d = DEFS[name], clear = name === 'glass_clear', scale = o.scale && o.scale !== 1 ? `mtUv *= ${o.scale.toFixed(4)}; mtDx *= ${o.scale.toFixed(4)}; mtDy *= ${o.scale.toFixed(4)}; mtFw *= ${o.scale.toFixed(4)};\n` : '';
  m = new THREE.MeshStandardMaterial({ color: d.color, roughness: d.rough, metalness: d.metal, side: o.doubleSide ? THREE.DoubleSide : THREE.FrontSide, vertexColors: !!o.vertexColors, transparent: clear, opacity: clear ? .2 : 1 });
  if (o.tint !== undefined) m.color.multiply(new THREE.Color(o.tint)); m.name = name;
  const s: Surface = { id: `lib:${name}:${o.scale ?? 1}`, blocks: d.blocks, code: scale + d.code };
  applySurface(g, m, s, { seed: `${(o.seed ?? 0).toFixed(1)}`, weather: (d.weather ?? 0) * (o.weather ?? 1), porous: d.porous ?? 1, parallax: d.parallax && g.settings?.quality !== 'low' }); cache.set(k, m); return m;
}
