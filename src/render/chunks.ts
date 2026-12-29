import * as THREE from 'three';
/**
 * Global shader patches. Every lit or fogged material picks these up through ShaderChunk, with no per-material setup:
 *  - sun shadows: 3 cascades in one atlas, selected by coverage (so stale far cascades stay valid), contact hardening
 *  - drifting cloud shadows on sunlight
 *  - aerial perspective, height haze and ground fog, coloured from the same tables as the sky
 * `ENV` is one Float32Array shared by reference with every material (UniformsUtils keeps typed arrays by reference).
 */
export const ENV_N = 16;
export const ENV = new Float32Array(ENV_N * 4);
/** Slots in ENV (vec4 each). */
export const E = { sun: 0, rayleigh: 1, haze: 2, r0: 3, r1: 4, r2: 5, m0: 6, m1: 7, ground: 8, groundCol: 9, cloud: 10, cloud2: 11, misc: 12, sky: 13, mood: 14, frame: 15 } as const;
export const setEnv = (slot: number, x: number, y: number, z: number, w: number) => { const i = slot * 4; ENV[i] = x; ENV[i + 1] = y; ENV[i + 2] = z; ENV[i + 3] = w; };

export const ENV_GLSL = /* glsl */`
#ifndef FR_ENV
#define FR_ENV
uniform highp vec4 uEnv[ ${ENV_N} ];
// [12]: shadow noise offset, time, texture LOD bias (log2, negative = sharper), shadow taps
// sun dir, 1 when active | molecular beta /m, 1/H | haze beta, 1/H, base y, max | horizon colour beside, towards and away from the sun (r0, r1, r2; blended, so it can never go negative), (m0 + m1 c) * phase
#define frSunDir uEnv[0].xyz
float frHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float frNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( frHash( i ), frHash( i + vec2( 1, 0 ) ), f.x ), mix( frHash( i + vec2( 0, 1 ) ), frHash( i + 1. ), f.x ), f.y ); }
float frHazePhase( float c ) { const float g = .78, g2 = g * g; return .85 * ( 1. - g2 ) / ( 12.566371 * pow( max( 1e-4, 1. + g2 - 2. * g * c ), 1.5 ) ) + .15 / 12.566371; }
// Low sun: yellow haze over blue air averages to olive on screen, where the eye (and film) sees rose. Pull surplus green out.
// Then the colours of a good sunset: orange towards the sun, rose opposite it, violet overhead, and bright parts held back so they keep their colour.
// up: height above the horizon 0..1, near: -1 away from the sun .. 1 towards it
vec3 frMood( vec3 c, float up, float near ) {
	c.g -= uEnv[13].w * max( 0., c.g - .5 * ( c.r + c.b ) ); float k = uEnv[14].x; if ( k <= 0. ) return c;
	float l = dot( c, vec3( .2126, .7152, .0722 ) ), n = .5 + .5 * near; c = max( mix( vec3( l ), c, 1. + .5 * k ), 0. );
	vec3 t = mix( mix( vec3( 1.06, .84, 1.02 ), vec3( 1.2, .86, .58 ), n * n ), vec3( .92, .87, 1.2 ), smoothstep( .0, .5, up ) );
	c *= mix( vec3( 1. ), t, k ) / ( 1. + .6 * k * l ); c.g = max( c.g, .36 * k * c.r ); return c; // orange, never red
}
vec3 frHorizon( vec3 dir ) {
	vec2 s = uEnv[13].xz / max( 1e-4, length( uEnv[13].xz ) ), d = dir.xz / max( 1e-4, length( dir.xz ) ); float c = dot( s, d );
	vec3 fd = vec3( d.x, 0., d.y ); float cosT = dot( normalize( mix( dir, fd, .5 ) ), uEnv[13].xyz );
	return frMood( mix( uEnv[3].rgb, c > 0. ? uEnv[4].rgb : uEnv[5].rgb, c * c ) + max( vec3( 0. ), uEnv[6].rgb + uEnv[7].rgb * c ) * frHazePhase( cosT ), max( 0., dir.y ), c );
}
// Air between here and there. After sunset it lies in the earth's shadow while the sky behind still glows, so hills and low clouds turn into dark violet shapes.
vec3 frAirLight( vec3 dir ) { return frHorizon( dir ) * mix( vec3( 1. ), vec3( .2, .24, .46 ), uEnv[14].w ); }
// Mean density along a ray for an exponential layer: base density at the eye times the integral.
float frLayer( float y, float dy, float d, float invH ) { float k = dy * d * invH; return exp( - max( -20., y * invH ) ) * ( abs( k ) < 1e-3 ? 1. - k * .5 : ( 1. - exp( - clamp( k, -30., 30. ) ) ) / k ) * d; }
vec4 frAir( vec3 eye, vec3 rel, out vec3 trans ) {
	float d = length( rel ); vec3 dir = rel / max( d, 1e-4 );
	vec3 tau = uEnv[1].rgb * d + uEnv[2].x * frLayer( eye.y - uEnv[2].z, dir.y, d, uEnv[2].y );
	float g = uEnv[8].x * frLayer( eye.y - uEnv[8].z, dir.y, d, uEnv[8].y );
	vec3 T = max( exp( - tau ), vec3( 1. - uEnv[2].w ) ); float G = exp( - g );
	trans = T * G; return vec4( frAirLight( dir ) * ( 1. - T ) * G + ( uEnv[9].rgb + uEnv[6].rgb * frHazePhase( dot( dir, uEnv[13].xyz ) ) * uEnv[9].w ) * ( 1. - G ), 1. );
}
// 1 = open sky. Same drift as the visible clouds.
float frCloudShadow( vec3 p ) {
	if ( uEnv[10].w <= 0. || uEnv[0].y < .02 ) return 1.;
	vec2 q = ( p.xz + uEnv[0].xz / max( uEnv[0].y, .15 ) * ( 900. - p.y ) + uEnv[10].xy ) * uEnv[10].z; float n = frNoise( q ) * .6 + frNoise( q * 2.7 + 7.3 ) * .28 + frNoise( q * 6.1 + 3.1 ) * .12;
	return 1. - uEnv[10].w * smoothstep( uEnv[11].x, uEnv[11].y, n );
}
#endif
`;

/** For measuring only (`?envcut=shade,fog,ao,shafts`): leaves out one part of the work. */
export const CUT = new Set<string>();
const SHADOW = (taps: number, search: boolean) => /* glsl */`
${ENV_GLSL}
		vec2 frVogel( int i, float n, float phi ) { float r = sqrt( ( float( i ) + .5 ) / n ), t = float( i ) * 2.399963 + phi; return vec2( cos( t ), sin( t ) ) * r; }
		float frPcf( sampler2DShadow m, vec3 c, vec2 r, float phi, vec4 tile ) {
			float s = 0.; int n = min( ${taps}, int( uEnv[12].w ) ); for ( int i = 0; i < n; i ++ ) s += textureLod( m, vec3( clamp( c.xy + frVogel( i, float( n ), phi ) * r, tile.xy, tile.zw ), c.z ), 0. ); return s / float( n );
		}
		float frProbe( sampler2DShadow m, vec3 c, vec2 r, float phi, vec4 tile ) {
			float s = 0.; for ( int i = 0; i < 4; i ++ ) s += textureLod( m, vec3( clamp( c.xy + frVogel( i, 4., phi ) * r, tile.xy, tile.zw ), c.z ), 0. ); return s * .25;
		}
		// info: metres across the tile, depth range in metres, 1 / atlas size, max penumbra radius in metres
		// Texture reads: 4 in full light, in full shade and on surfaces turned away from the sun, 12 + taps only in the soft edge between.
		float frCascade( sampler2DShadow m, mat4 M, vec4 info, vec3 P, vec3 N, int tileIndex, float phi, float nl ) {
			float texel = info.x * info.z * 2.;
			vec3 c = ( M * vec4( P + N * texel * ( 1.1 + 1.6 * ( 1. - nl ) ), 1. ) ).xyz; if ( c.z >= 1. ) return 1.;
			vec2 o = vec2( float( tileIndex & 1 ), float( tileIndex >> 1 ) ) * .5; vec4 tile = vec4( o + info.z * 1.5, o + .5 - info.z * 1.5 );
			float perM = .5 / info.x; c.z -= max( .02 / info.y, 2.6e-5 ); // 2 cm, or a step and a half of the 16 bit depth
			if ( nl <= 0. ) return frProbe( m, c, vec2( max( texel * 1.35, .05 ) * perM ), phi, tile ); // only light shining through leaves gets here, any softness is lost in it
			${search ? `if ( info.w > 0. ) {
				float R = info.w; vec2 wide = vec2( R * perM );
				float b0 = 1. - frProbe( m, c, wide, phi, tile ); if ( b0 <= 0. ) return 1.; if ( b0 >= 1. ) return 0.;
				float b2 = 1. - frProbe( m, c - vec3( 0., 0., 2.5 / info.y ), wide, phi + 1.3, tile ), b9 = 1. - frProbe( m, c - vec3( 0., 0., 11. / info.y ), wide, phi + 2.6, tile );
				b2 = min( b2, b0 ); b9 = min( b9, b2 );
				float dist = ( .7 * ( b0 - b2 ) + 5.5 * ( b2 - b9 ) + 26. * b9 ) / b0;
				return frPcf( m, c, vec2( clamp( dist * .0135, texel * 1.1, R ) * perM ), phi, tile );
			}` : ''}
			return frPcf( m, c, vec2( max( texel * 1.35, .05 ) * perM ), phi, tile );
		}
		float getSunShadow( sampler2DShadow shadowMap, SunLightShadow sunLightShadow, int shadowIndex ) {
			${CUT.has('shade') ? 'return 1.;' : ''}
			vec3 P = vSunShadowWorldPosition.xyz, N = normalize( vSunShadowWorldNormal + vec3( 0., 1e-5, 0. ) );
			float phi = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 5.588238 * uEnv[15].x, vec2( .06711056, .00583715 ) ) ) ), /* the pattern itself moves every frame: turning a fixed one leaves a weave in half shadows */ nl = saturate( dot( N, uEnv[0].xyz ) );
			float shadow = 1., weight = 1.;
			#pragma unroll_loop_start
			for ( int i = 0; i < 3; i ++ ) {
				if ( weight > 0. ) {
					vec2 l = ( sunShadowMatrix[ i ] * vec4( P, 1. ) ).xy * 2. - vec2( float( UNROLLED_LOOP_INDEX & 1 ), float( UNROLLED_LOOP_INDEX >> 1 ) ); vec2 e = abs( l * 2. - 1. ); float inside = 1. - smoothstep( UNROLLED_LOOP_INDEX == 2 ? .84 : .9, .985, max( e.x, e.y ) );
					if ( inside > 0. ) { float s = frCascade( shadowMap, sunShadowMatrix[ i ], sunShadowCascade[ i ], P, N, UNROLLED_LOOP_INDEX, phi, nl ); shadow -= weight * inside * ( 1. - s ); weight *= 1. - inside; }
				}
			}
			#pragma unroll_loop_end
			shadow = mix( 1., shadow, sunLightShadow.shadowIntensity ); return shadow > .002 ? shadow * frCloudShadow( P ) : 0.;
		}
`;

/**
 * three runs the full light model for every point and spot light on every lit pixel of every material, even at intensity 0: six dark street lamps cost 3 ms a
 * frame by day. This skips a light that adds nothing at this pixel, so the picture is identical. If the text of the chunk ever changes, it is left alone.
 */
export function skipDarkLights(C: Record<string, string> = THREE.ShaderChunk as any): boolean {
  const key = 'lights_fragment_begin', call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );'; let ok = true; if (C[key].includes('/* dark lamps */')) return true;
  for (const k of ['point', 'spot']) {
    const s = C[key], open = `${k}Light = ${k}Lights[ i ];`, a = s.indexOf(open), b = s.indexOf(call, a); if (a < 0 || b < 0 || s.indexOf('#pragma unroll_loop_end', a) < b) { console.warn(`[env] ${k} light loop changed: dark lights are not skipped`); ok = false; continue; }
    C[key] = s.slice(0, a) + open + ` /* dark lamps */ if ( ${k}Light.color.r + ${k}Light.color.g + ${k}Light.color.b > 0. ) {` + s.slice(a + open.length, b) + 'if ( directLight.visible ) ' + call + ' }' + s.slice(b + call.length);
  }
  return ok;
}
let done = false;
/** Call once, before any material compiles. */
export function patchChunks(o: { taps: number; search: boolean }) {
  if (done) return; done = true; const C = THREE.ShaderChunk as unknown as Record<string, string>;
  const swap = (key: string, from: string, to: string) => { if (!C[key].includes(from)) { console.error(`[env] ShaderChunk.${key} changed; patch skipped:`, from.slice(0, 60)); return; } C[key] = C[key].replace(from, () => to); };
  // ── shadows
  const key = 'shadowmap_pars_fragment', src = C[key], a = src.indexOf('float getSunShadow('), b = a < 0 ? -1 : src.indexOf('#endif', src.indexOf('return shadow;', a));
  if (a < 0 || b < 0) console.error('[env] getSunShadow not found; cascades disabled'); else C[key] = src.slice(0, a) + '#if defined( SHADOWMAP_TYPE_PCF )\n' + SHADOW(o.taps, o.search) + '\n#else\nfloat getSunShadow( sampler2D shadowMap, SunLightShadow s, int i ) { return 1.; }\n#endif\n' + src.slice(b);
  swap(key, '#define SUN_LIGHT_CASCADES 2', '#define SUN_LIGHT_CASCADES 3');
  skipDarkLights();
  // ── fog
  C.fog_pars_vertex = `#ifdef USE_FOG\n\tvarying float vFogDepth;\n\tvarying vec3 vFogRel;\n#endif\n`;
  C.fog_vertex = `#ifdef USE_FOG\n\tvFogDepth = - mvPosition.z;\n\tvFogRel = ( vec4( mvPosition.xyz, 0. ) * viewMatrix ).xyz;\n#endif\n`;
  C.fog_pars_fragment = `#ifdef USE_FOG\n\tvarying vec3 vFogRel;\n${ENV_GLSL}\n#endif\n` + C.fog_pars_fragment;
  C.fog_fragment = `#ifdef USE_FOG
	if ( ${CUT.has('fog') ? 'false' : 'uEnv[0].w > 0.'} ) {
		vec3 frT; vec4 frA = frAir( cameraPosition, vFogRel, frT );
		#ifdef FR_ADDITIVE
			gl_FragColor.rgb *= frT;
		#else
			gl_FragColor.rgb = gl_FragColor.rgb * frT + frA.rgb * FR_FOG_ALPHA;
		#endif
	} else {
		#ifdef FOG_EXP2
			float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		#endif
		gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
	}
#endif\n`;
  C.fog_pars_fragment += `\n#ifdef PREMULTIPLIED_ALPHA\n#define FR_FOG_ALPHA gl_FragColor.a\n#else\n#define FR_FOG_ALPHA 1.\n#endif\n`;
  // Declared early, so code injected right after <common> can use uEnv too. Where a material does not supply it, it reads as zero.
  C.common += '\n' + ENV_GLSL;
  // ── texture detail follows the output size, not the scene size
  for (const [k, uv] of [['map_fragment', 'map, vMapUv'], ['normal_fragment_maps', 'normalMap, vNormalMapUv'], ['roughnessmap_fragment', 'roughnessMap, vRoughnessMapUv'], ['metalnessmap_fragment', 'metalnessMap, vMetalnessMapUv'], ['emissivemap_fragment', 'emissiveMap, vEmissiveMapUv'], ['alphamap_fragment', 'alphaMap, vAlphaMapUv']]) { const f = `texture2D( ${uv} )`; if (!C[k].includes(f)) console.error('[env] no LOD bias for', k); C[k] = '#ifndef FR_LOD\n#ifdef FR_ENV\n#define FR_LOD uEnv[ 12 ].z\n#else\n#define FR_LOD 0.\n#endif\n#endif\n' + C[k].replaceAll(f, `texture2D( ${uv}, FR_LOD )`); }
  // ── hand ENV to every built-in shader, and to custom ones built from UniformsLib.fog or .lights
  const L = THREE.UniformsLib as any; L.fog.uEnv = { value: ENV }; L.lights.uEnv = { value: ENV };
  for (const s of Object.values(THREE.ShaderLib) as any[]) if (s.uniforms?.fogColor || s.uniforms?.sunLights) s.uniforms.uEnv = { value: ENV };
}
