/**
 * Plant shading. Everything hangs off three's standard material so light, shadows, haze and wetness stay with env; we replace the vertex
 * transform, the texture lookups and the normal, and add light that passes through leaves.
 *
 * Leaves overlap many times on screen, so their cost per pixel is what matters:
 *   - tree leaves are drawn twice: first depth only (alpha test, no light), then lit once per visible pixel (depth test "equal")
 *   - leaves and cards use one shadow cascade and a few taps; haze and cloud shadow come from the vertices; wood keeps env's full filter
 *   - VEG_TIER 0 to 3 = low to ultra
 */
import * as THREE from 'three'; import { KEEP, LITTER } from './species';
/** Level bands in normalised metres (distance / tree size). Both the shader and the CPU selection read these. */
export const BAND = { /** nearest trees carry a second, turned set of twigs */ twin0: 13, twin1: 27, thin0: 22, thin1: 44, clump0: 74, clump1: 94, card0: 134, card1: 154, gone: 168 } as const;
/** Low plants shrink away between these normalised distances (metres / plant size). */
export const LOW = { fade: 170, gone: 205 } as const;
export const MODEL_N = 64;
export const uniforms = {
  tVeg: { value: null as THREE.Texture | null }, tVegLeaf: { value: null as THREE.Texture | null }, tVegLeafN: { value: null as THREE.Texture | null }, tVegBark: { value: null as THREE.Texture | null }, tVegBarkN: { value: null as THREE.Texture | null }, tVegIds: { value: null as THREE.Texture | null },
  /** main camera, 1 / level-of-detail scale */ uVegCam: { value: new THREE.Vector4(0, 0, 0, 1) }, /** wind direction x, z, strength, time */ uVegWind: { value: new THREE.Vector4(1, 0, 1, 0) }, /** direction to the light that casts shadows */ uVegSun: { value: new THREE.Vector3(0, 1, 0) }, uVegWet: { value: 0 },
  /** per model: height, lean, sway, size for level of detail */ uVegM: { value: Array.from({ length: MODEL_N }, () => new THREE.Vector4(1, 0, 0, 1)) },
  /** per tree model: half width, centre height, half height, half extent of the baked frames */ uVegI: { value: Array.from({ length: MODEL_N }, () => new THREE.Vector4(1, 1, 1, 1)) },
  /** the ground system's cover map around the camera (R lawn, G open soil, B height above the terrain * 2) and its window: x0, z0, 1 / size, on */ tVegCover: { value: null as THREE.Texture | null }, uVegCover: { value: new THREE.Vector4(1e6, 1e6, 1, 0) },
  tVegCard: { value: null as THREE.Texture | null }, tVegCardN: { value: null as THREE.Texture | null },
  /** look: transmitted light, sheen, crown darkening, card alpha cut */ uVegLook: { value: new THREE.Vector4(1, .3, 1, .36) },
};
const COMMON = /* glsl */`
uniform highp sampler2D tVeg; uniform vec4 uVegCam, uVegWind, uVegM[ ${MODEL_N} ]; uniform vec3 uVegSun;
varying vec3 vVegTint;
struct Plant { vec3 p; float s, sy, yaw, ph; int m; vec3 tint; vec2 slope; };
Plant vegPlant( int i ) {
	ivec2 q = ivec2( ( i & 511 ) * 2, i >> 9 ); vec4 a = texelFetch( tVeg, q, 0 ), b = texelFetch( tVeg, q + ivec2( 1, 0 ), 0 ); Plant P; P.p = a.xyz; P.s = a.w; P.sy = b.x; P.yaw = mod( b.y, 256. ) * .0245437; P.slope = vec2( mod( floor( b.y / 256. ), 256. ), floor( b.y / 65536. ) ) / 200. - .64; P.m = int( b.w ); P.ph = fract( b.w );
	P.tint = vec3( mod( b.z, 256. ), mod( floor( b.z / 256. ), 256. ), floor( b.z / 65536. ) ) / 128.; return P;
}
mat4 vegMatrix( Plant P ) { float c = cos( P.yaw ), s = sin( P.yaw ); return mat4( c * P.s, 0., - s * P.s, 0., 0., P.sy, 0., 0., s * P.s, 0., c * P.s, 0., P.p, 1. ); }
float vegSize( Plant P ) { vec4 m = uVegM[ P.m ]; return pow( max( .02, m.x * P.sy / 12. ), .6 ) * m.w; }
float vegFar( Plant P ) { return distance( uVegCam.xyz, P.p + vec3( 0., uVegM[ P.m ].x * P.sy * .5, 0. ) ) * uVegCam.w / vegSize( P ); }
`;
export const VERT_PARS = COMMON + /* glsl */`
invariant gl_Position;
float vegTwin = 0.;
#ifdef VEG_LIST
	uniform highp usampler2D tVegIds; attribute float aBase; int vegId() { int i = int( aBase ) + gl_InstanceID; return int( texelFetch( tVegIds, ivec2( i & 511, i >> 9 ), 0 ).r ); }
#else
	int vegId() { int i = int( getIndirectIndex( gl_DrawID ) ); vegTwin = float( i >> 20 ); return i & 1048575; }
#endif
uniform sampler2D tVegCover; uniform vec4 uVegCover; varying vec2 vVegXZ;
// Lawns, verges and pavements lie up to 13 cm above the bare terrain. Fades out at the rim of the map.
float vegRaise( vec2 p ) { if ( uVegCover.w < .5 ) return 0.; vec2 u = ( p - uVegCover.xy ) * uVegCover.z, e = min( u, 1. - u ); return textureLod( tVegCover, clamp( u, 0., 1. ), 0. ).b * .5 * smoothstep( .0, .08, min( e.x, e.y ) ); }
attribute vec4 aData, aOff; varying vec2 vVegUv; varying vec2 vVegA; flat varying float vVegLayer;
// Levels change by growing and shrinking leaf cards about their stems. Nothing pops and nothing is dithered.
vec3 vegDeform( Plant P, vec3 p ) {
	float layer = floor( aData.x * 255. + .5 ), lv = floor( layer / 64. ); layer -= lv * 64.; bool bark = layer > 31.5, litter = abs( layer - ${LITTER}. ) < .5; vVegLayer = layer; vVegUv = uv * ( bark ? 32. : 1. ); vVegA = aData.yw; vec3 off = aOff.xyz * 6.; vec4 M = uVegM[ P.m ]; float far = vegFar( P );
	if ( litter ) { p *= 1. - smoothstep( ${BAND.thin1}., ${BAND.clump0}., far ); p.y -= .3 * smoothstep( ${BAND.thin1}., ${BAND.clump0}., far ); }
	else if ( ! bark || lv > 2.5 ) {
		float s = 1.;
		#ifdef VEG_SHADOW
			if ( lv > .5 && lv < 1.5 ) s = ${Math.pow(1 / KEEP, .42).toFixed(3)};
		#else
			if ( lv < 1.5 ) { float t = lv < .5 ? smoothstep( ${BAND.thin0}., ${BAND.thin1}., far ) : 1.; s = pow( mix( 1., ${KEEP}, t ), - .42 ) * smoothstep( 0., .07, mix( 1.07, ${KEEP}, t ) - max( 0., aOff.w ) ); if ( lv > .5 ) s *= sqrt( 1. - smoothstep( ${BAND.clump0}., ${BAND.clump1}., far ) ); }
			else if ( lv < 2.5 ) s = sqrt( smoothstep( ${BAND.clump0}., ${BAND.clump1 - 6}., far ) * ( 1. - smoothstep( ${BAND.card1}., ${BAND.gone}., far ) ) );
			else { p *= 1. - smoothstep( ${LOW.fade}., ${LOW.gone}., far ); }
			if ( lv < .5 ) { // up close every twig becomes two smaller ones, so a crown has depth and not single sheets
				float t = 1. - smoothstep( ${BAND.twin0}., ${BAND.twin1}., far ); s *= vegTwin > .5 ? .8 * t : mix( 1., .84, t );
				if ( vegTwin > .5 ) { float a = mix( 1., 2.1, fract( aData.w * 7.7 ) ) * ( fract( aData.w * 13.3 ) > .5 ? 1. : - 1. ), ca = cos( a ), sa = sin( a ); vec3 o = vec3( ca * off.x - sa * off.z, off.y * .8 + length( off ) * .12 * sin( aData.w * 40. ), sa * off.x + ca * off.z ); p += o - off; off = o; }
			}
		#endif
		p += off * ( s - 1. ); off *= s;
	}
	// wind: the whole stem leans, boughs swing, leaves flutter
	vec2 d = uVegWind.xy; float t = uVegWind.w, ph = P.ph * 6.2832, along = dot( P.p.xz, d ), g = .5 + .5 * sin( along * .045 - t * .8 + 2. * sin( dot( P.p.xz, d.yx ) * .03 + t * .07 ) ), W = uVegWind.z * mix( .35, 1., g ) * ( 1. - smoothstep( 70., 170., far ) ), h = clamp( p.y / M.x, 0., 1.2 );
	vec2 b = d * h * h * M.y * W * ( .13 + .05 * sin( t * 1.15 + ph ) ) + vec2( d.y, - d.x ) * h * h * M.y * W * .035 * sin( t * .83 + ph * 1.7 ); float c = cos( P.yaw ), s0 = sin( P.yaw );
	p.xz += vec2( c * b.x - s0 * b.y, s0 * b.x + c * b.y ); float sw = aData.z * M.z * W;
	p += vec3( sin( t * 1.7 + ph + p.y * .35 + p.x * .4 ), .6 * sin( t * 2.1 + ph * 1.7 + p.z * .45 ), cos( t * 1.45 + ph + p.z * .35 ) ) * sw * .06;
	if ( ! bark && ! litter ) p += sin( t * vec3( 5.1, 6.3, 5.7 ) + aData.w * 40. + off.yzx * 2. ) * min( length( off ), 1.2 ) * M.z * W * .02;
	// follow the slope at the foot, so roots, litter and flower beds sit on the ground
	vec2 at = vec2( c * p.x + s0 * p.z, c * p.z - s0 * p.x ) * P.s; vVegXZ = P.p.xz + at; p.y += dot( P.slope, at ) / P.sy * ( lv > 2.5 || litter ? 1. : 1. - smoothstep( .3, 1.8, p.y ) );
	if ( far < 130. ) { if ( litter ) p.y += ( .07 * P.s + max( .012, vegRaise( vVegXZ ) + .012 ) ) / P.sy; else p.y += vegRaise( P.p.xz ) / P.sy; }
	return p;
}
`;
/** Leaf alpha needs a sharper mip than usual, because temporal anti-aliasing resolves single leaves. Averaged alpha thins twigs out far away, so ask for less of it there. */
export const FRAG_PARS = /* glsl */`
#ifndef VEG_TIER
	#define VEG_TIER 2
#endif
uniform mediump sampler2DArray tVegLeaf, tVegLeafN, tVegBark, tVegBarkN; varying vec2 vVegUv; varying vec2 vVegA; flat varying float vVegLayer; varying vec3 vVegTint;
vec2 vegDx, vegDy; float vegLayer; const float vegSharp = VEG_TIER > 1 ? .42 : VEG_TIER > 0 ? .5 : .62;
float vegBoost() {
	vec2 k = vec2( textureSize( tVegLeaf, 0 ).xy ) * vegSharp, a = vegDx * k, b = vegDy * k; float mip = .5 * log2( max( dot( a, a ), dot( b, b ) ) ), s = 1. + max( 0., mip - 1.8 ) * .11;
	#ifndef VEG_SHADOW
		// a card seen nearly edge-on smears its leaves into brush strokes: let it go, as long as single leaves can be told apart
		s *= mix( 1., smoothstep( .17, .42, 2. * abs( a.x * b.y - a.y * b.x ) / max( 1e-6, dot( a, a ) + dot( b, b ) ) ), 1. - smoothstep( 2.6, 4.4, mip ) );
	#endif
	return s;
}
/** Any layer. Slower, for meshes that mix leaves and bark. */
vec4 vegTexel() {
	vegLayer = floor( vVegLayer + .5 ); vegDx = dFdx( vVegUv ); vegDy = dFdy( vVegUv ); if ( vegLayer > 31.5 ) return vec4( textureGrad( tVegBark, vec3( vVegUv, vegLayer - 32. ), vegDx, vegDy ).rgb, 1. );
	vec4 c = textureGrad( tVegLeaf, vec3( vVegUv, vegLayer ), vegDx * vegSharp, vegDy * vegSharp ); c.a *= vegBoost(); return c;
}
/** Leaves and litter only. */
vec4 vegLeafTexel() { vegLayer = floor( vVegLayer + .5 ); vegDx = dFdx( vVegUv ); vegDy = dFdy( vVegUv ); vec4 c = texture( tVegLeaf, vec3( vVegUv, min( vegLayer, 15. ) ), log2( vegSharp ) ); c.a *= vegBoost(); return c; }
`;
const COVER = 'uniform sampler2D tVegCover; uniform vec4 uVegCover; varying vec2 vVegXZ;\n';
/** Litter is swept off the pavement, all but a few leaves. */
const SWEEP = /* glsl */`if ( abs( vegLayer - ${LITTER}. ) < .5 && uVegCover.w > .5 ) { vec4 c = textureLod( tVegCover, ( vVegXZ - uVegCover.xy ) * uVegCover.z, 0. ); vegT.a *= smoothstep( .15, .6, c.r + c.g + ( textureLod( tVegBark, vec3( vVegXZ * .6, 4. ), 2. ).g - .42 ) * 2.4 ); }`;
/** One cascade, few taps, no search for the width of the penumbra. The random turn per pixel and frame is averaged by the temporal filter. */
const SUN = (shift = '') => /* glsl */`
varying vec3 vVegCloud; float vegBeyond = 1.; // sun reaching this point where the shadow maps end
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
float vegSunShadow( sampler2DShadow map, SunLightShadow light, int k ) {
	vec3 P = vSunShadowWorldPosition.xyz${shift}, q; float z = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) + uEnv[ 12 ].x ), edge = .985 - .085 * fract( z * 7.31 + .5 ), out3 = 1.; int c = 3;
	for ( int i = 0; i < 3; i ++ ) { q = ( sunShadowMatrix[ i ] * vec4( P, 1. ) ).xyz; vec2 l = abs( ( q.xy * 2. - vec2( float( i & 1 ), float( i >> 1 ) ) ) * 2. - 1. ); float e = max( l.x, l.y ); if ( e < ( i == 2 ? .985 : edge ) ) { c = i; if ( i == 2 ) out3 = smoothstep( .8, .985, e ); else out3 = 0.; break; } }
	if ( c > 2 || q.z >= 1. ) return vegBeyond * vVegCloud.x; vec4 f = sunShadowCascade[ c ]; vec2 o = vec2( float( c & 1 ), float( c >> 1 ) ) * .5; vec4 tile = vec4( o + f.z * 1.5, o + .5 - f.z * 1.5 ); q.z -= .05 / f.y;
	float r = max( f.x * f.z * 2.7, .08 ) * .5 / f.x, s = 0.; int n = c == 0 ? ( VEG_TIER > 1 ? 4 : VEG_TIER > 0 ? 2 : 1 ) : ( VEG_TIER > 1 ? 2 : 1 );
	for ( int i = 0; i < n; i ++ ) { float t = float( i ) * 2.399963 + 6.2831853 * z; s += textureLod( map, vec3( clamp( q.xy + vec2( cos( t ), sin( t ) ) * r * sqrt( ( float( i ) + .5 ) / float( n ) ), tile.xy, tile.zw ), q.z ), 0. ); }
	return mix( 1., mix( s / float( n ), vegBeyond, out3 ), light.shadowIntensity ) * vVegCloud.x;
}
#define getSunShadow vegSunShadow
#endif
#if VEG_TIER < 2
	#define getIBLRadiance( a, b, c ) vec3( 0. )
#endif
`;
/** Light on a leaf: lambert, a small highlight, and what comes through from the other side. `l.color` is already shadowed. Near trees and cards share it, so they match. */
const LIGHT = /* glsl */`
float vegLeaf = 1., vegAo = 1., vegRough = .56; vec3 vegThrough = vec3( 0. ), vegSkin = vec3( 0. ), vegAlb = vec3( 0. ); uniform vec4 uVegLook; uniform float uVegWet; uniform vec3 uVegSun;
#ifdef VEG_WOOD
	#define VEG_SKIN 0.
#else
	#define VEG_SKIN vegLeaf
void RE_Direct_Veg( const in IncidentLight l, const in vec3 pos, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r ) {
	float nl = dot( n, l.direction ), on = saturate( nl ), into = saturate( dot( v, - l.direction ) ), i2 = into * into;
	r.directDiffuse += l.color * ( vegAlb * on + vegThrough * vegLeaf * ( .42 * saturate( .62 - nl * .6 ) + 1.5 * i2 * i2 + .35 * into ) ) * RECIPROCAL_PI;
	#if VEG_TIER > 0
		vec3 h = normalize( l.direction + v ); float nh = saturate( dot( n, h ) ), lh = saturate( dot( l.direction, h ) ), r2 = vegRough * vegRough, a2 = r2 * r2, d = nh * nh * ( a2 - 1. ) + 1.;
		r.directSpecular += l.color * ( on * .04 * a2 / ( 12.566371 * d * d * max( .1, lh * lh ) * ( vegRough + .5 ) ) );
	#endif
}
void RE_IndirectDiffuse_Veg( const in vec3 e, const in vec3 pos, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r ) { r.indirectDiffuse += e * vegAlb * RECIPROCAL_PI; }
void RE_IndirectSpecular_Veg( const in vec3 mirror, const in vec3 e, const in vec3 cr, const in vec3 pos, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r ) {
	vec4 q = vegRough * vec4( - 1., - .0275, - .572, .022 ) + vec4( 1., .0425, 1.04, - .04 ); float a = min( q.x * q.x, exp2( - 9.28 * saturate( dot( n, v ) ) ) ) * q.x + q.y; vec2 ab = vec2( - 1.04, 1.04 ) * a + q.zw; vec3 back = e * RECIPROCAL_PI;
	#if VEG_TIER > 1
		r.indirectSpecular += mirror * ( .04 * ab.x + ab.y );
	#else
		r.indirectSpecular += back * ( .04 * ab.x + ab.y );
	#endif
	r.indirectDiffuse += back * vegAlb * .95;
}
	#undef RE_Direct
	#define RE_Direct RE_Direct_Veg
	#undef RE_IndirectDiffuse
	#define RE_IndirectDiffuse RE_IndirectDiffuse_Veg
	#undef RE_IndirectSpecular
	#define RE_IndirectSpecular RE_IndirectSpecular_Veg
#endif
`;
const AO = /* glsl */`
	{ float a = vegAo, k = uVegLook.z; reflectedLight.indirectDiffuse *= mix( 1., a, k ); reflectedLight.indirectSpecular *= mix( 1., a * a, k ) * mix( 1., uVegLook.y, vegLeaf ); reflectedLight.directSpecular *= mix( 1., uVegLook.y, vegLeaf ); 
	// A leaf passes about as much light as it reflects, greener. Deeper in there is less of it, but it never runs out: leaves light each other.
	reflectedLight.indirectDiffuse += VEG_SKIN * vegSkin * iblIrradiance * RECIPROCAL_PI * ( .34 + .8 * a ); }
`;
const through = 'vegAlb = diffuseColor.rgb; vegSkin = diffuseColor.rgb * vec3( 1.1, 1.34, .45 ) * uVegLook.x; vegThrough = vegSkin * mix( .3, 1., vegAo );';
const swap = (s: string, a: string, b: string) => { if (!s.includes(a)) console.error('[vegetation] shader hook missing:', a); return s.replace(a, () => b); };
type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
/** Haze and cloud shadow at the vertices. Leaves are small, so nobody can tell. */
const hazeVertex = (v: string) => swap(swap(v, '#include <fog_pars_vertex>', 'varying vec3 vVegHazeT, vVegHazeA, vVegCloud;'), '#include <fog_vertex>', /* glsl */`
	{ vec3 rel = ( vec4( mvPosition.xyz, 0. ) * viewMatrix ).xyz, t = vec3( 1. ); vVegHazeA = vec3( 0. ); if ( uEnv[ 0 ].w > 0. ) vVegHazeA = frAir( cameraPosition, rel, t ).rgb; vVegHazeT = t; vVegCloud = vec3( frCloudShadow( cameraPosition + rel ) ); }`);
const hazePixel = (f: string) => swap(swap(f, '#include <fog_pars_fragment>', 'varying vec3 vVegHazeT, vVegHazeA;'), '#include <fog_fragment>', 'gl_FragColor.rgb = gl_FragColor.rgb * vVegHazeT + vVegHazeA;');
/** leaf: leaves and litter of near trees. pre: their depth. wood: trunks and boughs. list: understory, plants come from the id texture and not from the multi-draw list. */
export type Kind = 'leaf' | 'pre' | 'wood' | 'list' | 'shadow' | 'listShadow';
/** `equal`: the depth pre-pass gives exactly the same depth, so the lit pass needs no alpha test. */
export function patchPlant(m: THREE.Material, kind: Kind, equal = false) {
  const list = kind === 'list' || kind === 'listShadow', shadow = kind === 'shadow' || kind === 'listShadow';
  m.defines = { ...(m.defines ?? {}), ...(list ? { VEG_LIST: 1, USE_BATCHING: 1 } : {}), ...(shadow ? { VEG_SHADOW: 1 } : {}), ...(kind === 'wood' ? { VEG_WOOD: 1 } : {}) }; m.customProgramCacheKey = () => `veg-${kind}-${equal ? 1 : 0}-${m.defines!.VEG_TIER}`;
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, uniforms); s.vertexShader = swap(swap(swap(s.vertexShader, '#include <batching_pars_vertex>', '#include <batching_pars_vertex>\n' + VERT_PARS), '#include <batching_vertex>', 'Plant vegP = vegPlant( vegId() ); mat4 batchingMatrix = vegMatrix( vegP ); vVegTint = vegP.tint;'), '#include <begin_vertex>', 'vec3 transformed = vegDeform( vegP, vec3( position ) * 40. );');
    if (shadow) { s.fragmentShader = swap(swap(s.fragmentShader, '#include <map_pars_fragment>', FRAG_PARS), '#include <map_fragment>', list ? 'if ( vegTexel().a < .5 ) discard;' : 'if ( vegLeafTexel().a < .5 && vegLayer < 31.5 ) discard;'); return; }
    if (kind === 'pre') { s.fragmentShader = swap(swap(s.fragmentShader, '#include <map_pars_fragment>', FRAG_PARS + COVER), '#include <map_fragment>', `vec4 vegT = vegLeafTexel(); ${SWEEP} if ( vegT.a < .5 ) discard;`); return; }
    // Receivers inside a crown sit a little towards the sun, so the outer shell of leaves is lit and glows.
    if (kind !== 'wood') s.vertexShader = hazeVertex(swap(s.vertexShader, '#include <shadowmap_vertex>', `#include <shadowmap_vertex>\n#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0\n\tif ( vVegLayer < ${LITTER - .5} ) vSunShadowWorldPosition.xyz += uVegSun * .7;\n#endif`));
    let f = swap(s.fragmentShader, '#include <map_pars_fragment>', FRAG_PARS + COVER); f = swap(f, '#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + LIGHT); if (kind !== 'wood') f = hazePixel(swap(f, '#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + SUN()));
    const fine = '#if VEG_TIER > 0\n';
    f = swap(f, '#include <map_fragment>', (kind === 'wood' ? /* glsl */`
	vegLayer = floor( vVegLayer + .5 ); vegDx = dFdx( vVegUv ); vegDy = dFdy( vVegUv ); vec3 vegAt = vec3( vVegUv, vegLayer - 32. ); vec4 vegT = texture( tVegBark, vegAt ), vegN = texture( tVegBarkN, vegAt ); vegLeaf = 0.;` : kind === 'leaf' ? /* glsl */`
	vec4 vegT = vegLeafTexel(); ${equal ? '' : `${SWEEP} if ( vegT.a < .5 ) discard;`} vegLeaf = vegLayer > ${LITTER - .5} ? 0. : 1.;
	${fine} vec4 vegN = texture( tVegLeafN, vec3( vVegUv, vegLayer ) );\n#else\n vec4 vegN = vec4( .5, .5, .82, 1. );\n#endif` : /* glsl */`
	vec4 vegT = vegTexel(); if ( vegT.a < .5 ) discard; vegLeaf = vegLayer > ${LITTER - .5} ? 0. : 1.;
	${fine} vec4 vegN = vegLayer < 31.5 ? textureGrad( tVegLeafN, vec3( vVegUv, vegLayer ), vegDx, vegDy ) : textureGrad( tVegBarkN, vec3( vVegUv, vegLayer - 32. ), vegDx, vegDy );\n#else\n vec4 vegN = vec4( .5, .5, .82, 1. );\n#endif`) + /* glsl */`
	vec3 vegTint = vegLeaf > .5 ? vVegTint * mix( .93, 1.07, vVegA.y ) * vec3( mix( .96, 1.06, fract( vVegA.y * 7.3 ) ), 1., 1. ) : mix( vec3( 1. ), vVegTint, .35 );
	diffuseColor.rgb = vegT.rgb * vegTint * mix( 1., mix( .62, .86, vegLeaf ), uVegWet ); vegAo = ( vegLeaf > .5 ? .47 + .53 * pow( vVegA.x, .6 ) : .34 + .66 * vVegA.x ) * mix( 1., vegN.b, .6 ); ${through}`);
    f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = mix( .93, .56, vegLeaf ); roughnessFactor = mix( roughnessFactor, .3, uVegWet * .7 ); vegRough = roughnessFactor;');
    f = swap(f, '#include <normal_fragment_begin>', /* glsl */`
	float faceDirection = 1.; vec3 normal = normalize( vNormal ), nonPerturbedNormal = normal;
	#if VEG_TIER > 0
	{ vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ), a = cross( q1, normal ), b = cross( normal, q0 ), T = a * vegDx.x + b * vegDy.x, B = a * vegDx.y + b * vegDy.y; float d = max( dot( T, T ), dot( B, B ) ); vec2 k = ( vegN.xy * 2. - 1. ) * mix( 1.25, 1.5, vegLeaf );
	if ( d > 0. ) normal = normalize( normal + ( T * k.x + B * k.y ) * inversesqrt( d ) ); }
	#endif
	{ vec3 V = normalize( vViewPosition ); float nv = dot( normal, V ); if ( nv < .08 ) normal = normalize( normal + V * ( .08 - nv ) ); }`);
    s.fragmentShader = swap(f, '#include <aomap_fragment>', AO);
  };
  return m;
}

// ───────── distant trees: one camera-facing card each, textures baked from the full model at load
export const FRAMES = 6;
const OCT = /* glsl */`
#ifndef VEG_TIER
	#define VEG_TIER 2
#endif
#define VEG_VIEWS ( VEG_TIER > 2 ? .035 : VEG_TIER > 1 ? .055 : VEG_TIER > 0 ? .08 : .16 )
vec3 vegFrameDir( vec2 g ) { vec2 c = g / ${FRAMES - 1}. * 2. - 1.; c = vec2( c.x + c.y, c.x - c.y ) * .5; return normalize( vec3( c.x, 1. - abs( c.x ) - abs( c.y ), c.y ) ); }
void vegFrameBasis( vec3 d, out vec3 r, out vec3 u ) { vec3 a = abs( d.y ) > .999 ? vec3( 0., 0., 1. ) : vec3( 0., 1., 0. ); r = normalize( cross( a, d ) ); u = cross( d, r ); }
`;
const CARD_VERT = COMMON + OCT + /* glsl */`
uniform highp usampler2D tVegIds; attribute float aBase; uniform vec4 uVegI[ ${MODEL_N} ];
varying vec4 vVegQ01; varying vec2 vVegQ2; flat varying vec4 vVegF01, vVegPar01; flat varying vec2 vVegF2, vVegPar2; flat varying vec3 vVegW; flat varying vec4 vVegX; flat varying vec2 vVegYaw; flat varying vec4 vVegEye;
vec3 vegCard( out vec3 nrm ) {
	int i = int( aBase ) + gl_InstanceID; Plant P = vegPlant( int( texelFetch( tVegIds, ivec2( i & 511, i >> 9 ), 0 ).r ) ); vec4 I = uVegI[ P.m ]; vVegTint = P.tint; float far = vegFar( P ); vec3 C = P.p + vec3( 0., I.y * P.sy, 0. );
	#ifdef VEG_SHADOW
		vec3 e = uVegSun; float cut = .34;
	#else
		vec3 e = uVegCam.xyz - C; float cut = mix( 1.02, uVegLook0, smoothstep( ${BAND.card0}., ${BAND.card1}., far ) ); if ( far < ${BAND.card0}. ) { nrm = vec3( 0., 1., 0. ); return vec3( 0., - 1e4, 0. ); }
	#endif
	float c = cos( P.yaw ), s = sin( P.yaw ); vec3 f = normalize( e ), r = normalize( cross( abs( f.y ) > .999 ? vec3( 0., 0., 1. ) : vec3( 0., 1., 0. ), f ) ), u = cross( f, r ), sc = vec3( P.s, P.sy, P.s ); nrm = f;
	vec3 w = r * position.x * I.x * P.s + u * position.y * ( I.z * P.sy * length( f.xz ) + I.x * P.s * abs( f.y ) ); // offset from the centre
	#define TO_LOCAL( q ) ( vec3( c * q.x - s * q.z, q.y, s * q.x + c * q.z ) / sc )
	vec3 p = TO_LOCAL( w ), v = normalize( TO_LOCAL( f ) ), d = normalize( vec3( v.x, max( v.y, 0. ), v.z ) + vec3( 0., 1e-4, 0. ) ); vec2 o = d.xz / ( abs( d.x ) + d.y + abs( d.z ) ); o = vec2( o.x + o.y, o.x - o.y ) * .5 + .5; o = clamp( o, 0., 1. ) * ${FRAMES - 1}.; vec2 g = min( floor( o ), vec2( ${FRAMES - 2}. ) ), k = o - g;
	vec2 g1 = g + ( k.x > k.y ? vec2( 1., 0. ) : vec2( 0., 1. ) ), g2 = g + 1.; vVegW = vec3( min( 1. - k.x, 1. - k.y ), abs( k.x - k.y ), min( k.x, k.y ) );
	// Lean towards the closest view: sharper, and most trees then read one or two views and not three.
	vVegW *= vVegW; vVegW = max( vVegW / ( vVegW.x + vVegW.y + vVegW.z ) - VEG_VIEWS, 0. ); vVegW /= vVegW.x + vVegW.y + vVegW.z;
	vec2 q[ 3 ], z[ 3 ]; for ( int j = 0; j < 3; j ++ ) { vec3 D = vegFrameDir( j == 0 ? g : j == 1 ? g1 : g2 ), R, U; vegFrameBasis( D, R, U ); float vd = max( .15, dot( v, D ) ); vec3 h = p - v * dot( p, D ) / vd; q[ j ] = vec2( dot( h, R ), dot( h, U ) ) / I.w; z[ j ] = vec2( dot( v, R ), dot( v, U ) ) / vd; }
	vVegQ01 = vec4( q[ 0 ], q[ 1 ] ); vVegQ2 = q[ 2 ]; vVegPar01 = vec4( z[ 0 ], z[ 1 ] ); vVegPar2 = z[ 2 ]; vVegF01 = vec4( g, g1 ); vVegF2 = g2; vVegX = vec4( float( P.m ), cut, I.w * P.s, P.ph ); vVegYaw = vec2( c, s ); vVegEye = vec4( f, 1. - smoothstep( 280., 400., far ) ); return C + w;
}
`;
const CARD_FRAG = /* glsl */`
uniform mediump sampler2DArray tVegCard, tVegCardN; varying vec3 vVegTint; varying vec4 vVegQ01; varying vec2 vVegQ2; flat varying vec4 vVegF01, vVegPar01; flat varying vec2 vVegF2, vVegPar2; flat varying vec3 vVegW; flat varying vec4 vVegX; flat varying vec2 vVegYaw; flat varying vec4 vVegEye;
vec3 vegC, vegNl, vegAt[ 3 ]; float vegA, vegH, vegW3[ 3 ];
void vegFrame( int i, vec2 q, vec2 par, vec2 g, float w ) {
	vegW3[ i ] = 0.; if ( w <= 0. ) return; float n = ${FRAMES}.;
	#ifndef VEG_SHADOW
		if ( vVegEye.w > 0. ) q += par * ( textureLod( tVegCardN, vec3( ( g + clamp( q, - 1., 1. ) * .5 + .5 ) / n, vVegX.x ), 1. ).a * 2. - 1. ) * vVegEye.w; // where the crown really is behind this pixel
	#endif
	if ( max( abs( q.x ), abs( q.y ) ) > .99 ) return; vec3 t = vec3( ( g + q * .5 + .5 ) / n, vVegX.x );
	#ifdef VEG_SHADOW
		vegA += textureLod( tVegCard, t, 0. ).a * w;
	#else
		vec4 c = texture( tVegCard, t ); vegC += c.rgb * c.rgb * c.a * w; vegA += c.a * w; vegW3[ i ] = c.a * w; vegAt[ i ] = t;
	#endif
}
void vegBlend() {
	vegC = vegNl = vec3( 0. ); vegA = vegH = 0.; vec2 k = fwidth( vVegQ01.xy ) * ( .5 / ${FRAMES}. ) * vec2( textureSize( tVegCard, 0 ).xy ); float mip = max( 0., log2( max( k.x, k.y ) ) );
	vegFrame( 0, vVegQ01.xy, vVegPar01.xy, vVegF01.xy, vVegW.x ); vegFrame( 1, vVegQ01.zw, vVegPar01.zw, vVegF01.zw, vVegW.y ); vegFrame( 2, vVegQ2, vVegPar2, vVegF2, vVegW.z ); if ( vegA * ( 1. + mip * .22 ) < vVegX.y ) discard;
	#ifndef VEG_SHADOW
		for ( int i = 0; i < 3; i ++ ) if ( vegW3[ i ] > 0. ) { vec4 m = textureLod( tVegCardN, vegAt[ i ], mip ); vegNl += ( m.xyz * 2. - 1. ) * vegW3[ i ]; vegH += ( m.a * 2. - 1. ) * vegW3[ i ]; }
	#endif
	float q = 1. / max( vegA, 1e-3 ); vegC *= q; vegNl *= q; vegH *= q;
}
`;
export function patchCard(m: THREE.Material, o: { shadow?: boolean }) {
  m.defines = { ...(m.defines ?? {}), ...(o.shadow ? { VEG_SHADOW: 1 } : {}) }; m.customProgramCacheKey = () => `veg-card-${o.shadow ? 1 : 0}-${m.defines!.VEG_TIER}`;
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, uniforms); s.vertexShader = swap(s.vertexShader, '#include <batching_pars_vertex>', '#include <batching_pars_vertex>\n' + CARD_VERT.replace('uVegLook0', 'uVegLook.w').replace('uniform vec3 uVegSun;', 'uniform vec3 uVegSun; uniform vec4 uVegLook;'));
    s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', o.shadow ? 'vec3 vegNrm; vec3 transformed = vegCard( vegNrm );' : 'vec3 transformed = vegAt;');
    if (o.shadow) { s.fragmentShader = swap(swap(s.fragmentShader, '#include <map_pars_fragment>', CARD_FRAG), '#include <map_fragment>', 'vegBlend();'); return; }
    s.vertexShader = hazeVertex(swap(s.vertexShader, '#include <beginnormal_vertex>', 'vec3 objectNormal; vec3 vegAt = vegCard( objectNormal );'));
    let f = swap(s.fragmentShader, '#include <map_pars_fragment>', CARD_FRAG + 'vec3 vegShift = vec3( 0. );'); f = swap(f, '#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + LIGHT);
    // The card is flat: rebuild where on the crown this pixel lies, so a far tree has a lit and a shaded side like a near one.
    f = hazePixel(swap(f, '#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + SUN(' + vegShift')));
    f = swap(f, '#include <map_fragment>', /* glsl */`
	vegBlend(); vegAo = .47 + .53 * pow( saturate( length( vegNl ) ), .6 ); vec3 vegW = normalize( vegNl + vec3( 0., 1e-3, 0. ) ); vegW = vec3( vVegYaw.x * vegW.x + vVegYaw.y * vegW.z, vegW.y, - vVegYaw.y * vegW.x + vVegYaw.x * vegW.z ); vegShift = vVegEye.xyz * vegH * vVegX.z + uVegSun * .7; vegLeaf = 1.; vegBeyond = mix( .12, 1., smoothstep( -.3, .45, dot( vegW, uVegSun ) ) * smoothstep( .55, .9, vegAo ) );
	diffuseColor.rgb = vegC * vVegTint * mix( 1., .86, uVegWet ); ${through}`);
    f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = .62; vegRough = .62;'); f = swap(f, '#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize( mat3( viewMatrix ) * vegW ), nonPerturbedNormal = vec3( 0., 0., 1. ); { vec3 V = normalize( vViewPosition ); float nv = dot( normal, V ); if ( nv < .08 ) normal = normalize( normal + V * ( .08 - nv ) ); }');
    s.fragmentShader = swap(f, '#include <aomap_fragment>', AO + '\treflectedLight.directSpecular *= .45;\n');
  };
  return m;
}
/** Bakes the frames: one instanced draw covers the whole sheet, each instance is a view direction. */
export const BAKE_VERT = OCT + /* glsl */`
in vec3 position, normal; in vec2 uv; in vec4 aData, aOff; uniform vec4 uBox; out vec2 vVegUv; out vec2 vVegA; flat out float vVegLayer; out vec3 vCell, vN;
void main() {
	vec3 p = position * 40. - vec3( 0., uBox.y, 0. ); vec2 g = vec2( gl_InstanceID % ${FRAMES}, gl_InstanceID / ${FRAMES} ); vec3 D = vegFrameDir( g ), R, U; vegFrameBasis( D, R, U ); vec3 q = vec3( dot( p, R ), dot( p, U ), dot( p, D ) ) / uBox.w; vCell = q; vN = normal;
	float layer = floor( aData.x * 255. + .5 ); layer -= floor( layer / 64. ) * 64.; vVegLayer = layer; vVegUv = uv * ( layer > 31.5 ? 32. : 1. ); vVegA = aData.yw; gl_Position = vec4( ( g + q.xy * .5 + .5 ) / ${FRAMES}. * 2. - 1., - q.z * .98, 1. );
}`;
export const BAKE_FRAG = 'precision highp float; precision highp sampler2DArray;\n' + FRAG_PARS.replace(/varying vec3 vVegTint;/, '').replace(/flat varying/g, 'flat in').replace(/varying/g, 'in') + /* glsl */`
in vec3 vCell, vN; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main() { if ( max( abs( vCell.x ), abs( vCell.y ) ) > 1. ) discard; vec4 t = vegTexel(); if ( t.a < .5 || abs( vegLayer - ${LITTER}. ) < .5 ) discard; bool bark = vegLayer > 31.5; float ao = vVegA.x * ( bark ? 1. : mix( 1., textureGrad( tVegLeafN, vec3( vVegUv, vegLayer ), vegDx, vegDy ).b, .8 ) );
	o0 = vec4( sqrt( t.rgb * ( bark ? 1. : mix( .93, 1.07, vVegA.y ) ) ), 1. ); o1 = vec4( normalize( vN ) * ao * .5 + .5, vCell.z * .5 + .5 ); }`;
export const RESOLVE_FRAG = /* glsl */`
precision highp float; uniform sampler2D tA, tB; uniform float uMode; in vec2 vUv; layout(location=0) out vec4 o0;
void main() { float l = uMode < .5 ? 1. : 2.; vec4 a = textureLod( tA, vUv, l ), b = textureLod( tB, vUv, l ); float al = a.a; for ( float k = l + .5; k < 7. && a.a < .04; k += .5 ) { a = textureLod( tA, vUv, k ); b = textureLod( tB, vUv, k ); } float q = 1. / max( a.a, 1e-3 ); o0 = uMode < .5 ? vec4( a.rgb * q, al ) : a.a < .004 ? vec4( .5, .75, .5, .5 ) : b * q; }`;
