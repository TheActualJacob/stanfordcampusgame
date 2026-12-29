/**
 * Lamps beside front doors. The lantern belongs to the wall (details.ts `porch`, lit by WALL_CODE in materials.ts); this is the light it throws on the wall, the step and the path.
 * It is painted, not a light source: it multiplies what is already in the picture, like the pools under the street lamps, and costs one draw call per 256 m chunk at night.
 */
import * as THREE from 'three';
import { hash } from '../../core/rng';
import type { Building } from '../../core/mapdata';
import type { Game } from '../../core/types';
import type { Door } from './types';

/** Share of homes with the lamp on. The wall shader compares the same hash with the same number. */
export const PORCH_ON = .62;
/** Kinds of building with a lamp beside the front door. */
export const PORCH_USE: ReadonlySet<string> = new Set(['house', 'dorm', 'apartments']);
/** The shader sees the lowest byte of the building hash. */
export const porchLit = (id: string) => ((hash(id) & 255) * .618) % 1 < PORCH_ON;
export const porchDoors = (doors: Door[], of: (id: string) => Pick<Building, 'use'> | undefined) => doors.filter(d => d.kind === 'main' && PORCH_USE.has(of(d.building)?.use ?? '') && porchLit(d.building));

export function porchMaterial(g: Game): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false }); m.name = 'building-porchlight'; m.userData.treatAsOpaque = true;
  m.onBeforeCompile = s => { s.uniforms.uPorch = g.env.uniforms.uNight; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFall; varying vec3 vFall;').replace('#include <project_vertex>', '#include <project_vertex>\nvFall = aFall;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uPorch; varying vec3 vFall;').replace('#include <opaque_fragment>', 'float d = length( vFall.xy ); outgoingLight = vec3( 1., .7, .4 ) * vFall.z * pow( 1. + 4. * d * d, - 1.5 ) * ( 1. - smoothstep( .6, 1., d ) ) * smoothstep( .2, .65, uPorch ); diffuseColor.a = 1.;\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'building-porchlight'; return m;
}
/** Wall, step and ground in front of each door. `ground` is the upper surface of the terrain. */
export function porchGeometry(doors: Door[], ground: (x: number, z: number) => number, ox: number, oz: number): THREE.BufferGeometry | null {
  const P: number[] = [], F: number[] = [], I: number[] = [], disc = (c: [number, number, number], u: [number, number, number], v: [number, number, number], r: number, power: number, flat: boolean, half = false) => {
    const n = 12, b = P.length / 3, put = (a: number, q: number, lift: number) => { const k = Math.cos(a) * q, l = Math.sin(a) * q, x = c[0] + (u[0] * k + v[0] * l) * r, z = c[2] + (u[2] * k + v[2] * l) * r; P.push(x - ox, flat ? ground(x, z) + lift : c[1] + (u[1] * k + v[1] * l) * r, z - oz); F.push(k, l, power); }; put(0, 0, .17);
    for (const q of [.45, 1]) for (let i = 0; i <= n; i++) put(half ? -Math.PI / 2 + Math.PI * i / n : Math.PI * 2 * i / n, q, .17); for (let i = 0; i < n; i++) { const p = b + 1 + i, q = p + n + 1; I.push(b, p, p + 1, p, q, p + 1, p + 1, q, q + 1); } };
  for (const d of doors) { const c = Math.cos(d.heading), s = Math.sin(d.heading); disc([d.x + c * .07, d.y + 1.95, d.z + s * .07], [-s, 0, c], [0, 1, 0], 2.5, 17, false); disc([d.x + c * .5, d.y, d.z + s * .5], [c, 0, s], [-s, 0, c], 5.2, 13, true, true);
    const b = P.length / 3; for (const [k, l] of [[.05, -.85], [1.25, -.85], [1.25, .85], [.05, .85]]) { P.push(d.x + c * k - s * l - ox, d.y + .012, d.z + s * k + c * l - oz); F.push(k * .3, l * .3, 15); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  if (!I.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aFall', new THREE.Float32BufferAttribute(F, 3)); g.setIndex(I); g.computeBoundingSphere(); return g;
}
