/** Spray and jets: instanced drops that fly on parabolas computed in the vertex shader. One draw call per fountain. */
import * as THREE from 'three';
import type { Game } from '../../../core/types';
import { rng } from '../../../core/rng';
export interface Jet { /** World position. */ p: [number, number, number]; /** Launch velocity, m/s. */ v: [number, number, number]; /** Drops. */ n: number; /** Random part of the velocity. */ spread: number; /** Drop size, metres. */ size?: number }
export function spray(g: Game, jets: Jet[], floor: number, name: string): THREE.Mesh {
  const N = jets.reduce((s, j) => s + j.n, 0), a = new Float32Array(N * 4), v = new Float32Array(N * 4), r = rng(name); let i = 0; const c = jets[0].p;
  for (const j of jets) for (let k = 0; k < j.n; k++, i++) { const s = j.spread * (.4 + r()), th = r() * 6.283, vx = j.v[0] + Math.cos(th) * s * r(), vz = j.v[2] + Math.sin(th) * s * r(), vy = j.v[1] * (.9 + .14 * r()), h = j.p[1] - floor, life = (vy + Math.sqrt(Math.max(.01, vy * vy + 19.6 * h))) / 9.8; a.set([j.p[0] - c[0], j.p[1] - c[1], j.p[2] - c[2], life], i * 4); v.set([vx, vy, vz, (j.size ?? .03) * (.5 + r() * r() * 1.6)], i * 4); }
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aFrom', new THREE.InstancedBufferAttribute(a, 4)); geo.setAttribute('aVel', new THREE.InstancedBufferAttribute(v, 4)); geo.instanceCount = N; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 9);
  const m = new THREE.MeshStandardMaterial({ color: 0xe6eef0, roughness: .2, transparent: true, depthWrite: false }); m.name = 'lm2-spray'; const u = g.env.uniforms;
  m.onBeforeCompile = s => {
    s.uniforms.uTime = u.uTime; s.uniforms.uWind = u.uWind;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFrom; attribute vec4 aVel; uniform float uTime; uniform vec3 uWind; varying vec3 vQ;').replace('#include <begin_vertex>', `float h1 = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453), t = fract(uTime / aFrom.w + h1) * aFrom.w; vec3 vel = aVel.xyz + vec3(0., -9.8 * t, 0.); vec3 c0 = aFrom.xyz + aVel.xyz * t + vec3(0., -4.9 * t * t, 0.) + vec3(uWind.x, 0., uWind.z) * .03 * t * t;
vec3 dv = (viewMatrix * vec4(vel, 0.)).xyz; vec2 ax = normalize(dv.xy + vec2(1e-4, 1e-4)); float streak = 1. + length(dv.xy) * .75; vec3 cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); float dist = length(cameraPosition - c0 - modelMatrix[3].xyz), sz = max(aVel.w, dist * .0009);
vec2 o2 = ax * position.y * sz * streak + vec2(ax.y, -ax.x) * position.x * sz; vec3 transformed = c0 + cr * o2.x + cu * o2.y; vQ = vec3(uv, min(1., aVel.w * aVel.w / (sz * sz)) * smoothstep(0., .03, t));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vQ;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat qr = dot(vQ.xy, vQ.xy); diffuseColor.a = (1. - smoothstep(.15, 1., qr)) * .62 * vQ.z; if (diffuseColor.a < .01) discard;');
  }; m.customProgramCacheKey = () => 'lm2-spray'; const o = new THREE.Mesh(geo, m); o.position.set(...c); o.castShadow = false; o.receiveShadow = true; o.renderOrder = 4; o.name = name; return o;
}
