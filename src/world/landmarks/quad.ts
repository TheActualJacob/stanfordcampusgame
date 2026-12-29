/**
 * Main Quad. Described by roof outlines at three heights plus the covered walkways; arcades, back walls, windows, floors and lanterns are derived from how these overlap.
 * All numbers are campus-grid metres measured from the map footprints and aerial photos.
 */
import { Frame, type Ground } from './frame';
import { COL_H, HALF, LAMP_PITCH, type Kit } from './kit';
import { cap, roofHeight, roofs, type Corner, type EavePiece, type Rect, type Wall } from './roof';
import type { LampRow, Opening } from './mesh';

export const COURT = { u: 88.5, v: 36.75 }, OVER = .75, PITCH = .44, T = .8;
type R4 = [number, number, number, number];
const R = (u0: number, v0: number, u1: number, v1: number, o: Partial<Rect> = {}): Rect => ({ u0, v0, u1, v1, ...o });
const swap = (c: Corner): Corner => (c[0] + (c[1] === 'w' ? 'e' : 'w')) as Corner;
const flip = (r: Rect): Rect => ({ ...r, u0: -r.u1, u1: -r.u0, round: r.round && (Object.fromEntries(Object.entries(r.round).map(([k, v]) => [swap(k as Corner), v])) as Rect['round']) });
const both = (l: Rect[]) => l.flatMap(r => [r, flip(r)]);
const A: [number, number, number] = [1.05, 1, .97], B: [number, number, number] = [.93, .96, 1], C: [number, number, number] = [1.1, 1.02, .95];

/** Roofs by eave height above the arcade floor. */
export const LOW = both([
  R(-142.1, -45, -9.7, -36.75), R(-91, -60, -67.5, -36.75, { tint: A }), R(-60, -60, -19.6, -36.75, { tint: B }),
  R(-111, -45, -88.5, -8.5, { tint: C }), R(-142.1, -45, -118.8, -8.5, { tint: B }), R(-142.1, -15.9, -88.5, -8.5), R(-111, 6.5, -88.5, 45, { tint: B }), R(-142.1, 6.5, -118.8, 45, { tint: A }), R(-142.1, 6.5, -88.5, 14.3), R(-142.1, 35.6, -88.5, 45),
  R(-95.3, 36.75, -11, 45), R(-91, 36.75, -66.5, 59.4, { tint: C }), R(-60.5, 36.75, -24.7, 59.2, { tint: A }),
  R(-142.1, -78, -134.2, -45, { tint: C }), R(-142.1, 45, -134.2, 70), R(-142.1, 62, -121, 70),
  R(-27.3, -126.1, -19.6, -36.75, { tint: A }), R(-27.3, -126.1, -14.2, -118.4), R(-102.8, 108.5, -90, 116.4),
]);
export const MID = both([R(-54.2, -126.1, -27.3, -82.5, { tint: B }), R(-142.1, -126.1, -107, -101, { tint: A, round: { nw: 8.5 } }), R(-142.1, -126.1, -120.8, -77, { tint: A, round: { nw: 8.5 } }), R(-142.1, 69, -120, 116.4, { tint: C, round: { sw: 8.5 } }), R(-142.1, 90.6, -102.4, 116.4, { tint: C, round: { sw: 8.5 } }), R(-90.5, 93.5, -67.8, 116.4, { tint: B })]);
export const HIGH = both([R(-107.4, -126.1, -54.2, -98.6, { tint: C }), R(-94.9, -126.1, -69.5, -76, { tint: C })]);
const E1 = 6.5, E2 = 9.9, E3 = 12.2, CEIL = 6;
/** Covered walkways: clear floor between arcade and back wall. */
const WALKS: R4[] = ([[-95.3, -43.45, -9, -38.3], [-95.3, -43.45, -90.05, 43.45], [-95.3, 38.3, -12.6, 43.45], [-25.75, -124.55, -21.15, -38.3], [-133.6, -124.55, -14.9, -119.95], [-140.55, -117.6, -135.75, -9.4], [-140.55, 7.4, -135.75, 91]] as R4[]).flatMap(r => [r, [-r[2], r[1], -r[0], r[3]] as R4]);
/** Gatehouses: centre of the front face, facing, width, depth. */
export interface Gate { u: number; v: number; du: number; dv: number; w: number; depth: number; spans: number[]; rise: number }
const G3 = [4.3, 5.4, 4.3];
export const GATES: Gate[] = [
  { u: 0, v: -37.3, du: 0, dv: 1, w: 19.4, depth: 7.1, spans: [5, 6.4, 5], rise: 5 },
  { u: -89.05, v: -1, du: 1, dv: 0, w: 15.6, depth: 7.1, spans: G3, rise: 4.2 }, { u: 89.05, v: -1, du: -1, dv: 0, w: 15.6, depth: 7.1, spans: G3, rise: 4.2 },
  ...[-1, 1].flatMap(k => [-61, 56.5].map(v => ({ u: k * 141.55, v, du: k, dv: 0, w: 9, depth: 6.8, spans: [6.4], rise: 3 }))),
];
const gateRect = (q: Gate): Rect => { const h = q.w / 2 + .25, d = q.depth + .6; return q.du ? R(q.du > 0 ? q.u - d : q.u - .55, q.v - h, q.du > 0 ? q.u + .55 : q.u + d, q.v + h) : R(q.u - h, q.dv > 0 ? q.v - d : q.v - .55, q.u + h, q.dv > 0 ? q.v + .55 : q.v + d); };
/** Church outline (roof edge), kept clear by the Quad roofs. */
export const CHURCH = R(-12.2, 36, 13.6, 97);
const inR = (r: { u0: number; v0: number; u1: number; v1: number }, u: number, v: number, m = 0) => u > r.u0 - m && u < r.u1 + m && v > r.v0 - m && v < r.v1 + m, inW = (w: R4, u: number, v: number, m = 0) => u > w[0] - m && u < w[2] + m && v > w[1] - m && v < w[3] + m;
const GR = GATES.map(gateRect), BUILT = [...LOW, ...MID, ...HIGH, ...GR];
const built = (u: number, v: number) => BUILT.some(r => inR(r, u, v)), walked = (u: number, v: number) => WALKS.some(w => inW(w, u, v, .02));

export interface QuadOut { eaves: (u: number, v: number) => EavePiece[]; lamps?: LampRow[] }
export function floorOf(g: Ground) { let hi = -1e9; for (const w of WALKS) for (let u = w[0]; u <= w[2]; u += 2) for (let v = w[1]; v <= w[3]; v += 2) if (Math.abs(u) < 110 && v > -122 && v < 60) hi = Math.max(hi, g(u, v)); return Math.min(hi + .04, 28.12); }

export function quad(pick: (u: number, v: number) => Kit, eaves: (u: number, v: number) => EavePiece[], g: Ground, F: number) {
  const mid = (w: Wall): [number, number] => { w.f.at(w.len / 2, -3); return [w.f.px, w.f.pz]; }, low = (f: Frame, s0: number, s1: number, d = 0) => { let y = 1e9; for (let i = 0; i <= 8; i++) { f.at(s0 + (s1 - s0) * i / 8, d); y = Math.min(y, g(f.px, f.pz)); } return y - .5; };
  // ── roofs and everything hanging from their outlines
  const levels: [Rect[], number, Rect[]][] = [[LOW, E1, [...MID, ...HIGH, ...GR, CHURCH]], [MID, E2, HIGH], [HIGH, E3, []]];
  for (const [rects, eave, cover] of levels) for (const quadrant of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const own = rects.filter(r => ((r.u0 + r.u1) / 2 < 0 ? -1 : 1) === quadrant[0] && ((r.v0 + r.v1) / 2 < 0 ? -1 : 1) === quadrant[1]); if (!own.length) continue;
    const walls = roofs(pick, own, { y: F + eave, pitch: PITCH, over: OVER, cover, eaves: eaves(quadrant[0], quadrant[1]) });
    for (const w of walls) { if (w.len < .6) continue; const [mu, mv] = mid(w); if (inR(CHURCH, mu, mv, -1)) continue; const kit = pick(mu, mv); kit.b.lamp = null; kit.b.ao = 1; kit.b.aoAt = null; const lower = eave === E1 ? [] : eave === E2 ? LOW : [...LOW, ...MID]; paint(kit, w, eave, F, low(w.f, 0, w.len, .3), lower, eave === E3 ? E2 : E1, g); }
    for (const r of own) pick((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2).b.solid.rect(r.u0 + OVER + (eave === E1 ? 0 : 0), r.v0 + OVER, r.u1 - OVER, r.v1 - OVER, F + eave, F + eave + Math.min(r.u1 - r.u0, r.v1 - r.v0) * .5 * PITCH * .8);
  }
  for (const q of GATES) gate(pick(q.u || 1, q.v), q, F, g);
  // ── walkways
  for (const w of WALKS) walkway(pick, w, F, g);
  for (const k of [-1, 1]) vestibule(pick(133 * k, -118), k as 1 | -1, F, g);
}

/** Wall below one stretch of eave: arcade where a walkway runs behind it, windows elsewhere. */
function paint(kit: Kit, w: Wall, eave: number, F: number, foot: number, lower: Rect[], lowEave: number, g: Ground) {
  const top = F + eave + .02, n = Math.max(1, Math.round(w.len / .5)), run: [number, number, boolean][] = [];
  if (w.arc) { corner(kit, w, eave, F, foot, g); return; }
  for (let i = 0; i < n; i++) { w.f.at((i + .5) * w.len / n, -(T + 1.2)); const a = walked(w.f.px, w.f.pz) || WALKS.some(q => inW(q, w.f.px, w.f.pz, .9)); if (run.length && run[run.length - 1][2] === a) run[run.length - 1][1] = (i + 1) * w.len / n; else run.push([i * w.len / n, (i + 1) * w.len / n, a]); }
  for (let i = 0; i < run.length; i++) if (run[i][1] - run[i][0] < 3 && run.length > 1) { const k = i ? i - 1 : i + 1; if (i) run[k][1] = run[i][1]; else run[k][0] = 0; run.splice(i, 1); i--; }
  for (const [a, e, arc] of run) { const f = w.f.shift(a), len = e - a; f.at(len / 2, .6); const front = eave !== E1 && w.side === 'n' && w.at < -100;
    // hidden behind another building of the same height
    if (arc) arcadeWall(kit, f, len, eave, F, foot, front && eave === E3, g); else windows(kit, f, 0, len, eave, F, foot, lower, lowEave, top); }
}
const LANTERN = (F: number) => F + 4.15;
function axes(len: number, pitch: number, pier: number): number[] { const n = Math.max(1, Math.round((len - 2 * pier) / pitch)), p = Math.min(pitch * 1.12, (len - 2 * pier) / n), s = (len - n * p) / 2; return Array.from({ length: n + 1 }, (_, i) => s + p * i); }

function arcadeWall(kit: Kit, f: Frame, len: number, eave: number, F: number, foot: number, wide: boolean, g: Ground) {
  const top = F + eave + .02, b = kit.b, tall = eave > E1, up: Opening[] = []; f.at(len / 2, -3); const row = lampFor(f.px, f.pz, F); b.lamp = row;
  const X = wide ? axes(len, 7.2, .8) : axes(len, 5.15, len < 9 ? .5 : .95);
  if (tall) for (let i = 0; i < X.length - 1; i++) { const c = (X[i] + X[i + 1]) / 2; b.lamp = null; if (wide) up.push(kit.window(f, c, F + 6.75, 4, [.95, .95, .75], { w: .98, m: .24, deep: .42 })); else up.push(kit.window(f, c, F + 6.55, 3, [1.25, .75], { w: .85, m: .2, deep: .38 })); }
  b.lamp = row; const half = wide ? .8 : HALF; kit.arcade(f, X, [0, len], { y: F, top, foot, ceil: F + CEIL, spring: wide ? 1.75 : COL_H, support: wide ? 'pier' : 'column', pier: half * 2, openings: up, shadeTop: top, inside: .42, W: wide ? .78 : .6 }); b.lamp = null;
  // where two arcades meet in a corner that turns inwards, the faces towards the walkway stop one wall thickness short of each other; a return closes the corner
  for (const [e, d] of [[0, -1], [len, 1]]) { f.at(e + d, 1); if (!built(f.px, f.pz) && !walked(f.px, f.pz)) continue; b.in(f).slot('wall').tint(1); b.lamp = row; b.ao = .42; const z = e + d * (T - .01); b.box(Math.min(e, z), Math.max(e, z), foot, F + CEIL, -T + .01, -T + .3, 'tu'); b.ao = 1; b.lamp = null; }
  if (tall) band(kit, f, 0, len, F + 6.02); if (tall) cornice(kit, f, 0, len, top);
  f.at(len / 2, 0); if (f.pz < -124 && Math.abs(f.px) < 108) { const m = 6; for (let i = 0; i < m; i++) { const a = len * i / m, e = len * (i + 1) / m; f.at((a + e) / 2, 1.3); const y0 = g(f.px, f.pz); if (F - y0 > .16) kit.steps(f, a, e, y0, F, Math.max(1, Math.round((F - y0) / .16)) * .36, { d: .3 }); } }
  if (kit.hi && !wide) for (let i = 1; i < X.length - 1; i++) if (i % 2 === 0) kit.medallion(f, X[i], F + 5.35, .27, 0, i >> 1); if (kit.hi && wide) for (let i = 1; i < X.length - 1; i++) kit.medallion(f, X[i], F + 5.1, .36, 0, i);
}
const band = (kit: Kit, f: Frame, a: number, e: number, y: number) => { if (kit.b.plain) return; const b = kit.b.in(f).slot('trim').tint(1.02); b.run(a, e, [[y - .16, 0], [y - .08, .07], [y + .1, .1], [y + .18, .02]]); b.tint(1); };
const cornice = (kit: Kit, f: Frame, a: number, e: number, y: number) => { if (!kit.hi) return; const b = kit.b.in(f).slot('trim').tint(.95); b.ao = .55; b.run(a, e, [[y - .42, 0], [y - .32, .06], [y - .2, .07], [y - .06, .2]]); b.ao = 1; b.tint(1); };

/** Rusticated base, window groups by storey, string course, cornice. */
function windows(kit: Kit, f: Frame, a: number, e: number, eave: number, F: number, foot: number, lower: Rect[], lowEave: number, top: number) {
  const b = kit.b.in(f), len = e - a, op: Opening[] = [], tall = eave > E1, bays = Math.max(1, Math.round((len - .8) / (eave === E3 ? 6 : 4.7))), p = len / bays, clear = (s: number, h: number, y: number) => { for (const q of [-h, 0, h]) { f.at(s + q, .7); if (lower.some(r => roofHeight(r, F + lowEave, PITCH, f.px, f.pz) > y)) return false; if (GR.some(r => inR(r, f.px, f.pz) && y < F + 10)) return false; if (inR(CHURCH, f.px, f.pz)) return false; } return true; };
  const doorAt = bays > 3 ? Math.floor(bays / 2) : -1; f.at(a + len / 2, 1.5); const blind = built(f.px, f.pz) && !tall;
  if (len > 2.2 && !blind) for (let i = 0; i < bays; i++) { const s = a + p * (i + .5), cols = p > 5.3 ? 4 : p > 3.8 ? 3 : p > 2.6 ? 2 : 1, hw = cols * .6; if (clear(s, hw, F + 1)) { if (i === doorAt) op.push(kit.door(f, s, F + .02, 1.9, 2.5, { arch: true })); else op.push(kit.window(f, s, F + 1.25, cols, tall ? [1.35, .8] : [1.15, 1.15, .8], { w: .86, m: .2 })); }
    if (tall && clear(s, hw, F + 6.9)) op.push(eave === E3 ? kit.window(f, s, F + 6.75, cols, [.95, .95, .75], { w: .9, m: .22, deep: .4 }) : kit.window(f, s, F + 6.55, cols, [1.25, .75], { w: .86, m: .2 })); }
  b.in(f).slot('wall').tint(1); b.aoAt = (_s, y) => (y > top - .1 ? .5 : 1); b.face(a, e, foot, top, { openings: op, cuts: [top - 1.1] }); b.aoAt = null; b.solid.box(f, a, e, foot, top, -T, 0);
  if (!blind) { b.slot('wall').tint(.96, .95, .93); b.run(a, e, [[foot, .1], [F + .62, .1], [F + .72, 0]]); b.tint(1); }
  if (tall) band(kit, f, a, e, F + 6.02); cornice(kit, f, a, e, top);
}

/** Rounded corner: one great carved arch, paired windows with a medallion above, fan steps. */
function corner(kit: Kit, w: Wall, eave: number, F: number, foot: number, g: Ground) {
  const f = w.f, L = w.len, c = L / 2, top = F + eave + .02, b = kit.b, north = w.side[0] === 'n', Rr = 2.35, up = [-1, 1].map(k => kit.window(f, c + k * 1.75, F + 6.6, 2, [1.25, .75], { w: .82, m: .2, deep: .38 })), sides = [-1, 1].map(k => kit.window(f, c + k * 4.75, F + 6.6, 1, [1.25, .75], { w: .9, m: .2 })), lo = [-1, 1].map(k => kit.window(f, c + k * 4.75, F + 1.6, 1, [1.25, .75], { w: .9, m: .2 }));
  b.lamp = north ? { axis: 0, c: -122.2, y: LANTERN(F), pitch: LAMP_PITCH, phase: 137.4 * Math.sign(w.at), power: 1.3 } : null;
  kit.arcade(f, [c - Rr - .5, c + Rr + .5], [0, L], { y: F, top, foot, T: .95, ceil: F + CEIL, ring: 'carve', support: 'none', pier: 1, W: .95, spring: 2.3, openings: [...up, ...sides, ...(kit.hi ? lo : [])], shadeTop: top }); for (const k of [-1, 1]) for (const [q, d] of [[.12, -.1], [.38, -.02], [.12, -.55], [.12, -.85]]) kit.column(f, c + k * (Rr + q + .06), d, F, .55, 2.3 / COL_H); b.lamp = null;
  kit.medallion(f, c, F + 7.7, .42, 0, 1); band(kit, f, 0, L, F + 6.02); cornice(kit, f, 0, L, top); b.in(f).slot('wall').tint(.96, .95, .93); for (const [a, e] of [[0, c - Rr - .5], [c + Rr + .5, L]]) b.run(a, e, [[foot, .12], [F + .62, .12], [F + .74, 0]]); b.tint(1);
  // fan of steps down to the ground, following the curve
  f.at(c, 3); const y0 = g(f.px, f.pz), n = Math.max(1, Math.round((F - y0) / .165)), h = (F - y0) / n; for (let i = 0; i < n; i++) { const d = .4 + (n - i) * .36, half = Rr + .55 + (n - i) * .12; b.slot('trim').tint(.95, .94, .92); b.box(c - half, c + half, y0 + i * h - (i ? .02 : .8), y0 + (i + 1) * h, -.95, d, 'bu'); } b.tint(1); const P = (s: number, y: number, d: number) => { f.at(s, d); return [f.px, y, f.pz]; }, k = 4; for (let i = 0; i < k; i++) { const a = c - Rr - .5 + (2 * Rr + 1) * i / k, e = a + (2 * Rr + 1) / k; b.solid.quad(P(a, y0, .6 + n * .36), P(e, y0, .6 + n * .36), P(e, F, .4), P(a, F, .4)); b.solid.quad(P(a, F, .4), P(e, F, .4), P(e, F, -1), P(a, F, -1)); }
  if (!north) { const s = f.shift(0, -1.1), D = kit.door(s, c * (f.r - 1.1) / f.r, F + .02, 2.6, 2.6, { arch: true }); b.lamp = null; b.in(s).slot('wall').tint(.8); b.ao = .5; const q = (f.r - 1.1) / f.r; b.face((c - Rr - .6) * q, (c + Rr + .6) * q, F, F + CEIL, { openings: [D] }); b.ao = 1; b.tint(1); b.solid.box(s, (c - Rr - .6) * q, (c + Rr + .6) * q, F, F + CEIL, -.4, 0); }
}

function lampFor(u: number, v: number, F: number): LampRow | null {
  let best: R4 | null = null, bd = 4; for (const w of WALKS) { const d = Math.max(w[0] - u, u - w[2], w[1] - v, v - w[3], 0); if (d < bd) { bd = d; best = w; } } return best && rowOf(best, F);
}
const rowOf = (w: R4, F: number): LampRow => (w[2] - w[0] > w[3] - w[1] ? { axis: 0, c: (w[1] + w[3]) / 2, y: LANTERN(F), pitch: LAMP_PITCH, phase: w[0] < 0 && w[2] > -30 ? -2.6 - LAMP_PITCH : Math.sign(w[0] + w[2]) * 2.6 } : { axis: 1, c: (w[0] + w[2]) / 2, y: LANTERN(F), pitch: LAMP_PITCH, phase: 5.2 });

/** Floor, ceiling, lanterns and the building wall behind one walkway. */
function walkway(pick: (u: number, v: number) => Kit, w: R4, F: number, g: Ground) {
  const alongU = w[2] - w[0] > w[3] - w[1], row = rowOf(w, F), cuts = alongU ? [w[0], ...(w[0] < -30 && w[2] > 30 ? [0] : []), w[2]] : [w[1], ...(w[1] < 0 && w[3] > 0 ? [0] : []), w[3]];
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], e = cuts[i + 1], kit = pick(alongU ? (a + e) / 2 : (w[0] + w[2]) / 2, alongU ? (w[1] + w[3]) / 2 : (a + e) / 2), b = kit.b; b.lamp = row;
    // the floor runs out under the arcade walls; ends as they are
    const m = T + .28, u0 = alongU ? a : w[0] - m, u1 = alongU ? e : w[2] + m, v0 = alongU ? w[1] - m : a, v1 = alongU ? w[3] + m : e; const ao = (u: number, v: number) => { const d = alongU ? Math.min(v - v0, v1 - v) : Math.min(u - u0, u1 - u); return .42 + .4 * Math.max(0, 1 - d / 1.6); };
    b.slot('floor').tint(1); b.plate(u0, v0, u1, v1, F, true, kit.hi ? 1.45 : 1e9, ao); b.slot('trim').tint(.9, .88, .85); const lo = Math.min(g(u0, v0), g(u1, v0), g(u0, v1), g(u1, v1), F) - .5; for (const [ax, az, bx, bz] of [[u0, v1, u1, v1], [u1, v0, u0, v0], [u1, v1, u1, v0], [u0, v0, u0, v1]]) { const f = Frame.line(ax, az, bx, bz), len = Math.hypot(bx - ax, bz - az); b.lamp = null; b.in(f); b.run(0, len, [[lo, .06], [F - .03, .06], [F, .02]]); b.lamp = row; } b.tint(1); b.solid.rect(u0 - .06, v0 - .06, u1 + .06, v1 + .06, lo, F);
    // ceiling: planks on beams
    b.slot('wood').tint(1.25); b.plate(alongU ? a : w[0], alongU ? w[1] : a, alongU ? e : w[2], alongU ? w[3] : e, F + CEIL, false, kit.hi ? 5 : 1e9, () => .6); if (kit.hi) { const n = Math.max(1, Math.round((e - a) / 1.7)); b.ao = .62; b.tint(1.05); for (let k = 0; k <= n; k++) { const s = a + (e - a) * k / n; if (alongU) { b.in(Frame.line(s, w[3], s + 1, w[3])); b.box(-.09, .09, F + CEIL - .26, F + CEIL, w[1] - w[3], 0, 'tfb'); } else { b.in(Frame.line(w[0], s, w[0] + 1, s)); b.box(0, w[2] - w[0], F + CEIL - .26, F + CEIL, -.09, .09, 'tlr'); } } b.ao = 1; b.tint(1); }
    kit.pendants(row, a + .5, e - .5, F + CEIL); backs(kit, w, a, e, alongU, F, row);
  }
}
/** Walls where the walkway touches a building. */
function backs(kit: Kit, w: R4, a: number, e: number, alongU: boolean, F: number, row: LampRow) {
  const b = kit.b, solidAt = (u: number, v: number, nu: number, nv: number) => { const p = built(u + nu * 2.1, v + nv * 2.1) || inR(CHURCH, u + nu * 2.1, v + nv * 2.1), q = walked(u + nu * .4, v + nv * .4) || walked(u + nu * 1.3, v + nv * 1.3) || walked(u + nu * 2.1, v + nv * 2.1) || GR.some(r => inR(r, u + nu * .5, v + nv * .5)); return p && !q; };
  const E: [Frame, number, number, number][] = alongU ? [[Frame.facing(a, w[1], 0, 1), e - a, 0, -1], [Frame.facing(e, w[3], 0, -1), e - a, 0, 1], [Frame.facing(w[0], w[3], 1, 0), w[3] - w[1], -1, 0], [Frame.facing(w[2], w[1], -1, 0), w[3] - w[1], 1, 0]] : [[Frame.facing(w[0], e, 1, 0), e - a, -1, 0], [Frame.facing(w[2], a, -1, 0), e - a, 1, 0], [Frame.facing(w[0], w[1], 0, 1), w[2] - w[0], 0, -1], [Frame.facing(w[2], w[3], 0, -1), w[2] - w[0], 0, 1]];
  E.forEach(([f, len, nu, nv], side) => {
    if (!alongU && ((side === 2 && a !== w[1]) || (side === 3 && e !== w[3]))) return; const n = Math.max(1, Math.round(len / .5)); let from = -1; const done = (to: number) => { if (from < 0 || to - from < .4) { from = -1; return; } wall(f, from, to); from = -1; };
    const hit = (s: number) => { f.at(s, 0); return solidAt(f.px, f.pz, nu, nv); }, edge = (lo: number, hi: number, was: boolean) => { for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; if (hit(m) === was) lo = m; else hi = m; } return (lo + hi) / 2; }; let was = false, last = 0; // sampled every half metre, then narrowed down to the exact corner
    for (let i = 0; i < n; i++) { const s = (i + .5) * len / n, is = hit(s); if (is !== was) { const at = i ? edge(last, s, was) : 0; if (is) from = at; else done(at); } was = is; last = s; } done(len);
  });
  function wall(f: Frame, s0: number, s1: number) { const len = s1 - s0, op: Opening[] = []; b.lamp = row; b.ao = .5; if (len > 4) { const n = Math.max(1, Math.round((len - 1) / 5.15)), p = len / n; for (let i = 0; i < n; i++) { const s = s0 + p * (i + .5); if ((i + 1) % 4 === 2 || n === 1) op.push(kit.door(f, s, F + .02, 1.8, 2.45, { arch: i % 8 !== 1, ao: 1 })); else op.push(kit.window(f, s, F + 1.1, 3, [1.25, 1.25, .85], { w: .92, m: .2, deep: .3 })); } } b.in(f).slot('wall').tint(1); b.aoAt = (_s, y) => .5 - .14 * Math.max(0, (y - F - 3) / 3) - .12 * Math.max(0, 1 - (y - F) / 1); b.face(s0, s1, F, F + CEIL, { openings: op, cuts: [F + 1, F + 4] }); b.aoAt = null; b.ao = .45; b.slot('trim').tint(.95); if (kit.hi) { let at = s0; for (const o of [...op.filter(o => typeof o.lo === 'number' && o.lo < F + .1), { s0: s1, s1: s1 } as Opening]) { if (o.s0 - at > .1) b.run(at, o.s0, [[F, .05], [F + .5, .05], [F + .58, 0]]); at = o.s1; } } b.tint(1); b.ao = 1; b.solid.box(f, s0, s1, F, F + CEIL, -.5, 0); b.lamp = null; }
}
/** Quarter-round hall behind the north corner arches. */
function vestibule(kit: Kit, k: 1 | -1, F: number, g: Ground) {
  const b = kit.b, cu = 133.6 * k, cv = -117.6, r = 7.4, n = kit.hi ? 12 : 6, a0 = k < 0 ? Math.PI : Math.PI * 1.5, row: LampRow = { axis: 0, c: -122.2, y: LANTERN(F), pitch: LAMP_PITCH, phase: 137.4 * k, power: 1.3 }; b.lamp = row;
  for (const up of [true, false]) { b.slot(up ? 'floor' : 'wood').tint(up ? 1 : .8); const y = up ? F : F + CEIL, c = b.xyz(cu, y, cv, 0, up ? 1 : -1, 0, cu, cv, .4); let p = -1; for (let i = 0; i <= n; i++) { const t = a0 + i / n * Math.PI / 2, u = cu + Math.cos(t) * r, v = cv + Math.sin(t) * r, q = b.xyz(u, y, v, 0, up ? 1 : -1, 0, u, v, up ? .6 : .35); if (i) up ? b.tri(c, q, p) : b.tri(c, p, q); p = q; } }
  const lo = g(cu + k * 5, cv - 5) - .6, P = (t: number, q: number, y: number) => [cu + Math.cos(t) * q, y, cv + Math.sin(t) * q]; for (let i = 0; i < n; i++) { const t0 = a0 + i / n * Math.PI / 2, t1 = a0 + (i + 1) / n * Math.PI / 2; b.solid.tri([cu, F, cv], P(t1, r, F), P(t0, r, F)); } void lo;
  for (const [f, len] of [[Frame.facing(k < 0 ? cu : cu + 2.2, -119.95 + 2.35, 0, -1), 2.2], [Frame.facing(cu, k < 0 ? -119.95 + 2.35 : -119.95, k, 0), 2.35]] as [Frame, number][]) { b.in(f).slot('wall').tint(1); b.ao = .4; b.face(0, len, F, F + CEIL); b.solid.box(f, 0, len, F, F + CEIL, -.4, 0); }
  b.ao = 1; kit.pendants(row, cu - 5, cu + 5, F + CEIL); b.lamp = null; void cap;
}

/** Gabled gate with carved arches on both faces. */
export function gate(kit: Kit, q: Gate, F: number, g: Ground) {
  const b = kit.b, f = Frame.facing(q.u, q.v, q.du, q.dv), h = q.w / 2, top = F + E1 + .02, apex = top + q.rise, line = (s: number) => apex - Math.abs(s) * q.rise / h, sum = q.spans.reduce((a, c) => a + c, 0), X = [-sum / 2]; for (const s of q.spans) X.push(X[X.length - 1] + s); const three = q.spans.length > 1, D = q.depth;
  const row: LampRow = q.du ? { axis: 1, c: q.u - q.du * (D / 2), y: LANTERN(F), pitch: LAMP_PITCH, phase: q.v, power: 1.4 } : { axis: 0, c: q.v - q.dv * (D / 2), y: LANTERN(F), pitch: LAMP_PITCH, phase: q.u, power: 1.4 }; f.at(0, 1); const foot = g(f.px, f.pz) - .6;
  for (const back of [0, 1]) { const w = back ? Frame.facing(q.u - q.du * D, q.v - q.dv * D, -q.du, -q.dv) : f; b.lamp = row; kit.arcade(w, X, [-h - .55, h + .55], { y: F, top: line, foot, T: .85, ceil: F + CEIL, ring: 'carve', support: three ? 'cluster' : 'pier', pier: three ? 1.24 : 1.1, W: .62, topAt: [0], inside: .5, spring: three ? COL_H : 2.1 }); if (!three) for (const s of X) kit.pier(w, s, .55, F, F + 2.1, foot, .85); b.lamp = null;
    // coping, kneelers, finial, blind slits, rosettes
    for (const k of [-1, 1]) { b.slot('trim').tint(1); const n = 1, sl = Math.hypot(h, q.rise), nx = q.rise / sl, ny = h / sl; void n; const P = (s: number, up: number, d: number): [number, number, number] => [s + k * nx * up, line(s) + ny * up, d], e = k * (h + .12), quad = (p: [number, number, number][], ns: number, nY: number, nd: number) => { const id = p.map(z => b.vert(z[0], z[1], z[2], ns, nY, nd, Math.abs(z[0]) * 1.1, z[2] + z[1])); k > 0 ? b.quad(id[0], id[1], id[2], id[3]) : b.quad(id[1], id[0], id[3], id[2]); }; b.in(w); quad([P(0, -.12, .12), P(e, -.12, .12), P(e, .3, .12), P(0, .3, .12)], 0, 0, 1); quad([P(0, .3, .12), P(e, .3, .12), P(e, .3, -.6), P(0, .3, -.6)], k * nx, ny, 0); quad([P(0, -.12, 0), P(e, -.12, 0), P(e, -.12, .12), P(0, -.12, .12)], -k * nx, -ny, 0); quad([P(e, .3, -.6), P(e, -.4, -.6), P(0, -.4, -.6), P(0, .3, -.6)], 0, 0, -1); b.box(k > 0 ? h - .35 : -h - .16, k > 0 ? h + .16 : -h + .35, top - .5, top + .42, -.6, .16); }
    b.box(-.24, .24, apex + .1, apex + .55, -.5, .2); if (kit.hi) { b.f.at(0, -.15); b.lathe(b.f.px, b.f.pz, [[.2, apex + .55], [.12, apex + .75], [.17, apex + .9], [.05, apex + 1.25], [0, apex + 1.3]], 10);
      const y = top + q.rise * .3; for (const s of three ? [-.75, 0, .75] : [0]) { b.slot('metal').tint(.06); b.ao = .3; b.box(s - .1, s + .1, y, y + (s ? 1.15 : 1.5), .001, .012, 'lrtub'); b.ao = 1; b.slot('trim').tint(1.04); b.arch(s, y + (s ? 1.15 : 1.5), [[.1, .01], [.2, .07], [.24, 0]], 8); for (const k of [-1, 1]) b.box(k > 0 ? s + .1 : s - .22, k > 0 ? s + .22 : s - .1, y, y + (s ? 1.15 : 1.5), 0, .06, 'bu'); } if (three) for (const k of [-1, 1]) kit.medallion(w, k * h * .42, top + q.rise * .18, .46, 0, k > 0 ? 2 : 3); }
    band(kit, w, -h, h, top - .1); }
  // roof
  b.lamp = null; const P = (s: number, y: number, d: number) => { f.at(s, d); return [f.px, y, f.pz]; }, sl = Math.hypot(h, q.rise); b.slot('tile').tint(1.04, 1, .97); for (const k of [-1, 1]) { f.dir(0, k * q.rise / sl, 0); const n: [number, number, number] = [f.nx, h / sl, f.nz], e = k * (h + .5), y = top + .12 - .5 * q.rise / h; const pts = [P(e, y, -.4), P(0, apex + .12, -.4), P(0, apex + .12, -D + .4), P(e, y, -D + .4)]; b.poly(k > 0 ? pts : pts.reverse(), n, p => { const along = q.du ? p[2] : p[0], sidew = Math.abs(q.du ? 0 : 0); void sidew; return [q.du ? p[0] : p[2], (p[1] - top) * sl / q.rise + along * 0]; }); } const r0 = P(0, apex + .1, -.4), r1 = P(0, apex + .1, -D + .4); cap(kit, r0, r1, [1, .97, .95]);
  // floor, ceiling, sides
  b.lamp = row; const c0 = P(-h, F, .3), c1 = P(h, F, -D - .3), u0 = Math.min(c0[0], c1[0]), u1 = Math.max(c0[0], c1[0]), v0 = Math.min(c0[2], c1[2]), v1 = Math.max(c0[2], c1[2]); b.slot('floor').tint(1); b.plate(u0, v0, u1, v1, F + .004, true, kit.hi ? 1.6 : 1e9, () => .55); b.slot('wood').tint(1.2); { const su = q.du ? .8 : -.3, sv = q.du ? -.3 : .8; b.plate(u0 + su, v0 + sv, u1 - su, v1 - sv, F + CEIL + .004, false, kit.hi ? 5 : 1e9, () => .5); } b.solid.rect(u0, v0, u1, v1, foot, F); b.solid.rect(u0, v0, u1, v1, F + E1, F + E1 + q.rise * .6);
  kit.pendants(row, (q.du ? q.v : q.u) - h + .5, (q.du ? q.v : q.u) + h - .5, F + CEIL); b.lamp = null;
  for (const back of [0, 1]) { const w = back ? Frame.facing(q.u - q.du * D, q.v - q.dv * D, -q.du, -q.dv) : f; w.at(0, 1.4); const y0 = g(w.px, w.pz) + .01; if (F - y0 > .06) kit.steps(w, -sum / 2, sum / 2, y0, F, Math.max(.34, Math.round((F - y0) / .16) * .34), { d: .3 }); }
}
