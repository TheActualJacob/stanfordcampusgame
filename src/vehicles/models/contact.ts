/**
 * The dark patch under every vehicle. Sun shadows vanish in the shade of a tree or a building; without this, cars seem to float there.
 * One instanced draw of flat quads in the plane of the wheels that darken what is already on screen: soft under the body, tight and deep around each tyre.
 */
import * as THREE from 'three';
import type { Fleet } from './fleet';

const MAX = 96, REACH = 150, PAD = .55;
const VERT = /* glsl */`
attribute vec4 m0; attribute vec4 m1; attribute vec4 m2; attribute vec4 box; attribute vec4 tyre; varying vec2 vP; flat varying vec4 vBox, vTyre; flat varying float vFade;
void main() { vec2 l = position.xy * 2. * ( box.xy + ${PAD.toFixed(2)} ); vP = l; vBox = box; vTyre = tyre; vec4 q = vec4( l.x, .015, l.y, 1. ), v = viewMatrix * vec4( dot( m0, q ), dot( m1, q ), dot( m2, q ), 1. ); float d = length( v.xyz ); vFade = box.w * smoothstep( ${REACH.toFixed(1)}, ${(REACH * .6).toFixed(1)}, d ); v.xyz *= 1. - min( .04, .05 / max( d, .5 ) + .0006 * min( d, 40. ) ); gl_Position = projectionMatrix * v; }`;
const FRAG = /* glsl */`
varying vec2 vP; flat varying vec4 vBox, vTyre; flat varying float vFade;
float patch_( vec2 p ) { vec2 q = max( abs( p ) - vec2( vTyre.w * .34, .5 * fract( vBox.z ) ), 0. ); return exp( - dot( q, q ) / ( vTyre.w * vTyre.w * .11 ) ); }
void main() {
	vec2 q = abs( vP ) - vBox.xy + .18; float d = length( max( q, 0. ) ) + min( max( q.x, q.y ), 0. ) - .18, under = floor( vBox.z ) * .01 * ( 1. - smoothstep( - .5, .5, d ) );
	float t = max( patch_( vec2( vP.x - vTyre.x, abs( vP.y ) - vTyre.z ) ), patch_( vec2( vP.x - vTyre.y, abs( vP.y ) - vTyre.z ) ) ), k = 1. - ( 1. - under ) * ( 1. - t * .72 );
	gl_FragColor = vec4( vec3( 1. - k * vFade ), 1. );
}`;

export class Contact {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; private A: THREE.InstancedBufferAttribute[] = [];
  constructor(private f: Fleet) {
    const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1); g.setAttribute('position', p.getAttribute('position')); g.setIndex(p.index); for (const k of ['m0', 'm1', 'm2', 'box', 'tyre']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); this.A.push(a); } g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); m.name = 'vehicles:contact';
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'vehicles:contact'; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = -1; this.mesh.raycast = () => {};
  }
  /** Same moment as the lamp lists: once per frame, after the matrices are final. */
  update() {
    let n = 0; const [m0, m1, m2, box, tyre] = this.A.map(a => a.array as Float32Array);
    for (const m of this.f.models) { if (n >= MAX) break; const k = m.grounded; if (m.dist > REACH || k < .02) continue; const e = m.root.matrixWorld.elements, o = n++ * 4, t = m.foot; for (let i = 0; i < 4; i++) { m0[o + i] = e[i * 4]; m1[o + i] = e[i * 4 + 1]; m2[o + i] = e[i * 4 + 2]; } const two = t[2] < .05; box[o] = m.half.x - .1; box[o + 1] = two ? .16 : m.half.z - .06; box[o + 2] = (two ? 34 : 74) + Math.min(.95, t[4]); box[o + 3] = k; tyre[o] = t[0]; tyre[o + 1] = t[1]; tyre[o + 2] = t[2]; tyre[o + 3] = t[3]; }
    this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0; if (n) for (const a of this.A) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
