/**
 * The two quiet places in the arboretum: the family mausoleum, a small granite temple with Ionic columns and marble sphinxes, and the Angel of Grief,
 * a marble figure bowed over an altar. Modelled from public photographs that were only looked at. No names are carved. docs/PLAY.md, rule 7.
 */
import type { Game } from '../../../core/types';
import type { Site } from '../index';
import { steps } from '../kit/arch';
import { wallPlane, type Builder, type P2, type V3 } from '../kit/builder';
import { drapeQuad, drapeRing, hAt } from '../kit/ground';
import { column, cornice, ledge, pediment, ringOf, wall, type Rect } from '../kit/mass';
import { sculpt, type Limb } from '../kit/sculpt';

const S = 'granite', F = 'granitefine', W = 'marble', TAU = Math.PI * 2;
type Carved = ReturnType<typeof sculpt> extends Generator<void, infer R> ? R : never; const cache = new Map<string, Carved>();
function carved(b: Builder, id: string, limbs: () => Limb[], x: number, y: number, z: number, yaw: number, cell: number, blend = .06, size = 1) {
  if (!b.visual) return; const k = `${id}:${b.lod}`, steps = function* () { let q = cache.get(k); if (!q) cache.set(k, (q = yield* sculpt(limbs(), b.lod ? cell * 2.6 : cell, blend, b.lod ? 0 : .003))); return q; };
  b.costly(steps, q => b.withSolid(() => b.at(x, y, z, yaw, () => b.mesh(W, q.p.map(p => [p[0] * size, p[1] * size, p[2] * size] as V3), q.n, q.uv, q.tri)), false));
}

/** Lying lion body with a head cloth, looking ahead. Length about 1.9 m. */
const sphinx = (): Limb[] => { const L: Limb[] = [[[-.72, .34, 0], [.1, .4, 0], .27, .25], [[.05, .42, 0], [.42, .56, 0], .26, .2], [[.42, .5, 0], [.5, .86, 0], .19, .13], [[.5, .98, 0], [.52, 1.1, 0], .125, .115], [[.6, 1.0, 0], [.6, 1.04, 0], .075, .07]];
  for (const s of [-1, 1]) L.push([[.3, .28, s * .2], [.42, .1, s * .19], .12, .1], [[.4, .1, s * .19], [1.0, .08, s * .19], .09, .085], [[-.7, .3, s * .2], [-.42, .24, s * .3], .24, .15], [[-.5, .1, s * .31], [-.08, .08, s * .33], .1, .085], [[.42, 1.12, s * .1], [.4, .72, s * .23], .085, .1], [[.46, .74, s * .2], [.52, .52, s * .17], .085, .06]);
  L.push([[-.95, .2, .1], [-.9, .12, .34], .05, .045], [[-.9, .12, .34], [-.5, .1, .46], .045, .035]); return L; };

function* mausoleum(b: Builder, g: Game): Generator<void> {
  const X0 = -7.1, X1 = 4.7, H = 3.72; let lo = 1e9, hi = -1e9; for (const x of [X0, 0, 7.4]) for (const z of [-H, 0, H]) { const h = hAt(b, g, x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const base = hi + 1.05, top = base + 4.15, eave = top + 1.12, plinth: Rect = { x0: X0, x1: X1, z0: -H, z1: H }, cella: Rect = { x0: X0 + .95, x1: 3.35, z0: -2.72, z1: 2.72 };
  const was = b.solid; b.solid = true; {
    // stepped base, floor, walls
    b.box(F, X0 - .3, lo - .7, -H - .3, X1, hi + .26, H + .3, 'y'); b.box(S, X0, hi + .26, -H, X1, base, H, 'y');
    for (const s of ['E', 'W', 'S', 'N'] as const) { const c = cella, [p, q] = s === 'E' ? [[c.x1, c.z1], [c.x1, c.z0]] : s === 'W' ? [[c.x0, c.z0], [c.x0, c.z1]] : s === 'S' ? [[c.x0, c.z1], [c.x1, c.z1]] : [[c.x1, c.z0], [c.x0, c.z0]]; const pl = wall(b, S, p as P2, q as P2, base, top, s === 'E' ? [{ x: 2.72, w: 1.5, y0: base + .012, y1: base + 2.75, d: .42, fill: 'door', leaf: 'bronzepaint', trim: .26, trimMat: F, trimOut: .09 }] : []);
      if (!b.visual) continue; b.withSolid(() => { ledge(b, F, pl, 0, pl.len, base, [[.1, 0], [.1, .2], [.03, .27], [0, .29]]); if (s === 'E') { ledge(b, F, pl, 1.62, 3.82, base + 3.0, cornice(.2, .2)); b.slab(F, pl, 1.72, base + 3.34, 0, 3.72, base + 3.98, .07, 'n'); if (b.fine) b.slab(S, pl, 1.84, base + 3.44, .07, 3.6, base + 3.88, .078, 'n'); } }, false); }
    yield; // steps between two pedestals
    const run = steps(b, F, 7.02, 1.85, hAt(b, g, 7.1, 0) - .02, base, Math.PI, 3.7, .33); void run; for (const s of [-1, 1]) { const z = s * 2.86; b.box(F, X1 - .02, lo - .7, z - 1.02, 7.5, base - .28, z + 1.02, 'yx'); b.box(F, X1 - .02, base - .28, z - 1.1, 7.6, base, z + 1.1, 'x'); b.box(F, 5.05, base, z - .52, 7.2, base + .14, z + .52, 'y'); b.blockBoxIf(5.1, base, z - .45, 7.1, base + 1, z + .45); }
    yield; // columns: seven along each side, two pairs in front
    for (const s of [-1, 1]) { for (let i = 0; i < 9; i++) { yield; const x = X0 + .42 + i * (X1 - .44 - X0 - .42) / 8; column(b, F, x, s * (H - .4), base, top, .27, 'ionic', Math.PI / 2, b.fine ? 16 : 0); } column(b, F, X1 - .44, s * (H - 1.36), base, top, .27, 'ionic', Math.PI / 2, b.fine ? 16 : 0); }
    yield; // entablature, ceiling and roof
    const r: Rect = { x0: X0 + .1, x1: X1 - .1, z0: -H + .08, z1: H - .08 }, R = ringOf(r); b.prism(F, R, top, eave, { bottom: true }); if (b.visual) { b.band(F, R, top, [[0, 0], [.05, 0], [.05, .2], [.09, .22], [.09, .42], [.14, .48], [.02, .52]]); b.band(F, R, eave - .36, cornice(.42, .36)); }
    const rise = 1.42, e = H + .36, x0 = r.x0 - .5, x1 = r.x1 + .5; for (const s of [-1, 1]) { const p: V3[] = [[x0, eave, s * e], [x1, eave, s * e], [x1, eave + rise, 0], [x0, eave + rise, 0]]; b.face(F, s > 0 ? p : p.reverse()); if (b.fine) for (let i = 1; i < 9; i++) { const x = x0 + (x1 - x0) * i / 9; b.tube(F, [[x, eave + .02, s * e], [x, eave + rise + .02, 0]], .035, 4); } }
    for (const [a, c] of [[[r.x1, r.z1], [r.x1, r.z0]], [[r.x0, r.z0], [r.x0, r.z1]]] as [P2, P2][]) { const pl = wallPlane(a, c); pediment(b, F, pl, 0, pl.len, eave - .3, rise - .06, .52, { h: .3, tympanum: S, level: false }); }
  } b.solid = was; yield;
  if (b.fine) { const pl = wallPlane([3.35 - .4, 2.72], [3.35 - .4, -2.72]); b.withSolid(() => { for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const c = 2.72 + s * .37, y = base + .22 + i * 1.32; b.slab('bronzepaint', pl, c - .26, y, 0, c + .26, y + 1.12, .05, 'n'); b.slab('metal', pl, c - .2, y + .06, .05, c + .2, y + 1.06, .062, 'n'); } }, false); }
  for (const s of [-1, 1]) carved(b, 'sphinx', sphinx, 6.05, base + .13, s * 2.86, 0, .03, .07, 1.02);
  b.lamp(X1 + .6, base + 3.4, 0, 1.2); drapeQuad(b, g, 'gravel', [7.4, -4.1], [12.6, -2.0], [12.6, 2.0], [7.4, 4.1], .05);
}

/** The figure kneels behind the altar and lies over it, one arm hanging down the front. x points to the front, y from the step it kneels on. */
const mourner = (): Limb[] => { const L: Limb[] = [
  [[-.84, .74, -.13], [-.84, .74, .15], .24, .24], [[-.82, .78, 0], [-.6, 1.1, 0], .24, .19], [[-.6, 1.1, -.06], [-.34, 1.4, -.08], .17, .17], [[-.6, 1.1, .06], [-.34, 1.4, .1], .17, .17], [[-.32, 1.47, -.2], [-.32, 1.47, .22], .125, .125], [[-.24, 1.52, 0], [-.02, 1.6, -.04], .085, .08], [[.03, 1.67, -.05], [.12, 1.64, -.09], .14, .12], // trunk, neck, head on the folded arm
  [[.0, 1.76, -.03], [-.16, 1.6, -.1], .1, .12], [[-.02, 1.74, .06], [-.14, 1.58, .1], .08, .09], [[-.12, 1.82, -.04], [-.16, 1.79, -.04], .06, .05], [[-.28, 1.46, .24], [.16, 1.5, .26], .09, .07], [[.16, 1.5, .26], [.5, 1.48, .2], .066, .055], [[.5, 1.47, .2], [.6, 1.14, .17], .05, .04], [[.6, 1.14, .17], [.6, .97, .15], .042, .028], // hair, the arm that hangs
  [[-.28, 1.46, -.24], [.14, 1.47, -.36], .09, .066], [[.14, 1.47, -.36], [.26, 1.48, -.03], .06, .05]];
  // the gown: a full skirt over the kneeling legs, then folds that fall over the step
  L.push([[-.86, .7, 0], [-.98, .2, 0], .3, .42], [[-.5, .5, -.16], [-.42, .16, -.2], .2, .2], [[-.5, .5, .16], [-.42, .16, .2], .2, .2], [[-1.0, .22, -.2], [-1.36, -.02, -.28], .22, .16], [[-1.0, .22, .2], [-1.36, -.02, .28], .22, .16], [[-1.05, .2, 0], [-1.46, -.04, 0], .24, .17]);
  for (let i = 0; i < 9; i++) { const z = -.4 + i * .1, q = Math.sin(i * 2.1) * .05; L.push([[-.98, .74, z * .55], [-1.24 + q, .3, z * 1.0], .05, .05], [[-1.24 + q, .3, z * 1.0], [-1.52 + q * 2, -.1, z * 1.25], .055, .05]); }
  return L; };
/** A drooping wing: three rows of long feathers hanging from its bent front edge. `s` is the side. */
function wing(b: Builder, s: 1 | -1) {
  const lead = (t: number): V3 => { const a: V3[] = [[-.46, 1.46, .17], [-.72, 1.96, .36], [-.96, 1.84, .66], [-1.08, 1.42, .86]], u = t * 3, i = Math.min(2, Math.floor(u)), f = u - i, p = a[i], q = a[i + 1], m = a[Math.max(0, i - 1)], n = a[Math.min(3, i + 2)]; return [0, 1, 2].map(k => .5 * (2 * p[k] + (q[k] - m[k]) * f + (2 * m[k] - 5 * p[k] + 4 * q[k] - n[k]) * f * f + (3 * p[k] - m[k] - 3 * q[k] + n[k]) * f * f * f)) as V3; };
  const P = (v: V3): V3 => [v[0], v[1], v[2] * s]; b.tube(W, Array.from({ length: b.fine ? 13 : 5 }, (_, i) => P(lead(i / (b.fine ? 12 : 4)))), t => .075 * (1 - .45 * t), b.fine ? 9 : 5, { caps: true });
  const n = b.fine ? 15 : 5; for (const [len0, len1, off, wide] of [[.75, 1.72, 0, .105], [.5, 1.05, .035, .1], [.28, .5, .065, .085]] as const) for (let i = 0; i < n; i++) { const t = (i + .5) / n, o = lead(t), len = len0 + (len1 - len0) * Math.pow(t, .8), w = wide * (15 / n) * (.8 + .4 * t), rows = (k: number): V3[][] => { const R: V3[][] = [], N = b.fine ? 7 : 2; for (let j = 0; j <= N; j++) { const f = j / N, h = w * (f < .75 ? 1 : Math.sqrt(Math.max(.02, 1 - ((f - .75) / .25) ** 2))) / 2, x = o[0] - .1 * f - .16 * f * f * t + off * (s > 0 ? 1 : 1), y = o[1] - len * f, z = o[2] + (.02 + .1 * t) * Math.sin(f * 2.6) - .14 * f * f * t; R.push([-1, 0, 1].map(e => P([x - e * h * .75 * (1 - t * .4) + (e ? 0 : k * .018), y + (e ? .012 : 0), z + e * h * (.35 + .65 * t) + (e ? 0 : k * .012)]))); } return R; };
    const front = rows(1), rear = rows(-1); b.grid(W, front); b.grid(W, rear.map(r => [...r].reverse())); }
}
function angel(b: Builder, g: Game) {
  const y0 = hAt(b, g, 0, 0), y = y0 + .62; b.withSolid(() => {
    b.box(F, -1.95, y0 - .5, -1.5, 1.5, y0 + .5, 1.5, 'y'); b.box(F, -1.88, y0 + .5, -1.43, 1.43, y, 1.43, 'y'); b.box(W, -1.5, y, -1.02, 1.0, y + .2, 1.02, 'y'); b.box(W, -1.28, y + .2, -.84, .84, y + .4, .84, 'y');
    // altar: spreading foot, hollow sides, flat cap
    const pr: P2[] = [[.68, .4], [.68, .5], [.6, .56], [.52, .78], [.44, 1.12], [.41, 1.5], [.44, 1.56], [.5, 1.6], [.5, 1.7], [.46, 1.74]]; for (let i = 1; i < pr.length; i++) { const [r, h] = pr[i - 1], [q, k] = pr[i], a = (e: number, v: number): V3[] => [[.02 - e, y + v, -e * .92], [.02 + e, y + v, -e * .92], [.02 + e, y + v, e * .92], [.02 - e, y + v, e * .92]], c = a(r, h), d = a(q, k); for (let e = 0; e < 4; e++) { const f = (e + 1) % 4; b.face(W, [c[f], c[e], d[e], d[f]]); } } b.box(W, -.44, y + 1.72, -.42, .48, y + 1.76, .42, 'y');
  }); if (b.solid) { b.blockBox(-1.5, y, -.9, .7, y + 1.9, .9); }
  if (b.fine) b.withSolid(() => { for (let i = 0; i < 34; i++) { const t = i / 33, a = Math.PI * (1.12 + .76 * t), r = .27, px = .49 + .06 * Math.sin(t * 3.1), py = y + 1.36 + Math.sin(a) * r * 1.35, pz = Math.cos(a) * r * 1.05; b.at(px, py, pz, i * 1.3, () => b.lathe(W, 0, 0, [[0, -.045], [.045, -.015], [.04, .02], [0, .045]], 6, { sharp: 2 })); } }, false); // garland
  b.at(0, y + .3, 0, 0, () => { carved(b, 'mourner', mourner, 0, 0, 0, 0, .026, .09); if (b.visual) b.withSolid(() => { wing(b, 1); wing(b, -1); }, false); });
  // low curved kerb, open towards the gate and at the sides
  b.withSolid(() => { for (const [a0, a1] of [[.5, 1.32], [1.82, 2.95], [3.33, 4.46], [4.96, 5.78]]) { const n = b.fine ? 14 : 5, r0 = 3.35, r1 = 3.8, gy = y0 + .4, ring: P2[] = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; ring.push([Math.cos(a) * r1, Math.sin(a) * r1]); } for (let i = n; i >= 0; i--) { const a = a0 + (a1 - a0) * i / n; ring.push([Math.cos(a) * r0, Math.sin(a) * r0]); } b.prism(F, ring, y0 - .4, gy); } });
  drapeRing(b, g, 'gravel', 0, 0, 0, 4.6, 0, TAU, .04);
}
/** Not in `places`: missions, races and photo subjects pick from that list, and nothing of the kind belongs here. */
export const mausoleumSite: Site = { id: 'mausoleum', x: -21.6, z: -1000.3, yaw: 49.2 * Math.PI / 180, r: 13, near: 150, replaces: ['w232715721'], build: mausoleum };
export const angelSite: Site = { id: 'angel', x: 79.7, z: -1095, yaw: 135.6 * Math.PI / 180, r: 6, near: 120, build: angel };
