/** Material per builder slot. Stone, tile, wood and metal are the shared library with three things added per vertex: a tint, sky visibility (dims ambient light only) and the glow of the arcade lanterns at night. */
import * as THREE from 'three';
import type { Game } from '../../core/types';
import { material, type MaterialName, type MaterialOptions } from '../../materials/index';
import { applySurface, type Surface } from '../../materials/patch';
import { FINISHES, METALS } from '../../materials/glsl';
import { LAMP_PITCH } from './kit';
import { TURN } from './frame';
import type { Slot } from './mesh';

const c = Math.cos(TURN).toFixed(6), s = Math.sin(TURN).toFixed(6);
const V_PARS = /* glsl */ `
#ifdef USE_INSTANCING
attribute vec4 iShade; attribute vec4 iLamp;
#endif
attribute vec4 aShade; attribute vec4 aLamp; varying vec4 vShade; varying vec4 vLampP;`;
// instances carry the lamp coordinates of their origin; the offset of each vertex is added here
const V_MAIN = /* glsl */ `
#ifdef USE_INSTANCING
vShade = vec4(aShade.rgb * iShade.rgb * 1.5, aShade.a * iShade.a); { vec3 o = (instanceMatrix * vec4(transformed, 1.)).xyz - instanceMatrix[3].xyz; float ax = iLamp.w < 0. ? 1. : 0.; vLampP = iLamp + vec4(mix(o.x, o.z, ax) / ${(LAMP_PITCH * 64).toFixed(1)}, mix(o.z, o.x, ax) / 32., o.y / 32., 0.); }
#else
vShade = aShade; vLampP = aLamp;
#endif`;
const F_PARS = /* glsl */ `varying vec4 vShade; varying vec4 vLampP; uniform float uNight;
vec3 lmLamps(vec3 n) { // n in world space
  if (uNight < .02 || abs(vLampP.w) < .01) return vec3(0.);
  float a = vLampP.x * 64., k = floor(a + .5), P = ${LAMP_PITCH.toFixed(2)}, sum = 0.; vec3 U = vec3(${c}, 0., ${s}), V = vec3(-${s}, 0., ${c}), A = vLampP.w < 0. ? V : U, B = vLampP.w < 0. ? U : V;
  for (float i = -1.; i < 2.; i++) { vec3 L = -A * (a - k - i) * P - B * vLampP.y * 32. - vec3(0., vLampP.z * 32., 0.); float d2 = dot(L, L), nl = dot(n, L) * inversesqrt(d2 + .01); sum += (max(0., nl * .85 + .15) / (d2 + .35) + .16 / (d2 + 3.)) * smoothstep(130., 40., d2); } // second term: light that has bounced off the opposite wall and the floor
  return vec3(1., .66, .34) * sum * abs(vLampP.w) * 26. * smoothstep(.15, .7, uNight);
}`;
const TINT = 'diffuseColor.rgb = min(diffuseColor.rgb * vShade.rgb * 1.5, vec3(.88));\n#include <lights_physical_fragment>';
const LIGHT = `#include <aomap_fragment>
{ float a = vShade.a; reflectedLight.indirectDiffuse *= a; reflectedLight.indirectSpecular *= a * a; vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz); reflectedLight.directDiffuse += lmLamps(wn) * BRDF_Lambert(diffuseColor.rgb * (1. - metalnessFactor)); }`;

/** Adds tint, sky visibility and lantern light on top of whatever the material already does. */
export function shade<M extends THREE.MeshStandardMaterial>(g: Game, m: M, before: THREE.Material['onBeforeCompile'], key: string): M {
  m.onBeforeCompile = (sh, r) => { before.call(m, sh, r); sh.uniforms.uNight = g.env.uniforms.uNight; sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${V_PARS}`).replace('#include <fog_vertex>', `#include <fog_vertex>\n${V_MAIN}`);
    const own = /uniform float uNight|uniform float[^;]*\buNight\b/.test(sh.fragmentShader); sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${own ? F_PARS.replace(' uniform float uNight;', '') : F_PARS}\nvoid main() {`).replace('#include <lights_physical_fragment>', TINT).replace('#include <aomap_fragment>', LIGHT); };
  m.customProgramCacheKey = () => `${key}|lm2`; return m;
}
/** The shared library material `name`, extended. `relief` scales its bumps: raking evening light is harsh on large walls. `clone()` alone would lose its shader, so the original hook is called through. */
export function lib(g: Game, name: MaterialName, o: MaterialOptions = {}, relief = 1): THREE.MeshStandardMaterial { const base = material(g, name, o), m = new THREE.MeshStandardMaterial(); m.copy(base); m.name = `lm-${name}`; return shade(g, m, (sh, r) => { base.onBeforeCompile(sh, r); if (relief !== 1) sh.fragmentShader = sh.fragmentShader.replace('vec3(mtS.n, 1.)', `vec3(mtS.n * ${relief.toFixed(3)}, 1.)`); }, `${base.customProgramCacheKey()}|${relief}`); }
function own(g: Game, p: THREE.MeshStandardMaterialParameters, sf: Surface, o: { weather?: number; porous?: number; seed?: string } = {}): THREE.MeshStandardMaterial { const m = applySurface(g, new THREE.MeshStandardMaterial(p), sf, o), before = m.onBeforeCompile, key = m.customProgramCacheKey(); m.name = sf.id; return shade(g, m, before, key); }

/** Dark slate and light stone squares laid on the diagonal, with thin joints. */
const FLOOR = /* glsl */ `{ vec2 q = mat2(.7071, .7071, -.7071, .7071) * mtUv / .305, i = floor(q), f = q - i; vec2 e = min(f, 1. - f) * .305; float j = fr_line(min(e.x, e.y), .0035, mtFw), k = mod(i.x + i.y, 2.), fd = fr_fade(mtFw, .305); vec3 h = fr_h3(ivec2(i), 2.); vec4 g1 = fr_g(mtUv, mtDx, mtDy, 1.7), g2 = fr_g(mtUv, mtDx, mtDy, 9.3);
vec3 a = vec3(.088, .088, .090), b = vec3(.245, .226, .196); vec3 t = mix(mix(a, b, .5), mix(a, b, k), fd); t *= mix(1., .82 + .36 * h.x, fd) * (.8 + .4 * g1.x) * (.78 + .44 * g2.x); mtS.c = mix(t, vec3(.16, .145, .125), j * .8); mtS.r = mix(.42, .85, j) + .22 * g2.x - .1 * h.y * fd; mtS.n = (g1.yz - .5) * .03 + (h.yz - .5) * .012 * fd; mtF0 = .045; }`;
/** Window: sky in the glass over a room found by tracing the view ray into a box. vLampP = [width / 8, height / 8, random, style / 8]; vMtUv 0..1 over the pane. Styles: 0 small lights in lead bars, 1 lunette, 2 fanlight, 3 hall, 7 a whole group seen from afar. */
const GLASS = /* glsl */ `{
  vec4 dt = vLampP; vec2 sz = dt.xy * 8., p2 = vMtUv * sz; float style = floor(dt.w * 8. + .5), hall = style == 3. ? 1. : 0.; vec3 h = fr_h3(ivec2(int(dt.z * 997.), int(dt.z * 7919.)), 4.);
  vec3 V = normalize(mtWp - cameraPosition), T = normalize(vec3(mtWn.z, 0., -mtWn.x) + 1e-5), rd = vec3(dot(V, T), V.y, max(.05, -dot(V, mtWn))); vec3 room = mix(vec3(4.6, 3.6, 5.), vec3(12., 9., 14.), hall); vec3 ro = vec3(mod(dt.z * 31. + p2.x, room.x), clamp(1.1 + p2.y * (1. - .4 * hall), .1, room.y - .1), 0.); vec3 inv = 1. / (rd + sign(rd) * 1e-4); vec3 tv = vec3((step(0., rd.x) * room.x - ro.x) * inv.x, (step(0., rd.y) * room.y - ro.y) * inv.y, room.z * inv.z); float tt = min(tv.x, min(tv.y, tv.z)); vec3 q = ro + rd * tt;
  vec3 wall = mix(vec3(.50, .42, .31), vec3(.56, .54, .48), h.x), col; float lampG = 0.; if (tt == tv.y) { if (rd.y > 0.) { col = vec3(.30, .21, .13); vec2 l = abs(fract(q.xz / vec2(2.3, 2.5)) - .5); lampG = 1. - smoothstep(.10, .16, length(l)); } else col = vec3(.20, .13, .08); } else { col = wall * (tt == tv.x ? .8 : 1.); float x = tt == tv.x ? q.z : q.x; vec3 k = fr_h3(ivec2(int(floor(x / .8)), int(h.y * 99.)), 9.); if (q.y < 1.2 + k.x * 1.6) col = mix(vec3(.17, .10, .06), vec3(.34, .21, .13), k.y) * (.65 + .35 * step(.08, fract(q.y / .37))); }
  float fall = exp(-q.z * .22), lit = step(h.z, .55 + .3 * hall) * smoothstep(.1, .7, uNight); vec3 warm = mix(vec3(1., .69, .37), vec3(1., .86, .66), h.y);
  float shadeLine = h.y > .55 && hall < .5 ? sz.y * (.35 + .5 * h.x) : 99., cloth = smoothstep(shadeLine - .01, shadeLine + .01, p2.y); vec3 seen = mix(col * (.05 + .22 * fall), vec3(.33, .29, .22), cloth); mtEmit = (mix(col * (.18 + .5 * exp(-q.z * .1)) + lampG * 1.2, vec3(.42, .36, .26), cloth) * warm * 1.05) * lit;
  // lead or wood bars
  vec2 cell = style == 7. ? vec2(sz.x / max(1., floor(sz.x / 1.1 + .5)), sz.y / max(1., floor(sz.y / 1.2 + .5))) : sz / max(vec2(1.), floor(sz / vec2(.48, .55) + .5)); vec2 b = abs(fract(p2 / cell + .5) - .5) * cell; float w = style == 7. ? .11 : .016, bar = max(fr_line(b.x, w, mtFw), fr_line(b.y, w, mtFw)); vec2 ed = min(p2, sz - p2); if (style != 1. && style != 2.) bar = max(bar, fr_line(min(ed.x, ed.y), .035, mtFw));
  vec3 frame = style == 7. ? vec3(.42, .36, .27) : vec3(.075, .055, .04); mtS.c = mix(seen, frame, bar); mtEmit *= 1. - bar; mtS.r = mix(.05 + .05 * h.x, .6, bar); mtF0 = mix(.09, .04, bar); mtWeather = 0.; vec4 gg = fr_g(p2 + h.xy * 9., mtDx * sz, mtDy * sz, 1.3); mtS.n = (gg.yz - .5) * .02 * (1. - bar) + (h.xy - .5) * .012; }`;
/** Relief from the carve atlas: rg normal, b cavity, a height. */
const CARVED = /* glsl */ `{ vec4 t = textureGrad(uCarve, mtUv, mtDx, mtDy); vec2 w = mtUv * 2.; vec4 g = fr_g(w, mtDx * 2., mtDy * 2., 1.3); mtS.n = (t.rg * 2. - 1.) * 1.5 + (g.yz - .5) * .08; mtS.a = mix(.35, 1., t.b); mtS.c = vec3(.80, .76, .70) * mix(vec3(.58, .53, .48), vec3(1.08), t.b) * (.88 + .24 * g.x); mtShade = mix(.55, 1., t.b); mtS.r = .88; }`;
/** Glass and gold tesserae: the painting gives the colour per tile, alpha is where the gold is. */
const MOSAIC = /* glsl */ `{ const float S = .026; vec2 q = mtUv / S; vec4 wob = fr_g(mtUv, mtDx, mtDy, .9); q += (wob.yz - .5) * 1.4; vec2 i = floor(q), f = q - i; float fd = fr_fade(mtFw, S); vec2 cuv = mix(mtUv, (i + .5) * S, fd); vec2 st = cuv / uMosaicSize, dx = mtDx / uMosaicSize, dy = mtDy / uMosaicSize; vec4 t = textureGrad(uMosaic, st, dx, dy); t.rgb = pow(t.rgb, vec3(2.2)); vec3 h = fr_h3(ivec2(i), 6.); vec2 e = min(f, 1. - f) * S; float j = fr_line(min(e.x, e.y), .0011, mtFw) * fd; float gold = t.a; vec4 g2 = fr_g(mtUv, mtDx, mtDy, 5.1);
vec3 col = t.rgb * mix(1., .60 + .80 * h.x, fd) * (.74 + .52 * g2.x) * mix(vec3(1.), .86 + .28 * h.zyx, fd); mtS.c = mix(col, vec3(.20, .17, .13), j); mtS.n = (h.yz - .5) * mix(.03, .16, fd) + (g2.yz - .5) * .03; mtMetal = gold * .42 * (1. - j); mtS.r = mix(mix(.34, .30, gold) + .15 * h.y * fd, .9, j); mtF0 = .05; mtWeather = .15; mtEmit = t.rgb * uNight * .10; }`;
const STAINED = /* glsl */ `{ vec4 t = textureGrad(uStained, mtUv, mtDx, mtDy); t.rgb = pow(t.rgb, vec3(2.2)); vec3 h = fr_h3(ivec2(floor(mtUv * 60.)), 3.); mtS.c = mix(vec3(.05), t.rgb * .13, t.a); mtS.r = mix(.6, .13, t.a); mtF0 = .08; mtS.n = (h.yz - .5) * .05 * t.a; mtEmit = t.rgb * t.a * (uNight * 1.15 + .02); mtWeather = 0.; }`;

/** Flower carpet: blossoms scattered over leaves. Far away it settles to the mixed colour. uv.x above 500 marks modelled flowers, which keep their vertex colour. */
const PETAL = /* glsl */ `{ mtS.r = .62; if (mtUv.x < 500.) { const float C = .085; vec2 q = mtUv / C, i0 = floor(q); float best = 9.; vec3 bh = vec3(.5); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = i0 + vec2(x, y); vec3 h = fr_h3(ivec2(c), 17.); vec2 r = q - c - h.xy; float a = atan(r.y, r.x), d = length(r) / (.50 + .10 * cos(a * 5. + h.z * 6.)); if (h.z < .80 && d < best) { best = d; bh = h; } } vec4 v = fr_g(mtUv, mtDx, mtDy, .5), w = fr_g(mtUv, mtDx, mtDy, 2.9); float fd = fr_fade(mtFw, C), on = mix(.52, smoothstep(1.05, .85, best), fd); vec3 leaf = vec3(.055, .090, .024) * (.5 + v.x); mtShade *= 1.; mtS.c = mix(leaf / max(vShade.rgb * 1.5, vec3(.02)), vec3((.62 + .5 * bh.x) * mix(1., .55 + .5 * smoothstep(.1, .5, best), fd)), on) * (.8 + .4 * w.y); mtS.n = (v.yz - .5) * .9 * fd + (bh.yz - .5) * .5 * fd * on; mtS.a = mix(.45, 1., on); } else mtS.c = vec3(1.); }`;

/** Court paving: small unit pavers in straight courses, uneven wear and stains over many metres, shallow puddles in the rain. */
const PAVER = /* glsl */ `{ mtS = fr_paver(mtUv, mtDx, mtDy, mtFw, mtSeed, vec2(.225, .112), .5, 2.); vec4 a = fr_g(mtUv, mtDx, mtDy, 11.), b = fr_g(mtUv.yx, mtDx.yx, mtDy.yx, 37.), d = fr_g(mtUv + 7.3, mtDx, mtDy, 3.1); mtS.c *= (.80 + .24 * a.x + .18 * b.x) * mix(vec3(1.05, 1., .95), vec3(.96, 1., 1.04), b.y); mtS.c *= 1. - .22 * smoothstep(.62, .85, d.z * .6 + a.w * .4); mtS.r = min(1., mtS.r + .06);
if (uWet > 0.) { float pool = smoothstep(.56, .66, a.y * .55 + b.z * .45) * smoothstep(.35, .9, uWet); mtS.n *= 1. - pool; mtS.c *= 1. - .45 * pool; mtS.r = mix(mtS.r, .06, pool); } }`;

export interface Art { carve: THREE.Texture; mosaic: THREE.Texture; stained: THREE.Texture }
const blank = (r: number, g: number, b: number, a: number) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); t.needsUpdate = true; return t; };
export const art: { [k in keyof Art]: { value: THREE.Texture } } = { carve: { value: blank(128, 128, 220, 128) }, mosaic: { value: blank(190, 150, 70, 255) }, stained: { value: blank(120, 90, 60, 255) } };
export const mosaicSize = { value: new THREE.Vector2(1, 1) };

/** Which slots throw shadows. */
export const CASTS: Record<Slot, boolean> = { wall: true, smooth: true, trim: true, carve: false, tile: true, wood: true, glass: true, floor: false, pale: true, metal: true, mosaic: false, stained: false, flat: true, marble: true, bronze: true, plant: true, glow: false, rock: false, petal: false, paver: false };
const cache = new Map<Slot, THREE.Material>();
export function slotMaterial(g: Game, k: Slot): THREE.Material {
  let m = cache.get(k); if (m) return m; const N = { value: 1 }; void N;
  switch (k) {
    case 'wall': m = lib(g, 'sandstone_ashlar', { seed: 11 }, .5); break;
    case 'smooth': m = lib(g, 'sandstone_ashlar', { seed: 23, scale: .72, weather: .8 }, .3); break;
    case 'trim': m = lib(g, 'sandstone_trim', { seed: 5 }, .55); break;
    case 'pale': m = lib(g, 'concrete_smooth', { tint: 0xfff0d2, seed: 7 }); break;
    case 'tile': m = lib(g, 'roof_tile'); break;
    case 'flat': m = lib(g, 'roof_flat'); break;
    case 'wood': m = lib(g, 'wood_dark'); break;
    case 'metal': m = lib(g, 'metal_painted'); break;
    case 'marble': m = lib(g, 'marble'); break;
    case 'bronze': m = lib(g, 'bronze'); break;
    case 'rock': m = own(g, { color: 0xc0a984, roughness: .92 }, { id: 'lm-rock', blocks: FINISHES, code: 'mtS = fr_dressed(mtUv * 1.35, mtDx * 1.35, mtDy * 1.35, mtFw, mtSeed, 1.7); mtS.n *= .8;' }, { weather: 1 }); break;
    case 'carve': m = own(g, { color: 0xcbb795, roughness: .9 }, { id: 'lm-carve', blocks: '', code: CARVED, fragmentPars: 'uniform sampler2D uCarve;', uniforms: { uCarve: art.carve } }, { weather: .5 }); break;
    case 'floor': m = own(g, { color: 0xffffff, roughness: .5 }, { id: 'lm-floor', blocks: '', code: FLOOR }, { weather: 0, porous: .8 }); break;
    case 'glass': m = own(g, { color: 0xffffff, roughness: .05 }, { id: 'lm-glass', blocks: '', code: GLASS }, { weather: 0, porous: 0 }); break;
    case 'mosaic': m = own(g, { color: 0xffffff, roughness: .3, metalness: .5 }, { id: 'lm-mosaic', blocks: FINISHES, code: MOSAIC, fragmentPars: 'uniform sampler2D uMosaic; uniform vec2 uMosaicSize;', uniforms: { uMosaic: art.mosaic, uMosaicSize: mosaicSize } }, { weather: .2, porous: 0 }); break;
    case 'stained': m = own(g, { color: 0xffffff, roughness: .15 }, { id: 'lm-stained', blocks: '', code: STAINED, fragmentPars: 'uniform sampler2D uStained;', uniforms: { uStained: art.stained } }, { weather: 0, porous: 0 }); break;
    case 'plant': m = own(g, { color: 0x44562a, roughness: .85 }, { id: 'lm-plant', blocks: METALS, code: `{ vec4 a = fr_g(mtUv, mtDx, mtDy, .55), b = fr_g(mtUv.yx, mtDx.yx, mtDy.yx, .21); mtS.c = vec3(.55 + .9 * a.x * b.x) * mix(vec3(1.), vec3(1.25, 1.1, .7), a.x); mtS.n = (a.yz + b.yz - 1.) * 1.1; mtS.a = .5 + .5 * b.x; mtS.r = .8; }` }, { weather: 0 }); break;
    case 'petal': m = own(g, { color: 0xffffff, roughness: .7 }, { id: 'lm-petal', blocks: '', code: PETAL }, { weather: 0, porous: .3 }); break;
    case 'paver': m = own(g, { color: 0xa5978b, roughness: .9 }, { id: 'lm-paver', blocks: FINISHES, code: PAVER }, { weather: .5, porous: .8 }); break;
    case 'glow': m = own(g, { color: 0xf3e2bd, roughness: .3 }, { id: 'lm-glow', blocks: '', code: 'mtEmit = vec3(1., .74, .42) * 7. * smoothstep(.15, .6, uNight); mtS.r = .25;' }, { weather: 0, porous: 0 }); break;
  }
  cache.set(k, m!); return m!;
}
