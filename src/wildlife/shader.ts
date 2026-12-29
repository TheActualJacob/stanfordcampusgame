/**
 * The one look all animals share: a standard material that skins from a texture and draws hair, feathers, horn and wet eyes in code.
 * Two programs in all (this one and its shadow), whatever the number of species. Units of the packed vertices: 0.1 mm.
 */
import * as THREE from 'three';
export type Uniforms = Record<string, { value: unknown }>;
const VERT = /* glsl */ `
uniform highp sampler2D uWBones;
/* colour, kind * 32 + gloss */ attribute vec4 aCol; /* hair length, openness */ attribute vec2 aMore; attribute vec4 aJoint; attribute vec4 aWeight; /* row, shell 0..1, seed, grain */ attribute vec4 aInst;
varying vec3 vWCol; varying float vWKind; varying vec2 vWUv; varying vec4 vWMix; varying vec3 vWRest; varying vec4 vWInst;
vec3 wPos, wNor;
void animal() {
	vWInst = aInst;
	int row = int( aInst.x + .5 ); vec4 a = vec4( 0. ), b = vec4( 0. ), c = vec4( 0. );
	for ( int i = 0; i < 4; i ++ ) { float w = aWeight[ i ]; if ( w <= 0. ) continue; int j = int( aJoint[ i ] + .5 ) * 3; a += texelFetch( uWBones, ivec2( j, row ), 0 ) * w; b += texelFetch( uWBones, ivec2( j + 1, row ), 0 ) * w; c += texelFetch( uWBones, ivec2( j + 2, row ), 0 ) * w; }
	vec4 q = vec4( position * 1e-4, aMore.x * 1e-5 ); vec3 n = normal; float h = aInst.y;
	if ( h > 0. ) { vec3 comb = vec3( - .9, - .42, 0. ); comb -= n * dot( comb, n ); q.xyz += ( n * h * .72 + comb * h * h * .85 ) * q.w; }
	vWRest = q.xyz; q.w = 1.; vec4 p = q; wPos = vec3( dot( a, p ), dot( b, p ), dot( c, p ) ); wNor = normalize( vec3( dot( a.xyz, n ), dot( b.xyz, n ), dot( c.xyz, n ) ) );
	vWCol = aCol.rgb / 255.; vWCol = vWCol * ( vWCol * ( vWCol * .305306011 + .682171111 ) + .012522878 ); float k = floor( aCol.a / 32. ); vWKind = k; vWUv = uv * 1e-4;
	vWMix = vec4( ( aCol.a - k * 32. ) / 31., aMore.y / 255., h, aMore.x * 1e-5 );
}
`;
const FRAG = /* glsl */ `
varying vec3 vWCol; varying float vWKind; varying vec2 vWUv; varying vec4 vWMix; varying vec3 vWRest; varying vec4 vWInst; uniform float uWWet, uWFrame;
float wHair = 0., wRough = .8, wGlass = 0., wThin = 0., wLong = 0., wLobe = 60.; vec3 wBump = vec3( 0. ), wSheen = vec3( 0. ), wTan = vec3( 0. ); float wSpec = 1., wTight = 3.;
float wHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( .1031, .103, .0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float wNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( wHash( i ), wHash( i + vec2( 1., 0. ) ), f.x ), mix( wHash( i + vec2( 0., 1. ) ), wHash( i + vec2( 1., 1. ) ), f.x ), f.y ); }
/** Overlapping rounded feathers, the front ones on top. x runs towards the tail. Returns how far along its feather this point is (1 = tip), where across, and a number per feather. */
vec3 wScales( vec2 p ) { for ( float r = -1.; r < .5; r ++ ) { float row = floor( p.x ) + r, y = p.y + .5 * mod( row, 2. ), col = floor( y ); y -= col + .5; float reach = 1.02 + .6 * sqrt( max( 0., 1. - 3.9 * y * y ) ), t = ( p.x - row ) / reach; if ( t < 1. || r > -.5 ) return vec3( min( t, 1. ), y, wHash( vec2( row, col ) + 3. ) ); } return vec3( 0. ); }
void wPaint( inout vec4 col ) {
	float kind = floor( vWKind + .5 ), gloss = vWMix.x, fur = vWMix.w, shell = vWMix.z, seed = vWInst.z, grain = vWInst.w; vec3 c = vWCol; vec2 q = vWUv; c *= .9 + .2 * seed; c = mix( c, c * mix( vec3( 1.06, 1., .92 ), vec3( .95, 1., 1.07 ), fract( seed * 7.3 ) ), .8 );
	vec2 px = vec2( length( vec2( dFdx( q.x ), dFdy( q.x ) ) ), length( vec2( dFdx( q.y ), dFdy( q.y ) ) ) );
	if ( shell > 0. && kind > .5 ) discard;
	if ( kind < .5 ) { // hair
		vec2 f = vec2( 210., 1700. ) / grain, s = q * f; float fine = 1. - smoothstep( .35, 1.1, px.y * f.y ), mid = 1. - smoothstep( .35, 1.1, px.y * f.y * .3 ), a = wNoise( s + seed * 40. ), b = wNoise( s * vec2( .45, .27 ) + 7. );
		if ( shell > 0. ) { float keep = .35 * a + .65 * wNoise( s * vec2( 1.7, .8 ) + 31. ); keep = mix( .5, keep, max( fine, .4 ) ); float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) + uWFrame ); if ( keep < .17 + ( shell + ( ign - .5 ) * .09 ) * .62 ) discard; float tip = smoothstep( .35, .8, shell ), id = wNoise( s * vec2( .55, 1. ) + 90. ); c *= .66 + .5 * shell; c = mix( c, c * 1.9 + .035, tip * gloss * smoothstep( .56, .66, id ) ); c = mix( c, c * .36, tip * gloss * smoothstep( .4, .3, id ) ); }
		else { float id = wNoise( s * vec2( .55, 1. ) + 90. ), k = gloss * max( fine, mid * .55 ); c *= mix( 1., .86, smoothstep( .004, .014, fur ) * .6 ); c = mix( c, c * 1.8 + .03, k * smoothstep( .56, .68, id ) * .8 ); c = mix( c, c * .42, k * smoothstep( .42, .3, id ) * .8 ); }
		c *= 1. + ( a - .5 ) * .62 * fine + ( b - .5 ) * .5 * mid; wBump = vec3( ( b - .5 ) * .3 * mid, ( a - .5 ) * .9 * fine + ( b - .5 ) * .5 * mid, 0. ); wHair = smoothstep( 0., .006, fur ); wRough = .82; wSpec = .4; wLong = smoothstep( .012, .028, fur ); wSheen = ( c * .9 + .035 ) * wHair * ( 1. - .45 * gloss );
		c *= 1. - uWWet * .4; wRough -= uWWet * .25;
	} else if ( kind < 1.5 ) { // small feathers
		vec2 f = vec2( 135., 120. ) / grain, s = q * f; s += ( vec2( wNoise( s * .7 ), wNoise( s * .7 + 40. ) ) - .5 ) * .55; float near = 1. - smoothstep( .25, .8, max( px.x * f.x, px.y * f.y ) ); vec3 w = wScales( s ); float barb = wNoise( vec2( ( w.y * 1.4 + w.x * .5 * sign( w.y ) ) * 16., w.x * 4. ) + w.z * 50. ), soft = wNoise( s * .31 + seed * 20. );
		c *= 1. + near * ( ( w.z - .5 ) * .12 + ( barb - .5 ) * .18 + smoothstep( .74, .98, w.x ) * .06 - smoothstep( .6, .3, w.x ) * .1 ) + ( soft - .5 ) * .14; wBump = near * vec3( ( w.x - .6 ) * .16, w.y * .14 + ( barb - .5 ) * .22, 0. ); wHair = .35; wSpec = .28 + .3 * gloss * gloss; wRough = mix( .82, .46, gloss ); wLobe = 0.; wTight = 16.; wSheen = mix( vec3( .34, .42, .66 ), c * 2.2, smoothstep( .015, .07, dot( c, vec3( .33 ) ) ) ) * gloss * gloss * .6;
		if ( gloss > .8 ) { float v = saturate( dot( normalize( vNormal ), normalize( vViewPosition ) ) ), k = fract( v * .75 + .1 ); vec3 sheen = .5 + .5 * cos( 6.2832 * ( k + vec3( .02, .36, .68 ) ) ); c = mix( c, c * ( .55 + sheen * 1.3 ) + sheen * .006, smoothstep( .8, 1., gloss ) * .5 ); wRough = .4; }
		c *= 1. - uWWet * .18; wRough -= uWWet * .2;
	} else if ( kind > 6.5 ) { // a closed wing: long feathers side by side, each with a paler rim on its lower edge
		float y = q.y * 11. + .25 * wNoise( vec2( q.x * 60., q.y * 9. ) ), e = fract( y ), id = floor( y ), nb = 1. - smoothstep( .25, .8, px.y * 11. ), rim = smoothstep( .74, .93, e ), gap = smoothstep( .13, .0, e ) + smoothstep( .985, 1., e ), barb = wNoise( vec2( q.x * 700. / grain + e * 5., y * 3. ) ), fb = 1. - smoothstep( .3, 1., px.x * 700. / grain );
		c *= 1. + ( wHash( vec2( id, 3. ) ) - .5 ) * .14; c = mix( c, c * 1.45 + .012, rim * nb * .7 ); c *= 1. - gap * nb * .42 + ( barb - .5 ) * .18 * fb; wBump = vec3( ( barb - .5 ) * .18 * fb, ( e - .5 ) * .5 * nb, 0. ); wRough = mix( .72, .38, gloss ); wHair = .2; c *= 1. - uWWet * .15;
	} else if ( kind < 2.5 ) { // long feathers: v runs across, 0 is the shaft
		float near = 1. - smoothstep( .3, 1., px.y * 9. ), shaft = 1. - smoothstep( .03, .09 + px.y, abs( q.y * 1e4 * 1e-4 ) ), barb = wNoise( vec2( ( q.x * 900. / grain - abs( q.y ) * 5. ), q.y * 2. ) );
		float nb = 1. - smoothstep( .3, 1., px.x * 900. / grain ); c *= 1. + ( barb - .5 ) * .22 * nb - shaft * .3 * near; wBump = vec3( ( barb - .5 ) * .2 * nb, shaft * .2 * near + q.y * .12, 0. ); wRough = mix( .7, .42, gloss ); wThin = 1.; wSpec = .28 + .3 * gloss * gloss; wLobe = 24.; wTight = 14.; wSheen = mix( vec3( .34, .42, .66 ), c * 2.2, smoothstep( .015, .07, dot( c, vec3( .33 ) ) ) ) * gloss * gloss * .95; c *= 1. - uWWet * .15;
	} else if ( kind < 3.5 ) { wRough = mix( .7, .22, gloss ); c *= .92 + .16 * wNoise( vWRest.xy * 900. / grain ); }
	else if ( kind < 4.5 ) { float a = wNoise( vWRest.xy * 1500. / grain + vWRest.z * 900. ), b = wNoise( vWRest.zy * 420. / grain ); c *= .84 + .3 * a * b + .08; wRough = mix( .8, .24, gloss ); wBump = vec3( a - .5, b - .5, 0. ) * .35; }
	else if ( kind < 5.5 ) { wRough = .035; wGlass = 1.; }
	else { wRough = .5; c *= .9 + .2 * wNoise( vWRest.xy * 300. ); }
	float grey = dot( c, vec3( .3, .59, .11 ) ); c = mix( vec3( grey ), c, .84 ); col.rgb = min( c * ( kind < .5 ? 1.2 : 1.16 ), vec3( .82 ) ) * mix( .66, 1., vWMix.y );
}
`;
const NORMAL = /* glsl */ `
	{ vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 s0 = dFdx( vWUv ), s1 = dFdy( vWUv ); vec3 N = normal, a = cross( q1, N ), b = cross( N, q0 ), T = a * s0.x + b * s1.x, D = a * s0.y + b * s1.y; float d = max( dot( T, T ), dot( D, D ) ), k = d == 0. ? 0. : inversesqrt( d ); wTan = T * k; normal = normalize( N - T * ( wBump.x * k ) - D * ( wBump.y * k ) ); }
`;
/** Light goes a little way round hair, shines through thin feathers, and lights up the rim against the sun. */
const LIGHT = /* glsl */ `
void RE_Direct_Animal( const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 Nc, const in PhysicalMaterial M, inout ReflectedLight R ) {
	RE_Direct_Physical( L, P, N, V, Nc, M, R ); float nl = dot( N, L.direction ), plain = saturate( nl ), w = wHair * .38, wrap = saturate( ( nl + w ) / ( ( 1. + w ) * ( 1. + w ) ) ); vec3 e = L.color * M.diffuseContribution * RECIPROCAL_PI;
	R.directDiffuse += e * ( wrap - plain * .6 ) * wHair;
	float rim = pow( 1. - saturate( dot( N, V ) ), 2.5 ), away = pow( saturate( - dot( V, L.direction ) * .5 + .5 ), 3. ); R.directDiffuse += e * rim * away * ( .25 + saturate( nl + .6 ) ) * wHair * 1.5;
	if ( wSheen.b > 0. ) { vec3 H = normalize( L.direction + V ); float th = dot( wTan + N * .12, H ); R.directSpecular += L.color * wSheen * pow( max( 0., 1. - th * th ), wLobe ) * pow( saturate( dot( N, H ) ), wTight ) * saturate( nl * 1.4 + .15 ) * .3; }
	R.directDiffuse += e * wLong * ( .05 + .9 * away * saturate( - nl + .4 ) ) * vec3( 1.1, .95, .7 );
	R.directDiffuse += e * saturate( - nl ) * wThin * vec3( .5, .42, .3 );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Animal
`;
export function dress<T extends THREE.Material>(m: T, u: Uniforms, depth = false): T {
  const prev = m.onBeforeCompile; m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r); Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT)
      .replace('#include <begin_vertex>', depth ? 'animal(); vec3 transformed = wPos;' : 'vec3 transformed = wPos;').replace('#include <beginnormal_vertex>', depth ? '#include <beginnormal_vertex>' : 'animal(); vec3 objectNormal = wNor;');
    if (depth) return; s.fragmentShader = s.fragmentShader.replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>\n' + FRAG).replace('#include <map_fragment>', 'wPaint( diffuseColor );').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( wRough, .03, 1. );').replace('#include <normal_fragment_maps>', NORMAL).replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n\tmaterial.specularColor *= wSpec; material.specularColorBlended *= wSpec; material.specularF90 *= wSpec * ( wSpec < .99 ? .22 : 1. ); /* hair and barbs scatter what a flat face would mirror at a low angle */').replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + LIGHT);
  };
  m.customProgramCacheKey = () => `wildlife-${depth ? 'd' : 'c'}`; return m;
}
