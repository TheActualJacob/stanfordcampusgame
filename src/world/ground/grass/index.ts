/**
 * Grass, seed heads, flowers, leaves and pebbles around the camera. World-anchored tiles are picked on the CPU (view cone, coarse cover map); everything else happens in the vertex shader:
 * height from the terrain texture, exact edges from the cover map, colour from the same tone functions as the ground below.
 */
import * as THREE from 'three';
import type { Game } from '../../../core/types';
import type { GroundLooks } from '../materials';
import { lean } from '../materials/lean';
import { COARSE, COVER_SIZE } from '../materials/fields';
import { TONE_GLSL } from '../materials/glsl/common';
import { HEIGHT_GLSL } from '../materials/glsl/height';
import { KERB_LOOKUP_GLSL } from '../materials/glsl/kerb';
import { KINDS, type Kind } from './kinds';
import { FLOWER, makeTile, ROSETTE } from './tiles';

const TILE = COVER_SIZE / COARSE, DENSITY = { low: 0.25, medium: 0.55, high: 1, ultra: 1.5 }, REACH = { low: 0.6, medium: 0.8, high: 1, ultra: 1.2 };
/** Share of items still standing at distance d. */
const fall = (k: Kind, reach: number, d: number) => { const t = Math.max(0, Math.min(1, (reach - d) / (reach * 0.4))); return (t * t * (3 - 2 * t)) / (1 + (d / k.half) ** 2); };

/** Pulls p onto the nearest border between something growing and something hard, and gives the direction into the green. Returns 0 when there is none within about a metre and a half. */
const BORDER_GLSL = /* glsl */`
float gSoft(vec2 p, float lod) { vec4 c = textureLod(gCover, (p - gCoverRect.xy) * gCoverRect.z, lod); return c.r + c.g; }
/** Is there a border within reach? One read. */
bool gRim(vec2 p) { float s = gSoft(p, 4.); return s > .02 && s < .98; }
float gBorder(inout vec2 p, out vec2 in_) {
  // from a blurred map down to the sharp one, one step along the slope each time
  in_ = vec2(0., 1.); for (int i = 0; i < 5; i ++) {
    float lod = float(max(0, 3 - i)), e = i == 0 ? .8 : i == 1 ? .4 : i == 2 ? .2 : .12, a = gSoft(p + vec2(e, 0.), lod), b = gSoft(p - vec2(e, 0.), lod), c = gSoft(p + vec2(0., e), lod), d = gSoft(p - vec2(0., e), lod), m = (a + b + c + d) * .25; vec2 g = vec2(a - b, c - d) / (2. * e); float l = length(g);
    if (i == 0 && l < .05) return 0.; if (l < (i == 0 ? .05 : .15)) continue; in_ = g / l; p -= in_ * clamp((m - .5) / l, i == 0 ? -1.6 : -.6, i == 0 ? 1.6 : .6);
  }
  return step(abs(gSoft(p, 0.) - .5), .35);
}`;

const VERT = (k: Kind, reach: number) => /* glsl */`
  vec4 R = vec4(root.zw, shape.zw); float seed = tile.z, t = position.y; vec2 q = root.xy; if (mod(seed, 2.) >= 1.) q.x = 1. - q.x; if (mod(floor(seed / 2.), 2.) >= 1.) q.y = 1. - q.y; if (seed >= 4.) q = q.yx;
  vec2 P = tile.xy + q * ${TILE.toFixed(4)}, w = (P - G_X0) / G_SIZE; vec4 cov = textureLod(gCover, (P - gCoverRect.xy) * gCoverRect.z, 0.);
  float want = 0., H = .05, W = .003, bend = .4, sway = .5, flat_ = 0., y0 = gGroundY(P) + cov.b * .5, dist = distance(vec3(P.x, y0, P.y), cameraPosition); vec3 col = vec3(.2); vec4 cell = vec4(0., 0., 1., 1.); float aim = 0., spread = 6.2832, turf = smoothstep(.2, .4, min(cov.r, cov.g));
  float edge_ = smoothstep(${reach.toFixed(2)}, ${(reach * 0.6).toFixed(2)}, dist), thin = edge_ / (1. + (dist / ${k.half.toFixed(2)}) * (dist / ${k.half.toFixed(2)}));
  float grow = 0.; vT = t; vCell = vec4(0.).xy; vCol = col; bool may = ${k.may}; // most candidates stand where nothing of their kind grows: no more work for those
  if (may) {
  vec4 nA = textureLod(gNoise, P / 173., 2.), nB = textureLod(gNoise, gUvB(P), 0.), nC = textureLod(gNoise, gUvC(P, nB), 0.), sp = textureLod(gSplat, w, 0.); vec3 mac = textureLod(gMacro, w, 0.).rgb;
  float green = smoothstep(.42, .62, sp.r + (nB.g - .5) * .34 + (nC.b - .5) * .22), apron = step(.05, cov.b), bare = smoothstep(.5, .72, sp.g * .55 + (nB.b - .5) * .5 + (nC.g - .5) * .45 + .12), dry = (1. - green) * (1. - .85 * bare) * (1. - .85 * smoothstep(.42, .78, sp.b * .9 + (nB.r - .5) * .55 + (nC.r - .5) * .35)), thirst = max(smoothstep(.72, .9, nB.r * .55 + nC.g * .5) * (1. - .8 * smoothstep(.6, .9, sp.r)), 1. - smoothstep(.2, .44, sp.r)), bed = smoothstep(.12, .3, cov.a);
  ${k.id === 'field' || k.id === 'oat' ? `vec4 soft = textureLod(gCover, (P - gCoverRect.xy) * gCoverRect.z, 3.2);
  // tall growth needs open, unwatered land around it; yards, verges, strips and everything beside a path or road is mown
  float tall = smoothstep(.55, .98, soft.g) * smoothstep(.7, .95, textureLod(gCover, (P - gCoverRect.xy) * gCoverRect.z, 6.5).g) * smoothstep(.26, .1, textureLod(gSplat, w, 3.).r) * smoothstep(.25, .75, nA.b * .5 + nB.r * .5);` : ''}
  ${k.glsl}
  grow = smoothstep(0., .16, want * thin - R.x) * gCoverRect.w; vCell = cell.xy + vec2(shape.x, ${k.atlas ? '1. - ' : ''}shape.y) * cell.zw; vCol = col;
  }
  if (grow <= .0) { transformed = vec3(P.x, y0 - 50., P.y); objectNormal = vec3(0., 1., 0.); }
  else {
    float a = aim + (R.y - .5) * spread, ca = cos(a), sa = sin(a); vec3 side = vec3(ca, 0., sa), lean = vec3(-sa, 0., ca); W *= mix(1., 2.1, 1. - sqrt(thin)); W = max(W, dist * gPixel * ${k.id === 'field' || k.id === 'lawn' || k.id === 'edge' ? '.62' : '0.'}); H *= mix(.35, 1., grow);
    if (flat_ > .5) { vec3 o = side * position.x * W * 2. + lean * position.z * W * 2.; transformed = vec3(P.x, y0 + .003, P.y) + o * grow + vec3(0., position.y * H * mix(.5, 1.2, R.y) * grow + (position.x * (R.z - .5) + position.z * (R.w - .5)) * H * .5 * grow + H * .12, 0.); objectNormal = normalize(vec3(position.x * -.7 * ca + .3 * (R.z - .5), 1., position.x * -.7 * sa + .3 * (R.w - .5))); }
    else {
      vec2 wd = uWind.xz; float gust = textureLod(gNoise, P / 23. - uTime * wd * .012, 2.).r - .35, flut = sin(uTime * (3.5 + R.z * 2.5) + R.y * 40.) * .12; vec3 push = vec3(wd.x, 0., wd.y) * .11 * sway * (gust + flut); vec2 away = P - gPush.xy; float press = smoothstep(gPush.z, gPush.z * .5, length(away)) * step(${k.id === 'lawn' ? '1.' : '0.'}, 0.);
      push += vec3(away.x, 0., away.y) / max(length(away), .05) * press * .9; vec3 b = lean * bend * (R.z * .7 + .3) + push; float s = t * t; vec3 c = vec3(0., t, 0.) + b * s; c.y *= 1. / sqrt(1. + dot(b, b) * s); transformed = vec3(P.x, y0 - .004, P.y) + c * H + side * position.x * W ${k.item === FLOWER || k.item === ROSETTE ? '+ lean * position.z * W' : ''};
      objectNormal = normalize(vec3(0., 1., 0.) + side * position.x * .13 + lean * .1); }
  }`;

interface Level { geo: THREE.InstancedBufferGeometry; mesh: THREE.Mesh; tiles: Float32Array; attr: THREE.InstancedBufferAttribute; from: number; n: number; cap: number }

export class Grass {
  readonly group = new THREE.Group(); private kinds: { kind: Kind; reach: number; levels: Level[]; material: THREE.Material }[] = []; private pixel = { value: 0.001 }; private push = { value: new THREE.Vector3(0, 0, 0.5) };
  private frustum = new THREE.Frustum(); private m = new THREE.Matrix4(); private seen: { d: number; x: number; z: number; o: number; seed: number }[] = []; private ball = new THREE.Sphere(new THREE.Vector3(), TILE * 0.75 + 0.5);

  constructor(private g: Game, private looks: GroundLooks) {
    const q = g.settings.quality ?? 'high'; this.group.name = 'grass'; this.group.matrixAutoUpdate = false;
    for (const kind of KINDS) {
      if (q === 'low' && kind.id !== 'lawn' && kind.id !== 'field') continue;
      const reach = kind.reach * REACH[q], n = Math.max(1, Math.round(kind.density * DENSITY[q] * TILE * TILE)), seedOf = 7 + kind.id.length * 31 + kind.id.charCodeAt(0), full = makeTile(kind.item, n, seedOf), simple = kind.far ? makeTile(kind.far.item, n, seedOf) : full, material = this.material(kind, reach), levels: Level[] = [];
      for (let l = 0; l < kind.levels; l++) {
        const tile = kind.far && l >= kind.far.level ? simple : full;
        const from = l === 0 ? 0 : reach * (l / kind.levels) ** 1.6, cap = 16 + Math.ceil((Math.PI * (reach + TILE) ** 2) / (TILE * TILE)), tiles = new Float32Array(cap * 3), attr = new THREE.InstancedBufferAttribute(tiles, 3); attr.setUsage(THREE.DynamicDrawUsage);
        const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', tile.position); geo.setAttribute('normal', tile.position); /* unused, but without one three shades flat */ geo.setAttribute('root', tile.root); geo.setAttribute('shape', tile.shape); geo.setAttribute('tile', attr); geo.setIndex(tile.index); geo.setDrawRange(0, Math.min(n, Math.ceil(n * fall(kind, reach, from) + 1)) * tile.per); geo.instanceCount = 0;
        const mesh = new THREE.Mesh(geo, material); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.matrixAutoUpdate = false; mesh.name = `grass:${kind.id}:${l}`; mesh.visible = false; if (kind.upright) { mesh.renderOrder = -1 - l * 0.01; mesh.userData.treatAsOpaque = true; /* for N8AO */ } this.group.add(mesh); levels.push({ geo, mesh, tiles, attr, from, n: 0, cap });
      }
      this.kinds.push({ kind, reach, levels, material });
    }
  }

  private material(k: Kind, reach: number): THREE.Material {
    const m = new THREE.MeshStandardMaterial({ roughness: k.id === 'pebble' || k.id === 'clip' ? 0.95 : 0.82, metalness: 0, side: THREE.DoubleSide, alphaTest: k.atlas ? 0.4 : 0 });
    // Blades are thinner than what ambient occlusion can resolve and would turn black. They are drawn after the opaque world, far to near, and leave no depth, so occlusion sees the ground under them.
    if (k.upright) { m.transparent = true; m.forceSinglePass = true; m.depthWrite = false; } m.name = `grass:${k.id}`; const u = this.looks.uniforms, own = { gPixel: this.pixel, gPush: this.push, gAtlas: { value: this.looks.textures.foliage } };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { gNoise: u.gNoise, gCover: u.gCover, gCoverRect: u.gCoverRect, gSplat: u.gSplat, gMacro: u.gMacro, gHeight: u.gHeight, gKerb: u.gKerb, gKerbRect: u.gKerbRect, gWays: u.gWays, gWaysRect: u.gWaysRect, uTime: u.uTime, uWind: u.uWind, uWet: u.uWet, ...own });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 root; attribute vec4 shape; attribute vec3 tile; uniform sampler2D gNoise; uniform sampler2D gCover; uniform sampler2D gSplat; uniform sampler2D gMacro; uniform highp sampler2D gHeight; uniform vec4 gCoverRect; uniform float uTime; uniform vec3 uWind; uniform float gPixel; uniform vec3 gPush; varying vec3 vCol; varying float vT; varying vec2 vCell; uniform highp sampler2D gWays; uniform vec4 gWaysRect;\n${TONE_GLSL}\n${HEIGHT_GLSL}\n${KERB_LOOKUP_GLSL}\n${BORDER_GLSL}`)
        .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(0., 1., 0.); vec3 transformed = vec3(0.); { ${VERT(k, reach)} }`).replace('#include <begin_vertex>', '');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying float vT; varying vec2 vCell; uniform float uWet; uniform sampler2D gAtlas;')
        .replace('#include <map_fragment>', `diffuseColor.rgb = vCol * mix(1., .72, uWet); ${k.atlas ? 'vec4 leaf = texture2D(gAtlas, vCell); diffuseColor.rgb *= leaf.rgb; diffuseColor.a = leaf.a;' : ''}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .45, uWet);')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        // thin blades glow when the sun stands behind them
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${k.id === 'pebble' ? '' : '#ifdef FR_ENV\n reflectedLight.directDiffuse *= 1. + (.15 + .85 * vT) * 1.1 * pow(saturate(dot(normalize(cameraPosition - vFogRel - cameraPosition), frSunDir) * .5 + .5), 6.);\n#endif'}`);
      lean(s, { soft: false, matte: 'always' });
    };
    m.customProgramCacheKey = () => `grass:${k.id}:${reach.toFixed(1)}`; return m;
  }

  /** Picks the tiles in view and sorts them into levels. */
  update() {
    const cam = this.g.camera, { x, y, z } = cam.position, f = this.looks.fields, at = f.coarseAt; this.pixel.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, this.g.renderer.domElement.height); this.push.value.set(this.g.focus.x, this.g.focus.z, this.g.player?.vehicle ? 1.3 : 0.45);
    for (const k of this.kinds) for (const l of k.levels) l.n = 0;
    this.seen.length = 0;
    if (at) {
      cam.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); let far = 0; for (const k of this.kinds) far = Math.max(far, k.reach); const map = this.g.map, C = f.coarse;
      const i0 = Math.max(0, Math.floor((x - far - at[0]) / TILE)), i1 = Math.min(COARSE - 1, Math.floor((x + far - at[0]) / TILE)), j0 = Math.max(0, Math.floor((z - far - at[1]) / TILE)), j1 = Math.min(COARSE - 1, Math.floor((z + far - at[1]) / TILE));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const o = j * COARSE + i, x0 = at[0] + i * TILE, z0 = at[1] + j * TILE, dx = Math.max(x0 - x, 0, x - x0 - TILE), dz = Math.max(z0 - z, 0, z - z0 - TILE), flat = Math.hypot(dx, dz); if (flat > far) continue;
        const c = this.ball.center.set(x0 + TILE / 2, map.over(x0 + TILE / 2, z0 + TILE / 2), z0 + TILE / 2); if (!this.frustum.intersectsSphere(this.ball)) continue; const d = Math.hypot(flat, Math.max(0, Math.abs(y - c.y) - 1.5)), wi = Math.round(x0 / TILE), wj = Math.round(z0 / TILE), seed = ((wi * 73856093) ^ (wj * 19349663)) >>> 0;
        this.seen.push({ d, x: x0, z: z0, o, seed: (seed >>> 5) & 7 });
      }
      this.seen.sort((a, b) => b.d - a.d);
      for (const s of this.seen) for (const k of this.kinds) { if (s.d > k.reach || !(k.kind.on & C[s.o])) continue; let l = k.levels.length - 1; while (l > 0 && k.levels[l].from > s.d) l--; const L = k.levels[l]; if (L.n >= L.cap) continue; L.tiles[L.n * 3] = s.x; L.tiles[L.n * 3 + 1] = s.z; L.tiles[L.n * 3 + 2] = s.seed; L.n++; }
    }
    for (const k of this.kinds) for (const l of k.levels) { l.mesh.visible = l.n > 0; l.geo.instanceCount = l.n; if (l.n) { l.attr.clearUpdateRanges(); l.attr.addUpdateRange(0, l.n * 3); l.attr.needsUpdate = true; } }
  }
  dispose() { for (const k of this.kinds) { k.material.dispose(); for (const l of k.levels) l.geo.dispose(); } }
}
