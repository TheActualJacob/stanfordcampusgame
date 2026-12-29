/**
 * Windows with rooms behind them. The view ray is followed into a box as wide as the bay and as high as the storey; its walls, floor and
 * ceiling come from one of 16 path-traced pictures (tools/assets/buildings/rooms.html) and one flat layer of furniture or people stands in the room.
 * In front of that hang curtains or blinds. By day the room is lit through its own window (sun patches on the floor), at night by its lamps.
 */
/** What a pane mirrors: sky, a line of trees, the ground. h is the height above ground. */
export const SKYLINE = /* glsl */ `vec3 fr_skyline(vec3 wp, vec3 r, float h){ float l = max(length(r.xz), .05); vec2 d = r.xz / l; vec2 q = wp.xz + d * 45.; float y = h + r.y / l * 45.; vec4 a = textureLod(uFrG, q / 83., 4.), b = textureLod(uFrG, q.yx / 23. + y * .003, 3.5); float top = 3. + a.y * 9. + (b.z - .5) * 2.2 + (a.w - .5) * 2., m = smoothstep(-2.6, 2.2, y - top); vec3 t = mix(vec3(.10, .12, .07), vec3(.27, .25, .21), smoothstep(.4, .65, a.z)) * (.8 + .4 * b.y); return mix(mix(t * mix(1., .75, smoothstep(2., -1., y)), vec3(.78, .76, .7), smoothstep(.5, -1.6, y + (b.z - .5) * 1.2)), vec3(1.), m); } // below the trees: ground in daylight, as bright as the sky probe has it`;
export const ROOMS = /* glsl */ `
uniform sampler2D uFrRm; uniform sampler2D uFrSp;
/** Pictures and furniture per room class (types.ts Room): home, dorm, office, academic, shop, medical, hall, parking. */
const int FR_RM[32] = int[32](7, 8, 9, 10,  6, 6, 8, 6,  0, 1, 1, 2,  3, 0, 5, 4,  12, 13, 14, 12,  15, 0, 5, 15,  11, 4, 11, 11,  2, 2, 2, 2);
const int FR_SP[32] = int[32](14, 6, 4, 13,  0, 1, 4, 0,  0, 1, 3, 5,  1, 5, 12, 0,  8, 9, 10, 9,  4, 0, 2, 4,  4, 4, 12, 4,  0, 0, 0, 0);
const float FR_SZ[16] = float[16](1.5, 1.5, 1.6, 1.8, 1.2, 2., 1.8, 1.8, .8, 1.1, 1.3, 1.9, 1.3, 1., 1.6, 1.5);
vec4 fr_pic(sampler2D t, int i, vec2 uv, float lod){ float e = .5 * exp2(lod) / 512.; return textureLod(t, (vec2(float(i & 3), float(3 - (i >> 2))) + clamp(uv, e, 1. - e)) * .25, lod); }
/** Night lights. rnd = 0..255 per window, the same number at every level of detail (facade.ts windowRandom). */
float fr_lit(float rnd, float kind){ float share = kind > 2.5 && kind < 3.5 ? .85 : kind > 4.5 && kind < 5.5 ? 1. : .38; return rnd / 255. < share * uNight ? 1. : 0.; }
vec3 fr_glow(float rnd, float kind, int cls){ float cool = kind > 2.5 && kind < 3.5 ? .25 : cls < 2 ? .12 : .5; vec3 c = fract(rnd * .618) < cool ? vec3(.80, .91, 1.) : mix(vec3(1., .66, .34), vec3(1., .82, .58), fract(rnd * .377)); return c * (.6 + .6 * fract(rnd * .137)); }
struct FrR { vec3 c; /** share of the direct light */ float sun; vec3 e; };
/** p = metres in the cell, cell = bay and storey height, w = opening width, sill, head; vt and lt = view and sun direction along the wall, up, outwards. */
FrR fr_room(vec2 p, vec2 cell, vec3 w, ivec2 at, float rnd, float kind, int cls, float h8, vec3 vt, vec3 lt, float fw){
  FrR o; o.sun = 0.; o.e = vec3(0.); ivec2 k = at * ivec2(7, 13) + ivec2(int(rnd) * 31, int(h8)); vec3 h = fr_h3(k, 11.), h2 = fr_h3(k, 12.), h3 = fr_h3(k, 13.); bool shop = kind > 2.5 && kind < 3.5, deck = kind > 4.5 && kind < 5.5; float lit = fr_lit(rnd, kind); vec3 lamp = fr_glow(rnd, kind, cls);
  vec3 dim = vec3(cell.x, cell.y - .22, deck ? 9. : shop ? 6.5 : mix(4., 6., h.x)), ro = vec3(p.x, clamp(p.y, .02, dim.y - .02), 0.) / dim, rd = vec3(-vt.xy, max(vt.z, .03)) / dim; rd += vec3(1e-6) * (step(0., rd) * 2. - 1.);
  vec3 t3 = (step(0., rd) - ro) / rd; float t = min(min(t3.x, t3.y), t3.z); vec3 q = ro + rd * t; vec3 c; float z = q.z, lod = clamp(log2(fw / cell.x * 512. / (1. + z)), 0., 6.);
  if (deck) { // parking: concrete, ceiling lights, a row of noses
    c = vec3(.17) * (t == t3.y && rd.y < 0. ? .6 : 1.) * (1. - .55 * z); float strip = t == t3.y && rd.y > 0. ? step(abs(abs(q.x - .5) - .25), .012) * step(fract(q.z * 3.), .6) : 0.; o.e = (c * .5 + strip * 1.6) * vec3(1., .93, .8) * lit * .8;
    float ts = 1.3 / dim.z / rd.z; vec2 s = (ro.xy + rd.xy * ts) * dim.xy; float ci = floor(s.x / 2.8), sx = abs(s.x - (ci + .5) * 2.8); vec3 hc = fr_h3(ivec2(int(ci), int(rnd)) + k, 15.); if (hc.x < .72 && ts < t) { float body = step(sx, .9) * step(s.y, .86) * step(.2, s.y), cab = step(sx, .88 - (s.y - .86) * .45) * step(s.y, 1.42) * step(.86, s.y); vec3 paint = hc.y < .5 ? vec3(.5) * hc.z + .04 : mix(vec3(.25, .04, .03), vec3(.05, .1, .2), hc.z); float amb = lit * .35; if (cab > .5) { c = vec3(.03); o.e = c; } if (body > .5) { c = paint * .6; o.e = c * amb; float lampy = step(abs(s.y - .62), .06) * step(abs(sx - .68), .16); c = mix(c, vec3(.5), lampy); } }
    o.c = c * .55; return o;
  }
  bool flip = h.z > .5; vec2 u = (q.xy - .5) / (1. + z) + .5; if (flip) u.x = 1. - u.x; c = fr_pic(uFrRm, FR_RM[cls * 4 + int(h.y * 3.999)], u, lod).rgb; c *= mix(vec3(1.08, 1., .9), vec3(.94, 1., 1.05), h3.x);
  int sp = FR_SP[cls * 4 + int(h2.x * 3.999)]; float sz = FR_SZ[sp] / dim.z, ts = sz / rd.z; vec2 su = ro.xy + rd.xy * ts; if (ts < t && h2.y < .78 && su.x > 0. && su.x < 1. && su.y > 0. && su.y < 1.) { if (flip) su.x = 1. - su.x; vec4 s = fr_pic(uFrSp, sp, su, clamp(lod - .5, 0., 6.)); c = c * (1. - s.a) + s.rgb; z = mix(z, sz, s.a); q = mix(q, ro + rd * ts, s.a); }
  // sun through this window, on whatever the ray hit
  if (lt.z > .02) { vec2 b = q.xy * dim.xy + lt.xy * (z * dim.z / lt.z); float e = .03 + z * .12; o.sun = smoothstep(-e, e, w.x * .5 - abs(b.x - cell.x * .5)) * smoothstep(-e, e, min(b.y - w.y, w.z - b.y)); }
  float day = .50 * (.22 + .78 * exp(-z * dim.z * .33)); o.e = c * c * lamp * 5.5 * lit + c * lamp * .9 * lit;
  if (lit > .5 && cls == 0 && h3.z > .88) { float f = .6 + .4 * sin(uTime * 3.1 + rnd) * sin(uTime * 7.7 + rnd * 3.); o.e = c * vec3(.30, .48, 1.) * f * 1.3; } // television
  o.c = c * day; o.sun *= .75 / day;
  // curtains and blinds a hand's width behind the glass
  if (!shop && cls != 6 && kind != 4.) {
    vec2 b = p - vt.xy / max(vt.z, .2) * .07; float wx = (b.x - cell.x * .5) / (w.x * .5), wy = (b.y - w.y) / (w.z - w.y), cover = 0., thin = .4; vec3 bc = vec3(.5);
    if (cls < 2 && h3.y < .62) { float open = mix(.25, 1.05, sqrt(h2.z)), wave = wx * w.x * 34. + sin(wy * 4. + h.x * 6.) * .5, fold = sin(wave) * fr_fade(fw, .16); cover = smoothstep(-.02, .02, abs(wx) + fold * .012 - open); bc = (h.x < .6 ? vec3(.60, .56, .48) : h.x < .75 ? vec3(.34, .37, .40) : h.x < .9 ? vec3(.42, .28, .22) : vec3(.24, .32, .27)) * (.74 + .26 * fold); if (h.x < .3) { cover = max(cover, .5); thin = .9; } }
    else if (h3.y < (cls < 2 ? .85 : .72)) { float down = h2.z < .22 ? 1. : h2.z * h2.z * 1.05, f = fract(b.y / .034), k = fr_fade(fw, .03), slat = mix(.80, .60 + .5 * f, k), gap = mix(.9, smoothstep(.04, .12, f), k); bool roller = h.x < .35; cover = clamp((wy - (1. - down)) * (w.z - w.y) / max(fw, .004) + .5, 0., 1.) * (roller ? 1. : gap); bc = (h.x < .8 ? vec3(.62, .60, .55) : vec3(.42, .37, .31)) * (roller ? 1. : slat); thin = roller ? .55 : .3; if (abs(wy - (1. - down)) * (w.z - w.y) < .014) bc *= .7; }
    o.e = mix(o.e, bc * lamp * lit * thin * 1.1, cover); o.c = mix(o.c, bc * .62, cover); o.sun = mix(o.sun, 1.05, cover);
  }
  return o;
}
/** What a pane mirrors besides the sky: a band of trees and houses about 45 m away. r = reflected ray, world space. Multiplies the reflection. */
${SKYLINE}
/** Panes are never quite flat or parallel: tilt per pane plus slow waves. */
vec2 fr_pane(vec2 uv, ivec2 id, float h8, float amount){ vec3 h = fr_h3(id, h8 + 40.); vec4 g = textureLod(uFrG, uv / 2.3 + h.xy, 3.); return ((h.xy - .5) * .022 + (g.yz - .5) * .035) * amount; }
`;
