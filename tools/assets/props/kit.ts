/**
 * Small modelling kit for props: bevelled boxes, lathes, sweeps, extrusions and surfaces that write one compact vertex format.
 * Units are metres, +X forward, +Y up, origin at ground contact. A model function runs once per level of detail (m.lod 0, 1, 2).
 *
 * Vertex: position, normal, uv (metres, grain along u; or 0..1 inside a printed face), colour (sRGB) + paint mask,
 *         mat [layer, roughness, metalness, flags], tone [occlusion, edge wear, sway, dirt].
 */
import * as THREE from 'three'; import earcut from 'earcut'; import fs from 'node:fs';
export type V3 = [number, number, number]; export type V2 = [number, number];
/** Texture layers, same order as textures.mjs. */
export const LAYER = { paint: 0, galv: 1, brushed: 2, rust: 3, cast: 4, concrete: 5, wood: 6, timber: 7, plastic: 8, rubber: 9, fabric: 10, stucco: 11, stone: 12, straw: 13, peel: 14, clean: 15 } as const;
/** Printed faces: 32 + gfx layer uses the model's own uv; 34 name mask, 35 + layer print, all taken from the per-instance rectangle. */
export const PRINT = 32, NAME = 34, SLOT = 35;
/** Light slots. A slot glows according to the instance state (signals) or the time of day (lamps). See material.ts. */
export const GLOW = { none: 0, red: 1, yellow: 2, green: 3, lamp: 4, always: 5, walk: 6, hand: 7, blue: 8, print: 9, amber: 10, redblink: 11, window: 12 } as const;
export interface Mat { layer: number; color: number; rough: number; metal: number; wear: number; dirt: number; paint: number; glow: number; sway: number }
const D: Mat = { layer: LAYER.clean, color: 0x888888, rough: .6, metal: 0, wear: 0, dirt: .5, paint: 0, glow: 0, sway: 0 };
const mk = (o: Partial<Mat>): Mat => ({ ...D, ...o });
export const MATS = {
  paint: mk({ layer: LAYER.paint, color: 0x3a3f42, rough: .5, metal: 0, wear: .55 }), powder: mk({ layer: LAYER.clean, color: 0x2a2c2c, rough: .55, wear: .4 }), galv: mk({ layer: LAYER.galv, color: 0xa9adaf, rough: .52, metal: .75, wear: .1 }), alu: mk({ layer: LAYER.brushed, color: 0xb9bcbe, rough: .42, metal: .85, wear: .1 }), steel: mk({ layer: LAYER.brushed, color: 0x9fa3a6, rough: .32, metal: .95, wear: .1 }), chrome: mk({ layer: LAYER.clean, color: 0xc9cccd, rough: .16, metal: 1, wear: 0 }),
  black: mk({ layer: LAYER.clean, color: 0x1b1c1d, rough: .5, wear: .35 }), iron: mk({ layer: LAYER.cast, color: 0x2b2a28, rough: .72, metal: .3, wear: .4 }), rust: mk({ layer: LAYER.rust, color: 0x6e4429, rough: .85, metal: .2 }),
  concrete: mk({ layer: LAYER.concrete, color: 0xa8a297, rough: .9, wear: .3 }), stone: mk({ layer: LAYER.stone, color: 0xc2a878, rough: .9, wear: .2 }), sandstone: mk({ layer: LAYER.stucco, color: 0xc9ae7e, rough: .88, wear: .3 }), stucco: mk({ layer: LAYER.stucco, color: 0xd8cbb0, rough: .93, wear: .15 }),
  wood: mk({ layer: LAYER.wood, color: 0x9b7448, rough: .68, wear: .4 }), slat: mk({ layer: LAYER.wood, color: 0x7d6246, rough: .72, wear: .45 }), timber: mk({ layer: LAYER.timber, color: 0x6d5742, rough: .9, wear: .2 }), greywood: mk({ layer: LAYER.timber, color: 0x8d8375, rough: .92, wear: .2 }), peel: mk({ layer: LAYER.peel, color: 0x9aa39c, rough: .8 }),
  plastic: mk({ layer: LAYER.plastic, color: 0x3a3c3e, rough: .55, wear: .3 }), rubber: mk({ layer: LAYER.rubber, color: 0x1d1d1d, rough: .86, dirt: .8 }), fabric: mk({ layer: LAYER.fabric, color: 0xd8d2c4, rough: .92, dirt: .35 }), straw: mk({ layer: LAYER.straw, color: 0xc2a25c, rough: .95, dirt: .3 }), leaf: mk({ layer: LAYER.fabric, color: 0x4a6130, rough: .75, dirt: .2, sway: .25 }), soil: mk({ layer: LAYER.cast, color: 0x3b2d20, rough: .95 }),
  glass: mk({ color: 0xffffff, rough: .06, dirt: .3 }), darkglass: mk({ color: 0x0d1214, rough: .08, metal: 0, dirt: .25 }), white: mk({ color: 0xe9e7e0, rough: .5 }), bulb: mk({ color: 0xf4ead2, rough: .4, glow: GLOW.lamp, dirt: .1 }),
} as const;
export type MatName = keyof typeof MATS; export type MatArg = MatName | Partial<Mat>;
/** gfx rects from the packed atlas */
const ATLAS = JSON.parse(fs.readFileSync(new URL('../../../src/world/props/atlas.json', import.meta.url), 'utf8')) as { gfx: Record<string, number[]> };
const srgb = (c: number): V3 => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export interface Part { idx: number[] }

export class Model {
  P: number[] = []; N: number[] = []; U: number[] = []; C: number[] = []; M: number[] = []; T: number[] = [];
  /** solid: opaque; glass: blended reflective; mesh: blended see-through patterns (chain link, spokes) */
  part: Record<'solid' | 'glass' | 'mesh', number[]> = { solid: [], glass: [], mesh: [] };
  private cur: 'solid' | 'glass' | 'mesh' = 'solid'; private m = new THREE.Matrix4(); private nm = new THREE.Matrix3(); private flip = false; mat: Mat = MATS.paint; private tv = new THREE.Vector3();
  readonly lod: number; constructor(lod: number) { this.lod = lod; }
  /** Segment count for this level. */ seg(n: number, min = 3) { return Math.max(min, Math.round(n * [1, .5, .3][this.lod])); }
  get hi() { return this.lod === 0; } get mid() { return this.lod <= 1; }
  use(a: MatArg, o: Partial<Mat> | number = {}): this { const b = typeof a === 'string' ? MATS[a] : { ...this.mat, ...a }; this.mat = { ...b, ...(typeof o === 'number' ? { color: o } : o) }; return this; }
  in(part: 'solid' | 'glass' | 'mesh', f: () => void) { const c = this.cur; this.cur = part; f(); this.cur = c; return this; }
  /** Runs f inside a moved / rotated (XYZ order) / scaled frame. */
  at(x: number, y: number, z: number, f: () => void, r: V3 = [0, 0, 0], s: number | V3 = 1): this {
    const keep = this.m.clone(), kf = this.flip, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')), sv = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, sv)); this.nm.getNormalMatrix(this.m); if (sv.x * sv.y * sv.z < 0) this.flip = !this.flip; f(); this.m.copy(keep); this.nm.getNormalMatrix(this.m); this.flip = kf; return this;
  }
  /** f once per side: s = 1 and s = -1 (mirrored across the XY plane, z → -z). */
  mirrorZ(f: () => void) { f(); return this.at(0, 0, 0, f, [0, 0, 0], [1, 1, -1]); }
  mirrorX(f: () => void) { f(); return this.at(0, 0, 0, f, [0, 0, 0], [-1, 1, 1]); }
  vert(p: V3, n: V3, u: number, v: number, wear = 0, sway = -1): number {
    const t = this.tv.set(...p).applyMatrix4(this.m), i = this.P.length / 3, a = this.mat; this.P.push(t.x, t.y, t.z); t.set(...n).applyMatrix3(this.nm).normalize(); this.N.push(t.x, t.y, t.z); this.U.push(u, v);
    const c = srgb(a.color); this.C.push(c[0], c[1], c[2], Math.round(a.paint * 255)); this.M.push(a.layer, Math.round(a.rough * 255), Math.round(a.metal * 255), a.glow); this.T.push(255, Math.round(255 * Math.min(1, wear * a.wear * 1.6)), Math.round(255 * (sway >= 0 ? sway : a.sway)), Math.round(255 * a.dirt)); return i;
  }
  tri(a: number, b: number, c: number) { const I = this.part[this.cur]; this.flip ? I.push(a, c, b) : I.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }
  /** Flat polygon quad from 4 corners (counter-clockwise seen from the front). */
  face(p: [V3, V3, V3, V3], o: { uv?: [V2, V2, V2, V2]; two?: boolean } = {}) {
    const [a, b, , d] = p.map(q => new THREE.Vector3(...q)), e1 = b.clone().sub(a), e2 = d.clone().sub(a), n = e1.clone().cross(e2).normalize(), w = e1.length(), h = e2.length(), uv = o.uv ?? [[0, 0], [w, 0], [w, h], [0, h]], N = n.toArray() as V3;
    const v = p.map((q, i) => this.vert(q, N, ...uv[i])); this.quad(v[0], v[1], v[2], v[3]); if (o.two) { const M: V3 = [-N[0], -N[1], -N[2]], q = p.map((s, i) => this.vert(s, M, ...uv[i])); this.quad(q[3], q[2], q[1], q[0]); }
  }
  /** Printed face from the atlas, facing +X, centred at the current origin in the YZ plane. w along z, h along y. */
  print(id: string, w: number, h: number, o: { two?: boolean; glow?: number; rough?: number; crop?: [number, number, number, number]; tint?: number; dirt?: number } = {}) {
    const r = ATLAS.gfx[id]; if (!r) throw new Error('no print ' + id); const k = this.mat, c = o.crop ?? [0, 0, 1, 1], e = .5 / 2048, u0 = r[1] + r[3] * c[0] + e, v0 = r[2] + r[4] * c[1] + e, u1 = r[1] + r[3] * c[2] - e, v1 = r[2] + r[4] * c[3] - e;
    this.mat = { ...D, layer: PRINT + r[0], color: o.tint ?? 0xffffff, rough: o.rough ?? .45, glow: o.glow ?? 0, dirt: o.dirt ?? .35 }; const a = w / 2, b = h / 2;
    this.face([[0, -b, a], [0, -b, -a], [0, b, -a], [0, b, a]], { uv: [[u0, v1], [u1, v1], [u1, v0], [u0, v0]], two: false }); if (o.two) this.at(0, 0, 0, () => this.face([[0, -b, a], [0, -b, -a], [0, b, -a], [0, b, a]], { uv: [[u0, v1], [u1, v1], [u1, v0], [u0, v0]] }), [0, Math.PI, 0]); this.mat = k;
  }
  /** Printed polygon ([right, up] points, seen from +X) mapped to the picture through its bounding box. */
  printPoly(id: string, pts: V2[], o: { rough?: number; glow?: number } = {}) { const r = ATLAS.gfx[id], k = this.mat, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); this.mat = { ...D, layer: PRINT + r[0], color: 0xffffff, rough: o.rough ?? .4, glow: o.glow ?? 0, dirt: .35 }; const v = pts.map(p => this.vert([0, p[1], -p[0]], [1, 0, 0], r[1] + r[3] * (p[0] - x0) / (x1 - x0), r[2] + r[4] * (1 - (p[1] - y0) / (y1 - y0)))); for (let i = 1; i < v.length - 1; i++) this.tri(v[0], v[i], v[i + 1]); this.mat = k; }
  /** Face whose picture comes from the instance rectangle. layer: NAME for name masks, SLOT + n for prints. */
  slot(layer: number, w: number, h: number, o: Partial<Mat> = {}) { const k = this.mat; this.mat = { ...D, layer, color: 0xffffff, rough: .42, dirt: .35, ...o }; const a = w / 2, b = h / 2; this.face([[0, -b, a], [0, -b, -a], [0, b, -a], [0, b, a]], { uv: [[0, 1], [1, 1], [1, 0], [0, 0]] }); this.mat = k; }

  /** Box centred on x and z, standing on y = 0 unless center is set. b = bevel size (dropped on lower levels). */
  box(w: number, h: number, d: number, o: { b?: number; center?: boolean; open?: string; uvScale?: number } = {}) {
    const x = w / 2, z = d / 2, y0 = o.center ? -h / 2 : 0, y1 = o.center ? h / 2 : h, b = this.lod === 0 ? Math.min(o.b ?? Math.min(.012, Math.min(w, h, d) * .18), Math.min(w, h, d) * .45) : 0, k = o.uvScale ?? 1, off = [this.P.length % 97 / 97, this.P.length % 53 / 53];
    const axes: [V3, V3, V3, number, number, number][] = [[[1, 0, 0], [0, 0, -1], [0, 1, 0], x, z, 0], [[-1, 0, 0], [0, 0, 1], [0, 1, 0], x, z, 0], [[0, 1, 0], [1, 0, 0], [0, 0, -1], 0, x, z], [[0, -1, 0], [1, 0, 0], [0, 0, 1], 0, x, z], [[0, 0, 1], [1, 0, 0], [0, 1, 0], z, x, 0], [[0, 0, -1], [-1, 0, 0], [0, 1, 0], z, x, 0]];
    const cy = (y0 + y1) / 2, hy = (y1 - y0) / 2, half: V3 = [x, hy, z], names = ['x', '-x', 'y', '-y', 'z', '-z'];
    axes.forEach(([n, u, v], f) => { if (o.open?.split(',').includes(names[f])) return; const hu = Math.abs(u[0] * half[0] + u[1] * half[1] + u[2] * half[2]), hv = Math.abs(v[0] * half[0] + v[1] * half[1] + v[2] * half[2]), hn = Math.abs(n[0] * half[0] + n[1] * half[1] + n[2] * half[2]), rot = hv > hu;
      const c = (su: number, sv: number, iu: number, iv: number, inn: number): V3 => { const a = su * (hu - iu), e = sv * (hv - iv), q = hn - inn; return [n[0] * q + u[0] * a + v[0] * e, cy + n[1] * q + u[1] * a + v[1] * e, n[2] * q + u[2] * a + v[2] * e]; };
      const uv = (su: number, sv: number): V2 => { const a = (su * hu + hu) * k + off[0], e = (sv * hv + hv) * k + off[1]; return rot ? [e, a] : [a, e]; }, S: V2[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const q = S.map(([a, e]) => this.vert(c(a, e, b, b, 0), n, ...uv(a, e))); this.quad(q[0], q[1], q[2], q[3]); if (!b) return;
      // half of each bevel belongs to this face; normals run from face to edge so a flat strip shades as a rounded one
      const ends: [V2, V2, V3][] = [[S[0], S[1], [-v[0], -v[1], -v[2]]], [S[1], S[2], u], [S[2], S[3], v], [S[3], S[0], [-u[0], -u[1], -u[2]]]], g = b * .293, out = (p: V2, isU: boolean): V2 => { const a = (p[0] * (hu + (isU ? 0 : b)) + hu) * k + off[0], e = (p[1] * (hv + (isU ? b : 0)) + hv) * k + off[1]; return rot ? [e, a] : [a, e]; }; // g: point on the 45° line
      for (const [p1, p2, side] of ends) { const mid: V3 = [n[0] + side[0], n[1] + side[1], n[2] + side[2]], isU = p1[1] === p2[1], e1 = c(p1[0], p1[1], isU ? b : g, isU ? g : b, g), e2 = c(p2[0], p2[1], isU ? b : g, isU ? g : b, g), a = this.vert(c(p1[0], p1[1], b, b, 0), n, ...uv(...p1), 1), d2 = this.vert(c(p2[0], p2[1], b, b, 0), n, ...uv(...p2), 1), bb = this.vert(e1, mid, ...out(p1, isU), 1), cc = this.vert(e2, mid, ...out(p2, isU), 1); this.quad(a, bb, cc, d2); }
      for (const p of S) { const m1: V3 = [n[0] + v[0] * p[1], n[1] + v[1] * p[1], n[2] + v[2] * p[1]], m2: V3 = [n[0] + u[0] * p[0], n[1] + u[1] * p[0], n[2] + u[2] * p[0]]; this.tri(this.vert(c(p[0], p[1], b, b, 0), n, ...uv(...p), 1), this.vert(c(p[0], p[1], b, g, g), m1, ...out(p, true), 1), this.vert(c(p[0], p[1], g, b, g), m2, ...out(p, false), 1)); }
    });
    if (b) { const g = b * .293; for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const f = sx * sy * sz > 0, p = (ax: number): V3 => { const i: V3 = [g, g, g]; i[ax] = b; return [sx * (half[0] - i[0]), cy + sy * (half[1] - i[1]), sz * (half[2] - i[2])]; }, n: V3 = [sx, sy, sz], v = [0, 1, 2].map(a => this.vert(p(a), n, 0, 0, 1)); f ? this.tri(v[0], v[1], v[2]) : this.tri(v[0], v[2], v[1]); } }
    return this;
  }
  /** Surface of revolution about Y. profile: [radius, y] from bottom to top; creases sharper than ~38° get hard edges. */
  lathe(profile: V2[], seg = 16, o: { sweep?: number; start?: number; wearAt?: number[] } = {}) {
    const S = this.seg(seg, 4), sweep = o.sweep ?? Math.PI * 2, start = o.start ?? 0; let pr = profile; if (this.lod > 0) pr = simplify(profile, this.lod === 1 ? .006 : .02);
    const len = [0]; for (let i = 1; i < pr.length; i++) len.push(len[i - 1] + Math.hypot(pr[i][0] - pr[i - 1][0], pr[i][1] - pr[i - 1][1])); const sn = (i: number): V2 => { const dx = pr[i + 1][0] - pr[i][0], dy = pr[i + 1][1] - pr[i][1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; };
    const R = Math.max(...pr.map(p => p[0])), rings: { r: number; y: number; n: V2; v: number; w: number }[][] = [];
    for (let i = 0; i < pr.length - 1; i++) { const n = sn(i), a = i > 0 ? sn(i - 1) : n, c = i < pr.length - 2 ? sn(i + 1) : n, avg = (p: V2, q: V2): V2 => { if (p[0] * q[0] + p[1] * q[1] < .78) return n; const x = p[0] + q[0], y = p[1] + q[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }, ew = (p: V2, q: V2) => Math.min(1, Math.max(0, 1 - (p[0] * q[0] + p[1] * q[1])) * 1.4), short = len[i + 1] - len[i] < .02 ? 1 : 0; rings.push([{ r: pr[i][0], y: pr[i][1], n: avg(a, n), v: len[i], w: Math.max(short * .8, ew(a, n) * short) }, { r: pr[i + 1][0], y: pr[i + 1][1], n: avg(n, c), v: len[i + 1], w: Math.max(short * .8, ew(n, c) * short) }]); }
    for (const [a, c] of rings) { if (a.r < 1e-6 && c.r < 1e-6) continue; const row = (q: typeof a) => [...Array(S + 1)].map((_, k) => { const t = start + (k / S) * sweep, x = Math.cos(t), z = -Math.sin(t); return this.vert([x * q.r, q.y, z * q.r], [x * q.n[0], q.n[1], z * q.n[0]], Math.abs(c.y - a.y) > Math.abs(c.r - a.r) ? q.v : x * q.r + R, Math.abs(c.y - a.y) > Math.abs(c.r - a.r) ? (k / S) * sweep * R : z * q.r + R, q.w); }), A = row(a), B = row(c); for (let k = 0; k < S; k++) { if (a.r > 1e-6) this.tri(A[k], A[k + 1], B[k]); if (c.r > 1e-6) this.tri(B[k], A[k + 1], B[k + 1]); } }
    return this;
  }
  /** Cylinder standing on y = 0 with small rounded rims. */
  cyl(r: number, h: number, seg = 14, o: { r2?: number; b?: number; bottom?: boolean; center?: boolean } = {}) { const t = o.r2 ?? r, b = this.lod === 0 ? o.b ?? Math.min(.008, r * .25, h * .25) : 0, y = o.center ? -h / 2 : 0, p: V2[] = []; if (o.bottom || o.center) p.push([0, y], ...(b ? [[r - b, y] as V2, [r, y + b] as V2] : [[r, y] as V2])); else p.push([r, y]); if (b) p.push([t, y + h - b], [t - b, y + h], [0, y + h]); else p.push([t, y + h], [0, y + h]); return this.lathe(p, seg); }
  /** Cylinder between two points. */
  rod(a: V3, b: V3, r: number, seg = 8, o: { r2?: number; caps?: boolean } = {}) { return this.tube([a, b], r, seg, o); }
  sphere(r: number, seg = 14, o: { squash?: number; from?: number; to?: number } = {}) { const n = this.seg(Math.ceil(seg / 2), 3), p: V2[] = [], f = o.from ?? 0, t = o.to ?? 1; for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * lerp(f, t, i / n); p.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r * (o.squash ?? 1)]); } const l = this.lod; (this as any).lod = l && 0; const s = l ? Math.max(4, Math.round(seg * [1, .5, .3][l])) : seg; this.lathe(p, s); (this as any).lod = l; return this; }
  torus(R: number, r: number, seg = 24, tube = 8, o: { sweep?: number; start?: number } = {}) { const n = this.seg(seg, 6), pts: V3[] = [], sw = o.sweep ?? Math.PI * 2, closed = sw > 6.28; for (let i = 0; i < n + (closed ? 0 : 1); i++) { const a = (o.start ?? 0) + (i / n) * sw; pts.push([Math.cos(a) * R, Math.sin(a) * R, 0]); } return this.tube(pts, r, tube, { closed, up: [0, 0, 1] }); }

  /** Sweeps a circle (or `sec`, closed outline in [across, up] coordinates) along points. smooth: Catmull-Rom subdivisions per span. */
  tube(points: V3[], r: number | number[], seg = 8, o: { r2?: number; closed?: boolean; caps?: boolean; smooth?: number; up?: V3; sec?: V2[]; hard?: boolean } = {}) {
    let pts = points.map(p => new THREE.Vector3(...p)), rad = pts.map((_, i) => (Array.isArray(r) ? r[Math.min(i, r.length - 1)] : o.r2 !== undefined ? lerp(r, o.r2, i / (pts.length - 1)) : r));
    if (o.smooth) { const s = Math.max(1, Math.round(o.smooth * [1, .5, .25][this.lod])), out: THREE.Vector3[] = [], or: number[] = [], n = pts.length, g = (i: number) => (o.closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]); for (let i = 0; i < n - (o.closed ? 0 : 1); i++) for (let k = 0; k < s; k++) { const t = k / s, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), f = (p: number, q: number, u: number, w: number) => .5 * (2 * q + (u - p) * t + (2 * p - 5 * q + 4 * u - w) * t * t + (3 * q - p - 3 * u + w) * t * t * t); out.push(new THREE.Vector3(f(a.x, b.x, c.x, d.x), f(a.y, b.y, c.y, d.y), f(a.z, b.z, c.z, d.z))); or.push(lerp(rad[i], rad[(i + 1) % n], t)); } if (!o.closed) { out.push(pts[n - 1]); or.push(rad[n - 1]); } pts = out; rad = or; }
    const n = pts.length, S = o.sec ? o.sec.length : Math.max(3, Math.round(seg * [1, .62, .5][this.lod])), T = pts.map((_, i) => { const a = o.closed ? pts[(i - 1 + n) % n] : pts[Math.max(0, i - 1)], b = o.closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)]; return b.clone().sub(a).normalize(); });
    let up = o.up ? new THREE.Vector3(...o.up) : Math.abs(T[0].y) > .9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); const rows: number[][] = [], rows2: number[][] = []; let L = 0; const first: V3[] = [], last: V3[] = [];
    for (let i = 0; i <= (o.closed ? n : n - 1); i++) { const q = i % n, t = T[q]; if (i) L += pts[q].distanceTo(pts[(q - 1 + n) % n]); const side = t.clone().cross(up).normalize(); up = side.clone().cross(t).normalize(); const row: number[] = [], row2: number[] = [];
      if (o.sec) { const sec = o.sec; let per = 0; for (let k = 0; k < S; k++) { const a = sec[k], b = sec[(k + 1) % S], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nn = side.clone().multiplyScalar(dy / l).addScaledVector(up, -dx / l), P1 = pts[q].clone().addScaledVector(side, a[0] * rad[q]).addScaledVector(up, a[1] * rad[q]), P2 = pts[q].clone().addScaledVector(side, b[0] * rad[q]).addScaledVector(up, b[1] * rad[q]); row.push(this.vert(P1.toArray() as V3, nn.toArray() as V3, L, per)); per += l * rad[q]; row2.push(this.vert(P2.toArray() as V3, nn.toArray() as V3, L, per)); if (i === 0) first.push(P1.toArray() as V3); if (i === n - 1) last.push(P1.toArray() as V3); } rows.push(row); rows2.push(row2); continue; }
      for (let k = 0; k <= S; k++) { const a = (k / S) * Math.PI * 2, nn = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)), p = pts[q].clone().addScaledVector(nn, rad[q]); row.push(this.vert(p.toArray() as V3, nn.toArray() as V3, L, (k / S) * Math.PI * 2 * rad[q], .25)); if (k < S) { if (i === 0) first.push(p.toArray() as V3); if (i === n - 1) last.push(p.toArray() as V3); } } rows.push(row); }
    for (let i = 1; i < rows.length; i++) for (let k = 0; k < S; k++) o.sec ? this.quad(rows[i - 1][k], rows2[i - 1][k], rows2[i][k], rows[i][k]) : this.quad(rows[i - 1][k], rows[i - 1][k + 1], rows[i][k + 1], rows[i][k]);
    if (!o.closed && (o.caps ?? true) && this.mid) for (const [ring, t] of [[first, T[0].clone().negate()], [last, T[n - 1]]] as const) { if (ring.length < 3) continue; const nn = t.toArray() as V3, c = ring.map(p => this.vert(p, nn, p[0], p[2])), fwd = t === T[n - 1]; for (let k = 1; k < c.length - 1; k++) fwd ? this.tri(c[0], c[k], c[k + 1]) : this.tri(c[0], c[k + 1], c[k]); }
    return this;
  }
  /** Flat bar: width across, thickness up. */
  bar(points: V3[], w: number, t: number, o: { smooth?: number; closed?: boolean; up?: V3; caps?: boolean } = {}) { const a = w / 2, b = t / 2; return this.tube(points, 1, 4, { ...o, sec: [[-a, -b], [a, -b], [a, b], [-a, b]] }); }
  /** Prism from an outline in the XY plane, extruded along Z and centred on z = 0. b = bevel. */
  extrude(shape: V2[], depth: number, o: { b?: number; holes?: V2[][]; face?: string | null; hard?: number; back?: boolean } = {}) {
    let sh = area(shape) < 0 ? [...shape].reverse() : shape; if (this.lod === 2) sh = simplifyRing(sh, .02); else if (this.lod === 1) sh = simplifyRing(sh, .006); const holes = this.lod === 2 ? [] : (o.holes ?? []).map(h => (area(h) > 0 ? [...h].reverse() : h)), b = this.lod === 0 ? o.b ?? 0 : 0, z = depth / 2, inn = b ? inset(sh, b) : sh, flat = inn.flat(), hi: number[] = []; for (const h of holes) { hi.push(flat.length / 2); flat.push(...h.flat()); }
    const T = earcut(flat, hi), n = flat.length / 2; for (const s of [1, -1]) { if (s < 0 && o.back === false) continue; const v: number[] = []; for (let i = 0; i < n; i++) v.push(this.vert([flat[i * 2], flat[i * 2 + 1], s * z], [0, 0, s], flat[i * 2], flat[i * 2 + 1])); for (let i = 0; i < T.length; i += 3) s > 0 ? this.tri(v[T[i]], v[T[i + 1]], v[T[i + 2]]) : this.tri(v[T[i]], v[T[i + 2]], v[T[i + 1]]); }
    const wall = (r: V2[], ri: V2[], bev: number) => { const k = r.length; let L = 0; const nn = (i: number): V2 => { const a = r[(i + k) % k], c = r[(i + 1) % k], dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; }; for (let i = 0; i < k; i++) { const a = r[i], c = r[(i + 1) % k], ia = ri[i], ic = ri[(i + 1) % k], m = nn(i), p = nn(i - 1), q = nn(i + 1), sm = (x: V2): V2 => { if (x[0] * m[0] + x[1] * m[1] < (o.hard ?? .8)) return m; const u = x[0] + m[0], w = x[1] + m[1], l = Math.hypot(u, w); return [u / l, w / l]; }, na = sm(p), nc = sm(q), l = Math.hypot(c[0] - a[0], c[1] - a[1]), zz = z - bev;
      const v = [this.vert([a[0], a[1], zz], [na[0], na[1], 0], L, zz + z), this.vert([a[0], a[1], -zz], [na[0], na[1], 0], L, z - zz), this.vert([c[0], c[1], -zz], [nc[0], nc[1], 0], L + l, z - zz), this.vert([c[0], c[1], zz], [nc[0], nc[1], 0], L + l, zz + z)]; this.quad(v[0], v[1], v[2], v[3]); if (bev) for (const s of [1, -1]) { if (s < 0 && o.back === false) continue; const w = [this.vert([a[0], a[1], s * zz], [na[0], na[1], s * .35], L, 0, 1), this.vert([c[0], c[1], s * zz], [nc[0], nc[1], s * .35], L + l, 0, 1), this.vert([ic[0], ic[1], s * z], [nc[0] * .35, nc[1] * .35, s], L + l, bev, 1), this.vert([ia[0], ia[1], s * z], [na[0] * .35, na[1] * .35, s], L, bev, 1)]; s > 0 ? this.quad(w[0], w[1], w[2], w[3]) : this.quad(w[3], w[2], w[1], w[0]); } L += l; } };
    wall(sh, inn, b); for (const h of holes) wall(h, h, 0); return this;
  }
  /** Parametric sheet. f(u, v) in 0..1; front side is where du × dv points. */
  surf(nu: number, nv: number, f: (u: number, v: number) => V3, o: { two?: boolean; uv?: (u: number, v: number) => V2; sway?: (u: number, v: number) => number; scale?: V2; keep?: boolean } = {}) {
    const U = o.keep ? nu : Math.max(1, Math.round(nu * [1, .5, .34][this.lod])), V = o.keep ? nv : Math.max(1, Math.round(nv * [1, .5, .34][this.lod])), e = 1e-3, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const side of o.two ? [1, -1] : [1]) { const id: number[] = []; for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) { const u = i / U, v = j / V, p = f(u, v); a.set(...f(Math.min(1, u + e), v)).sub(c.set(...f(Math.max(0, u - e), v))); b.set(...f(u, Math.min(1, v + e))).sub(c.set(...f(u, Math.max(0, v - e)))); a.cross(b).normalize().multiplyScalar(side); if (!a.lengthSq()) a.set(0, side, 0); const t = o.uv ? o.uv(u, v) : [u * (o.scale?.[0] ?? 1), v * (o.scale?.[1] ?? 1)] as V2; id.push(this.vert(p, [a.x, a.y, a.z], t[0], t[1], 0, o.sway ? o.sway(u, v) : -1)); }
      for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const k = j * (U + 1) + i; side > 0 ? this.quad(id[k], id[k + 1], id[k + U + 2], id[k + U + 1]) : this.quad(id[k + U + 1], id[k + U + 2], id[k + 1], id[k]); } } return this;
  }
  /** Same, textured from the atlas: u runs left to right, v bottom to top on the front. */
  printSurf(id: string, nu: number, nv: number, f: (u: number, v: number) => V3, o: { two?: boolean; sway?: (u: number, v: number) => number; rough?: number; flipBack?: boolean; dirt?: number } = {}) { const r = ATLAS.gfx[id], k = this.mat; this.mat = { ...D, layer: PRINT + r[0], color: 0xffffff, rough: o.rough ?? .85, dirt: o.dirt ?? .3 }; this.surf(nu, nv, f, { ...o, uv: (u, v) => [r[1] + r[3] * (.004 + .992 * u), r[2] + r[4] * (.996 - .992 * v)] }); this.mat = k; return this; }
  /** Curved sheet whose picture comes from the instance rectangle. */
  slotSurf(nu: number, nv: number, f: (u: number, v: number) => V3, sway: (u: number, v: number) => number) { const k = this.mat; this.mat = { ...D, layer: SLOT, color: 0xffffff, rough: .85, dirt: .3 }; this.surf(nu, nv, f, { sway, uv: (u, v) => [u, 1 - v] }); this.mat = k; }
  /** Hex bolt heads (nearest level only). Axis +Y. */
  bolts(at: V3[], r = .012, h = .008) { if (!this.hi) return this; for (const p of at) this.at(p[0], p[1], p[2], () => { const l: V2[] = [[r, 0], [r, h * .8], [r * .8, h], [0, h]]; this.lathe(l, 6); }); return this; }
}
export const circle = (r: number, n: number, cx = 0, cy = 0, a0 = 0): V2[] => [...Array(n)].map((_, i) => { const a = a0 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
export const rrect = (w: number, h: number, r: number, n = 4, cx = 0, cy = 0): V2[] => { const o: V2[] = []; for (const [sx, sy, a] of [[1, -1, -Math.PI / 2], [1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI]]) for (let i = 0; i <= n; i++) { const t = a + (i / n) * Math.PI / 2; o.push([cx + sx * (w / 2 - r) + Math.cos(t) * r, cy + sy * (h / 2 - r) + Math.sin(t) * r]); } return o; };
const area = (p: V2[]) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
function inset(p: V2[], d: number): V2[] { const n = p.length; return p.map((c, i) => { const a = p[(i - 1 + n) % n], b = p[(i + 1) % n], u = [c[0] - a[0], c[1] - a[1]], v = [b[0] - c[0], b[1] - c[1]], lu = Math.hypot(u[0], u[1]) || 1, lv = Math.hypot(v[0], v[1]) || 1, n1 = [-u[1] / lu, u[0] / lu], n2 = [-v[1] / lv, v[0] / lv], mx = n1[0] + n2[0], my = n1[1] + n2[1], l = Math.max(.35, (mx * mx + my * my) / 2); return [c[0] + mx * d / l, c[1] + my * d / l]; }); }
function simplify(p: V2[], tol: number): V2[] { if (p.length < 3) return p; let k = 0, best = 0; const a = p[0], b = p[p.length - 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); for (let i = 1; i < p.length - 1; i++) { const d = l < 1e-9 ? Math.hypot(p[i][0] - a[0], p[i][1] - a[1]) : Math.abs((p[i][0] - a[0]) * dy - (p[i][1] - a[1]) * dx) / l; if (d > best) { best = d; k = i; } } if (best <= tol) return [a, b]; return [...simplify(p.slice(0, k + 1), tol).slice(0, -1), ...simplify(p.slice(k), tol)]; }
function simplifyRing(p: V2[], tol: number): V2[] { if (p.length < 6) return p; let k = 0, best = -1; for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > best) { best = d; k = i; } } const a = simplify(p.slice(0, k + 1), tol), b = simplify([...p.slice(k), p[0]], tol), r = [...a.slice(0, -1), ...b.slice(0, -1)]; return r.length >= 3 ? r : p; }
