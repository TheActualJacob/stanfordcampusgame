import { CURB_H, CURB_W, GUTTER_W } from '../../gen/net';
import { KERB_CELL, KERB_RES } from '../fields';

const f = (v: number) => v.toFixed(4);
/** Lookup of the nearest curb line. Needs gKerb and gKerbRect. Also used by the grass vertex shader. */
export const KERB_LOOKUP_GLSL = /* glsl */`
uniform highp sampler2D gKerb; uniform vec4 gKerbRect;
#define G_CURB ${f(CURB_W)}
#define G_PAN ${f(GUTTER_W)}
/** s along, d across (pavement side positive), k share of the full curb height, dir along. on = 0 without a curb nearby. */
struct GKerb { float s; float d; float k; float on; int zone; vec2 dir; };
GKerb gKerbAt(vec2 p) {
  GKerb o; o.s = 0.; o.d = 9.; o.k = 0.; o.on = 0.; o.zone = 0; o.dir = vec2(1., 0.); vec2 u = (p - gKerbRect.xy) * gKerbRect.z; if (gKerbRect.w < .5 || any(lessThan(u, vec2(.002))) || any(greaterThan(u, vec2(.998)))) return o;
  ivec2 t = ivec2(u * ${KERB_RES}.); vec4 v = texelFetch(gKerb, t, 0); if (v.w < .5) return o; vec2 q = p - ((vec2(t) + .5) * ${KERB_CELL} + gKerbRect.xy);
  o.dir = vec2(cos(v.z), sin(v.z)); o.s = v.x + dot(q, o.dir); o.d = v.y + dot(q, vec2(-o.dir.y, o.dir.x)); float c = floor((v.w - 1.) * .5); o.zone = int(c); o.k = (v.w - 1. - c * 2.) / .9; o.on = 1.; return o;
}`;

/** What curbs, gutter pans and the strip behind them look like. Needs COMMON_GLSL and WAYS_GLSL. */
export const KERB_GLSL = /* glsl */`
${KERB_LOOKUP_GLSL}
#define G_POUR 3.048
/** Curb and gutter are poured together: a tooled joint every ten feet, a wider one with filler every fourth. */
float gPour(float s) { return max(gJoint(s, G_POUR, .0045), gJoint(s, G_POUR * 4., .009)); }
GKerb gKerbNear(vec2 p) { if (gDist < 118. && vGUp > -2.5 && gLid > .5) return gKerbAt(p); GKerb o; o.s = 0.; o.d = 9.; o.k = 0.; o.on = 0.; o.zone = 0; o.dir = vec2(1., 0.); return o; }
/** Tone of one pour. */
float gPourTone(float s) { return mix(.86, 1.1, gHash(vec2(floor(s / G_POUR), 7.3))); }
/** Old curb paint: brittle, bleached, scraped off by tyres. v: 0 at the foot, 1 on top. */
void gCurbPaint(inout GMat m, int zone, vec2 u, float v) {
  if (zone == 0) return; vec3 c = zone == 1 ? vec3(.3, .026, .018) : vec3(.6, .36, .03); float a = gNz(u, 2.7).r, b = gNz(u * vec2(1., 1.6), .43).b * .55 + gNz(u, .13).b * .45; c = mix(c, c * 1.15 + .012, a * .6);
  float wear = .24 + .2 * a + .16 * smoothstep(.35, .0, v), keep = smoothstep(wear - .07, wear + .09, m.h * .45 + b * .55); keep = mix(.72, keep, smoothstep(.03, .008, gFoot)); m.c = mix(m.c, c * mix(.8, 1.1, b), keep * .94); m.r = mix(m.r, .62, keep);
}
/** The gutter: a concrete pan sloping to the curb, with a ragged asphalt edge, silt, leaf mould and damp along the flow line. low: 0..1 where water stands. */
void gPanAt(inout GMat m, inout float ao, inout float low, GKerb k, vec2 p) {
  float on = k.on * smoothstep(118., 88., gDist) * gOpen(); if (on < .01 || k.d < -G_PAN - .3 || k.d > .06 || vGUp > .4) return;
  float a = gNz(vec2(k.s, 2.7), 1.7).b, b = gNz(p, .83).b, wide = gNz(vec2(k.s, 9.1), 13.).r, spot = gNz(vec2(k.s, 4.4), 3.9).g, near_ = smoothstep(.03, .006, gFoot), x = max(0., -k.d), e = G_PAN - x + ((a - .5) * .008 + (b - .5) * .012 + (gNz(p, .19).b - .5) * .012) * near_;
  float in_ = smoothstep(-gFoot * .6, gFoot * .6, e) * on; vec2 right = vec2(-k.dir.y, k.dir.x);
  if (in_ > .003) {
    GMat c = gTex(S_concrete, p * 1.3, gDx * 1.3, gDy * 1.3); c.c *= vec3(.93, .92, .9) * gPourTone(k.s) * mix(.86, 1.08, b); c.n *= 1.25; c.n += k.dir * sin(k.s * 420.) * .05 * smoothstep(.004, .0015, gFoot) + right * .04;
    // rubber and drips where wheels run onto the pan
    c.c *= 1. - .3 * smoothstep(.5, .8, gNz(vec2(k.s * .22, x * 5.), 2.3).b) * smoothstep(.1, .3, x); float jo = gPour(k.s); c.c *= 1. - .68 * jo; c.h -= jo * .4;
    // silt lies thickest at the curb, washed out in places
    GMat d = gTex(S_dirt, p * 1.4, gDx * 1.4, gDy * 1.4); float silt = smoothstep(.0, .3, (.05 + .15 * wide - x) * 7. + (b - .5) * 1.1 + (d.h - .5) * .8 + (spot - .5) * .7); silt = mix(silt * .8, .5 * smoothstep(.22, .0, x), smoothstep(.01, .04, gFoot));
    c.c = mix(c.c, d.c * vec3(.62, .6, .6), silt * .85); c.r = mix(c.r, d.r, silt); c.n = mix(c.n, d.n, silt * .8);
    float mould = smoothstep(.55, .75, spot * .6 + b * .4) * smoothstep(.17, .03, x + (a - .5) * .08); if (mould > .01) { GMat l = gTex(S_litter, p, gDx, gDy); c.c = mix(c.c, l.c, mould * .8); c.n = mix(c.n, l.n, mould); c.r = mix(c.r, l.r, mould); }
    float damp = exp(-pow((x - .07) / mix(.05, .11, spot), 2.)) * smoothstep(.38, .62, wide * .6 + spot * .4); c.c *= 1. - .45 * damp; c.r = mix(c.r, .5, damp * .6); c.c *= 1. - .2 * smoothstep(.12, .3, x) * smoothstep(.55, .8, gNz(p, 2.9).g);
    m.c = mix(m.c, c.c, in_); m.n = mix(m.n, c.n, in_); m.h = mix(m.h, c.h, in_); m.r = mix(m.r, c.r, in_); low = mix(low, smoothstep(.34, .05, x), in_); ao *= 1. - .3 * in_ * k.k * smoothstep(.09, .0, x);
  }
  // the seam: a dirty crack, with the asphalt sunk and patched along it
  float seam = gLine(e, .0065) * on; m.c *= 1. - .8 * seam; float side = smoothstep(-.16, -.0, e) * step(e, 0.) * on; m.c *= 1. - side * .3 * smoothstep(.35, .7, wide); m.r -= side * .1; m.c = mix(m.c, vec3(.15, .125, .09), side * smoothstep(.45, .8, spot) * .35);
}
/** Top of the curb and the seam behind it. joint: lines of the slab pattern, which stop at the curb. */
void gCurbTop(inout GMat m, inout float joint, GKerb k, vec2 p) {
  float on = k.on * step(.02, k.k) * smoothstep(110., 80., gDist); if (on < .01 || k.d > G_CURB + .12) return; float b = gNz(p, .83).b, a = gNz(p, .27).b, near_ = smoothstep(.03, .006, gFoot), top = smoothstep(gFoot, -gFoot, k.d - G_CURB) * on;
  joint = mix(joint, gPour(k.s), top); m.c = mix(m.c, m.c * gPourTone(k.s) * mix(.9, 1.08, b), top); gCurbPaint(m, top > .5 ? k.zone : 0, vec2(k.s, k.d), 1.);
  float chip = smoothstep(.62, .74, a * .5 + b * .5) * smoothstep(.055, .01, k.d) * near_ * on; m.c *= 1. - .35 * chip; m.h -= chip * .3;
  float seam = gLine(k.d - G_CURB - (a - .5) * .006, .005) * on, soil = smoothstep(.05, .0, abs(k.d - G_CURB) + (b - .4) * .1) * near_ * on; m.c = mix(m.c, vec3(.1, .078, .052), soil * .65); m.c *= 1. - .7 * seam;
}`;

/** The rounded face itself. vGUv: along, way down from the top edge. Vertex colour: r zone, a share of the full height. */
export const CURB = /* glsl */`
  float k = vColor.a, h = vGUp < -.5 ? 1. : vGUp / max(.02, ${f(CURB_H)} * k), nose = smoothstep(.1, .5, vGN.y) * smoothstep(1., .9, vGN.y); vec2 q = vec2(vGUv.x, .3 - vGUv.y), dx = dFdx(q) * gSharp, dy = dFdy(q) * gSharp; vec3 T = normalize(vec3(-vGN.z, 0., vGN.x) + vec3(1e-4)), U = normalize(vec3(0., 1., 0.) - vGN * vGN.y + vec3(0., 1e-4, 0.));
  float a = gNz(q, .83).b, b = gNz(q, .27).b, run = gNz(vec2(q.x, 1.3), 8.3).r, spot = gNz(vec2(q.x, 6.1), 3.1).g, near_ = smoothstep(.03, .006, gFoot);
  GMat m = gTex(S_concrete, q * 1.6, dx * 1.6, dy * 1.6); m.c *= gPourTone(q.x) * mix(.84, 1.06, a); m.c *= mix(1., .8, smoothstep(.45, .8, gNz(vec2(q.x, q.y * .2), 1.1).b) * smoothstep(1.1, .3, h)); // drips
  gCurbPaint(m, int(vColor.r * 255. / 80. + .5), q, h);
  // chips along the edge show the coarse stone inside; tyres leave long black scrapes below it
  float chip = smoothstep(.6, .72, b * .45 + a * .55) * nose * near_; if (chip > .01) { GMat s = gTex(S_gravel, q * 3., dx * 3., dy * 3.); m.c = mix(m.c, s.c * .75, chip * .7); m.r = mix(m.r, .95, chip); m.n = mix(m.n, s.n * 1.6, chip); }
  float scrape = smoothstep(.56, .74, gNz(vec2(q.x * .16, q.y * 5.), 1.9).b) * smoothstep(.4, .62, run * .55 + spot * .45) * smoothstep(.12, .35, h) * smoothstep(1.05, .8, h); m.c = mix(m.c, vec3(.05, .049, .047), scrape * .5); m.r = mix(m.r, .7, scrape);
  float foot_ = smoothstep(.5, .02, h + (a - .5) * .45), wetline = smoothstep(.34, .22, h + (spot - .5) * .3) * smoothstep(.4, .65, run * .5 + spot * .5); m.c = mix(m.c, m.c * vec3(.62, .57, .5), foot_ * .75); m.c *= 1. - .3 * wetline; ao *= mix(.72, 1., smoothstep(-.05, .45, h));
  float jo = gPour(q.x); m.c *= 1. - .7 * jo; bump = (T * m.n.x + U * m.n.y) * .55; m.n = vec2(0.); gWetten(m, spec, vG.xz, .8, 0.);`;
