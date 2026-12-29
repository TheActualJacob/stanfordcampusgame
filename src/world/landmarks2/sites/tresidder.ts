/** Student union: a bent two-storey building with a sweeping folded white canopy, balcony, glazed shops behind blank banners, tiled roof, and tables under the trees. */
import type { Site } from '../index';
import { lean, railing, ridge, tileEnds, type Opening } from '../kit/arch';
import { add, norm, on, sub, wallPlane, type Builder, type P2, type V3 } from '../kit/builder';
import { bikeRacks, bins, cafeTable } from '../kit/furniture';
import { hAt } from '../kit/ground';
import { flatRoof } from '../kit/arch';
import { lettering, wall, wallOn } from '../kit/mass';
const OX = -95, OZ = 360, L = (x: number, z: number): P2 => [x - OX, z - OZ], CEIL = 37.35, DECK = 38.3, EAVE = 41.35, K = .345;
const E0 = L(-80.3, 313), E1 = L(-90.1, 349.8), E2 = L(-86.7, 399.7), W0 = L(-103.5, 306.9), W1 = L(-113.9, 347.7), W2 = L(-110.2, 401.2), WORDS = ['COFFEE', 'MARKET', 'TICKETS', 'KITCHEN', 'COPIES', 'BANK', 'SALON', 'LOUNGE', 'GAMES', 'BIKES', 'TAQUERIA', 'NOODLES', 'JUICE', 'INFO', 'STUDIO', 'HOUSING', 'TRAVEL', 'EVENTS', 'STORE'];
let word = 0;
function front(b: Builder, g: Parameters<Site['build']>[1], p: P2, q: P2, trimA: number, trimB: number) {
  const pl = wallPlane(p, q), len = pl.len, n = Math.round(len / 4.75), w = len / n, IN = -2.7, OUT = 1.7, inner = { ...pl, o: on(pl, 0, 0, IN) as V3 }; const ground = (a: number, k = 0) => { const v = on(pl, a, 0, k); return hAt(b, g, v[0], v[2]); };
  for (let i = 0; i < n; i++) { const a = i * w, y = ground(a + w / 2, IN + 1), door = i % 3 === 1; const sub: typeof pl = { ...inner, o: on(pl, a, 0, IN), len: w }; b.withSolid(() => wallOn(b, 'stuccowarm', sub, w, y - 1.3, CEIL + .1, [{ x: w / 2 + .5, w: w - 1.3, y0: door ? y + .02 : y + .3, y1: CEIL - .1, d: .12, nx: 3, ny: door ? 1 : 2, fill: door ? 'glassdoor' : 'window', lit: .95, room: .9, fw: .07 }]));
    // banner on the pier
    if (b.visual) { b.slab('maroon', sub, .08, y + .25, 0, .98, CEIL - .05, .16, 'n'); if (b.fine) { b.slab('framewhite', sub, .17, y + 2.35, .16, .89, y + 2.95, .175, 'n'); lettering(b, sub, .53, y + 2.54, .2, WORDS[word++ % WORDS.length], [.05, .04, .04], { out: .18, font: '600 40px "Inter Variable", Helvetica, Arial, sans-serif', spacing: 1 }); } }
    // folded canopy: high in the middle of each bay at the outer edge, low over the piers
    if (b.visual) { const lo = CEIL - .02, hi = CEIL + .62, e = OUT, P = (s: number, y: number, k: number) => on(pl, a + s, y, k), mid = w / 2, A = P(0, lo, IN), B = P(w, lo, IN), M = P(mid, lo + .1, IN), C = P(0, lo + .1, e), D = P(w, lo + .1, e), T = P(mid, hi, e); b.face('plaster', [A, M, C]); b.face('plaster', [M, T, C]); b.face('plaster', [M, B, D]); b.face('plaster', [M, D, T]); b.face('plaster', [C, T, P(mid, DECK - .05, e), P(0, DECK - .05, e)]); b.face('plaster', [T, D, P(w, DECK - .05, e), P(mid, DECK - .05, e)]); if (b.fine) { const l = P(mid, lo + .3, -.4); b.lathe('lamp', l[0], l[2], [[0, l[1] - .02], [.13, l[1] - .01], [.13, l[1] + .1]], 10); } }
    if (i % 2 === 0) { const l = on(pl, a + w / 2, CEIL - .3, -.4); b.lamp(...l, 1.4); }
    // balcony level: glazed doors between posts
    b.withSolid(() => wallOn(b, 'stuccowarm', sub, w, DECK - .1, EAVE + .1, [{ x: w / 2, w: w - .9, y0: DECK + .02, y1: EAVE - .45, d: .15, nx: 4, ny: 1, fill: i % 2 ? 'glassdoor' : 'window', lit: .6, room: .9 }])); if (b.fine) { const c = on(pl, a, 0, .55); b.box('fascia', c[0] - .07, DECK, c[2] - .07, c[0] + .07, EAVE - .1, c[2] + .07, 'yY'); }
  }
  b.withSolid(() => b.slab('concretefine', pl, trimA, DECK - .06, IN, len + trimB, DECK, OUT + .04, 'nb')); railing(b, on(pl, trimA, DECK, OUT - .06), on(pl, len + trimB, DECK, OUT - .06), 1.07, { bars: .13, mat: 'frame' });
  if (b.solid) b.block([on(pl, 0, DECK, OUT - .06), on(pl, len, DECK, OUT - .06), on(pl, len, DECK + 1.1, OUT - .06), on(pl, 0, DECK + 1.1, OUT - .06)], [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]);
  if (b.fine) for (let i = 0; i < n; i += 2) { const c = on(pl, w * (i + .5), 0, .1); b.at(c[0], DECK, c[2], i, () => cafeTable(b, 0, 0, 0, 0, { umbrella: false, chairs: 2 })); }
}
const V = (p: P2, y: number): V3 => [p[0], y, p[1]], mid = (a: P2, c: P2): P2 => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
/** Roof plane between an eave line and a ridge line; p → q left to right seen from outside. */
function slope(b: Builder, p: V3, q: V3, r: V3, s: V3) { if (b.visual || b.solid) lean(b, p, q, s, r, { thick: .18 }); }
export const tresidder: Site = {
  id: 'student-union', x: OX, z: OZ, yaw: 0, cx: -14, cz: 5, r: 58, near: 120, replaces: ['w26252222'], places: [{ id: 'student-union', name: 'Student Union', x: -82, z: 351, heading: 0 }],
  *build(b, g) {
    word = 0; front(b, g, E1, E0, 0, 0); yield; front(b, g, E2, E1, 0, .3); yield; const y0 = 31.5, ridgeY = (d: number) => EAVE + d * K, S0 = mid(E0, W0), S1 = mid(E1, W1), S2 = mid(E2, W2), D = 11.9, R = ridgeY(D);
    const win: Omit<Opening, 'x'> = { w: 1.7, y0: 38.9, y1: 40.6, nx: 3, ny: 2, d: .14, sill: true, lit: .5 }, low: Omit<Opening, 'x'> = { ...win, y0: 35.4, y1: 37.2 }, rowOf = (len: number, l: Omit<Opening, 'x'>[]) => { const n = Math.floor(len / 4); return l.flatMap(o => Array.from({ length: n }, (_, i) => ({ ...o, x: len * (i + .5) / n }))); }, side = (p: P2, q: P2, top = EAVE + .1, l = [low, win]) => wall(b, 'stuccowarm', p, q, y0, top, rowOf(Math.hypot(q[0] - p[0], q[1] - p[1]), l)), pull = (p: P2, q: P2, d: number): P2 => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) * d / l, p[1] + (q[1] - p[1]) * d / l]; };
    b.withSolid(() => { const n0 = pull(E0, W0, 2.7), w0 = pull(W0, E0, .9), s0 = pull(E2, W2, 2.7), s2 = pull(W2, E2, .9); const N = wall(b, 'stuccowarm', n0, w0, y0, EAVE + .1, rowOf(Math.hypot(n0[0] - w0[0], n0[1] - w0[1]), [low, win]), { top: [] }); void N; wall(b, 'stuccowarm', s2, s0, y0, EAVE + .1, rowOf(Math.hypot(s0[0] - s2[0], s0[1] - s2[1]), [win]));
      for (const [p, q, c] of [[n0, w0, S0], [s2, s0, S2]] as [P2, P2, P2][]) { const pl = wallPlane(p, q), t = (c[0] - p[0]) * pl.X[0] + (c[1] - p[1]) * pl.X[2]; b.shape('stuccowarm', pl, [[0, EAVE + .1], [pl.len, EAVE + .1], [t, R - .25]]); }
      side(w0, pull(W1, W0, 24.5)); side(pull(W1, W2, .5), pull(W2, W1, 20.5)); // west faces
      const A = L(-107.7, 322.4), B = L(-130, 316.5), C = L(-136.6, 341.8), Dd = L(-114.4, 347.6); side(A, B); side(B, C); side(C, Dd); const SW: P2[] = [L(-139.7, 424), L(-106.8, 421.7), L(-110.9, 380.5), L(-142.6, 382.6)]; for (let i = 0; i < 4; i++) if (i !== 2 || true) side(SW[i], SW[(i + 1) % 4], 40.6, [low]); }); yield;
    // roofs of the long body: east and west planes with a bend, gable ends
    b.withSolid(() => { const e = EAVE - .02, up = (p: P2, c: P2, k: number): P2 => [p[0] + (p[0] - c[0]) * k, p[1] + (p[1] - c[1]) * k], n = (p: P2): P2 => up(p, L(-90.1, 349.8), 0), g0 = (p: P2, q: P2): P2 => pull(p, q, -.8); slope(b, V(E1, e), V(g0(E0, E1), e), V(g0(S0, S1), R), V(S1, R)); slope(b, V(g0(E2, E1), e), V(E1, e), V(S1, R), V(g0(S2, S1), R)); slope(b, V(g0(W0, W1), e), V(W1, e), V(S1, R), V(g0(S0, S1), R)); slope(b, V(W1, e), V(g0(W2, W1), e), V(g0(S2, S1), R), V(S1, R)); void n; });
    ridge(b, V(pull(S0, S1, -.8), R + .05), V(S1, R + .05)); ridge(b, V(S1, R + .05), V(pull(S2, S1, -.8), R + .05));
    b.withSolid(() => { const A = L(-107.7, 322.4), B = L(-130, 316.5), C = L(-136.6, 341.8), Dd = L(-114.4, 347.6), m0 = mid(B, C), m1 = mid(mid(A, Dd), mid(S0, S1)), e = EAVE - .02, x = norm(sub(V(B, 0), V(A, 0))), oB = add(V(B, e), x, .8), oC = add(V(C, e), x, .8), oM = add(V(m0, R), x, .8); const z = norm(sub(V(B, 0), V(C, 0))); slope(b, add(add(V(A, e), x, -8), z, .8), add(oB, z, .8), oM, V(m1, R)); slope(b, add(oC, z, -.8), add(add(V(Dd, e), x, -8), z, -.8), V(m1, R), oM); const pl = wallPlane(B, C); b.shape('stuccowarm', pl, [[0, EAVE + .1], [pl.len, EAVE + .1], [pl.len / 2, R - .25]]); ridge(b, add(oM, [0, .05, 0]), V(m1, R + .05)); const SW: P2[] = [L(-139.7, 424), L(-106.8, 421.7), L(-110.9, 380.5), L(-142.6, 382.6)]; flatRoof(b, 'stuccowarm', SW, 40.6, .7); });
    if (b.fine) b.withSolid(() => { for (const [x, z, w] of [[-120, 395, 3.4], [-128, 402, 2.2], [-117, 409, 2.8], [-131, 390, 1.8], [-124, 415, 4]]) { const p = L(x, z); b.box('metalgrey', p[0] - w / 2, 40.6, p[1] - 1, p[0] + w / 2, 42.2, p[1] + 1, 'y'); b.cyl('metalgrey', p[0], p[1], 42.2, 42.5, .5, .45, 14); } }, false); yield;
    const T: [number, number, number, number][] = [[-75.5, 324, .2, 1], [-77.5, 331, 1, 1], [-73.5, 336.5, .4, 0], [-80.5, 341, .7, 1], [-76, 347.8, .1, 1], [-73.4, 350.6, 1.1, 1], [-71.2, 355.6, .5, 0], [-76.6, 357.6, .9, 1], [-79.6, 366.6, .3, 1], [-78.4, 372.5, 1.3, 1], [-81, 377.4, .6, 0], [-79.8, 389, .8, 1], [-77.6, 395.4, .2, 1]]; for (const [x, z, a, u] of T) { const p = L(x, z); cafeTable(b, p[0], hAt(b, g, ...p), p[1], a, { umbrella: u ? 'fabricwhite' : false }); }
    for (const [x, z] of [[-83.8, 344.5], [-82.2, 370.5]]) { const p = L(x, z); bins(b, p[0], hAt(b, g, ...p), p[1], -Math.PI / 2, 3); } for (const [x, z] of [[-63, 322], [-62.5, 330]]) { const p = L(x, z); bikeRacks(b, p[0], hAt(b, g, ...p), p[1], .26, 7, .8); }
    if (b.visual) for (const [x, z] of [[-86.6, 351.8], [-85.2, 353.6], [-83.9, 322.5], [-85.6, 366], [-85.4, 368.1]]) { const p = L(x, z), y = hAt(b, g, ...p); b.withSolid(() => b.lathe('exposed', p[0], p[1], [[.42, y - .1], [.5, y + .62], [.53, y + .64], [.53, y + .74], [.44, y + .74], [.43, y + .66], [0, y + .66]], 20)); }
    void tileEnds;
  },
};
