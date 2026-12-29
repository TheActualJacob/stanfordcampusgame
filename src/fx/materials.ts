/**
 * Shaders for the particle pools. All lit ones extend MeshStandardMaterial, so the sun, its shadows, sky light, street lamps, headlights, fog and
 * tone mapping reach them through the same chunks as everything else; only where a vertex is and what a texel means is ours.
 */
import * as THREE from 'three';
import type { Game } from '../core/types';
import type { SceneDepth } from './depth';
import { PARTICLE_GLSL } from './pool';

export interface FxUniforms { uNow: { value: number }; uBlow: { value: THREE.Vector3 } }
type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
const swap = (s: Shader, stage: 'vertexShader' | 'fragmentShader', at: string, code: string) => { if (!s[stage].includes(at)) console.warn('[fx] shader anchor missing', at); s[stage] = s[stage].replace(at, () => code); };
const hook = (m: THREE.Material, key: string, uniforms: object, f: (s: Shader) => void) => { const prev = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { prev?.call(m, s, r); Object.assign(s.uniforms, uniforms); f(s); }; m.customProgramCacheKey = () => 'fx:' + key; m.name = 'fx:' + key; };
const PREMULT = { transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation } as const;
/** env's fog adds haze scaled by alpha for premultiplied colour; ours is multiplied after the fog, so ask for the full amount there. */
const FULL_FOG = '#include <fog_pars_fragment>\n#ifdef FR_FOG_ALPHA\n#undef FR_FOG_ALPHA\n#define FR_FOG_ALPHA 1.\n#endif\n';

const DEPTH_GLSL = /* glsl */`
uniform highp sampler2D uDepth; uniform float uDepthOn; uniform vec2 uProj; uniform vec2 uRes;
float sceneZ() { float d = texture2D(uDepth, gl_FragCoord.xy / uRes).r * 2. - 1.; return uProj.y / (d + uProj.x); } // metres in front of the camera
float softEdge(float z, float range) { return uDepthOn > .5 ? smoothstep(0., 1., (sceneZ() - z) / range) : 1.; }
`;
/** Billboard facing the camera plane, spun by its own angle; leaves the sprite axes in view space for lighting. */
const SMOKE_VERT = /* glsl */`
${PARTICLE_GLSL}
varying vec2 vQuad; varying vec4 vTiles; varying float vMix; varying vec4 vTint; varying vec3 vLook; varying vec2 vAxis; varying float vSize;
vec3 fxPos, fxNormal;
void fxVertex() {
  pRead(); float grow = 1. - pow(1. - pU, 2.4), size = mix(pD2.x, pD2.y, grow), kind = floor(pD4.w / 10.), id = mod(pD4.w, 10.); vec3 c = pPos(pAge); c.y = max(c.y, pD5.w + size * .3);
  bool flame = kind > 0.; float a = flame ? (pD2.z - 3.14) * .05 : pD2.z + pD2.w * (1. - exp(-2. * pAge)) * .5, s = sin(a), k = cos(a); vec2 q = position.xy; vQuad = q * 2.;
  if (flame) { q.y += .42; q.x *= pHash(1.) > .5 ? 1. : -1.; q *= vec2(.86, 1.25); }
  vec2 r = vec2(k * q.x - s * q.y, s * q.x + k * q.y) * size; vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), fwd = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  if (flame) { up = normalize(mix(vec3(0., 1., 0.), up, .25)); up = normalize(up + pVel(pAge) * .06); }
  fxPos = c + right * r.x + up * r.y; fxNormal = fwd; vAxis = vec2(k, s); vSize = size;
  float f = flame ? mod(pAge * 26. + pHash(2.) * 64., 64.) : id * 16. + min(14.99, pU * 15.), f0 = floor(f), f1 = flame ? mod(f0 + 1., 64.) : min(f0 + 1., id * 16. + 15.); vMix = f - f0;
  vec2 uv = mix(vec2(.004), vec2(.996), position.xy + .5); vTiles = vec4((vec2(mod(f0, 8.), 7. - floor(f0 / 8.)) + uv) / 8., (vec2(mod(f1, 8.), 7. - floor(f1 / 8.)) + uv) / 8.);
  float in_ = pD5.x > 0. ? smoothstep(0., pD5.x, pU) : 1., out_ = flame ? 1. - smoothstep(.55, 1., pU) : pow(1. - pU, 1.35), near = smoothstep(.35, 1.1 + size * .35, -(viewMatrix * vec4(c, 1.)).z);
  vTint = vec4(pD3.rgb, pD3.a * in_ * out_ * near); vLook = vec3(pD5.y, flame ? 1. : 0., pU); if (pAge >= pD1.w || vTint.a <= .002) fxPos = vec3(0., -1e5, 0.);
}`;
/** Six-way lighting: how much light entering from each side of the puff reaches the eye. */
const SMOKE_FRAG = /* glsl */`
${DEPTH_GLSL}
uniform sampler2D uSmokeA, uSmokeB, uFlames; varying vec2 vQuad; varying vec4 vTiles; varying float vMix; varying vec4 vTint; varying vec3 vLook; varying vec2 vAxis; varying float vSize;
vec3 fxHi, fxLo; float fxThin;
vec3 fire(float h) { return vec3(1., .2, .02) * smoothstep(.02, .45, h) * .75 + vec3(1., .4, .055) * h * h * 2.4 + vec3(1., .74, .3) * pow(h, 5.) * 3.4; } // soot-lit flame: deep orange to pale yellow
void RE_Direct_Puff(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  vec3 L = directLight.direction, l = vec3(dot(L.xy, vAxis), dot(L.xy, vec2(-vAxis.y, vAxis.x)), L.z), w = l * l;
  float t = w.x * (l.x > 0. ? fxHi.x : fxLo.x) + w.y * (l.y > 0. ? fxHi.y : fxLo.y) + w.z * (l.z > 0. ? fxLo.z : fxHi.z * (1. + 2.6 * fxThin * pow(max(0., -l.z), 6.))); // thin smoke glows against the light
  reflectedLight.directDiffuse += directLight.color * t * material.diffuseContribution * RECIPROCAL_PI * 1.25;
}`;
export function smokeMaterial(g: Game, u: FxUniforms, depth: SceneDepth): THREE.MeshStandardMaterial {
  const tex = (n: string) => g.assets.tex(`assets/fx/${n}.webp`, { repeat: false, aniso: 1 }), m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...PREMULT });
  hook(m, 'smoke', { ...u, ...depth.uniforms, uSmokeA: { value: tex('smoke_a') }, uSmokeB: { value: tex('smoke_b') }, uFlames: { value: tex('flames') } }, s => {
    swap(s, 'vertexShader', '#include <common>', '#include <common>\n' + SMOKE_VERT); swap(s, 'vertexShader', '#include <uv_vertex>', 'fxVertex();\n#include <uv_vertex>'); swap(s, 'vertexShader', '#include <beginnormal_vertex>', 'vec3 objectNormal = fxNormal;'); swap(s, 'vertexShader', '#include <begin_vertex>', 'vec3 transformed = fxPos;');
    swap(s, 'fragmentShader', '#include <fog_pars_fragment>', FULL_FOG); swap(s, 'fragmentShader', '#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + SMOKE_FRAG + '\n#undef RE_Direct\n#define RE_Direct RE_Direct_Puff');
    swap(s, 'fragmentShader', '#include <map_fragment>', /* glsl */`
      vec3 fxFire = vec3(0.); float fxA;
      { float bulge = sqrt(max(0., 1. - dot(vQuad, vQuad))) * vSize * .3, z = vViewPosition.z - bulge, soft = softEdge(z, max(.2, vSize * .95));
        if (vLook.y > .5) { float h = mix(texture2D(uFlames, vTiles.xy).r, texture2D(uFlames, vTiles.zw).r, vMix); h *= h; float cut = vLook.z * .55; h = max(0., h - cut) / (1. - cut * .6); fxFire = fire(h) * vLook.x * vTint.a * soft; fxA = smoothstep(0., .5, h) * .32 * vTint.a * soft; fxHi = fxLo = vec3(.4); fxThin = 0.; diffuseColor.rgb = vec3(.05); }
        else { vec4 a = mix(texture2D(uSmokeA, vTiles.xy), texture2D(uSmokeA, vTiles.zw), vMix), b = mix(texture2D(uSmokeB, vTiles.xy), texture2D(uSmokeB, vTiles.zw), vMix); fxHi = a.rgb * a.rgb; fxLo = b.rgb * b.rgb; fxThin = 1. - a.a * .8; fxA = a.a * vTint.a * soft; diffuseColor.rgb = vTint.rgb;
          if (vLook.x > 0.) { float cool = vLook.x * pow(max(0., 1. - vLook.z * 2.1), 1.6), h = clamp(b.a * b.a * (.5 + cool * .16), 0., 1.) * min(1., cool); fxFire = fire(h) * (.6 + cool * .55) * fxA; } } }
      if (fxA < .003 && dot(fxFire, fxFire) < 1e-5) discard; diffuseColor.a = clamp(fxA, 0., 1.);`);
    swap(s, 'fragmentShader', '#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
      { vec3 n = vec3(fxHi.x - fxLo.x, fxHi.y - fxLo.y, .45 + fxLo.z * .4); normal = normalize(vec3(n.x * vAxis.x - n.y * vAxis.y, n.x * vAxis.y + n.y * vAxis.x, n.z)); }`);
    swap(s, 'fragmentShader', '#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= .35 + .95 * (fxHi.x + fxHi.y * 1.6 + fxLo.x + fxLo.y * .6 + fxLo.z) / 5.2; reflectedLight.directSpecular = reflectedLight.indirectSpecular = vec3(0.);');
    swap(s, 'fragmentShader', '#include <premultiplied_alpha_fragment>', `#include <premultiplied_alpha_fragment>
      #ifdef TONE_MAPPING
        fxFire = toneMapping(fxFire);
      #endif
      gl_FragColor.rgb += linearToOutputTexel(vec4(fxFire, 1.)).rgb;`);
  }); return m;
}

/** Water, paint and foam flecks: glossy blobs stretched along their flight. Highlights are not dimmed by the blob's transparency. */
export function waterMaterial(g: Game, u: FxUniforms, depth: SceneDepth): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: .07, metalness: 0, ...PREMULT });
  hook(m, 'water', { ...u, ...depth.uniforms, uWater: { value: g.assets.tex('assets/fx/water.webp', { repeat: false, aniso: 1 }) } }, s => {
    swap(s, 'vertexShader', '#include <common>', '#include <common>\n' + PARTICLE_GLSL + /* glsl */`
      varying vec2 vCell; varying vec4 vTint; varying vec2 vAxis; varying float vClear; vec3 fxPos, fxNormal;
      void fxVertex() { pRead(); float t = min(pAge, pD5.z), size = mix(pD2.x, pD2.y, 1. - pow(1. - pU, 2.)); vec3 c = pPos(t), v = pVel(t); vec4 mv = viewMatrix * vec4(c, 1.); vec3 vv = mat3(viewMatrix) * v; float sp = length(vv.xy), st = clamp(sp * pD5.w, 0., 3.2); vec2 ax = sp > .15 ? vv.xy / sp : vec2(0., 1.); float turn = st > .25 ? 0. : pD2.z + pD2.w * pAge; ax = vec2(ax.x * cos(turn) - ax.y * sin(turn), ax.x * sin(turn) + ax.y * cos(turn));
        vec2 q = vec2(position.x, position.y * (1. + st)) * size; mv.xy += vec2(ax.y, -ax.x) * q.x + ax * q.y; fxPos = (inverse(viewMatrix) * mv).xyz; fxNormal = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]); vAxis = ax;
        float id = floor(pD4.w); vec2 uv = position.xy + .5; if (pHash(3.) > .5) uv.x = 1. - uv.x; vCell = (vec2(mod(id, 4.), 3. - floor(id / 4.)) + mix(vec2(.01), vec2(.99), uv)) / 4.; float near = smoothstep(.15, .6, -mv.z);
        vTint = vec4(pD3.rgb, pD3.a * smoothstep(0., max(.001, pD5.x), pU) * (1. - smoothstep(.7, 1., pU)) * near); vClear = pD5.y; if (pAge >= pD1.w || pAge > pD5.z) fxPos = vec3(0., -1e5, 0.); }`);
    swap(s, 'vertexShader', '#include <uv_vertex>', 'fxVertex();\n#include <uv_vertex>'); swap(s, 'vertexShader', '#include <beginnormal_vertex>', 'vec3 objectNormal = fxNormal;'); swap(s, 'vertexShader', '#include <begin_vertex>', 'vec3 transformed = fxPos;');
    swap(s, 'fragmentShader', '#include <fog_pars_fragment>', FULL_FOG); swap(s, 'fragmentShader', '#include <common>', '#include <common>\n' + DEPTH_GLSL + 'uniform sampler2D uWater; varying vec2 vCell; varying vec4 vTint; varying vec2 vAxis; varying float vClear;');
    swap(s, 'fragmentShader', '#include <map_fragment>', /* glsl */`vec4 wt = texture2D(uWater, vCell); float thick = wt.b, cover = wt.a * vTint.a * softEdge(vViewPosition.z, .12); if (cover < .01) discard; diffuseColor = vec4(vTint.rgb, cover * mix(1., .16 + .5 * thick, vClear));`);
    swap(s, 'fragmentShader', '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n { vec2 n = wt.xy * 2. - 1.; vec2 r = vec2(vAxis.y, -vAxis.x); normal = normalize(vec3(r * n.x + vAxis * n.y, sqrt(max(.04, 1. - dot(n, n))))); }');
    swap(s, 'fragmentShader', '#include <opaque_fragment>', 'outgoingLight = totalDiffuse + (totalSpecular * cover) / max(.04, diffuseColor.a);\n#include <opaque_fragment>');
  }); return m;
}

/** Sparks and embers: thin streaks along the path flown during the exposure, cooling from white to red. */
export function sparkMaterial(u: FxUniforms, depth: SceneDepth): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); m.defines = { FR_ADDITIVE: '' };
  hook(m, 'spark', { ...u, ...depth.uniforms }, s => {
    swap(s, 'vertexShader', '#include <common>', '#include <common>\n' + PARTICLE_GLSL + /* glsl */`
      uniform vec2 uRes; varying vec2 vQuad; varying vec4 vTint; varying float vHot;
      vec3 bounce(float t) { if (t < pD5.z) return pPos(t); vec3 p = pPos(pD5.z), v = pVel(pD5.z); float q = min(t - pD5.z, 1.6), vy = -v.y * .38, T = 2. * vy / max(.1, -pD4.y), h = 0.; vec2 xz = v.xz * .55; if (q < T) h = vy * q + .5 * pD4.y * q * q; else { float vz = vy * .4, r = q - T, T2 = 2. * vz / max(.1, -pD4.y); if (r < T2) h = vz * r + .5 * pD4.y * r * r; } return vec3(p.x + xz.x * q * (1. - q * .25), p.y + max(0., h), p.z + xz.y * q * (1. - q * .25)); }
      vec3 fxPos; void fxVertex() { pRead(); vec3 a = (viewMatrix * vec4(bounce(pAge), 1.)).xyz, b = (viewMatrix * vec4(bounce(max(0., pAge - pD5.w)), 1.)).xyz; vec2 d = a.xy - b.xy; float l = length(d); d = l > 1e-4 ? d / l : vec2(0., 1.); float px = -a.z * 2. / (projectionMatrix[1][1] * uRes.y), w = clamp(pD2.x, px * 1.3, px * 4.5), thin = min(1., pD2.x / w); vec3 c = mix(b, a, position.y + .5); c.xy += d * position.y * w + vec2(d.y, -d.x) * position.x * w; vQuad = vec2(position.x * 2., position.y + .5);
        fxPos = (inverse(viewMatrix) * vec4(c, 1.)).xyz; float flick = .65 + .35 * sin(pAge * (30. + 40. * pHash(1.)) + slot); vHot = pow(1. - pU, .8); vTint = vec4(pD3.rgb, pD3.a * mix(thin, 1., .25) * flick * (1. - smoothstep(.75, 1., pU))); if (pAge >= pD1.w) fxPos = vec3(0., -1e5, 0.); }`);
    swap(s, 'vertexShader', '#include <uv_vertex>', 'fxVertex();\n#include <uv_vertex>'); swap(s, 'vertexShader', '#include <begin_vertex>', 'vec3 transformed = fxPos;');
    swap(s, 'fragmentShader', '#include <common>', '#include <common>\nvarying vec2 vQuad; varying vec4 vTint; varying float vHot;');
    swap(s, 'fragmentShader', '#include <map_fragment>', /* glsl */`float core = 1. - abs(vQuad.x); core = core * core * (.25 + .75 * vQuad.y) * smoothstep(1., .85, vQuad.y); vec3 hot = mix(vec3(1., .16, .02), vec3(1., .62, .24), smoothstep(.05, .5, vHot)); hot = mix(hot, vec3(1., .93, .78), smoothstep(.55, 1., vHot)); diffuseColor = vec4(hot * vTint.rgb * (2. + 26. * vHot * vHot), core * vTint.a);`);
  }); return m;
}

/** Leaves, paper, banknotes, stars, glass: thin cards that tumble, flutter down and lie on the ground. Look: 0 leaf/paper, 1 glass, 2 star, 3 metallic. */
export function cardMaterial(g: Game, u: FxUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: .82, metalness: 0, side: THREE.DoubleSide, ...PREMULT, depthWrite: true });
  hook(m, 'card', { ...u, uCards: { value: g.assets.tex('assets/fx/cards.webp', { srgb: true, repeat: false, aniso: 2 }) } }, s => {
    swap(s, 'vertexShader', '#include <common>', '#include <common>\n' + PARTICLE_GLSL + /* glsl */`
      varying vec2 vCell; varying vec4 vTint; varying vec3 vLook; vec3 fxPos, fxNormal;
      mat3 turn(vec3 a, float r) { float s = sin(r), c = cos(r), o = 1. - c; return mat3(o * a.x * a.x + c, o * a.x * a.y + a.z * s, o * a.z * a.x - a.y * s, o * a.x * a.y - a.z * s, o * a.y * a.y + c, o * a.y * a.z + a.x * s, o * a.z * a.x + a.y * s, o * a.y * a.z - a.x * s, o * a.z * a.z + c); }
      void fxVertex() { pRead(); float id = mod(pD4.w, 100.), look = floor(pD4.w / 100.), t = min(pAge, pD5.z), down = smoothstep(pD5.z - .16, pD5.z, pAge), size = mix(pD2.x, pD2.y, smoothstep(0., .12, pU)); vec3 c = pPos(t);
        float ph = pD2.z, w = pD2.w, flut = pD5.w * min(1., t * 2.) * (1. - down); c.x += sin(t * w * .7 + ph) * flut; c.z += cos(t * w * .55 + ph * 1.7) * flut; c.y += abs(sin(t * w * .7 + ph)) * flut * .3 + .012 * down;
        vec3 axis = normalize(vec3(sin(ph * 3.1), .35 * cos(ph * 5.), cos(ph * 3.1))); mat3 air = turn(axis, w * t + ph); vec3 q = vec3(position.x, 0., -position.y); float curl = look > 0. ? 0. : .22; q.y = curl * (q.x * q.x + q.z * q.z * .6) - curl * .1; if (look == 1.) { q.x *= .55 + .45 * pHash(4.); q.z *= .6 + .4 * pHash(5.); q.x += position.y * (pHash(6.) - .5) * .8; } if (id == 8.) q.y = sin(q.x * 5. + ph) * .06;
        vec3 n = normalize(vec3(-2. * curl * q.x, 1., -1.2 * curl * q.z)); mat3 yaw = turn(vec3(0., 1., 0.), ph * 4.); vec3 lie = yaw * turn(vec3(1., 0., 0.), (pHash(7.) - .5) * .35) * q, fly = air * q; q = mix(fly, lie, down); n = normalize(mix(air * n, yaw * n, down));
        if (look == 2.) { vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); float a = sin(t * w) * .5; vec2 z = vec2(position.x * cos(a) - position.y * sin(a), position.x * sin(a) + position.y * cos(a)); q = r * z.x + up * z.y; n = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]); }
        fxPos = c + q * size; fxNormal = n; vec2 uv = position.xy + .5; vCell = (vec2(mod(id, 4.), 3. - floor(id / 4.)) + mix(vec2(.02), vec2(.98), uv)) / 4.; vTint = vec4(pD3.rgb, pD3.a * (1. - smoothstep(.82, 1., pU))); vLook = vec3(look, pD5.y, 0.); if (pAge >= pD1.w) fxPos = vec3(0., -1e5, 0.); }`);
    swap(s, 'vertexShader', '#include <uv_vertex>', 'fxVertex();\n#include <uv_vertex>'); swap(s, 'vertexShader', '#include <beginnormal_vertex>', 'vec3 objectNormal = fxNormal;'); swap(s, 'vertexShader', '#include <begin_vertex>', 'vec3 transformed = fxPos;');
    swap(s, 'fragmentShader', '#include <fog_pars_fragment>', FULL_FOG); swap(s, 'fragmentShader', '#include <common>', '#include <common>\nuniform sampler2D uCards; varying vec2 vCell; varying vec4 vTint; varying vec3 vLook;');
    swap(s, 'fragmentShader', '#include <map_fragment>', /* glsl */`bool glassy = abs(vLook.x - 1.) < .1, shiny = abs(vLook.x - 3.) < .1; vec4 card = texture2D(uCards, vCell); if (glassy) card = vec4(1.); if (card.a * vTint.a < .4 && !glassy) discard; diffuseColor = vec4(card.rgb * vTint.rgb, glassy ? .28 * vTint.a : smoothstep(.3, .7, card.a) * min(1., vTint.a * 1.4));`);
    swap(s, 'fragmentShader', '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n if (glassy) roughnessFactor = .04; if (shiny) roughnessFactor = .22;'); swap(s, 'fragmentShader', '#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n if (shiny) metalnessFactor = 1.;');
    swap(s, 'fragmentShader', '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vLook.y;');
    swap(s, 'fragmentShader', '#include <opaque_fragment>', 'if (glassy) outgoingLight = totalDiffuse + totalSpecular / .28;\n#include <opaque_fragment>');
  }); return m;
}

/**
 * Glow without a light: a sphere that multiplies what is already on screen by the light a point source would add there, using the depth copy for
 * position and facing. Explosions, fires and flashes really brighten the road and walls around them.
 */
export function glowMaterial(depth: SceneDepth): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...depth.uniforms }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, side: THREE.BackSide,
    vertexShader: /* glsl */`attribute vec4 glowAt; attribute vec4 glowCol; varying vec3 vV; varying vec3 vC; varying vec4 vCol; varying float vR; void main() { vR = glowAt.w; vCol = glowCol; vec4 c = viewMatrix * vec4(glowAt.xyz, 1.); vC = c.xyz; vec4 p = viewMatrix * vec4(glowAt.xyz + position * glowAt.w * 1.05, 1.); vV = p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: /* glsl */`${DEPTH_GLSL} varying vec3 vV; varying vec3 vC; varying vec4 vCol; varying float vR; void main() { if (uDepthOn < .5) discard; float z = sceneZ(); if (z > 400.) discard; vec3 p = vV * (z / -vV.z), n = normalize(cross(dFdx(p), dFdy(p))), l = vC - p; float d = length(l), f = max(0., 1. - pow(d / vR, 2.)); float k = f * f * (.3 + .7 * max(0., dot(n, l / max(d, .01)))) / (.12 + pow(d / vR * 3., 2.)); gl_FragColor = vec4(vCol.rgb * vCol.a * k, 1.); }`,
  }); m.name = 'fx:glow'; return m;
}
