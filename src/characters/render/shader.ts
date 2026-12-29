/**
 * People are drawn instanced. Each instance has a slot in the `uInst` texture (placement, tints) that names a row of the `uBones` texture
 * (bone matrices in the person's own space). One vertex shader serves the near models, the far crowd and their shadows.
 */
import * as THREE from 'three';

/** Texels per instance slot. 0-2 placement rows, 3 [bone row, build, fade, seed], 4 top tint, 5 bottom tint, 6 hair tint, 7 [skin tone, crowd model] */
export const INST = 8;
export type Uniforms = Record<string, { value: unknown }>;

const VERT_PARS = /* glsl */ `
uniform highp sampler2D uBones; uniform highp sampler2D uInst;
attribute float aSlot;
varying vec2 vUvC; varying vec3 vRest; flat varying vec4 vTop; flat varying vec4 vBottom; flat varying vec4 vHair; flat varying vec4 vSkinC; flat varying vec4 vMisc;
#ifdef FAR_CROWD
uniform highp usampler2D uCrowd; uniform int uCorners; uniform int uFirst; varying vec3 vMaskC;
#else
attribute vec4 aBone; attribute vec4 aWeight; attribute float aKind; varying float vKind;
#endif
vec3 pPos, pNor;
vec4 instTexel( int s, int i ) { return texelFetch( uInst, ivec2( i, s ), 0 ); }
void person() {
	int s = int( aSlot + .5 ); vec4 r0 = instTexel( s, 0 ), r1 = instTexel( s, 1 ), r2 = instTexel( s, 2 ); vMisc = instTexel( s, 3 ); vTop = instTexel( s, 4 ); vBottom = instTexel( s, 5 ); vHair = instTexel( s, 6 ); vSkinC = instTexel( s, 7 );
	int row = int( vMisc.x + .5 ); vec3 p, n; vec4 m0 = vec4( 0. ), m1 = vec4( 0. ), m2 = vec4( 0. );
	#ifdef FAR_CROWD
		int v = ( gl_VertexID + int( vSkinC.w + .5 ) * uCorners + uFirst ) * 2; ivec2 at = ivec2( v % 512, v / 512 ); uvec4 a = texelFetch( uCrowd, at, 0 ), b = texelFetch( uCrowd, at + ivec2( 1, 0 ), 0 );
		p = vec3( a.xyz ) / 65535. * 2.2 - vec3( 1.1, .1, 1.1 ); n = vec3( float( a.w & 255u ), float( a.w >> 8 ), float( b.x & 255u ) ) / 127.5 - 1.; float w = float( b.x >> 8 ) / 255.; int j0 = int( b.y & 255u ) * 3, j1 = int( b.y >> 8 ) * 3;
		vUvC = vec2( float( b.z & 255u ), float( b.z >> 8 ) ) / 255.; vUvC.y = ( vUvC.y * .984 + .008 + vSkinC.w ) * uPeople; vMaskC = vec3( float( b.w & 31u ), float( ( b.w >> 5 ) & 31u ), float( ( b.w >> 10 ) & 31u ) ) / 31.; float onHead = float( b.w >> 15 ); vMaskC.x *= 1. - onHead; vRest = vec3( p.xy, onHead );
		m0 = texelFetch( uBones, ivec2( j0, row ), 0 ) * w + texelFetch( uBones, ivec2( j1, row ), 0 ) * ( 1. - w ); m1 = texelFetch( uBones, ivec2( j0 + 1, row ), 0 ) * w + texelFetch( uBones, ivec2( j1 + 1, row ), 0 ) * ( 1. - w ); m2 = texelFetch( uBones, ivec2( j0 + 2, row ), 0 ) * w + texelFetch( uBones, ivec2( j1 + 2, row ), 0 ) * ( 1. - w );
	#else
		p = position * uBox - vec3( uBox * .5, .1, uBox * .5 ); n = normal; vUvC = uv; vKind = aKind; vRest = p;
		for ( int i = 0; i < 4; i ++ ) { float w = aWeight[ i ]; if ( w <= 0. ) continue; int j = int( aBone[ i ] + .5 ) * 3; m0 += texelFetch( uBones, ivec2( j, row ), 0 ) * w; m1 += texelFetch( uBones, ivec2( j + 1, row ), 0 ) * w; m2 += texelFetch( uBones, ivec2( j + 2, row ), 0 ) * w; }
	#endif
	#ifdef SHADE
		p -= n * .014; // the shadow body is coarser than the visible one: keep it inside, or skin and shirts get blotches
	#endif
	// build: clothes and flesh grow or shrink along the normal, not the head, hands or feet
	p += n * vMisc.y * smoothstep( .1, .3, p.y ) * ( 1. - smoothstep( 1.34, 1.44, p.y ) ) * ( 1. - smoothstep( .55, .7, abs( p.z ) ) );
	vec4 q = vec4( p, 1. ); q = vec4( dot( m0, q ), dot( m1, q ), dot( m2, q ), 1. ); n = vec3( dot( m0.xyz, n ), dot( m1.xyz, n ), dot( m2.xyz, n ) );
	pPos = vec3( dot( r0, q ), dot( r1, q ), dot( r2, q ) ); pNor = vec3( dot( r0.xyz, n ), dot( r1.xyz, n ), dot( r2.xyz, n ) );
}
`;
const FRAG_PARS = /* glsl */ `
varying vec2 vUvC; varying vec3 vRest; flat varying vec4 vTop; flat varying vec4 vBottom; flat varying vec4 vHair; flat varying vec4 vSkinC; flat varying vec4 vMisc;
uniform sampler2D uCol;
float pSkin = 0., pHair = 0., pEye = 0., pCloth = 0., pRough = .8, pDetail = 0.; vec3 pTexN = vec3( 0., 0., 1. );
float pLum( vec3 c ) { return dot( c, vec3( .2126, .7152, .0722 ) ); }
float pHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float pNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( pHash( i ), pHash( i + vec2( 1., 0. ) ), f.x ), mix( pHash( i + vec2( 0., 1. ) ), pHash( i + vec2( 1., 1. ) ), f.x ), f.y ); }
/** Swap a garment's colour but keep its folds, seams and prints. t.a = how much. */
vec3 pTint( vec3 c, vec4 t, float mean, float m ) { float k = clamp( pLum( c ) / mean, 0., 3. ); k = k < 1. ? mix( .12, 1., k ) : 1. + ( k - 1. ) * .55; return mix( c, min( t.rgb * k, vec3( .85 ) ), t.a * m ); }
void pFade() { if ( vMisc.z < 1. && fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( .06711056, .00583715 ) ) ) ) >= vMisc.z ) discard; }
`;
/** Light bleeding through skin: a wider, redder terminator than plain Lambert, applied to the direct light only. */
const SKIN = /* glsl */ `
void RE_Direct_Person( const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 Nc, const in PhysicalMaterial M, inout ReflectedLight R ) {
	RE_Direct_Physical( L, P, N, V, Nc, M, R ); if ( pSkin + pHair < .01 ) return; float nl = dot( N, L.direction ), plain = saturate( nl );
	vec3 w = vec3( .34, .13, .07 ) * pSkin + vec3( .3 ) * pHair, wrap = saturate( ( nl + w ) / ( ( 1. + w ) * ( 1. + w ) ) ); R.directDiffuse += L.color * max( wrap - plain, - plain * .12 ) * M.diffuseContribution * RECIPROCAL_PI;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Person
`;
const SOLID_MAP = /* glsl */ `
	pFade(); vec4 pTex = texture2D( uCol, vUvC ); vec3 pMask = texture2D( uMsk, vUvC ).rgb; vec4 pN = texture2D( uNrm, vUvC ); bool pHead = vUvC.x > .5; pSkin = pMask.b;
	if ( pHead ) { pEye = pMask.r; pHair = pMask.g; diffuseColor.rgb = pTint( pTex.rgb, vHair, .03, pHair ); diffuseColor.rgb *= mix( 1., .62, pEye * smoothstep( .12, .5, pLum( pTex.rgb ) ) ); }
	else { pCloth = max( pMask.r, pMask.g ); diffuseColor.rgb = pTint( pTint( pTex.rgb, vTop, uLum.x, pMask.r ), vBottom, uLum.y, pMask.g ); }
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vSkinC.rgb, pSkin ); pRough = pN.b; pTexN = vec3( pN.rg * 2. - 1., 0. );
	// photographs carry their own highlights and are a little pale; settle them before our light adds its own
	diffuseColor.rgb = mix( diffuseColor.rgb, pow( diffuseColor.rgb, vec3( 1.08, 1.12, 1.14 ) ), pSkin );
	pDetail = 1. - smoothstep( 1.2, 5., length( vViewPosition ) );
	if ( pDetail > 0. && pCloth > .3 ) { vec2 t = vUvC * vec2( 2., 1. ) * 620.; float weave = sin( t.x * 6.2832 ) * sin( t.y * 6.2832 ); diffuseColor.rgb *= 1. + weave * .07 * pDetail; pTexN.xy += vec2( cos( t.x * 6.2832 ), cos( t.y * 6.2832 ) ) * .05 * pDetail; }
	if ( pDetail > 0. && pSkin > .3 ) { vec2 t = vUvC * vec2( 2., 1. ) * 420.; float a = pNoise( t ), b = pNoise( t + vec2( .6, 0. ) ), c = pNoise( t + vec2( 0., .6 ) ); pTexN.xy += vec2( a - b, a - c ) * .3 * pDetail * pSkin; pRough += ( a - .5 ) * .12 * pDetail; }
	pTexN.z = sqrt( max( .05, 1. - dot( pTexN.xy, pTexN.xy ) ) );
	pRough = mix( pRough, clamp( pRough, .42, .62 ), pSkin ); pRough = mix( pRough, clamp( pRough + .08, .42, .8 ), pHair ); if ( pEye > .5 ) { pRough = .06; pTexN = vec3( 0., 0., 1. ); }
	diffuseColor.rgb *= 1. - uWetness * pCloth * .45; pRough = mix( pRough, pRough * .55, uWetness * ( .5 + .5 * pSkin ) );
`;
const FAR_MAP = /* glsl */ `
	pFade(); vec4 pTex = texture2D( uCol, vUvC ); pSkin = vMaskC.z; pHair = vRest.z > .5 ? vMaskC.y : 0.; vec2 pLumA = vec2( .12 ); pCloth = 1. - pSkin;
	float tl = pLum( pTex.rgb ); diffuseColor.rgb = mix( pTex.rgb, vTop.rgb * mix( .74, 1.12, smoothstep( 0., .4, tl ) ), vTop.a * vMaskC.x ); diffuseColor.rgb = mix( diffuseColor.rgb, vBottom.rgb * mix( .74, 1.12, smoothstep( 0., .4, tl ) ), vBottom.a * ( vRest.z > .5 ? 0. : vMaskC.y ) ); diffuseColor.rgb = mix( diffuseColor.rgb, vHair.rgb, vHair.a * pHair );
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vSkinC.rgb, pSkin ); diffuseColor.rgb *= 1. - uWetness * pCloth * .4; pRough = .82;
`;
const CARD_MAP = /* glsl */ `
	pFade(); vec4 pTex = texture2D( uCol, vUvC ); bool pPart = vKind > .75; float a = pTex.a;
	#ifdef FRINGE
		if ( a < .03 || ( pPart && a > .9 ) ) discard; diffuseColor.a = a;
	#else
		// mip levels thin out the strands; win some of it back
		vec2 px = fwidth( vUvC ) * 512.; a *= 1. + .3 * max( 0., .5 * log2( max( dot( px, px ), 1e-6 ) ) ); if ( a < ( pPart ? .5 : .55 ) ) discard;
	#endif
	pHair = pPart ? 0. : 1.; pCloth = 0.; diffuseColor.rgb = pPart ? pTex.rgb : pTint( pTex.rgb, vHair, .03, 1. ); pRough = pPart ? .5 : .58; diffuseColor.rgb *= 1. - uWetness * pHair * .3;
`;
const NORMAL = /* glsl */ `
	{ vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 s0 = dFdx( vUvC ), s1 = dFdy( vUvC ); vec3 N = normal, a = cross( q1, N ), b = cross( N, q0 ), T = a * s0.x + b * s1.x, D = a * s0.y + b * s1.y; float d = max( dot( T, T ), dot( D, D ) ), k = d == 0. ? 0. : inversesqrt( d ); normal = normalize( T * ( pTexN.x * k ) - D * ( pTexN.y * k ) + N * pTexN.z ); }
`;

export type Part = 'solid' | 'cards' | 'fringe' | 'far';
/** Patch a standard or depth material so it draws people. `u` is shared by reference. */
export function dress(m: THREE.Material, part: Part, u: Uniforms, depth = false) {
  const far = part === 'far', prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r); Object.assign(s.uniforms, u); const head = (depth ? '#define SHADE\n' : '') + (far ? '#define FAR_CROWD\nuniform float uPeople;\n' : 'uniform float uBox;\n') + VERT_PARS;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + head).replace('#include <begin_vertex>', depth ? 'person(); vec3 transformed = pPos;' : 'vec3 transformed = pPos;').replace('#include <beginnormal_vertex>', depth ? '#include <beginnormal_vertex>' : 'person(); vec3 objectNormal = pNor;');
    const pars = FRAG_PARS + (part === 'solid' ? 'uniform sampler2D uNrm; uniform sampler2D uMsk; uniform vec2 uLum;\n' : '') + (far ? 'varying vec3 vMaskC;\n' : 'varying float vKind;\n') + 'uniform float uWetness;\n';
    if (depth) { s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + pars).replace('#include <map_fragment>', part === 'cards' ? 'pFade(); if ( texture2D( uCol, vUvC ).a < .5 ) discard;' : 'pFade();'); return; }
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + (part === 'fringe' ? '#define FRINGE\n' : '') + pars).replace('#include <map_fragment>', part === 'solid' ? SOLID_MAP : far ? FAR_MAP : CARD_MAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( pRough, .05, 1. );').replace('#include <normal_fragment_maps>', part === 'solid' ? NORMAL : '').replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + SKIN);
  };
  m.customProgramCacheKey = () => `person-${part}-${depth ? 'd' : 'c'}`; return m;
}
