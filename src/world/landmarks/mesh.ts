/** Growable geometry buffers, one per material slot, plus the primitives every landmark is built from. No three.js scene objects: runs in Node. */
import * as THREE from 'three';
import { Frame } from './frame';

export const SLOTS = ['wall', 'smooth', 'trim', 'carve', 'tile', 'wood', 'glass', 'floor', 'pale', 'metal', 'mosaic', 'stained', 'flat', 'marble', 'bronze', 'plant', 'glow', 'rock', 'petal', 'paver'] as const;
export type Slot = (typeof SLOTS)[number];
/** Lamps hanging in a row: `axis` 0 = along u, 1 = along v; `c` = the other coordinate; one lamp every `pitch` metres starting at `phase`. The shader lights nearby stone from them at night. */
export interface LampRow { axis: 0 | 1; c: number; y: number; pitch: number; phase: number; power?: number }

export class Buf {
  p = new Float32Array(3072); n = new Int8Array(4096); t = new Float32Array(2048); c = new Uint8Array(4096); l = new Int16Array(4096); ix = new Uint32Array(6144); nv = 0; ni = 0;
  need(v: number, i: number) {
    if ((this.nv + v) * 3 > this.p.length) { const k = Math.max(this.p.length / 3 * 2, this.nv + v), g = <T extends Float32Array | Int8Array | Uint8Array | Int16Array>(a: T, w: number): T => { const b = new (a.constructor as any)(k * w); b.set(a); return b; }; this.p = g(this.p, 3); this.n = g(this.n, 4); this.t = g(this.t, 2); this.c = g(this.c, 4); this.l = g(this.l, 4); }
    if (this.ni + i > this.ix.length) { const b = new Uint32Array(Math.max(this.ix.length * 2, this.ni + i)); b.set(this.ix); this.ix = b; }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), v = this.nv; g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, v * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.n.slice(0, v * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(this.t.slice(0, v * 2), 2)); g.setAttribute('aShade', new THREE.BufferAttribute(this.c.slice(0, v * 4), 4, true)); g.setAttribute('aLamp', new THREE.BufferAttribute(this.l.slice(0, v * 4), 4, true));
    const ix = this.ix.subarray(0, this.ni); g.setIndex(new THREE.BufferAttribute(v < 65536 ? new Uint16Array(ix) : ix.slice(), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
/** Height at a position along the wall, or a constant. */
export type Along = number | ((s: number) => number);
const ev = (a: Along, s: number) => (typeof a === 'number' ? a : a(s));
export interface Opening { s0: number; s1: number; lo: Along; hi: Along; /** extra places where lo/hi bend */ at?: number[] }
export interface FaceOptions { d?: number; /** false: faces into the building */ out?: boolean; openings?: Opening[]; /** split heights, for vertex shading */ cuts?: number[]; at?: number[]; step?: number; uv?: [number, number] }

/** Simple solid used for collisions: world-aligned to the local grid. */
export class Solid {
  v: number[] = []; i: number[] = [];
  tri(a: number[], b: number[], c: number[]) { const k = this.v.length / 3; this.v.push(...a, ...b, ...c); this.i.push(k, k + 1, k + 2); }
  quad(a: number[], b: number[], c: number[], d: number[]) { const k = this.v.length / 3; this.v.push(...a, ...b, ...c, ...d); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  /** Box in a wall frame. */
  box(f: Frame, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number) { const P = (s: number, y: number, d: number) => { f.at(s, d); return [f.px, y, f.pz]; }; const a = P(s0, y0, d1), b = P(s1, y0, d1), c = P(s1, y1, d1), d = P(s0, y1, d1), e = P(s0, y0, d0), g = P(s1, y0, d0), h = P(s1, y1, d0), k = P(s0, y1, d0); this.quad(a, b, c, d); this.quad(g, e, k, h); this.quad(e, a, d, k); this.quad(b, g, h, c); this.quad(d, c, h, k); this.quad(e, g, b, a); }
  /** Axis-aligned box in the local grid. */
  rect(u0: number, v0: number, u1: number, v1: number, y0: number, y1: number) { this.box(Frame.line(u0, v1, u1, v1), 0, u1 - u0, y0, y1, v0 - v1, 0); }
}

export class Builder {
  readonly bufs = new Map<Slot, Buf>(); private b: Buf; private name: Slot = 'wall';
  /** Tint multiplies the material, 1 = unchanged. */ tr = 1; tg = 1; tb = 1;
  /** Sky visibility 0..1: dims ambient light only. */ ao = 1; aoAt: ((s: number, y: number, d: number) => number) | null = null;
  lamp: LampRow | null = null; f: Frame = Frame.line(0, 0, 1, 0);
  constructor(/** 1 = close detail, 0 = simplified */ readonly hi: boolean, readonly solid: Solid = new Solid(), /** far away: flat windows, no wall thickness */ readonly plain = false) { this.b = this.buf('wall'); }
  private buf(s: Slot) { let b = this.bufs.get(s); if (!b) this.bufs.set(s, (b = new Buf())); return b; }
  /** Lets a building use another stone for the shared details. */ alias: Partial<Record<Slot, Slot>> = {};
  /** Brightens the `pale` stone of one building. */ gain = 1;
  slot(s: Slot): this { s = this.alias[s] ?? s; if (s !== this.name) { this.name = s; this.b = this.buf(s); } return this; }
  tint(r: number, g = r, b = r): this { this.tr = r; this.tg = g; this.tb = b; return this; }
  in(f: Frame): this { this.f = f; return this; }
  get tris() { let n = 0; for (const b of this.bufs.values()) n += b.ni / 3; return n; }

  /** Raw vertex in the local grid. */
  xyz(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, ao = this.ao): number {
    const b = this.b; b.need(1, 0); const i = b.nv++, L = this.lamp; b.p[i * 3] = x; b.p[i * 3 + 1] = y; b.p[i * 3 + 2] = z; b.n[i * 4] = nx * 127; b.n[i * 4 + 1] = ny * 127; b.n[i * 4 + 2] = nz * 127; b.t[i * 2] = u; b.t[i * 2 + 1] = v;
    const w = this.name === 'pale' ? 170 * this.gain : 170, q = (k: number) => Math.max(0, Math.min(255, k * w + .5)); b.c[i * 4] = q(this.tr); b.c[i * 4 + 1] = q(this.tg); b.c[i * 4 + 2] = q(this.tb); b.c[i * 4 + 3] = Math.max(0, Math.min(255, ao * 255 + .5));
    if (L) { const k = 32767, along = L.axis ? z : x, cross = (L.axis ? x : z) - L.c, c = (t: number) => Math.max(-k, Math.min(k, Math.round(t * k))); b.l[i * 4] = c((along - L.phase) / L.pitch / 64); b.l[i * 4 + 1] = c(cross / 32); b.l[i * 4 + 2] = c((y - L.y) / 32); b.l[i * 4 + 3] = c((L.axis ? -1 : 1) * Math.min(1, (L.power ?? 1) * .25)); }
    return i;
  }
  /** Free data for shaders that need more than a uv (glass panes). */
  data(i: number, a: number, b: number, c: number, d: number) { const l = this.b.l, k = 32767; l[i * 4] = a * k; l[i * 4 + 1] = b * k; l[i * 4 + 2] = c * k; l[i * 4 + 3] = d * k; }
  /** Vertex in the current wall frame. */
  vert(s: number, y: number, d: number, ns: number, ny: number, nd: number, u: number, v: number, ao?: number): number { const f = this.f; f.at(s, d); f.dir(s, ns, nd); return this.xyz(f.px, y, f.pz, f.nx, ny, f.nz, u, v, ao ?? (this.aoAt ? this.aoAt(s, y, d) : this.ao)); }
  tri(a: number, b: number, c: number) { const q = this.b; q.need(0, 3); q.ix[q.ni++] = a; q.ix[q.ni++] = b; q.ix[q.ni++] = c; }
  quad(a: number, b: number, c: number, d: number) { const q = this.b; q.need(0, 6); const i = q.ix; let n = q.ni; i[n++] = a; i[n++] = b; i[n++] = c; i[n++] = a; i[n++] = c; i[n++] = d; q.ni = n; }

  /** Flat (or curved) wall with openings cut out. Bottom and top may follow functions (gables, arches). */
  face(s0: number, s1: number, bottom: Along, top: Along, o: FaceOptions = {}) {
    const d = o.d ?? 0, out = o.out ?? true, nd = out ? 1 : -1, [ou, ov] = o.uv ?? [0, 0], op = o.openings ?? [], S = new Set<number>([s0, s1]);
    const add = (s: number) => { if (s > s0 + 1e-4 && s < s1 - 1e-4) S.add(s); }; for (const q of op) { add(q.s0); add(q.s1); q.at?.forEach(add); } o.at?.forEach(add);
    const step = o.step ?? (this.f.curved ? (this.hi ? .8 : 1.8) : 1e9); let L = [...S].sort((a, b) => a - b); if (step < 1e8) { const M: number[] = []; for (let i = 0; i < L.length - 1; i++) { const k = Math.ceil((L[i + 1] - L[i]) / step); for (let j = 0; j < k; j++) M.push(L[i] + (L[i + 1] - L[i]) * j / k); } M.push(s1); L = M; }
    const cuts = o.cuts ?? [];
    for (let i = 0; i < L.length - 1; i++) {
      const a = L[i], b = L[i + 1], m = (a + b) / 2, e = (b - a) * 1e-4, A = a + e, B = b - e; if (b - a < 1e-4) continue;
      const inside = op.filter(q => m > q.s0 && m < q.s1 && ev(q.hi, m) > ev(q.lo, m)).sort((p, q) => ev(p.lo, m) - ev(q.lo, m)); let lo: Along = bottom; const run: [Along, Along][] = []; for (const q of inside) { if (ev(q.lo, m) > ev(lo, m) + 1e-4) run.push([lo, q.lo]); lo = q.hi; } if (ev(top, m) > ev(lo, m) + 1e-4) run.push([lo, top]);
      for (const [p, q] of run) {
        const la = ev(p, A), lb = ev(p, B), ha = ev(q, A), hb = ev(q, B), y: number[] = cuts.filter(c => c > Math.max(la, lb) + .02 && c < Math.min(ha, hb) - .02), row = [[la, lb], ...y.map(c => [c, c]), [ha, hb]]; let pa = -1, pb = -1;
        for (const [ya, yb] of row) { const va = this.vert(a, ya, d, 0, 0, nd, (out ? a : -a) + ou, ya + ov), vb = this.vert(b, yb, d, 0, 0, nd, (out ? b : -b) + ou, yb + ov); if (pa >= 0) out ? this.quad(pa, pb, vb, va) : this.quad(pb, pa, va, vb); pa = va; pb = vb; }
      }
    }
  }
  /** Box in the wall frame. `skip`: any of f(ront) b(ack) l r t u(nder). */
  box(s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, skip = '') {
    const n = this.f.curved ? Math.max(1, Math.ceil((s1 - s0) / 1.2)) : 1, V = (s: number, y: number, d: number, a: number, b: number, c: number, u: number, v: number) => this.vert(s, y, d, a, b, c, u, v);
    for (let k = 0; k < n; k++) { const a = s0 + (s1 - s0) * k / n, b = s0 + (s1 - s0) * (k + 1) / n;
      if (!skip.includes('f')) this.quad(V(a, y0, d1, 0, 0, 1, a, y0), V(b, y0, d1, 0, 0, 1, b, y0), V(b, y1, d1, 0, 0, 1, b, y1), V(a, y1, d1, 0, 0, 1, a, y1));
      if (!skip.includes('b')) this.quad(V(b, y0, d0, 0, 0, -1, -b, y0), V(a, y0, d0, 0, 0, -1, -a, y0), V(a, y1, d0, 0, 0, -1, -a, y1), V(b, y1, d0, 0, 0, -1, -b, y1));
      if (!skip.includes('t')) this.quad(V(a, y1, d1, 0, 1, 0, a, d1), V(b, y1, d1, 0, 1, 0, b, d1), V(b, y1, d0, 0, 1, 0, b, d0), V(a, y1, d0, 0, 1, 0, a, d0));
      if (!skip.includes('u')) this.quad(V(a, y0, d0, 0, -1, 0, a, d0), V(b, y0, d0, 0, -1, 0, b, d0), V(b, y0, d1, 0, -1, 0, b, d1), V(a, y0, d1, 0, -1, 0, a, d1)); }
    if (!skip.includes('l')) this.quad(V(s0, y0, d0, -1, 0, 0, d0, y0), V(s0, y0, d1, -1, 0, 0, d1, y0), V(s0, y1, d1, -1, 0, 0, d1, y1), V(s0, y1, d0, -1, 0, 0, d0, y1));
    if (!skip.includes('r')) this.quad(V(s1, y0, d1, 1, 0, 0, -d1, y0), V(s1, y0, d0, 1, 0, 0, -d0, y0), V(s1, y1, d0, 1, 0, 0, -d0, y1), V(s1, y1, d1, 1, 0, 0, -d1, y1));
  }
  /**
   * Cross-section pulled along the wall. Profile points are [y, d] from bottom to top for something that faces out. `vv` gives the texture v of each point (default: metres).
   * `ends` closes the two ends.
   */
  run(s0: number, s1: number, profile: [number, number][], o: { ends?: boolean; vv?: number[]; uk?: number; smooth?: boolean; step?: number } = {}) {
    const n = Math.max(1, Math.ceil((s1 - s0) / (o.step ?? (this.f.curved ? (this.hi ? .7 : 1.6) : 1e9)))), k = o.uk ?? 1; let len = 0; const m = profile.length, L = [0]; for (let i = 1; i < m; i++) L.push((len += Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]))); const nor = (i: number): [number, number] => { const [a, b] = profile[i], [c, d] = profile[i + 1], q = Math.hypot(c - a, d - b) || 1; return [-(d - b) / q, (c - a) / q]; };
    for (let i = 0; i < m - 1; i++) { let [ny, nd] = nor(i), n0: [number, number] = [ny, nd], n1 = n0; if (o.smooth) { if (i) { const p = nor(i - 1); n0 = norm2(p[0] + ny, p[1] + nd); } if (i < m - 2) { const p = nor(i + 1); n1 = norm2(p[0] + ny, p[1] + nd); } } const v0 = o.vv ? o.vv[i] : profile[0][0] + L[i], v1 = o.vv ? o.vv[i + 1] : profile[0][0] + L[i + 1]; let pa = -1, pb = -1;
      for (let j = 0; j <= n; j++) { const s = s0 + (s1 - s0) * j / n, a = this.vert(s, profile[i][0], profile[i][1], 0, n0[0], n0[1], s * k, v0), b = this.vert(s, profile[i + 1][0], profile[i + 1][1], 0, n1[0], n1[1], s * k, v1); if (j) this.quad(pa, a, b, pb); pa = a; pb = b; } }
    if (o.ends) for (const e of [0, 1]) { const s = e ? s1 : s0, c = [profile.reduce((a, p) => a + p[0], 0) / m, profile.reduce((a, p) => a + p[1], 0) / m], q = profile.map(p => this.vert(s, p[0], p[1], e ? 1 : -1, 0, 0, p[1], p[0])), z = this.vert(s, c[0], c[1], e ? 1 : -1, 0, 0, c[1], c[0]); for (let i = 0; i < m; i++) { const a = q[i], b = q[(i + 1) % m]; e ? this.tri(z, a, b) : this.tri(z, b, a); } }
  }
  /**
   * Cross-section pulled round an arch centred at (sc, yc). Profile points are [radius, d]; walk from the inside of the opening outwards over the front.
   * u runs along the arch in metres at `ur` (default: first radius), times uk.
   */
  arch(sc: number, yc: number, profile: [number, number][], n: number, o: { a0?: number; a1?: number; vv?: number[]; uk?: number; ur?: number; smooth?: boolean; clip?: number } = {}) {
    const a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI, m = profile.length, k = (o.uk ?? 1) * (o.ur ?? profile[0][0]); let len = 0; const L = [0]; for (let i = 1; i < m; i++) L.push((len += Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1])));
    const nor = (i: number): [number, number] => { const [a, b] = profile[i], [c, d] = profile[i + 1], q = Math.hypot(c - a, d - b) || 1; return [-(d - b) / q, (c - a) / q]; };
    for (let i = 0; i < m - 1; i++) { const [nr, nd] = nor(i); let n0: [number, number] = [nr, nd], n1 = n0; if (o.smooth) { if (i) { const p = nor(i - 1); n0 = norm2(p[0] + nr, p[1] + nd); } if (i < m - 2) { const p = nor(i + 1); n1 = norm2(p[0] + nr, p[1] + nd); } } const v0 = o.vv ? o.vv[i] : L[i], v1 = o.vv ? o.vv[i + 1] : L[i + 1]; let pa = -1, pb = -1;
      for (let j = 0; j <= n; j++) { const t = a0 + (a1 - a0) * j / n, c = Math.cos(t), q = Math.sin(t), P = (r: number, d: number, w: [number, number], v: number) => { let s = -c * r; if (o.clip) s = Math.max(-o.clip, Math.min(o.clip, s)); return this.vert(sc + s, yc + q * r, d, -c * w[0], q * w[0], w[1], t * k, v); }, a = P(profile[i][0], profile[i][1], n0, v0), b = P(profile[i + 1][0], profile[i + 1][1], n1, v1); if (j) this.quad(pa, a, b, pb); pa = a; pb = b; } }
  }
  /** Surface of revolution round a vertical axis in the local grid. Profile [r, y] from bottom to top (outside faces out). */
  lathe(x: number, z: number, profile: [number, number][], n: number, o: { a0?: number; a1?: number; flat?: boolean; vv?: number[]; uk?: number; turn?: number; facet?: boolean } = {}) {
    const a0 = (o.a0 ?? 0) + (o.turn ?? 0), a1 = (o.a1 ?? Math.PI * 2) + (o.turn ?? 0), m = profile.length; let len = 0; const L = [0]; for (let i = 1; i < m; i++) L.push((len += Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]))); const nor = (i: number): [number, number] => { const [a, b] = profile[i], [c, d] = profile[i + 1], q = Math.hypot(c - a, d - b) || 1; return [(d - b) / q, -(c - a) / q]; };
    const rm = Math.max(...profile.map(p => p[0]));
    for (let i = 0; i < m - 1; i++) { const [nr, ny] = nor(i); let n0: [number, number] = [nr, ny], n1 = n0; if (!o.flat) { if (i) { const p = nor(i - 1); if (p[0] * nr + p[1] * ny > .5) n0 = norm2(p[0] + nr, p[1] + ny); } if (i < m - 2) { const p = nor(i + 1); if (p[0] * nr + p[1] * ny > .5) n1 = norm2(p[0] + nr, p[1] + ny); } } const v0 = o.vv ? o.vv[i] : profile[0][1] + L[i], v1 = o.vv ? o.vv[i + 1] : profile[0][1] + L[i + 1];
      for (let j = 0; j < n; j++) { const t0 = a0 + (a1 - a0) * j / n, t1 = a0 + (a1 - a0) * (j + 1) / n, tm = (t0 + t1) / 2, V = (t: number, k: number, w: [number, number], v: number) => { const [r, y] = profile[k], q = o.facet ? tm : t; return this.xyz(x + Math.cos(t) * r, y, z + Math.sin(t) * r, Math.cos(q) * w[0], w[1], Math.sin(q) * w[0], -t * rm * (o.uk ?? 1), v); }; const a = V(t0, i, n0, v0), b = V(t1, i, n0, v0), c = V(t1, i + 1, n1, v1), d = V(t0, i + 1, n1, v1); this.quad(b, a, d, c); } }
  }
  /** Horizontal rectangle in the local grid, split so vertex shading has something to work with. */
  plate(u0: number, v0: number, u1: number, v1: number, y: number, up = true, step = 1e9, ao?: (u: number, v: number) => number) {
    const n = Math.max(1, Math.round((u1 - u0) / step)), m = Math.max(1, Math.round((v1 - v0) / step)), id: number[] = []; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const u = u0 + (u1 - u0) * i / n, v = v0 + (v1 - v0) * j / m; id.push(this.xyz(u, y, v, 0, up ? 1 : -1, 0, u, v, ao ? ao(u, v) : this.ao)); }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = b + n + 1, d = a + n + 1; up ? this.quad(id[d], id[c], id[b], id[a]) : this.quad(id[a], id[b], id[c], id[d]); }
  }
  /** Flat convex polygon with a given normal; uv from two in-plane axes. Points counter-clockwise seen from the normal side. */
  poly(pts: number[][], n: [number, number, number], uv: (p: number[]) => [number, number], ao?: (p: number[]) => number) { const id = pts.map(p => { const [u, v] = uv(p); return this.xyz(p[0], p[1], p[2], n[0], n[1], n[2], u, v, ao ? ao(p) : this.ao); }); for (let i = 1; i < id.length - 1; i++) this.tri(id[0], id[i], id[i + 1]); }
  /** Copies a prepared mesh into the current slot. */
  stamp(m: { p: ArrayLike<number>; n: ArrayLike<number>; ao?: ArrayLike<number>; i: ArrayLike<number> }, x: number, y: number, z: number, scale = 1, turn = 0, uvScale = 1) { const c = Math.cos(turn), s = Math.sin(turn), k = this.b.nv; for (let i = 0; i < m.p.length; i += 3) { const a = m.p[i] * scale, b = m.p[i + 1] * scale, d = m.p[i + 2] * scale, na = m.n[i], nb = m.n[i + 1], nd = m.n[i + 2]; this.xyz(x + a * c + d * s, y + b, z - a * s + d * c, na * c + nd * s, nb, -na * s + nd * c, (a + d) * uvScale, b * uvScale, (m.ao ? m.ao[i / 3] : 1) * this.ao); } for (let i = 0; i < m.i.length; i += 3) this.tri(k + m.i[i], k + m.i[i + 1], k + m.i[i + 2]); }
}
const norm2 = (a: number, b: number): [number, number] => { const l = Math.hypot(a, b) || 1; return [a / l, b / l]; };
