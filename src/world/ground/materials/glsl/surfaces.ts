/**
 * What each ground slot looks like. A body fills `m` (albedo, normal offset in world x/z, height, roughness) and may lower `ao`.
 * Available: gBegin() has run; vG world position, vGN world normal, vGUv, vColor (sRGB tint), wall = 1 on vertical faces.
 */
import { AXIS } from './common';
import { WORLD } from '../../../../core/mapdata';

/** Shares of lawn, leaf litter and bare earth on open ground. v: vertex tint, which tells yards (white), open ground and woodland apart. Shared by the near and the distant ground. */
export const LAND_GLSL = /* glsl */`
vec3 gLand(vec4 sp, vec3 v, float slope, vec4 nB, vec4 nC) {
  float woody = smoothstep(.86, .68, v.r), lawn = smoothstep(.36, .68, sp.r + (nB.g - .5) * .34 + (nC.b - .5) * .22) * (1. - woody * .75), litter = smoothstep(.42, .78, max(sp.b * .9, woody * .72 * smoothstep(.12, .4, sp.b)) + (nB.r - .5) * .55 + (nC.r - .5) * .35);
  return vec3(lawn, litter, smoothstep(.5, .72, sp.g * .55 + slope * 2.2 + (nB.b - .5) * .5 + (nC.g - .5) * .45 + .12) * (1. - .8 * smoothstep(.72, .62, v.b))); // mapped meadows and glades are grass all over, however pale the photo is
}
/** Far away the aerial photo itself, freed of its haze; beyond the map summer hills with oaks to the south-west, marsh and salt ponds on the bay side. */
void gDistance(inout GMat m, vec2 p, vec2 w, vec4 nA, float slope, float woods) { // woods: share of forest from gen/far.ts, below 0 inside the map
  float far_ = smoothstep(240., 950., gDist + (nA.r - .5) * 120.);
  if (far_ > .004) { vec3 aer = max((texture(gAerial, w).rgb - vec3(.03, .043, .055)) * vec3(1.04, 1.02, .92), vec3(.012)); aer *= mix(vec3(1.), vec3(1.06, 1., .82), smoothstep(.0, .1, aer.r - aer.g * .95)); m.c = mix(m.c, aer, far_ * .92); m.r = mix(m.r, 1., far_); m.n *= 1. - far_; }
  float off = max(max(-w.x, w.x - 1.), max(-w.y, w.y - 1.)) * G_SIZE, town = smoothstep(500., 100., ((p.y - p.x) - (G_X0.y - G_X0.x)) * .7071) * smoothstep(3600., 2400., off), apron = max(smoothstep(-60., 90., off + (nA.g - .5) * 90.), town * smoothstep(-2., 9., off + (nA.g - .5) * 6.));
  if (apron > .001) { vec2 q = p - (G_X0 + G_SIZE * .5); float bay = smoothstep(-600., 1200., (q.x - q.y) * .7071 - 2000.), n = texture(gNoise, p / 2300.).g, tuft = gNz(p, 420.).b * .5 + gNz(p, 97.).b * .3 + gNz(p, 31.).g * .2, oak = smoothstep(.3, .78, max(woods, .16) + (tuft - .5) * mix(1.1, .5, smoothstep(.6, 1., woods)));
    vec3 at_ = max((textureLod(gAerial, clamp(w, vec2(.006), vec2(.994)), 6.5).rgb - vec3(.03, .043, .055)) * vec3(1.04, 1.02, .92), vec3(.012)) * vec3(1.06, 1., .82); // the colour of the last hills inside the map goes on outside
    vec3 dry_ = mix(clamp(at_, vec3(.12, .1, .05), vec3(.3, .24, .14)), vec3(.235, .165, .07), smoothstep(100., 1500., off)) * mix(.86, 1.12, n) * mix(.9, 1.1, tuft), hill = mix(dry_, vec3(.044, .06, .026) * mix(.65, 1.35, gNz(p, 61.).r) * mix(.85, 1.15, n), oak), marsh = mix(vec3(.14, .15, .09), vec3(.2, .18, .15), smoothstep(.45, .6, n)); vec3 c = mix(hill, marsh, bay);
    // the town goes on for some kilometres: crowns with roofs between them, single ones near, their average far away (gen/far.ts lifts the ground to the tree tops)
    if (town > .01) { vec2 g = gTurn(p, .663) / vec2(23., 31.), id = floor(g), f = abs(fract(g) - .5); float e = clamp(gFoot / 23., .02, .6), k = gHash(id), roof = step(k, .46) * mix((1. - smoothstep(.29 - e, .29 + e, f.x)) * (1. - smoothstep(.27 - e, .27 + e, f.y)), .31, smoothstep(.2, .6, e)) * smoothstep(70., 130., off); vec4 lf = gNz(p, 7.3); vec3 crown = vec3(.042, .062, .024) * mix(.6, 1.5, gNz(p, 21.).b) * mix(.8, 1.2, n) * mix(1., .35 + 1.3 * lf.b * mix(.6, 1.3, gNz(p, 2.1).g), smoothstep(600., 150., gDist)), top_ = mix(vec3(.27, .26, .25), vec3(.23, .125, .085), step(.72, gHash(id + 7.))) * mix(.7, 1.2, gHash(id + 3.)); vec3 far_ = mix(crown, top_, roof);
      // the first half kilometre has real trees and houses standing on it (vegetation/outside.ts, buildings/outskirts.ts): yards, and streets on the same grid
      if (off < 800.) { vec2 s = abs(fract(gTurn(p, .663) / vec2(190., 84.)) - .5) * vec2(190., 84.); float r = min(s.x, s.y), f2 = max(gFoot, .05), nY = gNz(p, 37.).r * .6 + gNz(p, 7.3).b * .4; vec3 yard = mix(vec3(.082, .12, .04), vec3(.25, .2, .11), smoothstep(.45, .62, nY)) * mix(.8, 1.2, gNz(p, 2.1).g); yard = mix(yard, vec3(.29, .28, .26), smoothstep(6.6 + f2, 6.6 - f2, r)); yard = mix(yard, vec3(.105), smoothstep(4.4 + f2, 4.4 - f2, r)); far_ = mix(yard, far_, smoothstep(430., 760., off)); }
      c = mix(c, far_, town); }
    m.c = mix(m.c, c, apron); }
}
`;

export const TERRAIN = /* glsl */`
  vec2 p = vG.xz, w = (p - G_X0) / G_SIZE; vec4 nA = vGA, nB = texture(gNoise, gUvB(p)), nC = texture(gNoise, gUvC(p, nB)), sp = texture(gSplat, w); vec3 mac = vGMac;
  float slope = 1. - vGN.y, near_ = smoothstep(260., 90., gDist), yard = smoothstep(.8, .98, vColor.b) * step(.5, vColor.r), bed = 0.; vec3 lay = gLand(sp, vColor.rgb, slope, nB, nC); float lawn = lay.x, litter = lay.y, bare = lay.z;
  vec4 wide = gCoverAt(p, 2.4); float in_ = gCoverIn(p);
  if (wide.g < .995 * in_ || wide.a > .004) { // something else lies near: soften the border, wear it down, mulch along walls
    vec4 cov = gCoverAt(p, 1.); lawn = max(lawn, near_ * smoothstep(.45, .85, wide.r * 1.5 + (nC.b * .6 + nC.g * .4 - .5) * .9)); bed = smoothstep(.1, .3, cov.a + (nC.b - .5) * .12) * near_ * mix(.35, 1., yard); ao *= 1. - .35 * smoothstep(.75, 1., cov.a);
    float edge = near_ * in_ * smoothstep(.0, .4, (in_ - cov.r - cov.g) * 1.6 + (nC.g - .5) * .8 + (gNz(p, .61).b - .5) * .6 - .1) * step(cov.a, .02) * gCoverRect.w; bare = max(bare, edge * .95);
  }
  float wL = lawn * (1. - bed) * (1. - bare * .6), wT = litter * (1. - wL) * (1. - bed), wB = bare * (1. - wL) * (1. - wT * .7) * (1. - bed), wD = max(0., 1. - wL - wT - wB - bed); vec4 W = max(vec4(wL, wT, wB, wD) - .07, 0.); // what hardly shows is not read
  GMat m = GMat(vec3(0.), vec2(0.), 0., 0.); float sum = 1e-4; vec3 dry = gDryTone(mac, nA, nB) / gSlotA[S_dry].rgb;
  if (W.w > 0.) { GMat t = gTex(S_dry, p, gDx, gDy); t.c *= dry; gAdd(m, sum, t, W.w); }
  if (W.x > 0.) { GMat t = gTex(S_lawn, p, gDx, gDy); t.c *= gLawnTone(mac, nA, nB, vec3(1.)) / gSlotA[S_lawn].rgb; gAdd(m, sum, t, W.x); }
  if (W.y > 0.) { GMat t = gTex(S_litter, p, gDx, gDy); t.c *= mix(.8, 1.25, nB.g) * mix(vec3(1.), dry, .4); gAdd(m, sum, t, W.y); }
  if (W.z > 0.) { GMat t = gTex(S_dirt, p, gDx, gDy); t.c *= mix(vec3(1.), mac / vec3(.27, .21, .125), .4) * mix(.82, 1.15, nA.g); gAdd(m, sum, t, W.z); }
  if (bed > .05) { GMat t = gTex(S_mulch, p, gDx, gDy); t.c *= mix(.8, 1.2, nB.r); gAdd(m, sum, t, bed); }
  m.c /= sum; m.n /= sum; m.h /= sum; m.r /= sum; m.c *= mix(1., mix(.86, 1.12, nA.b), smoothstep(40., 300., gDist)); gDistance(m, p, w, nA, slope, -1.);
  gWetten(m, spec, p, .8, bare - 1.15);`;

export const LAWN = /* glsl */`
  vec2 p = vG.xz, w = (p - G_X0) / G_SIZE; vec4 nA = vGA, nB = texture(gNoise, gUvB(p)), nC = texture(gNoise, gUvC(p, nB)), sp = texture(gSplat, w); vec3 mac = vGMac, tint = gLin(vColor.rgb);
  float golf = step(vColor.b, .75), near_ = smoothstep(200., 90., gDist), worn = 0., bed = 0., apron = smoothstep(.985, .97, vGN.y) * step(-.05, vGUp) * step(vGUp, .15) * (1. - golf);
  // golf outlines hold fairway and dry rough alike; the photo knows which is which
  float rough_ = golf * smoothstep(.6, .4, sp.r + (nC.b - .5) * .25 + (nB.g - .5) * .2); rough_ = max(rough_, apron * (1. - smoothstep(.36, .68, sp.r + (nB.g - .5) * .34 + (nC.b - .5) * .22))); float lush = smoothstep(.6, .9, sp.r); rough_ = max(rough_, smoothstep(.72, .9, nB.r * .55 + nC.g * .5 + sp.g * .12) * (1. - golf) * .55 * (1. - .8 * lush)); rough_ = max(rough_, (1. - smoothstep(.2, .44, sp.r)) * (1. - golf)); soft = apron * .75; // sprinklers leave few dry patches, and where none run a verge is as dry as what lies beside it
  vec4 wide = gCoverAt(p, 2.4); float in_ = gCoverIn(p);
  if (near_ > .01 && (wide.r < .995 * in_ || wide.a > .004)) { // near the rim: a strip of worn soil and dead grass, mulch along walls
    vec4 cov = gCoverAt(p, 1.); float covE = cov.r + cov.g, fine = gNz(p, .61).b, by = cov.a, rim = near_ * in_ * (1. - golf) * (1. - .55 * lush); rough_ = max(rough_, near_ * (1. - smoothstep(.3, .6, sp.r)) * smoothstep(.45, .85, wide.g * 1.5 + (nC.b * .6 + nC.g * .4 - .5) * .9));
    worn = rim * smoothstep(.05, .35, (in_ * .96 - covE) * 1.5 + (nC.g - .5) * .8 + (fine - .5) * .7 - .3); rough_ = max(rough_, rim * smoothstep(.0, .5, (in_ - covE) * 1.8 + (nC.r - .5) * .9 + (fine - .5) * .4 - .1) * .8); bed = near_ * smoothstep(.2, .42, by + (nC.b - .5) * .1); ao *= 1. - .35 * smoothstep(.75, 1., by);
  }
  GMat m = GMat(vec3(0.), vec2(0.), 0., 0.); float sum = 1e-4, wL = (1. - rough_) * (1. - worn) * (1. - bed); vec3 W = max(vec3(wL, rough_ * (1. - bed), worn * (1. - bed)) - .06, 0.);
  if (W.x > 0.) { GMat t = gTex(S_lawn, p, gDx, gDy); vec2 q = gTurn(p, ${AXIS}); float stripe = smoothstep(-.25, .25, sin(q.x * 3.1416 / 2.2)) - .5; t.c *= gLawnTone(mac, nA, nB, mix(vec3(1.), tint * 1.5, golf)) / gSlotA[S_lawn].rgb * (1. + stripe * .09 * smoothstep(1.4, .3, gFoot)); gAdd(m, sum, t, W.x); }
  if (W.y > 0.) { GMat t = gTex(S_dry, p, gDx, gDy); t.c *= gDryTone(mac, nA, nB) / gSlotA[S_dry].rgb; gAdd(m, sum, t, W.y); }
  if (W.z > 0.) { GMat t = gTex(S_dirt, p, gDx, gDy); gAdd(m, sum, t, W.z); }
  if (bed > .05) { GMat t = gTex(S_mulch, p, gDx, gDy); t.c *= mix(.8, 1.2, nB.r); gAdd(m, sum, t, bed); }
  m.c /= sum; m.n /= sum; m.h /= sum; m.r /= sum; gWetten(m, spec, p, .6, worn * .6 - 1.2);`;

/** All surfaces of the distant chunks in one shader: mean colours and broad noise only, matched to the near versions. The layer number is in the alpha of the vertex colour; the far sheet has no colours at all. */
export const DISTANT = /* glsl */`
  vec2 p = vG.xz, w = (p - G_X0) / G_SIZE; vec4 nA = texture(gNoise, p / 173.), nB = texture(gNoise, gUvB(p)); GMat m = GMat(vec3(.2), vec2(0.), .5, .95);
  #ifdef USE_COLOR_ALPHA
    int layer = int(vColor.a * 255. + .5); vec3 v = vColor.rgb; float woods_ = -1.;
  #else
    int layer = L_terrain; vec3 v = vec3(.886, .81, .588); float woods_ = vGUv.x;
  #endif
  vec3 tint = gLin(v);
  if (layer == L_terrain || layer == L_lawn) {
    vec4 sp = texture(gSplat, w); vec3 mac = texture(gMacro, w).rgb, dry = gDryTone(mac, nA, nB); float slope = 1. - vGN.y;
    if (layer == L_lawn) { float golf = step(v.b, .75); m.c = mix(gLawnTone(mac, nA, nB, mix(vec3(1.), tint * 1.5, golf)), dry, golf * smoothstep(.6, .4, sp.r + (nB.g - .5) * .2)); }
    else {
      vec3 lay = gLand(sp, v, slope, nB, vec4(.5)); float wT = lay.y * (1. - lay.x), wB = lay.z * (1. - lay.x) * (1. - wT * .7);
      m.c = mix(mix(mix(dry, gSlotA[S_dirt].rgb * mix(vec3(1.), mac / vec3(.27, .21, .125), .4), wB), gSlotA[S_litter].rgb * mix(.8, 1.25, nB.g), wT), gLawnTone(mac, nA, nB, vec3(1.)), lay.x * (1. - lay.z * .6)) * mix(.86, 1.12, nA.b); gDistance(m, p, w, nA, slope, woods_);
    }
  }
  else if (layer == L_asphalt) { m.c = gSlotA[S_asphalt].rgb * mix(vec3(.66, .67, .7), vec3(1.28, 1.25, 1.19), (.25 + .75 * nA.r) * .7 + nB.r * .3) * mix(vec3(1.), tint, step(tint.g, .97)) * .93; m.r = .9; }
  else if (layer == L_concrete || layer == L_curb) m.c = gSlotA[S_concrete].rgb * tint * mix(.84, 1.06, nB.r);
  else if (layer == L_paver) m.c = mix(gSlotA[S_paver].rgb, gSlotA[S_brick].rgb, .16) * mix(vec3(1.), tint, .8) * mix(.82, 1.06, nB.r);
  else if (layer == L_turf) m.c = gSlotA[S_lawn].rgb * vec3(.86, 1., .78) * mix(.9, 1.12, nB.r);
  else if (layer == L_soil) { float farm = step(v.r, .62), bed = step(v.b, .5) * step(.6, v.r); m.c = mix(gSlotA[S_dirt].rgb * mix(1., .72, farm), gSlotA[S_mulch].rgb, max(bed, (1. - farm) * .25)) * mix(.82, 1.14, nB.r); }
  else if (layer == L_sand || layer == L_gravel) m.c = (layer == L_sand ? gSlotA[S_sand].rgb : gSlotA[S_gravel].rgb) * mix(vec3(1.), tint, .6) * mix(.84, 1.14, nB.r);
  else if (layer == L_court) { float rub = step(tint.g * 1.6, tint.r); m.c = mix(vec3(dot(tint, G_LUM)), tint, mix(.88, .72, rub)) * mix(1., .72, rub) * mix(.88, 1.1, nB.r); }
  else if (layer == L_metal) { m.c = vec3(.17, .16, .155) * tint; m.r = .6; metal = .3; }
  else m.c = vec3(.18, .135, .095) * tint;
  gWetten(m, spec, p, .7, layer == L_asphalt ? 0. : -1.1);`;

export const TURF = /* glsl */`
  vec2 p = vG.xz; vec4 nB = texture(gNoise, p / 37.), nC = texture(gNoise, p / 5.3); GWay w = gWayAt(p); GMat m = gTex(S_lawn, p * 1.6, gDx * 1.6, gDy * 1.6);
  float stripe = w.type == 4 ? smoothstep(-.12, .12, sin(w.s * 3.14159 / 4.572)) - .5 : 0.; m.c *= vec3(.86, 1.0, .78) * mix(.9, 1.1, nB.r) * (1. + stripe * .26 * smoothstep(3., .8, gFoot)); m.c *= mix(1., 1.35, smoothstep(.7, .95, nC.g * .5 + nB.g * .5) * .5); m.n *= .6;
  gWetten(m, spec, p, .5, 0.);`;

export const SOIL = /* glsl */`
  vec2 p = vG.xz; vec4 nB = texture(gNoise, p / 37.), nC = texture(gNoise, p / 5.3); vec3 tint = gLin(vColor.rgb); float bed = step(vColor.b, .5) * step(.6, vColor.r), farm = step(vColor.r, .62), plain = 1. - bed - farm;
  GMat m = GMat(vec3(0.), vec2(0.), 0., 0.); float sum = 0., mulch = clamp(bed + plain * smoothstep(.6, .8, nB.g * .6 + nC.b * .4) * .5, 0., 1.);
  GMat a = gTex(S_dirt, p, gDx, gDy); a.c *= mix(.82, 1.14, nB.r) * mix(1., .72, farm); if (farm > .5) { float r = sin(gTurn(p, gAxis(vG.xz)).x * 6.2832 / .9); a.h += r * .25; a.c *= 1. + r * .12 * smoothstep(.5, .1, gFoot); } gAdd(m, sum, a, 1. - mulch + .001);
  if (mulch > .01) { GMat b = gTex(S_mulch, p, gDx, gDy); b.c *= mix(.85, 1.2, nB.r); gAdd(m, sum, b, mulch); } float over = gDist > 120. ? 0. : smoothstep(.4, .8, gCoverAt(p, 2.2).g * 1.5 + (nC.b * .6 + nC.g * .4 - .5) * .9) * smoothstep(120., 60., gDist); if (over > .01) { GMat b = gTex(S_dry, p, gDx, gDy); b.c *= gDryTone(gSlotA[S_dry].rgb, nB, nB) / gSlotA[S_dry].rgb; gAdd(m, sum, b, over * 3.); }
  m.c /= sum; m.n /= sum; m.h /= sum; m.r /= sum; gWetten(m, spec, p, .9, 0.);`;

export const GRANULAR = (slot: string) => /* glsl */`
  vec2 p = vG.xz; vec4 nB = texture(gNoise, p / 31.), nC = texture(gNoise, p / 4.7); GMat m = gTex(${slot}, p, gDx, gDy); m.c *= mix(vec3(1.), gLin(vColor.rgb), .6) * mix(.84, 1.14, nB.r * .6 + nC.g * .4);
  ${slot === 'S_gravel' ? 'GWay w = gWayAt(p); float t = w.type == 3 ? smoothstep(.75, .3, abs(w.d) / w.half_) * w.str : 0.; m.c *= 1. + .1 * t; m.n *= 1. - .4 * t;' : ''}
  if (gDist < 90.) gSpill(m, p, nC.b, .8, gCoverAt(p, 1.3)); gWetten(m, spec, p, .8, 0.);`;

export const ASPHALT = /* glsl */`
  vec2 p = vG.xz; vec4 nA = vGA, nB = texture(gNoise, gUvB(p)), nC = texture(gNoise, gUvC(p, nB)); GWay w = gWayAt(p); vec3 tint = gLin(vColor.rgb);
  bool road = w.type == 1 || w.type == 2 || w.type == 5; float str = w.str * smoothstep(210., 120., gDist), fresh = w.type > 0 ? step(.74, gHash(vec2(w.id, w.half_ * 3.))) * w.str : 0., old = clamp(.25 + .75 * nA.r - fresh * .7, 0., 1.);
  GMat m = gTex(S_asphalt, p, gDx, gDy); float grain = dot(m.c, G_LUM) / dot(gSlotA[S_asphalt].rgb, G_LUM); m.c *= mix(vec3(.66, .67, .7), vec3(1.28, 1.25, 1.19), old * .7 + nB.r * .3) * mix(.93, 1.07, nC.r); m.c = mix(m.c, m.c * grain, .35 * old);
  float low = 0.; vec2 q = road ? vec2(w.s, w.d) : gTurn(p, gAxis(vG.xz)), qx = road ? gAlong(w, gDx) : gTurn(gDx, gAxis(vG.xz)), qy = road ? gAlong(w, gDy) : gTurn(gDy, gAxis(vG.xz));
  if (road && str > .01) {
    float n = w.lanes, lw = 2. * w.half_ / n, x = w.d + w.half_, lane = clamp(floor(x / lw), 0., n - 1.), c = x - (lane + .5) * lw, inside = smoothstep(w.half_ + .1, w.half_ - .3, abs(w.d));
    if (w.type == 5) { lw = 2. * w.half_; c = w.d; lane = 0.; } float half_ = w.type == 5 && w.half_ > 2.4 ? w.half_ * .5 : 0.; if (half_ > 0.) { c = abs(w.d) - half_; }
    float run = gNz(vec2(w.s, lane * 17. + w.id * 5.), 61.).r, tyre = exp(-pow((abs(c) - .8) / .3, 2.)) * inside * str, oil = exp(-pow(c / .34, 2.)) * inside * str;
    m.c *= 1. - tyre * mix(.1, .22, run); m.r -= tyre * .12; m.n *= 1. - tyre * .35; m.c *= 1. - oil * mix(.08, .38, run * run); low = tyre * .5;
    // repairs: a cut, refilled rectangle, sealed around the edge
    vec2 cell = vec2(floor(w.s / 19.), lane + w.id * 9.); float h = gHash(cell + .5); if (h < .2 && w.type != 5) { float a = 2. + gHash(cell + 3.3) * 6., b = min(lw * .42, .7 + gHash(cell + 7.7) * 1.2), mid = 9.5 + (gHash(cell + 1.7) - .5) * 4.; vec2 e = vec2(abs(w.s - (cell.x * 19. + mid)) - a, abs(c - (gHash(cell + 5.1) - .5) * (lw - 2. * b)) - b); float d = max(e.x, e.y) + (nC.b - .5) * .05, in_ = smoothstep(gFoot, -gFoot, d) * str; m.c = mix(m.c, m.c * (h < .13 ? vec3(.62, .62, .64) : vec3(1.16, 1.14, 1.1)), in_); m.c = mix(m.c, vec3(.026), gLine(d, .035) * str * .8); }
    // paving seams between lanes, dust and leaves along the edge
    if (w.type != 5) m.c *= 1. - .4 * gLine(abs(c) - lw * .5 + (nC.g - .5) * .04, .012) * str * inside; float e = w.half_ - abs(w.d), dust = smoothstep(1.1, -.1, e) * smoothstep(-.6, -.2, e) * str * (.25 + .75 * nC.g); m.c = mix(m.c, vec3(.2, .165, .12) * mix(.7, 1.1, grain), dust * .38); low = max(low, dust * .8);
    // manholes
    vec2 mc = vec2(floor(w.s / 47.), w.id); float mh = gHash(mc + 13.7); if (mh > .45 && w.half_ > 3.) { vec2 o = vec2(w.s - (mc.x + .5 + (mh - .7) * .8) * 47., w.d - (gHash(mc + 2.) - .5) * w.half_); float r = length(o); if (r < .6) { float lid = smoothstep(.36 + gFoot, .36 - gFoot, r) * str, knob = step(.0, sin(o.x * 95.) * sin(o.y * 95.)); m.c = mix(m.c, vec3(.07, .062, .055) * (.75 + .5 * knob * smoothstep(.02, .004, gFoot)), lid); m.r = mix(m.r, .55, lid); m.n *= 1. - lid; m.c *= 1. - .7 * gLine(r - .37, .018) * str; m.c = mix(m.c, m.c * .75, smoothstep(.58, .5, r) * (1. - lid) * str); } }
  }
  vec3 mk = textureGrad(gMarks, q / 16., qx / 16., qy / 16.).rgb; float age = smoothstep(.3, .75, old * .7 + nB.g * .5) * smoothstep(260., 60., gDist), crack = mk.r * age, seal = mk.g * smoothstep(.45, .6, old * .6 + nB.b * .5) * smoothstep(300., 90., gDist);
  m.c *= 1. - .72 * crack; m.h -= crack * .4; m.c = mix(m.c, vec3(.024, .024, .026), seal * .88); m.r = mix(m.r, .66, seal); m.n *= 1. - seal * .7; float spill = mk.b * (road ? .35 : .75); m.c *= 1. - .55 * spill; m.r = mix(m.r, .6, spill * .5);
  m.c *= mix(vec3(1.), tint, step(tint.g, .97)); 
  if (gDist < 118. && !(road && w.str > .95 && abs(w.d) < w.half_ - 1.3)) { gPanAt(m, ao, low, gKerbAt(p), p); gSpill(m, p, nC.b, .9, gCoverAt(p, 1.3)); } // in mid-road there is neither curb nor soil
  gWetten(m, spec, p, .75, low);`;

export const CONCRETE = /* glsl */`
  vec2 p = wall > .5 ? vGUv : vG.xz, dx = wall > .5 ? dFdx(vGUv) * gSharp : gDx, dy = wall > .5 ? dFdy(vGUv) * gSharp : gDy; vec4 nB = gNz(p, 41.), nC = gNz(p, 5.9); vec3 tint = gLin(vColor.rgb); GWay w = gWayAt(vG.xz); float str = wall > .5 ? 0. : w.str * smoothstep(120., 50., gDist), fine = smoothstep(120., 40., gDist), low = 0.;
  GMat m = gTex(S_concrete, p, dx, dy); m.c *= mix(vec3(.84, .84, .85), vec3(1.12, 1.1, 1.05), nB.r * .6 + nC.r * .4); bool road = w.type == 1 || w.type == 2 || w.type == 5;
  if (wall > .5) { // streaks of dirt from the top, darker foot, form-board lines
    float run = gNz(vec2(p.x, p.y * .16), 6.7).b * .7 + gNz(p, 2.3).r * .3; float curb = step(vGUp, .2); m.c *= mix(mix(.8, .9, curb), 1.05, smoothstep(.1, .8, run)) * (1. - .28 * gJoint(p.x, 2.4, .008) * fine); m.c *= mix(.8, 1., smoothstep(-.1, .35, vGUp));
  } else {
    float slab, joint; vec2 id; GKerb kb = gKerbNear(p); vec4 cov = gDist < 120. ? gCoverAt(p, 1.) : vec4(0.);
    if (road && abs(w.d) < w.half_ && vGUp < .06) { float lw = 2. * w.half_ / w.lanes; id = vec2(floor(w.s / 4.6), floor((w.d + w.half_) / lw)); joint = max(gJoint(w.s, 4.6, .009), gJoint(w.d + w.half_, lw, .009)) * str; float c = mod(w.d + w.half_, lw) - lw * .5; m.c *= 1. - (.13 * exp(-pow((abs(c) - .8) / .3, 2.)) + .22 * exp(-pow(c / .36, 2.)) * nB.g) * str; }
    else if (w.type > 0 && str > .02) { float side = road ? sign(w.d) * (abs(w.d) - w.half_) : w.d; id = vec2(floor(w.s / 1.52), road ? sign(w.d) : step(0., w.d) * step(2.2, w.half_) + w.id * 3.); joint = max(gJoint(w.s, 1.52, .0075), w.half_ >= 2.2 && !road ? gJoint(w.d, max(1.5, w.half_), .0075) : 0.) * str; float ex = gJoint(w.s, 1.52 * 6., .011); joint = max(joint, ex * str); }
    else if (w.type > 0) { id = vec2(0.); joint = 0.; } // where paths run into one another
    else { vec2 q = gTurn(p, gAxis(vG.xz)); id = floor(q / 2.4); joint = max(gJoint(q.x, 2.4, .008), gJoint(q.y, 2.4, .008)) * fine; }
    slab = gHash(id + 17.); m.c *= 1. + (slab - .5) * .16 * fine; if (kb.d > -.02) gCurbTop(m, joint, kb, p); m.c *= 1. - .62 * joint; m.h -= joint * .5;
    if (fine > .01) { vec3 mk = textureGrad(gMarks, p / 13.3 + .21, gDx / 13.3, gDy / 13.3).rgb; float crack = mk.r * smoothstep(.62, .85, nB.g) * fine; m.c *= 1. - .55 * crack; m.c *= 1. - .3 * mk.b * fine; } // gum and drips
    if (gFoot < .02) { vec2 g = floor(p * 3.); vec2 go = fract(p * 3.) - .5 - (vec2(gHash(g), gHash(g + 5.)) - .5) * .7; float gum = step(.93, gHash(g + 2.)) * smoothstep(.075, .05, length(go)) * smoothstep(.02, .006, gFoot); m.c *= 1. - .42 * gum; }
    float dirt = smoothstep(.35, .95, nC.g * .7 + nB.b * .4); m.c = mix(m.c, m.c * vec3(.8, .76, .7), dirt * .5); float foot_ = smoothstep(.45, 1., cov.a); m.c *= 1. - .3 * foot_;
    if (road && kb.d < 0.) gPanAt(m, ao, low, kb, p); gSpill(m, p, nC.b, kb.on > .5 && kb.k > .3 ? mix(.4, .9, smoothstep(.1, .17, kb.d)) : .9, cov);
  }
  m.c *= tint; gWetten(m, spec, p, .8, low);`;

export const PAVER = /* glsl */`
  GWay w = gWayAt(vG.xz); bool path = w.type == 3 && w.str > .02 && w.half_ < 4.5; vec2 p = wall > .5 ? vGUv : path ? vec2(w.s, w.d) : gTurn(vG.xz, gAxis(vG.xz)), dx = wall > .5 ? dFdx(vGUv) * gSharp : path ? gAlong(w, gDx) : gTurn(gDx, gAxis(vG.xz)), dy = wall > .5 ? dFdy(vGUv) * gSharp : path ? gAlong(w, gDy) : gTurn(gDy, gAxis(vG.xz));
  vec4 nB = gNz(vG.xz, 41.), nC = gNz(vG.xz, 5.9); GMat m; float fine = smoothstep(140., 40., gDist);
  // plazas are slabs with a brick band every 7.2 m; narrow paths are brick
  vec2 q = abs(fract(p / 7.2) - .5) * 7.2; float band = path ? 1. : smoothstep(gFoot, -gFoot, min(q.x, q.y) - .3) * (1. - wall);
  if (band < .99) m = gTexPlain(S_paver, p, dx, dy); if (band > .01) { GMat b = gTexPlain(S_brick, p, dx, dy); if (band < .99) { m.c = mix(m.c, b.c, band); m.n = mix(m.n, b.n, band); m.h = mix(m.h, b.h, band); m.r = mix(m.r, b.r, band); } else m = b; if (path) m.c = mix(m.c, m.c * vec3(1.25, 1.35, 1.4), smoothstep(.4, .9, nB.g)); }
  vec2 n = m.n; float a = path ? atan(w.dir.y, w.dir.x) : gAxis(vG.xz); if (wall < .5) m.n = vec2(cos(a) * n.x - sin(a) * n.y, sin(a) * n.x + cos(a) * n.y);
  vec2 id = floor(p / .6); m.c *= 1. + (gHash(id) - .5) * .12 * fine; m.c *= mix(.86, 1.12, nB.r * .6 + nC.r * .4) * mix(vec3(1.), gLin(vColor.rgb), .8); m.c *= mix(vec3(1.), vec3(.76, .73, .68), smoothstep(.5, 1., nC.g * .7 + nB.b * .4) * .55); if (fine > .01) m.c *= 1. - .3 * textureGrad(gMarks, vG.xz / 13.3, gDx / 13.3, gDy / 13.3).b * fine;
  float low = 0.; vec4 cov = gDist < 120. ? gCoverAt(vG.xz, 1.) : vec4(0.); if (wall < .5 && gDist < 118.) { gPanAt(m, ao, low, gKerbAt(vG.xz), vG.xz); gSpill(m, vG.xz, nC.b, .8, cov); } m.c *= 1. - .3 * smoothstep(.45, 1., cov.a); gWetten(m, spec, vG.xz, .75, low);`;

export const COURT = /* glsl */`
  vec2 p = vG.xz; vec4 nB = texture(gNoise, p / 29.), nC = texture(gNoise, p / 4.9); vec3 tint = gLin(vColor.rgb); float rub = step(tint.g * 1.6, tint.r); tint = mix(vec3(dot(tint, G_LUM)), tint, mix(.88, .72, rub)) * mix(1., .72, rub); GMat m = gTex(S_rubber, p, gDx, gDy); vec3 g = m.c / gSlotA[S_rubber].rgb; m.c = tint * mix(vec3(1.), g, mix(.35, .9, rub)) * mix(.88, 1.1, nB.r * .6 + nC.r * .4); m.n *= mix(.35, 1., rub);
  vec3 mk = texture(gMarks, p / 19.).rgb; m.c *= 1. - .35 * mk.r * smoothstep(.7, .9, nB.g) * (1. - rub) * smoothstep(90., 30., gDist); m.c = mix(m.c, m.c * .8 + .02, smoothstep(.6, 1., nC.g) * .4); m.r = mix(.8, .92, rub); gWetten(m, spec, p, .3, 0.);`;

export const PAINT = /* glsl */`
  vec2 p = vG.xz; vec4 nB = texture(gNoise, p / 23.), nC = texture(gNoise, p / 2.3); GMat a = gTex(S_asphalt, p, gDx, gDy); vec3 tint = gLin(vColor.rgb), white = vec3(.7, .69, .65); GWay w = gWayAt(p);
  float grain = clamp(dot(a.c, G_LUM) / .107, .5, 1.6), fresh = gHash(vec2(w.id, 4.)), n = w.lanes, lw = 2. * w.half_ / n, c = mod(w.d + w.half_, lw) - lw * .5, tyre = w.type == 1 || w.type == 2 ? exp(-pow((abs(c) - .8) / .34, 2.)) * w.str : 0.;
  float wear = .27 + .3 * nB.r + .32 * tyre - .2 * fresh, chip = a.h * .45 + nC.b * .4 + nC.r * .2, fade = smoothstep(.06, .012, gFoot);
  vec2 rq = w.type > 0 ? vec2(w.s, w.d) : gTurn(p, gAxis(vG.xz)), rx = w.type > 0 ? gAlong(w, gDx) : gTurn(gDx, gAxis(vG.xz)), ry = w.type > 0 ? gAlong(w, gDy) : gTurn(gDy, gAxis(vG.xz)); vec3 mk = textureGrad(gMarks, rq / 16., rx / 16., ry / 16.).rgb;
  float keep = mix(1. - wear * mix(.35, .75, nC.r), smoothstep(wear - .08, wear + .1, chip), fade) * (1. - .75 * mk.r * smoothstep(.12, .03, gFoot)) * (1. - .8 * mk.g * step(.5, nB.b)); GMat m = a; m.c = white * tint * mix(.84, 1.04, nB.g) * mix(1., grain, .18); m.c *= 1. - .22 * tyre; m.n *= .6; m.r = mix(.72, .6, uWet); alpha = clamp(keep, 0., 1.) * .95 * smoothstep(420., 260., gDist); m.c *= mix(1., .72, uWet);`;

export const METAL = /* glsl */`
  vec4 nC = gNz(vG.xz + vG.y, 3.7); GMat m; m.c = vec3(.17, .18, .185) * gLin(vColor.rgb) * mix(.8, 1.15, nC.r); float rust = smoothstep(.72, .95, nC.b); m.c = mix(m.c, vec3(.13, .062, .03), rust * .7); m.n = vec2(0.); m.h = .5; m.r = mix(.46, .85, rust); metal = .55 * (1. - rust); m.r = mix(m.r, .2, uWet * .7);`;

export const WOOD = /* glsl */`
  vec2 u = vGUv; GWay w = gWayAt(vG.xz); vec2 q = wall > .5 ? u.yx : vGUp > .3 ? u : u; float plank = floor(q.x / .14), e = fract(q.x / .14), g = gNz(vec2(q.x * 9., q.y * .7 + gHash(vec2(plank)) * 9.), 5.).b; GMat m; m.c = vec3(.2, .15, .105) * gLin(vColor.rgb) * mix(.72, 1.2, g) * mix(.86, 1.12, gHash(vec2(plank, floor(q.y / 2.4)))); float gap = smoothstep(.03, .0, min(e, 1. - e)) * smoothstep(.05, .01, gFoot); m.c *= 1. - .75 * gap; m.n = vec2(0.); m.h = .5; m.r = .86; gWetten(m, spec, vG.xz, .8, 0.);`;
export const WORLD_EDGE = WORLD.size;
