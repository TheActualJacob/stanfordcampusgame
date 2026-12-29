import * as THREE from 'three'; import { Pass } from 'postprocessing';
/**
 * Temporal anti-aliasing and upscaling. The scene is drawn small, nudged by a sub-pixel each frame; the frames are gathered along the motion of the world
 * into a picture at full screen size, so the canvas stays sharp whatever the scene resolution is.
 * Motion comes from depth plus the camera, and for things that move by themselves from up to MOVERS oriented boxes (the player's car, nearby
 * traffic and people), so they stay sharp without a velocity buffer. Also hands velocity to the motion blur.
 */
export const MOVERS = 10;
const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4( position.xy, 1., 1. ); }`;
const FRAG = /* glsl */`
varying vec2 vUv; layout( location = 1 ) out highp vec4 oVel;
uniform sampler2D tNew, tOld; uniform highp sampler2D tDepth; uniform vec2 uPx, uIn, uJitter; uniform float uRatio; uniform mat4 uInv, uCur, uPrev; uniform float uReset, uBoxN; uniform mat4 uBoxInv[ ${MOVERS} ], uBoxPrev[ ${MOVERS} ]; uniform vec3 uBoxHalf[ ${MOVERS} ];
vec3 squash( vec3 c ) { return c / ( 1. + max( c.r, max( c.g, c.b ) ) ); }
vec3 open( vec3 c ) { return c / max( 1. - max( c.r, max( c.g, c.b ) ), 1e-3 ); }
vec3 toY( vec3 c ) { return vec3( .25 * c.r + .5 * c.g + .25 * c.b, .5 * c.r - .5 * c.b, - .25 * c.r + .5 * c.g - .25 * c.b ); }
vec3 toRgb( vec3 y ) { return vec3( y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z ); }
vec3 oldAt( vec2 uv ) { // Catmull-Rom in five taps keeps the history crisp
	vec2 res = 1. / uPx, p = uv * res, c = floor( p - .5 ) + .5, f = p - c, w0 = f * ( -.5 + f * ( 1. - .5 * f ) ), w1 = 1. + f * f * ( -2.5 + 1.5 * f ), w2 = f * ( .5 + f * ( 2. - 1.5 * f ) ), w3 = f * f * ( -.5 + .5 * f ), w12 = w1 + w2; vec2 t0 = ( c - 1. ) * uPx, t3 = ( c + 2. ) * uPx, t12 = ( c + w2 / w12 ) * uPx;
	vec4 r = vec4( squash( texture2D( tOld, vec2( t12.x, t0.y ) ).rgb ), 1. ) * w12.x * w0.y + vec4( squash( texture2D( tOld, vec2( t0.x, t12.y ) ).rgb ), 1. ) * w0.x * w12.y + vec4( squash( texture2D( tOld, t12 ).rgb ), 1. ) * w12.x * w12.y + vec4( squash( texture2D( tOld, vec2( t3.x, t12.y ) ).rgb ), 1. ) * w3.x * w12.y + vec4( squash( texture2D( tOld, vec2( t12.x, t3.y ) ).rgb ), 1. ) * w12.x * w3.y; return max( r.rgb / r.a, 0. );
}
void main() {
	// Nearest surface in the neighbourhood, so edges move with the thing in front.
	float d = texture2D( tDepth, vUv ).r; vec2 at = vUv; for ( int i = 0; i < 4; i ++ ) { vec2 u = vUv + ( vec2( i & 1, i >> 1 ) * 2. - 1. ) * uIn; float e = texture2D( tDepth, u ).r; if ( e < d ) { d = e; at = u; } }
	vec4 w = uInv * vec4( vec3( at, d ) * 2. - 1., 1. ); vec3 p = w.xyz / w.w, q = p;
	if ( d < .99999 ) for ( int i = 0; i < ${MOVERS}; i ++ ) { if ( float( i ) >= uBoxN ) break; vec3 l = ( uBoxInv[ i ] * vec4( p, 1. ) ).xyz; if ( all( lessThan( abs( l ), uBoxHalf[ i ] ) ) ) { q = ( uBoxPrev[ i ] * vec4( l, 1. ) ).xyz; break; } }
	vec4 a = uCur * vec4( p, 1. ), b = uPrev * vec4( q, 1. ); vec2 vel = ( a.xy / a.w - b.xy / b.w ) * .5, was = vUv - vel; oVel = vec4( vel, d, 1. );
	vec3 m1 = vec3( 0. ), m2 = vec3( 0. ), sum = vec3( 0. ), lo = vec3( 9. ), hi = vec3( -9. ); float ws = 0., near = 9.;
	// Weigh each scene sample by its real distance from this output pixel, measured in output pixels.
	vec2 at0 = vUv / uIn, mid0 = floor( at0 ) + .5, sub_ = mid0 - at0;
	for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) { vec2 o = vec2( x, y ); vec3 c = toY( squash( textureLod( tNew, ( mid0 + o ) * uIn, 0. ).rgb ) ); m1 += c; m2 += c * c; lo = min( lo, c ); hi = max( hi, c ); vec2 r = ( o + sub_ - uJitter ) * uRatio; float d2 = dot( r, r ), g = exp( -2.3 * d2 ) + 1e-5; near = min( near, d2 ); sum += c * g; ws += g; }
	vec3 now = sum / ws, mean = m1 / 9., dev = sqrt( max( vec3( 0. ), m2 / 9. - mean * mean ) );
	if ( uReset > .5 || any( greaterThan( abs( was - .5 ), vec2( .5 ) ) ) ) { gl_FragColor = vec4( open( toRgb( now ) ), 1. ); return; }
	float px = length( vel / uPx ); vec3 old = toY( oldAt( was ) ), e = dev * mix( 1.6, 1.1, clamp( px * .1, 0., 1. ) ) + .0015; vec3 mn = max( lo, mean - e ), mx = min( hi, mean + e ), mid = .5 * ( mn + mx ), half_ = .5 * ( mx - mn ) + 1e-5, off = old - mid; vec3 k = abs( off / half_ ); float m = max( k.x, max( k.y, k.z ) ); if ( m > 1. ) old = mid + off / m;
	// Trust history more where the image flickers (leaves, distant edges), less where it moves fast.
	float diff = abs( now.x - old.x ) / max( max( now.x, old.x ), .1 ), keep = 1. - diff; float alpha = mix( .045, .1, keep * keep ); float fast = length( vel * vec2( uPx.y / uPx.x, 1. ) ); alpha = mix( alpha, .2, clamp( fast * 26., 0., 1. ) );
	// A frame whose nearest sample landed far from this pixel knows little about it, so it counts for less.
	if ( uRatio > 1.01 ) alpha *= mix( .3, 1.25, exp( -1.6 * near ) );
	gl_FragColor = vec4( open( max( toRgb( mix( old, now, alpha ) ), 0. ) ), 1. );
}`;
export interface Mover { object: THREE.Object3D; half: THREE.Vector3; /** centre of the box in the object's own space */ mid: THREE.Vector3 }
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export class TemporalPass extends Pass {
  private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; mat: THREE.ShaderMaterial; private n = 0; private w = 1; private h = 1; private phases = 16; private clean = new THREE.Matrix4(); private prevVP = new THREE.Matrix4(); private prevEye = new THREE.Vector3(1e9, 0, 0); private eye = new THREE.Vector3(); private was = new WeakMap<THREE.Object3D, THREE.Matrix4>(); private m = new THREE.Matrix4(); private t = new THREE.Matrix4(); private v = new THREE.Matrix4(); resetNext = true;
  constructor(private cam: THREE.PerspectiveCamera) {
    super('TemporalPass'); this.needsDepthTexture = true; this.needsSwap = false; const rt = () => { const t = new THREE.WebGLRenderTarget(1, 1, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); return t; }; this.a = rt(); this.b = rt(); /* motion is needed for this frame only, so both share one two-channel texture */ const mv = this.a.textures[1]; mv.format = THREE.RGFormat; this.b.textures[1].dispose(); this.b.textures[1] = mv; const u = (value: unknown) => ({ value });
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tNew: u(null), tOld: u(null), tDepth: u(null), uPx: u(new THREE.Vector2()), uIn: u(new THREE.Vector2()), uRatio: u(1), uJitter: u(new THREE.Vector2()), uInv: u(new THREE.Matrix4()), uCur: u(new THREE.Matrix4()), uPrev: u(new THREE.Matrix4()), uReset: u(1), uBoxN: u(0), uBoxInv: u(Array.from({ length: MOVERS }, () => new THREE.Matrix4())), uBoxPrev: u(Array.from({ length: MOVERS }, () => new THREE.Matrix4())), uBoxHalf: u(Array.from({ length: MOVERS }, () => new THREE.Vector3())) } }); this.fullscreenMaterial = this.mat;
  }
  get target() { return this.a; } get velocity() { return this.a.textures[1]; }
  /** Sizes are set through `fit`; the composer's single size does not apply here. */
  setSize() {}
  /** Output size, then scene size. Changing only the scene size keeps the history, so resolution steps are invisible. */
  fit(w: number, h: number, sw: number, sh: number) {
    if (this.a.width !== w || this.a.height !== h) { this.a.setSize(w, h); this.b.setSize(w, h); this.resetNext = true; } this.w = sw; this.h = sh; const u = this.mat.uniforms; u.uPx.value.set(1 / w, 1 / h); u.uIn.value.set(1 / sw, 1 / sh); u.uRatio.value = w / sw; this.phases = Math.min(32, Math.max(16, Math.ceil(10 * (w / sw) ** 2)));
  }
  setDepthTexture(t: THREE.Texture) { this.mat.uniforms.tDepth.value = t; }
  /** Nudge the projection. Call before the scene renders; pair with `after`. */
  before() { const j = (this.n = (this.n + 1) % this.phases) + 1, c = this.cam, x = halton(j, 2) - .5, y = halton(j, 3) - .5; this.clean.copy(c.projectionMatrix); c.projectionMatrix.elements[8] -= 2 * x / this.w; c.projectionMatrix.elements[9] -= 2 * y / this.h; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); this.mat.uniforms.uJitter.value.set(-x, -y); }
  after() { this.cam.projectionMatrix.copy(this.clean); this.cam.projectionMatrixInverse.copy(this.clean).invert(); }
  /** Everything is measured from the eye, so a world 5 km wide keeps its precision. */
  aim(movers: Mover[]) {
    const c = this.cam, u = this.mat.uniforms, e = c.matrixWorld.elements; this.eye.set(e[12], e[13], e[14]); this.v.copy(c.matrixWorldInverse); this.v.elements[12] = this.v.elements[13] = this.v.elements[14] = 0;
    u.uInv.value.copy(c.projectionMatrix).multiply(this.v).invert(); u.uCur.value.copy(this.clean).multiply(this.v); const dx = this.eye.x - this.prevEye.x, dy = this.eye.y - this.prevEye.y, dz = this.eye.z - this.prevEye.z; if (dx * dx + dy * dy + dz * dz > 400) this.resetNext = true; u.uPrev.value.copy(this.prevVP).multiply(this.t.makeTranslation(dx, dy, dz)); this.prevVP.copy(u.uCur.value); this.prevEye.copy(this.eye);
    let n = 0; for (const o of movers) { if (n >= MOVERS) break; const M = o.object.matrixWorld; let last = this.was.get(o.object); if (!last) { last = M.clone(); this.was.set(o.object, last); } this.t.makeTranslation(-this.eye.x, -this.eye.y, -this.eye.z); this.m.makeTranslation(o.mid.x, o.mid.y, o.mid.z); u.uBoxInv.value[n].copy(this.t).multiply(M).multiply(this.m).invert(); u.uBoxPrev.value[n].copy(this.t).multiply(last).multiply(this.m); u.uBoxHalf.value[n].copy(o.half); last.copy(M); n++; } u.uBoxN.value = n;
  }
  render(r: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget | null) { [this.a, this.b] = [this.b, this.a]; const u = this.mat.uniforms; u.tNew.value = input!.texture; u.tOld.value = this.b.textures[0]; u.uReset.value = this.resetNext ? 1 : 0; this.resetNext = false; r.setRenderTarget(this.a); r.render(this.scene, this.camera); }
}
