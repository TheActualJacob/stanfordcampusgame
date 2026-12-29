/**
 * The one material of all interiors. Which surface a vertex belongs to is a number (SURF in kit/mesh.ts), so a whole room is one draw call and Safari builds
 * one program. Stone, wood, plaster and cloth are the shared library of src/materials; carpets, planks, knitwear, leaves, pictures and lamps are added here.
 *
 * Light: the baker stored, per vertex, what the sky in the windows, the lamps and the bounced sun give (see tools/assets/interiors). This frame's colours
 * of those three are uniforms. Direct sun is the real one, with its shadow map. Reflections come from a cube of the room itself, corrected for the walls.
 */
import * as THREE from 'three';
import type { Game } from '../core/types';
import { FINISHES, MASONRY, METALS, TIMBER } from '../materials/glsl';
import { applySurface } from '../materials/patch';

/** Values of the room the player is in. One set for all rooms. */
export const ROOM = {
  uInSky: { value: new THREE.Vector3() }, uInLamp: { value: new THREE.Vector3() }, uInAcc: { value: new THREE.Vector3() }, uInSun: { value: new THREE.Vector3() }, /** weights of the baked sun hours */ uInHour: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  /** ranges of the four stored groups */ uInRange: { value: new THREE.Vector4(1, 1, 1, 1) }, uInMin: { value: new THREE.Vector3() }, uInMax: { value: new THREE.Vector3(1, 1, 1) }, uInEye: { value: new THREE.Vector3() }, /** average light, for shading reflections */ uInMean: { value: 1 }, uInGlow: { value: new THREE.Vector2() }, uInArt: { value: null as THREE.Texture | null },
};
const NIL = { value: 0 };

const INDOOR = /* glsl */`
varying vec4 vInC; varying vec3 vInM; varying vec3 vInE;
uniform vec2 uInGlow; uniform sampler2D uInArt; uniform vec3 uInMin; uniform vec3 uInMax; uniform vec3 uInEye; uniform float uInMean;
float in_n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(fr_h1(ivec2(i), 1.), fr_h1(ivec2(i) + ivec2(1, 0), 1.), f.x), mix(fr_h1(ivec2(i) + ivec2(0, 1), 1.), fr_h1(ivec2(i) + 1, 1.), f.x), f.y); }
FrS in_flat(){ FrS s; s.c = vec3(1.); s.n = vec2(0.); s.r = 0.; s.a = 1.; s.k = .5; return s; }
/** Rolled wall paint: a fine orange peel and slow changes of tone. */
FrS in_paint(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){ FrS s = in_flat(); FrD d = fr_d(1., uv * 2.3 + seed, dx * 2.3, dy * 2.3, 1., .16); vec4 g = fr_g(uv + seed * .7, dx, dy, 2.9); s.n = d.n; s.c = vec3(1. + (g.y - .5) * .05) * mix(vec3(1.), d.c, .06); s.r = (g.z - .5) * .12; return s; }
/** Floorboards along v: 9 cm wide, random lengths, worn in places. */
FrS in_planks(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, float w){
  float U = uv.x / w, i = floor(U), f = U - i, h0 = fr_h1(ivec2(int(i), 3), seed), len = .9 + .7 * h0, V = uv.y / len + h0 * 5., j = floor(V), g0 = V - j; vec3 h = fr_h3(ivec2(int(i), int(j)), seed + 2.);
  FrD d = fr_d(3., uv * vec2(1., .8) + h.xy * 7., dx, dy, .9, .32); vec4 g = fr_g(uv, dx, dy, 2.3); float gap = max(fr_line(min(f, 1. - f) * w, .0009, fw), fr_line(min(g0, 1. - g0) * len, .0009, fw)), edge = exp(-min(f, 1. - f) * w / .0025) * min(1., .004 / fw);
  FrS s; s.n = d.n + vec2(sign(.5 - f) * -edge * .25, 0.) + (h.xy - .5) * .012; s.c = mix(vec3(1.), d.c, .9) * (.80 + .36 * h.z) * mix(vec3(1.), vec3(1.05, .98, .9), h.x) * (1. + (g.y - .5) * .1); s.c *= 1. - gap * .72; s.a = 1. - gap * .5; s.k = d.k; s.r = d.r * .3 + (g.z - .5) * .26 + gap * .3 + (h.y - .5) * .06; return s; }
/** Herringbone parquet. */
FrS in_parquet(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){
  const float W = .075; vec2 p = mat2(.7071, .7071, -.7071, .7071) * uv / W; vec2 i = floor(p); float k = mod(i.x - i.y, 8.); k = k < 0. ? k + 8. : k; bool a = k < 4.; vec2 c = a ? vec2(i.x - k, i.y) : vec2(i.x, i.y - (7. - k)); vec2 q = p - c; float along = a ? q.x : q.y, across = a ? q.y : q.x; vec3 h = fr_h3(ivec2(c), seed + (a ? 1. : 2.));
  vec2 gv = a ? vec2(q.y, q.x) : q; FrD d = fr_d(3., gv * W + h.xy * 9., dx, dy, .8, .25); float e = min(min(across, 1. - across), min(along, 4. - along)) * W, gap = fr_line(e, .0006, fw); vec4 g = fr_g(uv, dx, dy, 3.1);
  FrS s; s.n = d.n * .6 + (h.xy - .5) * .02; s.c = mix(vec3(1.), d.c, .8) * (.80 + .4 * h.z) * mix(vec3(1.), vec3(1.06, .97, .88), h.x) * (1. - gap * .6); s.a = 1. - gap * .4; s.k = d.k; s.r = d.r * .25 + (g.z - .5) * .22 + gap * .3; return s; }
FrS in_carpet(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){ const float T = .0055; vec2 p = uv / T; ivec2 i = ivec2(floor(p)); vec3 h = fr_h3(i, 5.); vec2 f = fract(p) - .5 - (h.xy - .5) * .3; float k = 1. - smoothstep(.35, 1.1, fw / T); vec4 g = fr_g(uv + seed, dx, dy, .8), g2 = fr_g(uv.yx, dx.yx, dy.yx, .13); FrS s = in_flat(); s.n = f * 1.2 * k + (g2.yz - .5) * .5; s.c = vec3((1. - .5 * k * dot(f, f) * 2.) * (.86 + .28 * mix(.5, h.z, k)) * (1. + (g.y - .5) * .16 + (g2.x - .5) * .14)); s.a = 1. - .3 * k * dot(f, f) * 2.; return s; }
/** Rows of V stitches. */
FrS in_knit(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){ const float T = .0085; vec2 p = uv / T; float col = floor(p.x), x = fract(p.x) - .5, y = p.y * .8 + abs(x) * 1.1; float r = fract(y) - .5, k = 1. - smoothstep(.25, .9, fw / T); vec4 g = fr_g(uv + seed, dx, dy, .9); FrS s = in_flat(); float t = 1. - smoothstep(.28, .5, abs(r)), m = smoothstep(.0, .12, abs(x)) * (1. - smoothstep(.42, .5, abs(x))); s.n = vec2(-sign(x) * .35 * r + (abs(x) - .25) * sign(x) * 1.4, r * 1.3) * k; s.c = vec3(mix(.8, .62 + .42 * t * m, k) * (1. + (g.y - .5) * .16)); s.a = mix(.95, .7 + .3 * t * m, k); return s; }
FrS in_card(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){ FrS s = in_flat(); vec4 g = fr_g(uv + seed, dx, dy, .7), g2 = fr_g(uv.yx + seed, dx.yx, dy.yx, .11); float k = 1. - smoothstep(.2, .8, fw / .006); s.n = vec2(cos(uv.x * 1047.) * .03 * k, 0.) + (g2.yz - .5) * .1; s.c = vec3(1. + (g.y - .5) * .14 + (g2.x - .5) * .12); s.r = (g.z - .5) * .12; return s; }
FrS in_cork(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){ FrS s = in_flat(); vec2 p = uv / .0042; float k = 1. - smoothstep(.3, 1., fw / .0042), n = in_n(p) * .6 + in_n(p * 2.7) * .4; s.c = mix(vec3(1.), mix(vec3(.55, .48, .42), vec3(1.25, 1.2, 1.1), smoothstep(.3, .75, n)), k * .8); s.n = vec2(n - .5) * .3 * k; return s; }
/** Glazed tiles with grout; p = size in units of 0.4 m. */
FrS in_tile(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, float size, float row){ vec2 z = vec2(size, size * row), q = uv / z; q.x += row < 1. ? .5 * mod(floor(q.y), 2.) : 0.; vec2 i = floor(q), f = q - i, e = min(f, 1. - f) * z; vec3 h = fr_h3(ivec2(i), seed); float m = min(e.x, e.y), gap = fr_line(m, .0016, fw), so = exp(-max(m - .0016, 0.) / .002) * min(1., .003 / fw); vec2 sg = sign(.5 - f) * vec2(e.x < e.y ? 1. : 0., e.x < e.y ? 0. : 1.); FrS s = in_flat(); s.n = -sg * so * .5 + (h.xy - .5) * .02; s.c = vec3(.92 + .16 * h.z) * mix(vec3(1.), vec3(.55, .53, .5), gap); s.r = gap * .5; s.a = 1. - gap * .35; return s; }
FrS in_leaf(vec2 uv, float par){ FrS s = in_flat(); float mid = abs(uv.y - .5), v = abs(fract(uv.x * 7. - mid * 5.) - .5); s.c = vec3(1. + .28 * (1. - smoothstep(.0, .05, mid)) + .1 * (1. - smoothstep(.02, .14, v))) * (.86 + .2 * uv.x); s.n = vec2((smoothstep(.0, .2, v) - .5) * .12, 0.); return s; }
FrS in_leather(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){ FrS s = in_flat(); vec2 p = uv / .003; float k = 1. - smoothstep(.3, 1., fw / .003), n = in_n(p), m = in_n(p + vec2(.5, 0.)); vec4 g = fr_g(uv + seed, dx, dy, .6); s.n = vec2(n - m, in_n(p + vec2(0., .5)) - n) * .4 * k; s.c = vec3(1. + (g.y - .5) * .3 - .15 * k * (.5 - n)); s.r = (g.z - .5) * .3; return s; }
FrS in_denim(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){ FrS s = in_flat(); const float T = .0016; float k = 1. - smoothstep(.3, 1., fw / T), w = sin((uv.x + uv.y) / T * 6.283); vec4 g = fr_g(uv + seed, dx, dy, .5); s.c = vec3(1. + .22 * w * k) * mix(vec3(1.), vec3(1.5, 1.45, 1.35), smoothstep(.5, .9, g.y) * .35); s.n = vec2(w, w) * .12 * k; return s; }`;

/** Goes in after three's own environment code. */
const MIRROR = /* glsl */`
/** The room seen in a surface: the cube was taken from one point, so shift it by where the reflected ray meets the walls. */
vec3 in_mirror(vec3 N, vec3 V, float rough, vec3 wp){
  vec3 r = reflect(-V, N); r = normalize(mix(r, N, rough * rough * rough * rough)); vec3 iv = 1. / (r + vec3(1e-5)), a = (uInMax - wp) * iv, b = (uInMin - wp) * iv, m = max(a, b); float d = clamp(min(min(m.x, m.y), m.z), .05, 60.); vec3 q = wp + r * d - uInEye;
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
  return textureLod(envMap, normalize(mix(q, r * length(q), rough * .5)), roughnessToMip(rough)).rgb;
#else
  return vec3(0.);
#endif
}`;

const CODE = /* glsl */`{
  int S = int(vInM.x + .5); float P = vInM.y / 255.; mtSeed = floor(vInM.z + .5); diffuseColor.rgb = vInC.rgb; float base = 0.; vec2 u = mtUv; bool own = false;
  if (S == 0) mtS = in_paint(${'mtUv, mtDx, mtDy, mtFw, mtSeed'}); else if (S == 1) { mtS = fr_wood(mtUv, mtDx, mtDy, mtFw, mtSeed, 9., P); mtS.n *= .5; mtS.c = mix(vec3(1.), mtS.c, .92); base = .62; } else if (S == 2) mtS = in_planks(mtUv, mtDx, mtDy, mtFw, mtSeed, .092); else if (S == 3) { mtS = fr_fabric(mtUv, mtDx, mtDy, mtFw, mtSeed, 0.); mtS.c = mix(vec3(1.), mtS.c, .42) * 1.03; /* washed now and then */ base = .92; }
  else if (S == 4) mtS = in_carpet(mtUv, mtDx, mtDy, mtFw, mtSeed); else if (S == 5) mtS = in_knit(mtUv, mtDx, mtDy, mtFw, mtSeed); else if (S == 6) { mtS = fr_metal(mtUv, mtDx, mtDy, mtFw, mtSeed, 0.); mtS.c = mix(vec3(1.), mtS.c, .5); mtS.r *= .45; mtMetal = P; } else if (S == 7) { mtS = in_flat(); vec4 g = fr_g(mtUv + mtSeed, mtDx, mtDy, .7); mtS.r = (g.z - .5) * .16; mtS.c = vec3(1. + (g.y - .5) * .05); }
  else if (S == 8) { mtS = in_flat(); vec4 g = fr_g(mtUv + mtSeed, mtDx, mtDy, .3); mtS.n = (g.yz - .5) * .05; } else if (S == 9) mtS = in_card(mtUv, mtDx, mtDy, mtFw, mtSeed); else if (S == 10 || S == 21) { mtS = in_flat(); diffuseColor.rgb *= texture2D(uInArt, mtUv, uEnv[12].z).rgb; if (P > .5 && S == 10) { vec2 q = mtUv * vec2(90., 128.) * 8.; float k = 1. - smoothstep(.3, 1.2, length(fwidth(q))); mtS.n = vec2(sin(q.x * 6.283), sin(q.y * 6.283)) * .3 * k; mtS.c = vec3(1. - .16 * k * (.5 + .5 * sin(q.x * 6.283) * sin(q.y * 6.283))); } if (S == 21) { mtEmit = diffuseColor.rgb * P * uInGlow.y; diffuseColor.rgb = vec3(.02); } }
  else if (S == 11) mtS = in_leaf(mtUv, P); else if (S == 12) mtS = in_tile(mtUv, mtDx, mtDy, mtFw, mtSeed, .05 + .35 * floor(P * 16.) / 16., fract(P * 16.) > .5 ? .5 : 1.); else if (S == 13) { mtS = fr_concrete(mtUv, mtDx, mtDy, mtFw, mtSeed, vec2(0.)); mtS.n *= .5; base = .86; } else if (S == 14) { mtS = fr_terrazzo(mtUv, mtDx, mtDy, mtFw, mtSeed); base = .26; } else if (S == 15) { mtS = fr_marble(mtUv, mtDx, mtDy, mtFw, mtSeed); base = .22; }
  else if (S == 16) { mtS = fr_brick(mtUv, mtDx, mtDy, mtFw, mtSeed, vec2(.2125, .0765)); base = .88; } else if (S == 17) mtS = in_cork(mtUv, mtDx, mtDy, mtFw, mtSeed); else if (S == 18) { mtS = in_flat(); mtEmit = vInC.rgb * P * uInGlow.x; } else if (S == 19) { mtS = in_flat(); float l = fract(mtUv.x / .0012), k = 1. - smoothstep(.3, 1., mtFw / .0012); mtS.c = vec3(1. - .25 * k * step(.7, l)); } else if (S == 20) mtS = in_leather(mtUv, mtDx, mtDy, mtFw, mtSeed);
  else if (S == 22) { if (P > .5) mtS = fr_ashlar(mtUv, mtDx, mtDy, mtFw, mtSeed, vec2(.62, .30), .5); else { mtS = fr_dressed(mtUv, mtDx, mtDy, mtFw, mtSeed, .22); mtS.c = mix(vec3(1.), mtS.c, .7); } base = .9; } else if (S == 23) mtS = in_parquet(mtUv, mtDx, mtDy, mtFw, mtSeed); else if (S == 24) mtS = in_denim(mtUv, mtDx, mtDy, mtFw, mtSeed); else mtS = in_flat();
  mtS.r = clamp(vInC.a + (mtS.r - base), .05, 1.);
  mtShade = smoothstep(.0, .07, dot(mtWn, uEnv[0].xyz)); mtGloss = mtShade; /* light that only grazes a wall turns into glitter */
}`;

const strip = (src: string) => { const a = src.indexOf('#if ( NUM_POINT_LIGHTS > 0 )'), b = src.indexOf('#if ( NUM_SUN_LIGHTS'), c = src.indexOf('#if ( NUM_DIR_LIGHTS'); const e = b > 0 ? b : c; return a > 0 && e > a ? src.slice(0, a) + src.slice(e) : src; };

/** Builds the material. `g.env.uniforms.uWet` is replaced by a constant: it does not rain in here. */
export function roomMaterial(g: Game): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0 }); m.name = 'interior'; m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, ROOM);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aCol; attribute vec4 aMat; attribute vec4 aSky; attribute vec4 aLamp; attribute vec4 aSunA; attribute vec4 aSunB; varying vec4 vInC; varying vec3 vInM; varying vec3 vInE; uniform vec3 uInSky; uniform vec3 uInLamp; uniform vec3 uInAcc; uniform vec3 uInSun; uniform vec4 uInHour[ 2 ]; uniform vec4 uInRange;`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
{ vec3 c = aCol.rgb; vInC = vec4(c * (c * (c * .305306011 + .682171111) + .012522878), aCol.a); vInM = aMat.xyz; vec3 k = aSky.rgb, l = aLamp.rgb; vec4 a = aSunA * aSunA, b = aSunB * aSunB; vInE = k * k * uInRange.x * uInSky + l * l * uInRange.y * uInLamp + aSky.a * aSky.a * uInRange.z * uInAcc + (dot(a, uInHour[ 0 ]) + dot(b, uInHour[ 1 ])) * uInRange.w * uInSun; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', () => strip(THREE.ShaderChunk.lights_fragment_begin))
      .replace('#include <lights_physical_pars_fragment>', () => `#include <lights_physical_pars_fragment>\n${MIRROR}`)
      .replace('#include <lights_fragment_maps>', /* glsl */`
#if defined( RE_IndirectDiffuse )
irradiance += vInE;
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
{ vec3 N = normalize((vec4(normal, 0.) * viewMatrix).xyz), V = normalize(cameraPosition - vMtWp); float lit = dot(vInE, vec3(.2126, .7152, .0722)) / max(uInMean, 1e-4); float open = clamp(lit * 1.2, .12, 1.); open = mix(open, sqrt(open), metalnessFactor); radiance += in_mirror(N, V, material.roughness, vMtWp) * mix(1., open, .35 + .65 * material.roughness) + vInE * (.12 * metalnessFactor); }
#endif`);
  };
  return applySurface(g, m, { id: 'interior', blocks: `${MASONRY}\n${TIMBER}\n${METALS}\n${FINISHES}\n${INDOOR}`, code: CODE, uniforms: { uWet: NIL } }, { seed: '0.', weather: 0, porous: 0 });
}

/** Window panes show the real view outside (view.ts), shifted for where you stand. Beyond the edge of the picture it dissolves instead of smearing. Mirrors use the same program (mirror.ts). */
export function paneMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'interior window', uniforms: { tView: { value: null }, uMat: { value: new THREE.Matrix4() }, uMid: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uFar: { value: 28 }, uSoft: { value: 0 }, uDirt: { value: 1 } },
    vertexShader: `varying vec3 vP; varying vec3 vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vP; varying vec3 vN; uniform sampler2D tView; uniform mat4 uMat; uniform vec3 uMid; uniform vec3 uGain; uniform float uFar; uniform float uSoft; uniform float uDirt;
void main(){ vec3 d = normalize(vP - cameraPosition); vec3 p = vP - uMid + d * uFar; vec4 q = uMat * vec4(p, 1.); vec2 n = q.xy / max(q.w, .01); float over = max(max(abs(n.x), abs(n.y)) - .985, q.w <= .02 ? 2. : 0.); vec2 uv = clamp(n * .5 + .5, .004, .996); if (q.w <= .02) uv = vec2(.5, .7); vec3 c = textureLod(tView, uv, over > 0. ? min(7., 2.5 + over * 9.) : uSoft).rgb * uGain; float f = pow(1. - abs(dot(d, vN)), 5.); gl_FragColor = vec4(c * (.93 - .5 * f * uDirt), 1.); }`,
  });
}
