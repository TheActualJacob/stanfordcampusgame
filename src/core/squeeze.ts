import * as THREE from 'three'; import { turn } from './turn';
/**
 * Block compression on the graphics chip. Pictures travel as WebP, which is small to download, but in memory every pixel took four bytes. Here a shader packs
 * them into blocks of 4 x 4 pixels while the game loads: BC7 on computers, ASTC on phones, one byte per pixel. The chip reads these formats directly, and faster
 * than plain pixels because a quarter of the memory has to be moved. Where neither format exists the picture is kept as it was.
 *
 * Nothing touches the pixels in script: picture -> scratch texture with its mip chain -> blocks in an integer target -> buffer on the chip -> compressed texture.
 */
export type Shape = 'plain' | /** first row at the bottom */ 'flip' | /** four grey pictures in a square become the four channels; first row at the bottom */ 'panels' | /** the same, first row on top */ 'panels-down' | /** pages below each other, one per layer; the layer given to `put` is ignored */ 'page';
export interface Look { srgb?: boolean; repeat?: boolean; aniso?: number; /** alpha carries nothing: spend no bits on it */ opaque?: boolean; /** keep plain pixels: for numbers a shader compares with a threshold */ raw?: boolean; /** only red counts: half a byte per pixel */ mask?: boolean; name?: string }
export type Picture = ImageBitmap | HTMLImageElement | { data: Uint8Array; width: number; height: number };

const VERT = `#version 300 es
void main() { gl_Position = vec4( vec2( ( gl_VertexID << 1 ) & 2, gl_VertexID & 2 ) * 2. - 1., 0., 1. ); }`;
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tSrc; uniform int uLod, uShape, uPage; uniform bool uSrgb, uOpaque;`;
/** Rearranges a picture into the scratch texture. */
const ARRANGE = HEAD + `
uniform vec2 uSize; out vec4 o; float cubic( float x ) { x = abs( x ); return x < 1. ? ( 1.5 * x - 2.5 ) * x * x + 1. : x < 2. ? ( ( -.5 * x + 2.5 ) * x - 4. ) * x + 2. : 0.; }
vec4 at( int x, int y ) { return texelFetch( tSrc, ivec2( x, y ), 0 ); }
void main() { ivec2 s = textureSize( tSrc, 0 ), p = ivec2( gl_FragCoord.xy );
  if ( uShape == 1 ) o = at( p.x, s.y - 1 - p.y );
  else if ( uShape == 2 || uShape == 3 ) { ivec2 n = s / 2; if ( uShape == 2 ) p.y = n.y - 1 - p.y; o = vec4( at( p.x, p.y ).r, at( p.x + n.x, p.y ).r, at( p.x, p.y + n.y ).r, at( p.x + n.x, p.y + n.y ).r ); }
  else if ( uShape == 4 ) o = at( p.x, p.y + uPage * int( uSize.y ) );
  else if ( uShape == 5 ) { // enlarged, tiling, with a sharp cubic filter
    vec2 q = ( vec2( p ) + .5 ) * vec2( s ) / uSize - .5, f = fract( q ); ivec2 i = ivec2( floor( q ) ); vec4 c = vec4( 0. ); float n = 0.; for ( int y = -1; y < 3; y++ ) for ( int x = -1; x < 3; x++ ) { float w = cubic( float( x ) - f.x ) * cubic( float( y ) - f.y ); c += w * at( ( i.x + x + s.x ) % s.x, ( i.y + y + s.y ) % s.y ); n += w; } o = clamp( c / n, 0., 1. ); }
  else o = at( p.x, p.y );
}`;
/** Sixteen pixels of a block as 0..255, and the line through them in colour space that leaves the least error. */
const FIT = `
out uvec4 o; vec4 P[16]; vec4 W;
float enc( float c ) { return c <= .0031308 ? c * 12.92 : 1.055 * pow( c, 1. / 2.4 ) - .055; }
void read() { ivec2 b = ivec2( gl_FragCoord.xy ) * 4, m = textureSize( tSrc, uLod ) - 1; for ( int i = 0; i < 16; i++ ) { vec4 c = texelFetch( tSrc, min( b + ivec2( i & 3, i >> 2 ), m ), uLod ); if ( uSrgb ) c.rgb = vec3( enc( c.r ), enc( c.g ), enc( c.b ) ); if ( uOpaque ) c.a = 1.; P[i] = floor( c * 255. + .5 ); } }
/** ends of the main axis, only looking at the channels in k */
void axis( vec4 k, out vec4 a, out vec4 b ) {
  vec4 m = vec4( 0. ), lo = vec4( 255. ), hi = vec4( 0. ); for ( int i = 0; i < 16; i++ ) { m += P[i]; lo = min( lo, P[i] ); hi = max( hi, P[i] ); } m /= 16.;
  mat4 c = mat4( 0. ); for ( int i = 0; i < 16; i++ ) { vec4 d = ( P[i] - m ) * k; c += outerProduct( d, d ); }
  // start with the column of the channel that varies most
  vec4 g = vec4( c[0][0], c[1][1], c[2][2], c[3][3] ); float t = max( max( g.x, g.y ), max( g.z, g.w ) ); vec4 v = t == g.x ? c[0] : t == g.y ? c[1] : t == g.z ? c[2] : c[3];
  if ( t < .01 ) { a = m; b = m; return; } for ( int i = 0; i < 8; i++ ) { v = c * v; v /= max( max( abs( v.x ), abs( v.y ) ), max( max( abs( v.z ), abs( v.w ) ), 1e-9 ) ); } v = normalize( v );
  float l = 1e9, h = -1e9; for ( int i = 0; i < 16; i++ ) { float s = dot( P[i] - m, v ); l = min( l, s ); h = max( h, s ); } a = m + v * l; b = m + v * h;
}
/** least squares: better ends for the steps the pixels have now. n = highest step */
void refine( vec4 k, float n, inout vec4 a, inout vec4 b ) {
  vec4 d = ( b - a ) * k; float q = dot( d, d ); if ( q < .01 ) return; float aa = 0., ab = 0., bb = 0.; vec4 x = vec4( 0. ), y = vec4( 0. );
  for ( int i = 0; i < 16; i++ ) { float w = clamp( floor( dot( ( P[i] - a ) * k, d ) / q * n + .5 ), 0., n ) / n, u = 1. - w; aa += u * u; ab += u * w; bb += w * w; x += P[i] * u; y += P[i] * w; }
  float e = aa * bb - ab * ab; if ( abs( e ) < 1e-3 ) return; a = clamp( ( x * bb - y * ab ) / e, 0., 255. ); b = clamp( ( y * aa - x * ab ) / e, 0., 255. );
}`;
/** BC7. Mode 6: one line through all four channels, 16 steps. Mode 5: one channel on its own, 4 steps each. The better one is kept. */
const BC7 = HEAD + FIT + `
const int W4[16] = int[16]( 0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64 ); const int W2[4] = int[4]( 0, 21, 43, 64 );
vec4 mix4( vec4 a, vec4 b, int w ) { return floor( ( a * float( 64 - w ) + b * float( w ) + 32. ) / 64. ); }
void put( inout uvec4 r, inout int at, int bits, int v ) { uint u = uint( v ); int k = at >> 5, s = at & 31; r[k] |= u << s; if ( s + bits > 32 ) r[k + 1] |= u >> ( 32 - s ); at += bits; }
vec4 to7( vec4 e, float p ) { return clamp( floor( ( e - p ) * .5 + .5 ), 0., 127. ); }
float six( vec4 a, vec4 b, out uvec4 r ) {
  float best = 1e12; vec4 A = a, B = b; vec2 bp = vec2( 0. ); vec4 k = uOpaque ? vec4( 1., 1., 1., 0. ) : vec4( 1. );
  for ( int c = 0; c < 4; c++ ) { vec2 p = vec2( float( c & 1 ), float( c >> 1 ) ); vec4 qa = to7( a, p.x ), qb = to7( b, p.y ), ea = qa * 2. + p.x, eb = qb * 2. + p.y, d = ( eb - ea ) * k; float q = max( dot( d, d ), 1e-6 ), s = 0.;
    for ( int i = 0; i < 16; i++ ) { int w = int( clamp( dot( ( P[i] - ea ) * k, d ) / q * 15. + .5, 0., 15. ) ); vec4 f = ( mix4( ea, eb, W4[w] ) - P[i] ) * k; s += dot( f, f ); } if ( s < best ) { best = s; A = qa; B = qb; bp = p; } }
  int id[16]; vec4 ea = A * 2. + bp.x, eb = B * 2. + bp.y, d = ( eb - ea ) * k; float q = max( dot( d, d ), 1e-6 ); best = 0.;
  for ( int i = 0; i < 16; i++ ) { int w = int( clamp( dot( ( P[i] - ea ) * k, d ) / q * 15. + .5, 0., 15. ) ), g = w; float m = 1e12; for ( int j = max( w - 1, 0 ); j <= min( w + 1, 15 ); j++ ) { vec4 f = ( mix4( ea, eb, W4[j] ) - P[i] ) * k; float e = dot( f, f ); if ( e < m ) { m = e; g = j; } } id[i] = g; best += m; }
  if ( id[0] > 7 ) { vec4 t = A; A = B; B = t; bp = bp.yx; for ( int i = 0; i < 16; i++ ) id[i] = 15 - id[i]; }
  r = uvec4( 0u ); int at = 0; put( r, at, 7, 64 ); for ( int c = 0; c < 4; c++ ) { put( r, at, 7, int( A[c] ) ); put( r, at, 7, int( B[c] ) ); } put( r, at, 1, int( bp.x ) ); put( r, at, 1, int( bp.y ) ); put( r, at, 3, id[0] ); for ( int i = 1; i < 16; i++ ) put( r, at, 4, id[i] ); return best;
}
float five( int rot, out uvec4 r ) {
  int c = rot == 0 ? 3 : rot - 1; vec4 k = vec4( 1. ), a, b; k[c] = 0.; axis( k, a, b ); refine( k, 3., a, b ); refine( k, 3., a, b );
  float lo = 255., hi = 0.; for ( int i = 0; i < 16; i++ ) { lo = min( lo, P[i][c] ); hi = max( hi, P[i][c] ); }
  for ( int n = 0; n < 2; n++ ) { float aa = 0., ab = 0., bb = 0., x = 0., y = 0., s = max( hi - lo, .01 ); for ( int i = 0; i < 16; i++ ) { float w = clamp( floor( ( P[i][c] - lo ) / s * 3. + .5 ), 0., 3. ) / 3., u = 1. - w; aa += u * u; ab += u * w; bb += w * w; x += P[i][c] * u; y += P[i][c] * w; } float e = aa * bb - ab * ab; if ( abs( e ) > 1e-3 ) { lo = clamp( ( x * bb - y * ab ) / e, 0., 255. ); hi = clamp( ( y * aa - x * ab ) / e, 0., 255. ); } } lo = floor( lo + .5 ); hi = floor( hi + .5 );
  vec4 A = clamp( floor( a * 127. / 255. + .5 ), 0., 127. ), B = clamp( floor( b * 127. / 255. + .5 ), 0., 127. ), ea = A * 2. + floor( A / 64. ), eb = B * 2. + floor( B / 64. ); int id[16], ia[16]; float sum = 0.;
  for ( int i = 0; i < 16; i++ ) { float m = 1e12, n = 1e12; for ( int j = 0; j < 4; j++ ) { vec4 f = ( mix4( ea, eb, W2[j] ) - P[i] ) * k; float e = dot( f, f ), h = floor( ( lo * float( 64 - W2[j] ) + hi * float( W2[j] ) + 32. ) / 64. ) - P[i][c]; if ( e < m ) { m = e; id[i] = j; } if ( h * h < n ) { n = h * h; ia[i] = j; } } sum += m + n; }
  if ( id[0] > 1 ) { vec4 t = A; A = B; B = t; for ( int i = 0; i < 16; i++ ) id[i] = 3 - id[i]; } if ( ia[0] > 1 ) { float t = lo; lo = hi; hi = t; for ( int i = 0; i < 16; i++ ) ia[i] = 3 - ia[i]; }
  // the channel on its own travels in the place of alpha, alpha in its place
  if ( rot > 0 ) { A[c] = A.w; B[c] = B.w; } r = uvec4( 0u ); int at = 0; put( r, at, 6, 32 ); put( r, at, 2, rot ); for ( int q = 0; q < 3; q++ ) { put( r, at, 7, int( A[q] ) ); put( r, at, 7, int( B[q] ) ); } put( r, at, 8, int( lo ) ); put( r, at, 8, int( hi ) ); put( r, at, 1, id[0] ); for ( int i = 1; i < 16; i++ ) put( r, at, 2, id[i] ); put( r, at, 1, ia[0] ); for ( int i = 1; i < 16; i++ ) put( r, at, 2, ia[i] ); return sum;
}
void main() { read(); vec4 a, b, k = uOpaque ? vec4( 1., 1., 1., 0. ) : vec4( 1. ); axis( k, a, b ); refine( k, 15., a, b ); refine( k, 15., a, b ); refine( k, 15., a, b ); float e = six( a, b, o );
  if ( e > 32. ) { uvec4 r; for ( int c = uOpaque ? 1 : 0; c < 4; c++ ) { float f = five( c, r ); if ( f < e ) { e = f; o = r; } } }
}`;

/** BC4: red alone, two ends and six steps between. A target pixel takes two blocks of 8 bytes, counted along the rows. */
const BC4 = HEAD + `
uniform ivec2 uGrid; out uvec4 o;
uvec2 block( int n ) { ivec2 b = ivec2( n % uGrid.x, n / uGrid.x ) * 4, m = textureSize( tSrc, uLod ) - 1; float v[16], lo = 255., hi = 0.; for ( int i = 0; i < 16; i++ ) { v[i] = floor( texelFetch( tSrc, min( b + ivec2( i & 3, i >> 2 ), m ), uLod ).r * 255. + .5 ); lo = min( lo, v[i] ); hi = max( hi, v[i] ); }
  uvec2 r = uvec2( uint( hi ) | uint( lo ) << 8, 0u ); if ( hi == lo ) return r; for ( int i = 0; i < 16; i++ ) { int k = int( ( hi - v[i] ) / ( hi - lo ) * 7. + .5 ), at = 16 + i * 3; uint x = uint( k == 0 ? 0 : k == 7 ? 1 : k + 1 ); if ( at < 32 ) { r.x |= x << at; if ( at > 29 ) r.y |= x >> ( 32 - at ); } else r.y |= x << ( at - 32 ); } return r; }
void main() { int n = 2 * ( int( gl_FragCoord.y ) * ( ( uGrid.x + 1 ) / 2 ) + int( gl_FragCoord.x ) ), all = uGrid.x * uGrid.y; o = uvec4( block( n ), n + 1 < all ? block( n + 1 ) : uvec2( 0u ) ); }`;

let hand!: (r: THREE.WebGLRenderer) => void;
/** For modules that start loading before anybody gives them a renderer. The engine, or a lab page, calls `packWith` once. */
export const packer = new Promise<THREE.WebGLRenderer>(f => { hand = f; }); export const packWith = (r: THREE.WebGLRenderer) => { prepared ??= prepare(r).catch(e => { console.info('[textures]', e); setup(r).pack = 'none'; }); hand(r); };
let prepared: Promise<void> | null = null;
/** Builds the shaders while the first files are still on their way, then packs a small known picture and looks at the result. If anything is wrong, pictures stay as they are. */
async function prepare(r: THREE.WebGLRenderer) {
  const k = setup(r), { gl } = k; k.mask = k.single ? program(gl, BC4) : null; const e = gl.getExtension('KHR_parallel_shader_compile'), all = [k.arrange, k.encode, k.mask].filter(Boolean) as WebGLProgram[];
  for (let i = 0; e && i < 60; i++) { await new Promise(f => setTimeout(f, 50)); if (all.every(p => gl.getProgramParameter(p, e.COMPLETION_STATUS_KHR))) break; }
  if (all.some(p => !gl.getProgramParameter(p, gl.LINK_STATUS))) { console.info('[textures] the packer did not compile, keeping plain pictures'); k.pack = 'none'; k.single = 0; return; }
  const N = 16, d = new Uint8Array(N * N * 4), pass = (look: Look) => { const q = squeeze(r, N, N, 2, look); for (const l of [0, 1]) q.put(l, { data: d, width: N, height: N }); const t = (q.texture as THREE.ExternalTexture).sourceTexture as WebGLTexture, back = view(k, t, N); q.texture.dispose(); return back; };
  for (let i = 0; i < N * N; i++) { const x = i % N, y = (i / N) | 0; d[i * 4] = 20 + x * 9; d[i * 4 + 1] = 40 + y * 9; d[i * 4 + 2] = 90 + x * 4; d[i * 4 + 3] = 60 + x * 12; } while (gl.getError() !== gl.NO_ERROR); // forget what happened before
  const off = (p: Uint8Array, n: number) => { let m = 0; for (let i = 0; i < p.length; i++) if (i % 4 < n) m = Math.max(m, Math.abs(p[i] - d[i])); return m; };
  if (k.pack !== 'none') { const m = off(pass({}), 4), err = gl.getError(); if (m > 24 || err) { console.info('[textures] packing is off by', m, 'on this graphics chip, error', err, '- keeping plain pictures'); k.pack = 'none'; } } if (k.single) { const m = off(pass({ mask: true }), 1), err = gl.getError(); if (m > 12 || err) { console.info('[textures] masks are off by', m, err); k.single = 0; } }
}
/** Reads layer 1 of a small texture array back, for the test. */
function view(k: Kit, t: WebGLTexture, n: number): Uint8Array {
  const { gl, r } = k, p = program(gl, `#version 300 es
precision highp float; precision highp sampler2DArray; uniform sampler2DArray t; out vec4 o; void main() { o = texelFetch( t, ivec3( gl_FragCoord.xy, 1 ), 0 ); }`), c = gl.createTexture(), out = new Uint8Array(n * n * 4); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, c); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, n, n); gl.bindTexture(gl.TEXTURE_2D, null);
  for (const s of [gl.BLEND, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.CULL_FACE]) gl.disable(s); gl.bindVertexArray(k.vao); gl.bindFramebuffer(gl.FRAMEBUFFER, k.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c, 0); gl.viewport(0, 0, n, n); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.useProgram(p); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.pixelStorei(gl.PACK_ALIGNMENT, 4); gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, out);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); gl.deleteTexture(c); gl.deleteProgram(p); r.resetState(); return out;
}

type GL = WebGL2RenderingContext; type Pack = 'bc7' | 'none';
interface Kit { r: THREE.WebGLRenderer; gl: GL; pack: Pack; format: [number, number]; /** one channel; 0 = not available */ single: number; arrange: WebGLProgram; encode: WebGLProgram; mask: WebGLProgram | null; vao: WebGLVertexArrayObject; fbo: WebGLFramebuffer; blocks: WebGLTexture; bw: number; bh: number; pbo: WebGLBuffer; room: number; scratch: Map<string, WebGLTexture>; /** uniform locations: asking makes Safari wait for all queued work */ at: Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>; idle: ReturnType<typeof setTimeout> | undefined }
let kit: Kit | null = null; const SHAPES: Shape[] = ['plain', 'flip', 'panels', 'panels-down', 'page'];
const program = (gl: GL, fs: string) => { const p = gl.createProgram()!; for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, fs]] as const) { const h = gl.createShader(t)!; gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); gl.deleteShader(h); } gl.linkProgram(p); return p; };
function setup(r: THREE.WebGLRenderer): Kit {
  if (kit?.r === r) return kit; const gl = r.getContext() as GL, b = gl.getExtension('EXT_texture_compression_bptc'), c = gl.getExtension('EXT_texture_compression_rgtc'), off = typeof location !== 'undefined' && /[?&]rawtex\b/.test(location.search), pack: Pack = off ? 'none' : b ? 'bc7' : 'none';
  kit = { r, gl, pack, format: b ? [b.COMPRESSED_RGBA_BPTC_UNORM_EXT, b.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT] : [gl.RGBA8, gl.SRGB8_ALPHA8], single: c && !off ? c.COMPRESSED_RED_RGTC1_EXT : 0, mask: null, arrange: program(gl, ARRANGE), encode: program(gl, BC7), vao: gl.createVertexArray()!, fbo: gl.createFramebuffer()!, blocks: null as never, bw: 0, bh: 0, pbo: gl.createBuffer()!, room: 0, scratch: new Map(), at: new Map(), idle: undefined }; return kit;
}
/** A picture under construction. `put` each layer once, in any order; `texture` can be handed to materials at once. */
export interface Squeezed { texture: THREE.Texture; put(layer: number, image: Picture, shape?: Shape): void; /** the same, from the render target that is set now, which must have the size of the layer */ take(layer: number): void; bytes: number }
const where = (k: Kit, p: WebGLProgram) => { let m = k.at.get(p); if (!m) k.at.set(p, (m = new Map())); return (n: string) => { let l = m.get(n); if (l === undefined) m.set(n, (l = k.gl.getUniformLocation(p, n))); return l; }; };
const levels = (w: number, h: number) => Math.floor(Math.log2(Math.max(w, h))) + 1;
/** `layers` 0: a single picture instead of an array. */
export function squeeze(r: THREE.WebGLRenderer, w: number, h: number, layers: number, look: Look = {}): Squeezed {
  const k = setup(r), { gl } = k, T = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, packed = (look.mask ? k.single > 0 : k.pack !== 'none') && !look.raw && w % 4 === 0 && h % 4 === 0, n = levels(w, h), t = gl.createTexture()!, f = look.mask ? (packed ? k.single : gl.R8) : packed ? k.format[look.srgb ? 1 : 0] : look.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8;
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T, t); if (layers) gl.texStorage3D(T, n, f, w, h, layers); else gl.texStorage2D(T, n, f, w, h);
  const wrap = look.repeat === false ? gl.CLAMP_TO_EDGE : gl.REPEAT; gl.texParameteri(T, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(T, gl.TEXTURE_WRAP_T, wrap); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const e = gl.getExtension('EXT_texture_filter_anisotropic'), an = Math.min(look.aniso ?? 1, r.capabilities.getMaxAnisotropy()); if (e && an > 1) gl.texParameterf(T, e.TEXTURE_MAX_ANISOTROPY_EXT, an); gl.bindTexture(T, null); forget(r);
  const x = new THREE.ExternalTexture(t) as THREE.Texture; x.name = look.name ?? ''; x.addEventListener('dispose', () => gl.deleteTexture(t)); if (look.srgb) x.colorSpace = THREE.SRGBColorSpace; let bytes = 0; for (let l = 0; l < n; l++) bytes += packed ? Math.ceil(Math.max(1, w >> l) / 4) * Math.ceil(Math.max(1, h >> l) / 4) * (look.mask ? 8 : 16) : Math.max(1, w >> l) * Math.max(1, h >> l) * (look.mask ? 1 : 4);
  return { texture: x, bytes: bytes * Math.max(1, layers), put: (layer, image, shape = 'plain') => put(k, { T, t, w, h, n, layer, layers, packed, look }, image, shape), take: layer => take(k, { T, t, w, h, n, layer, layers, packed, look }) };
}
interface Goal { T: number; t: WebGLTexture; w: number; h: number; n: number; layer: number; layers: number; packed: boolean; look: Look }
function scratch(k: Kit, slot: string, w: number, h: number, srgb: boolean, mips: boolean): WebGLTexture {
  const { gl } = k, key = `${slot} ${w}x${h}${srgb ? 's' : ''}`; let t = k.scratch.get(key); if (t) { gl.bindTexture(gl.TEXTURE_2D, t); return t; } t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mips ? levels(w, h) : 1, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); k.scratch.set(key, t); return t;
}
/** three forgets what it knows about the chip's state. The five upload settings are set again at once: three would ask for them before the next upload, and Chrome answers only when all queued work is done. */
function forget(r: THREE.WebGLRenderer) { r.resetState(); const gl = r.getContext() as GL, st = r.state as unknown as { pixelStorei?(p: number, v: number): void }; for (const p of [gl.UNPACK_ROW_LENGTH, gl.UNPACK_IMAGE_HEIGHT, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_ROWS, gl.UNPACK_SKIP_IMAGES]) st.pixelStorei?.(p, 0); }
/** three's own state is forgotten afterwards, see `finish`. */
function begin(k: Kit) { const { gl } = k; clearTimeout(k.idle); gl.activeTexture(gl.TEXTURE0); gl.bindSampler(0, null); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); for (const c of [gl.BLEND, gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.RASTERIZER_DISCARD]) gl.disable(c); gl.colorMask(true, true, true, true); gl.bindVertexArray(k.vao); }
function finish(k: Kit) { const { gl } = k; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); gl.bindTexture(gl.TEXTURE_2D, null); forget(k.r); k.idle = setTimeout(() => tidy(k), 4000); }
function take(k: Kit, g: Goal) { const { gl } = k; begin(k); const t = scratch(k, 'mips', g.w, g.h, false, true); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, g.w, g.h); store(k, g, t, 0); finish(k); }
function put(k: Kit, g: Goal, image: Picture, shape: Shape) {
  const { gl } = k, sw = image.width, sh = image.height, srgb = !!g.look.srgb; begin(k);
  for (const [p, v] of [[gl.UNPACK_FLIP_Y_WEBGL, 0], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0], [gl.UNPACK_ALIGNMENT, 4], [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE], [gl.UNPACK_ROW_LENGTH, 0], [gl.UNPACK_SKIP_PIXELS, 0], [gl.UNPACK_SKIP_ROWS, 0], [gl.UNPACK_IMAGE_HEIGHT, 0], [gl.UNPACK_SKIP_IMAGES, 0]]) gl.pixelStorei(p, v);
  const send = () => { if ('data' in image) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, image.data); else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, image); };
  const pw = shape.startsWith('panels') ? sw / 2 : sw, ph = shape.startsWith('panels') ? sh / 2 : shape === 'page' ? (sw * g.h) / g.w : sh, skip = Math.max(0, Math.round(Math.log2(pw / g.w))), grow = pw < g.w; if (grow ? shape !== 'plain' : pw >> skip !== g.w || ph >> skip !== g.h) throw new Error(`${g.look.name}: ${sw}x${sh} does not fit ${g.w}x${g.h}`);
  const cw = grow ? g.w : pw, ch = grow ? g.h : ph, mode = grow ? 5 : SHAPES.indexOf(shape); if (!mode) { const t = scratch(k, 'mips', cw, ch, srgb, true); send(); store(k, g, t, skip); } else {
    const raw = scratch(k, 'raw', sw, sh, srgb, false), P = k.arrange, at = where(k, P); send(); for (let page = 0; page < (shape === 'page' ? sh / ph : 1); page++) {
      const t = scratch(k, 'mips', cw, ch, srgb, true); gl.bindFramebuffer(gl.FRAMEBUFFER, k.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, cw, ch); gl.useProgram(P); gl.uniform1i(at('uShape'), mode); gl.uniform1i(at('uPage'), page); gl.uniform2f(at('uSize'), cw, ch);
      gl.bindTexture(gl.TEXTURE_2D, raw); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(gl.TEXTURE_2D, t); store(k, shape === 'page' ? { ...g, layer: page } : g, t, skip);
    }
  }
  finish(k);
}
/** The scratch texture is bound and holds level 0. */
function store(k: Kit, g: Goal, from: WebGLTexture, skip: number) {
  const { gl } = k; gl.generateMipmap(gl.TEXTURE_2D); if (g.packed) return encode(k, g, from, skip); gl.bindFramebuffer(gl.FRAMEBUFFER, k.fbo); gl.bindTexture(g.T, g.t);
  for (let l = 0; l < g.n; l++) { const w = Math.max(1, g.w >> l), h = Math.max(1, g.h >> l); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, from, l + skip); if (g.layers) gl.copyTexSubImage3D(g.T, l, 0, 0, g.layer, 0, 0, w, h); else gl.copyTexSubImage2D(g.T, l, 0, 0, 0, 0, w, h); } gl.bindTexture(g.T, null);
}
function encode(k: Kit, g: Goal, from: WebGLTexture, skip: number) {
  const { gl } = k, bw = Math.ceil(g.w / 4), bh = Math.ceil(g.h / 4), one = !!g.look.mask, P = one ? (k.mask ??= program(gl, BC4)) : k.encode; if (k.bw < bw || k.bh < bh) { if (k.blocks) gl.deleteTexture(k.blocks); k.bw = Math.max(k.bw, bw); k.bh = Math.max(k.bh, bh); k.blocks = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, k.blocks); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, k.bw, k.bh); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, k.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, k.blocks, 0); gl.useProgram(P); const at = where(k, P); gl.uniform1i(at('uSrgb'), +!!g.look.srgb); gl.uniform1i(at('uOpaque'), +!!g.look.opaque); gl.bindTexture(gl.TEXTURE_2D, from);
  const need = bw * bh * 16; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, k.pbo); if (k.room < need) { gl.bufferData(gl.PIXEL_PACK_BUFFER, need, gl.STREAM_COPY); k.room = need; } gl.pixelStorei(gl.PACK_ALIGNMENT, 4); gl.pixelStorei(gl.PACK_ROW_LENGTH, 0);
  const f = one ? k.single : k.format[g.look.srgb ? 1 : 0]; for (let l = 0; l < g.n; l++) {
    const w = Math.max(1, g.w >> l), h = Math.max(1, g.h >> l), x = Math.ceil(w / 4), y = Math.ceil(h / 4), size = x * y * (one ? 8 : 16), vx = one ? Math.ceil(x / 2) : x, vy = one && x === 1 ? Math.ceil(y / 2) : y; gl.uniform1i(at('uLod'), l + skip); if (one) gl.uniform2i(at('uGrid'), x, y); gl.viewport(0, 0, vx, vy); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, k.pbo); gl.readPixels(0, 0, vx, vy, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, k.pbo); gl.bindTexture(g.T, g.t); if (g.layers) gl.compressedTexSubImage3D(g.T, l, 0, 0, g.layer, w, h, 1, f, size, 0); else gl.compressedTexSubImage2D(g.T, l, 0, 0, w, h, f, size, 0); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); if (g.T !== gl.TEXTURE_2D) gl.bindTexture(g.T, null); gl.bindTexture(gl.TEXTURE_2D, from);
  }
}
/** Safari's bitmaps lose the colour under transparent pixels, which turns the edges of leaves dark, and cost as much time again as the picture itself. There an <img> is better: it is decoded once, during the upload. */
const viaElement = typeof navigator !== 'undefined' && /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent);
/** Loads a picture for `put` and waits for a turn, because Safari decodes it inside `put`. Pass it to `release` afterwards. */
export async function picture(url: string): Promise<ImageBitmap | HTMLImageElement> {
  const f = fetch(url); await prepared; const r = await f; if (!r.ok || r.headers.get('content-type')?.startsWith('text/html')) throw new Error(`${url}: ${r.status}`); const b = await r.blob(); if (!viaElement) { const i = await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); await turn(); return i; }
  const u = URL.createObjectURL(b), i = new Image(); await new Promise<void>((ok, no) => { i.onload = () => ok(); i.onerror = () => no(new Error(`${url}: not a picture`)); i.src = u; }); await turn(); return i;
}
export function release(p: ImageBitmap | HTMLImageElement) { if ('close' in p) p.close(); else { const u = p.src; p.removeAttribute('src'); URL.revokeObjectURL(u); } }
/** One colour, for a picture that did not load. */
export const plain = (w: number, h: number, c: readonly number[]): Picture => { const d = new Uint8Array(w * h * 4); for (let i = 0; i < d.length; i++) d[i] = c[i & 3]; return { data: d, width: w, height: h }; };
/** A texture array from one picture per layer. A layer without an address, or whose picture fails, becomes the plain colour `c`. */
export async function stack(r: THREE.WebGLRenderer, w: number, urls: (string | null)[], look: Look, c: readonly number[], shape: Shape = 'plain', failed: (url: string, e: unknown) => void = (u, e) => console.warn('[textures]', u, e)): Promise<THREE.Texture> {
  const q = squeeze(r, w, w, urls.length, look); await Promise.all(urls.map(async (u, i) => { if (u) try { const p = await picture(u); try { q.put(i, p, shape); } finally { release(p); } return; } catch (e) { failed(u, e); } q.put(i, plain(w, w, c)); })); return q.texture;
}
/** One picture as a texture of its own. `smaller` halves it that many times. */
export async function squeezed(r: THREE.WebGLRenderer, url: string, look: Look = {}, shape: Shape = 'plain', /** at most this wide */ most = 1e9): Promise<THREE.Texture> { const p = await picture(url); let smaller = 0; while (p.width >> smaller > most) smaller++; const h = shape.startsWith('panels') ? 1 : 0, q = squeeze(r, p.width >> h >> smaller, p.height >> h >> smaller, 0, { name: url, ...look }); q.put(0, p, shape); release(p); return q.texture; }
/** Gives back the work space when nothing has been packed for a while. */
function tidy(k: Kit) { const { gl } = k; for (const t of k.scratch.values()) gl.deleteTexture(t); k.scratch.clear(); if (k.blocks) gl.deleteTexture(k.blocks); k.blocks = null as never; k.bw = k.bh = 0; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, k.pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, 16, gl.STREAM_COPY); k.room = 16; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); }
export const packing = (r: THREE.WebGLRenderer) => setup(r).pack;
