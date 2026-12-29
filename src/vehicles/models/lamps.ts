/**
 * Light that leaves the lamps, without scene lights. Halos: one instanced draw of small glows that never shrink below a pixel or two, so tail lights read from the hills.
 * Beams: one instanced draw of boxes in front of and behind lit vehicles that brighten whatever surface the depth buffer shows inside them.
 */
import * as THREE from 'three';
import { SceneDepth } from '../../fx/depth';
import type { Fleet, FleetModel } from './fleet';

const HALOS = 512, BEAMS = 40, P = new THREE.Vector3(), N = new THREE.Vector3(), C = new THREE.Vector3();
const HALO_V = /* glsl */`
attribute vec4 at; attribute vec4 tint; varying vec2 vQ; varying vec4 vC; uniform vec2 uPix;
#include <common>
#include <fog_pars_vertex>
void main() { vQ = position.xy * 2.; vec4 mvPosition = viewMatrix * vec4( at.xyz, 1. ); float d = - mvPosition.z, px = uPix.y * max( d, .1 ), s = max( at.w, px * 3.2 ), k = min( 1., at.w * at.w / ( s * s ) * 6. ); mvPosition.xyz += normalize( - mvPosition.xyz ) * min( .35, d * .2 ); mvPosition.xy += position.xy * 2. * s; vC = vec4( tint.rgb, tint.a * k ); gl_Position = projectionMatrix * mvPosition; vec3 transformed = at.xyz; vec4 worldPosition = vec4( at.xyz, 1. );
#include <fog_vertex>
}`;
const HALO_F = /* glsl */`
varying vec2 vQ; varying vec4 vC;
#include <common>
#include <fog_pars_fragment>
void main() { float r = dot( vQ, vQ ); if ( r > 1. ) discard; float f = 1. - r, g = f * f * f * ( .035 * exp( - r * 5. ) + .965 * exp( - r * 60. ) ); gl_FragColor = vec4( vC.rgb * vC.a * g, 1. );
#include <fog_fragment>
}`;
const BEAM_V = /* glsl */`
attribute vec4 m0; attribute vec4 m1; attribute vec4 m2; attribute vec4 lo; attribute vec4 hi; attribute vec4 pw; varying vec3 vV; flat varying vec4 vP, vA, vB, vC; uniform vec3 uCam;
void main() { vec3 l = mix( lo.xyz, hi.xyz, position + .5 ); vec4 q = vec4( l, 1. ); vec3 w = vec3( dot( m0, q ), dot( m1, q ), dot( m2, q ) ); vec4 v = viewMatrix * vec4( w, 1. ); vV = v.xyz; vA = m0; vB = m1; vC = m2; vP = pw; gl_Position = projectionMatrix * v; }`;
const BEAM_F = /* glsl */`
uniform highp sampler2D uDepth; uniform float uDepthOn, uNight; uniform vec2 uProj, uRes; uniform mat4 uCamW; varying vec3 vV; flat varying vec4 vP, vA, vB, vC;
float lobe( vec3 p, float side ) { float x = max( p.x, .05 ), a = ( p.z - side ) / ( x + 1.2 ), e = ( p.y ) / ( x + 1.2 ); float across = exp( - a * a * 7. ) + .35 * exp( - a * a * 1.6 ), up = smoothstep( .035, - .035, e + .02 - .05 * max( 0., a ) ) + .05; return across * up * smoothstep( .0, 1.6, p.x ) / ( 1. + x * x * .022 ); }
void main() {
	if ( uDepthOn < .5 ) discard; float z = uProj.y / ( texture2D( uDepth, gl_FragCoord.xy / uRes ).r * 2. - 1. + uProj.x ); if ( z > 160. ) discard; vec3 v = vV * ( z / - vV.z ), w = ( uCamW * vec4( v, 1. ) ).xyz; vec3 n = normalize( cross( dFdx( w ), dFdy( w ) ) );
	vec3 X = vec3( vA.x, vB.x, vC.x ), Y = vec3( vA.y, vB.y, vC.y ), Z = vec3( vA.z, vB.z, vC.z ), o = w - vec3( vA.w, vB.w, vC.w ), p = vec3( dot( o, X ), dot( o, Y ), dot( o, Z ) ), c = vec3( 0. );
	float half_ = floor( vP.y ) * .01, len = floor( vP.z ) * .01, hgt = fract( vP.y ) * 10.;
	if ( vP.x > .0 && p.x > len - .1 ) { vec3 q = p - vec3( len, hgt, 0. ); float inc = clamp( dot( n, - normalize( w - ( vec3( vA.w, vB.w, vC.w ) + X * len + Y * hgt ) ) ), 0., 1. ); c += vec3( 1., .93, .8 ) * ( lobe( q, half_ * .68 ) + lobe( q, - half_ * .68 ) ) * vP.x * ( .12 + .88 * smoothstep( 0., .22, inc ) ); }
	if ( vP.w > .0 && p.x < - len + .15 ) { vec3 q = vec3( - p.x - len, p.y - hgt, p.z ); float d = length( vec3( q.x, q.y, max( 0., abs( q.z ) - half_ * .7 ) ) ); c += vec3( 1., .05, .03 ) * vP.w / ( .35 + d * d * 1.3 ) * smoothstep( 4.5, 1., d ) * smoothstep( - .1, .35, q.x ); }
	float s = fract( vP.z ) * 10.; if ( s > .5 ) { vec3 q = p - vec3( 0., 1.6, 0. ); float d = length( q ), a = clamp( 1. - d / 14., 0., 1. ), side = s < 1.5 ? - 1. : s < 2.5 ? 1. : 0.; c += ( s < 1.5 ? vec3( 1., .06, .04 ) : s < 2.5 ? vec3( .08, .2, 1. ) : vec3( .55, .2, .02 ) ) * a * a * 5. * ( .35 + .65 * smoothstep( - 2., 2., q.z * side ) ) / ( .4 + d * .3 ); }
	gl_FragColor = vec4( c * mix( .04, 1., uNight ), 1. );
}`;

export class LampGlow {
  readonly objects: THREE.Object3D[]; private halo: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; private beam: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; private depth = new SceneDepth(); private A: Float32Array[] = []; private B: Float32Array[] = []; private hb: THREE.InstancedBufferAttribute[] = []; private bb: THREE.InstancedBufferAttribute[] = []; private frame = 0; private night: { value: number }; private spot: THREE.SpotLight | null = null;
  constructor(private f: Fleet) {
    this.night = (globalThis as any).__game?.scene === f.top ? (globalThis as any).__game?.env?.uniforms?.uNight ?? { value: 0 } : f.top.userData.fleetEnv?.uNight ?? { value: 0 };
    const make = (g0: THREE.BufferGeometry, names: string[], n: number, arr: Float32Array[], at: THREE.InstancedBufferAttribute[]) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', g0.getAttribute('position')); g.setIndex(g0.index); for (const k of names) { const a = new Float32Array(n * 4), b = new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage); arr.push(a); at.push(b); g.setAttribute(k, b); } g.instanceCount = 0; return g; };
    const hm = new THREE.ShaderMaterial({ vertexShader: HALO_V, fragmentShader: HALO_F, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uPix: { value: new THREE.Vector2() } }]), fog: true, defines: { FR_ADDITIVE: 1 }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    hm.name = 'vehicles:halo';
    this.halo = new THREE.Mesh(make(new THREE.PlaneGeometry(1, 1), ['at', 'tint'], HALOS, this.A, this.hb), hm); this.halo.renderOrder = 6;
    const bm = new THREE.ShaderMaterial({ vertexShader: BEAM_V, fragmentShader: BEAM_F, uniforms: { ...this.depth.uniforms, uNight: this.night, uCamW: { value: new THREE.Matrix4() } }, transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor });
    bm.name = 'vehicles:beam';
    this.beam = new THREE.Mesh(make(new THREE.BoxGeometry(1, 1, 1), ['m0', 'm1', 'm2', 'lo', 'hi', 'pw'], BEAMS, this.B, this.bb), bm); this.beam.renderOrder = 1; for (const m of [this.halo, this.beam]) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.raycast = () => {}; } this.halo.name = 'vehicles:halos'; this.beam.name = 'vehicles:beams';
    this.beam.onBeforeRender = (r, _s, cam) => { this.depth.capture(r, cam, this.frame); (bm.uniforms.uCamW.value as THREE.Matrix4).copy(cam.matrixWorld); }; this.halo.onBeforeRender = (r, _s, cam) => { const rt = r.getRenderTarget(), h = rt ? rt.height : r.domElement.height; hm.uniforms.uPix.value.y = 1 / (cam.projectionMatrix.elements[5] * h * .5); }; this.objects = [this.halo, this.beam];
  }
  /** Fill both instance lists. Runs once per frame before rendering. */
  update(cam: THREE.Vector3) {
    this.frame++; let h = 0, b = 0; const night = this.night.value; if (!this.spot && this.frame % 60 === 1) this.spot = this.f.top.getObjectByName('headlight') as THREE.SpotLight ?? null; const spot = this.spot && this.spot.intensity > 0 ? this.spot.position : null;
    for (const m of this.f.models) {
      const L = m.lampState; if (L[0] + L[1] + L[2] + L[3] < .01 || m.dist > 2500) continue; const e = m.root.matrixWorld.elements, dx = e[12] - cam.x, dy = e[13] - cam.y, dz = e[14] - cam.z, d = Math.hypot(dx, dy, dz); if (d > 2200) continue;
      for (const k in m.asset.lamps) { const id = +k, l = m.asset.lamps[k], v = this.level(m, id); if (v <= 0 || h >= HALOS) continue; const f = l[3], cosv = Math.max(0, -(e[0] * dx + e[1] * dy + e[2] * dz) / Math.max(1, d) * f), siren = id === 11 || id === 12, see = siren ? .8 : .12 + .88 * cosv * cosv; P.set(l[0], l[1], l[2]).applyMatrix4(m.root.matrixWorld); this.hue(id, m.asset.extra.beacon === 'amber'); const o = h++ * 4, A = this.A[0], T = this.A[1]; A[o] = P.x; A[o + 1] = P.y; A[o + 2] = P.z; A[o + 3] = (siren ? .75 : id < 3 ? .42 : .3) * Math.max(.7, Math.min(1.5, m.radius / 2.6)); T[o] = C.x; T[o + 1] = C.y; T[o + 2] = C.z; T[o + 3] = v * see * (.18 + .82 * night) * (.22 + .78 * Math.min(1, Math.max(0, (d - 8) / 50))); }
      const head = m.beam && L[0] > .5 ? 1 : 0, red = L[1] * .9 + L[0] * .16, siren = (L[3] & 4) ? 1 : (L[3] & 8) ? 2 : 0; if (b < BEAMS && night > .02 && d < 150 && (head || red || siren)) {
        const own = spot && Math.hypot(e[12] - spot.x, e[14] - spot.z) < m.half.x + 1.2, o = b++ * 4, [m0, m1, m2, lo, hi, pw] = this.B; for (let k = 0; k < 4; k++) { m0[o + k] = e[k * 4]; m1[o + k] = e[k * 4 + 1]; m2[o + k] = e[k * 4 + 2]; } const x = m.half.x, hl = m.asset.lamps['1'] ?? m.asset.lamps['2'], y = hl ? hl[1] : .6, reach = head ? 32 : siren ? 14 : 2; lo[o] = siren ? -14 : -x - 4.5; lo[o + 1] = -3; lo[o + 2] = siren || head ? -13 : -3; hi[o] = head ? x + reach : siren ? 14 : -x + .2; hi[o + 1] = siren ? 7 : 3.2; hi[o + 2] = siren || head ? 13 : 3;
        pw[o] = head ? (own ? 0 : 17 * L[0]) : 0; pw[o + 1] = Math.round(m.half.z * 100) + Math.min(.95, y * .1); pw[o + 2] = Math.round(x * 100) + (siren && m.asset.extra.beacon === 'amber' ? 3 : siren) * .1 + .001; pw[o + 3] = red * 5.5; }
    }
    this.halo.geometry.instanceCount = h; this.halo.visible = h > 0; this.beam.geometry.instanceCount = b; this.beam.visible = b > 0; if (h) for (const a of this.hb) { a.clearUpdateRanges(); a.addUpdateRange(0, h * 4); a.needsUpdate = true; } if (b) for (const a of this.bb) { a.clearUpdateRanges(); a.addUpdateRange(0, b * 4); a.needsUpdate = true; }
  }
  private level(m: FleetModel, id: number): number { const L = m.lampState, B = L[4], w = L[3]; switch (id) { case 1: return B & 1 ? 0 : L[0] * 9; case 2: return B & 2 ? 0 : L[0] * 9; case 3: return B & 4 ? 0 : L[0] * .9 + L[1] * 3.4; case 4: return B & 8 ? 0 : L[0] * .9 + L[1] * 3.4; case 5: case 6: return L[2] * 3; case 7: case 9: return w & 1 ? 4 : 0; case 8: case 10: return w & 2 ? 4 : 0; case 11: return w & 4 ? 13 : 0; case 12: return w & 8 ? 13 : 0; case 13: return L[1] * 2; } return 0; }
  private hue(id: number, amber: boolean) { if (id < 3 || id === 5 || id === 6) C.set(1, .9, .74); else if (id < 5 || id === 13) C.set(1, .05, .025); else if (id < 11 || amber) C.set(1, .38, .04); else if (id === 11) C.set(1, .04, .03); else C.set(.06, .16, 1); }
  dispose() { this.halo.geometry.dispose(); this.beam.geometry.dispose(); this.halo.material.dispose(); this.beam.material.dispose(); }
}
void N;
