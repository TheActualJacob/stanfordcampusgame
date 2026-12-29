/** Materials that only the landmarks use: patinated bronze, moving water, pool tiles, signs, lamps. */
import * as THREE from 'three';
import type { Game } from '../../core/types';
import { applySurface } from '../../materials/patch';
import { FINISHES, METALS } from '../../materials/glsl';
import { lampLit } from './lights';
import type { P2 } from './kit/builder';
import type { Look } from './materials';

const std = (name: string, o: THREE.MeshStandardMaterialParameters) => Object.assign(new THREE.MeshStandardMaterial(o), { name: `lm2-${name}` });
const page = () => typeof document !== 'undefined';

/** Hammered bronze gone green: dark in the hollows, pale verdigris on the ribs and where water runs. */
function patina(g: Game): Look {
  const m = std('patina', { color: 0xffffff, roughness: .5, metalness: .55, vertexColors: true, side: THREE.DoubleSide });
  applySurface(g, m, { id: 'lm2-patina', blocks: METALS + FINISHES, code: /* glsl */ `{
  vec4 a = fr_g(mtUv, mtDx, mtDy, .55), b = fr_g(mtUv.yx + 3.1, mtDx.yx, mtDy.yx, 1.6), c = fr_g(mtUv, mtDx, mtDy, .17); float rib = .5 + .5 * sin(mtUv.y * 58. + a.y * 9.);
  float old = smoothstep(.30, .72, b.w * .5 + a.z * .5 + (vColor.r - .5) * .7); vec3 raw = vec3(.085, .088, .058), green = mix(vec3(.060, .115, .085), vec3(.15, .26, .20), smoothstep(.35, .8, a.w * .6 + rib * .4)); mtS.c = mix(raw, green, .35 + .65 * old) * (.75 + .5 * a.y) / max(vColor.rgb, vec3(.05));
  mtS.n = (c.yz - .5) * .55 + (a.zy - .5) * .35 + vec2(0., cos(mtUv.y * 58. + a.y * 9.) * .16); mtS.r = mix(.36, .62, old) + (c.w - .5) * .2; mtMetal = mix(.8, .25, old); mtS.a = .7 + .3 * a.z; }` }, { weather: 0, porous: .25 });
  return { mat: m, data: 'color', cast: true, receive: true, far: [.09, .13, .1] };
}
/** Old dark statue bronze with polished ridges. */
function statue(g: Game): Look {
  const m = std('statue', { color: 0xffffff, roughness: .38, metalness: .85, vertexColors: true });
  applySurface(g, m, { id: 'lm2-statue', blocks: METALS, code: `{ vec4 a = fr_g(mtUv, mtDx, mtDy, .9), c = fr_g(mtUv, mtDx, mtDy, .21); mtS.c = mix(vec3(.085, .062, .042), vec3(.16, .115, .07), a.y) * mix(1., .75, a.w); mtS.n = (c.yz - .5) * .35 + (a.zy - .5) * .3; mtS.r = .30 + a.z * .28; mtS.a = .75 + .25 * c.y; }` }, { weather: 0, porous: .1 });
  return { mat: m, data: 'color', cast: true, receive: true, far: [.06, .045, .032] };
}
/** Small square blue pool tiles. */
function pooltile(g: Game): Look {
  const m = std('pooltile', { color: 0xffffff, roughness: .2, vertexColors: true });
  applySurface(g, m, { id: 'lm2-pooltile', blocks: '', code: `{ vec2 q = mtUv / .052, i = floor(q), f = q - i; vec2 e = min(f, 1. - f) * .052; vec3 h = fr_h3(ivec2(i), 2.); float show = 1. - smoothstep(.01, .05, mtFw), gr = (1. - smoothstep(.0015, .004, min(e.x, e.y))) * show; mtS.c = mix(mix(vec3(.10, .29, .34), vec3(.05, .20, .28), h.x) * (.75 + .5 * h.y), vec3(.42, .45, .43), gr); mtS.r = mix(.16, .8, gr); mtS.n = (h.yz - .5) * .06 * show; }` }, { weather: .2, porous: .3 });
  return { mat: m, data: 'color', cast: false, receive: true, far: [.09, .24, .3] };
}

/** Water in a basin. Vertex colour r: 0 calm .. 1 foam near the jets. */
function water(g: Game): Look {
  const m = std('water', { color: 0xffffff, roughness: .06, metalness: 0, transparent: true, opacity: .8, vertexColors: true, depthWrite: false });
  applySurface(g, m, { id: 'lm2-water', blocks: 'uniform float uLmTime;', uniforms: { uLmTime: g.env.uniforms.uTime }, code: /* glsl */ `{
  float t = uLmTime, foam = vColor.r; vec2 p = mtWp.xz; vec2 n = vec2(0.); float k = 1.; for (int i = 0; i < 5; i++) { float fi = float(i); vec2 d = vec2(cos(fi * 2.4 + .6), sin(fi * 2.4 + .6)); float w = 5.5 * k, ph = dot(p, d) * w + t * (2.1 + fi * .7) + fi * 3.; n += d * cos(ph) * .085 / sqrt(k); k *= 1.62; }
  vec4 r = fr_g(p + vec2(t * .11, -t * .07), dFdx(p), dFdy(p), 1.3), r2 = fr_g(p.yx + vec2(-t * .09, t * .13), dFdx(p.yx), dFdy(p.yx), .7); n += (r.yz - .5) * .5 + (r2.yz - .5) * (.4 + foam * 1.6);
  float fw = smoothstep(.05, .5, mtFw); mtS.n = n * (.35 + foam) * (1. - fw * .7); float f = smoothstep(.55, .95, foam * .75 + r.w * .35 + r2.z * .25); vec3 deep = vec3(.030, .150, .165), pale = vec3(.10, .30, .31); mtS.c = mix(mix(deep, pale, smoothstep(.3, .8, r.y) * .6 + foam * .4), vec3(.72, .78, .78), f * .8) / max(vColor.rgb, vec3(.02)); mtS.r = mix(.07, .5, f); mtF0 = .02; diffuseColor.a = mix(.66, .92, f); }` }, { weather: 0, porous: 0 });
  return { mat: m, data: 'color', cast: false, receive: true, far: [.05, .16, .18], order: 2 };
}
/** Falling sheets of water: streaks scroll down the v axis; vertex alpha sets how dense the sheet is. */
function curtain(g: Game): Look {
  const m = std('curtain', { color: 0xffffff, roughness: .25, transparent: true, vertexColors: true, depthWrite: false, side: THREE.DoubleSide });
  applySurface(g, m, { id: 'lm2-curtain', blocks: 'uniform float uLmTime;', uniforms: { uLmTime: g.env.uniforms.uTime }, code: /* glsl */ `{
  float t = uLmTime; vec2 q = vec2(mtUv.x, mtUv.y + t * 2.3), k1 = vec2(3.2, .5), k2 = vec2(8., 1.1); vec4 a = fr_g(q * k1, mtDx * k1, mtDy * k1, 1.3), b = fr_g((q + vec2(.3, t * .9)) * k2, mtDx * k2, mtDy * k2, 1.1); float s = smoothstep(.45, .72, a.y * .55 + b.z * .5);
  mtS.c = vec3(.78, .84, .86) / max(vColor.rgb, vec3(.05)); mtS.n = (b.yz - .5) * .8; mtS.r = .3; mtEmit = vec3(.02) * s; diffuseColor.a = clamp(vColor.a * (.10 + .75 * s), 0., 1.); }` }, { weather: 0, porous: 0 });
  return { mat: m, data: 'color', cast: false, receive: false, far: null, order: 3 };
}

/** Plain signs: every text is drawn once into a shared atlas. */
const SIGN_W = 2048, SIGN_H = 1024, ROWS = 16; export interface SignBox { u0: number; v0: number; u1: number; v1: number; ratio: number }
const signs = new Map<string, SignBox>(); let atlas: HTMLCanvasElement | null = null, atlasTex: THREE.CanvasTexture | null = null, penX = 0, penRow = 0;
/** Place of a text in the atlas (0..1). White letters on black = coverage. `ratio` is width over height of the box. */
export function signBox(text: string, font = '600 44px "Source Serif 4 Variable", Georgia, serif', spacing = 2): SignBox {
  const k = text + font, old = signs.get(k); if (old) return old; const h = SIGN_H / ROWS; if (!page()) return { u0: 0, v0: 0, u1: 1, v1: 1, ratio: text.length * .55 };
  if (!atlas) { atlas = document.createElement('canvas'); atlas.width = SIGN_W; atlas.height = SIGN_H; const c = atlas.getContext('2d')!; c.fillStyle = '#000'; c.fillRect(0, 0, SIGN_W, SIGN_H); }
  const c = atlas.getContext('2d')!; c.font = font; c.letterSpacing = `${spacing}px`; const w = Math.min(SIGN_W, Math.ceil(c.measureText(text).width) + 20); if (penX + w > SIGN_W) { penX = 0; penRow++; if (penRow >= ROWS) throw new Error('landmarks2: sign atlas is full'); }
  c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.fillText(text, penX + 10, (penRow + .52) * h);
  const box = { u0: penX / SIGN_W, u1: (penX + w) / SIGN_W, v0: 1 - (penRow + 1) / ROWS, v1: 1 - penRow / ROWS, ratio: w / h }; penX += w; signs.set(k, box); if (atlasTex) atlasTex.needsUpdate = true; return box;
}
/** Letters cut from the atlas; the vertex colour is their colour. */
function sign(g: Game): Look {
  signBox(' '); if (page() && !atlasTex) { atlasTex = new THREE.CanvasTexture(atlas!); atlasTex.anisotropy = g.assets.maxAniso; }
  const m = lampLit(g, std('sign', { color: 0xffffff, roughness: .5, metalness: .2, vertexColors: true, alphaMap: atlasTex, alphaTest: .35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); return { mat: m, data: 'color', cast: false, receive: true, far: null };
}
/** Small lamps: warm glass that glows in the evening. */
function lamp(g: Game): Look {
  const m = std('lamp', { color: 0xf3ead6, roughness: .35, emissive: 0xffc27a, emissiveIntensity: 1 }), n = g.env.uniforms.uNight;
  m.onBeforeCompile = s => { s.uniforms.uNight = n; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= .03 + 5. * uNight;'); }; m.customProgramCacheKey = () => 'lm2-lamp';
  return { mat: m, data: null, cast: false, receive: false, far: [.7, .62, .5] };
}

/** Playing field: mown stripes, worn middle, painted lines. uv = field metres along and across, from the centre. */
function turf(g: Game): Look {
  const m = std('turf', { color: 0xffffff, roughness: .95, vertexColors: true });
  lampLit(g, applySurface(g, m, { id: 'lm2-turf', blocks: '', code: /* glsl */ `{
  vec2 p = mtUv; float w = max(mtFw, .001); vec4 a = fr_g(p, mtDx, mtDy, 23.), b = fr_g(p.yx, mtDx.yx, mtDy.yx, 3.7), c = fr_g(p, mtDx, mtDy, .61), e = fr_g(p, mtDx, mtDy, .13); float X = abs(p.x), Y = abs(p.y);
  float bands = smoothstep(-.12, .12, sin(p.x * 3.14159 / 4.572)) * step(X, 54.9), worn = smoothstep(.45, .8, a.y * .5 + b.z * .5) * exp(-Y * Y / 160.) * step(X, 46.) * .55; vec3 grass = mix(vec3(.045, .098, .022), vec3(.065, .125, .032), bands) * (.75 + .5 * c.y) * (.7 + .6 * e.z); grass *= mix(vec3(1.), vec3(1.25, 1.08, .9), smoothstep(.4, .75, a.w)); mtS.c = mix(grass, vec3(.14, .13, .06) * (.7 + .5 * c.z), worn);
  // end zones, apron, lines
  float paint = 0.; vec3 pc = vec3(.72, .73, .71); if (X > 45.72 && X < 54.86 && Y < 24.38) mtS.c = mix(mtS.c, vec3(.20, .022, .026) * (.75 + .5 * c.y), .82);
  #define LN(d, h) (1. - smoothstep((h) - w * .5, (h) + w * .5, abs(d))) * min(1., (h) * 2.5 / w)
  float inY = step(Y, 24.4), inX = step(X, 45.8); paint = max(paint, LN(Y - 25.3, .92) * step(X, 56.7)); paint = max(paint, LN(X - 55.78, .92) * step(Y, 26.2));
  float yd = abs(fract(p.x / 4.572 + .5) - .5) * 4.572; paint = max(paint, LN(yd, .055) * inY * inX); float y1 = abs(fract(p.x / .9144 + .5) - .5) * .9144; float ht = max(max(LN(Y - 6.1, .3), LN(Y - 24.0, .3)), 0.); paint = max(paint, LN(y1, .05) * ht * inX * (1. - smoothstep(.08, .3, w)));
  float rub = .72 + .28 * smoothstep(.3, .6, c.w * .6 + e.y * .4); mtS.c = mix(mtS.c, pc * (.85 + .2 * e.y), paint * rub * .92); mtS.r = .92; mtS.n = (e.yz - .5) * .5 * (1. - smoothstep(.02, .08, w)) + (c.yz - .5) * .25; mtS.a = .75 + .25 * e.y; }` }, { weather: 0, porous: .8 })); return { mat: m, data: 'color', cast: false, receive: true, far: [.06, .12, .032] };
}
/** Rows of tip-up seats drawn as strips: v 0..1 = back rest, cut into single seats; v 2..3 = seat pan. uv.x in metres. Vertex colour = plastic colour. */
function seats(g: Game): Look {
  const m = std('seats', { color: 0xffffff, roughness: .5, vertexColors: true, side: THREE.DoubleSide, alphaTest: .5 });
  lampLit(g, applySurface(g, m, { id: 'lm2-seats', blocks: '', code: /* glsl */ `{
  float P = .53, u = mtUv.x / P, i = floor(u), x = (u - i - .5) * P, v = mtUv.y, far = smoothstep(.05, .16, mtFw); vec3 h = fr_h3(ivec2(int(i), int(floor(mtWp.y * 3.))), 1.); float bk = step(v, 1.5), t = bk > .5 ? v : v - 2.; vec2 q = vec2(abs(x), bk > .5 ? t * .46 : .23); vec2 half_ = vec2(.232, .23); vec2 r = max(vec2(q.x, abs(q.y - .23)) - half_ + .06, 0.); float d = length(r) - .06;
  diffuseColor.a = mix(step(d, 0.), 1., max(far, 1. - bk)); float up = bk < .5 && h.x < .0 ? 1. : 0.; mtS.c = vec3(.82 + .28 * h.y) * mix(1., .8, up); mtS.c *= mix(vec3(1.), vec3(1.25, 1.35, 1.4), smoothstep(.7, 1., h.z) * .35); float ed = smoothstep(-.03, 0., d); mtS.c *= mix(1. - .3 * ed, .86, far); if (bk < .5) mtS.c *= mix(1. - .8 * step(.238, abs(x)), .92, far); mtS.n = vec2(-x * 1.6, bk > .5 ? (t - .5) * .5 : 0.) * (1. - far); mtS.c *= bk > .5 ? mix(.34, 1.06, smoothstep(.0, .8, t)) : .62; mtS.r = .5 + .3 * h.z; mtF0 = .03; }` }, { weather: .15, porous: .1 })); return { mat: m, data: 'color', cast: true, receive: true, far: [.9, .9, .9] };
}
/** Floodlight glass: glaring at night. */
function flood(g: Game): Look {
  const m = std('flood', { color: 0xc9ced2, roughness: .2, emissive: 0xe8f1ff, emissiveIntensity: 1 }), n = g.env.uniforms.uNight; m.onBeforeCompile = s => { s.uniforms.uNight = n; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 9. * smoothstep(.15, .6, uNight);'); }; m.customProgramCacheKey = () => 'lm2-flood'; return { mat: m, data: null, cast: false, receive: false, far: [.6, .63, .66] };
}
/** Scoreboard picture. uv 0..1. */
function screen(g: Game): Look {
  let map: THREE.CanvasTexture | null = null; if (page()) { const c = document.createElement('canvas'); c.width = 1024; c.height = 420; const x = c.getContext('2d')!; x.fillStyle = '#05070a'; x.fillRect(0, 0, 1024, 420); const T = (s: string, px: number, py: number, f: string, col: string, al: CanvasTextAlign = 'center') => { x.font = f; x.fillStyle = col; x.textAlign = al; x.fillText(s, px, py); }; const B = '800 {}px "Inter Variable", Helvetica, Arial, sans-serif', F = (n: number) => B.replace('{}', String(n)); x.fillStyle = '#5e1518'; x.fillRect(24, 24, 300, 372); x.fillStyle = '#1b2a44'; x.fillRect(700, 24, 300, 372); T('HOME', 174, 92, F(54), '#f4efe6'); T('GUEST', 850, 92, F(54), '#f4efe6'); T('24', 174, 300, F(210), '#fff'); T('17', 850, 300, F(210), '#fff'); T('4:32', 512, 180, F(132), '#ffc34d'); T('3RD QUARTER', 512, 244, F(40), '#e8e4da'); T('2 & 7   BALL ON 34', 512, 322, F(36), '#9fc4e8'); T('GO FOR A RUN', 512, 380, F(30), '#8d949c'); map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; }
  const m = std('screen', { color: 0x0a0b0d, roughness: .35, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .75 }); return { mat: m, data: null, cast: false, receive: true, far: [.05, .05, .06] };
}

/** Loose pale gravel: rounded stones about 2 cm wide. */
function gravel(g: Game): Look {
  const m = std('gravel', { color: 0xffffff, roughness: .95, vertexColors: true });
  lampLit(g, applySurface(g, m, { id: 'lm2-gravel', blocks: '', code: /* glsl */ `{
  float P = .024, show = 1. - smoothstep(.006, .022, mtFw); vec2 q = mtUv / P, b = floor(q); float d1 = 9., d2 = 9.; vec3 hb = vec3(.5); vec2 pb = vec2(0.); if (show > .01) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = b + vec2(i, j); vec3 h = fr_h3(ivec2(c), 3.); vec2 p = c + .5 + (h.xy - .5) * .85; float d = length((q - p) * vec2(1., .8 + .5 * h.z)); if (d < d1) { d2 = d1; d1 = d; hb = h; pb = q - p; } else if (d < d2) d2 = d; }
  vec4 a = fr_g(mtUv, mtDx, mtDy, 9.3), a2 = fr_g(mtUv.yx, mtDx.yx, mtDy.yx, 3.1), e = fr_g(mtUv + a.yz * .3, mtDx, mtDy, .83); e = mix(e, vec4(.5), smoothstep(.01, .05, mtFw)); float gap = smoothstep(.0, .22, d2 - d1); vec3 st = mix(vec3(.40, .345, .275), vec3(.55, .49, .41), hb.x); st = mix(st, vec3(.42, .33, .27), step(.86, hb.y)); st *= .7 + .5 * hb.z; vec3 mean = vec3(.365, .315, .25); mtS.c = mix(mean, st * mix(.28, 1., gap), show) * (.72 + .3 * a.y + .26 * a2.z) * (.92 + .16 * e.z); mtS.n = pb * 1.5 * show * gap + (a2.yz - .5) * .25 + (e.yz - .5) * .4; mtS.a = mix(.86, .45 + .55 * gap, show); mtS.r = .95; }` }, { weather: 0, porous: 1 })); return { mat: m, data: 'color', cast: false, receive: true, far: [.4, .365, .315] };
}
/** Glass mosaic pictures, eight invented scenes in one atlas (4 x 2). uv from `mosaicUv`. */
export const mosaicUv = (i: number, u: number, v: number): P2 => [((i % 4) + .01 + u * .98) / 4, 1 - (Math.floor((i % 8) / 4) + .99 - v * .98) / 2];
function mosaic(g: Game): Look {
  let map: THREE.CanvasTexture | null = null; if (page()) { const W = 176, H = 92, c = document.createElement('canvas'); c.width = W * 4; c.height = H * 2; const x = c.getContext('2d')!; let s = 77; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, P = (col: string, p: number[]) => { x.fillStyle = col; x.beginPath(); for (let i = 0; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.fill(); }, O = (col: string, a: number, b: number, r: number, q = r) => { x.fillStyle = col; x.beginPath(); x.ellipse(a, b, r, q, 0, 0, 7); x.fill(); };
    const man = (X: number, Y: number, h: number, col: string, col2: string, arm: number) => { P(col, [X - h * .1, Y - h * .8, X + h * .1, Y - h * .8, X + h * .2, Y, X - h * .18, Y]); P(col2, [X - h * .1, Y - h * .78, X + h * .02, Y - h * .8, X + h * .16, Y - h * .3, X + h * .1, Y - h * .1, X - h * .02, Y - h * .4]); x.strokeStyle = '#b98660'; x.lineWidth = h * .06; x.beginPath(); x.moveTo(X + h * .08, Y - h * .7); x.lineTo(X + h * .26 * arm, Y - h * (.72 + .12 * arm)); x.stroke(); O('#b98660', X, Y - h * .89, h * .075, h * .09); O('#4a2d1c', X, Y - h * .94, h * .08, h * .06); };
    for (let i = 0; i < 8; i++) { x.save(); x.translate((i % 4) * W, Math.floor(i / 4) * H); x.beginPath(); x.rect(0, 0, W, H); x.clip(); const G = x.createLinearGradient(0, 0, 0, H * .7); G.addColorStop(0, ['#3f6f9c', '#5a86a6', '#c9a75a', '#35648f'][i % 4]); G.addColorStop(1, ['#d9c89a', '#cfd3bd', '#e6cf8d', '#c9d2c4'][i % 4]); x.fillStyle = G; x.fillRect(0, 0, W, H); if (i % 4 !== 2) { P('#6d86a0', [0, 50, 30, 36, 62, 48, 96, 30, 130, 46, 176, 34, 176, 64, 0, 64]); P('#7b8a52', [0, 58, 50, 50, 110, 58, 176, 49, 176, 92, 0, 92]); } P(['#a58b52', '#8a7a4c', '#8f6f45', '#a18d5e'][i % 4], [0, 72, 176, 68, 176, 92, 0, 92]);
      if (i === 0 || i === 5) { for (let k = 0; k < 6; k++) { P('#e9ddc0', [52 + k * 13, 34, 57 + k * 13, 34, 57 + k * 13, 71, 52 + k * 13, 71]); P('#b7a680', [55.5 + k * 13, 34, 57 + k * 13, 34, 57 + k * 13, 71, 55.5 + k * 13, 71]); } P('#e2d3ae', [47, 27, 128, 27, 128, 34, 47, 34]); P('#d6c293', [45, 27, 87, 13, 130, 27]); P('#cdbb8e', [44, 71, 131, 71, 134, 76, 41, 76]); }
      if (i === 1 || i === 4 || i === 6) { const n = i === 4 ? 5 : 3; for (let k = 0; k < n; k++) man(30 + k * (118 / (n - 1)), 80 + (k % 2) * 5, 54 + (k % 3) * 4, ['#8c2f2a', '#2f5574', '#c2a24a', '#5d6e3a', '#7a4a6a'][(k + i) % 5], ['#d8c79a', '#b5552f', '#e6dcc0'][(k + i) % 3], k % 2 ? -1 : 1); }
      if (i === 2) { O('#f2dc97', 118, 26, 13); for (let k = 0; k < 7; k++) { x.strokeStyle = k % 2 ? '#2f6a83' : '#5f9cab'; x.lineWidth = 5; x.beginPath(); for (let q = 0; q <= 176; q += 6) x.lineTo(q, 56 + k * 6 + Math.sin(q * .09 + k) * 2.4); x.stroke(); } P('#6b3a22', [44, 54, 116, 54, 104, 66, 56, 66]); P('#eadfc3', [78, 12, 106, 40, 80, 50]); P('#c9b58a', [75, 16, 74, 50, 52, 48]); }
      if (i === 3 || i === 7) { for (const [X, Y, r] of [[34, 38, 20], [142, 34, 22], [118, 46, 13]]) { P('#5a3a22', [X - 3, Y, X + 3, Y, X + 4, 80, X - 4, 80]); for (let k = 0; k < 12; k++) O(['#3f5a2c', '#5d7a38', '#2f4726'][k % 3], X + (R() - .5) * r * 1.8, Y + (R() - .5) * r * 1.4, r * .42); } man(80, 82, 52, i === 3 ? '#2f5574' : '#c2a24a', '#d8c79a', 1); if (i === 7) man(104, 84, 48, '#8c2f2a', '#e6dcc0', -1); } x.restore(); }
    const im = x.getImageData(0, 0, c.width, c.height), d = im.data; for (let k = 0; k < d.length; k += 4) { const n = .78 + R() * .42; d[k] *= n; d[k + 1] *= n * (.96 + R() * .08); d[k + 2] *= n * (.94 + R() * .12); } x.putImageData(im, 0, 0); map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.magFilter = THREE.NearestFilter; map.anisotropy = 8; }
  const m = lampLit(g, std('mosaic', { color: 0xd8d8d8, roughness: .62, map })); return { mat: m, data: null, cast: false, receive: true, far: [.3, .3, .24] };
}

/** Clipped evergreen hedge: overlapping small leaves over dark gaps. Loose `leaf` cards break up its outline. */
function hedge(g: Game): Look {
  const m = std('hedge', { color: 0xffffff, roughness: .7, vertexColors: true });
  applySurface(g, m, { id: 'lm2-hedge', blocks: '', code: /* glsl */ `{ vec3 col = vec3(.012, .02, .007); vec2 nn = vec2(0.); float hh = 0.; for (int k = 0; k < 3; k++) { float S = .030 + .006 * float(k); vec2 q = (mtUv + vec2(float(k) * .37, float(k) * .81)) / S, i = floor(q); vec3 h = fr_h3(ivec2(i), 3. + float(k)); vec2 f = q - i - .5 - (h.xy - .5) * .4; float a = h.z * 6.283, c = cos(a), s = sin(a); f = vec2(c * f.x + s * f.y, c * f.y - s * f.x); float d = length(f * vec2(1.15, 2.1)); float on = 1. - smoothstep(.44, .5, d); col = mix(col, mix(vec3(.028, .062, .014), vec3(.085, .15, .038), h.x * .6 + .4 * h.y) * (.72 + .28 * smoothstep(0., .06, abs(f.y))) * (.55 + .22 * float(k)), on); nn = mix(nn, (h.xy - .5) * 1.1, on); hh = max(hh, on * (.4 + .3 * float(k))); }
  float show = 1. - smoothstep(.012, .06, mtFw); vec4 b = fr_g(mtUv, mtDx, mtDy, 1.3); mtS.c = mix(vec3(.040, .078, .020), col, show) * (.75 + .5 * b.x); mtS.n = nn * show * .7 + (b.yz - .5) * .5; mtS.r = .62; mtS.a = mix(.7, .35 + .65 * hh, show); }` }, { weather: 0, porous: .1 });
  return { mat: m, data: 'color', cast: true, receive: true, far: [.040, .078, .020] };
}
/** Open wire mesh of the radio dish: uv = metres along the ring and out along a rib. Fades to an even veil with distance. */
function dishmesh(g: Game): Look {
  const m = std('dishmesh', { color: 0xffffff, roughness: .55, metalness: .3, transparent: true, vertexColors: true, depthWrite: false, side: THREE.DoubleSide });
  applySurface(g, m, { id: 'lm2-dishmesh', blocks: '', code: /* glsl */ `{ vec2 q = mtUv / vec2(.24, .24), w = max(fwidth(q), vec2(1e-4)), e = abs(fract(q) - .5); float far = clamp(max(w.x, w.y) * 1.6 - .25, 0., 1.); vec2 ln = 1. - smoothstep(vec2(.055), vec2(.055) + w, .5 - e); vec2 q2 = mtUv / vec2(1.2, 1.15), w2 = max(fwidth(q2), vec2(1e-4)), e2 = abs(fract(q2) - .5); vec2 l2 = 1. - smoothstep(vec2(.03), vec2(.03) + w2, .5 - e2); float cov = mix(max(ln.x, ln.y) * .62, .24, far); cov = max(cov, max(l2.x, l2.y) * mix(.95, .3, clamp(max(w2.x, w2.y) * 2. - .3, 0., 1.))); mtS.c = vec3(.60, .60, .57) / max(vColor.rgb, vec3(.05)); mtS.r = .6; diffuseColor.a = cov; }` }, { weather: 0, porous: 0 });
  return { mat: m, data: 'color', cast: false, receive: false, far: null, order: 1 };
}
/** Yellow warning tiles with raised domes along a platform edge. */
function tactile(g: Game): Look {
  const m = std('tactile', { color: 0xffffff, roughness: .75, vertexColors: true });
  lampLit(g, applySurface(g, m, { id: 'lm2-tactile', blocks: '', code: /* glsl */ `{ vec2 q = mtUv / .06, f = fract(q) - .5; float d = length(f), show = 1. - smoothstep(.015, .05, mtFw), dome = (1. - smoothstep(.2, .3, d)) * show; vec2 t = fract(mtUv / vec2(.61, .61)); float seam = step(min(min(t.x, 1. - t.x), min(t.y, 1. - t.y)), .008) * show; vec4 g1 = fr_g(mtUv, mtDx, mtDy, 1.7), g2 = fr_g(mtUv, mtDx, mtDy, .4); mtS.c = mix(vec3(.62, .36, .045), vec3(.70, .44, .07), g1.x) * (.78 + .3 * g2.y) * (1. - .55 * seam) * (1. - .28 * smoothstep(.55, .8, g1.w)); float ring = smoothstep(.12, .24, d) * (1. - smoothstep(.24, .32, d)); mtS.n = -normalize(f + 1e-5) * ring * show * -.9 + (g2.yz - .5) * .2; mtS.r = .7 + .15 * g1.z; mtS.a = 1. - .35 * ring * show; }` }, { weather: .5, porous: .6 })); return { mat: m, data: 'color', cast: false, receive: true, far: [.55, .33, .05] };
}
/** Red obstruction light. */
function beacon(g: Game): Look { const m = std('beacon', { color: 0x7a1510, roughness: .3, emissive: 0xff2210, emissiveIntensity: 1 }), n = g.env.uniforms.uNight, t = g.env.uniforms.uTime; m.onBeforeCompile = s => { s.uniforms.uNight = n; s.uniforms.uBcTime = t; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; uniform float uBcTime;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= .1 + 14. * uNight * (.25 + .75 * smoothstep(-.2, .5, sin(uBcTime * 2.6)));'); }; m.customProgramCacheKey = () => 'lm2-beacon'; return { mat: m, data: null, cast: false, receive: false, far: [.5, .05, .03] }; }
/** Signs that make their own light, coloured by vertex. `glow` = [by day, at night]; bulbs chase along u. */
function luminous(g: Game, name: string, glow: [number, number], chase: boolean): Look {
  const m = std(name, { color: 0xffffff, roughness: .35, vertexColors: true }), u = g.env.uniforms; m.onBeforeCompile = s => { s.uniforms.uNight = u.uNight; s.uniforms.uNeonTime = u.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGlowUv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlowUv = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; uniform float uNeonTime; varying vec2 vGlowUv;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nfloat glowK = mix(${glow[0].toFixed(2)}, ${glow[1].toFixed(2)}, smoothstep(.1, .6, uNight)); ${chase ? 'glowK *= .35 + .65 * step(.34, fract(vGlowUv.x / 3. - floor(uNeonTime * 7.) / 3.));' : ''} totalEmissiveRadiance += vColor.rgb * glowK;`); }; m.customProgramCacheKey = () => `lm2-lum-${name}`;
  return { mat: m, data: 'color', cast: false, receive: true, far: [.5, .4, .3] };
}
const neon = (g: Game) => luminous(g, 'neon', [.5, 7], false), bulbs = (g: Game) => luminous(g, 'bulbs', [.25, 7], true), lightbox = (g: Game) => luminous(g, 'lightbox', [.12, 1.5], false);
/** Single leaves and petals, coloured by vertex. */
function leaf(): Look { return { mat: std('leaf', { color: 0xffffff, roughness: .6, vertexColors: true, side: THREE.DoubleSide }), data: 'color', cast: false, receive: true, far: null }; }

export const SPECIAL: Record<string, (g: Game) => Look> = { patina, statue, pooltile, water, curtain, sign, lamp, turf, seats, flood, screen, gravel, mosaic, hedge, leaf, dishmesh, tactile, beacon, neon, bulbs, lightbox };
