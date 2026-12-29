import * as THREE from 'three';
/** Sun shafts: bright sky near the sun, smeared away from it at quarter size. Skipped entirely when the sun is not in front of the camera. */
const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4( position.xy, 1., 1. ); }`;
const MASK = /* glsl */`varying vec2 vUv; uniform sampler2D tScene; uniform highp sampler2D tDepth; uniform vec2 uSun; uniform float uAspect;
void main() { float d = texture2D( tDepth, vUv ).r; vec2 q = ( vUv - uSun ) * vec2( uAspect, 1. ); vec3 c = min( texture2D( tScene, vUv ).rgb, vec3( 3. ) ); gl_FragColor = vec4( d > .99999 ? c * exp( -4.2 * length( q ) ) : vec3( 0. ), 1. ); }`;
const BLUR = /* glsl */`varying vec2 vUv; uniform sampler2D tMask; uniform vec2 uSun; uniform float uLen;
void main() { vec2 s = ( uSun - vUv ) * uLen; float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ); vec3 c = vec3( 0. ); float w = 0.; for ( int i = 0; i < 12; i ++ ) { float f = ( float( i ) + j ) / 12., k = 1. - f * .65; c += texture2D( tMask, vUv + s * f ).rgb * k; w += k; } gl_FragColor = vec4( c / w, 1. ); }`;
export class Shafts {
  private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private mask: THREE.ShaderMaterial; private blur: THREE.ShaderMaterial; private scene = new THREE.Scene(); private cam = new THREE.Camera(); private quad: THREE.Mesh; private v = new THREE.Vector3(); strength = 0;
  constructor() {
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); this.a = rt(); this.b = rt(); const u = (value: unknown) => ({ value }), sun = u(new THREE.Vector2()), o = { vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: false };
    this.mask = new THREE.ShaderMaterial({ ...o, fragmentShader: MASK, uniforms: { tScene: u(null), tDepth: u(null), uSun: sun, uAspect: u(1.7) } }); this.blur = new THREE.ShaderMaterial({ ...o, fragmentShader: BLUR, uniforms: { tMask: u(null), uSun: sun, uLen: u(.5) } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.quad = new THREE.Mesh(g, this.mask); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  get texture() { return this.a.texture; }
  setSize(w: number, h: number) { const x = Math.max(1, w >> 2), y = Math.max(1, h >> 2); this.a.setSize(x, y); this.b.setSize(x, y); this.mask.uniforms.uAspect.value = w / h; }
  render(r: THREE.WebGLRenderer, scene: THREE.Texture, depth: THREE.Texture, cam: THREE.PerspectiveCamera, sun: THREE.Vector3, power: number, force = false) {
    const f = this.v.set(0, 0, -1).transformDirection(cam.matrixWorld).dot(sun); this.strength = power * Math.min(1, Math.max(0, (f - .25) / .45)); if (this.strength <= .002 && !force) return; const e = cam.matrixWorld.elements; this.v.set(e[12], e[13], e[14]).addScaledVector(sun, 1000).project(cam); { const x = this.v.x * .5 + .5, y = this.v.y * .5 + .5, ok = Number.isFinite(x + y) && Math.abs(x) + Math.abs(y) < 1e3; this.mask.uniforms.uSun.value.set(ok ? x : .5, ok ? y : .5); } // a sun beside the camera projects to infinity
    const pass = (m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget) => { this.quad.material = m; r.setRenderTarget(t); r.render(this.scene, this.cam); }; this.mask.uniforms.tScene.value = scene; this.mask.uniforms.tDepth.value = depth; pass(this.mask, this.a);
    this.blur.uniforms.tMask.value = this.a.texture; this.blur.uniforms.uLen.value = .75; pass(this.blur, this.b); this.blur.uniforms.tMask.value = this.b.texture; this.blur.uniforms.uLen.value = .18; pass(this.blur, this.a);
  }
}
