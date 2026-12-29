/**
 * Materials of the generic buildings. Six programs: near walls, near glass, near parts (doors, metal, cloth), roofs, mid facade, far.
 * Near walls and the mid facade run the same wall function on the same attributes, and near glass and mid windows the same room function, so levels agree.
 *
 *   uv     metres. Walls: s along the wall, height above sea level. Roofs: u along the eave, v up the slope from the eave. Flat roofs and paving: world x, z.
 *   color  tint per building part (linear bytes), alpha = room class (types.ts Room). Far level: alpha = share of the wall that is glass.
 *   aId    0..255 raw. Glass [window random, window kind (types.ts Win), building hash, slot] · walls near [-, side, hash, slot] · mid [kind | band << 4, side, hash, slot]
 *          Door slot: x = 1 garage door. Tile slot: x = 1 open tile ends at the eave, 2 ridge caps.
 *   aGrid  bay width, floor height (1/4096 m), bays, floors    aWin  0..1: width / bay, sill / floor, head / floor, flags (facade.ts winFlags)
 *   aOrg   s and y of the first bay and floor, height of the eave    aTrim  frame colour (linear), reveal depth / 0.6 m
 */
import * as THREE from 'three';
import type { Game } from '../../core/types';
import { applySurface, type Surface } from '../../materials/patch';
import { FINISHES, MASONRY, METALS, ROOFS, TIMBER } from '../../materials/glsl';
import { ROOMS } from '../../materials/rooms';
import { PORCH_ON } from './porchlights';
import { SIGN } from './signs';
import { SLOTS } from './types';

export interface BuildingMaterials { near: THREE.Material[]; /** Mid walls with shader windows. */ facade: THREE.Material; /** Mid roofs. */ roof: THREE.Material; far: THREE.Material; dispose(): void }
/** Looks that are cheap to tune. */
export const LOOK = { /** Dirt and streaks on walls, 0..1.5. */ weather: 1, /** Reflectance of glass at normal incidence: homes, everything else. */ glass: [.07, .13] as const, /** Interiors by night. */ lamps: 1 };

const PARS = /* glsl */ `flat varying vec4 vId; flat varying vec4 vGrid; flat varying vec4 vWin; flat varying vec3 vOrg; flat varying vec4 vTrim; flat varying float vRoom;`;
const vertex = (cells: boolean) => ({ vertexPars: `attribute vec4 aId; ${cells ? 'attribute vec4 aGrid; attribute vec4 aWin; attribute vec3 aOrg; attribute vec4 aTrim;' : ''}\n${PARS}`, vertexMain: `vId = aId; vRoom = floor(color.a * 255. + .5); ${cells ? 'vGrid = vec4(aGrid.xy / 4096., aGrid.zw); vWin = aWin; vOrg = aOrg; vTrim = aTrim;' : 'vGrid = vec4(1., 1., 0., 0.); vWin = vec4(0.); vOrg = vec3(0., 0., 1e4); vTrim = vec4(0.);'}` });

const WALLS = /* glsl */ `
/** One wall surface by slot (types.ts S). */
FrS fr_wall(int slot, vec2 uv, vec2 dx, vec2 dy, float fw, float seed){
  if (slot == 1) return fr_ashlar(uv, dx, dy, fw, seed, vec2(.62, .31), .8); if (slot == 2) return fr_brick(uv, dx, dy, fw, seed, vec2(.2125, .0765)); if (slot == 3) return fr_siding(uv, dx, dy, fw, seed, .165);
  if (slot == 4) return fr_concrete(uv, dx, dy, fw, seed, vec2(2.7, 1.35)); if (slot == 5) return fr_panel(uv, dx, dy, fw, seed, vec2(1.5, .9)); if (slot == 0) return fr_stucco(uv, dx, dy, fw, seed, .85);
  FrS s = fr_wood(uv, dx, dy, fw, seed, 9., 1.); s.r = .62 + (s.r - .5) * .5; return s;
}
/** Metres below the nearest edge that sheds water: the eave or a window sill of the storey above. */
float fr_below(vec2 uv){ float d = max(vOrg.z - uv.y, 0.); if (vGrid.w > .5) { vec2 c = (uv - vOrg.xy) / vGrid.xy; float bay = floor(c.x), k = ceil(c.y - vWin.y); if (bay >= 0. && bay < vGrid.z && k >= 0. && k < vGrid.w) { float x = abs(fract(c.x) - .5) * vGrid.x - vWin.x * vGrid.x * .5; if (x < .1) d = min(d, (k + vWin.y - c.y) * vGrid.y); } } return d; }
/** Moves both lights of a pair to the middle of the bay. */
vec2 fr_fold(vec2 p, float c, float off){ p.x -= p.x < c ? -off : off; return p; }
/** Share of a pixel (size e) inside a window opening, p in metres from the lower left of the cell. */
float fr_open(vec2 p, vec3 w, float bay, bool arch, vec2 e){ float x = p.x - bay * .5, top = w.z; if (arch) { float r = w.x * .5, rise = min(r, (w.z - w.y) * .62), k = x / r; top = w.z - rise * (1. - sqrt(max(0., 1. - k * k))); } vec2 a = clamp(vec2(w.x * .5 - abs(x), min(p.y - w.y, top - p.y)) / e + .5, 0., 1.); return a.x * a.y; }
`;
const WALL_CODE = /* glsl */ `int slot = int(vId.w + .5); mtS = fr_wall(slot, mtUv, mtDx, mtDy, mtFw, mtSeed); if (slot == 5) mtMetal = .35; if (slot != 6 || mtH < 1.) { mtBelow = slot == 6 ? 99. : fr_below(mtUv); fr_weather(mtS, mtUv, mtDx, mtDy, mtWn, mtH, mtBelow, FR_DIRT * (slot == 5 ? .5 : slot == 3 ? .7 : 1.), mtSeed); } mtPorous = slot == 5 ? .2 : 1.;
if (vRoom > ${SIGN.board - .5} && uNight > .01) { float on = step(fract(vId.z * .618), vRoom > ${SIGN.porch - .5} ? ${PORCH_ON.toFixed(2)} : .86) * uNight; mtEmit = vRoom > ${SIGN.porch - .5} ? vec3(1., .72, .4) * 7. * on : vRoom > ${SIGN.letters - .5} ? mix(diffuseColor.rgb, vec3(1., .82, .55), .4) * 3.2 * on : diffuseColor.rgb * vec3(1., .86, .66) * .62 * on; } // shop signs: glowing letters on a board lit from above`;

/** Glass of the near level: real reveals and frames around it, so only the pane and the room. */
const GLASS_CODE = /* glsl */ `
vec2 G = vGrid.xy, W = mtUv - vOrg.xy; vec3 w = vec3(vWin.x * G.x, vWin.y * G.y, vWin.z * G.y); int cls = int(vRoom + .5); bool blank = vGrid.w < .5; if (blank) { G = vec2(4., 3.4); W = vec2(mtUv.x, mtH); w = vec3(3.6, .1, 3.); } // doors and arcade windows stand outside any grid
vec2 q = W / G; ivec2 i = ivec2(floor(q)); float bars = floor(vWin.w * 255. + .5); vec2 mu = vec2(mod(floor(bars / 2.), 4.), mod(floor(bars / 8.), 4.)) + 1.; vec2 p = (q - vec2(i)) * G; ivec2 pn = i * 5 + ivec2(floor((p - vec2(G.x * .5 - w.x * .5, w.y)) / vec2(w.x, max(w.z - w.y, .1)) * mu));
bool home = cls < 2; mtS.n = fr_pane(mtUv, pn, vId.z, home ? 1.3 : 1.) ; mtS.r = .05 + .05 * fr_g(mtUv, mtDx, mtDy, 1.3).z * step(vId.x, 60.); mtF0 = home ? FR_F0.x : FR_F0.y;
#ifdef FR_LOW
float lit = fr_lit(vId.x, vId.y); mtOver = vec4(.03, .036, .04, 1.); mtEmit = fr_glow(vId.x, vId.y, cls) * lit * .5;
#else
FrR r = fr_room(p, G, w, i, vId.x, vId.y, cls, vId.z, mtVt, mtLt, mtFw); mtOver = vec4(r.c * (home ? vec3(.92, .95, .93) : mix(vec3(.62, .74, .72), vec3(.82, .85, .84), fract(vId.z * .37))), 1.); mtShade = r.sun; mtEmit = r.e * FR_LAMPS;
#endif
if (cls == 6 && vId.y == 1.) { mtS = fr_leaded(mtUv, mtFw, vId.z); mtOver = vec4(mtS.c * .35, 1.); mtShade = 1.; mtEmit = mtS.c * uNight * .8; mtF0 = .06; }
mtGloss = 1.; mtPorous = 0.; { vec3 V = normalize(cameraPosition - mtWp), N = normalize((vec4(normalize(mtF * vec3(mtS.n, 1.)), 0.) * viewMatrix).xyz); mtMirror = fr_skyline(mtWp, reflect(-V, N), mtH); }
if (vId.y == 5.) { mtF0 = .02; mtS.r = .95; mtS.n = vec2(0.); mtMirror = vec3(.25); mtGloss = 0.; } // parking decks are open`;
const LEADED = /* glsl */ `
FrS fr_leaded(vec2 uv, float fw, float seed){ vec2 q = uv / vec2(.11, .14); q = vec2(q.x + q.y, q.x - q.y) * .5; vec2 i = floor(q), f = q - i, e = min(f, 1. - f) * .11; vec3 h = fr_h3(ivec2(i), seed); float lead = fr_line(min(e.x, e.y), .006, fw); vec3 t = h.x < .74 ? vec3(.46, .44, .36) : h.x < .84 ? vec3(.17, .22, .36) : h.x < .90 ? vec3(.36, .14, .11) : h.x < .96 ? vec3(.46, .33, .15) : vec3(.17, .27, .19); FrS s; s.c = mix(t * (.6 + .7 * h.y), vec3(.05), lead); s.n = (h.yz - .5) * .07; s.r = .16 + lead * .4; s.a = 1.; s.k = .5; return s; }`;

/** Windows of the mid level: opening, reveal, sun shadow in the reveal, frame, bars, pane and room, all from the wall's own fragment. */
const WINDOW_CODE = /* glsl */ `
if (vGrid.w > .5) {
  vec2 cf = (mtUv - vOrg.xy) / vGrid.xy; ivec2 ci = ivec2(floor(cf));
  if (ci.x >= 0 && ci.y >= 0 && ci.x < int(vGrid.z) && ci.y < int(vGrid.w)) {
    vec2 G = vGrid.xy, p = (cf - vec2(ci)) * G, e = max(abs(mtDx) + abs(mtDy), vec2(1e-4)), eg = e / G; vec3 w = vec3(vWin.x * G.x, vWin.y * G.y, vWin.z * G.y); float bars = floor(vWin.w * 255. + .5); bool arch = mod(bars, 2.) > .5; int packed = int(vId.x + .5), band = packed >> 4; float kind = float(packed & 15), show = clamp(1.5 - max(eg.x, eg.y) * 1.5, 0., 1.), po = bars > 127.5 ? w.x * .25 + .06 : 0., cx = G.x * .5; vec3 w1 = vec3(bars > 127.5 ? w.x * .5 - .12 : w.x, w.yz); float cov = mix(vWin.x * (vWin.z - vWin.y) * (bars > 127.5 ? 2. * w1.x / w.x : 1.), fr_open(fr_fold(p, cx, po), w1, G.x, arch, e), show); // pairs: two lights with a post between them
    // sills and lintels
    if (kind == 1.) { float x = abs(p.x - G.x * .5) - w.x * .5; if (mod(floor(bars / 32.), 2.) > .5) { float s = clamp((.08 - x) / e.x + .5, 0., 1.) * clamp((.05 - abs(p.y - w.y + .05)) / e.y + .5, 0., 1.) * show; mtS.c = mix(mtS.c, vTrim.rgb / max(diffuseColor.rgb, .02), s); mtS.a *= 1. - .5 * exp(-max(w.y - .1 - p.y, 0.) / .08) * step(p.y, w.y - .1) * step(x, .08) * show; } if (mod(floor(bars / 64.), 2.) > .5) { float s = clamp((.12 - x) / e.x + .5, 0., 1.) * clamp((.1 - abs(p.y - w.z - .1)) / e.y + .5, 0., 1.) * show; mtS.c = mix(mtS.c, vTrim.rgb / max(diffuseColor.rgb, .02), s); } }
    if (cov > .002) {
      uint uh = uint(vId.z) ^ (uint(int(vId.y)) * 73856093u) ^ (uint(ci.x) * 19349663u) ^ (uint(ci.y + band * 32) * 83492791u); uh = (uh ^ (uh >> 13)) * 1274126177u; float rnd = float((uh ^ (uh >> 16)) & 255u); int cls = int(vRoom + .5); bool home = cls < 2;
      float rv = vTrim.a * .6; vec2 q = p - mtVt.xy / max(mtVt.z, .15) * rv * show; float pane = mix(1., fr_open(fr_fold(q, cx, po), w1, G.x, arch, e), show); vec3 wall = diffuseColor.rgb; vec2 qf = fr_fold(q, cx, po);
      vec2 sq = q + mtLt.xy / max(mtLt.z, .06) * rv; float sunIn = mtLt.z > 0. ? mix(clamp(1. - rv * 1.2, .3, 1.), fr_open(fr_fold(sq, cx, po), w1, G.x, arch, e + .03), show) : 0.;
      // side of the opening that the ray meets first
      vec2 out2 = vec2(abs(qf.x - cx) - w1.x * .5, max(w.y - q.y, q.y - w.z)); vec3 jn = out2.x > out2.y ? vec3(qf.x < cx ? 1. : -1., 0., 0.) : vec3(0., q.y < w.y ? 1. : -1., 0.); float jl = clamp(dot(jn, mtLt) / max(mtLt.z, .08), 0., 3.) * step(0., mtLt.z) * .6; vec3 jc = wall * (jn.y > .5 && kind == 1. ? vTrim.rgb / max(wall, .02) : vec3(.95)); float ja = jn.y < -.5 ? .45 : jn.y > .5 ? .9 : .65;
      vec3 c; float sun = 1., ao = 1., f0 = home ? FR_F0.x : FR_F0.y, ro = .06; vec3 em = vec3(0.), mir = vec3(1.); vec2 n = vec2(0.);
      if (kind == 4.) { // open arcade: floor, vault and back wall in shade
        vec3 dim = vec3(G.x, G.y - .3, 2.9), a = vec3(q, 0.) / dim, rd = vec3(-mtVt.xy, max(mtVt.z, .05)) / dim; float t = min((1. - a.z) / rd.z, ((rd.y > 0. ? 1. : 0.) - a.y) / (abs(rd.y) < 1e-4 ? -1e-4 : rd.y)); vec3 h = a + rd * t; float z = clamp(h.z, 0., 1.); vec2 b = h.xy * dim.xy; bool back = z > .99; vec3 hh = fr_h3(ivec2(int(floor(h.x)) + ci.x, 3), vId.z); float bx = abs(fract(h.x) - .5) * G.x;
        c = wall * (back ? .8 : h.y < .5 ? .62 : .9); if (back && bx < (hh.x < .4 ? .85 : .6) && b.y < 2.5 && b.y > (hh.x < .4 ? 0. : .8)) c = hh.x < .4 ? vec3(.10, .06, .035) : vec3(.03); ao = mix(.75, .34, z); vec2 s = b + mtLt.xy / max(mtLt.z, .05) * z * dim.z; sun = mtLt.z > 0. ? fr_open(vec2(mod(s.x, G.x), s.y), w, G.x, arch, vec2(.06)) : 0.; f0 = .04; ro = .9; em = wall * vec3(1., .74, .46) * uNight * .5 * (1. - .4 * z);
      } else {
        vec2 mu = vec2(mod(floor(bars / 2.), 4.), mod(floor(bars / 8.), 4.)); vec2 wq = vec2(qf.x - (G.x - w1.x) * .5, q.y - w.y), ws = vec2(w1.x, w.z - w.y); ivec2 pn = ci * 5 + ivec2(floor(wq / ws * (mu + 1.)));
        #ifdef FR_LOW
        c = vec3(.03, .036, .04); em = fr_glow(rnd, kind, cls) * fr_lit(rnd, kind) * .5; sun = 0.;
        #else
        FrR r = fr_room(q, G, w, ci, rnd, kind, cls, vId.z, mtVt, mtLt, mtFw); c = r.c * (home ? vec3(.92, .95, .93) : mix(vec3(.62, .74, .72), vec3(.82, .85, .84), fract(vId.z * .37))); sun = r.sun * sunIn; em = r.e * FR_LAMPS;
        #endif
        n = fr_pane(mtUv, pn, vId.z, home ? 1.3 : 1.); if (cls == 6) { FrS s = fr_leaded(mtUv, mtFw, vId.z); c = s.c * .35; sun = sunIn; em = s.c * uNight * .8; n = s.n; }
        if (kind == 5.) { f0 = .02; ro = .95; n = vec2(0.); mir = vec3(.25); } else { vec3 V = normalize(cameraPosition - mtWp), N = normalize((vec4(normalize(mtF * vec3(n, 1.)), 0.) * viewMatrix).xyz); mir = fr_skyline(mtWp, reflect(-V, N), mtH);
          // frame and glazing bars
          float fd = min(min(wq.x, ws.x - wq.x), min(wq.y, ws.y - wq.y)); vec2 g = wq / ws * (mu + 1.), gd = abs(fract(g + .5) - .5) * ws / (mu + 1.); gd += 9. * step(vec2(.5) + mu, floor(g + .5) - .001) + 9. * step(floor(g + .5), vec2(.5)); float fr = clamp(max(fr_line(fd, home ? .09 : .065, e.x), max(fr_line(gd.x, .036, e.x), fr_line(gd.y, .036, e.y))), 0., 1.);
          if (arch) { float x = qf.x - cx, r = w1.x * .5, rise = min(r, ws.y * .62), y = q.y - (w.z - rise); if (y > 0.) fr = max(fr, fr_line(r - length(vec2(x, y * r / rise)), .07, e.x)); }
          c = mix(c, vTrim.rgb, fr); sun = mix(sun, sunIn, fr); em *= 1. - fr; f0 = mix(f0, .04, fr); ro = mix(ro, .5, fr); n *= 1. - fr; mir = mix(mir, vec3(1.), fr); }
        ao = mix(1., .82, show * step(.15, rv)) * (1. - .35 * exp(-max(w.z - q.y, 0.) / .12) * show);
      }
      c = mix(jc, c, pane); sun = mix(jl, sun, pane); ao = mix(ja, ao, pane); em *= pane; f0 = mix(.04, f0, pane); ro = mix(.9, ro, pane); mir = mix(vec3(1.), mir, pane); n *= pane;
      mtOver = vec4(c, cov); mtGloss = mix(mtShade, mix(jl, sunIn, pane), cov); mtShade = mix(mtShade, sun, cov); mtS.a = mix(mtS.a, ao, cov); mtS.r = mix(mtS.r, ro, cov); mtS.n = mix(mtS.n, n, cov); mtF0 = mix(.04, f0, cov); mtMirror = mix(vec3(1.), mir, cov); mtEmit = em * cov; mtMetal *= 1. - cov; mtPorous *= 1. - cov;
    }
  }
}`;

const PARTS_CODE = /* glsl */ `int slot = int(vId.w + .5);
if (slot == 13) { mtS = fr_fabric(mtUv, mtDx, mtDy, mtFw, mtSeed, step(.55, fract(vId.z * .173))); }
else if (slot == 8) { mtS = fr_wood(mtUv, mtDx, mtDy, mtFw, mtSeed, 9., 1.); mtS.r -= .06; if (vId.x == 1.) { // sectional garage door
  vec2 q = vec2(mtUv.x / .62, mtH / .54), f = fract(q), d = min(f, 1. - f) * vec2(.62, .54); float m = min(d.x, d.y), b = smoothstep(.05, .066, m) - smoothstep(.085, .1, m), g = fr_line(d.y, .004, mtFw); vec2 sg = sign(.5 - f); mtS.n += (d.x < d.y ? vec2(sg.x, 0.) : vec2(0., sg.y)) * b * .35 * fr_fade(mtFw, .1); mtS.c *= 1. - g * .6; mtS.a *= 1. - g * .5 - b * .1; } }
else { mtS = fr_metal(mtUv, mtDx, mtDy, mtFw, mtSeed, 0.); mtS.r += .46; mtMetal = .25; mtPorous = .2; }`;

const ROOF_CODE = /* glsl */ `int slot = int(vId.w + .5);
if (slot == 9 && vId.x == 1.) { // open ends of the first course: only the round outline of the tiles is kept
  ivec2 id; float cv, h = fr_tileH(vec2(mtUv.x, .004), mtSeed, id, cv), y = mtUv.y; if (y > h) discard; vec3 t = fr_h3(id, mtSeed); float rim = 1. - smoothstep(.014, .014 + max(mtFw, .002), h - y); mtS.c = mix(vec3(.30, .28, .27), vec3(1.05, .97, .9) * (.75 + .4 * t.y), rim); mtS.a = mix(.35, .9, rim); mtS.r = .88;
} else if (slot == 9 && vId.x == 2.) { // ridge and hip caps
  float u = mtUv.x / .38, i = floor(u), f = u - i, y = clamp(mtUv.y / .15, 0., 1.); vec3 t = fr_h3(ivec2(int(i), 77), mtSeed); FrD d = fr_d(1., mtUv + t.xy, mtDx, mtDy, .9, .6); vec4 g = fr_g(mtUv, mtDx, mtDy, 1.7); float show = fr_fade(mtFw, .3), lip = exp(-f * .38 / .012) * show; mtS.n = d.n * .5 + vec2(-lip * .8 + .04 * show, 0.); mtS.c = d.c * mix(vec3(1.05, .98, .91), vec3(.90, .97, 1.03), t.x) * (.80 + .40 * t.y) * (1. - .35 * exp(-(1. - f) * .38 / .02) * show); mtS.c = mix(mtS.c, vec3(.42, .5, .4), smoothstep(.55, .9, g.w) * .5); mtS.a = 1. - .4 * smoothstep(.75, 1., y); mtS.r = .84 + d.r * .2;
} else if (slot == 9) mtS = fr_tile(mtUv, mtDx, mtDy, mtFw, mtSeed, mtVt, mtLt, FR_STEPS, mtShade);
else if (slot == 10) mtS = fr_shingle(mtUv, mtDx, mtDy, mtFw, mtSeed); else if (slot == 11) mtS = fr_roofing(mtUv, mtDx, mtDy, mtFw, mtSeed);
else { mtS = fr_metal(mtUv, mtDx, mtDy, mtFw, mtSeed, 0.); float x = abs(fract(mtUv.x / .42) - .5) * .42, k = fr_fade(mtFw, .2); mtS.r += .46; mtMetal = .3; mtPorous = .2; }`;

/** Horizon: no UVs. Storeys and bays are guessed from the world position, their average is exact. */
const FAR_CODE = /* glsl */ `float glass = vRoom / 255.; vec4 g = fr_g(mtUv, mtDx, mtDy, 23.); mtS.r = .92; mtS.c = vec3(1. + (g.y - .5) * .22); if (glass > .01 && abs(mtWn.y) < .3) {
  vec2 G = vec2(3.4, 3.6), c = mtUv / G, f = fract(c), e = max((abs(mtDx) + abs(mtDy)) / G, vec2(1e-4)), hw = vec2(sqrt(glass) * .5) * vec2(1.08, .93); vec2 a = clamp((hw - abs(f - .5)) / e + .5, 0., 1.); float show = clamp(1.5 - max(e.x, e.y) * 1.5, 0., 1.), cov = mix(glass, a.x * a.y, show); vec3 h = fr_h3(ivec2(floor(c)) + ivec2(floor(mtWn.xz * 7.)), 5.);
  vec3 V = normalize(cameraPosition - mtWp); mtOver = vec4(.055, .062, .064, cov); mtS.r = mix(.92, .12, cov); mtF0 = mix(.04, .11, cov); mtMirror = mix(vec3(1.), fr_skyline(mtWp, reflect(-V, mtWn), mtH), cov); mtS.a = mix(1., .8, cov); mtEmit = mix(vec3(1., .74, .44), vec3(.82, .9, 1.), step(.7, h.y)) * mix(.47, step(h.x, .47), show) * uNight * cov * (.05 + .42 * h.z * h.z) * FR_LAMPS; }
if (mtWn.y > .3) { vec3 h = fr_h3(ivec2(floor(mtWp.xz / 3.1)), 9.); vec4 b = fr_g(mtUv + 7., mtDx, mtDy, 61.); mtS.c *= 1. + ((h.x - .5) * .16 * fr_fade(mtFw, 3.) + (b.y - .5) * .30) - (g.z - .5) * .12; }`;

export function createMaterials(g: Game): BuildingMaterials {
  const q = g.settings?.quality ?? 'high', low = q === 'low', defines = { FR_DIRT: LOOK.weather.toFixed(2), FR_F0: `vec2(${LOOK.glass.map(v => v.toFixed(3)).join()})`, FR_LAMPS: LOOK.lamps.toFixed(2), FR_STEPS: q === 'ultra' ? 22 : q === 'medium' ? 9 : 14, ...(low ? { FR_LOW: 1 } : {}) };
  const make = (name: string, s: Omit<Surface, 'id' | 'fragmentPars' | 'defines'>, o: { side?: THREE.Side; parallax?: boolean; seed?: string } = {}) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: o.side ?? THREE.FrontSide }); m.name = `building-${name}`; return applySurface(g, m, { id: `b:${name}`, fragmentPars: PARS, defines, ...s }, { seed: o.seed ?? 'vId.z', parallax: o.parallax }); };
  const wall = make('wall', { blocks: MASONRY + TIMBER + WALLS, code: WALL_CODE, ...vertex(true) }), trim = make('trim', { blocks: MASONRY + TIMBER + WALLS, code: WALL_CODE, ...vertex(false) }), glass = make('glass', { blocks: ROOMS + LEADED, code: GLASS_CODE, ...vertex(true) }), parts = make('parts', { blocks: METALS + TIMBER, code: PARTS_CODE, ...vertex(false) }), cloth = make('cloth', { blocks: METALS + TIMBER, code: PARTS_CODE, ...vertex(false) }, { side: THREE.DoubleSide });
  const roof = make('roof', { blocks: ROOFS + METALS, code: ROOF_CODE, ...vertex(false) }, { parallax: !low }), facade = make('facade', { blocks: MASONRY + TIMBER + WALLS + ROOMS + LEADED, code: WALL_CODE + WINDOW_CODE, ...vertex(true) });
  const far = make('far', { blocks: ROOMS, code: FAR_CODE, vertexPars: PARS, vertexMain: 'vRoom = floor(color.a * 255. + .5); vId = vec4(0.); vGrid = vec4(1., 1., 0., 0.); vWin = vec4(0.); vOrg = vec3(0., 0., 1e4); vTrim = vec4(0.);' }, { seed: '0.' });
  const near = SLOTS.map(n => (n === 'glass' ? glass : n === 'trim' ? trim : n === 'fabric' ? cloth : n === 'door' || n === 'metal' ? parts : n === 'tile' || n === 'shingle' || n === 'roofing' ? roof : wall) as THREE.Material);
  return { near, facade, roof, far, dispose() { for (const m of [wall, trim, glass, parts, cloth, facade, roof, far]) m.dispose(); } };
}
