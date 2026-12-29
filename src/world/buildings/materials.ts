/**
 * PLACEHOLDER MATERIALS, meant to be replaced in the visual pass. Geometry already carries everything a finished look needs:
 *   uv     metres. Walls: u along the wall, v = height above sea level (mid level: from the first bay and floor). Roofs: u along the eave,
 *          v up the slope from the eave. Flat roofs and paving: world x, z.
 *   color  tint per building part (linear bytes); base textures should be close to white.
 *   aId    0..255 raw: near = [window random, window kind (types.ts Win), building hash, slot]; mid = [kind | band << 4, side number, building hash, slot]
 *   aGrid  mid only: bay width, floor height, bays, floors      aWin  mid only, 0..1: width / bay, sill / floor, head / floor, arched
 * The lit-window random is the same number in the near mesh and in the mid shader, so lights do not jump between levels.
 */
import * as THREE from 'three';
import type { Game } from '../../core/types';
import { SLOTS, type SlotName } from './types';

export interface BuildingMaterials { near: THREE.Material[]; /** Mid walls with shader windows. */ facade: THREE.Material; /** Mid roofs. */ roof: THREE.Material; far: THREE.Material; dispose(): void }

const LOOK: Record<SlotName, [roughness: number, metalness: number]> = { stucco: [.95, 0], stone: [.9, 0], brick: [.92, 0], siding: [.8, 0], concrete: [.9, 0], panel: [.45, .4], trim: [.7, 0], glass: [.08, 0], door: [.6, 0], tile: [.85, 0], shingle: [.95, 0], roofing: [.95, 0], metal: [.45, .7], fabric: [.95, 0] };
const LIT = /* glsl */ `
uniform float uNight;
float fr_lit(float rnd, float kind){ float share = kind > 2.5 && kind < 3.5 ? .85 : kind > 4.5 && kind < 5.5 ? 1. : .38; return rnd / 255. < share * uNight ? 1. : 0.; }
vec3 fr_glow(float rnd, float kind){ return (kind > 2.5 && kind < 3.5 ? vec3(1., .86, .62) : mix(vec3(1., .72, .42), vec3(.86, .93, 1.), step(200., rnd))) * (.55 + .45 * fract(rnd * .137)); }`;

export function createMaterials(g: Game): BuildingMaterials {
  const night = g.env.uniforms.uNight, std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const near = SLOTS.map(n => { const [roughness, metalness] = LOOK[n]; const m = std({ roughness, metalness, side: n === 'fabric' ? THREE.DoubleSide : THREE.FrontSide }); m.name = `building-${n}`; if (n === 'glass') glass(m); return m as THREE.Material; });
  function glass(m: THREE.MeshStandardMaterial) {
    m.color.set(0x24323a); m.onBeforeCompile = s => { s.uniforms.uNight = night;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aId; flat varying vec4 vId;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvId = aId;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nflat varying vec4 vId;${LIT}`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fr_glow(vId.x, vId.y) * fr_lit(vId.x, vId.y);'); }; m.customProgramCacheKey = () => 'building-glass';
  }
  const facade = std({ roughness: .92 }); facade.name = 'building-facade'; facade.onBeforeCompile = s => { s.uniforms.uNight = night;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aId; attribute vec4 aGrid; attribute vec4 aWin; varying vec2 vWall; flat varying vec4 vId; flat varying vec4 vGrid; flat varying vec4 vWin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = uv; vId = aId; vGrid = aGrid; vWin = aWin;').replace('#include <uv_pars_vertex>', '#define USE_UV\n#include <uv_pars_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vWall; flat varying vec4 vId; flat varying vec4 vGrid; flat varying vec4 vWin;${LIT}
float fr_rand(int bay, int fl){ int kind = int(vId.x) , band = kind >> 4; uint h = uint(vId.z) ^ (uint(int(vId.y)) * 73856093u) ^ (uint(bay) * 19349663u) ^ (uint(fl + band * 32) * 83492791u); h = (h ^ (h >> 13)) * 1274126177u; return float((h ^ (h >> 16)) & 255u); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec2 frC = vWall / vGrid.xy, frW = max(fwidth(frC), vec2(1e-5)); ivec2 frI = ivec2(floor(frC)); vec2 frF = frC - vec2(frI); float frWin = 0.;
if (frI.x >= 0 && frI.y >= 0 && frI.x < int(vGrid.z) && frI.y < int(vGrid.w)) { float hw = vWin.x * .5, top = vWin.z;
  if (vWin.w > .5) { float r = hw * vGrid.x, rise = min(r, (vWin.z - vWin.y) * vGrid.y * .62), k = (frF.x - .5) * vGrid.x / r; top = vWin.z - rise * (1. - sqrt(max(0., 1. - k * k))) / vGrid.y; }
  vec2 e = vec2(hw - abs(frF.x - .5), min(frF.y - vWin.y, top - frF.y)); vec2 a = clamp(e / frW + .5, 0., 1.); float small = clamp(1.5 - max(frW.x, frW.y) * 1.5, 0., 1.); frWin = mix(vWin.x * (vWin.z - vWin.y), a.x * a.y, small); }
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018, .032, .042), frWin);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .12, frWin);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (uNight > 0. && frWin > 0.) { float r = fr_rand(frI.x, frI.y), k = float(int(vId.x) & 15); totalEmissiveRadiance += fr_glow(r, k) * fr_lit(r, k) * frWin; }'); }; facade.customProgramCacheKey = () => 'building-facade';
  const roof = std({ roughness: .93 }); roof.name = 'building-roof'; const far = std({ roughness: .95 }); far.name = 'building-far';
  return { near, facade, roof, far, dispose() { for (const m of [...near, facade, roof, far]) m.dispose(); } };
}
