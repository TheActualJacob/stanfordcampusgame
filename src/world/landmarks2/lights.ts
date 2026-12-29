/**
 * Lamp light at night without scene lights: every lamp of every site goes into a small world grid (64 m blocks → 4 m cells → the 4 strongest lamps),
 * and our own materials add up those lamps per pixel. Costs nothing by day. No shadows, so keep lamps weak and local.
 */
import * as THREE from 'three';
import type { Game } from '../../core/types';

/** Negative strength = cold white floodlight. */
export type Lamp = [x: number, y: number, z: number, strength: number];
const BLOCK = 64, CELLS = 16, SIDE = 96, X0 = -BLOCK * SIDE / 2, Z0 = X0, ATLAS = 256, reach = (s: number) => 7.5 * Math.sqrt(Math.abs(s));
const idx = page() ? new THREE.DataTexture(new Uint8Array(SIDE * SIDE), SIDE, SIDE, THREE.RedFormat) : null, grid = page() ? new THREE.DataArrayTexture(new Uint16Array(ATLAS * ATLAS * 4 * 4), ATLAS, ATLAS, 4) : null;
if (idx && grid) { idx.needsUpdate = true; idx.unpackAlignment = 1; grid.format = THREE.RGBAFormat; grid.type = THREE.HalfFloatType; grid.needsUpdate = true; }
function page() { return typeof document !== 'undefined'; }

export function setLamps(all: Lamp[]) {
  if (!idx || !grid) return; const slots = idx.image.data as Uint8Array, out = grid.image.data as unknown as Uint16Array, cells = new Map<number, [number, Lamp][]>(); let next = 1; slots.fill(0); out.fill(0);
  for (const l of all) { const R = reach(l[3]), c = BLOCK / CELLS; for (let i = Math.floor((l[0] - R - X0) / c); i <= (l[0] + R - X0) / c; i++) for (let j = Math.floor((l[2] - R - Z0) / c); j <= (l[2] + R - Z0) / c; j++) { const dx = Math.max(0, Math.abs(X0 + (i + .5) * c - l[0]) - c / 2), dz = Math.max(0, Math.abs(Z0 + (j + .5) * c - l[2]) - c / 2), d = dx * dx + dz * dz; if (d > R * R || i < 0 || j < 0 || i >= SIDE * CELLS || j >= SIDE * CELLS) continue; const k = i + j * SIDE * CELLS, a = cells.get(k) ?? []; a.push([Math.abs(l[3]) / (d + 1), l]); cells.set(k, a); } }
  for (const [k, a] of cells) { const i = k % (SIDE * CELLS), j = Math.floor(k / (SIDE * CELLS)), bi = Math.floor(i / CELLS), bj = Math.floor(j / CELLS), b = bi + bj * SIDE; if (!slots[b]) { if (next > 255) { console.warn('[landmarks2] too many lamp blocks'); continue; } slots[b] = next++; } const s = slots[b], x = (s & 15) * CELLS + i % CELLS, y = (s >> 4) * CELLS + j % CELLS, cx = X0 + (i + .5) * BLOCK / CELLS, cz = Z0 + (j + .5) * BLOCK / CELLS; a.sort((p, q) => q[0] - p[0]).slice(0, 4).forEach(([, l], n) => { const o = (x + y * ATLAS + n * ATLAS * ATLAS) * 4; out[o] = THREE.DataUtils.toHalfFloat(l[0] - cx); out[o + 1] = THREE.DataUtils.toHalfFloat(l[1]); out[o + 2] = THREE.DataUtils.toHalfFloat(l[2] - cz); out[o + 3] = THREE.DataUtils.toHalfFloat(l[3]); }); }
  idx.needsUpdate = grid.needsUpdate = true;
}
const f = (v: number) => v.toFixed(1), PARS = /* glsl */ `
uniform sampler2D uLmIdx; uniform highp sampler2DArray uLmGrid; uniform float uLmNight; varying vec3 vLmP;
vec3 lmLamps(vec3 p, vec3 n){
  vec2 q = (p.xz - vec2(${f(X0)}, ${f(Z0)})) / ${f(BLOCK)}; ivec2 b = ivec2(floor(q)); if (b.x < 0 || b.y < 0 || b.x >= ${SIDE} || b.y >= ${SIDE}) return vec3(0.); int s = int(texelFetch(uLmIdx, b, 0).r * 255. + .5); if (s == 0) return vec3(0.);
  ivec2 c = ivec2(fract(q) * ${f(CELLS)}), t = ivec2((s & 15) * ${CELLS}, (s >> 4) * ${CELLS}) + c; vec2 o = vec2(${f(X0)}, ${f(Z0)}) + (vec2(b) + (vec2(c) + .5) / ${f(CELLS)}) * ${f(BLOCK)}; vec3 e = vec3(0.);
  // floodlights belong to the stadium: they reach the bowl and the open upper stands, not the covered concourse
  vec2 sq = p.xz - vec2(761.527, -778.277); sq = vec2(sq.x * 0.67074 + sq.y * 0.74169, sq.y * 0.67074 - sq.x * 0.74169); float fl = abs(sq.x) < 84. && abs(sq.y) < 53.7 ? 1. : p.y > 33. || p.y > 21.9 && n.y > .2 ? 1. : 0.;
  for (int i = 0; i < 4; i++) { vec4 l = texelFetch(uLmGrid, ivec3(t, i), 0); if (l.w == 0.) break; float st = abs(l.w); vec3 d = vec3(o.x + l.x, l.y, o.y + l.z) - p; float r2 = dot(d, d), w = max(0., 1. - r2 / (56.25 * st)); e += (l.w > 0. ? vec3(1., .66, .34) : vec3(.86, .93, 1.) * fl) * st * w * w * (max(0., dot(n, d) * inversesqrt(r2 + 1e-4)) * .93 + .07) / (r2 + .35); }
  return e * 3.9;
}`;
/** Adds lamp light to a material that only this system uses. */
export function lampLit<M extends THREE.MeshStandardMaterial>(g: Game, m: M): M {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m), night = g.env.uniforms.uNight;
  m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.uniforms.uLmIdx = { value: idx }; s.uniforms.uLmGrid = { value: grid }; s.uniforms.uLmNight = night;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLmP;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvLmP = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (uLmNight > .02) totalEmissiveRadiance += diffuseColor.rgb * lmLamps(vLmP, normalize((vec4(normal, 0.) * viewMatrix).xyz)) * uLmNight;'); };
  m.customProgramCacheKey = () => `${key()}|lamps`; return m;
}
