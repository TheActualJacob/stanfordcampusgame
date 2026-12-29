import * as THREE from 'three'; import { ENV, ENV_GLSL } from './chunks'; import { SKY_H, SKY_W, type Atmosphere } from './atmosphere';
/** The sky dome (drawn behind everything at depth 1) and the version of it that lights the world. */
const VERT = /* glsl */`
varying vec3 vDir;
void main() { vDir = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1. ); gl_Position = p.xyww; }`;
const FRAG = /* glsl */`
varying vec3 vDir;
uniform sampler2D tRay, tHaze, tClouds, tCloudsOld; uniform float uCloudMix, uCloudOn; uniform vec3 uCloudGain, uCloudGainOld;
uniform float uEV, uNight, uGrey; uniform vec3 uGreyCol, uGround, uSunDisc, uMoonDir, uMoonCol, uNightTop, uNightLow, uGlow; uniform mat3 uStars;
${ENV_GLSL}
float hash3( vec3 p ) { p = fract( p * .1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
vec3 clearSky( vec3 d ) {
	float el = asin( clamp( d.y, -1., 1. ) ), v = .5 + .5 * sign( el ) * sqrt( abs( el ) / 1.5707963 );
	float c = dot( normalize( d.xz + vec2( 1e-5, 0. ) ), normalize( uSunReal.xz + vec2( 1e-5, 0. ) ) );
	vec2 uv = vec2( ( acos( clamp( c, -1., 1. ) ) / 3.14159265 * ${(SKY_W - 1).toFixed(1)} + .5 ) / ${SKY_W.toFixed(1)}, clamp( v, .5 / ${SKY_H.toFixed(1)}, 1. ) );
	return frMood( ( texture2D( tRay, uv ).rgb + texture2D( tHaze, uv ).rgb * frHazePhase( dot( d, uSunReal ) ) ) * uEV, max( 0., d.y ), c );
}
// Four bilinear taps in a rotated square average out the marching dither without softening edges.
vec4 cloudTap( sampler2D t, vec2 uv ) { vec2 p = 1. / vec2( textureSize( t, 0 ) ); return .25 * ( textureLod( t, uv + p * vec2( .4, .9 ), 0. ) + textureLod( t, uv + p * vec2( -.9, .4 ), 0. ) + textureLod( t, uv + p * vec2( -.4, -.9 ), 0. ) + textureLod( t, uv + p * vec2( .9, -.4 ), 0. ) ); }
vec3 stars( vec3 d ) {
	vec3 s = uStars * d, o = vec3( 0. ); 
	for ( int k = 0; k < 2; k ++ ) {
		float scale = k == 0 ? 55. : 130.; vec3 p = s * scale, id = floor( p ), f = fract( p ) - .5; float h = hash3( id + float( k ) * 17. ); if ( h > .07 ) continue;
		vec3 j = ( vec3( hash3( id + 3.1 ), hash3( id + 5.7 ), hash3( id + 9.2 ) ) - .5 ) * .6; float px = max( fwidth( p.x ) + fwidth( p.y ) + fwidth( p.z ), 1e-4 ) * .3, r = length( f - j - s * dot( f - j, s ) );
		float mag = pow( h / .07, 9. ) * ( k == 0 ? 1.1 : .3 ) + .012, tint = hash3( id + 1.7 ); o += mag * exp( - r * r / ( px * px ) * 1.4 ) * mix( vec3( 1., .82, .62 ), vec3( .68, .8, 1. ), tint );
	}
	float band = exp( - pow( dot( s, normalize( vec3( .45, .3, .84 ) ) ) * 4.2, 2. ) ); vec2 q = s.xy * 5. + s.z * 3.; float n = frNoise( q ) * .5 + frNoise( q * 2.3 ) * .3 + frNoise( q * 5.1 ) * .2;
	return o + vec3( .010, .011, .015 ) * band * smoothstep( .25, .85, n );
}
void main() {
	vec3 d = normalize( vDir ), up = vec3( d.x, max( d.y, .0 ), d.z ); up = normalize( up );
	vec3 col = clearSky( up );
	col += mix( uNightLow, uNightTop, pow( max( up.y, 0. ), .45 ) );
	float glow = exp( - max( up.y, 0. ) * 7. ); vec2 az = normalize( up.xz + 1e-5 ); col += uGlow * glow * ( .35 + .65 * pow( .5 + .5 * dot( az, normalize( vec2( .55, .83 ) ) ), 3. ) + .5 * pow( .5 + .5 * dot( az, normalize( vec2( -.5, -.86 ) ) ), 4. ) );
	col = mix( col, uGreyCol * ( .62 + .5 * up.y ), uGrey );
	#ifndef ENVCAP
		float open = 1. - uGrey;
		float cs = dot( d, uSunReal ); if ( cs > .9995 ) { float r = acos( min( cs, 1. ) ) / uDisc.x; float m = 1. - smoothstep( .92, 1.04, r ); if ( m > 0. ) col += uSunDisc * uDisc.y * m * open * ( .45 + .55 * sqrt( max( 0., 1. - r * r ) ) ); }
		{ float r = acos( clamp( cs, -1., 1. ) ); col += uSunDisc * open * ( .0034 * exp( - r * 18. ) + .0009 * exp( - r * 4.5 ) ); }
		if ( uNight > .01 && d.y > -.01 ) {
			float cm = dot( d, uMoonDir ), rm = acos( min( cm, 1. ) ) / .0125; float disc = 1. - smoothstep( .94, 1.03, rm );
			col += stars( d ) * uNight * uNight * open * ( 1. - disc ) * smoothstep( 0., .22, d.y );
			if ( rm < 1.03 ) { vec3 e1 = normalize( cross( vec3( 0., 1., 0. ), uMoonDir ) ), e2 = cross( uMoonDir, e1 ); vec2 q = vec2( dot( d, e1 ), dot( d, e2 ) ) / .0125; vec3 n = vec3( q, sqrt( max( 0., 1. - dot( q, q ) ) ) );
				float lit = smoothstep( -.08, .35, dot( n, normalize( vec3( -.62, .25, .74 ) ) ) ), mare = smoothstep( .35, .7, frNoise( q * 2.1 + 4. ) * .65 + frNoise( q * 5.3 ) * .35 ); col = mix( col, uMoonCol * ( 1. - .5 * mare ) * ( .85 + .3 * frNoise( q * 13. ) ) * lit + col * .5, disc * open ); }
			col += uMoonCol * open * uNight * ( .02 * exp( - rm * .35 ) + .004 * exp( - rm * .05 ) );
		}
	#endif
	if ( uCloudOn > 0. && d.y > .001 ) {
		vec2 uv = vec2( atan( d.z, d.x ) / 6.2831853 + .5, pow( asin( clamp( d.y, 0., 1. ) ) / 1.5707963, .6 ) ); vec4 c = mix( cloudTap( tCloudsOld, uv ) * vec4( uCloudGainOld, 1. ), cloudTap( tClouds, uv ) * vec4( uCloudGain, 1. ), uCloudMix );
		col = col * ( 1. - c.a ) + c.rgb;
	}
	#ifdef ENVCAP
		{ float k = uEnv[14].y; col = mix( col, vec3( dot( col, vec3( .2126, .7152, .0722 ) ) ), .5 * k ) * mix( vec3( 1. ), vec3( .87, .98, 1.09 ), k ); } // eyes and cameras lean towards the warm light, which leaves shadows blue
		col = mix( col, uGround, smoothstep( .01, -.09, d.y ) );
	#else
		// Ground fog and haze swallow the lower sky exactly as they swallow the far terrain.
		float dy = max( d.y, .0004 ), g = uEnv[8].x * exp( - max( 0., cameraPosition.y - uEnv[8].z ) * uEnv[8].y ) / max( dy * uEnv[8].y, 1e-5 ); float G = exp( - min( g, 30. ) );
		col = col * G + ( uEnv[9].rgb + uEnv[6].rgb * frHazePhase( dot( d, uSunReal ) ) * uEnv[9].w ) * ( 1. - G );
	#endif
	gl_FragColor = vec4( max( col, vec3( 0. ) ), 1. );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`.replace('uniform mat3 uStars;', 'uniform mat3 uStars; uniform vec3 uSunReal; uniform vec2 uDisc; // radius, brightness');

export class Sky {
  uniforms: Record<string, THREE.IUniform>; dome: THREE.Mesh; envScene = new THREE.Scene();
  constructor(atm: Atmosphere) {
    const v = () => ({ value: new THREE.Vector3() });
    this.uniforms = { uEnv: { value: ENV }, tRay: { value: atm.rayTex }, tHaze: { value: atm.hazeTex }, tClouds: { value: null }, tCloudsOld: { value: null }, uCloudMix: { value: 1 }, uCloudGain: v(), uCloudGainOld: v(), uCloudOn: { value: 0 }, uEV: { value: 1 }, uNight: { value: 0 }, uGrey: { value: 0 }, uGreyCol: v(), uGround: v(), uSunDisc: v(), uMoonDir: v(), uMoonCol: v(), uNightTop: v(), uNightLow: v(), uGlow: v(), uSunReal: v(), uDisc: { value: new THREE.Vector2(.0072, 1) }, uStars: { value: new THREE.Matrix3() } };
    const mat = (defines: Record<string, unknown>) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, defines: defines as any, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false });
    const box = new THREE.BoxGeometry(2, 2, 2); this.dome = new THREE.Mesh(box, mat({})); this.dome.frustumCulled = false; this.dome.renderOrder = 1000; this.dome.name = 'sky'; this.dome.raycast = () => {};
    const cap = new THREE.Mesh(box, mat({ ENVCAP: 1 })); cap.frustumCulled = false; this.envScene.add(cap);
  }
}
