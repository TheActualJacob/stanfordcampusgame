/** Old Union: gabled hall with twin domed towers, wings, arcades round a palm courtyard with its fountain, and the gateway to White Plaza. */
import type { Game } from '../../../core/types';
import type { Site } from '../index';
import { lean, railing, ridge, roof, steps, string, tileEnds, type Opening } from '../kit/arch';
import { on, wallPlane, type Builder, type P2, type V3 } from '../kit/builder';
import { bins, cafeTable, gardenBench, lanternPost } from '../kit/furniture';
import { hAt } from '../kit/ground';
import { arcade, at, block, column, cornice, grid, ironBalcony, ledge, lettering, pediment, pilaster, ringOf, row, scroll, side, urn, wall, wallOn, wreath, type Rect } from '../kit/mass';
import { spray, type Jet } from '../kit/water';
import { PLAZA } from './claw';

const F = 31.98, FE = 31.64, POOL = 31.725, c0 = Math.cos(PLAZA.yaw), s0 = Math.sin(PLAZA.yaw), W = (x: number, y: number, z: number): V3 => [PLAZA.x + x * c0 - z * s0, y, PLAZA.z + x * s0 + z * c0], FX = .1, FZ = .25, BOWL = POOL + 1.52;
const JETS: Jet[] = [{ p: W(FX, BOWL + .05, FZ), v: [0, 3.6, 0], n: 260, spread: .16, size: .03 }, { p: W(FX, BOWL + .05, FZ), v: [0, 3.0, 0], n: 160, spread: .34, size: .024 }];
for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2 + .1 * Math.sin(i * 5), r = 1.0; JETS.push({ p: W(FX + Math.cos(a) * r, BOWL - .02, FZ + Math.sin(a) * r), v: [Math.cos(a) * .22, .05, Math.sin(a) * .22], n: 16 + (i * 7) % 13, spread: .07, size: .02 }); }
const sash: Omit<Opening, 'x'> = { w: 1.15, y0: F + 7.9, y1: F + 9.7, nx: 2, ny: 4, d: .16, sill: true, lit: .5 };

function hall(b: Builder) {
  const top = F + 12.75, ridgeY = top + 6.7 * .46, foot = F - 1.2, pl = wallPlane([-23.7, 6.7], [-23.7, -6.7]), mid = 6.7, xs = [mid - 4.3, mid, mid + 4.3];
  b.withSolid(() => wallOn(b, 'stucco', pl, 13.4, foot, top, [
    ...at(xs, { w: 2.4, y0: F, y1: F + 3.22, rise: 1.2, d: .95, fill: 'glassdoor', nx: 4, ny: 2, fan: true, fw: .09, lit: 1, room: .9 }), ...at([xs[0], xs[2]], { w: 1.3, y0: F + 5.6, y1: F + 8.45, d: .2, nx: 2, ny: 5, lit: .8 }), ...at([mid], { w: 1.3, y0: F + 5.6, y1: F + 8.45, d: .24, nx: 2, ny: 5, lit: .9 }), ...at(xs, { w: 1.32, y0: F + 9.85, y1: F + 11.8, d: .18, nx: 3, ny: 4, sill: true, lit: .85 }),
  ], { top: [[mid, ridgeY]] }));
  for (const s of [-1, 1]) wall(b, 'stucco', s > 0 ? [-60, 6.7] : [-23.7, -6.7], s > 0 ? [-23.7, 6.7] : [-60, -6.7], F + 9, top);
  roof(b, { x0: -60, x1: -23.7, z0: -6.7, z1: 6.7, y: top, slope: .46, axis: 'x', over: .8, rake: .95, rafters: 1.2 });
  if (b.fine) for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const t = i / 6, v = s * (7.2 - t * 6.9), y = top - .2 + (6.7 - Math.abs(v)) * .46; b.box('soffit', -23.7, y - .28, v - .09, -22.85, y - .02, v + .09, 'x'); } // purlin ends under the gable
  if (b.visual) { b.onWall(pl, mid, F + 13.55, () => { const m = 'caststone'; b.lathe('dark', 0, 0, [[.36, .012], [0, .012]], 20); b.lathe(m, 0, 0, [[.66, 0], [.66, .05], [.58, .1], [.46, .11], [.38, .07], [.35, .0]], b.fine ? 28 : 10, { sharp: .5 }); if (b.fine) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; b.lathe(m, Math.cos(a) * .72, Math.sin(a) * .72, [[.17, 0], [.15, .07], [.06, .1], [0, .09]], 12); } for (let i = 0; i < 4 && b.fine; i++) b.at(0, .02, 0, i * Math.PI / 2 + Math.PI / 4, () => b.box('metal', -.36, 0, -.012, .36, .02, .012)); }); }
  for (const z of [-4.3, 0, 4.3]) b.lamp(-23.5, F + 2.5, z, .9);
  portal(b, pl, mid); for (const a of [xs[0], xs[2]]) { ironBalcony(b, pl, a, 1.75, F + 5.5, .34); wreath(b, 'caststone', pl, a, F + 4.28, .4); }
  if (b.visual) for (const [a0, a1] of [[0, 1.2], [3.6, 4.5], [8.9, 9.8], [12.2, 13.4]]) ledge(b, 'trim', pl, a0, a1, F, [[0, 0], [.06, 0], [.06, .42], [0, .47]]);
}
function portal(b: Builder, pl: ReturnType<typeof wallPlane>, m: number) {
  const s = 'caststone'; b.withSolid(() => { for (const k of [-1, 1]) { const a = m + k * 1.78; b.slab(s, pl, a - .4, F - .3, 0, a + .4, F + .75, .5, 'nb'); b.slab(s, pl, a - .36, F + .75, 0, a + .36, F + 4.25, .14, 'nbB'); } });
  if (!b.visual) return; for (const k of [-1, 1]) { const a = m + k * 1.78, p = on(pl, a, 0, .32); column(b, s, p[0], p[2], F + .75, F + 4.25, .19, 'tuscan'); }
  ledge(b, s, pl, m - 2.32, m + 2.32, F + 4.25, [[.12, 0], [.46, 0], [.46, .3], [.5, .32], ...cornice(.28, .28).slice(1).map(([p, q]) => [p + .46, q + .3] as P2)], 0); b.slab(s, pl, m - 2.32, F + 4.25, 0, m + 2.32, F + 4.86, .46, 'nb');
  for (const k of [-1, 1] as const) { const a = m + k * 1.72; b.slab(s, pl, a - .26, F + 4.86, .02, a + .26, F + 5.5, .48, 'nb'); b.slab(s, pl, a - .31, F + 5.5, .0, a + .31, F + 5.58, .53, 'n'); const p = on(pl, a, 0, .27); urn(b, s, p[0], F + 5.58, p[2], 1.35); scroll(b, s, pl, m + k * 2.35, F + 4.86, .62, k > 0 ? -1 : 1, .34); pilaster(b, s, pl, m + k * .92, .24, F + 5.6, F + 8.6, .1); if (b.fine) for (let i = 0; i < 7; i++) b.onWall(pl, m + k * .92, F + 6.3 + i * .27, () => b.lathe(s, 0, 0, [[.085, .1], [.06, .135], [0, .15]], 8, { sharp: 2 })); }
  ironBalcony(b, pl, m, 2.5, F + 5.5, .62, 1.0);
  ledge(b, s, pl, m - 1.15, m + 1.15, F + 8.6, cornice(.2, .22), .02); { const n = b.fine ? 12 : 4, arc: P2[] = []; for (let i = 0; i <= n; i++) { const t = -1 + 2 * i / n; arc.push([m - t * 1.12, F + 8.82 + .52 * Math.cos(t * 1.35) - .52 * Math.cos(1.35)]); } b.sweep(s, pl, arc, [[.16, 0], [.16, .24], [.1, .22], [.06, .14], [0, .1], [0, 0]], false, { caps: true }); b.shape(s, pl, [[m - 1.1, F + 8.82], [m + 1.1, F + 8.82], ...arc.slice(1, -1)], [], .06); }
  if (b.fine) { const relief = (a: number, h: number, w: number, k: number) => { b.onWall(pl, a, h, () => { b.lathe(s, 0, 0, [[w * .55, 0], [w * .5, k], [w * .3, k * 1.4], [0, k * 1.5]], 16, { sharp: 2 }); for (const q of [-1, 1]) { b.tube(s, [[q * w * .4, k * .6, 0], [q * w, k * .9, -w * .3], [q * w * 1.5, k * .8, w * .08], [q * w * 1.25, k * .7, w * .38], [q * w * .95, k * .5, w * .2]], t => w * .17 * (1 - t * .55), 6); b.tube(s, [[q * w * .3, k * .5, w * .4], [q * w * .9, k * .6, w * .75], [q * w * 1.9, k * .5, w * .5]], t => w * .13 * (1 - t * .7), 6); } }); }; relief(m, F + 3.78, .3, .17); relief(m, F + 9.0, .16, .1); for (const k of [-1, 1]) urn(b, s, ...on(pl, m + k * 1.02, F + 9.08, .14), .5); }
}
function tower(b: Builder, z0: number, z1: number) {
  const x0 = -28.9, x1 = -24.35, cz = (z0 + z1) / 2, cx = (x0 + x1) / 2, h = (z1 - z0) / 2, r: Rect = { x0, z0, x1, z1 }, m = 'stucco', T = F + 13.3, S = b.fine ? 32 : 10; b.withSolid(() => block(b, m, r, F - 1.2, T)); b.band('caststone', ringOf(r), T - .05, string(.14, .3)); b.floor(m, T + .2, ringOf(r));
  // belfry: square with cut corners, an arch on every side
  const k = .78, q = h - .12, oct = (g: number): P2[] => [[cx + q + g, cz - q + k], [cx + q + g, cz + q - k], [cx + q - k, cz + q + g], [cx - q + k, cz + q + g], [cx - q - g, cz + q - k], [cx - q - g, cz - q + k], [cx - q + k, cz - q - g], [cx + q - k, cz - q - g]], R = oct(0), B0 = T + .2, B1 = F + 16.55; for (let i = 0; i < 8; i++) { const a = R[(i + 1) % 8], c = R[i], L = Math.hypot(a[0] - c[0], a[1] - c[1]); wall(b, m, a, c, B0, B1, i % 2 ? [] : [{ x: L / 2, w: 1.02, y0: B0 + .35, y1: B0 + 2.35, rise: .51, fill: 'void', d: .42 }], { thick: .42 }); }
  if (b.fine) for (let i = 0; i < 8; i += 2) { const p = R[(i + 1) % 8], q2 = R[i], pl = wallPlane(p, q2); railing(b, on(pl, pl.len / 2 - .5, B0 + .36, -.15), on(pl, pl.len / 2 + .5, B0 + .36, -.15), .75, { bars: .11, post: 1.0 }); }
  if (b.visual) { b.floor('dark', B0 + .3, R); b.floor(m, B1 - .1, R, [], false); for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) urn(b, 'caststone', cx + sx * (h - .42), T + .2, cz + sz * (h - .42), 1.45); }
  b.band('caststone', R, B1 - .05, cornice(.34, .42)); b.floor(m, B1 + .36, oct(.3)); const O2 = oct(-.22); b.prism(m, O2, B1 + .3, B1 + 1.0, { top: m }); b.band('caststone', O2, B1 + .92, string(.1, .16));
  const Dy = B1 + 1.06, Dr = 1.66; b.lathe('caststone', cx, cz, [[Dr + .14, Dy - .06], [Dr + .14, Dy + .1], [Dr, Dy + .14]], S); const dome: P2[] = []; for (let i = 0; i <= 10; i++) { const a = i / 10 * 1.3; dome.push([Math.cos(a) * Dr, Dy + .12 + Math.sin(a) * Dr * .92]); } b.withTint([.86, .82, .8], () => b.lathe('clay', cx, cz, dome, S, { sharp: 2 }));
  if (b.fine) for (let i = 0; i < 9; i++) { const a = i / 10 * 1.3 + .05; b.withTint([.72, .68, .66], () => b.lathe('clay', cx, cz, [[Math.cos(a) * Dr + .012, Dy + .12 + Math.sin(a) * Dr * .92], [Math.cos(a) * Dr + .02, Dy + .15 + Math.sin(a) * Dr * .92], [Math.cos(a + .02) * Dr, Dy + .16 + Math.sin(a + .02) * Dr * .92]], S)); }
  const L0 = Dy + .12 + Dr * .87; for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.box(m, cx + sx * .29 - .11, L0 - .1, cz + sz * .29 - .11, cx + sx * .29 + .11, L0 + 1.0, cz + sz * .29 + .11, 'yY'); if (b.visual) { b.box('caststone', cx - .46, L0 - .08, cz - .46, cx + .46, L0 + .08, cz + .46, 'y'); b.box(m, cx - .4, L0 + .92, cz - .4, cx + .4, L0 + 1.14, cz + .4); b.box('caststone', cx - .47, L0 + 1.12, cz - .47, cx + .47, L0 + 1.2, cz + .47); b.lathe('copper', cx, cz, [[.36, L0 + 1.2], [.32, L0 + 1.34], [.18, L0 + 1.46], [.04, L0 + 1.52], [.03, L0 + 1.85], [0, L0 + 1.9]], 14, { sharp: 1 }); }
}
function* wings(b: Builder) {
  const e = F + 10.6, low = { ...sash, y0: F + 1.0, y1: F + 2.9 }, midw = { ...sash, y0: F + 4.6, y1: F + 6.5 }, up = { ...sash, y0: F + 7.8, y1: F + 9.6 }, small = { ...sash, w: .8 }, L3 = [low, midw, up], f = F - 1.3; b.withSolid(() => {
    const g = (r: Rect, s: 'S' | 'E' | 'N' | 'W', pitch = 2.9) => { const [p, q] = side(r, s); return grid(Math.hypot(q[0] - p[0], q[1] - p[1]), pitch, L3.map((l, i) => i === 0 && s === 'E' ? { ...l, w: 1.3, y0: F + .05, y1: F + 2.9, fill: 'glassdoor' as const, d: .2, lit: .9, room: .9 } : l)); };
    const N1: Rect = { x0: -63.3, z0: -28.9, x1: -48.5, z1: -7.6 }, N2: Rect = { x0: -50, z0: -21.8, x1: -38.3, z1: -8 }, N3: Rect = { x0: -50, z0: -26.4, x1: -42.2, z1: -20 }, S1: Rect = { x0: -52.1, z0: 8, x1: -38.8, z1: 29.1 }, S2: Rect = { x0: -64.3, z0: 8, x1: -51, z1: 22.6 }, W1: Rect = { x0: -78.6, z0: -5.6, x1: -56, z1: 6.5 }, core: Rect = { x0: -60, z0: -10.1, x1: -28.5, z1: 10.4 };
    block(b, 'stucco', N1, f, e, { S: null, E: null, N: g(N1, 'N'), W: g(N1, 'W') }); block(b, 'stucco', N2, f, e, { S: null, W: null, E: g(N2, 'E', 2.7), N: [] }); block(b, 'stucco', N3, f, e - 1.2, { S: null, W: null, E: grid(6.4, 2.9, [midw]), N: g(N3, 'N') });
    block(b, 'stucco', S1, f, e, { N: null, E: g(S1, 'E', 2.75), S: g(S1, 'S'), W: grid(21.1, 2.9, L3) }); block(b, 'stucco', S2, f, e, { N: null, E: null, S: g(S2, 'S'), W: g(S2, 'W') }); block(b, 'stucco', W1, f, e - 2.2, { E: null, S: grid(22.6, 2.9, [low, { ...midw, y0: F + 5, y1: F + 6.9 }]), N: grid(22.6, 2.9, [low, { ...midw, y0: F + 5, y1: F + 6.9 }]), W: grid(12.1, 2.9, [low, { ...small, y0: F + 5, y1: F + 6.9 }]) });
    block(b, 'stucco', core, f, e, { E: null, W: null, S: null, N: null }); for (const s of [-1, 1]) { const z = s > 0 ? 10.4 : -10.1; wall(b, 'stucco', s > 0 ? [-60, z] : [-28.9, z], s > 0 ? [-28.9, z] : [-60, z], f, e, grid(31.1, 2.9, [midw, up]).filter(o => s > 0 ? o.x > 21.5 : o.x < 9.4)); }
  });
  yield; roof(b, { x0: -63.3, z0: -28.9, x1: -48.5, z1: -6, y: e, slope: .42, axis: 'z', hip: 'a', over: .75 }); roof(b, { x0: -56, z0: -21.8, x1: -38.3, z1: -8, y: e, slope: .42, axis: 'x', hip: 'b', over: .75 }); roof(b, { x0: -50, z0: -26.4, x1: -42.2, z1: -18, y: e - 1.2, slope: .42, axis: 'z', hip: 'a', over: .6 });
  yield; roof(b, { x0: -52.1, z0: 5, x1: -38.8, z1: 29.1, y: e, slope: .42, axis: 'z', hip: 'b', over: .75 }); roof(b, { x0: -64.3, z0: 8, x1: -46, z1: 22.6, y: e, slope: .42, axis: 'x', hip: 'a', over: .75 }); roof(b, { x0: -78.6, z0: -5.6, x1: -56, z1: 6.5, y: e - 2.2, slope: .42, axis: 'x', hip: 'a', over: .7 });
  yield; for (const s of [-1, 1]) { const z = s > 0 ? 11.1 : -10.8, y = e - .3, z1 = s * 6.7, y1 = y + (Math.abs(z) - 6.7) * .44, p: V3 = [s > 0 ? -38 : -28.9, y, z], q: V3 = [s > 0 ? -28.9 : -38, y, z]; lean(b, p, q, [p[0], y1, z1], [q[0], y1, z1]); }
  if (b.visual) for (const [x, z, h] of [[-45, -14, 2.6], [-58, 15, 2.4], [-46, 21, 2.7]] as const) { b.withSolid(() => { b.box('stucco', x - .55, e + 1, z - .4, x + .55, e + 2.2 + h, z + .4, 'yY'); b.box('caststone', x - .66, e + 2.2 + h, z - .5, x + .66, e + 2.36 + h, z + .5); if (b.fine) { for (const k of [-.24, .24]) b.cyl('clay', x + k, z, e + 2.36 + h, e + 2.8 + h, .13, .11, 10); } }, false); }
}
function gateway(b: Builder) {
  const x0 = 18.9, x1 = 25.95, m = 'stuccowarm', t = 'caststone', wallTop = FE + 5.95; b.withSolid(() => {
    for (const s of ['E', 'W'] as const) { const r: Rect = { x0, z0: -2.85, x1, z1: 2.85 }, [p, q] = side(r, s); const pl = wallPlane(p, q); wallOn(b, m, pl, 5.7, FE - 1.2, wallTop, [{ x: 2.85, w: 3.1, y0: FE + .008, y1: FE + 5.05, rise: 1.55, fill: 'void', trim: .3, trimOut: .1, trimMat: t }], { thick: .85, top: [[2.85, wallTop + .3]] });
      for (const [a, w] of [[.42, .5], [5.28, .5]] as const) pilaster(b, t, pl, a, w, FE - .4, FE + 5.55, .2); if (b.visual) { for (const a of [1.12, 4.58]) { pilaster(b, t, pl, a, .26, FE - .4, FE + 3.42, .1); } ledge(b, t, pl, -.12, 5.82, FE + 5.5, [[.02, 0], [.2, 0], [.2, .16], [.24, .18], [.24, .34], [.28, .36]], 0); pediment(b, t, pl, -.1, 5.8, FE + 5.84, 1.15, .42, { tympanum: m }); if (b.fine) b.onWall(pl, 2.85, FE + 6.65, () => { b.lathe(t, 0, 0, [[.34, .16], [.3, .24], [.2, .27], [0, .24]], 20); }); b.slab(t, pl, 2.62, FE + 4.78, 0, 3.08, FE + 5.5, .2, 'n'); }
      // lower side walls with shell niches
      for (const z of [-1, 1]) { const a: P2 = s === 'E' ? [x1 - .35, z > 0 ? 5.0 : -2.85] : [x0 + .35, z > 0 ? 2.85 : -5.0], c: P2 = s === 'E' ? [x1 - .35, z > 0 ? 2.85 : -5.0] : [x0 + .35, z > 0 ? 5.0 : -2.85], w = wall(b, m, a, c, FE - 1.2, FE + 4.55, [{ x: 1.075, w: .86, y0: FE + 1.05, y1: FE + 2.95, rise: .43, fill: 'blind', d: .34, trim: .13, trimOut: .05, trimMat: t }]); if (b.visual) { ledge(b, t, w, 0, 2.15, FE + 4.35, cornice(.2, .26)); ledge(b, t, w, 0, 2.15, FE - .1, [[0, 0], [.08, 0], [.08, .5], [0, .56]]); if (b.fine) { const p = on(w, 1.075, 0, -.16); urn(b, t, p[0], FE + 1.06, p[2], .95); } } } }
    for (const z of [-1, 1]) { const o: Opening[] = [{ x: 3.52, w: 2.3, y0: FE + .008, y1: FE + 3.1, rise: 1.15, fill: 'void', d: .5 }]; wall(b, m, z > 0 ? [x1, 2.1] : [x0, -2.1], z > 0 ? [x0, 2.1] : [x1, -2.1], FE - .5, FE + 5.6, o, { thick: .75 }); wall(b, m, z > 0 ? [x0 + .35, 5.0] : [x1 - .35, -5.0], z > 0 ? [x1 - .35, 5.0] : [x0 + .35, -5.0], FE - 1.2, FE + 4.55, [{ x: 3.17, w: 2.4, y0: FE + .008, y1: FE + 3.1, rise: 1.2, fill: 'void', d: .5 }], { thick: .5 }); wall(b, m, z > 0 ? [x0, 2.85] : [x1, -2.85], z > 0 ? [x1, 2.85] : [x0, -2.85], FE + 4.2, wallTop); }
    b.floor('paver', FE, [[x0, 5], [x1, 5], [x1, -5], [x0, -5]]);
  });
  b.lamp(x0 + 2, FE + 4.6, 0, 2); b.lamp(x1 - 2, FE + 4.6, 0, 2);
  if (!b.visual) return; b.floor(m, FE + 5.45, [[x0, 2.2], [x1, 2.2], [x1, -2.2], [x0, -2.2]], [], false); roof(b, { x0, x1, z0: -2.85, z1: 2.85, y: wallTop + .22, slope: .38, axis: 'x', over: .22, rake: -.3, rafters: 0, thick: .08 });
  for (const z of [-1, 1]) { const a = z * 2.85, c = z * 5.0; b.floor('concretefine', FE + 4.5, [[x0 + .3, a], [x1 - .3, a], [x1 - .3, c], [x0 + .3, c]]); }
}
function court(b: Builder, g: Game) {
  const ring = (r: number, y = 0): P2[] => Array.from({ length: 8 }, (_, i) => { const a = (i + .5) * Math.PI / 4; void y; return [FX + Math.cos(a) * r / Math.cos(Math.PI / 8), FZ + Math.sin(a) * r / Math.cos(Math.PI / 8)] as P2; }), base = 30.9, s = 'caststone'; b.withSolid(() => {
    b.band(s, ring(4.25), base, [[0, 0], [0, 31.64 - base], [.03, 31.66 - base], [.03, 31.78 - base], [0, 31.8 - base], [-.42, 31.8 - base], [-.42, 31.6 - base]]); b.floor('mulch', 31.72, ring(3.85), [ring(2.95)]);
    b.band(s, ring(3.0), 31.6, [[0, 0], [0, POOL + .0 - 31.6], [.05, POOL + .02 - 31.6], [.09, POOL + .07 - 31.6], [.05, POOL + .13 - 31.6], [-.4, POOL + .13 - 31.6], [-.44, POOL + .09 - 31.6], [-.44, POOL - .32 - 31.6]]); b.floor('pooltile', POOL - .24, ring(2.58)); b.blockBoxIf(FX - .35, 31, FZ - .35, FX + .35, BOWL + .1, FZ + .35); });
  if (!b.visual) return; const y = POOL; b.lathe(s, FX, FZ, [[.42, y - .3], [.42, y + .1], [.36, y + .14], [.3, y + .22], [.2, y + .28], [.2, y + .36], [.31, y + .5], [.335, y + .72], [.31, y + .9], [.2, y + 1.06], [.17, y + 1.14], [.24, y + 1.2], [.3, y + 1.24], [.6, y + 1.32], [.86, y + 1.43], [.95, y + 1.52], [.99, y + 1.535], [1.0, y + 1.6], [.95, y + 1.61], [.9, y + 1.55], [.5, y + 1.47], [0, y + 1.45]], b.fine ? 40 : 12, { sharp: .7 });
  if (b.fine) { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); b.tube(s, [[FX + c * .22, y + .4, FZ + q * .22], [FX + c * .335, y + .6, FZ + q * .335], [FX + c * .35, y + .75, FZ + q * .35], [FX + c * .31, y + .92, FZ + q * .31], [FX + c * .2, y + 1.06, FZ + q * .2]], .028, 5); }
    b.withTint([1, 1, 1, .5], () => b.lathe('curtain', FX, FZ, [[1.1, y + .02], [1.07, y + .7], [1.03, y + 1.3], [1.0, y + 1.57]], 40, { sharp: 2 })); b.withTint([.3, 1, 1], () => b.lathe('water', FX, FZ, [[.93, y + 1.585], [0, y + 1.585]], 28)); const R = [2.6, 1.6, 1.25, .9, 0], f = [.05, .25, .95, .6, .3]; for (let i = 1; i < R.length; i++) b.withTint([(f[i] + f[i - 1]) / 2, 1, 1], () => (i === 1 ? b.floor('water', POOL, ring(2.58), [Array.from({ length: 24 }, (_, k) => [FX + Math.cos(-k / 24 * 6.2832) * R[1], FZ + Math.sin(-k / 24 * 6.2832) * R[1]] as P2)]) : b.lathe('water', FX, FZ, [[R[i - 1], POOL], [R[i], POOL]], 24))); } else b.floor('water', POOL, ring(2.58));
  for (const a of [38, 142, 218, 322, 68, 292]) { const t = a * Math.PI / 180, x = FX + Math.cos(t) * 9.1, z = FZ + Math.sin(t) * 9.1; gardenBench(b, x, hAt(b, g, x, z), z, t + Math.PI / 2); }
}
function sideHalls(b: Builder) {
  // the Nitery (north) and the Clubhouse (south)
  const A: Rect = { x0: -16.7, z0: -40.8, x1: 20.3, z1: -21.7 }, C: Rect = { x0: -8.8, z0: 25.2, x1: 19.6, z1: 42.2 }, big: Omit<Opening, 'x'> = { w: 1.9, y0: F + 1.0, y1: F + 5.4, rise: .95, nx: 3, ny: 4, d: .34, fan: true, lit: .8, room: .9 }, up = { ...sash, y0: F + 5.4, y1: F + 7.1 }, lo = { ...sash, w: 1.2, y0: F + 1.0, y1: F + 3.1 }, door: Omit<Opening, 'x'> = { w: 1.9, y0: FE + .1, y1: FE + 3.1, rise: .95, d: .5, fill: 'door', trim: .28, trimOut: .1 }, f = 29.6; b.withSolid(() => {
    block(b, 'stuccopale', A, f, F + 7.7, { S: [...at([5, 9.2, 13.4, 23.6, 27.8, 32], big), { ...door, x: 18.5 }], E: [...grid(19.1, 3.2, [up]), { ...door, x: 9.55 }, ...at([3.1, 16], lo)], N: grid(37, 3.4, [lo, up]), W: grid(19.1, 3.4, [lo, up]) });
    block(b, 'stucco', C, f, F + 7.4, { N: [...grid(28.4, 3.5, [{ ...up, y0: F + 5.0, y1: F + 6.7 }]), ...at([2.4, 6, 9.6, 18.8, 22.4, 26], { ...lo, w: 1.6, y1: F + 3.5, rise: .8, fan: true, lit: .8 }), { ...door, x: 14.2 }], E: grid(17, 3.3, [lo, { ...up, y0: F + 5.0, y1: F + 6.7 }]), S: grid(28.4, 3.5, [lo, { ...up, y0: F + 5.0, y1: F + 6.7 }]), W: grid(17, 3.3, [lo, { ...up, y0: F + 5.0, y1: F + 6.7 }]) });
  }); roof(b, { ...A, y: F + 7.7, slope: .4, axis: 'x', hip: 'ab', over: .85 }); roof(b, { ...C, y: F + 7.4, slope: .4, axis: 'x', over: .8, rake: .5 });
  // gables of the Clubhouse
  for (const [x, p, q] of [[C.x1, [C.x1, C.z1], [C.x1, C.z0]], [C.x0, [C.x0, C.z0], [C.x0, C.z1]]] as [number, P2, P2][]) { void x; const pl = wallPlane(p, q); b.shape('stucco', pl, [[0, F + 7.4], [17, F + 7.4], [8.5, F + 7.4 + 8.5 * .4]]); if (b.fine) b.onWall(pl, 8.5, F + 8.9, () => { b.lathe('dark', 0, 0, [[.35, .01], [0, .01]], 16); b.lathe('caststone', 0, 0, [[.55, 0], [.52, .07], [.38, .07], [.35, 0]], 20); }); }
  if (b.visual) { b.band('caststone', ringOf(A), F + 4.75 + 2.75, string(.1, .18)); b.withSolid(() => { b.box('stuccopale', 14.5, F + 9, -32, 16, F + 13.4, -30.8, 'y'); b.box('caststone', 14.4, F + 13.4, -32.1, 16.1, F + 13.55, -30.7); }, false); }
}
function terrace(b: Builder, g: Game) {
  const x0 = 25.1, x1 = 29.4, zA = -21.7, zB = 25.2, y = FE - .012; b.withSolid(() => {
    b.box('stuccowarm', x0, y - 1.2, zA, x1, y - .06, zB, 'yxY'); b.box('caststone', x0, y - .06, zA - .03, x1 + .03, y, zB, 'yxY'); b.floor('paver', y, [[x0, zA], [x1 + .03, zA], [x1 + .03, zB], [x0, zB]]); for (const [z0, z1] of [[zA, -4.4], [4.4, zB]]) { b.box('stuccowarm', x1 - .32, y, z0, x1, y + .74, z1, 'yY'); b.box('caststone', x1 - .38, y + .74, z0 - .05, x1 + .06, y + .84, z1 + .05); } for (const z of [-4.4, 4.4]) { b.box('stuccowarm', x1 - .5, y, z - .32, x1 + .14, y + 1.05, z + .32, 'yY'); b.box('caststone', x1 - .57, y + 1.05, z - .39, x1 + .21, y + 1.16, z + .39); }
  }); b.withSolid(() => steps(b, 'paverbrick', x1 + .68, 4.05, Math.min(y - .16, hAt(b, g, x1 + .7, 0) + .01), y, Math.PI, 8.1, .34, { nose: 'caststone' }));
  for (const [x, z, a] of [[27.3, -18.6, .2], [27.1, -13.4, 1.1], [27.4, -8.2, .6], [27.2, 8.4, .1], [27.3, 13.2, .8], [27.1, 18, 1.4], [27.4, 22.6, .4]] as const) cafeTable(b, x, FE, z, a, { umbrella: z > 20 || z < -18 ? false : 'fabricwhite' });
  bins(b, 25.75, FE, -6.6, -Math.PI / 2, 2);
}
export const oldunion: Site = {
  id: 'old-union', ...PLAZA, cx: -22, cz: 0, r: 56, near: 150, replaces: ['w30775809', 'w30775803', 'w30775802'],
  places: [{ id: 'old-union', name: 'Old Union', x: W(-20, 0, 0)[0], z: W(-20, 0, 0)[2], heading: PLAZA.yaw }],
  live(g, group) { const m = spray(g, JETS, POOL, 'court-spray'); group.add(m); return { update() { const c = g.camera.position; m.visible = Math.hypot(c.x - PLAZA.x, c.z - PLAZA.z) < 70; } }; },
  *build(b, g) {
    hall(b); yield; tower(b, 5.6, 10.2); yield; tower(b, -10.1, -5.5); yield; yield* wings(b); yield;
    // tower bays beside the gable carry the name
    const pl = wallPlane([-24.35, 10.2], [-24.35, 6.7]); lettering(b, pl, 1.7, F + 2.55, .34, 'OLD UNION'); if (b.fine) for (const z of [10.0, 7.0, -7.0, -10.0]) pilaster(b, 'stucco', wallPlane([-24.35, z + .3], [-24.35, z - .3]), .3, .5, F - 1, F + 11.6, .16);
    const A = { w: 2.2, top: 3.02, wallTop: F + 3.62, y: F, lamps: true } as const;
    arcade(b, { x0: -28, z0: 10.2, x1: -24, z1: 21 }, { ...A, n: 3, ends: ['open', 'open'] }); arcade(b, { x0: -28, z0: -21, x1: -24, z1: -10.1 }, { ...A, n: 3, ends: ['open', 'open'] }); yield;
    arcade(b, { x0: -39, z0: 20.6, x1: -8.8, z1: 24.6 }, { ...A, n: 8, ends: ['open', 'wall'] }); arcade(b, { x0: -39, z0: -24.6, x1: -16.7, z1: -20.6 }, { ...A, n: 6, ends: ['open', 'wall'] }); yield;
    arcade(b, { x0: 19.6, z0: -21.7, x1: 25.2, z1: -4.9 }, { ...A, y: FE, wallTop: FE + 3.7, mat: 'stuccowarm', w: 2.25, n: 5, ends: ['wall', 'open'], floor: 'paver' }); arcade(b, { x0: 19.6, z0: 4.9, x1: 25.2, z1: 25.2 }, { ...A, y: FE, wallTop: FE + 3.7, mat: 'stuccowarm', w: 2.25, n: 6, ends: ['open', 'wall'], floor: 'paver' }); yield;
    gateway(b); yield; court(b, g); yield; sideHalls(b); yield; terrace(b, g);
    for (const z of [-6.35, 6.35]) lanternPost(b, -22.4, hAt(b, g, -22.4, z), z, 4.3);
    b.withSolid(() => { b.box('caststone', -23.75, F - .8, -7.2, -21.2, F - .004, 7.2, 'yxY'); b.floor('paver', F - .004, [[-23.75, -7.2], [-21.2, -7.2], [-21.2, 7.2], [-23.75, 7.2]]); }); void ridge; void tileEnds; void row;
  },
};
