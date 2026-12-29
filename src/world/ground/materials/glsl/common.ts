import { WORLD } from '../../../../core/mapdata';
import { CAMPUS_AXIS, SLOTS } from '../slots';
import { WAYS_CELL, WAYS_RES } from '../fields';

const f = (v: number) => v.toFixed(4), N = SLOTS.length;
/** `#define S_dry 0` and so on, plus the per-slot numbers. */
const SLOT_GLSL = SLOTS.map((s, i) => `#define S_${s.id} ${i}`).join('\n') + `
const vec4 gSlotA[${N}] = vec4[${N}](${SLOTS.map(s => `vec4(${s.tint.map(f).join(',')},${f(1 / s.tile)})`).join(',')});
const vec3 gSlotB[${N}] = vec3[${N}](${SLOTS.map(s => `vec3(${f(s.bump)},${f(s.rough)},${f(s.polish)})`).join(',')});`;

/** Tones shared by the ground and the grass standing on it, so that blades never differ from what is under them. */
export const TONE_GLSL = /* glsl */`
${SLOT_GLSL}
#define G_LUM vec3(.2126, .7152, .0722)
const vec2 G_X0 = vec2(${f(WORLD.x0)}, ${f(WORLD.z0)}); const float G_SIZE = ${f(WORLD.size)};
/** Where to read the noise with 9 m features (37 m tile) and the one with 1.5 m features (6 m tile, b = value of the first). Both are bent, so that one read is enough and the tile never lines up with itself. */
vec2 gUvB(vec2 p) { return (p + vec2(sin(p.y * .037 + 1.3) + sin(p.x * .021 + p.y * .013), sin(p.x * .041 + 4.1) + sin(p.y * .023 - p.x * .011)) * 5.) / 37.; }
vec2 gUvC(vec2 p, vec4 b) { return mat2(.8, .6, -.6, .8) * (p + (b.rg - .5) * 2.4 + sin(p.yx * .31 + vec2(.7, 2.9)) * .45) / 6.1; }
// n: broad noise (43 m features), m: medium (9 m). mac: local ground colour from the aerial photo.
vec3 gDryTone(vec3 mac, vec4 n, vec4 m) { vec3 t = gSlotA[S_dry].rgb; vec3 c = mix(t, clamp(mac * vec3(1.18, 1.08, .92), t * .55, t * 1.5), .5); c *= mix(vec3(.76, .79, .84), vec3(1.2, 1.17, 1.06), n.r * .55 + m.g * .45); return mix(c, c * vec3(.8, .97, .72), smoothstep(.6, .95, n.b * .4 + m.r * .6) * .6); } // the last term: hollows that stay green longer
vec3 gLawnTone(vec3 mac, vec4 n, vec4 m, vec3 tint) {
  vec3 t = gSlotA[S_lawn].rgb; float l = clamp(dot(mac, G_LUM) / .17, .8, 1.25); vec3 c = t * mix(1., l, .5) * mix(vec3(.86, .9, .9), vec3(1.16, 1.1, 1.05), n.g * .5 + m.r * .5);
  c = mix(c, c * vec3(1.75, 1.28, 1.35), smoothstep(.62, 1., m.g * .7 + n.r * .35) * .55); // thirsty patches
  return c * mix(vec3(1.), tint * 1.2, .5);
}`;

export const COMMON_GLSL = /* glsl */`
uniform mediump sampler2DArray gAlbedo; uniform mediump sampler2DArray gDetail; uniform sampler2D gNoise; uniform sampler2D gCover;
uniform vec4 gCoverRect; uniform float uWet; uniform float uTime; uniform float gRain;
varying vec3 vG; varying vec3 vGN; varying vec2 vGUv; varying float vGUp; varying vec4 vGA; // rgb: noise with 43 m features, a: picks the texture copy
${TONE_GLSL}
vec2 gDx, gDy; float gFoot, gDist, gSharp, gFine; // filled by gBegin
float gHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 gTurn(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x + s * p.y, c * p.y - s * p.x); }
/** Direction of the paving grid: the campus lies 15 degrees off the compass, the streets of the town 38, those round California Avenue 33. */
float gAxis(vec2 p) { return p.x - p.y < 1900. ? ${f(CAMPUS_AXIS)} : p.x > 1600. ? .576 : .663; }
vec3 gLin(vec3 c) { return c * (c * (c * .305306011 + .682171111) + .012522878); }
/** Noise with an explicit level, safe where p jumps between neighbouring pixels. */
vec4 gNz(vec2 p, float scale) { return textureLod(gNoise, p / scale, max(0., log2(gFoot * 256. / scale))); }

struct GMat { vec3 c; vec2 n; float h; float r; };
/** Colour and, close to the camera, normal and height of one copy. Further out the brightness stands in for the height. */
void gRead(vec3 q, vec2 dx, vec2 dy, out vec3 c, out vec3 d) {
  c = textureGrad(gAlbedo, q, dx, dy).rgb; float h = clamp(.5 + (dot(c, vec3(.3333)) - .22) * 1.5, 0., 1.); d = vec3(.5, .5, h);
  if (gFine > .01) d = mix(d, textureGrad(gDetail, q, dx, dy).rgb, gFine);
}
GMat gMade(int s, vec3 c, vec3 d) { vec3 B = gSlotB[s]; GMat m; m.c = c / .22 * gSlotA[s].rgb; m.n = vec2(d.r * 2. - 1., 1. - d.g * 2.) * B.x; m.h = d.b; m.r = B.y - (d.b - .5) * 2. * B.z; return m; }
/** Patterned slots (bricks, slabs): one straight sample. */
GMat gTexPlain(int s, vec2 p, vec2 dx, vec2 dy) { float k = gSlotA[s].w; vec3 c, d; gRead(vec3(p * k, float(s)), dx * k, dy * k, c, d); return gMade(s, c, d); }
/** One texture slot at p (metres). Shifted copies follow each other across the ground, so the tile does not show; only where one gives way to the next are both read. */
GMat gTexNear(int s, vec2 p, vec2 dx, vec2 dy) {
  #if G_TAPS > 1
    float a = gSlotA[s].w, L = float(s), k = vGA.a * 9. + L * 2.63, i = floor(k), t = smoothstep(.34, .66, k - i); vec2 u = p * a; vec3 c, d, c1, d1; dx *= a; dy *= a;
    gRead(vec3(u + sin(vec2(3., 7.) * (t < .5 ? i : i + 1.)), L), dx, dy, c, d); if (t > .02 && t < .98) { gRead(vec3(u + sin(vec2(3., 7.) * (t < .5 ? i + 1. : i)), L), dx, dy, c1, d1); float w = t < .5 ? t : 1. - t; c = mix(c, c1, w); d = mix(d, d1, w); } return gMade(s, c, d);
  #else
    return gTexPlain(s, p, dx, dy);
  #endif
}
/** The same, giving way to its mean colour with distance: repeats that no one sees at one's feet draw a pattern on a hillside. The broad noise goes on. */
GMat gTex(int s, vec2 p, vec2 dx, vec2 dy) { GMat m = gTexNear(s, p, dx, dy); float k = .85 * smoothstep(55., 190., gDist); m.c = mix(m.c, gSlotA[s].rgb, k); m.n *= 1. - k; return m; }
/** Height-weighted sum: the higher grain wins at a border. */
void gAdd(inout GMat a, inout float sum, GMat b, float w) { w *= exp((b.h - .5) * 5.); a.c += b.c * w; a.n += b.n * w; a.h += b.h * w; a.r += b.r * w; sum += w; }

/** 0 on a road that runs below another surface. The maps that follow the camera are drawn from above and know only the upper one, and no rain gets there. */
float gLid = 1.; // 0 under a lid, from the vertex colour (index.ts)
float gOpen() { return smoothstep(-3., -2., vGUp) * gLid; }
/** R lawn, G open terrain, B raise, A wall closeness. Outside the window: zero. */
/** How far the cover map can be trusted at p: 1 inside, 0 past its border about 100 m from the camera. gCoverAt gives zeros out there, which means "not known", not "no grass". */
float gCoverIn(vec2 p) { vec2 u = (p - gCoverRect.xy) * gCoverRect.z; vec2 e = min(u, 1. - u); return smoothstep(.0, .06, min(e.x, e.y)) * gCoverRect.w * gOpen(); }
vec4 gCoverAt(vec2 p, float lod) { vec2 u = (p - gCoverRect.xy) * gCoverRect.z; float in_ = gCoverIn(p); return in_ <= 0. ? vec4(0.) : textureLod(gCover, u, max(lod, log2(max(gFoot * 5., 1e-3)))) * in_; }

/** Standing water: a noise threshold, so the share of ground covered follows the wetness. low 0..1 where it gathers, below 0 where it seeps away. */
float gPuddle(vec2 p, float low) { if (uWet < .05 || vGN.y < .985 || vGUp > .6) return 0.; float n = gNz(p + 11., 29.).r * .7 + gNz(p, 7.7).b * .3, level = uWet * .3 + low * .22 * uWet; return smoothstep(level + .02, level - .09, n) * smoothstep(.15, .6, uWet); } // a damp rim, not a cut edge
vec2 gRipple(vec2 p) {
  vec2 r = vec2(0.); float fade = smoothstep(.024, .007, gFoot); if (gRain < .02 || fade <= 0.) return r; // rings are 3 cm wide: gone before they turn into dots
  for (int k = 0; k < 2; k ++) { vec2 q = p * (k == 0 ? 3.1 : 4.7) + float(k) * 7.3, c = floor(q), o = fract(q) - .5; float h = gHash(c + float(k) * 31.), t = fract(uTime * 1.4 + h), e; o -= (vec2(gHash(c + 3.1), gHash(c + 9.7)) - .5) * .5; float l = length(o); e = l - t * .42; r += o / max(l, 1e-3) * sin(clamp(e * 34., -3.14, 3.14)) * step(abs(e), .092) * (1. - t); }
  return r * gRain * fade * .35;
}
/** Dark, glossy when wet; mirrors where it stands. */
void gWetten(inout GMat m, inout float spec, vec2 p, float porous, float low) {
  if (uWet < .01) return; float open = gOpen(), pud = gPuddle(p, low) * open, w = uWet * smoothstep(-.2, .3, vGN.y) * open; m.c *= mix(1., mix(.72, .5, porous), w); m.r = mix(m.r, mix(mix(.42, .3, m.h), .74, clamp(-low * 1.2, 0., 1.)), w * .85); // soil and grass drink the water and stay dull m.n *= 1. - .35 * w;
  m.c *= 1. - .35 * pud; m.r = mix(m.r, mix(.05, .34, smoothstep(12., 80., gDist)), pud); m.n = mix(m.n, gRipple(p), pud);
}
void gBegin() { gDx = dFdx(vG.xz); gDy = dFdy(vG.xz); gFoot = max(length(gDx), length(gDy)); gDist = distance(vG, cameraPosition);
  gFine = smoothstep(float(G_FINE), float(G_FINE) * .6, gDist); gSharp = exp2(uEnv[12].z); gDx *= gSharp; gDy *= gSharp; } // env's texture LOD bias for upscaling; gFoot stays the true pixel size
`;

/** Road, path or pitch under a point. s along, d across, both exact because the 0.5 m texel is refined with its heading. */
export const WAYS_GLSL = /* glsl */`
uniform highp sampler2D gWays; uniform vec4 gWaysRect; uniform sampler2D gMarks;
struct GWay { float s; float d; float half_; float str; int type; float lanes; vec2 dir; float id; };
GWay gWayAt(vec2 p) {
  GWay w; w.s = 0.; w.d = 0.; w.half_ = 1.; w.str = 0.; w.type = 0; w.lanes = 1.; w.dir = vec2(1., 0.); w.id = 0.;
  vec2 u = (p - gWaysRect.xy) * gWaysRect.z; if (gWaysRect.w < .5 || vGUp > .7 || vGUp < -3. || any(lessThan(u, vec2(.002))) || any(greaterThan(u, vec2(.998)))) return w;
  ivec2 t = ivec2(u * ${WAYS_RES}.); vec4 v = texelFetch(gWays, t, 0); if (v.w < 1.) return w; vec2 q = p - ((vec2(t) + .5) * ${WAYS_CELL} + gWaysRect.xy);
  w.dir = vec2(cos(v.z), sin(v.z)); w.s = v.x + dot(q, w.dir); w.d = v.y + dot(q, vec2(-w.dir.y, w.dir.x)); float k = floor(v.w); w.type = int(k / 4096.); k -= float(w.type) * 4096.; w.lanes = max(1., floor(k / 512.)); w.half_ = max(.4, mod(k, 512.) * .05); w.str = min(1., fract(v.w) / .9) * gOpen(); w.id = floor(v.x / 2048.); return w;
}
/** Rotates a world vector into (along, across). */
vec2 gAlong(GWay w, vec2 v) { return vec2(dot(v, w.dir), dot(v, vec2(-w.dir.y, w.dir.x))); }
/** Anti-aliased line of half width r at distance x. */
float gLine(float x, float r) { float f = max(gFoot, .004); return smoothstep(r + f, r - min(r, f) * .5, abs(x)) * min(1., r * 2.2 / f); }
float gJoint(float x, float every, float r) { return gLine((fract(x / every + .5) - .5) * every, r); }
/** Soil washed and trodden over the edge of a path: solid against the planting, then grains and crumbs. Mixes it into m. */
void gSpill(inout GMat m, vec2 p, float n, float most, vec4 c) {
  float x = c.r + c.g, fade = smoothstep(90., 45., gDist); if (x < .015 || fade < .01) return; GMat b = gTex(S_dirt, p, gDx, gDy); float fine = gNz(p, .37).b, t = x * 1.55 + (n - .5) * .7 + (fine - .5) * .55 + (b.h - .5) * .6 - .5, w = mix(smoothstep(.0, .16, t), smoothstep(-.25, .5, t), smoothstep(.006, .03, gFoot)) * fade * most;
  m.c = mix(m.c, b.c * mix(.66, .95, fine), w); m.r = mix(m.r, b.r, w); m.n = mix(m.n, b.n, w); m.c *= 1. - .22 * fade * smoothstep(.0, .4, x + (n - .5) * .3) * (1. - w);
}
`;
export const AXIS = f(CAMPUS_AXIS);
