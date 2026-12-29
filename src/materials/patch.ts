/** Turns a MeshStandardMaterial into a procedural surface: one place for the shader hooks, used by the shared library and by the generic buildings. */
import * as THREE from 'three';
import type { Game } from '../core/types';
import { sharedUniforms, type SharedUniforms } from './textures';
import { COMMON, WEATHER } from './glsl';

export interface Surface {
  /** Unique per shader text: goes into the program cache key. */ id: string;
  /** Blocks from glsl.ts and own helper functions. */ blocks: string;
  /**
   * Fills `FrS mtS`. In scope:
   *   vec2 mtUv metres, mtDx, mtDy its derivatives, float mtFw pixel size in metres, float mtSeed, vec3 mtWp world position, mtWn world normal, float mtH height above the ground
   *   vec3 mtVt view direction and mtLt sun direction in tangent space (z = out of the surface), mat3 mtF tangent frame in view space
   * May also set: float mtShade (direct light, 0..1), vec3 mtEmit, float mtMetal, float mtF0 (reflectance; 0 = leave), float mtBelow (metres under an eave or sill), float mtWeather (strength), float mtPorous,
   *   vec4 mtOver (rgb replaces the albedo with weight a, after tint and weather), float mtGloss (direct highlights, -1 = like mtShade), vec3 mtMirror (multiplies reflections)
   */ code: string;
  uniforms?: SharedUniforms; vertexPars?: string; /** Runs after the position is known; may use `mtWorld` (vec3). */ vertexMain?: string; fragmentPars?: string; defines?: Record<string, string | number>;
}
const UV = /* glsl */ `
vec2 mtUv = vMtUv; vec2 mtDx = dFdx(mtUv), mtDy = dFdy(mtUv); vec3 mtWp = vMtWp;
#ifdef FLAT_SHADED
vec3 mtN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
#else
vec3 mtN = normalize(vNormal);
#ifdef DOUBLE_SIDED
mtN *= gl_FrontFacing ? 1. : -1.;
#endif
#endif
vec3 mtWn = normalize((vec4(mtN, 0.) * viewMatrix).xyz);
{ // geometry without UVs falls back to a flat world mapping
  vec2 q = abs(mtWn.y) > .7 ? mtWp.xz : vec2(dot(mtWp.xz, normalize(vec2(mtWn.z, -mtWn.x) + 1e-5)), mtWp.y); vec2 a = dFdx(q), b = dFdy(q); if (dot(mtDx, mtDx) + dot(mtDy, mtDy) < 1e-14) { mtUv = q; mtDx = a; mtDy = b; }
}
float mtFw = max(max(length(mtDx), length(mtDy)), 1e-5); mat3 mtF;
{ vec3 p0 = dFdx(-vViewPosition), p1 = dFdy(-vViewPosition), a = cross(p1, mtN), b = cross(mtN, p0), t = a * mtDx.x + b * mtDy.x, w = a * mtDx.y + b * mtDy.y; float lt = dot(t, t), lw = dot(w, w); mtF = mat3(lt > 0. ? t * inversesqrt(lt) : vec3(1., 0., 0.), lw > 0. ? w * inversesqrt(lw) : vec3(0., 1., 0.), mtN); }
#ifdef DOUBLE_SIDED
if (!gl_FrontFacing) { mtF[0] = -mtF[0]; mtF[1] = -mtF[1]; }
#endif
vec3 mtV = normalize(vViewPosition), mtVt = mtV * mtF, mtLt = (viewMatrix * vec4(uFrSun, 0.)).xyz * mtF; float mtH = fr_ground(mtWp);
FrS mtS; mtS.c = vec3(1.); mtS.n = vec2(0.); mtS.r = roughness; mtS.a = 1.; mtS.k = .5; float mtShade = 1., mtMetal = metalness, mtF0 = 0., mtBelow = 99., mtWeather = MT_WEATHER, mtPorous = MT_POROUS; vec3 mtEmit = vec3(0.), mtMirror = vec3(1.); vec4 mtOver = vec4(0.); float mtGloss = -1.;
`;

export function applySurface<M extends THREE.MeshStandardMaterial>(g: Game, m: M, s: Surface, o: { seed?: string; weather?: number; porous?: number; parallax?: boolean } = {}): M {
  const U = { ...sharedUniforms(g), ...s.uniforms }, before = m.onBeforeCompile, beforeKey = m.customProgramCacheKey.bind(m), seed = o.seed ?? '0.', f = (v: number) => v.toFixed(4), key = `mt:${s.id}|${seed}|${o.weather}|${o.porous}|${+!!o.parallax}|${JSON.stringify(s.defines ?? {})}`;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r); for (const k in U) sh.uniforms[k] = U[k];
    sh.vertexShader = sh.vertexShader.replace('#include <common>', () => `#include <common>\nvarying vec2 vMtUv; varying vec3 vMtWp;\n${s.vertexPars ?? ''}`).replace('#include <fog_vertex>', () => `#include <fog_vertex>
vMtUv = uv; vec4 mtQ = vec4(transformed, 1.);
#ifdef USE_BATCHING
mtQ = batchingMatrix * mtQ;
#endif
#ifdef USE_INSTANCING
mtQ = instanceMatrix * mtQ;
#endif
vec3 mtWorld = (modelMatrix * mtQ).xyz; vMtWp = mtWorld;\n${s.vertexMain ?? ''}`);
    const d = Object.entries(s.defines ?? {}).map(([k, v]) => `#define ${k} ${v}`).join('\n');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', () => `#include <common>\n${d}\n#define MT_WEATHER ${f(o.weather ?? 0)}\n#define MT_POROUS ${f(o.porous ?? 1)}\n${o.parallax ? '#define FR_PARALLAX\n' : ''}${COMMON}\nvarying vec2 vMtUv; varying vec3 vMtWp;\n${s.fragmentPars ?? ''}\n${WEATHER}\n${s.blocks}`)
      .replace('#include <color_fragment>', () => `#include <color_fragment>\n${UV}\nfloat mtSeed = ${seed};\n${s.code}\nif (mtWeather > 0.) fr_weather(mtS, mtUv, mtDx, mtDy, mtWn, mtH, mtBelow, mtWeather, mtSeed);\ndiffuseColor.rgb = mix(min(diffuseColor.rgb * mtS.c, vec3(.88)), mtOver.rgb, mtOver.a); fr_rain(diffuseColor.rgb, mtS.r, mtS.n, mtWn, mtPorous);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mtS.r, .045, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mtMetal;')
      // bumps smaller than a pixel become roughness, which stops distant sparkle
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = normalize(mtF * vec3(mtS.n, 1.)); { vec3 e = fwidth(normal); roughnessFactor = min(1., sqrt(roughnessFactor * roughnessFactor + min(.16, .2 * dot(e, e)))); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += mtEmit;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif (mtF0 > 0.) { material.specularColor = vec3(mtF0); material.specularColorBlended = mix(vec3(mtF0), diffuseColor.rgb, metalnessFactor); }')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n{ float a = clamp(mtS.a, 0., 1.), sh = mtShade * (.72 + .28 * a); reflectedLight.indirectDiffuse *= a; reflectedLight.indirectSpecular *= mix(1., a, .8) * mtMirror; reflectedLight.directDiffuse *= sh; reflectedLight.directSpecular *= mtGloss < 0. ? sh : mtGloss; }`);
  };
  m.customProgramCacheKey = () => `${beforeKey()}${key}`; return m;
}
