/** White Plaza: a bronze fountain of upward curling blades (our own composition) in a scooped pool with four round seating bays. */
import type { Game } from '../../../core/types';
import type { Site } from '../index';
import { add, cross, norm, sub, type Builder, type P2, type V3 } from '../kit/builder';
import { bins, globeLamp, noticeBoard } from '../kit/furniture';
import { drapeQuad, drapeRing, hAt } from '../kit/ground';
import { spray, type Jet } from '../kit/water';

/** Shared frame of the plaza: Old Union, its courtyard and the fountain all sit on one axis. */
export const PLAZA = { x: -22.1, z: 267.6, yaw: 14.9 * Math.PI / 180 };
const c0 = Math.cos(PLAZA.yaw), s0 = Math.sin(PLAZA.yaw), X = PLAZA.x + 52.6 * c0 - .5 * s0, Z = PLAZA.z + 52.6 * s0 + .5 * c0, WATER = 31.149, RIM = WATER + .13, D = Math.PI / 180;

/** Control points: angle round the axis (degrees), radius, height. */
interface Blade { k: [number, number, number][]; /** Widest part. */ w: number; /** Turn of the sheet along its length. */ twist?: [number, number]; cup?: number; /** Forked tip. */ fork?: number; /** Thorns: position along the blade and side. */ thorns?: [number, 1 | -1, number][]; /** Water from the tip. */ jet?: number; tone?: number }
const BLADES: Blade[] = [
  { k: [[196, .35, -.1], [204, 1.15, .42], [214, 1.95, 1.1], [222, 2.12, 1.95], [234, 1.62, 2.75], [262, .8, 3.3], [330, .42, 3.8], [400, .62, 4.35], [452, .5, 4.95]], w: .8, twist: [-.5, 2.3], thorns: [[.4, 1, .62], [.6, -1, .5], [.8, 1, .4]], jet: 2.6, tone: .55 },
  { k: [[20, .35, -.1], [14, 1.2, .4], [4, 2.0, 1.0], [-4, 2.2, 1.8], [-14, 1.8, 2.6], [-40, 1.0, 3.15], [-100, .5, 3.6], [-150, .78, 4.15], [-178, 1.1, 4.4]], w: .84, twist: [.5, -2.2], fork: .46, thorns: [[.42, -1, .8], [.63, 1, .48]], jet: 2.2, tone: .5 },
  { k: [[108, .3, -.1], [112, 1.0, .5], [108, 1.62, 1.25], [100, 1.5, 2.05], [80, .85, 2.7], [40, .55, 3.2], [20, .95, 3.75], [16, 1.3, 3.95]], w: .8, twist: [-.5, 2.0], fork: .4, thorns: [[.55, 1, .5]], jet: 1.8, tone: .45 },
  { k: [[308, .35, -.05], [314, 1.25, .3], [319, 2.1, .75], [323, 2.55, 1.4], [327, 2.6, 2.05], [333, 2.2, 2.5]], w: .76, twist: [-.35, 1.2], fork: .58, thorns: [[.55, -1, .5]], jet: 1.7, tone: .6 },
  { k: [[150, .35, -.05], [155, 1.3, .28], [160, 2.15, .7], [165, 2.5, 1.3], [171, 2.9, 1.85]], w: .72, twist: [.4, -1.1], fork: .5, thorns: [[.5, 1, .46]], jet: 2.0, tone: .52 },
  { k: [[62, .35, -.05], [63, 1.1, .35], [68, 1.6, .95], [80, 1.35, 1.6], [98, 1.2, 2.05], [112, 1.7, 2.5]], w: .66, twist: [-.3, 1.5], thorns: [[.62, -1, .4]], tone: .4 },
  { k: [[250, .3, -.05], [253, 1.0, .4], [262, 1.35, 1.0], [280, .95, 1.6], [302, .8, 2.1], [322, 1.25, 2.6]], w: .62, twist: [.3, -1.6], fork: .34, tone: .58 },
  ...[[8, 2.45, .62], [52, 2.1, .4], [92, 2.55, .72], [134, 2.2, .45], [186, 2.6, .55], [232, 2.3, .5], [276, 2.5, .66], [340, 2.35, .42]].map(([a, r, h], i): Blade => ({ k: [[a - 6, .2, -.12], [a - 2, .9, .02], [a + 4, r * .72, .14], [a + 7, r * .93, h * .55], [a + 9, r, h]], w: .86 - (i % 3) * .1, twist: [0, i % 2 ? .35 : -.35], cup: .2, fork: i % 2 ? .36 : 0, tone: .35 + (i % 4) * .1 })),
];
const at = (k: [number, number, number]): V3 => [Math.cos(k[0] * D) * k[1], k[2], Math.sin(k[0] * D) * k[1]];
/** Point on the smooth curve through the control points (interpolated round the axis, so blades sweep instead of cutting corners). */
function curve(k: [number, number, number][], t: number): V3 { const n = k.length - 1, f = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(f), u = f - i, p = [k[Math.max(0, i - 1)], k[i], k[i + 1], k[Math.min(n, i + 2)]], q = [0, 1, 2].map(j => { const [a, b, c, d] = p.map(v => v[j]); return .5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u); }) as [number, number, number]; return at(q); }
interface Rib { p: V3; s: V3; n: V3; w: number; cup: number }
function ribs(k: [number, number, number][], N: number, W: number, twist: [number, number], cup: number, taper: (t: number) => number): Rib[] {
  const out: Rib[] = []; for (let i = 0; i <= N; i++) { const t = i / N, p = curve(k, t), T = norm(sub(curve(k, t + .01), curve(k, t - .01))), l = Math.hypot(p[0], p[2]) || 1, O: V3 = [p[0] / l, .25, p[2] / l]; let s = cross(T, O); s = Math.hypot(...s) < .1 ? [0, 0, 1] : norm(s); const n = cross(s, T), a = twist[0] + (twist[1] - twist[0]) * t, c = Math.cos(a), d = Math.sin(a), s1 = add([s[0] * c, s[1] * c, s[2] * c], n, d), n1 = add([n[0] * c, n[1] * c, n[2] * c], s, -d); out.push({ p, s: s1, n: n1, w: W * taper(t) * (1 + .13 * Math.sin(t * 17 + W * 40) + .05 * Math.sin(t * 41 + W * 9)), cup }); } return out;
}
/** Sheet of metal with a crescent section. */
function sheet(b: Builder, R: Rib[], th = .045) { const K = b.fine ? 7 : 3, rows = R.map(r => { const row: V3[] = []; for (let side = 0; side < 2; side++) for (let k = 0; k <= K; k++) { if (side && (k === 0)) continue; const a = side ? 1 - 2 * k / K : -1 + 2 * k / K, q = 1 - Math.pow(Math.abs(a), 1.25), d = q * r.cup * 1.25 * r.w - (side ? th * Math.sqrt(q) * Math.min(1, r.w * 6) : 0); row.push(add(add(r.p, r.s, a * r.w / 2), r.n, d)); } row[row.length - 1] = row[0]; return row; }); b.grid('patina', rows); }
function drawBlade(b: Builder, B: Blade) {
  const N = b.fine ? B.k.length * 5 : B.k.length + 1, cup = B.cup ?? .13, end = B.fork ? .62 : 0, R = ribs(B.k, N, B.w, B.twist ?? [0, 0], cup, t => (.72 + .5 * Math.sin(Math.PI * Math.min(1, t * 1.15 + .08))) * (B.fork ? 1 - (1 - end) * Math.pow(t, 2.4) : 1 - Math.pow(t, 2.6)) + .012); const tone = B.tone ?? .5; b.withTint([tone, tone, tone], () => { sheet(b, R); const L = R[N], T = norm(sub(R[N].p, R[N - 1].p));
    const spike = (from: Rib, dir: V3, side: V3, len: number, w: number, curl: number) => { const M = b.fine ? 6 : 2, q: Rib[] = []; for (let i = 0; i <= M; i++) { const t = i / M, p = add(add(from.p, dir, len * t), side, curl * len * t * t); const d = norm(add(dir, side, 2 * curl * t)); q.push({ p, s: norm(cross(from.n, d)), n: from.n, w: w * (1 - Math.pow(t, 1.4)) + .008, cup: cup * .8 }); } sheet(b, q, .035); };
    if (B.fork) for (const s of [-1, 1]) { const o: V3 = [L.s[0] * s, L.s[1] * s, L.s[2] * s]; spike({ ...L, p: add(add(L.p, T, -.05), o, L.w * .2) }, norm(add(T, o, .35)), o, B.fork * (s > 0 ? 1 : .72), L.w * .72, s > 0 ? .5 : .75); }
    for (const [t, s, len] of B.thorns ?? []) { const r = R[Math.round(t * N)], d = norm(sub(R[Math.min(N, Math.round(t * N) + 1)].p, r.p)), o: V3 = [r.s[0] * s, r.s[1] * s, r.s[2] * s]; spike({ ...r, p: add(r.p, o, r.w * .3) }, norm(add(o, d, .7)), d, len, r.w * .55, .55); } });
}
const JETS: Jet[] = [];
for (const B of BLADES) if (B.jet) { const p = curve(B.k, 1), q = curve(B.k, .94), d = norm(sub(p, q)), w: V3 = [X + p[0] * c0 - p[2] * s0, WATER + p[1], Z + p[0] * s0 + p[2] * c0], h = Math.hypot(d[0], d[2]) || 1, o = B.jet; JETS.push({ p: w, v: [(d[0] * c0 - d[2] * s0) / h * .55 * o * .6, o * 1.15, (d[0] * s0 + d[2] * c0) / h * .55 * o * .6], n: 260, spread: .42, size: .026 }); }
for (const [a, r, v] of [[30, .5, 5.2], [150, .55, 4.6], [265, .5, 5.6], [330, .7, 3.8], [95, .4, 6.4], [205, .75, 4.1]]) { const x = Math.cos(a * D), z = Math.sin(a * D); JETS.push({ p: [X + (x * c0 - z * s0) * r, WATER + .25, Z + (x * s0 + z * c0) * r], v: [(x * c0 - z * s0) * .5, v, (x * s0 + z * c0) * .5], n: 340, spread: .62, size: .027 }); }

/** Pool edge, counter-clockwise in x, z order; `off` moves it outwards. Straight sides, corners scooped out round the seating bays. */
const BAY: P2 = [6.85, 7.15];
function pool(off: number, seg: number): P2[] { const out: P2[] = [], R = 4.05 - off, h = 6.28 + off; for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const) { const cx = BAY[0], cz = BAY[1], a0 = Math.PI + Math.asin((cz - h) / R), a1 = 1.5 * Math.PI - Math.asin((cx - h) / R); const arc: P2[] = []; for (let i = 0; i <= seg; i++) { const a = a0 + (a1 - a0) * i / seg; arc.push([sx * (cx + Math.cos(a) * R), sz * (cz + Math.sin(a) * R)]); } if (sx * sz > 0) arc.reverse(); out.push(...arc); } return out; }

export const claw: Site = {
  id: 'plaza-fountain', x: X, z: Z, yaw: PLAZA.yaw, r: 20, near: 150,
  places: [{ id: 'white-plaza', name: 'White Plaza', x: X, z: Z }],
  live(g, group) { const m = spray(g, JETS, WATER, 'plaza-spray'); group.add(m); return { update(_dt, d) { m.visible = d < 90; } }; },
  *build(b: Builder, g: Game) {
    const seg = b.fine ? 14 : 4, inner = pool(-.02, seg), outer = pool(.5, seg);
    b.at(0, WATER, 0, 0, () => { for (const B of BLADES) if (b.visual) drawBlade(b, B); if (b.solid || !b.visual) b.withSolid(() => b.blockBox(-.8, -.4, -.8, .8, 3.2, .8)); }); yield;
    // coping: rounded stone on a plain stem, tiled inside
    b.withSolid(() => { b.band('caststone', pool(.4, seg), 30.2, [[0, 0], [0, RIM - 30.2 - .16]]); b.band('caststone', pool(.4, seg), RIM - .16, b.fine ? [[0, 0], [.07, .01], [.1, .04], [.1, .1], [.075, .145], [.03, .16], [-.36, .16], [-.4, .145], [-.42, .1], [-.42, .04]] : [[0, 0], [.1, .02], [.1, .16], [-.42, .16], [-.42, .04]], { smooth: false }); });
    b.band('pooltile', [...inner], WATER - .3, [[0, .42], [0, 0]]); b.withTint([.5, .62, .6], () => b.floor('pooltile', WATER - .27, inner)); // old tiles under algae: a deep green, not a swimming pool
    if (b.visual) { const R = b.fine ? [0, .12, .24, .36, .5, .7, 1] : [0, 1], n = inner.length; b.withSolid(() => { const p: V3[] = [], nn: V3[] = [], uv: P2[] = [], tri: number[] = [], foam: number[] = []; for (const [i, r] of R.entries()) for (let k = 0; k <= n; k++) { const q = inner[k % n], x = q[0] * r, z = q[1] * r, d = Math.hypot(x, z); p.push([x, WATER, z]); nn.push([0, 1, 0]); uv.push([x, -z]); foam.push(d < 1.7 ? .85 : d < 3 ? .5 : d < 4.4 ? .22 : .05); if (i && k) { const a = (i - 1) * (n + 1) + k - 1, c = a + n + 1; tri.push(a, a + 1, c + 1, a, c + 1, c); } }
      for (let i = 0; i < tri.length; i += 3) { const [a, c, e] = [tri[i], tri[i + 1], tri[i + 2]]; if (cross(sub(p[c], p[a]), sub(p[e], p[a]))[1] < 0) { tri[i + 1] = e; tri[i + 2] = c; } } const from = b.bufs.get('water')?.n ?? 0; b.mesh('water', p, nn, uv, tri); const w = b.bufs.get('water')!; foam.forEach((f, i) => { w.col[(from + i) * 4] = f; }); }, false); }
    yield;
    for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const) {
      const cx = sx * BAY[0] * .985, cz = sz * BAY[1] * .985, mid = Math.atan2(sz, sx), span = 1.92, a0 = mid - span, a1 = mid + span, n = b.fine ? 36 : 8, ground = Math.min(hAt(b, g, cx + sx * 2.3, cz + sz * 2.3), hAt(b, g, cx - sx * 2, cz + sz * 2.3), hAt(b, g, cx + sx * 2.3, cz - sz * 2)), top = hAt(b, g, cx, cz) + 1.02;
      const path: P2[] = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; path.push([cx + Math.cos(a) * 3.0, cz + Math.sin(a) * 3.0]); } const seat = top - .56, foot = ground - .35;
      // section from the outside base over the back rest to the seat and its undercut front
      const S: P2[] = [[-.32, foot], [-.32, top - .03], [-.29, top], [-.03, top], [0, top - .03], [.03, seat + .04], [.05, seat], [.45, seat], [.48, seat - .03], [.48, seat - .14], [.38, seat - .16], [.36, foot]]; b.withSolid(() => b.sweep('exposed', { o: [0, 0, 0], X: [1, 0, 0], Y: [0, 0, 1], N: [0, 1, 0] }, path, S.map(q => [-q[0], q[1]] as P2)));
      for (const a of [a0, a1]) b.at(cx + Math.cos(a) * 2.93, 0, cz + Math.sin(a) * 2.93, a, () => b.withSolid(() => { b.box('exposed', -.52, foot, -.34, .42, top + .06, .34, 'y'); }));
      drapeRing(b, g, 'aggregate', cx, cz, 0, 2.7, 0, Math.PI * 2, .05); drapeRing(b, g, 'paverbrick', cx, cz, 3.28, 3.95, a0 - .1, a1 + .1, .05); yield;
    }
    // brick crossings between the bays
    for (let i = 0; i < 4; i++) b.at(0, 0, 0, i * Math.PI / 2, () => { drapeQuad(b, g, 'paverbrick', [8.2, -3.6], [8.75, -3.6], [8.75, 3.6], [8.2, 3.6], .05); });
    const lamps: P2[] = [[-15.6, -10.4], [-15.4, 11.2], [11.6, -11.6], [11.6, 12], [-17.5, -30], [-17.4, 33], [10.6, -32], [10.6, 34]]; for (const [x, z] of lamps) globeLamp(b, x, hAt(b, g, x, z), z);
    noticeBoard(b, -14.6, hAt(b, g, -14.6, -14.6), -14.6, Math.PI / 2); noticeBoard(b, -14.4, hAt(b, g, -14.4, 15.4), 15.4, Math.PI / 2); bins(b, 10.8, hAt(b, g, 10.8, -9.6), -9.6, Math.PI / 2); bins(b, -13.6, hAt(b, g, -13.6, 9.6), 9.6, -Math.PI / 2);
  },
};
