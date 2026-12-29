/** Memorial hall: a tall tiled theatre with a gabled arched porch, and the round fountain garden in front of it. */
import type { Site } from '../index';
import { lean, railing, roof, string, type Opening } from '../kit/arch';
import { on, wallPlane, type Builder, type P2, type V3 } from '../kit/builder';
import { drapeQuad, hAt } from '../kit/ground';
import { block, ledge, lettering, row, wall, wallOn } from '../kit/mass';
import { hedge } from '../kit/plants';
import { spray, type Jet } from '../kit/water';

const TAU = Math.PI * 2, YAW = 14.9 * Math.PI / 180, OX = 282, OZ = -164, G = 24.4, F = 25.66, C = -.2, M = 'stuccowarm', FX = -1.95, FZ = 73, P = 25.27, WATER = 25.67;
const slit = (y: number, w = .8, h = 1.25, o: Partial<Opening> = {}): Omit<Opening, 'x'> => ({ w, y0: y, y1: y + h, d: .38, fill: 'window', nx: 1, ny: 2, fw: .06, frame: 'frame', lit: .4, sill: true, trimMat: 'trim', ...o });

function* hall(b: Builder): Generator<void> {
  b.withSolid(() => {
    const main = { x0: -17 + C, x1: 17 + C, z0: -37, z1: 31 }, tall = { w: 3.0, y0: G + 5.6, y1: G + 13, rise: 1.5, d: .55, fill: 'window' as const, nx: 3, ny: 5, frame: 'frame', lit: .6, room: .9, sill: true, trimMat: 'trim' };
    const front: Opening[] = [-1, 1].flatMap(s => [9.9, 14.4].map(x => ({ ...slit(G + 9.6), x: 17 + s * x }))).concat([-1, 1].flatMap(s => [10.2, 12.4, 15.4].map(x => ({ ...slit(G + 2, 1.05, 1.7, { nx: 2, ny: 3 }), x: 17 + s * x }))));
    block(b, M, main, G - 1, G + 16.6, { S: [...front, { x: 17, w: 8.8, y0: F - .3, y1: F + 9.5, fill: 'none' as const }], E: row(4, 18, 40, tall), W: row(4, 28, 50, tall), N: [] });
  }); yield; b.withSolid(() => {
    // shoulders beside the front, tiled lower
    for (const s of [-1, 1]) { const x0 = C + (s < 0 ? -21 : 9), x1 = x0 + 12, o = [...row(2, s < 0 ? 0 : 8, s < 0 ? 4 : 12, slit(G + 9.6, .7)), ...row(1, s < 0 ? 0 : 8, s < 0 ? 4 : 12, slit(G + 2, 1.05, 1.7, { nx: 2, ny: 3 }))]; block(b, M, { x0, x1, z0: 15.3, z1: 29.6 }, G - 1, G + 13.4, { S: o, [s < 0 ? 'W' : 'E']: [...row(3, 1, 13.3, slit(G + 9.6)), ...row(3, 1, 13.3, slit(G + 2, 1.05, 1.7, { nx: 2, ny: 3 }))], [s < 0 ? 'E' : 'W']: null } as never); }
  }); yield; b.withSolid(() => {
    // back wings and rear
    for (const s of [-1, 1]) { const x0 = C + (s < 0 ? -33.4 : 14), x1 = x0 + 19.4, w = slit(G + 5.8, 1.3, 2.1, { nx: 2, ny: 3 }), l = slit(G + 1.6, 1.3, 2.2, { nx: 2, ny: 3 }); block(b, M, { x0, x1, z0: -37.2, z1: -7 }, G - 1.2, G + 9.8, { S: [...row(4, s < 0 ? .6 : 3.6, s < 0 ? 15.8 : 18.8, w), ...row(4, s < 0 ? .6 : 3.6, s < 0 ? 15.8 : 18.8, l)], N: [...row(5, 1, 18, w), ...row(5, 1, 18, l)], [s < 0 ? 'W' : 'E']: [...row(8, 1, 29, w), ...row(3, 1, 11, l), ...row(3, 19, 29, l), { x: 15, w: 2.6, y0: G + .02, y1: G + 3.6, rise: 1.3, d: .5, fill: 'door', trim: .4, trimMat: 'trim' }] } as never); }
    block(b, M, { x0: C - 13.8, x1: C + 13.8, z0: -43.4, z1: -36 }, G - 1.2, G + 11, { N: [...row(6, 1, 26.6, slit(G + 6.5, 1.2, 2)), { x: 13.8, w: 5, y0: G + .1, y1: G + 5, d: .4, fill: 'door', leaf: 'framegreen' }], E: row(2, .6, 6.8, slit(G + 6.5, 1.2, 2)), W: row(2, .6, 6.8, slit(G + 6.5, 1.2, 2)) });
  }); yield; b.withSolid(() => {
    // projecting middle above the porch
    block(b, M, { x0: C - 7.9, x1: C + 7.9, z0: 29, z1: 33.3 }, G - 1, G + 16.3, { S: [-1, 1].flatMap(s => [3.1, 4.5].map(x => ({ ...slit(G + 13.9, .62, 1.15), x: 7.9 + s * x }))).concat({ x: 7.9, w: 8.8, y0: F - .3, y1: F + 9.5, fill: 'none' as const } as never) });
  }); yield; b.withSolid(() => {
    // low rooms either side
    for (const s of [-1, 1]) { const x0 = C + (s < 0 ? -14 : 7.9), x1 = x0 + 6.1; block(b, M, { x0, x1, z0: 30, z1: 35 }, G - 1, G + 5, { S: row(3, .5, 5.6, slit(G + 1.5, .95, 1.9, { nx: 2, ny: 3 })), E: s > 0 ? row(1, 0, 4, slit(G + 1.5, .95, 1.9, { nx: 2, ny: 3 })) : [], W: s < 0 ? row(1, 1, 5, slit(G + 1.5, .95, 1.9, { nx: 2, ny: 3 })) : [], N: null }); lean(b, [x0 - .5, G + 4.75, 35.6], [x1 + .5, G + 4.75, 35.6], [x0 - .5, G + 6.65, 31], [x1 + .5, G + 6.65, 31]); }
  }); yield;
  roof(b, { x0: C - 17, x1: C + 17, z0: -37, z1: 31, y: G + 16.6, slope: .48, axis: 'z', over: 1, hip: 'ab', cut: 5.8, rafters: 1.3 }); yield;
  for (const s of [-1, 1]) roof(b, { x0: C + (s < 0 ? -21 : 9), x1: C + (s < 0 ? -9 : 21), z0: 15.3, z1: 29.6, y: G + 13.4, slope: .48, axis: 'x', over: .8, hip: 'ab', rafters: 1.3 }); yield;
  for (const s of [-1, 1]) roof(b, { x0: C + (s < 0 ? -33.4 : 14), x1: C + (s < 0 ? -14 : 33.4), z0: -37.2, z1: -7, y: G + 9.8, slope: .45, axis: 'z', over: .8, hip: 'ab', rafters: 1.3 }); yield;
  roof(b, { x0: C - 13.8, x1: C + 13.8, z0: -43.4, z1: -34, y: G + 11, slope: .45, axis: 'x', over: .8, hip: 'ab', rafters: 1.3 }); roof(b, { x0: C - 7.9, x1: C + 7.9, z0: 10, z1: 33.3, y: G + 16.3, slope: .5, axis: 'z', over: .9, hip: 'b', rafters: 1.1 });
}
function* porch(b: Builder): Generator<void> {
  const X0 = C - 6.5, X1 = C + 6.5, Z = 36.7, EV = G + 11.2, S = .43, pl = wallPlane([X0, Z], [X1, Z]), w = 5.9, crown = F + 8.2, inX = 4.4;
  b.withSolid(() => { wallOn(b, M, pl, 13, G - 1, EV, [{ x: 6.5, w, y0: F - .03, y1: crown, rise: w / 2, d: 1.15, fill: 'void' }], { top: [[6.5, EV + 6.5 * S]] }); wall(b, M, [X1, Z], [X1, 33], G - 1, EV); wall(b, M, [X0, 33], [X0, Z], G - 1, EV);
    // the deep niche: side walls, back wall with doors, floor
    const zi = Z - 1.15, zb = 30; wall(b, M, [C - inX, zi], [C - inX, zb], F - .2, F + 9.4, [{ x: 2.8, w: 1.5, y0: F + .01, y1: F + 2.6, d: .3, fill: 'door', trim: .22 }]); wall(b, M, [C + inX, zb], [C + inX, zi], F - .2, F + 9.4, [{ x: 2.8, w: 1.5, y0: F + .01, y1: F + 2.6, d: .3, fill: 'door', trim: .22 }]); wall(b, M, [C - inX, zb], [C + inX, zb], F - .2, F + 9.4, [{ x: inX, w: 5.6, y0: F + .01, y1: F + 7.6, rise: 2.8, d: .5, fill: 'void', reveal: M }]);
    wall(b, 'trim', [C - 2.8, zb - .5], [C + 2.8, zb - .5], F, F + 4.0, row(3, .1, 5.5, { w: 1.55, y0: F + .01, y1: F + 2.75, d: .22, fill: 'door', leaf: 'bronze', trim: .12 })); b.shape(M, wallPlane([C + inX, zi - .001], [C - inX, zi - .001]), [[0, F - .2], [inX * 2, F - .2], [inX * 2, F + 9.4], [0, F + 9.4]], [Array.from({ length: 19 }, (_, i): P2 => [inX + Math.cos(i / 18 * Math.PI) * w / 2, crown - w / 2 + Math.sin(i / 18 * Math.PI) * w / 2]).concat([[inX - w / 2, F - .1], [inX + w / 2, F - .1]])]);
    b.floor('terrazzo', F, [[C - inX, zb - .5], [C + inX, zb - .5], [C + inX, Z + .05], [C - inX, Z + .05]]); });
  yield; b.floor('teak', F + 9.4, [[C - inX, 30], [C + inX, 30], [C + inX, Z - 1.1], [C - inX, Z - 1.1]], [], false); b.lamp(C, F + 7.2, 33.4, 2.6); if (b.solid || !b.visual) return porchSteps(b, Z); 
  // arched window over the doors
  const bk = wallPlane([C - 2.8, 29.4], [C + 2.8, 29.4]); wallOn(b, 'trim', bk, 5.6, F + 3.9, F + 7.8, [{ x: 2.8, w: 5.0, y0: F + 4.35, y1: F + 7.3, rise: 2.5, d: .15, fill: 'window', nx: 5, ny: 1, fan: true, frame: 'bronze', lit: 1, room: .9 }]);
  b.withSolid(() => { b.sweep(M, pl, [[6.5 + w / 2 + .02, F + .0], [6.5 + w / 2 + .02, crown - w / 2], ...Array.from({ length: 23 }, (_, i): P2 => { const a = Math.PI * (i + 1) / 24; return [6.5 + Math.cos(a) * (w / 2 + .02), crown - w / 2 + Math.sin(a) * (w / 2 + .02)]; }), [6.5 - w / 2 - .02, crown - w / 2], [6.5 - w / 2 - .02, F]], b.fine ? [[1.25, 0], [1.25, .16], [1.12, .2], [.98, .16], [.5, .16], [.46, .08], [.06, .08], [0, 0]] : [[1.25, 0], [1.25, .16], [0, .16]], false, { caps: true }); }, false);
  yield; if (b.fine) { for (const s of [-1, 1]) { b.slab('trim', pl, 6.5 + s * 3.65 - .72, crown - w / 2 - .28, 0, 6.5 + s * 3.65 + .72, crown - w / 2, .26, 'n'); b.slab('trim', pl, 6.5 + s * 5.75 - .5, G + .4, 0, 6.5 + s * 5.75 + .5, G + 1.3, .1, 'n'); } lettering(b, pl, 1.1, F + 1.72, .28, 'MEMORIAL', [.09, .07, .05], { spacing: 4 }); lettering(b, pl, 1.1, F + 1.4, .28, 'AUDITORIUM', [.09, .07, .05], { spacing: 3 });
    b.at(C, F + 7.4, 33.4, 0, () => { b.tube('metal', [[0, 2, 0], [0, .55, 0]], .02, 5); b.lathe('metal', 0, 0, [[0, .6], [.34, .4], [.38, .34], [.3, .3]], 8); b.lathe('lamp', 0, 0, [[.16, -.45], [.28, .3]], 8); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.tube('metal', [[Math.cos(a) * .3, .34, Math.sin(a) * .3], [Math.cos(a) * .18, -.47, Math.sin(a) * .18]], .012, 4); } b.lathe('metal', 0, 0, [[0, -.62], [.08, -.56], [.2, -.46], [.18, -.42]], 8); }); }
  yield; roof(b, { x0: X0, x1: X1, z0: 32, z1: Z, y: EV, slope: S, axis: 'z', over: .75, rake: .6, rafters: 0 }); if (b.visual) for (const s of [-1, 1]) ledge(b, M, s > 0 ? wallPlane([X1, Z], [X1, 33.3]) : wallPlane([X0, 33.3], [X0, Z]), 0, 3.4, EV - .75, string(.12, .3)); porchSteps(b, Z);
}
function porchSteps(b: Builder, Z: number) {
  const n = 8, r = (F - G) / n, t = .37, z0 = Z + 1.3, X = 5.0; b.withSolid(() => { b.floor('concretefine', F, [[C - X, Z], [C + X, Z], [C + X, z0], [C - X, z0]]); if (b.solid && !b.visual) b.block([[C - X, F, z0], [C + X, F, z0], [C + X, G, z0 + n * t], [C - X, G, z0 + n * t]], [0, 2, 1, 0, 3, 2]); for (const s of [-1, 1]) { const x = C + s * (X + .55); b.box(M, x - .55, G - .8, Z - .1, x + .55, F + .62, z0 + n * t + .5, 'y'); b.box(M, x - .75, G - .8, z0 + n * t + .1, x + .75, F + .62, z0 + n * t + 1.6, 'y'); } }); if (!b.visual) return;
  b.withSolid(() => { for (let i = 0; i < n; i++) { const y = F - (i + 1) * r, z = z0 + i * t; b.face('concretefine', [[C - X, y - (i === n - 1 ? .5 : 0), z + 0], [C + X, y - (i === n - 1 ? .5 : 0), z], [C + X, y + r, z], [C - X, y + r, z]]); if (i < n - 1) b.face('concretefine', [[C - X, y, z + t], [C + X, y, z + t], [C + X, y, z], [C - X, y, z]]); } for (const s of [-1, 1]) { const x = C + s * (X + .55); b.box('trim', x - .62, F + .62, Z, x + .62, F + .74, z0 + n * t + .5); b.box('trim', x - .83, F + .62, z0 + n * t + .02, x + .83, F + .76, z0 + n * t + 1.68); } if (b.fine) for (const x of [-2.4, 0, 2.4]) railing(b, [C + x, G + .02, z0 + n * t + .1], [C + x, F, z0 - .25], .9, { mat: 'metal', rails: 1, post: 1.6 }); }, false);
}
/** Round garden: seat wall, four paths, knee-high hedges behind a broad band of ground cover, blue tiled pool with a raised basin. */
function* garden(b: Builder, g: Parameters<Site['build']>[1]): Generator<void> {
  const ring = (r: number, n = 64, a0 = 0): P2[] => Array.from({ length: n }, (_, i) => [FX + Math.cos(a0 + i / n * TAU) * r, FZ + Math.sin(a0 + i / n * TAU) * r]), q = (a: number, r: number): P2 => [FX + Math.cos(a) * r, FZ + Math.sin(a) * r], RO = 16.2, half = 1.75, N = b.fine ? 96 : 32;
  b.withSolid(() => b.floor('aggregate', P, ring(11.1, N), [ring(6.9, N)]));
  for (let k = 0; k < 4; k++) { b.withSolid(() => { const a = k * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), at = (u: number, v: number): P2 => [FX + c * u - s * v, FZ + s * u + c * v], ground = Math.max(hAt(b, g, ...at(RO + 1.2, -half)), hAt(b, g, ...at(RO + 1.2, half)), hAt(b, g, ...at(RO + 1.2, 0))), steps = Math.max(1, Math.round((P - ground) / .16)), r = (P - ground) / steps, zz = RO - .2; b.floor('aggregate', P, [at(10.9, -half), at(10.9, half), at(zz, half), at(zz, -half)]);
      if (b.solid && !b.visual) b.block([[...at(zz, -half)], [...at(zz, half)], [...at(zz + steps * .36, half)], [...at(zz + steps * .36, -half)]].map(([x, z], i): V3 => [x, i < 2 ? P : ground, z]), [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]); else b.withSolid(() => { for (let i = 0; i < steps; i++) { const y = P - i * r, u = zz + i * .36, A = at(u, -half - .4), B = at(u, half + .4), A1 = at(u + .36, -half - .4), B1 = at(u + .36, half + .4), lo = y - r - (i === steps - 1 ? .4 : 0); b.face('concretefine', [[B[0], lo, B[1]], [A[0], lo, A[1]], [A[0], y, A[1]], [B[0], y, B[1]]]); if (i < steps - 1) { b.face('concretefine', [[A[0], y - r, A[1]], [B[0], y - r, B[1]], [B1[0], y - r, B1[1]], [A1[0], y - r, A1[1]]]); for (const [p, p1] of [[A, A1], [B, B1]]) { const f: V3[] = [[p[0], ground - .4, p[1]], [p1[0], ground - .4, p1[1]], [p1[0], y - r, p1[1]], [p[0], y - r, p[1]]]; b.face('concretefine', f); b.face('concretefine', [...f].reverse()); } } } }, false);
      // bed between this path and the next
      const d0 = Math.asin((half + .1) / RO), d1 = Math.asin((half + .1) / 11), n = b.fine ? 20 : 6, arc = (r: number, d: number, m = n): P2[] => Array.from({ length: m + 1 }, (_, i) => q(a + d + (Math.PI / 2 - 2 * d) * i / m, r)); const o = arc(RO, d0), ins = arc(11.05, d1); b.floor('mulch', P + .02, [...o, ...ins.reverse()]); b.band('concretefine', o, P, [[0, -1.5], [0, .3], [-.05, .36], [-.42, .36], [-.47, .3], [-.47, 0]], { closed: false, caps: true });
      const strip = (r: number, gap: number): P2[] => arc(r, Math.asin((half + gap) / r), 14); hedge(b, strip(11.75, .65), 1, P, .62, 40); hedge(b, strip(13.95, .4), 3.2, P, .28, 24);
      for (const s2 of [-1, 1]) { const ang = a + Math.PI / 4 + s2 * .2, p = q(ang, 10.65); b.at(p[0], P, p[1], ang + Math.PI / 2, () => { b.box('teak', -.95, .4, -.22, .95, .46, .22); for (const x of [-.7, .7]) b.box('concretefine', x - .07, 0, -.17, x + .07, .4, .17, 'yY'); }); }
  }); yield; }
  b.withSolid(() => {
    b.lathe('concretefine', FX, FZ, [[6.98, P - .4], [6.98, WATER + .06], [6.92, WATER + .12], [6.3, WATER + .12], [6.24, WATER + .06], [6.24, WATER - .1]], N); b.lathe('pooltile', FX, FZ, [[6.25, WATER - .1], [6.25, WATER - .62]], N); b.floor('pooltile', WATER - .6, ring(6.27, N)); b.lathe('concretefine', FX, FZ, [[1.6, WATER - .6], [1.62, WATER + .1], [1.75, WATER + .32], [2.32, WATER + .5], [2.36, WATER + .58], [2.34, WATER + .68], [2.2, WATER + .7], [2.12, WATER + .62], [2.1, WATER + .45], [0, WATER + .42]], b.fine ? 56 : 16);
  }); if (!b.visual) return;
  const y = WATER + .62; b.withTint([.95, 1, 1], () => b.lathe('water', FX, FZ, [[2.1, y], [0, y]], 32)); const R = [6.26, 4.3, 3.2, 2.5, 1.6], f = [.03, .08, .3, .7, .6]; for (let i = 1; i < R.length; i++) b.withTint([(f[i] + f[i - 1]) / 2, 1, 1], () => b.lathe('water', FX, FZ, [[R[i - 1], WATER], [R[i], WATER]], 56)); b.withTint([1, 1, 1, .22], () => b.lathe('curtain', FX, FZ, [[2.44, WATER + .02], [2.41, WATER + .3], [2.36, WATER + .66]], 44, { sharp: 2 }));
  if (b.fine) for (const [x, z] of JETS) b.cyl('bronze', FX + x, FZ + z, y - .1, y + .12, .07, .05, 8);
}
const JETS: [number, number, number][] = [[.15, .1, 9.3], [-.95, .35, 8.2], [-.55, -.75, 7.1], [.75, -.55, 6.2]];
export const hallSite: Site = {
  id: 'memorial-hall', x: OX, z: OZ, yaw: YAW, cx: 0, cz: 20, r: 70, near: 170, replaces: ['w232805722'], places: [{ id: 'memorial-hall', name: 'Memorial Auditorium', x: 270, z: -112 }],
  *build(b, g) { yield* hall(b); yield; yield* porch(b); yield; yield* garden(b, g); drapeQuad(b, g, 'paverbrick', [C - 13, 41.6], [C + 13, 41.6], [C + 13, 50.2], [C - 13, 50.2], .045); },
  live(g, group) { const c = Math.cos(YAW), s = Math.sin(YAW), w = (x: number, y: number, z: number): V3 => [OX + x * c - z * s, y, OZ + x * s + z * c], J: Jet[] = JETS.flatMap(([x, z, v]) => [{ p: w(FX + x, WATER + .72, FZ + z), v: [0, v, 0] as V3, n: 520, spread: .34, size: .036 }, { p: w(FX + x, WATER + .72, FZ + z), v: [0, v * .8, 0] as V3, n: 260, spread: .7, size: .026 }]), m = spray(g, J, WATER, 'garden-spray'); group.add(m); return { update(_dt, d) { m.visible = d < 90; } }; },
};
