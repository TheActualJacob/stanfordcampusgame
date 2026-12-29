import * as THREE from 'three';
/**
 * Eye adaptation: meters the picture and opens the exposure in shade, closes it a little when bright walls fill the view.
 * One 1x1 draw per frame, never read back. The range is narrow on purpose: it is a nudge around the exposure the hour already sets.
 */
const VERT = /* glsl */`void main() { gl_Position = vec4( position.xy, 1., 1. ); }`;
const FRAG = /* glsl */`
uniform sampler2D tSmall, tLast; uniform float uKey, uPower, uRate; uniform vec2 uRange;
void main() {
	// Log average, so a bright sky or one lamp cannot take over; the ground ahead counts most, the sky least.
	float sum = 0., w = 0.; for ( int y = 0; y < 8; y ++ ) for ( int x = 0; x < 12; x ++ ) { vec2 uv = ( vec2( x, y ) + .5 ) / vec2( 12., 8. ); float k = exp( -2.2 * ( uv.x - .5 ) * ( uv.x - .5 ) ) * mix( 1., .3, smoothstep( .45, .8, uv.y ) ); sum += k * log2( clamp( dot( textureLod( tSmall, uv, 0. ).rgb, vec3( .2126, .7152, .0722 ) ), .0008, 2. ) ); w += k; }
	float mean = exp2( sum / w ), want = clamp( pow( uKey / mean, uPower ), uRange.x, uRange.y ), last = texelFetch( tLast, ivec2( 0 ), 0 ).r; if ( ! ( last > 0. ) ) last = want;
	// Eyes open slowly and shut quickly.
	gl_FragColor = vec4( mix( last, want, clamp( uRate * ( want < last ? 1.8 : 1. ), 0., 1. ) ), mean, want, 1. );
}`;
export class Adaptation {
  private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private scene = new THREE.Scene(); private cam = new THREE.Camera(); u: Record<string, THREE.IUniform>; /** jump straight to the right exposure (time jumps, teleports) */ snap = true;
  constructor() {
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); this.a = rt(); this.b = rt(); const v = (value: unknown) => ({ value }); this.u = { tSmall: v(null), tLast: v(null), uKey: v(.12), uPower: v(.5), uRate: v(1), uRange: v(new THREE.Vector2(.85, 1.8)) };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const q = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false })); q.frustumCulled = false; this.scene.add(q);
  }
  get target() { return this.a; }
  render(r: THREE.WebGLRenderer, small: THREE.Texture, dt: number) { [this.a, this.b] = [this.b, this.a]; this.u.tSmall.value = small; this.u.tLast.value = this.b.texture; this.u.uRate.value = this.snap ? 1 : 1 - Math.exp(-dt * 1.4); this.snap = false; r.setRenderTarget(this.a); r.render(this.scene, this.cam); }
}
