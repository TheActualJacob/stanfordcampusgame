/**
 * Looks of the ground. One MeshStandardMaterial per slot, all built by `surface()`: a GLSL body decides albedo, normal, roughness and occlusion in world space, three does the lighting.
 * Textures, wear and joints come from textures.ts, slots.ts and fields.ts; the bodies are in glsl/.
 */
import * as THREE from 'three';
import { WORLD } from '../../../core/mapdata';
import type { Game } from '../../../core/types';
import { LAYERS, type Layer } from '../gen/layers';
import type { Net } from '../gen/net';
import { Fields } from './fields';
import { COMMON_GLSL, WAYS_GLSL } from './glsl/common';
import { HEIGHT_GLSL } from './glsl/height';
import { CURB, KERB_GLSL } from './glsl/kerb';
import * as body from './glsl/surfaces';
import { WATER } from './glsl/water';
import { lean } from './lean';
import { loadTextures, type GroundTextures } from './textures';

export type GroundMaterials = Record<Layer, THREE.Material>;
type Uniforms = Record<string, { value: unknown }>;

export interface GroundLooks { materials: GroundMaterials; /** every dry surface of the chunks and the sheet beyond the detailed ones, see merge.ts */ distant: THREE.Material; fields: Fields; textures: GroundTextures; uniforms: Uniforms; update(): void; dispose(): void }

interface Options { glsl: string; /** extra samplers and helpers */ pars?: string; /** ground colour from the macro map, per vertex */ macro?: boolean; params?: THREE.MeshStandardMaterialParameters }

/** The samplers a body needs beyond the common ones; undeclared samplers cost no texture unit. */
const LAND = `uniform sampler2D gSplat; uniform sampler2D gAerial;\n${body.LAND_GLSL}`, TERRAIN_PARS = `varying vec3 vGMac; ${LAND}`, DISTANT_PARS = `uniform sampler2D gMacro; ${LAND}\n${LAYERS.map((l, i) => `#define L_${l} ${i}`).join('\n')}\n`;
/** Out to how many metres surfaces have normal maps, and how many texture copies hide the tiling. */
const DETAIL = { low: [0, 1], medium: [13, 2], high: [20, 2], ultra: [40, 2] } as const;

/** Surfaces without any gloss while they are dry. */
const DULL = new Set<string>(['terrain', 'lawn', 'turf', 'soil', 'sand', 'gravel', 'distant']);

/** Share of the sky a vertex sees, baked for places under a lid: in the alpha of the vertex colour, except where that holds something else. */
const SKY: Partial<Record<Layer | 'distant', string>> = { curb: 'vColor.b', water: '1.', distant: '1.' };

/** Underpasses are lit by lamps every few metres, but only the nearest four are real lights: this is what all of them together add under the lid. */
const LAMPLIT = '\n reflectedLight.indirectDiffuse += (1. - smoothstep(.36, .52, vColor.a)) * RECIPROCAL_PI * diffuseColor.rgb * vec3(1., .86, .62) * .24;';

function surface(layer: Layer | 'distant', [fine, taps]: readonly [number, number], uniforms: Uniforms, o: Options): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, vertexColors: true, ...o.params }); m.name = `ground:${layer}`; m.defines = { ...m.defines, G_TAPS: taps, G_FINE: Math.max(fine, 0.001).toFixed(3) };
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vG; varying vec3 vGN; varying vec2 vGUv; varying float vGUp; varying vec4 vGA; uniform sampler2D gNoise; uniform highp sampler2D gHeight;${o.macro ? ' varying vec3 vGMac; uniform sampler2D gMacro;' : ''}\n${HEIGHT_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vec4 gw = modelMatrix * vec4(position, 1.); vG = gw.xyz; vGN = normal; vGUv = uv; vGUp = gw.y - gGroundY(gw.xz); vGA = vec4(textureLod(gNoise, vG.xz / 173., 2.).rgb, textureLod(gNoise, vG.xz / 67., 4.).g);${o.macro ? ` vGMac = textureLod(gMacro, (vG.xz - vec2(${WORLD.x0.toFixed(1)}, ${WORLD.z0.toFixed(1)})) / ${WORLD.size.toFixed(1)}, 0.).rgb;` : ''}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON_GLSL}\n${o.pars ?? ''}\n vec3 gN = vec3(0., 1., 0.); float gRough = 1., gAO = 1., gSky = 1., gMetal = 0.;`)
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', /* glsl */`{
        gBegin(); ${SKY[layer] ? '' : 'gLid = smoothstep(.5, .55, vColor.a);'} float wall = step(vGN.y, .5) * step(-.5, vGN.y), ao = 1., alpha = 1., spec = 1., metal = 0., soft = 0.; vec3 bump = vec3(0.);
        ${o.glsl}
        diffuseColor.rgb = clamp(m.c, vec3(.004), vec3(.85)); diffuseColor.a = alpha; gRough = clamp(m.r, .03, 1.); gAO = ao; gSky = ${SKY[layer] ?? 'vColor.a'}; gMetal = metal;
        gN = normalize(mix(normalize(vGN), vec3(0., 1., 0.), soft)); gN = normalize(gN + vec3(m.n.x, 0., m.n.y) * step(.5, gN.y) * smoothstep(400., 60., gDist) + bump); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * gN);')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectDiffuse *= gAO * gSky; reflectedLight.indirectSpecular *= gAO * gSky; reflectedLight.directDiffuse *= mix(1., gAO, .4);' + (SKY[layer] ? '' : LAMPLIT));
    if (layer !== 'water') lean(shader, { matte: DULL.has(layer) ? 'rough' : 'never' });
  };
  m.customProgramCacheKey = () => `ground:${layer}:${taps}:${fine}`;
  return m;
}

export async function createLooks(g: Game, net: Net): Promise<GroundLooks> {
  const t = await loadTextures(g), fields = new Fields(g, net, t.height, t.splat), env = g.env.uniforms as Uniforms, detail = DETAIL[g.settings.quality ?? 'high'], rain = { value: 0 };
  const uniforms: Uniforms = {
    gAlbedo: { value: t.albedo }, gDetail: { value: t.detail }, gNoise: { value: t.noise }, gWaves: { value: t.waves }, gMarks: { value: t.marks }, gSplat: { value: t.splat }, gMacro: { value: t.macro }, gAerial: { value: t.aerial }, gHeight: { value: t.height },
    gCover: { value: fields.cover.texture }, gCoverRect: fields.coverRect, gWays: { value: fields.ways.texture }, gWaysRect: fields.waysRect, gKerb: { value: fields.kerb.texture }, gKerbRect: fields.kerbRect, gRain: rain, uWet: env.uWet, uTime: env.uTime, uWind: env.uWind,
  };
  const make = (layer: Layer, glsl: string, pars = WAYS_GLSL, params?: THREE.MeshStandardMaterialParameters) => surface(layer, detail, uniforms, { glsl, pars, params, macro: pars === TERRAIN_PARS });
  const KERB = WAYS_GLSL + KERB_GLSL, materials: GroundMaterials = {
    terrain: make('terrain', body.TERRAIN, TERRAIN_PARS), lawn: make('lawn', body.LAWN, TERRAIN_PARS), turf: make('turf', body.TURF), soil: make('soil', body.SOIL, ''), sand: make('sand', body.GRANULAR('S_sand')), gravel: make('gravel', body.GRANULAR('S_gravel')),
    asphalt: make('asphalt', body.ASPHALT, KERB), concrete: make('concrete', body.CONCRETE, KERB), paver: make('paver', body.PAVER, KERB), curb: make('curb', CURB, KERB), court: make('court', body.COURT),
    paint: make('paint', body.PAINT, WAYS_GLSL, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    water: make('water', WATER, 'uniform sampler2D gWaves; uniform vec3 uWind;', { transparent: true, depthWrite: false }), metal: make('metal', body.METAL, ''), wood: make('wood', body.WOOD),
  };
  const distant = surface('distant', detail, uniforms, { glsl: body.DISTANT, pars: DISTANT_PARS });
  return {
    materials, distant, fields, textures: t, uniforms,
    update() { rain.value += ((g.env.weather === 'rain' ? 1 : 0) - rain.value) * 0.02; const p = g.camera.position; fields.update(p.x, p.z); },
    dispose() { fields.dispose(); for (const k of LAYERS) materials[k].dispose(); distant.dispose(); for (const x of Object.values(t)) (x as THREE.Texture).dispose(); },
  };
}
