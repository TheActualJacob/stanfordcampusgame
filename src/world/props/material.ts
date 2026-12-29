import * as THREE from 'three'; import type { Game } from '../../core/types';
/**
 * One shader for every prop. Instances live in a float texture (five texels each) and are fetched in the vertex shader, so all kinds
 * and levels of detail go out in a single multi-draw (see batch.ts). Layers and light slots match tools/assets/props/kit.ts.
 */
export interface PropUniforms { uInst: { value: THREE.Texture }; uOrder: { value: THREE.Texture }; uDetC: { value: THREE.Texture }; uDetN: { value: THREE.Texture }; uGfx: { value: THREE.Texture }; uNames: { value: THREE.Texture }; uTime: { value: number }; uNight: { value: number }; uWet: { value: number }; uWind: { value: THREE.Vector3 } }
const FETCH = /* glsl */`
uniform highp sampler2D uInst; uniform highp sampler2D uOrder; uniform float uTime; uniform vec3 uWind; uniform int uPass;
#ifndef GL_ANGLE_multi_draw
uniform int uDraw;
#define PROP_DRAW uDraw
#else
#define PROP_DRAW gl_DrawID
#endif
attribute vec2 aUv; attribute vec4 aCol; attribute vec4 aMat; attribute vec4 aTone;
float pOrd( int i ) { return texelFetch( uOrder, ivec2( ( i >> 2 ) & 255, i >> 10 ), 0 )[ i & 3 ]; }
`;
const MAIN = /* glsl */`
	int pId = int( pOrd( int( pOrd( uPass * 512 + PROP_DRAW ) ) + gl_InstanceID ) + .5 ); ivec2 pT = ivec2( ( pId & 63 ) * 5, pId >> 6 );
	vec4 p0 = texelFetch( uInst, pT, 0 ), p1 = texelFetch( uInst, pT + ivec2( 1, 0 ), 0 ), p2 = texelFetch( uInst, pT + ivec2( 2, 0 ), 0 ), p3 = texelFetch( uInst, pT + ivec2( 3, 0 ), 0 );
	mat3 pM = mat3( p0.x, p1.x, p2.x, p0.y, p1.y, p2.y, p0.z, p1.z, p2.z );
`;
const BEGIN = /* glsl */`
	vec3 transformed = pM * position + vec3( p0.w, p1.w, p2.w );
	if ( aTone.z > 0. ) { float w = length( uWind.xz ), ph = p3.y * 40. + dot( transformed, vec3( .7, .4, .9 ) ); vec2 wd = w > .01 ? uWind.xz / w : vec2( 1., 0. ); float gust = .55 + .45 * sin( uTime * 1.3 + ph * .15 ); transformed.xz += wd * aTone.z * min( w, 9. ) * .045 * gust + vec2( sin( uTime * 6.1 + ph ), cos( uTime * 5.3 + ph * 1.3 ) ) * aTone.z * ( .008 + min( w, 9. ) * .006 ); }
	if ( ( aMat.w == 6. && p3.z != 3. ) || ( aMat.w == 7. && ( p3.z == 3. || ( p3.z == 2. && fract( uTime ) > .5 ) ) ) ) transformed = vec3( p0.w, p1.w, p2.w );
`;
const VARY = /* glsl */`
varying vec2 vPuv; flat varying vec4 vPmat; varying vec4 vPcol; varying vec4 vPtone; flat varying vec4 vPtint; flat varying vec4 vPrect; varying vec4 vPloc;
`;
const FRAG = /* glsl */`
uniform highp sampler2DArray uDetC; uniform highp sampler2DArray uDetN; uniform highp sampler2DArray uGfx; uniform sampler2D uNames; uniform float uTime; uniform float uNight; uniform float uWet;
const float P_TILE[16] = float[16]( 1.1, 1.6, 2.2, 1.1, 1.6, .7, .95, .8, 3., 2.5, 3., .55, .5, 1.6, .8, 1. );
const float P_BUMP[16] = float[16]( .5, .35, .3, .8, .9, .8, .7, 1., .4, .8, .6, .9, 1.2, 1.2, 1., .15 );
float pOcc = 1.; vec3 pBump = vec3( 0., 0., 1. ); float pRough = .5; float pMetal = 0.; vec3 pGlow = vec3( 0. );
float pHash( float n ) { return fract( sin( n * 91.345 ) * 47453.5453 ); }
`;
/** Colour, relief, dirt, wear, wetness and light for one fragment. */
const SHADE = /* glsl */`
	{
		int L = int( vPmat.x + .5 ), G = int( vPmat.w + .5 ), S = int( vPloc.w + .5 ); float seed = vPtint.a; vec2 dx = dFdx( vPuv ), dy = dFdy( vPuv );
		vec3 base = pow( vPcol.rgb, vec3( 2.2 ) ) * mix( vec3( 1. ), vPtint.rgb, vPcol.a ); pRough = vPmat.y; pMetal = vPmat.z; float rr = 1.; bool printed = L >= 32;
		float nA = 0., nB = 0.; bool fine = vViewPosition.z < P_FINE; // grime and relief only where they can be seen
		{ vec2 uA = vPloc.xz * .33 + vPloc.y * vec2( .27, .19 ) + seed * 7.3, uB = vPloc.zy * vec2( .9, .16 ) + vPloc.x * .7 + seed * 3.1, ax = dFdx( uA ), ay = dFdy( uA ), bx = dFdx( uB ), by = dFdy( uB ); if ( fine ) { nA = textureGrad( uDetC, vec3( uA, 4. ), ax, ay ).g; nB = textureGrad( uDetC, vec3( uB, 5. ), bx, by ).g; nA = nA * nA * 2. - 1.; nB = nB * nB * 2. - 1.; float k = ( 1. - smoothstep( P_FINE * .7, P_FINE, vViewPosition.z ) ); nA *= k; nB *= k; } }
		if ( L < 16 ) {
			float s = P_TILE[ L ]; vec3 q = vec3( vPuv * s + vec2( seed * 5.7, seed * 11.3 ), float( L ) ); vec3 c = textureGrad( uDetC, q, dx * s, dy * s ).rgb; base *= c * c * 2.; if ( fine ) { vec3 n = textureGrad( uDetN, q, dx * s, dy * s ).rgb; pBump = vec3( ( n.xy * 2. - 1. ) * P_BUMP[ L ] * ( 1. - smoothstep( P_FINE * .7, P_FINE, vViewPosition.z ) ), 1. ); rr = n.z * 2.; }
		} else if ( L < 34 ) base *= .84 * textureGrad( uGfx, vec3( vPuv, float( L - 32 ) ), dx, dy ).rgb;
		else if ( L == 34 ) { float pg = floor( vPrect.x * .5 ); vec2 r = vPrect.zw; float m = dot( textureGrad( uNames, vec2( vPrect.x - pg * 2., vPrect.y ) + vPuv * r, dx * r, dy * r ).rgb, vec3( pg == 0., pg == 1., pg == 2. ) ); base = mix( vPtint.rgb, vec3( .82 ), m ); }
		else { vec2 r = vPrect.zw; base *= .84 * textureGrad( uGfx, vec3( vPrect.xy + vPuv * r, float( L - 35 ) ), dx * r, dy * r ).rgb; }
		float up = vPtone.y; vec3 wn = inverseTransformDirection( normalize( vNormal ), viewMatrix ); float dirt = vPtone.w * ( .55 + .9 * pHash( seed + 2. ) ), h = max( vPloc.y, 0. );
		base *= .93 + .14 * pHash( seed + 5. );
		// scuffs through to primer or bare material on exposed edges
		float chip = smoothstep( .62, .8, up * ( .72 + nA * .9 + nB * .35 ) ); base = mix( base, pMetal > .5 ? vec3( .5, .49, .47 ) : base * 1.5 + vec3( .045, .042, .038 ), chip * ( printed ? 0. : .7 ) );
		// splashed soil near the ground, run-off streaks on uprights, dust on top
		float soil = dirt * clamp( exp( - h * 2.6 ) * ( .62 + nA * .7 ) + max( 0., nB ) * .3 * ( 1. - abs( wn.y ) ) + ( 1. - vPtone.x ) * .32, 0., .85 ); float dust = dirt * smoothstep( .45, .95, wn.y ) * clamp( .3 + nA * .45, 0., .5 );
		base = mix( base, vec3( .105, .08, .055 ) * ( 1. + nA * .3 ), soil * .72 ); base = mix( base, vec3( .24, .21, .165 ), dust ); pRough = clamp( pRough * mix( 1., rr, .8 ) + soil * .28 + dust * .3, .05, 1. ); pMetal *= 1. - min( 1., soil * 1.2 + dust * 1.4 );
		float wet = uWet * ( L == 2 || L == 1 ? .6 : 1. ), flatTop = smoothstep( .5, .95, wn.y ); base *= mix( 1., pMetal > .5 ? .9 : mix( .8, .6, pRough ), wet ); pRough = mix( pRough, mix( .34, .1, flatTop ), wet * .72 ); pBump.xy *= 1. - wet * .4 * flatTop;
		pOcc = vPtone.x; base *= mix( 1., pOcc, .35 );
		if ( G > 0 ) {
			float blink = step( .5, fract( uTime * .92 + seed ) );
			if ( G <= 3 ) { bool on = S == G; vec2 q = vPuv * 90.; float led = .55 + .45 * ( 1. - smoothstep( .2, .5, length( fract( q ) - .5 ) ) ); vec3 c = G == 1 ? vec3( 1., .035, .02 ) : G == 2 ? vec3( 1., .42, .02 ) : vec3( .03, 1., .42 ); base = c * .05 + .015; pRough = .25; if ( on ) pGlow = c * 7. * led; }
			else if ( G == 4 ) { float on = smoothstep( .1 + seed * .18, .2 + seed * .18, uNight ) * ( S == 9 ? 0. : 1. ); if ( seed > .985 ) on *= step( .2, fract( sin( floor( uTime * 14. ) ) * 43.7 ) ); pGlow = mix( vec3( 1., .74, .44 ), vec3( 1., .88, .72 ), pHash( seed + 9. ) ) * 9. * on; base = mix( base, vec3( .55, .5, .42 ), .6 ); }
			else if ( G >= 5 && G <= 7 ) pGlow = base * base * vec3( 1., .72, .6 ) * mix( 7., 2.4, uNight ); // squared: keeps lit symbols saturated instead of burning out
			else if ( G == 8 ) { pGlow = vec3( .06, .22, 1. ) * mix( .7, 9., uNight ); base = vec3( .03, .08, .4 ); }
			else if ( G == 9 ) pGlow = base * mix( .12, 1.9, uNight ); else if ( G == 10 ) { pGlow = vec3( 1., .36, .02 ) * 11. * blink; base = vec3( .6, .22, .02 ); }
			else if ( G == 11 ) { float a = fract( uTime * .8 + ( vPuv.x > .5 ? .5 : 0. ) ); base = vec3( .25, .01, .01 ); pGlow = S == 1 ? vec3( 1., .03, .02 ) * 9. * step( .5, a ) : vec3( 0. ); } else if ( G == 12 ) pGlow = vec3( 1., .72, .42 ) * 3. * uNight;
		}
		diffuseColor.rgb = clamp( base, 0., .85 );
	}
`;
const NORMAL = /* glsl */`
	{ vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 s0 = dFdx( vPuv ), s1 = dFdy( vPuv ); vec3 a = cross( q1, normal ), b = cross( normal, q0 ), T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max( dot( T, T ), dot( B, B ) ); if ( d > 0. && vViewPosition.z < P_FINE ) { float k = inversesqrt( d ); normal = normalize( T * ( pBump.x * k ) + B * ( pBump.y * k ) + normal ); } }
`;
/** Coverage of see-through patterns, box filtered so they turn into an even tone with distance. */
const PATTERN = /* glsl */`
	float pI( float x, float w ) { return floor( x ) * w + min( fract( x ), w ); }
	float pBars( float x, float w, float f ) { f = max( f, 1e-4 ); return clamp( ( pI( x + f * .5, w ) - pI( x - f * .5, w ) ) / f, 0., 1. ); }
	float pCover( int L, vec2 u ) {
		if ( L == 0 ) { vec2 q = vec2( u.x + u.y, u.x - u.y ) / .078, f = fwidth( q ); float a = pBars( q.x, .08, f.x ), b = pBars( q.y, .08, f.y ); return 1. - ( 1. - a ) * ( 1. - b ); }
		if ( L == 1 ) { float r = length( u ); if ( r > 1. ) return 0.; float a = atan( u.y, u.x ) / 6.2831853, px = length( fwidth( u ) ) * .7, n = 14., w = .0068 * n / ( 6.2831853 * max( r, .06 ) ), f = px * n / ( 6.2831853 * max( r, .06 ) ), t = .55 * ( 1. - r ); float c = pBars( a * n + t + 8., w, f ), d = pBars( a * n - t + 8.5, w, f ); return clamp( 1. - ( 1. - c ) * ( 1. - d ), 0., 1. ); }
		if ( L == 2 ) { vec2 q = u / .024, f = fwidth( q ); return 1. - ( 1. - pBars( q.x, .11, f.x ) ) * ( 1. - pBars( q.y, .11, f.y ) ); }
		vec2 q = u / .035, f = fwidth( q ); return .62 + .3 * ( 1. - ( 1. - pBars( q.x, .3, f.x ) ) * ( 1. - pBars( q.y, .3, f.y ) ) );
	}
`;
/** Metres within which small relief and grime are drawn. */
const FINE = { low: 0, medium: 20, high: 45, ultra: 80 };
export type Variant = 'solid' | 'glass' | 'mesh';
export function propMaterial(g: Game, u: PropUniforms, v: Variant): THREE.MeshStandardMaterial {
  const glass = v === 'glass', m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .5, metalness: 0, transparent: v !== 'solid', depthWrite: v === 'solid', side: v === 'solid' ? THREE.FrontSide : THREE.DoubleSide, premultipliedAlpha: glass }); m.forceSinglePass = true; (m as any).extensions = { multiDraw: true }; m.name = 'props.' + v;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VARY + FETCH).replace('void main() {', 'void main() {' + MAIN + /* glsl */`
	vec4 p4 = texelFetch( uInst, pT + ivec2( 4, 0 ), 0 ); vPmat = vec4( aMat.x, aMat.y / 255., aMat.z / 255., aMat.w ); vPuv = aUv * ( aMat.x >= 32.${v === 'mesh' ? ' || aMat.x == 1.' : ''} ? 1. / 32767. : 1. / 1024. ); vPcol = aCol; vPtone = aTone; vPrect = p4; vPloc = vec4( position, p3.z );
	vPtint = vec4( floor( p3.x / 65536. ), floor( mod( p3.x, 65536. ) / 256. ), mod( p3.x, 256. ), 0. ) / 255.; vPtint = vec4( pow( vPtint.rgb, vec3( 2.2 ) ), p3.y );`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize( mat3( cross( pM[1], pM[2] ), cross( pM[2], pM[0] ), cross( pM[0], pM[1] ) ) * normal );').replace('#include <begin_vertex>', BEGIN);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n#define P_FINE ${FINE[g.settings.quality].toFixed(1)}\n` + VARY + FRAG + (v === 'mesh' ? PATTERN : ''));
    if (glass) f = f.replace('#include <map_fragment>', 'pRough = .05 + .1 * ( 1. - vPtone.x ); diffuseColor.rgb = vec3( .012, .016, .015 ); pOcc = 1.;').replace('#include <opaque_fragment>', 'float pF = pow( 1. - saturate( abs( dot( normalize( vViewPosition ), normal ) ) ), 4. ); gl_FragColor = vec4( outgoingLight, .16 + .5 * pF );').replace('#include <premultiplied_alpha_fragment>', '');
    else if (v === 'mesh') f = f.replace('#include <map_fragment>', 'diffuseColor.rgb = pow( vPcol.rgb, vec3( 2.2 ) ); diffuseColor.a = pCover( int( vPmat.x + .5 ), vPuv ); if ( diffuseColor.a < .004 ) discard; pRough = vPmat.y; pMetal = vPmat.z; pOcc = .5 + .5 * vPtone.x;');
    else f = f.replace('#include <map_fragment>', SHADE).replace('#include <normal_fragment_maps>', NORMAL);
    s.fragmentShader = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pMetal;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = pGlow;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= pOcc; reflectedLight.indirectSpecular *= mix( 1., pOcc, .8 );');
  };
  m.customProgramCacheKey = () => 'props.' + v; return m;
}
export function propDepth(u: PropUniforms): THREE.MeshDepthMaterial { const m = new THREE.MeshDepthMaterial(); m.name = 'props.depth'; (m as any).extensions = { multiDraw: true }; m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + FETCH).replace('void main() {', 'void main() {' + MAIN).replace('#include <begin_vertex>', BEGIN); }; m.customProgramCacheKey = () => 'props.depth'; return m; }

const decode = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); };
function pixels(b: ImageBitmap, w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; }
const finish = (t: THREE.DataArrayTexture | THREE.DataTexture, aniso: number, repeat: boolean) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; };
/** Detail strips and print atlases as texture arrays. half: smaller copies for low quality. */
export async function loadTextures(url: (p: string) => string, half: boolean, aniso: number) {
  const [c, n, a, b, nm] = await Promise.all(['detail_c', 'detail_n', 'gfx_a', 'gfx_b', 'names'].map(f => decode(url(`assets/props/${f}.webp`)))), d = half ? 256 : 512, q = half ? 1024 : 2048;
  const arr = (px: Uint8ClampedArray, w: number, layers: number) => new THREE.DataArrayTexture(new Uint8Array(px.buffer as ArrayBuffer, px.byteOffset, px.length) as any, w, w, layers), ga = pixels(a, q, q), gb = pixels(b, q, q), both = new Uint8ClampedArray(ga.length * 2); both.set(ga); both.set(gb, ga.length);
  const detC = finish(arr(pixels(c, d, d * 16), d, 16), Math.min(4, aniso), true), detN = finish(arr(pixels(n, d, d * 16), d, 16), Math.min(4, aniso), true), gfx = arr(both, q, 2); gfx.colorSpace = THREE.SRGBColorSpace; finish(gfx, aniso, false);
  // the three greyscale name pages become the red, green and blue channels of one texture
  const np = pixels(nm, 2048, 6144), out = new Uint8Array(2048 * 2048 * 4), M = 2048 * 2048; for (let i = 0; i < M; i++) { out[i * 4] = np[i * 4]; out[i * 4 + 1] = np[(i + M) * 4]; out[i * 4 + 2] = np[(i + 2 * M) * 4]; out[i * 4 + 3] = 255; }
  const names = finish(new THREE.DataTexture(out, 2048, 2048), aniso, false); for (const x of [c, n, a, b, nm]) x.close(); return { detC, detN, gfx: gfx as THREE.Texture, names };
}
