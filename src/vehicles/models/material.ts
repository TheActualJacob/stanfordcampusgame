/**
 * Three materials draw every vehicle: a clear-coated opaque one and see-through glass for the nearest few, and a plain one for all others (panes are dark and opaque there). Per vertex: colour + occlusion, roughness / metal / paint / detail pattern, texture layer, lamp and side ids.
 * Per vehicle: a row of eight texels (paint, dirt, lamps, damage, size), so vehicles of all kinds and states share one draw call.
 */
import * as THREE from 'three';
import type { FleetAssets } from './load';
/** Matrix slots per vehicle. */ export const SLOTS = 20;
/** Texels per vehicle in uFleet. */ export const ROW = 8;
export interface FleetUniforms { [k: string]: { value: any } }

const PARS = /* glsl */`
uniform highp sampler2D uFleet;
vec4 carRow( int car, int k ) { return texelFetch( uFleet, ivec2( k, car ), 0 ); }
float vh1( vec3 p ) { p = fract( p * vec3( .1031, .1030, .0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
vec3 vh3( vec3 p ) { p = fract( p * vec3( .1031, .1030, .0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.xxy + p.yxx ) * p.zyx ); }
float vnoise( vec3 p ) { vec3 i = floor( p ), f = p - i; f = f * f * ( 3. - 2. * f ); return mix( mix( mix( vh1( i ), vh1( i + vec3( 1, 0, 0 ) ), f.x ), mix( vh1( i + vec3( 0, 1, 0 ) ), vh1( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( vh1( i + vec3( 0, 0, 1 ) ), vh1( i + vec3( 1, 0, 1 ) ), f.x ), mix( vh1( i + vec3( 0, 1, 1 ) ), vh1( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
`;
const VERT_PARS = /* glsl */`
#include <common>
${PARS}
attribute vec4 aCol; attribute vec4 aMat; attribute vec4 aIds; attribute vec2 aTex;
varying vec3 vCar; varying vec4 vTone; varying vec4 vLook; varying vec2 vTx; varying float vDent; flat varying vec4 vIds; flat varying int vRow;
/** Crushed ends and sides. Moves panels inwards with uneven folds; returns how badly this spot is hit. */
float crush( inout vec3 p, int car ) {
	vec4 a = carRow( car, 3 ), h = carRow( car, 6 ); float top = carRow( car, 4 ).x; if ( a.x + a.y + a.z + a.w + top < .01 ) return 0.;
	float seed = carRow( car, 0 ).w * 91., n = vnoise( p * 3.1 + seed ), m = vnoise( p * 7.7 - seed ), low = smoothstep( .05, .4, p.y ); vec3 q = p; float hit = 0.;
	float z = h.x * .5, k = clamp( ( p.x - ( h.x - z ) ) / z, 0., 1. ), f = a.x * k * ( .55 + .75 * n ); q.x -= f * k * z * .4; q.y += f * ( m - .42 ) * .17 * low; q.z += f * ( n - .5 ) * .14 * p.z; hit = max( hit, f );
	k = clamp( ( - p.x - ( h.x - z ) ) / z, 0., 1. ); f = a.y * k * ( .55 + .75 * n ); q.x += f * k * z * .36; q.y += f * ( m - .42 ) * .16 * low; q.z += f * ( n - .5 ) * .14 * p.z; hit = max( hit, f );
	float mid = 1. - smoothstep( .35, .95, abs( p.x ) / h.x ); k = clamp( ( - p.z / h.z - .45 ) / .55, 0., 1. ); f = a.z * k * ( .4 + .9 * n ) * ( .35 + .65 * mid ); q.z += f * h.z * .17; hit = max( hit, f );
	k = clamp( ( p.z / h.z - .45 ) / .55, 0., 1. ); f = a.w * k * ( .4 + .9 * n ) * ( .35 + .65 * mid ); q.z -= f * h.z * .17; hit = max( hit, f );
	k = smoothstep( .6, 1., p.y / h.y ); f = top * k * ( .5 + .8 * n ); q.y -= f * h.y * .2; q.x += f * ( m - .5 ) * .15; hit = max( hit, f );
	p = q; return min( 1., hit * 1.5 );
}
`;
const FRAG_PARS = /* glsl */`
#include <common>
precision highp sampler2DArray;
${PARS}
uniform sampler2DArray uSmall, uLarge, uRm; uniform float uSmallN, uNight, uWet, uTime;
varying vec3 vCar; varying vec4 vTone; varying vec4 vLook; varying vec2 vTx; varying float vDent; flat varying vec4 vIds; flat varying int vRow;
vec4 layerTex( float l, vec2 uv, vec2 dx, vec2 dy ) { return l > 127.5 ? textureGrad( uLarge, vec3( uv, l - 128. ), dx, dy ) : textureGrad( uSmall, vec3( uv, l ), dx, dy ); }
float stripe( float x, float w, float fw ) { x = abs( fract( x ) - .5 ) * 2.; return mix( smoothstep( w - fw, w + fw, x ), 1. - w, clamp( fw * .7, 0., 1. ) ); }
/** Bends a normal by the slope of a height given in metres. */
vec3 bump( vec3 n, vec3 p, float h, float face ) { vec3 a = dFdx( p ), b = dFdy( p ), r1 = cross( b, n ), r2 = cross( n, a ); float d = dot( a, r1 ) * face; vec3 g = sign( d ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ); return normalize( abs( d ) * n - g ); }
/** Distance to the nearest crack: straight-edged shards. x edge distance, y cell id */
vec2 shards( vec2 p ) { vec2 i = floor( p ), f = p - i, mr; float md = 8.; vec2 mg = vec2( 0. ); for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) { vec2 g = vec2( x, y ), o = vh3( vec3( i + g, 7. ) ).xy, r = g + o - f; float d = dot( r, r ); if ( d < md ) { md = d; mr = r; mg = g; } } md = 8.; for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) { vec2 g = mg + vec2( x, y ), o = vh3( vec3( i + g, 7. ) ).xy, r = g + o - f; if ( dot( mr - r, mr - r ) > 1e-5 ) md = min( md, dot( .5 * ( mr + r ), normalize( r - mr ) ) ); } return vec2( md, vh1( vec3( i + mg, 3. ) ) ); }
/** Light of a lamp: rgb radiance. lens = its unlit colour. */
vec3 lampLight( float id, vec3 lens, float textured, vec4 L, float broken, vec2 uv, vec3 car ) {
	float right = mod( id, 2. ) < .5 ? 1. : 0., b = floor( broken + .5 ), left_ = mod( floor( L.w ), 2. ), right_ = mod( floor( L.w / 2. ), 2. ), red_ = mod( floor( L.w / 4. ), 2. ), blue_ = mod( floor( L.w / 8. ), 2. ), alive = mod( floor( L.w / 16. ), 2. ); float turn = right > .5 ? right_ : left_;
	bool front = id < 2.5 || ( id > 6.5 && id < 8.5 ) || id > 13.5; float dead = front ? ( right > .5 ? mod( floor( b / 2. ), 2. ) : mod( b, 2. ) ) : ( right > .5 ? mod( floor( b / 8. ), 2. ) : mod( floor( b / 4. ), 2. ) ); if ( id < 10.5 && dead > .5 ) return vec3( 0. );
	float peak = max( lens.r, max( lens.g, lens.b ) ) + 1e-3; vec3 hue = lens / peak; float amber = textured * step( hue.b, .45 ) * smoothstep( .22, .3, hue.g ) * step( hue.g, .85 ), red = textured * step( hue.g, .22 ), clear = textured * step( .45, hue.b ), shade = mix( 1., .25 + 1.1 * smoothstep( .05, .7, peak ), textured );
	const vec3 HEAD = vec3( 1., .93, .82 ), RED = vec3( 1., .045, .02 ), AMBER = vec3( 1., .36, .03 );
	if ( id < 2.5 ) return amber > .5 ? AMBER * ( turn * 11. + L.x * .5 ) * shade : HEAD * ( L.x * 17. + alive * .0 ) * shade;
	if ( id < 4.5 ) { vec3 r = RED * ( L.x * 1.15 + L.y * 4.6 ) * shade; if ( amber > .5 ) return AMBER * turn * 10. * shade; if ( clear > .5 ) return HEAD * L.z * 7. * shade; return r; }
	if ( id < 6.5 ) return HEAD * L.z * 8. * shade; if ( id < 10.5 ) return AMBER * turn * 11. * shade; if ( id < 12.5 ) return hue * hue * ( id < 11.5 ? red_ : blue_ ) * 26.; if ( id < 13.5 ) return RED * L.y * 5.;
	if ( id < 14.5 ) return HEAD * ( L.x * 2. + alive * 3. ); return lens * ( .9 + 1.4 * uNight ) * max( alive, step( 16.5, id ) );
}
`;
const NORMAL_FIX = /* glsl */`
#include <normal_fragment_maps>
#ifdef FLEET_PLAIN
if ( vDent > .02 ) { vec3 fl = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ); if ( dot( fl, normal ) < 0. ) fl = - fl; normal = normalize( mix( normal, fl, smoothstep( .08, .7, vDent ) * .6 ) ); }
#else
#ifdef USE_CLEARCOAT
	vec3 coatN = nonPerturbedNormal;
#endif
{
	float det = floor( vLook.w + .5 ), dist = vViewPosition.z, near = clamp( 1. - dist / 9., 0., 1. );
	if ( vDent > .02 && dist < 60. ) { // folded sheet metal: flat facets, creases and scratches
		vec3 fl = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ); if ( dot( fl, normal ) < 0. ) fl = - fl; float k = smoothstep( .08, .7, vDent ) * .6; normal = normalize( mix( normal, fl, k ) );
		float c = vnoise( vCar * 13. + carSeed ) + .5 * vnoise( vCar * 31. ); normal = bump( normal, - vViewPosition, c * .02 * vDent, faceDirection );
		#ifdef USE_CLEARCOAT
			coatN = normal;
		#endif
	}
	float px = length( fwidth( vCar ) ); // metres per pixel: grain finer than that turns into rings
	#define GRAIN( f ) ( vnoise( vCar * f ) * clamp( 1.7 - 2.6 * px * f, 0., 1. ) )
	if ( near > 0. ) { float h = 0.;
		if ( det == 1. || det == 12. ) { float gx = vTx.y * ( det == 1. ? 26. : 13. ), z = vTx.x * ( det == 1. ? 30. : 15. ); h = - .004 * ( 1. - stripe( gx, .22, fwidth( gx ) ) ) - .003 * ( 1. - stripe( z + abs( gx ) * .7, .25, fwidth( z ) + fwidth( gx ) ) ) * step( .6, abs( gx ) ); }
		else if ( det == 8. ) { float r = vTx.y * 210.; h = .0004 * sin( r * 2. ) * step( fwidth( r ), 1.5 ); float s = vTx.x * 5.; vec2 g = vec2( fract( s * 14. ), fract( vTx.y * 24. ) ); if ( fract( s ) < .42 && abs( vTx.y - .058 ) < .012 ) h += .0011 * step( .3, vh1( floor( vec3( s * 14., vTx.y * 160., 3. ) ) ) ) * step( .2, g.x ); }
		else if ( det == 3. ) h = .0007 * GRAIN( 190. ) + .0005 * GRAIN( 420. ) + .0003 * GRAIN( 900. ); else if ( det == 4. ) h = .0006 * GRAIN( 300. ) + .0004 * GRAIN( 700. ); else if ( det == 11. ) h = .0015 * GRAIN( 260. ) + .002 * GRAIN( 600. );
		else if ( det == 9. ) { float a = vTx.x; h = .0; } else if ( det == 14. ) h = .0011 * ( stripe( vCar.x * 160., .5, .2 ) + stripe( vCar.z * 160., .5, .2 ) ); else if ( det == 6. ) { h = 0.; }
		if ( h != 0. ) normal = normalize( mix( normal, bump( normal, - vViewPosition, h, faceDirection ), near ) );
		if ( det == 9. || det == 10. ) { vec3 q = vCar * ( det == 9. ? vec3( 34., 34., 34. ) : vec3( 70. ) ); float w = clamp( 1.4 - fwidth( q.z + q.y ), 0., 1. ) * near; vec3 t = ( viewMatrix * vec4( 0., sin( q.y * 6.283 ), sin( q.z * 6.283 + q.x * 3. ), 0. ) ).xyz; normal = normalize( normal + t * .16 * w ); }
		#ifndef FLEET_GLASS
		if ( vLook.z > .5 && vDent < .5 ) { // orange peel, the reason real paint never mirrors perfectly
			vec3 q = vCar * 190.; vec3 t = ( vec3( vnoise( q ), vnoise( q + 17. ), vnoise( q + 41. ) ) - .5 ) * clamp( 1.5 - 2.5 * length( fwidth( q ) ), 0., 1. );
			#ifdef USE_CLEARCOAT
				coatN = normalize( coatN + t * .013 * near );
			#endif
			vec3 s = vh3( floor( vCar * 1400. ) ) - .5; normal = normalize( normal + s * .34 * carMetal * near * near ); }
		if ( uWet > .05 && vLook.z > .5 ) { vec3 q = vCar * 95.; vec3 d = vh3( floor( q ) ), o = fract( q ) - .5 - ( d - .5 ) * .5; float r = length( o ), on = step( d.z, uWet * .75 ) * smoothstep( .3 * ( .5 + d.x * .5 ), .0, r ); vec3 w = ( viewMatrix * vec4( o, 0. ) ).xyz; 
			#ifdef USE_CLEARCOAT
				coatN = normalize( coatN + w * on * 1.9 * near );
			#endif
		}
		#endif
	}
}
#endif
`;

type Kind = 'solid' | 'plain' | 'glass';
function patch(m: THREE.MeshStandardMaterial, U: FleetUniforms, kind: Kind) {
  const glass = kind === 'glass';
  const before = m.onBeforeCompile; m.onBeforeCompile = (s, r) => {
    before.call(m, s, r); Object.assign(s.uniforms, U); const swap = (k: 'vertexShader' | 'fragmentShader', a: string, b: string) => { if (!s[k].includes(a)) console.warn('[vehicles] shader chunk missing', a); s[k] = s[k].replace(a, () => b); };
    swap('vertexShader', '#include <common>', VERT_PARS);
    swap('vertexShader', '#include <begin_vertex>', /* glsl */`
	int slot_ = int( getIndirectIndex( gl_DrawID ) ); vRow = slot_ / ${SLOTS}; vec3 transformed = vec3( position ); vCar = position; vTone = aCol; vLook = vec4( aMat.xyz / 255., aMat.w ); vIds = aIds; vTx = aTex / 4096.; vDent = mod( aIds.w, 2. ) > .5 ? 0. : crush( transformed, vRow );
	#ifdef USE_TANGENT
		vec3 objectTangent = vec3( tangent.xyz );
	#endif`);
    swap('fragmentShader', '#include <common>', FRAG_PARS);
    swap('fragmentShader', '#include <map_fragment>', /* glsl */`
	vec4 row0 = carRow( vRow, 0 ), row1 = carRow( vRow, 1 ), row2 = carRow( vRow, 2 ); float carSeed = row0.w * 57., layer = floor( vIds.x + .5 ), lampId = floor( vIds.y + .5 ), side = floor( vIds.z + .5 ), flags = floor( vIds.w + .5 ), detail = floor( vLook.w + .5 ), textured = layer < 254.5 ? 1. : 0.;
	bool rigid = mod( flags, 2. ) > .5, hasRm = mod( floor( flags / 2. ), 2. ) > .5, cabin = mod( floor( flags / 8. ), 2. ) > .5, printed = mod( floor( flags / 16. ), 2. ) > .5; float carMetal = row1.w, worn = row1.x, coat = vLook.z, rough_ = vLook.x, metal_ = vLook.y; vec3 base = vTone.rgb * vTone.rgb; float texA = 1.;
	if ( textured > .5 ) { vec2 uv = vTx, dx = dFdx( uv ), dy = dFdy( uv ); if ( detail == 6. ) { vec2 g = vec2( .25, .125 ); uv = ( clamp( uv, 0.01, .99 ) + vec2( mod( row1.z, 4. ), floor( row1.z / 4. ) ) ) * g; dx *= g; dy *= g; } vec4 t = layerTex( layer, uv, dx, dy ); texA = t.a; if ( printed ) base = mix( row0.rgb, t.rgb * base, t.a ); else { base *= t.rgb; if ( coat > .5 ) base *= row0.rgb; } if ( hasRm ) { vec2 q = textureGrad( uRm, vec3( vTx, layer > 127.5 ? layer - 128. + uSmallN : layer ), dx, dy ).rg; rough_ *= q.x; metal_ *= q.y; } } else if ( coat > .5 ) base *= row0.rgb;
	#ifndef FLEET_GLASS
	if ( texA < .5 && ! printed && textured > .5 && detail != 6. ) discard;
	if ( ! gl_FrontFacing && coat > .5 ) { coat = 0.; base = vec3( .03 ); rough_ = .9; metal_ = 0.; }
	#endif
	#ifdef FLEET_PLAIN
	float shade = vTone.a; if ( mod( floor( flags / 32. ), 2. ) > .5 ) { // a pane: dark and mirror-like from here
		shade = 1.; coat = 0.; metal_ = 0.; rough_ = .05; float dmg = side < .5 || side > 4.5 ? 0. : side < 1.5 ? carRow( vRow, 4 ).y : side < 2.5 ? carRow( vRow, 4 ).z : side < 3.5 ? carRow( vRow, 4 ).w : carRow( vRow, 5 ).x; if ( dmg > .9 ) discard; if ( lampId < .5 ) base = mix( base * .12 + .012, vec3( .3 ), dmg * .6 ); }
	if ( coat > .5 ) { rough_ = mix( .13, .3, carMetal ); metal_ = carMetal * .8 * ( printed ? 1. - texA : 1. ); base = mix( base, base * 1.18 + .012, metal_ ); }
	#else
	if ( coat > .5 ) { rough_ = mix( .5, .36, carMetal ); metal_ = carMetal * ( printed ? 1. - texA : 1. ); base = mix( base, base * 1.18 + .012, metal_ ); }
	#endif
	if ( detail == 5. ) { vec2 q = vCar.zy * 62.; q.x += mod( floor( q.y ), 2. ) * .5; float fw = fwidth( q.x ) + fwidth( q.y ), hole = 1. - smoothstep( .38 - fw * .5, .42 + fw * .5, length( fract( q ) - .5 ) ); base = mix( base, base * .12, mix( hole, .5, clamp( fw - .4, 0., 1. ) ) ); }
	// road dust: low, behind the wheels, on the tail and in still corners
	float dust = 0.; if ( ! cabin && detail != 6. ) { 
	#ifdef FLEET_PLAIN
	float n = vnoise( vCar * 2.3 + carSeed );
	#else
	float n = vnoise( vCar * 2.3 + carSeed ) * .6 + vnoise( vCar * 9. - carSeed ) * .4;
	#endif
	float hgt = rigid ? .1 : vCar.y, tail = rigid ? 0. : smoothstep( .6, 1., - vCar.x / carRow( vRow, 6 ).x ) * .35; dust = clamp( row1.y * ( ( 1. - smoothstep( .08, .95, hgt + n * .35 - .15 ) ) * .95 + tail * n + .07 + .1 * n ), 0., .85 ); dust *= mix( 1., .55, uWet ); float grime = ( 1. - vTone.a ) * row1.y * .5; dust = max( dust, grime * ( 1. - uWet ) ); if ( lampId > .5 ) dust *= .35; }
	base = mix( base, mix( vec3( .19, .155, .115 ), vec3( .09, .075, .058 ), uWet ), dust * ( coat > .5 ? .55 : .42 ) ); metal_ *= 1. - dust * .8; rough_ = mix( rough_, .82, dust * .8 );
	if ( vDent > .2 && coat > .5 ) { float s = vnoise( vCar * vec3( 7., 58., 58. ) ), deep = smoothstep( .66, .8, s * ( .6 + .5 * vDent ) ) * smoothstep( .2, .75, vDent ); base = mix( base, vec3( .2, .2, .205 ), deep * .55 ); metal_ = mix( metal_, .7, deep * .4 ); coat = mix( coat, 0., deep * .8 ); rough_ = mix( rough_, .45, deep ); }
	if ( worn > .01 && coat > .5 ) { float n = vnoise( vCar * 3.1 + carSeed ); base = mix( base, base * .82 + .035, worn * ( .4 + .5 * n ) ); rough_ = mix( rough_, .6, worn * .6 ); coat *= 1. - worn * .6; } // broken down: dull, dusty paint, never charred
	diffuseColor.rgb = base;
	#ifndef FLEET_PLAIN
	float shade = vTone.a;
	#endif`);
    swap('fragmentShader', '#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( rough_ * ( 1. - uWet * .25 * step( .5, vTone.a ) ), .03, 1. );'); swap('fragmentShader', '#include <metalnessmap_fragment>', 'float metalnessFactor = metal_;');
    swap('fragmentShader', '#include <normal_fragment_maps>', NORMAL_FIX);
    swap('fragmentShader', '#include <emissivemap_fragment>', /* glsl */`
	vec3 lit = vec3( 0. ); if ( lampId > .5 ) { lit = lampLight( lampId, base, textured, row2, row1.w >= 0. ? carRow( vRow, 5 ).y : 0., vTx, vCar ) * step( worn, .5 ); totalEmissiveRadiance += lit; }`);
    if (!glass) {
      swap('fragmentShader', '#include <clearcoat_normal_fragment_maps>', '#ifdef USE_CLEARCOAT\n clearcoatNormal = coatN;\n#endif');
      swap('fragmentShader', '#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= coat * ( 1. - dust * .9 ); material.clearcoatRoughness = max( .045, .03 + dust * .5 + vDent * .08 ) + geometryRoughness;\n#endif');
      swap('fragmentShader', '#include <aomap_fragment>', /* glsl */`
	{ float nv = saturate( dot( geometryNormal, geometryViewDir ) ), so = saturate( pow( nv + shade, exp2( - 16. * material.roughness - 1. ) ) - 1. + shade ); reflectedLight.indirectDiffuse *= shade; reflectedLight.indirectSpecular *= so; reflectedLight.directDiffuse *= mix( 1., min( 1., shade * 1.6 ), .6 ); reflectedLight.directSpecular *= smoothstep( 0., .45, shade );
	#ifdef USE_CLEARCOAT
		clearcoatSpecularIndirect *= smoothstep( .05, .6, shade ); clearcoatSpecularDirect *= smoothstep( .05, .5, shade );
	#endif
	}`);
    } else {
      swap('fragmentShader', '#include <opaque_fragment>', /* glsl */`
	float dmg = side < .5 || side > 4.5 ? 0. : side < 1.5 ? carRow( vRow, 4 ).y : side < 2.5 ? carRow( vRow, 4 ).z : side < 3.5 ? carRow( vRow, 4 ).w : carRow( vRow, 5 ).x;
	float cover = vTone.a, nv_ = abs( dot( geometryNormal, geometryViewDir ) ), fres = .04 + .96 * pow( 1. - nv_, 5. ); cover = 1. - pow( 1. - cover, 1. / max( .35, nv_ ) ); float white = 0.;
	if ( lampId > .5 ) { cover = max( cover, clamp( max( lit.r, max( lit.g, lit.b ) ) * .05, 0., .8 ) ); dmg = 0.; }
	if ( dmg > .02 ) { vec2 q = side < 2.5 ? vCar.zy : vCar.xy; vec2 c = ( vh3( vec3( carSeed, side, 2. ) ).xy - .5 ) * vec2( .9, .3 ) + vec2( 0., .75 * carRow( vRow, 6 ).y ); vec2 d = q - c; float r = length( d ), an = atan( d.y, d.x ), fw = fwidth( r ) * 1.2 + .0005;
		vec2 s1 = shards( vec2( an * 5., log( r + .03 ) * 3. ) ), s2 = shards( q * 26. + carSeed ); float web = smoothstep( .02 + fw * 6., .0, s1.x * r ) * smoothstep( dmg * 1.9 + .06, dmg * 1.2, r ), fine = smoothstep( .1, .0, s2.x ) * smoothstep( .35, .7, dmg ); white = max( web, fine * .8 ) + smoothstep( .4, .75, dmg ) * .16;
		if ( dmg > .9 ) discard; } // a broken pane stays whole until it drops out in one piece
	float film = dust * .35 + white * .7; cover = clamp( cover + film, 0., 1. ); vec3 body = totalDiffuse * cover + vec3( white * .35 ) * ( reflectedLight.indirectDiffuse / max( diffuseColor.rgb, vec3( .01 ) ) ) * .6, shine = totalSpecular; float a_ = clamp( cover + ( 1. - cover ) * fres, 0., .985 );
	gl_FragColor = vec4( ( body + shine + totalEmissiveRadiance ) / max( a_, .02 ), a_ );`);
      swap('fragmentShader', '#include <premultiplied_alpha_fragment>', 'gl_FragColor.rgb *= gl_FragColor.a;');
    }
  };
  m.customProgramCacheKey = () => 'fleet:' + kind;
}
export function fleetMaterials(U: FleetUniforms): Record<Kind, THREE.MeshStandardMaterial> {
  const solid = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .4, metalness: 0, clearcoat: 1, clearcoatRoughness: .04, side: THREE.DoubleSide }); solid.shadowSide = THREE.DoubleSide; solid.name = 'vehicles:solid'; patch(solid, U, 'solid');
  const plain = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .4, metalness: 0, side: THREE.DoubleSide }); plain.shadowSide = THREE.DoubleSide; plain.name = 'vehicles:plain'; plain.defines = { ...plain.defines, FLEET_PLAIN: 1 }; patch(plain, U, 'plain');
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .03, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }); glass.forceSinglePass = true; glass.defines = { ...glass.defines, FLEET_GLASS: 1 }; glass.name = 'vehicles:glass'; patch(glass, U, 'glass');
  return { solid, plain, glass };
}
export function fleetUniforms(a: FleetAssets, env: Record<string, { value: any }> | undefined): FleetUniforms {
  return { uFleet: { value: null }, uSmall: { value: a.small }, uLarge: { value: a.large }, uRm: { value: a.rm }, uSmallN: { value: (a.geometry as any).userData.small }, uNight: env?.uNight ?? { value: 0 }, uWet: env?.uWet ?? { value: 0 }, uTime: env?.uTime ?? { value: 0 } };
}
