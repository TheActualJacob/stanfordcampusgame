/**
 * Surface functions of the architectural materials. Every pattern (blocks, bricks, tiles, boards) is computed from UVs in metres, so nothing repeats;
 * photographed detail comes from two texture arrays and is shifted per block, brick or tile.
 * All functions fade to their own average when a pixel covers more than the pattern, so near, middle and far levels agree.
 */

/** Uniforms, hashes, texture helpers. */
export const COMMON = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uFrC; uniform sampler2DArray uFrN; uniform sampler2D uFrG; uniform sampler2D uFrT; uniform vec4 uFrTb; uniform vec3 uFrSun; uniform float uNight; uniform float uWet; uniform float uTime;
/** c albedo factor on the tint · n tilt = -gradient of the height · r roughness · a occlusion · k cavity, .5 = average */
struct FrS { vec3 c; vec2 n; float r; float a; float k; };
uint fr_u(uint x){ x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; return x ^ (x >> 16); }
vec3 fr_h3(ivec2 p, float s){ uint h = fr_u(uint(p.x) * 0x8da6b343u ^ uint(p.y) * 0xd8163841u ^ uint(int(s)) * 0xcb1ab31fu); return vec3(uvec3(h, h >> 10, h >> 20) & 1023u) / 1023.; }
float fr_h1(ivec2 p, float s){ return float(fr_u(uint(p.x) * 0x9e3779b1u ^ uint(p.y) * 0x85ebca77u ^ uint(int(s)) * 0xc2b2ae3du) & 65535u) / 65535.; }
vec4 fr_g(vec2 p, vec2 dx, vec2 dy, float rep){ return textureGrad(uFrG, p / rep, dx / rep, dy / rep); }
struct FrD { vec3 c; vec2 n; float k; float r; };
/** Photographed detail: layer, size of one repeat in metres, relief strength. */
FrD fr_d(float layer, vec2 uv, vec2 dx, vec2 dy, float rep, float bump){ vec3 p = vec3(uv / rep, layer); dx /= rep; dy /= rep; vec4 b = textureGrad(uFrN, p, dx, dy); FrD d; d.c = textureGrad(uFrC, p, dx, dy).rgb * 2.; d.n = (b.xy * 2. - 1.) * bump; d.k = b.z; d.r = b.w - .5; return d; }
/** Coverage of a line of half width w at distance d, for pixels of size fw. Keeps its average when it is thinner than a pixel. */
float fr_line(float d, float w, float fw){ return clamp((w - d) / fw + .5, 0., 1.) * min(1., 2. * w / fw); }
float fr_fade(float fw, float size){ return 1. - smoothstep(.25, .8, fw / size); }
float fr_ground(vec3 wp){ return wp.y - (texture2D(uFrT, (wp.xz - uFrTb.xy) * uFrTb.z).r + uFrTb.w); }
`;

export const MASONRY = /* glsl */ `
/** Coursed random ashlar: rows of four different heights, joints at irregular places. lo / hi = distances to the joints left+below / right+above. */
void fr_blocks(vec2 uv, vec2 size, float jitter, float seed, out vec2 lo, out vec2 hi, out ivec2 id){
  float V = uv.y / (size.y * 4.), g = floor(V), f = V - g, k = step(.29, f) + step(.5, f) + step(.77, f); float a = k < .5 ? 0. : k < 1.5 ? .29 : k < 2.5 ? .5 : .77, b = k < .5 ? .29 : k < 1.5 ? .5 : k < 2.5 ? .77 : 1.;
  int row = int(g) * 4 + int(k); float r = fr_h1(ivec2(row, 91), seed), w = size.x * (.78 + .5 * fr_h1(ivec2(row, 17), seed)), U = uv.x / w + r * 7., i = floor(U);
  float b0 = i + jitter * (fr_h1(ivec2(int(i), row), seed) - .5), b1 = i + 1. + jitter * (fr_h1(ivec2(int(i) + 1, row), seed) - .5);
  if (U < b0) { b1 = b0; i -= 1.; b0 = i + jitter * (fr_h1(ivec2(int(i), row), seed) - .5); } else if (U > b1) { b0 = b1; i += 1.; b1 = i + 1. + jitter * (fr_h1(ivec2(int(i) + 1, row), seed) - .5); }
  lo = vec2((U - b0) * w, (f - a) * size.y * 4.); hi = vec2((b1 - U) * w, (b - f) * size.y * 4.); id = ivec2(int(i), row);
}
/** Stanford sandstone. rough 1 = rock-faced wall stone, 0 = smooth dressed blocks. */
FrS fr_ashlar(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, vec2 size, float rough){
  vec2 lo, hi; ivec2 id; fr_blocks(uv, size, .72, seed, lo, hi, id); vec3 h = fr_h3(id, seed); float flip = h.z > .5 ? -1. : 1.;
  FrD d = fr_d(0., vec2(uv.x * flip, uv.y) + h.xy * 7., vec2(dx.x * flip, dx.y), vec2(dy.x * flip, dy.y), mix(1.6, 1.35, rough), mix(.35, .60, rough)); d.n.x *= flip;
  vec4 e = vec4(lo, hi) + (d.k - .5) * .012 * rough; float j = mix(.004, .0075, rough), R = mix(.006, .017, rough), W = mix(.006, .02, rough), soft = min(1., W * 1.6 / fw), m = min(min(e.x, e.y), min(e.z, e.w)), show = fr_fade(fw, size.y);
  vec4 q = exp(-max(e, 0.) / W) * (R / W) * soft; float joint = fr_line(m, j, fw), pit = exp(-max(m - j, 0.) / .02) * min(1., .03 / fw);
  FrS s; s.n = d.n + vec2(q.z - q.x, q.w - q.y) * (1. - joint) + (h.xy - .5) * .2 * rough * show;
  // colour: buff, some blocks ochre, some grey, a few iron-stained
  vec3 t = mix(vec3(1.03, 1., .94), vec3(.96, .99, 1.05), h.x) * (.89 + .22 * h.y); t = mix(t, vec3(.98, .85, .72), step(.88, h.z) * (.25 + .5 * h.x)); t = mix(t, vec3(.84, .82, .81), step(h.z, .09) * .55);
  s.c = mix(vec3(1.), d.c, .72) * mix(vec3(1.), t, show * mix(.55, 1., rough)); s.c *= 1. - (.5 - min(d.k, .5)) * .28 * rough;
  s.c = mix(s.c, vec3(.70, .70, .70) * (.8 + .4 * d.k), joint * .85); s.c *= 1. - pit * .16; s.a = 1. - mix(.25, .40, rough) * max(pit, joint) - (.5 - min(d.k, .5)) * .3; s.k = d.k; s.r = .9 + d.r * .16 + joint * .06; return s;
}
/** Running-bond brick with raked mortar. */
FrS fr_brick(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, vec2 size){
  float V = uv.y / size.y, row = floor(V); float U = uv.x / size.x + .5 * mod(row, 2.) + (fr_h1(ivec2(int(row), 5), seed) - .5) * .05, i = floor(U); vec2 f = vec2(U - i, V - row); vec3 h = fr_h3(ivec2(int(i), int(row)), seed), h2 = fr_h3(ivec2(int(i), int(row) + 977), seed);
  FrD d = fr_d(1., uv + h.xy * 5., dx, dy, .9, 1.); vec2 e2 = min(f, 1. - f) * size, sg = sign(.5 - f); float m = min(e2.x, e2.y) + (d.k - .5) * .004 - .001 * h2.z, j = .0048, joint = fr_line(m, j, fw), show = fr_fade(fw, size.y * 1.6), soft = min(1., .008 / fw);
  vec2 q = exp(-max(e2 - j, 0.) / .004) * .9 * soft; FrS s; s.n = d.n * .8 - sg * q * (1. - joint) + (h2.xy - .5) * .1 * show;
  float burnt = step(.9, h.z), pale = step(h.z, .16); vec3 t = vec3(.8 + .4 * h.x) * mix(vec3(1.06, .97, .93), vec3(.95, 1.02, 1.06), h.y); t = mix(t, vec3(.5, .46, .5), burnt * .8); t = mix(t, vec3(1.22, 1.2, 1.1), pale * .5);
  s.c = mix(vec3(1.), d.c, .75) * mix(vec3(1.), t, show); s.c = mix(s.c, vec3(1.55, 1.85, 2.05) * (.8 + .35 * d.k), joint * .8); s.a = 1. - .42 * max(joint, exp(-max(m - j, 0.) / .007) * soft) - (.5 - min(d.k, .5)) * .35; s.k = d.k; s.r = .88 + d.r * .12; return s;
}
/** Plaster: floated sand finish, trowel sweeps, hairline cracks. */
FrS fr_stucco(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, float coarse){
  vec2 o = fr_h3(ivec2(3, 9), seed).xy * 11.; FrD a = fr_d(1., uv + o, dx, dy, 2.1, 1.05), b = fr_d(1., uv.yx + o.yx, dx.yx, dy.yx, 5.3, .9); vec4 g = fr_g(uv + o, dx, dy, 6.3);
  FrS s; float w = smoothstep(.35, .65, g.y); s.n = (mix(a.n, b.n.yx, .35) * .46 + a.n * .10) * coarse; s.c = mix(vec3(1.), mix(a.c, b.c, .45), .7) * (1. + (g.y - .5) * .09); s.k = mix(a.k, b.k, .35);
  float crack = fr_line(abs(g.w - .5) * .16, .0011, max(fw, .001)) * smoothstep(.6, .85, g.y); s.c *= 1. - crack * .28 - (.5 - min(s.k, .5)) * .2; s.a = 1. - (.5 - min(s.k, .5)) * .35 * coarse; s.r = .93 + a.r * .1 - w * .03; return s;
}
/** Cast concrete with the formwork joints and tie holes of the photograph; panel = joint spacing of precast panels, 0 = none. */
FrS fr_concrete(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, vec2 panel){
  vec2 o = floor(fr_h3(ivec2(1, 4), seed).xy * 9.) * vec2(.37, .61); vec3 h = vec3(.5); float joint = 0.;
  if (panel.x > 0.) { vec2 p = uv / panel, i = floor(p), f = p - i, e = min(f, 1. - f) * panel; h = fr_h3(ivec2(i), seed); o += h.xy * 5.; joint = fr_line(min(e.x, e.y), .007, fw); }
  FrD d = fr_d(2., uv + o, dx, dy, 2.7, .5); vec4 g = fr_g(uv + o, dx, dy, 4.7); FrS s; s.n = d.n * (1. - joint); s.c = d.c * (1. + (g.y - .5) * .24 + (h.x - .5) * .10) * mix(vec3(1.), vec3(1.03, 1., .95), g.z); s.c *= 1. - joint * .62; s.k = d.k; s.a = 1. - joint * .5 - (.5 - min(d.k, .5)) * .5; s.r = .86 + d.r * .2 - (g.y - .5) * .12; return s;
}
/** Aluminium composite or zinc cladding: big sheets that are never perfectly flat. */
FrS fr_panel(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, vec2 size){
  vec2 p = uv / size; p.x += .5 * mod(floor(p.y), 2.) * step(.6, fr_h1(ivec2(8, 8), seed)); vec2 i = floor(p), f = p - i, e = min(f, 1. - f) * size; vec3 h = fr_h3(ivec2(i), seed); float m = min(e.x, e.y), joint = fr_line(m, .007, fw), show = fr_fade(fw, size.y); vec4 g = fr_g(uv + h.xy * 9., dx, dy, 2.3);
  FrS s; s.n = ((h.xy - .5) * .022 - (f - .5) * .02 + (g.yz - .5) * .012) * show; s.n -= sign(.5 - f) * step(e, vec2(.016)) * .4 * min(1., .012 / fw) * (1. - joint);
  s.c = vec3(1. + (h.z - .5) * .09 * show + (g.y - .5) * .1); s.c *= 1. - joint * .8; s.a = 1. - joint * .7; s.k = .5; s.r = .42 + (g.y - .5) * .2 + (g.z - .5) * .1; return s;
}
`;

export const TIMBER = /* glsl */ `
/** Lap siding: boards with a thick lower edge, butt joints, brushed paint over grain. lap = visible board height. */
FrS fr_siding(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, float lap){
  float V = uv.y / lap, row = floor(V), f = V - row, L = 3.7, U = uv.x / L + fr_h1(ivec2(int(row), 3), seed), i = floor(U), fu = U - i; vec3 h = fr_h3(ivec2(int(i), int(row)), seed); float show = fr_fade(fw, lap);
  FrD d = fr_d(3., uv.yx + h.xy * 5., dx.yx, dy.yx, 1.5, .55); float edge = f * lap, butt = fr_line(min(fu, 1. - fu) * L, .0016, fw), under = exp(-max(lap - edge, 0.) / .014) * min(1., .02 / fw), lip = 1. - smoothstep(0., .007, edge); vec4 g = fr_g(uv + h.xy, dx, dy, 3.1);
  FrS s; s.n = d.n.yx + vec2((h.x - .5) * .02, -.055 - lip * .75 * min(1., .008 / fw)) * show; s.k = d.k;
  float wear = smoothstep(.62, .9, g.w * .6 + g.z * .4) * smoothstep(.35, .7, g.y); s.c = mix(vec3(1.), d.c, .12) * (1. + (h.z - .5) * .07 * show); s.c = mix(s.c, vec3(.74, .69, .62) * d.c, wear * .16); s.c *= 1. - butt * .5 - under * .55; s.a = 1. - under * .6 - butt * .3; s.r = .62 + (g.z - .5) * .2 + wear * .25; return s;
}
/** Boards along v. paint 0 = bare or oiled wood, 1 = opaque paint. */
FrS fr_wood(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, float board, float paint){
  float U = uv.x / board, i = floor(U), f = U - i; vec3 h = fr_h3(ivec2(int(i), 2), seed); FrD d = fr_d(3., uv + vec2(h.x * 5., h.y * 7.), dx, dy, 1.1, .7); vec4 g = fr_g(uv + h.yz * 3., dx, dy, 1.9); float gap = board < 5. ? fr_line(min(f, 1. - f) * board, .0016, fw) : 0.;
  FrS s; s.n = d.n * mix(1., .45, paint); s.c = mix(d.c * (.9 + .24 * h.z), mix(vec3(1.), d.c, .22), paint) * (1. + (g.y - .5) * .14); s.c *= 1. - gap * .7; s.a = 1. - gap * .5; s.k = d.k; s.r = mix(.62 + d.r * .35, .5 + (g.z - .5) * .22, paint) + (g.y - .5) * .1; return s;
}
`;

export const ROOFS = /* glsl */ `
const float FR_TP = .235; const float FR_TE = .37;
/** Mission barrel tiles: height in metres at uv. Covers (convex) sit over pans (concave); every course overlaps the one below. */
float fr_tileH(vec2 uv, float seed, out ivec2 id, out float cover){
  float U = uv.x / FR_TP, c = floor(U), V = uv.y / FR_TE + (fr_h1(ivec2(int(c), 7), seed) - .5) * .22, r = floor(V), f = V - r; vec3 h = fr_h3(ivec2(int(c), int(r)), seed);
  float x = (U - c) * 2. - 1. + (h.x - .5) * .11 + (f - .5) * (h.y - .5) * .1, w = .68 - .07 * f, q = x / w, hc = q * q < 1. ? .066 * sqrt(1. - q * q) + .017 * (1. - f) + h.z * .007 : 0.;
  float U2 = U + .5, c2 = floor(U2), V2 = V + .33, r2 = floor(V2), f2 = V2 - r2, x2 = (U2 - c2) * 2. - 1., hp = .034 * x2 * x2 + .010 * (1. - f2);
  cover = step(hp, hc); id = cover > .5 ? ivec2(int(c), int(r)) : ivec2(int(c2) + 4096, int(r2)); return max(hc, hp);
}
/** Parallax: walks the view ray through the tiles. vt = view direction in tangent space. The top of the tiles lies on the surface. */
vec2 fr_tileMarch(vec2 uv, vec3 vt, float seed, int steps){
  const float H = .092; ivec2 id; float cv; float n = ceil(float(steps) * mix(1.7, .7, vt.z)), z = 1., lastGap = 0.; vec2 st = vt.xy / max(vt.z, .16) * H / n, p = uv;
  for (int i = 0; i < steps * 2; i++) { if (float(i) >= n) break; float gap = z - fr_tileH(p, seed, id, cv) / H; if (gap <= 0.) return mix(p + st, p, lastGap / max(lastGap - gap, 1e-4)); lastGap = gap; z -= 1. / n; p -= st; }
  return p;
}
FrS fr_tile(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, vec3 vt, vec3 lt, int steps, out float shade){
  float show = 1. - smoothstep(.045, .19, fw); shade = 1.; ivec2 id = ivec2(0); float cv = 1.; vec2 p = uv; FrS s; vec2 grad = vec2(0.); float h0 = .05;
  if (show > .01) {
    ivec2 i1; float c1;
    #ifdef FR_PARALLAX
    if (fw < .03) p = fr_tileMarch(uv, vt, seed, steps);
    #endif
    float e = max(.005, fw * .55); h0 = fr_tileH(p, seed, id, cv); grad = vec2(fr_tileH(p + vec2(e, 0.), seed, i1, c1) - fr_tileH(p - vec2(e, 0.), seed, i1, c1), fr_tileH(p + vec2(0., e), seed, i1, c1) - fr_tileH(p - vec2(0., e), seed, i1, c1)) / (2. * e);
    #ifdef FR_PARALLAX
    if (fw < .05 && lt.z > .02) { vec2 l = lt.xy / max(lt.z, .12); float occ = 0.; for (int i = 1; i <= 4; i++) { float t = float(i) * .02; occ = max(occ, (fr_tileH(p + l * t, seed, i1, c1) - h0 - t) / .012); } shade = 1. - clamp(occ, 0., 1.) * show; }
    #endif
  }
  vec3 h = fr_h3(id, seed), h2 = fr_h3(id + ivec2(977, 31), seed); FrD d = fr_d(1., p + h.xy * 3., dx, dy, .9, .8), rk = fr_d(0., p + h.yz * 3., dx, dy, 1.7, 0.); vec4 g = fr_g(uv, dx, dy, 7.7), g2 = fr_g(uv.yx, dx.yx, dy.yx, 1.3), g3 = fr_g(uv, dx, dy, 23.);
  s.n = -clamp(grad, -2.2, 2.2) * show + d.n * .6 * min(1., .02 / max(fw, .001));
  // fired clay: orange to brown, some over-burnt, some pale and sun-bleached
  vec3 t = mix(vec3(1.05, .98, .91), vec3(.90, .97, 1.03), h.x) * (.80 + .40 * h.y); t = mix(t, vec3(.54, .54, .58), step(.88, h.z) * .75); t = mix(t, vec3(1.32, 1.55, 1.7), step(h2.x, .13) * .55); t = mix(t, vec3(1.15, .84, .66), step(.85, h2.y) * .5);
  s.c = mix(vec3(1.), d.c * mix(vec3(1.), rk.c, .5), .8) * mix(vec3(.98, .98, .98), t, show); s.c *= mix(vec3(1.), vec3(1.10, 1.22, 1.32), smoothstep(.55, .85, g.y) * .55); // faded areas
  if (show < .99) { // too far for single tiles: their columns and courses stay as long as a pixel is narrower than they are, each measured in its own direction
    float col = (1. - show) * (1. - smoothstep(.05, .115, length(vec2(dx.x, dy.x)))), row = (1. - show) * (1. - smoothstep(.08, .18, length(vec2(dx.y, dy.y)))), a = 6.2832 * (uv.x / FR_TP - .5); s.c *= 1. + .17 * cos(a) * col + .08 * cos(6.2832 * uv.y / FR_TE) * row; s.n.x += .4 * sin(a) * col; }
  { const vec2 k = vec2(1., .13); vec4 st = fr_g(uv * k, dx * k, dy * k, 2.9); s.c *= 1. + (st.y - .5) * .30 * (1. - .5 * show); } // what rain washes down the slope
  { vec2 q = uv / vec2(1.88, 1.48); q.x += .5 * mod(floor(q.y), 2.); vec3 pa = fr_h3(ivec2(floor(q)) + 31, seed); float far = fr_fade(fw, 2.2); s.c *= 1. + ((pa.x - .5) * .15 * far + (g3.z - .5) * .26 + (g.w - .5) * .14); s.c = mix(s.c, s.c * vec3(.80, .84, .88), step(.86, pa.y) * .7 * far); } // relaid patches, seen from the air
  float pit = mix(.55, 1. - smoothstep(.004, .05, h0), show), dirt = clamp(pit * (.45 + 1.1 * (g2.z - .3)) + smoothstep(.55, .9, g3.y) * .3, 0., 1.); s.c *= mix(vec3(1.), vec3(.42, .41, .40), dirt * .72);
  float moss = smoothstep(.60, .86, g2.w * .55 + g.w * .45) * smoothstep(.42, .7, g3.z * .5 + g.y * .5); s.c = mix(s.c, vec3(.40, .82, .62) * (.7 + .6 * g2.z), moss * .4 * (.35 + .65 * pit)); float lichen = smoothstep(.80, .9, g2.z) * smoothstep(.5, .8, g.w); s.c = mix(s.c, vec3(1.5, 2.3, 2.6), lichen * .3);
  s.a = mix(.80, .38 + .62 * smoothstep(0., .058, h0), show); s.k = d.k; s.r = .80 + d.r * .2 + dirt * .12 - (h2.z - .5) * .12; return s;
}
/** Laminated asphalt shingles, courses along u. */
FrS fr_shingle(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){
  const float E = .143; float V = uv.y / E, row = floor(V), f = V - row, w = .24, U = uv.x / w + fr_h1(ivec2(int(row), 11), seed) * 9., i = floor(U); if (U < i + (fr_h1(ivec2(int(i), int(row)), seed) - .5) * .7) i -= 1.;
  float jl = i + (fr_h1(ivec2(int(i), int(row)), seed) - .5) * .7, jr = i + 1. + (fr_h1(ivec2(int(i) + 1, int(row)), seed) - .5) * .7; vec3 h = fr_h3(ivec2(int(i), int(row) + 300), seed);
  float show = fr_fade(fw, E * 1.3), thick = step(.5, h.z), up = exp(-max(1. - f, 0.) * E / .012) * min(1., .02 / fw), side = fr_line(max(min(U - jl, jr - U), 0.) * w, .0022, fw), lip = (1. - smoothstep(0., .008, f * E)) * min(1., .01 / fw);
  FrD d = fr_d(4., uv * 1.7 + h.xy * 5., dx * 1.7, dy * 1.7, 1.1, .9); vec4 g = fr_g(uv, dx, dy, 5.9), g3 = fr_g(uv, dx, dy, 19.); FrS s; s.n = d.n + vec2(0., -.03 - lip * .8) * show;
  s.c = mix(vec3(1.), d.c, .8) * mix(1., .74 + .5 * h.x, show) * mix(vec3(1.), mix(vec3(1.08, 1., .9), vec3(.93, 1., 1.08), h.y), show * .7); s.c *= 1. - (up * .5 + side * .4) * (.5 + .5 * thick); s.c *= 1. + (g.y - .5) * .3 + (g3.y - .5) * .25; s.c = mix(s.c, vec3(.62, .74, .5), smoothstep(.62, .9, g.w) * smoothstep(.5, .8, g3.y) * .4);
  s.a = 1. - up * .5 - side * .25; s.k = d.k; s.r = .93 + d.r * .1; return s;
}
/** Flat roofs, made to hold up from the air: membrane sheets with welded seams or ballast gravel, repairs of another age, dried puddles, drains and dirt. */
FrS fr_roofing(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){
  float kind = fr_h1(ivec2(6, 1), seed), a = fr_h1(ivec2(2, 6), seed) * 3.14159; mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a)); vec2 q = R * uv; FrD d = fr_d(4., uv, dx, dy, 1.9, kind < .4 ? 1.2 : .35); vec4 g = fr_g(uv, dx, dy, 9.1), g2 = fr_g(uv.yx, dx.yx, dy.yx, 2.9), g3 = fr_g(uv + 3., dx, dy, 41.); FrS s; s.n = d.n; s.k = d.k; s.a = 1. - (.5 - min(d.k, .5)) * .6;
  s.c = mix(vec3(1.), d.c, kind < .4 ? .85 : .25); s.r = .93;
  if (kind >= .4) { vec2 sh = q / vec2(1.95, 14.); sh.y += fr_h1(ivec2(int(floor(sh.x)), 40), seed); vec2 i = floor(sh), f = sh - i, e = min(f, 1. - f) * vec2(1.95, 14.); vec3 h = fr_h3(ivec2(i), seed); s.c *= 1. - fr_line(min(e.x, e.y), .022, fw) * .34; s.c *= 1. + (h.x - .5) * .13; s.r = .7 + (g2.z - .5) * .3 + (h.y - .5) * .1; }
  // repairs: rectangles of fresher or darker sheet
  vec2 pc = q / vec2(7.3, 5.1), pi = floor(pc), pf = (pc - pi - .5) * vec2(7.3, 5.1); vec3 ph = fr_h3(ivec2(pi) + 50, seed), pj = fr_h3(ivec2(pi) + 90, seed); vec2 pe = (.5 + pj.xy * 1.6) - abs(pf - (ph.xy - .5) * 2.); float patch_ = clamp(min(pe.x, pe.y) / fw + .5, 0., 1.) * step(.72, ph.z); s.c *= mix(vec3(1.), mix(vec3(.66, .66, .68), vec3(1.16), step(.5, pj.z)), patch_);
  float pond = smoothstep(.52, .60, g.y) - .75 * smoothstep(.60, .70, g.y), dirt = smoothstep(.42, .75, g3.y * .6 + g2.y * .4); s.c *= 1. - pond * .3; s.c *= mix(vec3(1.06), vec3(.70, .675, .63), dirt); s.c = mix(s.c, vec3(.50, .49, .42), smoothstep(.6, .95, g2.w * .5 + g.w * .5) * .45); return s;
}
`;

export const METALS = /* glsl */ `
FrS fr_metal(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, float brush){
  vec4 g = fr_g(uv + seed, dx, dy, 1.7), b = textureGrad(uFrG, uv / vec2(3.1, .11), dx / vec2(3.1, .11), dy / vec2(3.1, .11)); FrS s; s.n = (g.yz - .5) * .03; s.k = .5; s.a = 1.; float w = smoothstep(.6, .95, g.w * .6 + g.z * .4);
  s.c = vec3(1. + (g.y - .5) * .16 + (b.z - .5) * .12 * brush) * mix(vec3(1.), vec3(.72, .66, .6), w * .4); s.r = (g.y - .5) * .22 + (g.z - .5) * .1 + (b.z - .5) * .25 * brush + w * .2; return s;
}
FrS fr_fabric(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, float stripe){
  const float T = .0022; vec2 q = uv / T * 3.14159; float k = 1. - smoothstep(.3, 1., fw / T); vec4 g = fr_g(uv + seed, dx, dy, 1.9), g2 = fr_g(uv.yx, dx.yx, dy.yx, .7); FrS s; s.n = vec2(sin(q.x) * cos(q.y), cos(q.x) * sin(q.y)) * .35 * k + (g.yz - .5) * .16; s.k = .5; s.a = 1.; float w = .5 + .5 * sin(q.x) * sin(q.y);
  s.c = vec3(1. - .22 * w * k) * (1. + (g.y - .5) * .24); s.c = mix(s.c, vec3(1.6, 1.55, 1.45), smoothstep(.5, .9, g.y) * .16); if (stripe > .5) { float U = uv.x / .32, e = abs(fract(U) - .5) * .32; s.c = mix(s.c, vec3(3.4, 3.2, 2.8) * (1. + (g.y - .5) * .2), clamp((e - .08) / fw + .5, 0., 1.)); } s.c *= 1. - smoothstep(.65, .95, g2.w) * .16; s.r = .92; return s;
}
`;

export const FINISHES = /* glsl */ `
/** Sawn or carved stone, no joints: colour of the wall stone, a fine tooled surface. */
FrS fr_dressed(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, float bump){ vec2 o = vec2(seed * .37, seed * .13); FrD d = fr_d(0., uv + o, dx, dy, 2.3, 0.), f = fr_d(1., uv.yx + o, dx.yx, dy.yx, 1.1, bump); vec4 g = fr_g(uv + seed, dx, dy, 3.3), g2 = fr_g(uv.yx, dx.yx, dy.yx, .9); FrS s; s.n = f.n.yx; s.c = mix(vec3(1.), d.c, .55) * mix(vec3(1.), f.c, .4) * (1. + (g.y - .5) * .2) * mix(vec3(1.), vec3(1.04, .98, .90), g.z * .7); s.c *= 1. - (.5 - min(f.k, .5)) * .3; s.c = mix(s.c, vec3(.55, .54, .52), smoothstep(.66, .95, g2.w * .6 + g.w * .4) * .32); s.k = f.k; s.a = 1. - (.5 - min(f.k, .5)) * .4; s.r = .86 + f.r * .2; return s; }
FrS fr_marble(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){ FrD d = fr_d(5., uv + seed * .37, dx, dy, 1.7, .05); vec4 g = fr_g(uv, dx, dy, 2.1); FrS s; s.n = d.n * .1 + (g.yz - .5) * .004; s.c = d.c; s.k = .5; s.a = 1.; s.r = .22 + (g.z - .5) * .16; return s; }
FrS fr_terrazzo(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){
  vec2 q = uv / .021, i = floor(q); float a = 9., b = 9.; ivec2 w = ivec2(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = i + vec2(x, y); vec3 h = fr_h3(ivec2(c), seed); float d = length((c + h.xy - q) * vec2(1., .8 + .5 * h.z)) + h.z * .25; if (d < a) { b = a; a = d; w = ivec2(c); } else b = min(b, d); }
  vec3 h = fr_h3(w, seed + 5.); float k = fr_fade(fw, .03), chip = clamp((b - a - .16) * .021 / max(fw, .0006), 0., 1.) * k; vec3 t = h.x < .3 ? vec3(.45, .42, .40) : h.x < .6 ? vec3(1.3, 1.26, 1.2) : h.x < .8 ? vec3(1.02, .74, .55) : vec3(.72, .8, .74); vec4 g = fr_g(uv, dx, dy, 2.7); FrS s; s.c = mix(vec3(1.), t, chip) * (1. + (g.y - .5) * .1); s.n = vec2(0.); s.a = 1.; s.k = .5; s.r = .26 + (g.z - .5) * .2; return s; }
/** Glass and gold-leaf tesserae: each one catches the light at its own angle. */
FrS fr_mosaic(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, float size){
  vec2 q = uv / size; q.x += (fr_h1(ivec2(int(floor(q.y)), 1), seed) - .5) * .7; vec2 i = floor(q), f = q - i, e = min(f, 1. - f) * size; vec3 h = fr_h3(ivec2(i), seed), h2 = fr_h3(ivec2(i) + 71, seed); float joint = fr_line(min(e.x, e.y), size * .07, fw), k = fr_fade(fw, size * 2.); FrS s; s.n = (h.xy - .5) * .34 * mix(.25, 1., k) * (1. - joint); s.c = mix(vec3(1.), (.62 + .8 * h.z) * mix(vec3(1.1, .96, .7), vec3(.95, 1.02, 1.25), h2.x), k); s.c = mix(s.c, vec3(.3, .28, .26), joint * .8); s.a = 1. - joint * .4; s.k = .5; s.r = mix(.34, .2 + .22 * h2.y, k) + joint * .5; return s; }
/** Slabs or brick pavers laid flat. */
FrS fr_paver(vec2 uv, vec2 dx, vec2 dy, float fw, float seed, vec2 size, float bond, float layer){
  vec2 q = uv / size; q.x += bond * mod(floor(q.y), 2.); vec2 i = floor(q), f = q - i, e = min(f, 1. - f) * size, sg = sign(.5 - f); vec3 h = fr_h3(ivec2(i), seed); FrD d = fr_d(layer, uv + h.xy * 5., dx, dy, 1.2, .7); vec4 g = fr_g(uv, dx, dy, 3.7); float m = min(e.x, e.y), joint = fr_line(m, .004, fw), show = fr_fade(fw, size.y), soft = min(1., .01 / fw); FrS s; s.n = d.n - sg * exp(-max(e - .004, 0.) / .005) * .6 * soft * (1. - joint) + (h.yz - .5) * .03 * show;
  s.c = mix(vec3(1.), d.c, .85) * mix(vec3(1.), (.8 + .4 * h.x) * mix(vec3(1.05, .98, .93), vec3(.95, 1.02, 1.06), h.y), show) * (1. + (g.y - .5) * .24); s.c = mix(s.c, vec3(.5, .47, .42), joint * .75); s.a = 1. - .4 * joint; s.k = d.k; s.r = .86 + d.r * .15; return s; }
/** Verdigris: streaked, darker where water runs. */
FrS fr_patina(vec2 uv, vec2 dx, vec2 dy, float fw, float seed){ vec4 g = fr_g(uv + seed, dx, dy, 1.9), st = textureGrad(uFrG, uv * vec2(.6, .13), dx * vec2(.6, .13), dy * vec2(.6, .13)), g2 = fr_g(uv.yx, dx.yx, dy.yx, .6); FrS s; s.n = (g2.zy - .5) * .12; float old = smoothstep(.35, .75, g.w * .5 + g2.z * .5); s.c = mix(vec3(.42, .36, .26), vec3(1.08, 1.04, 1.), .35 + .65 * old) * (1. + (g.y - .5) * .3); s.c *= 1. - st.x * .35; s.a = 1.; s.k = .5; s.r = .1 * (g.y - .5) + (old - .5) * .2; return s; }
`;

/** Ageing that every outside wall gets: large blotches, rain streaks from the eaves, dirt and splashes above the ground, contact shadow. */
export const WEATHER = /* glsl */ `
/** h = height above the ground, below = distance under an eave, coping or sill (large when unknown), w = strength. */
void fr_weather(inout FrS s, vec2 uv, vec2 dx, vec2 dy, vec3 wn, float h, float below, float w, float seed){
  vec2 o = fr_h3(ivec2(5, 5), seed).xy * 13.; vec4 a = fr_g(uv + o, dx, dy, 8.3), b = fr_g(uv.yx * vec2(1., .8) + o, dx.yx, dy.yx, 29.), c = fr_g(uv + o.yx, dx, dy, 1.7); float up = clamp(1. - abs(wn.y) * 1.4, 0., 1.);
  s.c *= 1. + ((a.y - .5) * .10 + (b.y - .5) * .15) * w; s.c *= mix(vec3(1.), mix(vec3(1.03, 1., .95), vec3(.96, 1., 1.03), b.z), w * .8);
  float run = textureGrad(uFrG, vec2(uv.x / 3.7 + o.x, clamp(below / 2.6, .015, .985)), dx * vec2(.27, 0.) + vec2(0., .002), dy * vec2(.27, 0.) + vec2(0., .002)).x * step(below, 2.55) * smoothstep(.2, .65, a.y * .6 + c.w * .4) * up; s.c *= mix(vec3(1.), vec3(.60, .585, .56), run * w * .75);
  if (h < 3.5) { float e = h + (c.y - .5) * .5 * smoothstep(.0, .6, h), splash = exp(-max(e, 0.) / .34), rise = exp(-max(h, 0.) / 1.1) * smoothstep(.35, .75, c.z * .5 + a.w * .5); s.c *= mix(vec3(1.), vec3(.56, .50, .43), clamp(splash * .62 + rise * .34, 0., .85) * w * up); s.c = mix(s.c, vec3(.45, .52, .33), smoothstep(.55, .85, c.w) * exp(-max(h, 0.) / .22) * .45 * w * up * (.5 - .5 * wn.z)); s.a *= 1. - .5 * exp(-max(h, 0.) / .16) * up; s.r = min(1., s.r + splash * .1); }
  s.a *= 1. - .42 * exp(-below / .35) * up;
}
/** Rain: darker and shinier, most on surfaces that face the sky. */
void fr_rain(inout vec3 c, inout float r, inout vec2 n, vec3 wn, float porous){ if (uWet > 0.) { float e = uWet * clamp(.45 + wn.y * .8, 0., 1.); c *= mix(1., .58, e * porous); r = mix(r, max(.12, r * .35), e * (.35 + .65 * max(wn.y, 0.))); n *= 1. - .4 * e; } }
`;
