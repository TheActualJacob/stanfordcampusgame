/** Palette for the hand-modelled sites: material keys used by the builders → three.js materials. Stone, tile, wood and metal come from the shared library. */
import * as THREE from 'three';
import type { Game } from '../../core/types';
import { material, type MaterialName, type MaterialOptions } from '../../materials/index';
import { applySurface } from '../../materials/patch';
import { SKYLINE } from '../../materials/rooms';
import { FINISHES, MASONRY, METALS } from '../../materials/glsl';
import { lampLit } from './lights';
import { SPECIAL } from './special';
import type { Builder } from './kit/builder';

export interface Look { mat: THREE.Material; /** What the vertex colour is for: tint, special data or nothing. */ data: 'color' | 'aData' | null; cast: boolean; receive: boolean; /** Linear colour used in the distant version; null = left out. */ far: [number, number, number] | null; /** Draw order for see-through surfaces. */ order?: number }
type Lib = { lib: MaterialName; /** Wanted surface colour, sRGB. */ hex?: number; o?: MaterialOptions };

/** `hex` means "this is the colour I see in photos"; the tint that gets the shared material there is worked out below. */
const LIB: Record<string, Lib> = {
  stucco: { lib: 'stucco', hex: 0xd2b893 }, stuccopale: { lib: 'stucco', hex: 0xd6c9ae, o: { seed: 3 } }, stuccowarm: { lib: 'stucco', hex: 0xcaae83, o: { seed: 5 } },
  trim: { lib: 'sandstone_trim', hex: 0xcfb990 }, caststone: { lib: 'sandstone_trim', hex: 0xc9b392, o: { seed: 2 } }, ashlar: { lib: 'sandstone_ashlar' }, ashlarpale: { lib: 'sandstone_ashlar', hex: 0xcdb992, o: { seed: 4 } }, rough: { lib: 'sandstone_rough' }, limestone: { lib: 'sandstone_ashlar', hex: 0xc9bda3, o: { seed: 8, weather: .6 } },
  concrete: { lib: 'concrete' }, standfloor: { lib: 'concrete', hex: 0x9f988c, o: { seed: 12, weather: .7 } }, stepedge: { lib: 'concrete_smooth', hex: 0xb9b19f, o: { seed: 13, weather: .5 } }, concretefine: { lib: 'concrete_smooth' }, buff: { lib: 'concrete_smooth', hex: 0xb9a98a, o: { seed: 6 } }, plaster: { lib: 'plaster_white' }, exposed: { lib: 'concrete', hex: 0x9b958a, o: { seed: 9 } },
  aggregate: { lib: 'concrete', hex: 0x97918a, o: { seed: 4 } },
  mulch: { lib: 'stucco', hex: 0x5a3527, o: { seed: 11, weather: 0 } },
  tile: { lib: 'roof_tile' }, clay: { lib: 'stucco', hex: 0x9d6047, o: { seed: 7, weather: .8 } }, roofflat: { lib: 'roof_flat' },
  soffit: { lib: 'wood_dark' }, fascia: { lib: 'wood_dark', hex: 0x4b3323 }, door: { lib: 'wood_door' }, teak: { lib: 'wood_light', hex: 0x9a7350 }, wood: { lib: 'wood_light' },
metal: { lib: 'metal_dark' }, steel: { lib: 'metal_brushed' }, copper: { lib: 'copper_green' }, bronze: { lib: 'bronze' },
  paver: { lib: 'paver_stone' }, paverbrick: { lib: 'paver_brick' }, brick: { lib: 'brick_red' }, terrazzo: { lib: 'terrazzo' }, marble: { lib: 'marble' }, fabric: { lib: 'fabric' },
};
/** Painted metal and cloth in any colour (the shared ones can only be tinted darker): colour, roughness, kind. */
const PAINT: Record<string, [number, number, ('paint' | 'cloth')?]> = {
  frame: [0x3b322a, .5], framegreen: [0x39463f, .5], frametan: [0xa4977e, .5], framered: [0x7a3228, .45], framewhite: [0xc9c8c2, .45], gutter: [0x5c4333, .5], metalwhite: [0xd4d5d1, .42], membrane: [0xbfc0bc, .8], bronzepaint: [0x3a2a22, .45], maroonmetal: [0x57302a, .55], shellseam: [0x857a68, .6], skyblue: [0x5f9fb4, .5], dishwhite: [0xc4c3bb, .5], stationcream: [0xd8c9a0, .7], granitered: [0x7a4338, .25], stationred: [0x7c3a30, .6], glassblock: [0xa9b4b0, .25], metalgrey: [0x8d9296, .45], metalblue: [0x9fb0b8, .5], zinc: [0xa9a59a, .55], maroon: [0x6e2622, .42], yellow: [0xc79a2c, .6], alu: [0xb9bab7, .38], orange: [0xb5521c, .6], gold: [0xb58a34, .42], rust: [0x6a3a22, .9], roofgrey: [0x7c858b, .5], bluegrey: [0x66736e, .42], black: [0x1c1d1f, .5],
  fabricwhite: [0xddd6c8, .92, 'cloth'], fabricred: [0x86302a, .92, 'cloth'], fabricgreen: [0x3f5a48, .92, 'cloth'], fabricblue: [0x33506b, .92, 'cloth'],
};
const OWN = 500;
/** Dressed stones of the bigger buildings: colour, block length and height (0 = no joints), relief 0 sawn .. 1.4 rock-faced, seed, weathering. */
const STONE: Record<string, [number, number, number, number, number, number]> = {
  mstone: [0xc3ae84, 1.15, .46, .22, 1, .8], mdrum: [0xc3ae84, 0, 0, .5, 2, .8], mbase: [0xb39d74, 1.3, .52, .85, 3, 1], mtrim: [0xd2c8b4, 0, 0, .4, 4, .7],
  hstone: [0xf2dfba, .92, .46, .2, 5, .3], hband: [0xcdc3b0, 0, 0, .4, 6, .6], gbase: [0xcfb27c, .74, .36, 1.0, 7, .8], gtrim: [0xcdb588, 0, 0, .5, 8, .7],
  // memorials: pale grey granite
  granite: [0xa3a5a6, 1.45, .7, .12, 14, .45], granitefine: [0xa9abab, 0, 0, .14, 15, .45],
  // concert hall and alumni center
  shell: [0xcbbfa8, 0, 0, .18, 9, .35], bstone: [0xc3b496, 1.2, .6, .3, 10, .6], precast: [0xc4b096, 0, 0, .22, 11, .55],
};
function stone(g: Game, key: string): Look { const [hex, w, h, r, seed, weather] = STONE[key], D = 'mtUv, mtDx, mtDy, mtFw, mtSeed', m = new THREE.MeshStandardMaterial({ color: hex, roughness: .9, metalness: 0, vertexColors: true }); m.name = `lm2-${key}`; lampLit(g, applySurface(g, m, { id: `lm2-stone-${w}-${h}-${r}`, blocks: w ? MASONRY : FINISHES, code: w ? `mtS = fr_ashlar(${D}, vec2(${w.toFixed(2)}, ${h.toFixed(2)}), ${r.toFixed(2)});` : `mtS = fr_dressed(${D}, ${r.toFixed(2)});` }, { seed: `${(OWN + seed).toFixed(1)}`, weather, porous: 1 })); return { mat: m, data: 'color', cast: true, receive: true, far: [m.color.r * .92, m.color.g * .92, m.color.b * .92] }; }
const NOCAST = new Set(['paver', 'paverbrick', 'aggregate', 'mulch', 'turf', 'gravel', 'standfloor', 'stepedge', 'frame', 'framegreen', 'frametan', 'framewhite', 'roofflat']);

/** Window glass: sky reflection over a room drawn by tracing the view ray into a box. aData = [random, share lit at night, random, room size]. */
function glass(g: Game): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .05, metalness: 0 }); m.name = 'lm2-glass';
  return applySurface(g, m, { id: 'lm2-glass', blocks: SKYLINE, vertexPars: 'attribute vec4 aData; varying vec4 vData;', vertexMain: 'vData = aData;', fragmentPars: 'varying vec4 vData;', uniforms: { uNight: g.env.uniforms.uNight }, code: /* glsl */ `{
  vec3 V = normalize(mtWp - cameraPosition), T = normalize(vec3(mtWn.z, 0., -mtWn.x) + 1e-5); vec3 rd = vec3(dot(V, T), V.y, max(.04, -dot(V, mtWn)));
  float big = step(.8, vData.w); vec2 cell = mix(vec2(4.4, 3.3), vec2(27., 7.5), big); float D = mix(5.5, 11., big); vec2 q = (mtUv - vec2(0., big * (vData.w - .805) / .19 * 7.5)) / cell, id = floor(q), f = (q - id) * cell; vec3 h = fr_h3(ivec2(id) + ivec2(int(vData.x * 7.) * 31, 0), 5.);
  vec3 inv = 1. / (rd + sign(rd) * 1e-4); vec3 t = vec3((step(0., rd.x) * cell.x - f.x) * inv.x, (step(0., rd.y) * cell.y - f.y) * inv.y, D * inv.z); float tt = min(t.x, min(t.y, t.z)); vec3 p = vec3(f, 0.) + rd * tt;
  vec3 wall = mix(vec3(.55, .48, .38), vec3(.62, .62, .6), h.x), c; float glow = 0.;
  if (tt == t.y) { if (rd.y > 0.) { c = vec3(.72); vec2 l = abs(fract(vec2(p.x / 1.9, p.z / 1.8)) - .5); glow = (1. - smoothstep(.16, .2, l.x)) * (1. - smoothstep(.33, .37, l.y)); } else c = mix(vec3(.24, .17, .11), vec3(.2, .2, .21), step(.5, h.y)); }
  else { c = wall * (tt == t.x ? .8 : 1.); float y = p.y, x = tt == t.x ? p.z : p.x; vec3 k = fr_h3(ivec2(int(floor(x / .85)), int(id.x) + 7), 9.); if (y < 1.05 + k.x * .9) c = mix(vec3(.16, .11, .08), vec3(.32, .22, .15), k.y) * (.7 + .3 * step(.06, fract(y / .36))); else if (k.z > .72 && y < 2.3) c = mix(vec3(.18, .25, .32), vec3(.5, .3, .16), k.x) * .8; }
  if (big > .5) { // lobby or hall: timber wall with doorways and pictures, columns, low seats, pendant lamps
    if (tt == t.z) { float bay = floor(p.x / 3.6), bx = abs(fract(p.x / 3.6) - .5) * 3.6, sx = p.x / .24, fade = smoothstep(.03, .1, mtFw * 2.); vec3 k = fr_h3(ivec2(int(bay), int(id.y) + 3), 11.);
      vec3 wood = mix(vec3(.27, .15, .075), vec3(.37, .22, .115), fr_h3(ivec2(int(floor(sx)), 3), 9.).x) * mix(.5 + .5 * smoothstep(.02, .16, fract(sx)), .92, fade); c = k.x > .4 ? wood : wall * .85;
      if (k.y > .6 && bx < .95 && p.y < 2.5) c = bx < .85 && p.y < 2.4 ? vec3(.045, .04, .035) : vec3(.16, .1, .06); else if (k.z > .45 && bx < 1.1 && abs(p.y - 2.1) < .75) c = bx < 1. && abs(p.y - 2.1) < .65 ? mix(vec3(.14, .24, .36), vec3(.6, .33, .15), k.x) * (.7 + .6 * smoothstep(-.6, .6, p.y - 2.1 + (k.y - .5) * p.x)) : vec3(.08); c *= .55 + .6 * smoothstep(5.5, 2., p.y); }
    float a = 5.2 * inv.z; if (a < tt) { vec3 e = vec3(f, 0.) + rd * a; float cx = (fract(e.x / 4.5) - .5) * 4.5; if (abs(cx) < .24) { c = vec3(.66, .6, .5) * (.45 + .55 * sqrt(1. - cx * cx / .0576)); p = e; glow = 0.; } }
    a = 3.6 * inv.z; if (a < tt) { vec3 e = vec3(f, 0.) + rd * a; float sl = floor(e.x / 2.3); vec3 k = fr_h3(ivec2(int(sl), 21), 13.); float cx = abs(fract(e.x / 2.3) - .5) * 2.3; if (k.x > .5 && e.y > 0. && e.y < (cx > .68 ? .62 : .8) && cx < .85) { c = mix(vec3(.3, .1, .07), vec3(.13, .19, .2), step(.5, k.y)) * (e.y < .42 ? 1. : .8); p = e; glow = 0.; } }
    a = 2.6 * inv.z; if (a < tt) { vec3 e = vec3(f, 0.) + rd * a; vec2 o = vec2((fract(e.x / 2.6) - .5) * 2.6, e.y - 3.35); if (length(o) < .17) { c = vec3(1.); p = e; glow = .3 + uNight; } else if (abs(o.x) < .012 && o.y > 0.) c = vec3(.05); }
  }
  float fall = exp(-p.z * .24); float lit = step(h.z, vData.y) * smoothstep(.12, .75, uNight), day = 1. - uNight; vec3 warm = mix(vec3(1., .66, .34), vec3(1., .84, .62), h.y);
  // roller shades pulled part of the way
  float drop = vData.z > .62 && big < .5 ? .8 + 1.5 * fract(vData.z * 13.) : -9.; float shade = smoothstep(cell.y - drop - .02, cell.y - drop + .02, f.y); vec3 cloth = vec3(.62, .58, .5);
  vec3 seen = c * (.022 + .095 * fall); mtShade = .16; mtS.c = mix(seen, cloth * .3, shade) * mix(1., .5, uNight); mtEmit = mix(c * (.20 + .45 * exp(-p.z * .1)) + glow * 2.4, cloth * .7, shade) * warm * lit * .34 + glow * .22 * day * (1. - shade) * step(h.z, .45);
  mtS.r = .05; mtF0 = .07; mtWeather = 0.; mtMirror = fr_skyline(mtWp, reflect(V, mtWn), mtH); vec4 gg = fr_g(mtUv, mtDx, mtDy, 1.7); mtS.n = (gg.yz - .5) * .014;
}` }, { weather: 0, porous: 0 });
}
function paint(g: Game, hex: number, rough: number, kind: string): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 0, vertexColors: true, side: kind === 'cloth' ? THREE.DoubleSide : THREE.FrontSide }); m.name = `lm2-${kind}`;
  return lampLit(g, applySurface(g, m, { id: `lm2-${kind}`, blocks: METALS, code: kind === 'cloth' ? 'mtS = fr_fabric(mtUv, mtDx, mtDy, mtFw, mtSeed, 0.);' : `mtS = fr_metal(mtUv, mtDx, mtDy, mtFw, mtSeed, 0.); mtS.r += ${kind === 'fold' ? 'vColor.a' : 'roughness'};` }, { weather: kind === 'cloth' ? 0 : .18, porous: kind === 'cloth' ? .8 : .2 }));
}
function dark(): THREE.Material { const m = new THREE.MeshStandardMaterial({ color: 0x17120f, roughness: 1 }); m.name = 'lm2-dark'; return m; }

/** Variants of the shared materials with seeds nobody else asks for: these are ours to extend. */
const mine = new WeakSet<THREE.Material>();
function own(g: Game, m: THREE.MeshStandardMaterial) { if (!mine.has(m)) { mine.add(m); if (!/^roof/.test(m.name)) lampLit(g, m); } return m; }

/** Plain paints differ only in colour, so they share two materials (with and without shadow): vertex colour = paint colour, alpha = roughness. */
/** Is this one of the plain paints that near models fold into one material? */
export const folds = (k: string): boolean => !!PAINT[k] && !PAINT[k][2];
export function foldPaint(b: Builder) { for (const _ of folding(b)); }
/** The same, a material at a time. */
export function* folding(b: Builder): Generator<void> {
  for (const [k, q] of [...b.bufs]) { const p = PAINT[k]; if (!folds(k)) continue; yield; const c = new THREE.Color(p[0]), to = NOCAST.has(k) ? 'paintflat' : 'paint', o = b.buffer(to), s = o.n; for (const v of q.pos) o.pos.push(v); for (const v of q.nor) o.nor.push(v); for (const v of q.uv) o.uv.push(v); for (let i = 0; i < q.n; i++) o.col.push(c.r * q.col[i * 4], c.g * q.col[i * 4 + 1], c.b * q.col[i * 4 + 2], p[1]); for (const v of q.idx) o.idx.push(s + v); b.bufs.delete(k); }
}
const cache = new Map<string, Look>();
export function look(g: Game, key: string): Look {
  let l = cache.get(key); if (l) return l;
  const special = SPECIAL[key]; if (special) l = special(g);
  else if (key === 'glass') l = { mat: glass(g), data: 'aData', cast: false, receive: true, far: [.05, .06, .065] };
  else if (key === 'paint' || key === 'paintflat') l = { mat: paint(g, 0xffffff, .5, 'fold'), data: 'color', cast: key === 'paint', receive: true, far: null };
  else if (key === 'dark') l = { mat: dark(), data: null, cast: false, receive: true, far: [.02, .02, .02] };
  else if (STONE[key]) l = stone(g, key);
  else if (PAINT[key]) { const [hex, rough, kind] = PAINT[key], m = paint(g, hex, rough, kind ?? 'paint'), c = new THREE.Color(hex); l = { mat: m, data: 'color', cast: !NOCAST.has(key), receive: true, far: [c.r * .92, c.g * .92, c.b * .92] }; }
  else { const d = LIB[key]; if (!d) throw new Error(`landmarks2: no material "${key}"`); let tint: number | undefined;
    if (d.hex !== undefined) { const c = material(g, d.lib).color, w = new THREE.Color(d.hex); tint = new THREE.Color(Math.min(1, w.r / c.r), Math.min(1, w.g / c.g), Math.min(1, w.b / c.b)).getHex(); }
    const m = own(g, material(g, d.lib, { ...d.o, seed: (d.o?.seed ?? 0) + OWN, tint, vertexColors: true })), k = d.lib === 'roof_tile' ? .8 : .92; l = { mat: m, data: 'color', cast: !NOCAST.has(key), receive: true, far: [m.color.r * k, m.color.g * k, m.color.b * k] }; }
  cache.set(key, l); return l;
}
let farMat: THREE.Material | null = null;
/** One material for every distant site: plain vertex colours. */
export function farMaterial(g: Game): THREE.Material { return (farMat ??= lampLit(g, Object.assign(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), { name: 'lm2-far' }))); }
