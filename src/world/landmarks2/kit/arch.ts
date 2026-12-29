/** Building parts: walls with real openings, windows, roofs, mouldings, columns, stairs, railings. Drawn into a Builder. */
import { add, on, plane, wallPlane, type Builder, type P2, type Plane, type V3 } from './builder';

export type Fill = 'window' | 'void' | 'door' | 'glassdoor' | 'blind' | 'none';
export interface Opening {
  /** Centre along the wall, width, bottom and top (crown of the arch), metres. */ x: number; w: number; y0: number; y1: number;
  /** Height of the arch above its springing; w / 2 = semicircle. */ rise?: number; fill?: Fill;
  /** Depth of the reveal. */ d?: number; /** Panes across and up. */ nx?: number; ny?: number; /** Frame thickness. */ fw?: number;
  frame?: string; leaf?: string; /** Stone surround: width, projection and material. */ trim?: number; trimOut?: number; trimMat?: string; /** Projecting sill. */ sill?: boolean; /** Mullion at every pane only up to the springing. */ fan?: boolean;
  /** Share of evenings this window is lit, 0..1, and how deep the room looks. */ lit?: number; room?: number; /** Height of the floor behind a big room's window, if not at the sill. */ floor?: number; glass?: string; reveal?: string;
}
const TAU = Math.PI * 2;

/** Counter-clockwise contour from the bottom left corner. */
export function contour(o: Opening, seg: number, grow = 0): P2[] {
  const h = o.w / 2 + grow, r = o.rise ?? 0, y1 = o.y1 + grow, out: P2[] = [[o.x - h, o.y0 - (grow && !isDoor(o) ? grow : 0)], [o.x + h, o.y0 - (grow && !isDoor(o) ? grow : 0)]];
  if (r < .02) { out.push([o.x + h, y1], [o.x - h, y1]); return out; }
  const q = r + grow, R = (h * h + q * q) / (2 * q), cy = y1 - R, a = Math.asin(Math.min(1, h / R)), n = Math.max(3, seg); // arc through both springings and the crown
  const A = r >= o.w / 2 - .01 ? Math.PI / 2 : a; for (let i = 0; i <= n; i++) { const t = A - 2 * A * i / n; out.push([o.x + R * Math.sin(t), cy + R * Math.cos(t)]); } return out;
}
const isDoor = (o: Opening) => o.fill === 'door' || o.fill === 'glassdoor' || o.fill === 'void';
let seedN = 1; /** Repeatable per-window random, reset for each site build. */ export const reseed = (n: number) => { seedN = n; };
const rnd = () => { seedN = (Math.imul(seedN, 48271) >>> 0) % 2147483647 || 1; return seedN / 2147483647; };

/** Room size for the glass shader. Big rooms (.8 and up) also carry the height of their floor, so doors and furniture stand on it. */
const roomCode = (w: Opening) => { const r = w.room ?? .5; if (r < .8) return r; const f = ((w.floor ?? w.y0 - (w.fill === 'window' && w.y1 - w.y0 < 2.6 ? .8 : 0)) / 7.5) % 1; return .805 + .19 * (f < 0 ? f + 1 : f); };
export interface WallOptions { /** Wall thickness; gives a back face when set. */ thick?: number; backMat?: string; /** Extra outline points from the top right to the top left corner (gables). */ top?: P2[]; /** Which ends to close. */ ends?: string; cap?: boolean }
/** Wall between two x, z points, seen from outside with p on the left. */
export function wall(b: Builder, mat: string, p: P2, q: P2, y0: number, y1: number, openings: Opening[] = [], o: WallOptions = {}) { const pl = wallPlane(p, q); wallOn(b, mat, pl, pl.len, y0, y1, openings, o); return pl; }
export function wallOn(b: Builder, mat: string, pl: Plane, len: number, y0: number, y1: number, openings: Opening[] = [], o: WallOptions = {}) {
  if (!b.visual && !b.solid) return; const seg = b.fine ? 16 : 5, holes: P2[][] = [], outer: P2[] = [[0, y0]], sorted = [...openings].sort((a, c) => a.x - c.x);
  for (const w of sorted) { const c = contour(w, seg); if (w.y0 <= y0 + .01) { const [bl, br, ...rest] = c; outer.push([bl[0], y0]); for (let i = rest.length - 1; i >= 0; i--) outer.push(rest[i]); outer.push([br[0], y0]); } else holes.push(c); }
  // sides of a notch: rest starts at the right springing, so walking back goes left springing → crown → right springing
  outer.push([len, y0], [len, y1], ...(o.top ?? []), [0, y1]); b.shape(mat, pl, outer, holes);
  if (o.thick) { b.shape(o.backMat ?? mat, pl, outer, holes, -o.thick, true); const e = o.ends ?? ''; if (e.includes('a')) b.face(mat, [on(pl, 0, y0, -o.thick), on(pl, 0, y0), on(pl, 0, y1), on(pl, 0, y1, -o.thick)]); if (e.includes('b')) b.face(mat, [on(pl, len, y0), on(pl, len, y0, -o.thick), on(pl, len, y1, -o.thick), on(pl, len, y1)]); if (o.cap) b.face(mat, [on(pl, 0, y1), on(pl, len, y1), on(pl, len, y1, -o.thick), on(pl, 0, y1, -o.thick)]); }
  for (const w of sorted) opening(b, mat, pl, w, y0, o.thick, seg);
}
function opening(b: Builder, mat: string, pl: Plane, w: Opening, base: number, thick: number | undefined, seg: number) {
  const fill = w.fill ?? 'window'; if (fill === 'none') return; const c = contour(w, seg), d = fill === 'void' ? thick ?? w.d ?? .4 : w.d ?? .18, notch = w.y0 <= base + .01, R = w.rise ?? 0, rv = w.reveal ?? mat;
  // reveals: sill, right side, head or arch, left side
  for (let i = notch ? 1 : 0; i < c.length; i++) { const a = c[i], e = c[(i + 1) % c.length], arc = R > .02 && i >= 2 && i < c.length - 1, q: V3[] = [on(pl, a[0], a[1]), on(pl, e[0], e[1]), on(pl, e[0], e[1], -d), on(pl, a[0], a[1], -d)];
    if (!arc) { if (Math.hypot(a[0] - e[0], a[1] - e[1]) > 1e-4) b.face(rv, q); continue; }
    const cy = w.y1 - (w.w * w.w / 4 + R * R) / (2 * R), nn = (p: P2): V3 => { const x = w.x - p[0], y = cy - p[1], l = Math.hypot(x, y) || 1; return add([0, 0, 0], add([pl.X[0] * x / l, 0, pl.X[2] * x / l], pl.Y, y / l)); }, na = nn(a), ne = nn(e), s = (i - 2) / (c.length - 3) * w.w * 1.6, s1 = (i - 1) / (c.length - 3) * w.w * 1.6; b.mesh(rv, q, [na, ne, ne, na], [[s, 0], [s1, 0], [s1, d], [s, d]], [0, 1, 2, 0, 2, 3]); }
  if (fill === 'void') { trim(b, pl, w, seg, notch); return; }
  const glass = w.glass ?? 'glass', solid = b.solid;
  if (fill === 'blind') b.shape(rv, pl, c, [], -d);
  else if (fill === 'door') { b.shape(w.leaf ?? 'door', pl, c, [], -d); if (b.fine) doorPanels(b, pl, w, d); }
  else { const lit = w.lit ?? .4; b.withTint([rnd(), lit, rnd(), roomCode(w)], () => b.shape(glass, pl, c, [], -d)); }
  b.solid = false; if (b.fine && fill !== 'blind') frame(b, pl, w, c, d, fill); b.solid = solid; b.withSolid(() => trim(b, pl, w, seg, notch), false);
}
function frame(b: Builder, pl: Plane, w: Opening, c: P2[], d: number, fill: Fill) {
  const f = w.fw ?? .06, m = w.frame ?? 'frame', n1 = -d + .055, n0 = -d; b.sweep(m, pl, c, [[0, n1], [-f, n1], [-f, n0]], true);
  const nx = w.nx ?? 2, ny = w.ny ?? 2, R = w.rise ?? 0, spring = w.y1 - R, g = f * .62, top = (x: number) => { if (R < .02) return w.y1; const Q = (w.w * w.w / 4 + R * R) / (2 * R), dx = x - w.x; return w.y1 - Q + Math.sqrt(Math.max(0, Q * Q - dx * dx)); };
  for (let i = 1; i < nx; i++) { const x = w.x - w.w / 2 + w.w * i / nx; b.slab(m, pl, x - g / 2, w.y0, n0, x + g / 2, w.fan ? spring : top(x), n1 - .012, 'nbB'); }
  const hi = R > .02 ? spring : w.y1; for (let j = 1; j <= ny - (R > .02 ? 0 : 1); j++) { const y = w.y0 + (hi - w.y0) * j / ny; b.slab(m, pl, w.x - w.w / 2, y - g / 2, n0, w.x + w.w / 2, y + g / 2, n1 - .012, 'naA'); }
  if (w.fan && R > .02) for (let i = 1; i < 6; i++) { const a = Math.PI * i / 6, cx = Math.cos(a), sy = Math.sin(a), q = g / 2; const p0: P2 = [w.x + cx * .05, spring + sy * .05], p1: P2 = [w.x + cx * w.w / 2, spring + sy * Math.min(R, w.w / 2)]; b.face(m, [on(pl, p0[0] + sy * q, p0[1] - cx * q, n1 - .015), on(pl, p1[0] + sy * q, p1[1] - cx * q, n1 - .015), on(pl, p1[0] - sy * q, p1[1] + cx * q, n1 - .015), on(pl, p0[0] - sy * q, p0[1] + cx * q, n1 - .015)]); }
  if (fill === 'glassdoor') { for (const s of nx > 1 ? [-1, 1] : [1]) b.tube('steel', [on(pl, w.x + s * .09, w.y0 + .75, n1 + .06), on(pl, w.x + s * .09, w.y0 + 1.45, n1 + .06)], .014, 6); b.slab(m, pl, w.x - w.w / 2, w.y0, n0, w.x + w.w / 2, w.y0 + .22, n1, 'nb'); }
}
function doorPanels(b: Builder, pl: Plane, w: Opening, d: number) {
  const m = w.leaf ?? 'door', leaves = w.w > 1.5 ? 2 : 1, lw = w.w / leaves, h = w.y1 - (w.rise ?? 0) - w.y0, rows = 3;
  for (let l = 0; l < leaves; l++) { const x0 = w.x - w.w / 2 + l * lw, a0 = x0 + .12, a1 = x0 + lw - .12; for (let r = 0; r < rows; r++) { const y0 = w.y0 + .16 + (h - .2) * r / rows, y1 = y0 + (h - .2) / rows - .12; b.sweep(m, pl, [[a0, y0], [a1, y0], [a1, y1], [a0, y1]], [[0, -d + .035], [-.03, -d + .035], [-.05, -d]], true); } if (l) b.slab(m, pl, x0 - .03, w.y0, -d, x0 + .03, w.y0 + h, -d + .05, 'nbB'); b.tube('steel', [on(pl, l ? x0 + .1 : x0 + lw - .1, w.y0 + .95, -d + .09), on(pl, l ? x0 + .1 : x0 + lw - .1, w.y0 + 1.25, -d + .09)], .015, 6); }
}
function trim(b: Builder, pl: Plane, w: Opening, seg: number, notch: boolean) {
  if (w.sill && b.visual) b.slab(w.trimMat ?? 'trim', pl, w.x - w.w / 2 - .12, w.y0 - .14, 0, w.x + w.w / 2 + .12, w.y0, .1, 'n');
  if (!w.trim) return; const c = contour(w, seg), t = w.trim, p = w.trimOut ?? .06, m = w.trimMat ?? 'trim', prof: P2[] = b.fine ? [[t, 0], [t, p], [t * .72, p * 1.25], [t * .6, p * .8], [.02, p * .8], [0, p * .55], [0, 0]] : [[t, 0], [t, p], [0, p]];
  if (notch) b.sweep(m, pl, [...c.slice(1), c[0]], prof, false, { caps: b.fine }); else b.sweep(m, pl, c, prof, true);
}
/** Repeats an opening at even spacing, centred in [a, b]. */
export const row = (n: number, a: number, b: number, o: Omit<Opening, 'x'>): Opening[] => Array.from({ length: n }, (_, i) => ({ ...o, x: a + (b - a) * (i + .5) / n }));
export const at = (xs: number[], o: Omit<Opening, 'x'>): Opening[] => xs.map(x => ({ ...o, x }));

// ───────────── roofs ─────────────
const PITCH = .235; // matches the barrel tiles drawn by the shared roof material
/** Open ends of the barrel tiles along an eave: half pipes with a dark mouth. p → q runs left to right seen from outside; `up` is the slope direction. */
export function tileEnds(b: Builder, p: V3, q: V3, up: V3, o: { mat?: string } = {}) {
  if (!b.fine) return; const L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), X: V3 = [(q[0] - p[0]) / L, (q[1] - p[1]) / L, (q[2] - p[2]) / L], n: V3 = [X[1] * up[2] - X[2] * up[1], X[2] * up[0] - X[0] * up[2], X[0] * up[1] - X[1] * up[0]];
  const u0 = p[0] * X[0] + p[2] * X[2], first = Math.ceil(u0 / PITCH - .5), N = Math.floor((u0 + L) / PITCH - .5), pt = (a: number, u: number, h: number): V3 => add(add(add(p, X, a), up, u), n, h), r = .083, S = 3, R = 1.03;
  for (let i = first; i <= N; i++) { const c = (i + .5) * PITCH - u0, rows: V3[][] = [[], []], mouth: V3[] = []; for (let k = 0; k <= S; k++) { const a = Math.PI * k / S, x = -Math.cos(a) * r, h = Math.sin(a) * r * R - .078; rows[0].push(pt(c + x, -.055, h)); rows[1].push(pt(c + x, .12, h + .004)); mouth.push(pt(c - x * .82, -.045, h * .9 - .004)); } b.grid(o.mat ?? 'clay', rows, (_, k) => { const a = Math.PI * k / S; return add(add([0, 0, 0], X, -Math.cos(a)), n, Math.sin(a)); }); b.face('dark', mouth); }
}
/** Ridge or hip covered with overlapping half tiles. */
export function ridge(b: Builder, p: V3, q: V3, r = .105, mat = 'clay') {
  if (!b.visual) return; const L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (L < .05) return; const n = b.fine ? Math.max(1, Math.round(L / .42)) : 1, path: V3[] = [], rr: number[] = []; for (let i = 0; i < n; i++) for (const [t, k] of [[0, 1.12], [.93, .92]] as const) { const s = (i + t) / n; path.push([p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s - .025, p[2] + (q[2] - p[2]) * s]); rr.push(r * k); } path.push(add(q, [0, 1, 0], -.025)); rr.push(r * .92);
  b.withSolid(() => b.tube(mat, path, t => rr[Math.round(t * (path.length - 1))], b.fine ? 6 : 4, { caps: b.fine }), false);
}
export interface RoofOptions { /** Footprint of the walls. */ x0: number; x1: number; z0: number; z1: number; /** Height where the roof plane meets the wall face. */ y: number; slope: number; /** Direction of the ridge. */ axis: 'x' | 'z'; /** Eave and gable overhang. */ over?: number; rake?: number; /** Hipped ends: a = low end of the axis, b = high end. */ hip?: string; mat?: string; soffit?: string; rafters?: number; thick?: number; /** Flat top at this height above y. */ cut?: number; /** Material of that flat top. */ flat?: string; fascia?: string; ends?: boolean; gutter?: boolean }
/** Pitched roof over a rectangle. Returns the ridge height. */
export function roof(b: Builder, o: RoofOptions): number {
  const over = o.over ?? .7, rake = o.rake ?? .45, hip = o.hip ?? '', mat = o.mat ?? 'tile', th = o.thick ?? .16, X = o.axis === 'x', s0 = X ? o.x0 : o.z0, s1 = X ? o.x1 : o.z1, t0 = X ? o.z0 : o.x0, t1 = X ? o.z1 : o.x1, mid = (t0 + t1) / 2, half = (t1 - t0) / 2 + over, ye = o.y - over * o.slope, rise = Math.min(half * o.slope, o.cut !== undefined ? o.cut + over * o.slope : 1e9), run = rise / o.slope, flat = half - run > .05, yr = ye + rise, ha = hip.includes('a'), hb = hip.includes('b');
  const e0 = ha ? s0 - over : s0 - rake, e1 = hb ? s1 + over : s1 + rake, r0 = ha ? e0 + run : e0, r1 = hb ? e1 - run : e1, P = (s: number, y: number, t: number): V3 => X ? [s, y, t] : [t, y, s], up = (dir: V3): V3 => { const l = Math.hypot(...dir); return [dir[0] / l, dir[1] / l, dir[2] / l]; };
  const put = (m: string, pts: V3[], want: 1 | -1) => { const a = pts[0], c = pts[1], d = pts[2], ny = (c[2] - a[2]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[2] - a[2]); b.withSolid(() => b.face(m, (ny > 0 ? 1 : -1) === want ? pts : [...pts].reverse()), want > 0); };
  for (const g of [-1, 1]) { const te = mid + g * half, tr = mid + g * (half - run); put(mat, [P(e0, ye, te), P(e1, ye, te), P(r1, yr, tr), P(r0, yr, tr)], 1); if (flat && g > 0) put(o.flat ?? 'roofflat', [P(r0, yr, mid - half + run), P(r1, yr, mid - half + run), P(r1, yr, mid + half - run), P(r0, yr, mid + half - run)], 1); if (b.visual) { put(o.soffit ?? 'soffit', [P(e0, ye - th, te), P(e1, ye - th, te), P(r1, yr - th, tr), P(r0, yr - th, tr)], -1); }
    if (b.visual) { const A = P(e0, ye - th, te), B = P(e1, ye - th, te), f = [A, B, add(B, [0, th - .015, 0]), add(A, [0, th - .015, 0])]; const outward = X ? g : g; const n = X ? (B[0] - A[0]) * 1 : -(B[2] - A[2]); b.face(o.fascia ?? 'fascia', (n > 0) === (outward > 0) ? f : [f[1], f[0], f[3], f[2]]); }
    const dir = up(P(0, rise, -g * run)); const L = P(e0, ye, te), R = P(e1, ye, te), lr = X === (g > 0); tileEnds(b, lr ? L : R, lr ? R : L, dir);
    if (o.gutter && b.fine) b.tube('gutter', [P(e0, ye - .1, te + g * .07), P(e1, ye - .1, te + g * .07)], .065, 8, { caps: true });
    if (b.fine && (o.rafters ?? .62) > 0) { const st = o.rafters ?? .62, n = Math.floor((s1 - s0) / st), w = .045; for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n, inn = mid + g * (half - over - .02), out = mid + g * (half - .07), yi = ye + (over + .02) * o.slope - th, yo = ye + .07 * o.slope - th, q = (y: number, t: number, k: number) => P(s + k * w, y, t); const h = .15; for (const k of [-1, 1]) { const f = [q(yi, inn, k), q(yo, out, k), q(yo - h * .75, out, k), q(yi - h, inn, k)]; b.face('soffit', (k > 0) === (X ? g > 0 : g < 0) ? f : [...f].reverse()); } put('soffit', [q(yi - h, inn, -1), q(yi - h, inn, 1), q(yo - h * .75, out, 1), q(yo - h * .75, out, -1)], -1); const e = [q(yo - h * .75, out, -1), q(yo - h * .75, out, 1), q(yo, out, 1), q(yo, out, -1)]; b.face('soffit', (X ? g > 0 : g < 0) ? e : [...e].reverse()); } } }
  for (const [is, e, r, g] of [[ha, e0, r0, -1], [hb, e1, r1, 1]] as const) if (is) {
    put(mat, flat ? [P(e, ye, mid - half), P(e, ye, mid + half), P(r, yr, mid + half - run), P(r, yr, mid - half + run)] : [P(e, ye, mid - half), P(e, ye, mid + half), P(r, yr, mid)], 1);
    if (b.visual) { put(o.soffit ?? 'soffit', flat ? [P(e, ye - th, mid - half), P(e, ye - th, mid + half), P(r, yr - th, mid + half - run), P(r, yr - th, mid - half + run)] : [P(e, ye - th, mid - half), P(e, ye - th, mid + half), P(r, yr - th, mid)], -1); const A = P(e, ye - th, mid - half), B = P(e, ye - th, mid + half), f = [A, B, add(B, [0, th - .015, 0]), add(A, [0, th - .015, 0])]; b.face(o.fascia ?? 'fascia', X === (g < 0) ? f : [f[1], f[0], f[3], f[2]]); }
    const L = P(e, ye, mid - half), R = P(e, ye, mid + half), lr = X === (g < 0); tileEnds(b, lr ? L : R, lr ? R : L, up(P(-g * run, rise, 0)));
    for (const k of [-1, 1]) ridge(b, P(e, ye + .03, mid + k * half), P(r, yr + .03, mid + k * (half - run)));
  } else if (b.visual) { // gable end: barge board and end tiles
    for (const k of [-1, 1]) { const te = mid + k * half, tr = mid + k * (half - run), A = P(e, ye - th - .06, te), B = P(e, yr - th - .06, tr), C = P(e, yr - .01, tr), D = P(e, ye - .01, te), f = [A, B, C, D]; const flip = (X ? g > 0 : g < 0) === (k > 0); b.face('fascia', flip ? f : [...f].reverse()); b.face('fascia', (flip ? [...f].reverse() : f).map(p => X ? [p[0] - g * .05, p[1], p[2]] as V3 : [p[0], p[1], p[2] - g * .05] as V3)); if (b.fine) ridge(b, add(D, P(-g * .09, .035, 0)), add(C, P(-g * .09, .035, 0)), .085); } }
  if (!flat) ridge(b, P(r0, yr + .04, mid), P(r1, yr + .04, mid), .12); return yr;
}
/** Single slope between a low line (p → q, left to right seen from below the eave) and a high line. */
export function lean(b: Builder, p: V3, q: V3, p1: V3, q1: V3, o: { mat?: string; thick?: number; soffit?: string } = {}) {
  b.face(o.mat ?? 'tile', [p, q, q1, p1]); if (!b.visual) return; const t = o.thick ?? .14, d = (v: V3): V3 => [v[0], v[1] - t, v[2]]; b.face(o.soffit ?? 'soffit', [d(p1), d(q1), d(q), d(p)]); b.face('fascia', [d(p), d(q), add(q, [0, 1, 0], -.015), add(p, [0, 1, 0], -.015)]); b.face('fascia', [d(p1), d(p), p, p1]); b.face('fascia', [d(q), d(q1), q1, q]);
  const u: V3 = [p1[0] - p[0], p1[1] - p[1], p1[2] - p[2]], X: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], lx = Math.hypot(...X), k = (u[0] * X[0] + u[1] * X[1] + u[2] * X[2]) / lx / lx, v = add(u, X, -k), l = Math.hypot(...v); tileEnds(b, p, q, [v[0] / l, v[1] / l, v[2] / l]);
}
/** Flat roof behind a parapet, coping included. Ring in x, z. */
export function flatRoof(b: Builder, wallMat: string, ring: P2[], y: number, h = .6, t = .3, coping = 'trim') {
  b.floor('roofflat', y, ring); if (h <= 0) return; let s = 0; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; s += p[0] * q[1] - q[0] * p[1]; }); const r = s > 0 ? ring : [...ring].reverse(); b.band(wallMat, r, y, [[-t, h], [-t, 0]].map(q => q as P2)); b.band(coping, r, y, [[.05, h - .02], [.05, h + .1], [-t - .04, h + .1], [-t - .04, h - .02]]);
}

// ───────────── mouldings ─────────────
/** Classical cornice from bottom to top, projecting `p`, `h` high. */
export const cornice = (p: number, h: number): P2[] => [[0, 0], [p * .12, 0], [p * .12, h * .16], [p * .3, h * .3], [p * .34, h * .36], [p * .82, h * .42], [p * .82, h * .66], [p * .9, h * .7], [p, h * .92], [p, h], [0, h]];
export const string = (p: number, h: number): P2[] => [[0, 0], [p * .5, h * .12], [p, h * .4], [p, h * .8], [p * .6, h], [0, h + p * .3]];
/** Row of small blocks under a cornice on a wall plane. */
export function dentils(b: Builder, mat: string, pl: Plane, a0: number, a1: number, y: number, h: number, w: number, out: number, gap = w * .8) { if (!b.fine) return; const n = Math.floor((a1 - a0) / (w + gap)), st = (a1 - a0) / n; for (let i = 0; i < n; i++) b.slab(mat, pl, a0 + st * i + (st - w) / 2, y, 0, a0 + st * i + (st + w) / 2, y + h, out, 'nB'); }

// ───────────── columns and rails ─────────────
/** Column with base and capital. `order` picks the capital. */
export function column(b: Builder, mat: string, x: number, z: number, y0: number, y1: number, r: number, order: 'ionic' | 'tuscan' = 'tuscan', yaw = 0, flutes = 0) {
  const H = y1 - y0, ch = order === 'ionic' ? r * 1.05 : r * 1.0, bh = r * .95, s = b.fine ? 28 : 10; b.at(x, y0, z, yaw, () => {
    b.box(mat, -r * 1.42, 0, -r * 1.42, r * 1.42, bh * .32, r * 1.42, 'y'); const P: P2[] = [[r * 1.36, bh * .32], [r * 1.42, bh * .42], [r * 1.36, bh * .54], [r * 1.14, bh * .6], [r * 1.12, bh * .68], [r * 1.22, bh * .8], [r * 1.14, bh * .92], [r * 1.0, bh]]; b.lathe(mat, 0, 0, P, s, { sharp: .9 });
    const S: P2[] = []; const N = b.fine ? 8 : 2; for (let i = 0; i <= N; i++) { const t = i / N; S.push([r * (1 - .15 * Math.pow(t, 1.8)), bh + (H - bh - ch) * t]); }
    if (flutes && b.fine) { const rows = S.map(([q, y]) => { const c: V3[] = [], M = flutes * 4; for (let i = 0; i <= M; i++) { const a = -i / M * TAU, f = i % 4, k = f === 0 ? 1 : f === 2 ? .925 : .945; c.push([Math.cos(a) * q * k, y, Math.sin(a) * q * k]); } return c; }); b.grid(mat, rows); } else b.lathe(mat, 0, 0, S, s);
    const y = H - ch, q = r * .85; if (order === 'tuscan') { b.lathe(mat, 0, 0, [[q, y], [q * 1.1, y + ch * .12], [q, y + ch * .24], [q, y + ch * .45], [q * 1.3, y + ch * .68], [q * 1.36, y + ch * .72]], s, { sharp: .9 }); b.box(mat, -q * 1.45, H - ch * .28, -q * 1.45, q * 1.45, H, q * 1.45); }
    else { b.lathe(mat, 0, 0, [[q, y], [q * 1.08, y + ch * .1], [q * 1.02, y + ch * .2], [q * 1.22, y + ch * .5]], s, { sharp: .9 }); b.box(mat, -q * 1.4, H - ch * .18, -q * 1.4, q * 1.4, H, q * 1.4); // volutes front and back, joined by the bolster
      for (const sx of [-1, 1]) { const vx = sx * q * 1.22, vy = y + ch * .42, vr = ch * .36; b.at(vx, vy, 0, 0, () => { const P: V3[] = [[0, 0, -q * 1.12], [0, 0, 0], [0, 0, q * 1.12]]; b.tube(mat, P, t => vr * (1 - .28 * Math.sin(t * Math.PI)), b.fine ? 18 : 6, { caps: true }); if (b.fine) for (const f of [-1, 1]) { const sp: V3[] = []; for (let i = 0; i <= 30; i++) { const a = i / 30 * TAU * 2.1, rr = vr * (.95 - .8 * i / 30); sp.push([sx * f * Math.cos(a) * rr * f, Math.sin(a) * rr, f * q * 1.13]); } b.tube(mat, sp, .022 + vr * .05, 5); } }); }
      b.box(mat, -q * 1.22, y + ch * .52, -q * 1.1, q * 1.22, H - ch * .18, q * 1.1); }
  });
}
/** Turned baluster profile, unit height. */
const BAL: P2[] = [[.17, 0], [.17, .1], [.1, .13], [.09, .2], [.17, .34], [.2, .44], [.15, .58], [.08, .72], [.07, .84], [.14, .9], [.14, 1]];
export function balustrade(b: Builder, mat: string, p: P2, q: P2, y: number, h = .95, o: { step?: number; posts?: boolean; r?: number } = {}) {
  const pl = wallPlane(p, q), L = pl.len; if (b.solid) b.withSolid(() => { const c = (a: number, n: number, k: number) => on(pl, a, y + k * h, n); b.block([c(0, -.12, 0), c(L, -.12, 0), c(L, .12, 0), c(0, .12, 0), c(0, -.12, 1), c(L, -.12, 1), c(L, .12, 1), c(0, .12, 1)], [0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7, 4, 5, 6, 4, 6, 7]); }); if (!b.visual) return; b.withSolid(() => { b.slab(mat, pl, 0, y, -.13, L, y + .12, .13); b.slab(mat, pl, 0, y + h - .13, -.15, L, y + h, .15); }, false); b.withSolid(() => { if (!b.visual) return; const st = o.step ?? .3, n = Math.max(1, Math.floor(L / st)); for (let i = 0; i < n; i++) { const c = on(pl, L * (i + .5) / n, 0); if (b.fine) b.lathe(mat, c[0], c[2], BAL.map(([r, t]) => [r * (o.r ?? .52), y + .12 + t * (h - .25)] as P2), 8, { sharp: 1.2 }); else if (i % 2 === 0) b.slab(mat, pl, L * (i + .5) / n - .1, y + .1, -.05, L * (i + .5) / n + .1, y + h - .1, .05, 'bB'); } }, false);
}
/** Metal railing with posts, a top rail and thin balusters or cables. */
export function railing(b: Builder, p: V3, q: V3, h = 1.07, o: { mat?: string; bars?: number; rails?: number; post?: number } = {}) {
  if (!b.visual) return; const m = o.mat ?? 'metal', L = Math.hypot(q[0] - p[0], q[2] - p[2]), n = Math.max(1, Math.round(L / (o.post ?? 1.8))), mix = (t: number, y: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + y, p[2] + (q[2] - p[2]) * t]; b.withSolid(() => {
    b.tube(m, [mix(0, h), mix(1, h)], .024, b.fine ? 8 : 4, { caps: true }); if (!b.fine) { b.tube(m, [mix(0, h * .5), mix(1, h * .5)], .02, 4); return; } for (let i = 0; i <= n; i++) b.tube(m, [mix(i / n, 0), mix(i / n, h)], .02, 6); const R = o.rails ?? 0; for (let i = 1; i <= R; i++) b.tube(m, [mix(0, h * i / (R + 1)), mix(1, h * i / (R + 1))], .008, 4); if (o.bars) { b.tube(m, [mix(0, .1), mix(1, .1)], .014, 5); const k = Math.floor(L / o.bars); for (let i = 1; i < k; i++) b.tube(m, [mix(i / k, .1), mix(i / k, h)], .008, 4); } }, false);
}
/** Straight flight going up from p along `dir` (x, z unit). Width runs to the right of the climb. Solid as a ramp, so feet and wheels move smoothly. */
export function steps(b: Builder, mat: string, x: number, z: number, y0: number, y1: number, yaw: number, width: number, tread = .32, o: { cheeks?: number; nose?: string; foot?: number } = {}) {
  const n = Math.max(1, Math.round((y1 - y0) / .155)), r = (y1 - y0) / n, L = n * tread, base = -(o.foot ?? .5); b.at(x, y0, z, yaw, () => {
    b.withSolid(() => { for (let i = 0; i < n; i++) { const a = i * tread, y = (i + 1) * r; b.face(mat, [[a, y - r - (i ? 0 : -base), 0], [a, y - r - (i ? 0 : -base), width], [a, y, width], [a, y, 0]]); b.face(mat, [[a, y, 0], [a, y, width], [a + tread, y, width], [a + tread, y, 0]]); if (b.fine && o.nose) b.box(o.nose, a - .012, y - .045, 0, a + .05, y + .004, width, 'y'); }
      if (!o.cheeks) for (const w of [0, width]) { const s: P2[] = [[0, base]]; for (let i = 0; i < n; i++) s.push([i * tread, i * r], [i * tread, (i + 1) * r]); s.push([L, n * r], [L, base]); const pl = plane([0, 0, w], [1, 0, 0], [0, 1, 0]); b.shape(mat, pl, s, [], 0, w === 0); } }, false);
    if (b.solid) { b.block([[-.15, 0, 0], [-.15, 0, width], [L, y1 - y0, width], [L, y1 - y0, 0]], [0, 1, 2, 0, 2, 3]); } if (o.cheeks) for (const w of [-o.cheeks, width]) b.box(mat, -.3, base, w, L, y1 - y0 + .1, w + o.cheeks, 'y');
  }); return L;
}
