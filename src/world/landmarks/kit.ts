/** Stanford's building kit: arcades of round arches on short columns, rock-faced voussoirs, mullioned windows, timber ceilings, doors, steps. */
import { rng, type Rng } from '../../core/rng';
import { Frame } from './frame';
import { Builder, type Along, type LampRow, type Opening } from './mesh';

export interface Column { x: number; y: number; z: number; /** facing, radians about +y */ turn: number; /** radius and height relative to the standard column (0.30 m, 2.42 m) */ w: number; h: number; /** sky visibility */ ao: number; lamp: LampRow | null; /** 0 round with capital, 1 fluted pilaster */ kind: 0 | 1 }
export const COL_H = 2.42, HALF = .47;
/** Lamps hang on every second bay; the glow shader assumes this spacing when it turns bays into metres. */
export const LAMP_PITCH = 10.4;

/** Small random stream that depends only on a place, so both versions of a cell agree. */
export const at = (x: number, z: number) => { let h = Math.imul(Math.round(x * 16), 0x9e3779b1) ^ Math.imul(Math.round(z * 16), 0x85ebca77); return () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0; const t = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((t ^ (t >>> 15)) >>> 0) / 4294967296; }; };
/** Everything one landmark is made of. */
export class Kit {
  cols: Column[] = []; readonly r: Rng; /** Brightness of carved bands, to match the stone they sit in. */ carve = 1;
  constructor(readonly b: Builder, seed = 'quad') { this.r = rng(seed); }
  get hi() { return this.b.hi; }

  column(f: Frame, s: number, d: number, y: number, w = 1, h = 1, ao = .9, kind: 0 | 1 = 0) { f.at(s, d); const x = f.px, z = f.pz; f.dir(s, 0, 1); this.cols.push({ x, y, z, turn: Math.atan2(-f.nz, f.nx), w, h, ao, lamp: this.b.lamp, kind }); const q = .31 * w; this.b.solid.box(f, s - q, s + q, y - .3, y + COL_H * h, d - q, d + q); }

  /** One ring of wedge stones. `side` +1 on the outside of the wall, -1 on the inside. */
  voussoirs(f: Frame, s: number, y: number, R: number, W: number, clip: number, d: number, side: 1 | -1, rough = 1) {
    if (this.b.plain || (!this.hi && side < 0)) return; f.at(s, d); const b = this.b.in(f), r = at(f.px * 7.3 + side, f.pz * 5.1 + y), n = Math.max(9, 2 * Math.round(R * 3.4) + 1), sg = side; // same stones near and far
    for (let k = 0; k < n; k++) {
      const g = .012 / R, t0 = Math.PI * k / n + g, t1 = Math.PI * (k + 1) / n - g, tm = (t0 + t1) / 2, out = R + W + (k % 2 ? .05 : -.05) + (r() - .5) * .09, p = d + sg * (.035 + r() * .03), c = p + sg * (.035 + r() * .07) * rough, q = .84 + r() * .3, h = (r() - .5) * .12; b.slot('rock').tint(q + h, q, q - h);
      const P = (rad: number, t: number): [number, number] => [Math.max(-clip, Math.min(clip, -Math.cos(t) * rad)), Math.sin(t) * rad], uv = (rad: number, t: number): [number, number] => [(rad - R) + k * 1.7, (t - tm) * (R + W / 2) + k * .77], a = P(R, t0), e = P(R, t1), u = P(out, t0), v = P(out, t1), m = P((R + out) / 2 + (r() - .5) * .12, tm + (r() - .5) * .3 / n);
      if (!this.hi) { const V = (w: [number, number], z: number, ny: number, nd: number, t: [number, number]) => b.vert(s + w[0], y + w[1], z, 0, ny, nd, t[0], t[1]); b.quad(V(a, p + .03, 0, 1, uv(R, t0)), V(e, p + .03, 0, 1, uv(R, t1)), V(v, p + .03, 0, 1, uv(out, t1)), V(u, p + .03, 0, 1, uv(out, t0))); if (u[1] + v[1] > R * 1.2) b.quad(V(u, p + .03, 1, 0, [0, 0]), V(v, p + .03, 1, 0, [.4, 0]), V(v, d, 1, 0, [.4, .1]), V(u, d, 1, 0, [0, .1])); continue; }
      // rock face: four slopes round an off-centre peak, normals leaned halfway back so the light rolls over them
      const V = (w: [number, number], z: number, ns: number, ny: number, nd: number, t: [number, number]) => { const l = Math.hypot(ns, ny, nd); return b.vert(s + w[0], y + w[1], z, ns / l, ny / l, nd / l, t[0], t[1]); };
      const cs = m[0], cy = m[1], N = (w: [number, number]): [number, number, number] => [(w[0] - cs) * .9, (w[1] - cy) * .9, sg]; const ia = V(a, p, ...N(a), uv(R, t0)), ie = V(e, p, ...N(e), uv(R, t1)), iu = V(u, p, ...N(u), uv(out, t0)), iv = V(v, p, ...N(v), uv(out, t1)), im = V(m, c, 0, 0, sg, uv((R + out) / 2, tm));
      // t grows from the left springing over the top: a(inner,t0) e(inner,t1) v(outer,t1) u(outer,t0)
      const T = (i: number, j: number, l: number) => (sg > 0 ? b.tri(i, j, l) : b.tri(i, l, j)); T(ia, ie, im); T(ie, iv, im); T(iv, iu, im); T(iu, ia, im);
      const E = (w0: [number, number], w1: [number, number], ns: number, ny: number) => { const l = Math.hypot(ns, ny) || 1; ns /= l; ny /= l; const q0 = b.vert(s + w0[0], y + w0[1], p, ns, ny, 0, 0, 0), q1 = b.vert(s + w1[0], y + w1[1], p, ns, ny, 0, .3, 0), q2 = b.vert(s + w1[0], y + w1[1], d - sg * .02, ns, ny, 0, .3, .08), q3 = b.vert(s + w0[0], y + w0[1], d - sg * .02, ns, ny, 0, 0, .08); sg > 0 ? b.quad(q0, q1, q2, q3) : b.quad(q1, q0, q3, q2); };
      E(u, v, u[0] + v[0], u[1] + v[1]); E(v, e, v[1], -v[0]); E(a, u, -a[1], a[0]);
    }
    b.tint(1);
  }

  /** Carved arch: bead, scroll band, dentil hood. Texture rows are in the carve atlas (see tools/assets/landmarks/carve.mjs). */
  archivolt(f: Frame, s: number, y: number, R: number, W: number, d: number, o: { clip?: number; hood?: boolean; out?: number } = {}) {
    if (this.b.plain) { this.b.in(f).slot('carve').tint(this.carve).arch(s, y, [[R, d + .03], [R + W, d + .03]], 8, { ur: R + W / 2, uk: .5, vv: [CARVE.scroll[0], CARVE.scroll[1]], clip: o.clip }); return; }
    const b = this.b.in(f).slot('carve').tint(this.carve), n = this.hi ? Math.max(20, Math.round(R * 11)) : 12, e = o.out ?? .09, w = Math.min(.12, W * .16), band = R + W - w, u = 1 / 2, clip = o.clip;
    b.arch(s, y, [[R, d - .02], [R, d + e * .5]], n, { ur: R, uk: u, vv: [CARVE.plain[0], CARVE.plain[1]], clip }); b.arch(s, y, [[R, d + e * .5], [R + w * .55, d + e], [R + w, d + e * .6]], n, { ur: R, uk: u, vv: [CARVE.bead[0], (CARVE.bead[0] + CARVE.bead[1]) / 2, CARVE.bead[1]], smooth: true, clip });
    b.arch(s, y, [[R + w, d + e * .6], [band, d + e * .6]], n, { ur: R + W / 2, uk: u, vv: [CARVE.scroll[0], CARVE.scroll[1]], clip });
    if (o.hood ?? true) { b.arch(s, y, [[band, d + e * .6], [band + w * .2, d + e * 1.5]], n, { ur: R + W, uk: u, vv: [CARVE.plain[0], CARVE.plain[1]], clip }); b.arch(s, y, [[band + w * .2, d + e * 1.5], [R + W, d + e * 1.5]], n, { ur: R + W, uk: u, vv: [CARVE.dentil[0], CARVE.dentil[1]], clip }); }
    b.arch(s, y, [[R + W, d + e * (o.hood ?? true ? 1.5 : .6)], [R + W, d - .02]], n, { ur: R + W, uk: u, vv: [CARVE.plain[0], CARVE.plain[1]], clip });
  }

  /** Round carved medallion set into the wall. */
  medallion(f: Frame, s: number, y: number, r: number, d: number, which = 0) { if (this.b.plain) return; const b = this.b.in(f).slot('carve').tint(this.carve), n = this.hi ? 18 : 8, c: [number, number] = [(which % 4 + .5) / 4, (CARVE.rose[0] + CARVE.rose[1]) / 2], R = .124, k = b.vert(s, y, d + .05, 0, 0, 1, c[0], c[1]); let p = -1; for (let i = 0; i <= n; i++) { const t = i / n * Math.PI * 2, q = b.vert(s + Math.cos(t) * r, y + Math.sin(t) * r, d + .05, 0, 0, 1, c[0] + Math.cos(t) * R, c[1] + Math.sin(t) * R); if (i) b.tri(k, p, q); p = q; } b.slot('trim'); b.arch(s, y, [[r, d + .05], [r + .02, d + .09], [r + .09, d + .09], [r + .12, d]], n, { a0: 0, a1: Math.PI * 2 }); }

  /**
   * Arcade wall on column axes `X` (positions along f). d = 0 is the outer face, the wall is T thick. `ends` are where the wall itself starts and stops; anything beyond the first and last axis is a solid pier.
   */
  arcade(f: Frame, X: number[], ends: [number, number], o: { y: number; top: Along; foot: number; T?: number; ring?: 'rock' | 'carve' | 'smooth'; inner?: 'rock' | 'none'; spring?: number; support?: 'column' | 'cluster' | 'pier' | 'none'; inside?: number; ceil?: number; W?: number; pier?: number; topAt?: number[]; openings?: Opening[]; crown?: boolean; cuts?: number[]; shadeTop?: number }) {
    const b = this.b.in(f), T = o.T ?? .8, sp = o.y + (o.spring ?? COL_H), n = X.length - 1, half = (o.pier ?? HALF * 2) / 2, op: Opening[] = [], arc: [number, number, number][] = [], inside = o.inside ?? .4, W = o.W ?? .6, [L, E] = ends, pl = X[0] - L > .6, pr = E - X[n] > .6, sup = o.support ?? 'column';
    for (let i = 0; i < n; i++) { const c = (X[i] + X[i + 1]) / 2, R = (X[i + 1] - X[i]) / 2 - half, seg = this.hi ? Math.max(12, Math.round(R * 6)) : b.plain ? 6 : 8, at: number[] = []; for (let k = 1; k < seg; k++) at.push(c - Math.cos(Math.PI * k / seg) * R); op.push({ s0: c - R, s1: c + R, lo: sp - 1, hi: s => sp + Math.sqrt(Math.max(0, R * R - (s - c) ** 2)), at }); arc.push([c, R, seg]); }
    const st = o.shadeTop; b.slot('wall').tint(1); b.ao = 1; b.aoAt = st ? (_s, y) => (y > st - .05 ? .5 : 1) : null; b.face(L, E, sp, o.top, { openings: [...op, ...(o.openings ?? [])], cuts: [...(st ? [st - 1.1] : []), ...(o.cuts ?? [])], at: o.topAt });
    const it = o.ceil ?? o.top; b.aoAt = (_s, y) => inside * (1 - .35 * Math.max(0, y - sp) / 3); if (!b.plain) b.face(L, E, sp, it, { openings: op, d: -T, out: false, at: o.topAt }); b.aoAt = null;
    for (const [i, [c, R, seg]] of arc.entries()) { b.slot('trim').tint(1); b.aoAt = (_s, _y, d) => (d < -T * .5 ? inside + .1 : .85); b.arch(c, sp, [[R, -T], [R, 0]], seg); b.aoAt = null; const clip = R + half - .004, w = Math.min(W, R * .42);
      if (o.ring === 'carve') this.archivolt(f, c, sp, R, w, 0, { clip }); else this.voussoirs(f, c, sp, R, w, clip, 0, 1, o.ring === 'smooth' ? .25 : 1); if (o.inner !== 'none' && this.hi) { b.ao = inside + .08; this.voussoirs(f, c, sp, R, w, clip, -T, -1, .8); b.ao = 1; } void i; }
    // solid ends with a moulded impost
    for (const [w, a, c] of [[pl, L, X[0] - .34], [pr, X[n] + .34, E]] as const) if (w) { b.slot('wall').tint(1); b.box(a, c, o.foot, sp, -T, 0, 'tu'); if (this.hi) { b.slot('trim'); b.box(a - .04, c + .02, sp - .2, sp, -T - .05, .05); b.slot('wall').tint(.97); b.box(a - .03, c + .03, o.foot, o.y + .55, -T - .05, .06, 'u'); } b.solid.box(f, a, c, o.foot, sp, -T, 0); }
    if (sup !== 'none') X.forEach((s, i) => { if ((i === 0 && !pl && sup !== 'pier') || (i === n && !pr && sup !== 'pier')) return; if (sup === 'cluster') this.cluster(f, s, -T / 2, o.y, sp - o.y); else if (sup === 'pier') this.pier(f, s, half, o.y, sp, o.foot, T); else this.column(f, s, -T / 2, o.y, 1, (sp - o.y) / COL_H, .85); });
    for (let i = 0; i <= n; i++) { const l = i ? arc[i - 1][1] : 0, r = i < n ? arc[i][1] : 0, h = Math.min(l || r, r || l); b.solid.box(f, X[i] - (l ? half + l * .38 : .3), X[i] + (r ? half + r * .38 : .3), sp + h * .45, sp + h * .85, -T, 0); }
    const cr = sp + Math.max(...arc.map(a => a[1])) * .85, tp = typeof o.top === 'number' ? o.top : Math.min(o.top(L), o.top(E)); if (tp > cr) b.solid.box(f, L, E, cr, tp, -T, 0);
  }
  /** Square pier with corner colonnettes, for the wide arches of the outer front. */
  pier(f: Frame, s: number, half: number, y: number, sp: number, foot: number, T: number) { const b = this.b.in(f); b.slot('wall').tint(1); b.ao = .92; const q = this.hi ? .15 : 0; b.box(s - half + q, s + half - q, y, sp - .32, -T, 0, 'tu'); if (q) { b.box(s - half + .02, s + half - .02, y, sp - .32, -T + q, -q, 'tu'); for (const k of [-1, 1]) for (const j of [0, 1]) this.column(f, s + k * (half - .1), j ? -.1 : -T + .1, y + .3, .36, (sp - .36 - y - .3) / COL_H); } b.slot('trim').tint(1); b.box(s - half - .08, s + half + .08, foot, y + .3, -T - .1, .1, 'u'); b.slot('carve'); for (const k of [0, 1]) { const F = k ? Frame.facing(...this.pt(f, s + half + .02, -T - .06), ...this.nd(f, s, -1)) : f.shift(s - half - .02, .06); b.in(F); b.run(0, 2 * half + .04, [[sp - .36, 0], [sp - .12, .05]], { vv: [CARVE.leaf[0], CARVE.leaf[1]], uk: .5 }); } b.in(f); b.slot('trim'); b.box(s - half - .02, s + half + .02, sp - .36, sp - .12, -T - .06, .06, 'fbtu'); b.box(s - half - .1, s + half + .1, sp - .12, sp, -T - .13, .13, ''); b.ao = 1; b.solid.box(f, s - half, s + half, foot, sp, -T, 0); }
  private pt(f: Frame, s: number, d: number): [number, number] { f.at(s, d); return [f.px, f.pz]; }
  private nd(f: Frame, s: number, k: number): [number, number] { f.dir(s, 0, k); return [f.nx, f.nz]; }

  /** Four slim columns round a fluted pier, on one plinth and under one carved band. */
  cluster(f: Frame, s: number, d: number, y: number, h: number, ao = .85, w = 1) {
    const b = this.b.in(f), H = h - .34, q = .62 * w, e = .27; b.ao = ao; b.slot('trim').tint(1); b.box(s - q - .14, s + q + .14, y - .02, y + .16, d - e - .22, d + e + .22, 'u'); for (const k of [-1, 1]) for (const j of [-1, 1]) this.column(f, s + k * q * .72, d + j * e, y + .16, .58, (H - .16) / COL_H, ao); b.box(s - q * .42, s + q * .42, y + .16, y + H, d - e * .8, d + e * .8, 'tu');
    if (this.hi) for (const j of [-1, 1]) for (let k = -2; k <= 2; k++) b.box(s + k * q * .16 - .025, s + k * q * .16 + .025, y + .3, y + H - .2, j > 0 ? d + e * .8 : d - e * .8 - .03, j > 0 ? d + e * .8 + .03 : d - e * .8, j > 0 ? 'btu' : 'ftu');
    b.slot('carve'); for (const j of [1, -1]) { const F = f.shift(0, d + j * (e + .16)); b.in(F); if (j > 0) b.run(s - q - .1, s + q + .1, [[y + H, 0], [y + H + .24, .04]], { vv: [CARVE.leaf[0], CARVE.leaf[1]], uk: .5 }); else b.face(s - q - .1, s + q + .1, y + H, y + H + .24, { out: false }); } b.in(f); b.slot('trim'); b.box(s - q - .1, s + q + .1, y + H, y + H + .24, d - e - .15, d + e + .15, 'ft'); b.box(s - q - .15, s + q + .15, y + H + .24, y + h, d - e - .22, d + e + .22); b.ao = 1;
    b.solid.box(f, s - q, s + q, y, y + h, d - e - .1, d + e + .1);
  }

  /** Walkway floor with a stone edge, and the timber ceiling above it. d runs from `d0` (back) to `d1` (outer edge of the step). */
  walk(f: Frame, s0: number, s1: number, d0: number, d1: number, y: number, foot: number, ceil: number, o: { inside?: number; beams?: number; edge?: boolean; ceilD?: [number, number]; check?: boolean } = {}) {
    const b = this.b.in(f), dark = o.inside ?? .4, W = d1 - d0; b.aoAt = (_s, _y, d) => Math.min(1, dark * .75 + (1 - dark * .75) * Math.max(0, (d - (d1 - 2.2)) / 2.2) ** 1.4); b.slot('floor').tint(1); const n = Math.max(1, Math.round((s1 - s0) / (this.hi ? 5.2 : 1e9))), cols = this.hi ? [d0, d0 + W * .4, d1 - 2.2, d1 - 1.2, d1 - .5] : [d0, d1 - .5];
    for (let j = 0; j < cols.length - 1; j++) for (let i = 0; i < n; i++) { const a = s0 + (s1 - s0) * i / n, c = s0 + (s1 - s0) * (i + 1) / n, V = (s: number, d: number) => { b.f.at(s, d); return b.xyz(b.f.px, y, b.f.pz, 0, 1, 0, b.f.px, b.f.pz, b.aoAt!(s, y, d)); }; b.quad(V(a, cols[j + 1]), V(c, cols[j + 1]), V(c, cols[j]), V(a, cols[j])); }
    b.aoAt = null; b.ao = .95; b.slot('trim').tint(.92, .9, .88); if (o.edge ?? true) { b.box(s0, s1, y - .16, y, d1 - .5, d1, 'bu'); b.slot('smooth').tint(.9); if (y - .16 > foot) b.face(s0, s1, foot, y - .16, { d: d1 - .04 }); } b.solid.box(f, s0, s1, foot - .5, y, d0, d1); b.tint(1);
    // ceiling
    const [c0, c1] = o.ceilD ?? [d0, d1 - .9]; b.slot('wood').tint(.9); b.aoAt = (_s, _y, d) => dark * (.55 + .5 * Math.max(0, (d - c0) / (c1 - c0))); const V = (s: number, d: number) => b.vert(s, ceil, d, 0, -1, 0, d, s); b.quad(V(s0, c0), V(s1, c0), V(s1, c1), V(s0, c1));
    if (this.hi) { const m = Math.max(1, Math.round((s1 - s0) / (o.beams ?? 1.75))); b.tint(.8); for (let i = 0; i <= m; i++) { const s = s0 + (s1 - s0) * i / m; b.box(s - .1, s + .1, ceil - .3, ceil, c0, c1, 'tfb'); } } b.aoAt = null; b.ao = 1; b.tint(1); b.solid.box(f, s0, s1, ceil, ceil + .15, c0, c1);
  }

  /** Hanging lanterns along a row (they light the walls through `LampRow`). */
  pendants(row: LampRow, a: number, z: number, ceil: number) { if (!this.hi) return; const b = this.b, keep = b.lamp; b.lamp = null; for (let k = Math.ceil((a - row.phase) / row.pitch); row.phase + k * row.pitch < z; k++) { const p = row.phase + k * row.pitch, x = row.axis ? row.c : p, q = row.axis ? p : row.c, y = row.y; b.slot('metal').tint(.35); b.lathe(x, q, [[.012, y + .22], [.012, ceil]], 4); b.lathe(x, q, [[.02, y + .2], [.07, y + .15], [.075, y + .12]], 8); b.slot('glow').tint(1); b.lathe(x, q, [[.015, y - .3], [.1, y - .17], [.135, y - .03], [.11, y + .09], [.07, y + .13]], 10); } b.lamp = keep; }

  /**
   * Window group: a grid of lights between stone mullions, set back in the wall. Returns the hole to cut out of the wall face.
   * The caller passes every returned opening to `face`.
   */
  window(f: Frame, s: number, y: number, cols: number, rows: number[], o: { w?: number; m?: number; d?: number; deep?: number; arch?: boolean; slot?: 'trim' | 'smooth'; seed?: number; style?: number; ao?: number; sill?: boolean; tint?: number } = {}): Opening {
    const b = this.b.in(f), w = o.w ?? .95, m = o.m ?? .22, D = o.d ?? 0, deep = o.deep ?? .34, W = cols * w + (cols - 1) * m, H = rows.reduce((a, c) => a + c, 0) + (rows.length - 1) * m, a = s - W / 2, e = s + W / 2, t = y + H, g = D - deep, R = W / 2, ao = b.ao; b.ao = ao * (o.ao ?? 1);
    const arch = o.arch ?? false, seg = this.hi ? 12 : 8, hi = (q: number) => t + Math.sqrt(Math.max(0, R * R - (q - s) ** 2)), pane = (s0: number, s1: number, y0: number, y1: number, style = o.style ?? 0, d = g + .02) => { b.slot('glass').tint(1); f.at(s0, d); const sd = at(f.px * 3.1, f.pz * 3.7 + y0)(), V = (q: number, h: number, u: number, v: number) => { const i = b.vert(q, h, d, 0, 0, 1, u, v); b.data(i, (s1 - s0) / 8, (y1 - y0) / 8, sd, style / 8); return i; }; b.quad(V(s0, y0, 0, 0), V(s1, y0, 1, 0), V(s1, y1, 1, 1), V(s0, y1, 0, 1)); };
    // reveal
    if (b.plain) { pane(a, e, y, t, 7, D - .01); if (arch) this.lunette(f, s, t, R, D - .01, 6); b.ao = ao; return { s0: a, s1: e, lo: y, hi: arch ? hi : t, at: arch ? Array.from({ length: 5 }, (_, k) => s - Math.cos(Math.PI * (k + 1) / 6) * R) : [] }; }
    b.slot('trim').tint(o.tint ?? 1); this.jambs(a, e, y, t, g, D); b.quad(b.vert(a, y, D, 0, 1, 0, a, 0), b.vert(e, y, D, 0, 1, 0, e, 0), b.vert(e, y, g, 0, 1, 0, e, deep), b.vert(a, y, g, 0, 1, 0, a, deep));
    if (arch) { b.arch(s, t, [[R, g], [R, D]], seg); } else { const k = b.ao; b.ao = k * .6; b.quad(b.vert(a, t, g, 0, -1, 0, a, 0), b.vert(e, t, g, 0, -1, 0, e, 0), b.vert(e, t, D, 0, -1, 0, e, deep), b.vert(a, t, D, 0, -1, 0, a, deep)); b.ao = k; }
    if (!this.hi) { pane(a, e, y, t, 7); if (arch) this.lunette(f, s, t, R, g + .02, seg); b.ao = ao; b.tint(1); return { s0: a, s1: e, lo: y, hi: arch ? hi : t, at: arch ? Array.from({ length: seg - 1 }, (_, k) => s - Math.cos(Math.PI * (k + 1) / seg) * R) : [] }; }
    const md = g + deep * .55; let yy = y; rows.forEach((h, j) => { for (let i = 0; i < cols; i++) { const q = a + i * (w + m); pane(q, q + w, yy, yy + h); } if (j < rows.length - 1) { b.slot('trim').tint(o.tint ?? 1); b.box(a, e, yy + h, yy + h + m, g, md, 'blr'); } yy += h + m; }); b.slot('trim').tint(o.tint ?? 1); for (let i = 1; i < cols; i++) { const q = a + i * (w + m) - m; b.box(q, q + m, y, t, g, md + .02, 'btu'); }
    if (arch) this.lunette(f, s, t, R, g + .02, seg);
    if (o.sill ?? true) { b.slot('trim').tint(o.tint ?? 1); b.box(a - .12, e + .12, y - .2, y, D - .02, D + .1, 'b'); } b.ao = ao; b.tint(1); return { s0: a, s1: e, lo: y, hi: arch ? hi : t, at: arch ? Array.from({ length: seg - 1 }, (_, k) => s - Math.cos(Math.PI * (k + 1) / seg) * R) : [] };
  }
  private jambs(a: number, e: number, y: number, t: number, g: number, D: number) { const b = this.b, w = D - g; b.quad(b.vert(a, y, D, 1, 0, 0, w, y), b.vert(a, y, g, 1, 0, 0, 0, y), b.vert(a, t, g, 1, 0, 0, 0, t), b.vert(a, t, D, 1, 0, 0, w, t)); b.quad(b.vert(e, y, g, -1, 0, 0, w, y), b.vert(e, y, D, -1, 0, 0, 0, y), b.vert(e, t, D, -1, 0, 0, 0, t), b.vert(e, t, g, -1, 0, 0, w, t)); }
  /** Half-round pane above an arched window or door. */
  lunette(f: Frame, s: number, y: number, R: number, d: number, seg: number, style = 1) { const b = this.b.in(f).slot('glass').tint(1), sd = this.r(), V = (a: number, h: number) => { const i = b.vert(s + a, y + h, d, 0, 0, 1, a / R / 2 + .5, h / R); b.data(i, R / 4, R / 8, sd, style / 8); return i; }, c = V(0, 0); let p = -1; for (let k = 0; k <= seg; k++) { const t = Math.PI * k / seg, q = V(Math.cos(t) * R, Math.sin(t) * R); if (k) b.tri(c, p, q); p = q; } }

  /** Panelled double door in a stone frame. */
  door(f: Frame, s: number, y: number, w: number, h: number, o: { d?: number; deep?: number; arch?: boolean; light?: number; ao?: number } = {}): Opening {
    const b = this.b.in(f), D = o.d ?? 0, deep = o.deep ?? .45, g = D - deep, a = s - w / 2, e = s + w / 2, R = w / 2, L = o.light ?? .7, t = y + h, seg = this.hi ? 12 : 8, ao = b.ao; b.ao = ao * (o.ao ?? .8); b.slot('trim').tint(1);
    this.jambs(a, e, y, t, g, D); if (o.arch) b.arch(s, t, [[R, g], [R, D]], seg); else b.quad(b.vert(a, t, g, 0, -1, 0, a, 0), b.vert(e, t, g, 0, -1, 0, e, 0), b.vert(e, t, D, 0, -1, 0, e, deep), b.vert(a, t, D, 0, -1, 0, a, deep));
    b.slot('wood').tint(1.2, 1.22, 1.15); const dh = h - (o.arch ? 0 : L); b.face(a, e, y, y + dh, { d: g }); if (this.hi) { const leaf = w / 2; for (let k = 0; k < 2; k++) { const l = a + k * leaf + .06, r = l + leaf - .12; b.box(l, r, y + .06, y + .3, g, g + .05, 'bu'); b.box(l, r, y + dh - .2, y + dh - .06, g, g + .05, 'b'); b.box(l, l + .12, y + .3, y + dh - .2, g, g + .05, 'btu'); b.box(r - .12, r, y + .3, y + dh - .2, g, g + .05, 'btu'); b.box(l + .12, r - .12, y + 1, y + 1.14, g, g + .05, 'blr'); } b.slot('metal').tint(1.4, 1.1, .5); for (const k of [-.12, .06]) b.box(s + k, s + k + .05, y + 1.05, y + 1.35, g + .05, g + .11, 'b'); b.slot('wood').tint(1.2, 1.22, 1.15); b.box(a, e, y + dh, y + dh + .1, g, g + .08, 'blr'); }
    if (o.arch) this.lunette(f, s, t, R, g + .02, seg, 2); else { b.slot('glass').tint(1); const sd = this.r(), V = (q: number, v: number, u: number, k: number) => { const i = b.vert(q, v, g + .02, 0, 0, 1, u, k); b.data(i, w / 8, L / 8, sd, 0); return i; }; b.quad(V(a, y + dh, 0, 0), V(e, y + dh, 1, 0), V(e, t, 1, 1), V(a, t, 0, 1)); }
    b.ao = ao; b.tint(1); return { s0: a, s1: e, lo: y, hi: o.arch ? q => t + Math.sqrt(Math.max(0, R * R - (q - s) ** 2)) : t, at: o.arch ? Array.from({ length: seg - 1 }, (_, k) => s - Math.cos(Math.PI * (k + 1) / seg) * R) : [] };
  }

  /** Straight flight. Bottom step at d = depth, top at d = 0; optional cheek walls. */
  steps(f: Frame, s0: number, s1: number, y0: number, y1: number, depth: number, o: { cheeks?: number; d?: number } = {}) { if (this.b.plain) return; const b = this.b.in(f), n = Math.max(1, Math.round((y1 - y0) / .16)), h = (y1 - y0) / n, t = depth / n, D = o.d ?? 0; b.slot('trim').tint(.95, .94, .92); b.ao = .95; for (let i = 0; i < n; i++) { const d = D + depth - i * t; b.box(s0, s1, y0 + i * h - (i ? .02 : .6), y0 + (i + 1) * h, D - .1, d, i ? 'bulr' : 'bu'); if (i) { b.box(s0, s0 + .001, y0 + i * h, y0 + (i + 1) * h, D, d, 'fbtur'); b.box(s1 - .001, s1, y0 + i * h, y0 + (i + 1) * h, D, d, 'fbtul'); } } const P = (s: number, y: number, d: number) => { f.at(s, d); return [f.px, y, f.pz]; }; b.solid.quad(P(s0, y0, D + depth + t * .5), P(s1, y0, D + depth + t * .5), P(s1, y1, D), P(s0, y1, D)); if (o.cheeks) for (const [a, c] of [[s0 - o.cheeks, s0], [s1, s1 + o.cheeks]]) { b.slot('smooth').tint(1); b.box(a, c, y0 - .6, y1 + .1, D - .1, D + depth * .92, 'bu'); b.slot('trim'); b.box(a - .05, c + .05, y1 + .1, y1 + .28, D - .1, D + depth * .92 + .05, 'b'); b.solid.box(f, a, c, y0 - .6, y1 + .28, D - .1, D + depth * .92); } b.tint(1); b.ao = 1; }
}

/** Rows of the carve atlas as texture v (0 = bottom). Keep in step with tools/assets/landmarks/carve.mjs. u = 1 is 2 m of stone. */
export const CARVE = { scroll: [.627, .998] as [number, number], leaf: [.502, .623] as [number, number], bead: [.44, .498] as [number, number], dentil: [.378, .436] as [number, number], plain: [.33, .37] as [number, number], frieze: [.252, .325] as [number, number], rose: [0, .25] as [number, number] };
