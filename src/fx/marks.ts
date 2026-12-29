/** Things left on surfaces: tyre marks (a ribbon per wheel) and decals draped over whatever is below them. One draw call each, ring buffers. */
import * as THREE from 'three';
import { G } from '../core/physics';
import type { Game } from '../core/types';

const N = 7, CELLS = (N - 1) * (N - 1), DECALS = 48, SEGS = 2200, up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), side = new THREE.Vector3(), from = new THREE.Vector3(), down = new THREE.Vector3(), col = new THREE.Color();
export type DecalKind = 'paint' | 'scorch' | 'crack' | 'puddle';
/** first tile, tiles, seconds on the ground */ const KIND: Record<DecalKind, [number, number, number]> = { paint: [0, 3, 150], puddle: [3, 1, 40], scorch: [4, 2, 240], crack: [6, 2, 240] };

const flat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, ...o });
const patch = (m: THREE.Material, key: string, uniforms: object, vert: string, vmain: string, frag: string, parts: Record<string, string>) => { m.name = 'fx:' + key; m.customProgramCacheKey = () => 'fx:' + key; m.onBeforeCompile = s => { Object.assign(s.uniforms, uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', () => '#include <common>\n' + vert).replace('#include <uv_vertex>', () => '#include <uv_vertex>\n' + vmain); s.fragmentShader = s.fragmentShader.replace('#include <common>', () => '#include <common>\n' + frag); for (const k in parts) s.fragmentShader = s.fragmentShader.replace(k, () => parts[k]); }; };

interface Trail { x: number; y: number; z: number; /** last pair of edge points */ e: Float32Array; seg: number; at: number; alpha: number; len: number; run: number; color: THREE.Color; loose: number }

export class Marks {
  readonly decals: THREE.Mesh; readonly skids: THREE.Mesh; private dp: Float32Array; private dn: Float32Array; private dt: Float32Array; private dc: Float32Array; private nextD = 0; private usedD = 0; private sp: Float32Array; private sn: Float32Array; private sc: Float32Array; private sd: Float32Array; private nextS = 0; private usedS = 0; private trails = new Map<string, Trail>(); private lo = 1e9; private hi = -1;
  constructor(private g: Game, private now: { value: number }) {
    const wet = g.env.uniforms.uWet;
    { const V = DECALS * N * N, q = new THREE.BufferGeometry(), idx = new Uint16Array(DECALS * CELLS * 6); this.dp = new Float32Array(V * 3); this.dn = new Float32Array(V * 3); this.dt = new Float32Array(V * 4); this.dc = new Float32Array(V * 4); let k = 0; for (let d = 0; d < DECALS; d++) for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const o = d * N * N + j * N + i; idx.set([o, o + N, o + 1, o + 1, o + N, o + N + 1], k); k += 6; }
      q.setIndex(new THREE.BufferAttribute(idx, 1)); for (const [n, arr, s] of [['position', this.dp, 3], ['normal', this.dn, 3], ['mark', this.dt, 4], ['ink', this.dc, 4]] as const) q.setAttribute(n, new THREE.BufferAttribute(arr, s).setUsage(THREE.DynamicDrawUsage)); q.setDrawRange(0, 0);
      const m = flat({ roughness: .9, metalness: 0 }); patch(m, 'decal', { uNow: now, uMarks: { value: g.assets.tex('assets/fx/marks.webp', { repeat: false, aniso: 4 }) } }, 'attribute vec4 mark; attribute vec4 ink; varying vec4 vMark; varying vec4 vInk; uniform float uNow;', 'vMark = mark; vInk = ink; vInk.a *= 1. - smoothstep(-8., 0., uNow - mark.w);', 'uniform sampler2D uMarks; varying vec4 vMark; varying vec4 vInk;', {
        '#include <map_fragment>': /* glsl */`vec2 mUv = (vec2(mod(vMark.z, 4.), 1. - floor(vMark.z / 4.)) + clamp(vMark.xy, .004, .996)) / vec2(4., 2.); vec3 mk = texture2D(uMarks, mUv).rgb; bool wetK = vMark.z == 3., soot = vMark.z > 3.5 && vMark.z < 5.5, crack = vMark.z > 5.5; float cov = mk.r * vInk.a; if (cov < .01) discard; diffuseColor = vec4(vInk.rgb * (soot ? .6 + .9 * mk.g : .82 + .3 * mk.g), cov * (wetK ? .55 : soot ? .82 : 1.));`,
        '#include <roughnessmap_fragment>': 'float roughnessFactor = wetK ? .05 : soot || crack ? .95 : mix(.42, .2, mk.g);',
        '#include <normal_fragment_maps>': `#include <normal_fragment_maps>\n if (!soot) { vec2 px = vec2(1. / 1024., 1. / 512.) * 1.5; float hx = texture2D(uMarks, mUv + vec2(px.x, 0.)).g - mk.g, hy = texture2D(uMarks, mUv + vec2(0., px.y)).g - mk.g; vec3 T = normalize(dFdx(-vViewPosition)), B = normalize(cross(normal, T)); vec2 du = vec2(dFdx(vMark.x), dFdy(vMark.x)), dv = vec2(dFdx(vMark.y), dFdy(vMark.y)); normal = normalize(normal - (T * (hx * sign(du.x) ) + B * hy) * (wetK ? .35 : 1.4)); }`,
      }); this.decals = new THREE.Mesh(q, m); }
    { const V = SEGS * 4, q = new THREE.BufferGeometry(), idx = new Uint16Array(SEGS * 6); for (let s = 0; s < SEGS; s++) idx.set([s * 4, s * 4 + 1, s * 4 + 2, s * 4 + 1, s * 4 + 3, s * 4 + 2], s * 6); this.sp = new Float32Array(V * 3); this.sn = new Float32Array(V * 3); this.sc = new Float32Array(V * 4); this.sd = new Float32Array(V * 4);
      q.setIndex(new THREE.BufferAttribute(idx, 1)); for (const [n, arr, s] of [['position', this.sp, 3], ['normal', this.sn, 3], ['ink', this.sc, 4], ['mark', this.sd, 4]] as const) q.setAttribute(n, new THREE.BufferAttribute(arr, s).setUsage(THREE.DynamicDrawUsage)); q.setDrawRange(0, 0);
      const m = flat({ roughness: .8, metalness: 0, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); patch(m, 'skid', { uNow: now, uWet: wet }, 'attribute vec4 mark; attribute vec4 ink; varying vec4 vMark; varying vec4 vInk; uniform float uNow;', 'vMark = mark; vInk = ink; vInk.a *= 1. - smoothstep(70., 95., uNow - mark.z);', 'uniform float uWet; varying vec4 vMark; varying vec4 vInk; float sH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float sN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(sH(i), sH(i + vec2(1., 0.)), f.x), mix(sH(i + vec2(0., 1.)), sH(i + 1.), f.x), f.y); }', {
        '#include <map_fragment>': /* glsl */`float u = vMark.x, v = vMark.y, edge = smoothstep(0., .13, u) * smoothstep(1., .87, u); float grooves = .62 + .38 * smoothstep(.18, .42, abs(fract(u * 4.) - .5) * 1.2 + .25 * sN(vec2(u * 9., v * 1.5))); float drag = .5 + .5 * sN(vec2(u * 26., v * 1.1)), grain = .6 + .4 * sN(vec2(u * 40., v * 60.)); float ink = vInk.a * edge * grooves * mix(1., drag, .55) * grain; if (ink < .008) discard; diffuseColor = vec4(vInk.rgb, min(.93, ink * 1.15) * (1. - .45 * uWet));`,
        '#include <roughnessmap_fragment>': 'float roughnessFactor = mix(.62 + .3 * vMark.w, .25, uWet);',
      }); this.skids = new THREE.Mesh(q, m); }
    for (const [m, o] of [[this.decals, 2], [this.skids, 1]] as const) { m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = o; m.visible = false; m.matrixAutoUpdate = false; }
  }
  get tris() { return this.usedD * CELLS * 2 + this.usedS * 2; }

  // ── decals
  decal(kind: DecalKind, pos: THREE.Vector3, normal: THREE.Vector3, size: number, color?: number) {
    const [t0, n, life] = KIND[kind] ?? KIND.paint, d = this.nextD, W = this.g.physics.world ? this.g.physics : null, n3 = normal.lengthSq() > .01 ? normal : up; this.nextD = (d + 1) % DECALS; this.usedD = Math.max(this.usedD, d + 1);
    a.crossVectors(Math.abs(n3.y) > .9 ? side.set(1, 0, 0) : up, n3).normalize(); b.crossVectors(n3, a).normalize(); const spin = Math.random() * 6.283, cs = Math.cos(spin), sn = Math.sin(spin); side.copy(a).multiplyScalar(cs).addScaledVector(b, sn); b.multiplyScalar(cs).addScaledVector(a, -sn); a.copy(side);
    if (kind === 'puddle') col.setRGB(.022, .021, .02); else if (kind === 'scorch') col.setRGB(.012, .011, .01); else if (kind === 'crack') col.setRGB(.02, .019, .018); else col.setHex(color ?? 0xd6336c); if (kind === 'puddle' && color !== undefined) col.setHex(color);
    const tile = t0 + ((Math.random() * n) | 0), die = this.now.value + life, reach = Math.min(1.1, .25 + size * .35); down.copy(n3).multiplyScalar(-1);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = i / (N - 1), v = j / (N - 1), k = d * N * N + j * N + i; from.copy(pos).addScaledVector(a, (u - .5) * size).addScaledVector(b, (v - .5) * size).addScaledVector(n3, reach * .6); let x = from.x, y = from.y, z = from.z, ok = 1, nx = n3.x, ny = n3.y, nz = n3.z; const h = W?.raycast(from, down, reach * 1.4, G.GROUND | G.STATIC);
      if (h) { nx = h.normal.x; ny = h.normal.y; nz = h.normal.z; if (nx * n3.x + ny * n3.y + nz * n3.z < .35) ok = 0; x = h.point.x + n3.x * .014; y = h.point.y + n3.y * .014; z = h.point.z + n3.z * .014; } else { ok = 0; x -= n3.x * reach * .6; y -= n3.y * reach * .6; z -= n3.z * reach * .6; }
      this.dp.set([x, y, z], k * 3); this.dn.set([nx, ny, nz], k * 3); this.dt.set([u, v, tile, die], k * 4); this.dc.set([col.r, col.g, col.b, ok], k * 4);
    }
    const q = this.decals.geometry; for (const [n2, s] of [['position', 3], ['normal', 3], ['mark', 4], ['ink', 4]] as const) { const at = q.getAttribute(n2) as THREE.BufferAttribute; at.addUpdateRange(d * N * N * s, N * N * s); at.needsUpdate = true; } q.setDrawRange(0, this.usedD * CELLS * 6); this.decals.visible = true;
  }

  // ── tyre marks
  skid(key: string, p: THREE.Vector3, n: THREE.Vector3, width: number, strength: number) {
    const now = this.now.value; let t = this.trails.get(key); if (!t) { if (this.trails.size > 160) this.prune(now); this.trails.set(key, (t = { x: p.x, y: p.y, z: p.z, e: new Float32Array(6), seg: -1, at: -9, alpha: 0, len: 0, run: 0, color: new THREE.Color(), loose: 0 })); }
    const dx = p.x - t.x, dy = p.y - t.y, dz = p.z - t.z, l = Math.hypot(dx, dy, dz), fresh = now - t.at > .14 || l > 3;
    if (fresh) { t.x = p.x; t.y = p.y; t.z = p.z; t.seg = -1; t.alpha = 0; t.at = now; t.len = 0; t.run = Math.random() * 50; const s = this.g.ground.surfaceAt(p.x, p.z, p.y); t.loose = 0; if (s === 'grass' || s === 'turf') { t.color.setRGB(.075, .055, .032); t.loose = 1; } else if (s === 'dirt' || s === 'gravel') { t.color.setRGB(.09, .066, .044); t.loose = 1; } else if (s === 'sand') { t.color.setRGB(.2, .155, .1); t.loose = 1; } else t.color.setRGB(.012, .012, .013); return; }
    t.at = now; if (l < .05) return; side.set(dx / l, dy / l, dz / l).cross(n).normalize().multiplyScalar(width * .5); const S = this.sp;
    if (t.seg < 0) { t.e.set([t.x - side.x, t.y - side.y, t.z - side.z, t.x + side.x, t.y + side.y, t.z + side.z]); this.open(t, n); } else if (t.len > .42) { const o = t.seg * 12; t.e.set([S[o + 6], S[o + 7], S[o + 8], S[o + 9], S[o + 10], S[o + 11]]); t.alpha = this.sc[t.seg * 16 + 11]; t.run += t.len; this.open(t, n); }
    // the open segment stretches to the wheel until it is long enough
    const o = t.seg * 12, c = t.seg * 16, target = strength * (t.loose ? .55 : .92), al = t.alpha + (target - t.alpha) * Math.min(1, l * 3 + .15); t.len = Math.hypot(p.x - (t.e[0] + t.e[3]) / 2, p.y - (t.e[1] + t.e[4]) / 2, p.z - (t.e[2] + t.e[5]) / 2); const lift = .012;
    S[o + 6] = p.x - side.x + n.x * lift; S[o + 7] = p.y - side.y + n.y * lift; S[o + 8] = p.z - side.z + n.z * lift; S[o + 9] = p.x + side.x + n.x * lift; S[o + 10] = p.y + side.y + n.y * lift; S[o + 11] = p.z + side.z + n.z * lift;
    for (let k = 2; k < 4; k++) { this.sn[o + k * 3] = n.x; this.sn[o + k * 3 + 1] = n.y; this.sn[o + k * 3 + 2] = n.z; this.sc[c + k * 4 + 3] = al; this.sd[c + k * 4 + 1] = t.run + t.len; } t.x = p.x; t.y = p.y; t.z = p.z; this.touch(t.seg);
  }
  private open(t: Trail, n: THREE.Vector3) {
    const s = (t.seg = this.nextS), o = s * 12, c = s * 16; this.nextS = (s + 1) % SEGS; this.usedS = Math.max(this.usedS, s + 1); for (let k = 0; k < 4; k++) { const e = (k & 1) * 3; this.sp[o + k * 3] = t.e[e]; this.sp[o + k * 3 + 1] = t.e[e + 1]; this.sp[o + k * 3 + 2] = t.e[e + 2]; this.sn[o + k * 3] = n.x; this.sn[o + k * 3 + 1] = n.y; this.sn[o + k * 3 + 2] = n.z; this.sc[c + k * 4] = t.color.r; this.sc[c + k * 4 + 1] = t.color.g; this.sc[c + k * 4 + 2] = t.color.b; this.sc[c + k * 4 + 3] = t.alpha; this.sd[c + k * 4] = k & 1; this.sd[c + k * 4 + 1] = t.run; this.sd[c + k * 4 + 2] = this.now.value; this.sd[c + k * 4 + 3] = t.loose; } t.len = 0; this.touch(s);
  }
  private touch(s: number) { if (s < this.lo) this.lo = s; if (s > this.hi) this.hi = s; }
  private prune(now: number) { for (const [k, t] of this.trails) if (now - t.at > 1) this.trails.delete(k); }
  update() {
    if (this.hi < 0) return; const q = this.skids.geometry, n = this.hi - this.lo + 1; for (const [k, s] of [['position', 12], ['normal', 12], ['ink', 16], ['mark', 16]] as const) { const at = q.getAttribute(k) as THREE.BufferAttribute; at.clearUpdateRanges(); at.addUpdateRange(this.lo * s, n * s); at.needsUpdate = true; } q.setDrawRange(0, this.usedS * 6); this.skids.visible = true; this.lo = 1e9; this.hi = -1;
  }
}
