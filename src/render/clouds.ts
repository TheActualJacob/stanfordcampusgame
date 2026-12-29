import * as THREE from 'three'; import { ENV, ENV_GLSL } from './chunks';
/**
 * Volumetric clouds, ray-marched into a sky panorama a few tiles per frame and cross-faded between finished panoramas.
 * The camera never gets near them, so nobody can tell they are not marched per pixel, and they cost well under a millisecond a frame.
 * Two decks: sculpted cumulus / stratocumulus from 1.2 km, and thin cirrus at 9 km. The panorama maps azimuth to u and (elevation / 90 degrees)^0.6 to v.
 */
const N3 = 128, VERT = /* glsl */`varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4( position.xy, 1., 1. ); }`;
/** r: billowy Perlin-Worley, g: medium Worley, b: fine Worley. Tiles in every direction. */
const NOISE = /* glsl */`
varying vec2 vUv; uniform float uZ;
vec3 h3( vec3 p, float n ) { p = mod( p, n ); uvec3 v = uvec3( p ) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3( v & 0xffffu ) / 65535.; }
float worley( vec3 p, float n ) { p *= n; vec3 i = floor( p ), f = fract( p ); float d = 9.; for ( int x = -1; x <= 1; x ++ ) for ( int y = -1; y <= 1; y ++ ) for ( int z = -1; z <= 1; z ++ ) { vec3 o = vec3( x, y, z ), r = o + h3( i + o, n ) - f; d = min( d, dot( r, r ) ); } return 1. - clamp( sqrt( d ), 0., 1. ); }
float grad( vec3 i, vec3 f, float n ) { return dot( h3( i, n ) * 2. - 1., f ); }
float perlin( vec3 p, float n ) { p *= n; vec3 i = floor( p ), f = fract( p ), u = f * f * f * ( f * ( f * 6. - 15. ) + 10. ); vec2 e = vec2( 0., 1. );
	return mix( mix( mix( grad( i, f, n ), grad( i + e.yxx, f - e.yxx, n ), u.x ), mix( grad( i + e.xyx, f - e.xyx, n ), grad( i + e.yyx, f - e.yyx, n ), u.x ), u.y ), mix( mix( grad( i + e.xxy, f - e.xxy, n ), grad( i + e.yxy, f - e.yxy, n ), u.x ), mix( grad( i + e.xyy, f - e.xyy, n ), grad( i + 1., f - 1., n ), u.x ), u.y ), u.z ); }
void main() {
	vec3 p = vec3( vUv, uZ ); float pf = 0., a = .5; for ( int i = 0; i < 4; i ++ ) { pf += a * perlin( p + float( i ) * .17, 4. * exp2( float( i ) ) ); a *= .5; } pf = clamp( pf * 1.1 + .5, 0., 1. );
	float w0 = worley( p, 5. ) * .625 + worley( p, 10. ) * .25 + worley( p, 20. ) * .125, w1 = worley( p, 9. ) * .625 + worley( p, 18. ) * .25 + worley( p, 36. ) * .125, w2 = worley( p, 16. ) * .6 + worley( p, 32. ) * .4;
	gl_FragColor = vec4( clamp( w0 + pf * ( 1. - w0 ), 0., 1. ), w1, w2, pf );
}`;
const MARCH = (steps: number, lights: number) => /* glsl */`
varying vec2 vUv; uniform highp sampler3D tNoise; uniform vec3 uSunCol, uHighCol, uMidCol, uSkyTop, uSkyLow, uGroundCol, uLight; uniform vec2 uWindPos; uniform float uCover, uSeed, uFlat, uKeep, uBurn, uCirrus; uniform vec3 uAge; uniform sampler2D tPrev; uniform vec2 uWindStep;
${ENV_GLSL}
const float R = 6360., B0 = 1.25, B1 = 3.6;
float remap( float x, float a, float b ) { return clamp( ( x - a ) / max( b - a, 1e-4 ), 0., 1. ); }
float shell( float mu, float h ) { return - R * mu + sqrt( max( 0., R * R * mu * mu + 2. * R * h + h * h ) ); }
float density( vec3 p, float h, bool fine ) {
	vec3 w = vec3( p.x + uWindPos.x, h, p.z + uWindPos.y );
	// Large weather cells gather clouds into groups with open sky between them.
	float cell = texture( tNoise, vec3( w.xz / 58., .13 ) ).a * .72 + texture( tNoise, vec3( w.zx / 23., .57 ) ).a * .28, local = clamp( uCover * 1.3 - .3 + ( cell - .5 ) * 3.1 * ( 1. - uFlat * .8 ), 0., 1. );
	float topH = mix( .22 + .78 * smoothstep( .25, .8, local ), .55, uFlat ), prof = smoothstep( 0., .07, h ) * ( 1. - smoothstep( topH * .35, topH, h ) ); if ( local * prof <= .01 ) return 0.;
	// Heaps grow from a common base (little change with height) and are bent out of round by a slow warp.
	vec3 q = vec3( w.x, p.y * .6, w.z ) / 6.2; q.xz += ( texture( tNoise, q * 1.7 + .41 ).ga - .5 ) * vec2( .11, .16 ); float n = texture( tNoise, q ).r, d = remap( n, 1. - local * ( .36 + .52 * prof ), 1. ); if ( d <= 0. ) return 0.; if ( ! fine ) return clamp( d * 1.6 - .08, 0., 1. ) * smoothstep( 0., .1, prof );
	// Cauliflower: rounded billows at 250 m carved by finer ones at 80 m and 25 m, turning to wisps at the base.
	float e = texture( tNoise, q * 2.6 + .31 ).g * .5 + texture( tNoise, q * 6.3 + .7 ).g * .32 + texture( tNoise, q * 13.7 + .2 ).b * .18; e = mix( 1. - e, e, clamp( h * 7. + .15, 0., 1. ) );
	return clamp( remap( d, ( 1. - e ) * 1.12 * ( 1. - d * .55 ), 1. ) * 3.2, 0., 1. ) * smoothstep( 0., .12, prof );
}
// Mid-level ripples and scales, in fields with open sky between them.
float alto( vec2 q ) {
	float warp = texture( tNoise, vec3( q / 71., .37 ) ).a - .5, field = texture( tNoise, vec3( q / 88., .63 ) ).a * .7 + texture( tNoise, vec3( q / 33., .19 ) ).a * .3; q += warp * vec2( 9., 14. );
	float rip = texture( tNoise, vec3( q.x / 17., q.y / 9.5, .27 ) ).g * .5 + texture( tNoise, vec3( q / 8.3, .83 ) ).g * .3 + texture( tNoise, vec3( q / 4.1, .51 ) ).b * .2; return smoothstep( .6 - .2 * uBurn, .86 - .24 * uBurn, field ) * smoothstep( .36, .62, rip + ( field - .5 ) * .45 );
}
float hgp( float c, float g ) { float g2 = g * g; return ( 1. - g2 ) / ( 12.566371 * pow( 1. + g2 - 2. * g * c, 1.5 ) ); }
void main() {
	float az = ( vUv.x - .5 ) * 6.2831853, y = max( sin( pow( vUv.y, 1. / .6 ) * 1.5707963 ), .0006 ), c = sqrt( max( 0., 1. - y * y ) ); vec3 d = vec3( cos( az ) * c, y, sin( az ) * c );
	float t0 = shell( d.y, B0 ), t1 = min( shell( d.y, B1 ), t0 + 34. ), cosT = dot( d, uLight ); vec4 acc = vec4( 0., 0., 0., 1. ); float meanD = 0., wSum = 0., far = t0 + 1.2;
	if ( t0 < 95. ) {
		float big = ( t1 - t0 ) / float( ${steps} ), small = big * .34, j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) + uSeed ), t = t0 + big * j; float sigma = 26.; bool inside = false; int empty = 0;
		float p0 = mix( hgp( cosT, .7 ), hgp( cosT, -.2 ), .4 ), p1 = mix( hgp( cosT, .35 ), hgp( cosT, -.1 ), .42 ), p2 = .0796; vec3 L = uLight; L = normalize( L );
		for ( int i = 0; i < ${Math.round(steps * 1.9)}; i ++ ) {
			if ( t > t1 ) break; vec3 p = d * t; float r = p.y + dot( p.xz, p.xz ) / ( 2. * R ), h = ( r - B0 ) / ( B1 - B0 ); p.y = r; if ( h < 0. || h > 1. ) { t += big; continue; }
			// Stride through clear air, then step back and take short steps inside a cloud.
			if ( ! inside ) { if ( density( p, h, false ) > 0. ) { inside = true; empty = 0; t -= big * .66; } else t += big; continue; }
			float dt = small; t += dt; float den = density( p, h, true ); if ( den <= .002 ) { if ( ++ empty > 4 ) inside = false; continue; } empty = 0;
			float tau = 0., s = .035; for ( int k = 0; k < ${lights}; k ++ ) { vec3 q = p + L * s; float hh = ( q.y - B0 ) / ( B1 - B0 ); if ( hh > 1. || hh < 0. ) break; tau += density( q, clamp( hh, 0., 1. ), k < 3 ) * s * .75; s *= 1.95; } tau *= sigma;
			// Three octaves of scattering: bright silver edges, soft glowing bodies, no black cores.
			vec3 sun = uSunCol * ( p0 * exp( - tau ) + .55 * p1 * exp( - tau * .28 ) + .42 * p2 * exp( - tau * .07 ) ) * 4. * ( 1. - .55 * exp( - tau * 1.6 - den * 3. ) );
			vec3 amb = mix( uSkyLow, uSkyTop, .2 + .8 * h ) * ( .4 + .6 * h ) * ( 1. - .5 * den ) + uGroundCol * ( 1. - h ) * .32;
			float a = 1. - exp( - den * sigma * dt ); acc.rgb += acc.a * a * ( sun + amb ); meanD += acc.a * a * t; wSum += acc.a * a; acc.a *= 1. - a; if ( acc.a < .012 ) { acc.a = 0.; break; }
		}
		if ( wSum > 0. ) { float km = meanD / wSum; far = km; vec3 T = exp( - uEnv[1].rgb * 1000. * km * .5 - uEnv[2].x * 1000. * min( km, 60. ) * .1 ); float a = 1. - acc.a; vec3 air = frAirLight( d ); acc.rgb = acc.rgb * T + air * ( 1. - T ) * a; float gone = smoothstep( 55., 95., t0 ); acc.rgb *= 1. - gone; acc.a = mix( acc.a, 1., gone ); }
	}
	// Mid-level cloud at 5 km. At sunset light reaches it from below and from the side: each scale has a glowing edge and a mauve back.
	float tm = shell( d.y, 5. ); if ( uBurn > .01 && tm < 190. ) {
		vec2 q = d.xz * tm + uWindPos * 1.3, sd = normalize( uLight.xz + 1e-5 ); float f = alto( q ); if ( f > .004 ) {
			float behind = alto( q + sd * .7 ), lit = clamp( .5 + ( f - behind ) * 1.5, .06, 1.4 ); vec3 T = exp( - uEnv[1].rgb * 1000. * tm * .16 - uEnv[2].x * 1000. * min( tm, 60. ) * .05 );
			vec3 col = uMidCol * ( hgp( cosT, .62 ) * 1.1 + .1 ) * lit * 2.3 + uSkyTop * .42 * ( 1. - .45 * f ); float a = f * .82 * smoothstep( 190., 90., tm ) * min( 1., uBurn * 2.5 );
			col = col * T + frHorizon( d ) * ( 1. - T ); acc.rgb += acc.a * a * col; acc.a *= 1. - a;
		}
	}
	// Cirrus: combed-out ice cloud, brightest near the sun.
	float tc = shell( d.y, 9. ); if ( tc < 230. ) {
		vec2 q = d.xz * tc + uWindPos * 1.6; q = mat2( .82, .57, -.57, .82 ) * q; float warp = texture( tNoise, vec3( q / 210., .3 ) ).a; vec2 s = vec2( q.x / 150. + warp * .25, q.y / 27. + warp * .55 );
		float f = texture( tNoise, vec3( s, .11 ) ).a * .55 + texture( tNoise, vec3( s * vec2( 1.7, 3.1 ), .47 ) ).a * .3 + texture( tNoise, vec3( s * vec2( 4.3, 8.7 ), .83 ) ).a * .15, patchy = texture( tNoise, vec3( q / 160., .71 ) ).a;
		float a = smoothstep( .44, .8, f ) * smoothstep( .4, .7, patchy ) * .42 * uCirrus * ( 1. - uFlat ) * smoothstep( 230., 120., tc );
		vec3 T = exp( - uEnv[1].rgb * 1000. * tc * .22 ); vec3 col = uHighCol * ( hgp( cosT, .7 ) * .8 + .11 ) * 2.6 + uSkyTop * .55; col = col * T + frHorizon( d ) * ( 1. - T );
		acc.rgb += acc.a * a * col; acc.a *= 1. - a;
	}
	vec4 now = vec4( acc.rgb, 1. - acc.a );
	// Average with the previous panorama, moved along by the wind, so the dither resolves into real detail.
	if ( uKeep > 0. ) { vec3 o = d * far; o.xz += uWindStep; o = normalize( o ); vec4 old = textureLod( tPrev, vec2( atan( o.z, o.x ) / 6.2831853 + .5, pow( asin( clamp( o.y, 0., 1. ) ) / 1.5707963, .6 ) ), 0. ); old.rgb *= uAge; now = mix( now, old, uKeep ); }
	gl_FragColor = now;
}`;

export class Clouds {
  private noise: THREE.WebGL3DRenderTarget; private bufs: THREE.WebGLRenderTarget[]; private scene = new THREE.Scene(); private cam = new THREE.Camera(); private mat: THREE.ShaderMaterial; private tile = 0; private cols: number; private rows = 2; private seed = 0; private fresh = false;
  /** Finished panoramas: newest and the one before. */ get newest() { return this.bufs[0].texture; } get older() { return this.bufs[1].texture; }
  /** 0..1 fade from older to newest. */ mix = 1; /** work only every n-th frame */ skip = 1; private beat = 0;
  u: Record<string, THREE.IUniform>; private posAt: THREE.Vector2[];
  /**
   * Light and weather of this moment; the owner writes it every frame. A panorama takes a second or more to paint, so it keeps the light it started with (or its
   * tiles would not match at dusk), and is then shown times `gain`: today's light over its own.
   */
  readonly live = { uSunCol: new THREE.Vector3(), uHighCol: new THREE.Vector3(), uMidCol: new THREE.Vector3(), uSkyTop: new THREE.Vector3(), uSkyLow: new THREE.Vector3(), uGroundCol: new THREE.Vector3(), uLight: new THREE.Vector3(), uCover: .3, uFlat: 0, uBurn: 0, uCirrus: 1 };
  readonly gain = new THREE.Vector3(1, 1, 1); readonly gainOld = new THREE.Vector3(1, 1, 1); private env = new Float32Array(ENV.length); private keys = [0, 1, 2].map(() => new THREE.Vector3(1, 1, 1)); private key = new THREE.Vector3();
  private ratio(out: THREE.Vector3, then: THREE.Vector3) { const k = this.key, f = (a: number, b: number) => Math.min(8, Math.max(.05, (a + 1e-5) / (b + 1e-5))); out.set(f(k.x, then.x), f(k.y, then.y), f(k.z, then.z)); }
  private begin() {
    const l = this.live, u = this.u; for (const q of ['uSunCol', 'uHighCol', 'uMidCol', 'uSkyTop', 'uSkyLow', 'uGroundCol', 'uLight'] as const) u[q].value.copy(l[q]); u.uCover.value = l.uCover; u.uFlat.value = l.uFlat; u.uBurn.value = l.uBurn; u.uCirrus.value = l.uCirrus; this.env.set(ENV); this.ratio(u.uAge.value, this.keys[0]); this.keys[2].copy(this.key);
  }
  constructor(private r: THREE.WebGLRenderer, private size: [number, number], frames: number, steps: number, lights: number) {
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const quad = new THREE.Mesh(tri); quad.frustumCulled = false; this.scene.add(quad); this.cols = Math.max(1, Math.round(frames / this.rows));
    this.noise = new THREE.WebGL3DRenderTarget(N3, N3, N3, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: false }); (this.noise.texture as any).wrapR = THREE.RepeatWrapping;
    const nm = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: NOISE, uniforms: { uZ: { value: 0 } }, depthTest: false, depthWrite: false, toneMapped: false }), old = r.getRenderTarget(); quad.material = nm; for (let z = 0; z < N3; z++) { nm.uniforms.uZ.value = (z + .5) / N3; r.setRenderTarget(this.noise, z); r.render(this.scene, this.cam); } r.setRenderTarget(old); nm.dispose();
    this.bufs = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(size[0], size[1], { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }));
    const v = () => ({ value: new THREE.Vector3() }); this.u = { uEnv: { value: this.env }, uAge: v(), tNoise: { value: this.noise.texture }, uSunCol: v(), uHighCol: v(), uMidCol: v(), uBurn: { value: 0 }, uCirrus: { value: 1 }, uSkyTop: v(), uSkyLow: v(), uGroundCol: v(), uLight: v(), uWindPos: { value: new THREE.Vector2(7, 3) }, uCover: { value: .3 }, uSeed: { value: 0 }, uFlat: { value: 0 }, uKeep: { value: 0 }, tPrev: { value: null }, uWindStep: { value: new THREE.Vector2() } }; this.posAt = Array.from({ length: this.cols * this.rows }, () => new THREE.Vector2());
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: MARCH(steps, lights), uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending }); quad.material = this.mat;
  }
  /** Draw the next tiles; `all` finishes a panorama at once (time jumps, first frame). */
  tick(all: boolean) {
    this.key.copy(this.live.uSkyTop).addScaledVector(this.live.uSunCol, .25); if (!all && this.skip > 1 && this.beat++ % this.skip) { this.ratio(this.gain, this.keys[0]); this.ratio(this.gainOld, this.keys[1]); return; }
    const r = this.r, old = r.getRenderTarget(), ac = r.autoClear, n = this.cols * this.rows, [w, h] = this.size; r.autoClear = false; if (all) this.tile = 0; if (!this.tile) this.begin();
    const t = this.bufs[2]; t.scissorTest = !all; if (!all) { const c = this.tile % this.cols, q = Math.floor(this.tile / this.cols); const x0 = Math.floor(c * w / this.cols), x1 = Math.floor((c + 1) * w / this.cols); t.scissor.set(x0, q * h / this.rows, x1 - x0, h / this.rows); } else t.scissor.set(0, 0, w, h);
    const at = this.posAt[all ? 0 : this.tile], pos = this.u.uWindPos.value as THREE.Vector2; this.u.uKeep.value = all ? 0 : .72; this.u.tPrev.value = this.bufs[0].texture; (this.u.uWindStep.value as THREE.Vector2).copy(pos).sub(at); if (all) for (const a of this.posAt) a.copy(pos); else at.copy(pos);
    r.setRenderTarget(t); r.render(this.scene, this.cam); this.tile = all ? n : this.tile + 1;
    if (this.tile >= n) { this.tile = 0; this.seed = (this.seed + .618034) % 1; this.u.uSeed.value = this.seed; const [a, b, c] = this.bufs; this.bufs = [c, a, b]; const [x, y, z] = this.keys; this.keys = [z, x, y]; this.fresh = true; }
    this.mix = all || !this.fresh ? 1 : this.tile / n; if (all) this.fresh = false; this.ratio(this.gain, this.keys[0]); this.ratio(this.gainOld, this.keys[1]); r.autoClear = ac; r.setRenderTarget(old);
  }
}
