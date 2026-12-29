/** Roof forms: hips, gables and truncated hips from the straight skeleton, flat roofs with parapets, single slopes. */
import earcut from 'earcut';
import { FRONT, BACK, LEFT, RIGHT, TOP, BOTTOM, Wall, type MeshBuilder, type SolidBuilder } from './mesh';
import { inRings, offsetRings, ringsArea, type Ring } from './poly';
import { skeleton, skeletonError, type Skeleton } from './skeleton';
import { share, type Site } from './site';
import type { Style } from './styles';
import { S } from './types';

export interface RoofPlan {
  kind: 'pitched' | 'flat' | 'skillion'; /** Where walls end (underside of eaves, or parapet top). */ wallTop: number; /** Lowest edge of the roof surface. */ y0: number; slope: number; /** Eave outline (plan rings, same corners as the footprint). */ outer: Ring[]; /** Overhang per edge. */ over: number[][]; gable: boolean[][];
  sk: Skeleton | null; /** Flat roofs: inner parapet line and deck height. */ inner: Ring[] | null; deck: number; /** Skillion: height = ax + by + c in plan space. */ plane: [number, number, number] | null; /** Highest point. */ top: number;
}
export const FASCIA = .2;

export function planRoof(site: Site, st: Style): RoofPlan {
  const { rings, sides, top, b } = site, R = st.roof, none = rings.map(r => new Array(r.length / 2).fill(0) as number[]), noGable = rings.map(r => new Array(r.length / 2).fill(false) as boolean[]);
  const flat = (): RoofPlan => {
    const deck0 = R.parapet || 0, par = Math.min(deck0, b.h * .25), inner = par > .15 ? offsetRings(rings, () => -.28) : null; let outer = rings, over = none; const eave = par > .15 ? 0 : Math.min(R.eave, 1);
    if (eave > 0) { const o = overhang(site, eave, noGable); outer = o.outer; over = o.over; }
    return { kind: 'flat', wallTop: inner ? top : outer === rings ? top : top - FASCIA, y0: top, slope: 0, outer, over, gable: noGable, sk: null, inner, deck: inner ? top - par : top, plane: null, top };
  };
  if (R.kind === 'flat') return flat();
  if (R.kind === 'skillion') {
    // fall away from the front; keep at least 2 m of wall on the low side
    const f = site.front, dx = f.dz, dy = f.dx, d = rings[0].reduce((a, _, i, r) => (i % 2 ? a : [Math.min(a[0], r[i] * dx + r[i + 1] * dy), Math.max(a[1], r[i] * dx + r[i + 1] * dy)]), [1e9, -1e9]), span = d[1] - d[0], rise = Math.min(span * R.slope, b.h * .3), k = rise / (span || 1);
    return { kind: 'skillion', wallTop: top - rise, y0: top - rise, slope: k, outer: rings, over: none, gable: noGable, sk: null, inner: null, deck: top, plane: [-dx * k, -dy * k, top + d[0] * k], top };
  }
  const gable = R.kind === 'gable' ? pickGables(site) : noGable, { outer, over } = overhang(site, R.eave, gable); let gb = gable, sk = skeleton(outer, (k, i) => (gb[k][i] ? 0 : 1));
  if (!sk || skeletonError(sk, outer) > .004) { gb = noGable; sk = skeleton(outer, () => 1); } if (!sk || skeletonError(sk, outer) > .004) return flat();
  // measured height is the ridge; the eave follows from it, but storeys must still fit under the eave
  const most = Math.max(.45, Math.min(b.h - 2.75, b.h * (b.use === 'house' || b.use === 'church' ? .5 : .4))); let slope = R.slope; if (sk.top * slope > most) { slope = Math.max(st.form === 'house' || st.form === 'shed' ? .17 : R.slope * .72, most / sk.top); if (slope * sk.top > most + 1e-6) { const cut = skeleton(outer, (k, i) => (gb[k][i] ? 0 : 1), most / slope); if (cut && skeletonError(cut, outer) < .004) sk = cut; else slope = most / sk.top; } }
  if (sk.top * slope < .3) return flat(); const y0 = top - sk.top * slope; return { kind: 'pitched', wallTop: y0 - FASCIA, y0, slope, outer, over, gable: gb, sk, inner: null, deck: top, plane: null, top };
}

/** Eave outline: no overhang over party walls or on gable ends, smaller where a full one would fold. */
function overhang(site: Site, eave: number, gable: boolean[][]): { outer: Ring[]; over: number[][] } {
  for (const f of [1, .5, .2]) {
    const over = site.sides.map((l, k) => l.map((s, i) => (gable[k][i] || share(s.blocked) > s.len * .2 ? 0 : k ? Math.min(eave, .6) * f : eave * f)));
    // corners that are almost straight cannot join two different overhangs
    for (let pass = 0; pass < 8; pass++) { let again = false; site.sides.forEach((l, k) => l.forEach((s, i) => { const j = (i + 1) % l.length; if (Math.abs(s.turn1) < .5 && Math.abs(over[k][i] - over[k][j]) > 1e-6) { over[k][i] = over[k][j] = Math.min(over[k][i], over[k][j]); again = true; } })); if (!again) break; }
    if (over.every(o => o.every(v => v === 0))) break; const outer = offsetRings(site.rings, (k, i) => over[k][i]); if (outer) return { outer, over };
  }
  return { outer: site.rings, over: site.sides.map(l => l.map(() => 0)) };
}

/** Wing ends: short edges between two outward corners whose neighbours run back roughly parallel. */
function pickGables(site: Site): boolean[][] {
  return site.sides.map((l, k) => {
    const g = l.map(() => false); if (k) return g; const n = l.length;
    const order = l.map((_, i) => i).sort((a, b) => l[a].len - l[b].len);
    for (const i of order) { const s = l[i], p = l[(i + n - 1) % n], q = l[(i + 1) % n]; if (s.turn0 < .85 || s.turn1 < .85 || s.len < 2 || s.len > 16 || g[(i + n - 1) % n] || g[(i + 1) % n]) continue; if (Math.min(p.len, q.len) < s.len * .35 && Math.max(p.len, q.len) < s.len * .8) continue; if (n === 4 && s.len > Math.max(p.len, q.len) + .05) continue; g[i] = true; }
    return g;
  });
}

const flatten = (rs: Ring[]) => { const v: number[] = [], holes: number[] = []; rs.forEach((r, i) => { if (i) holes.push(v.length / 2); for (const q of r) v.push(q); }); return { v, holes }; };
/** Triangulates a plan polygon and lifts it with `y(x, planY)`. */
function sheet(m: MeshBuilder | null, solid: SolidBuilder | null, slot: number, rs: Ring[], y: (x: number, py: number) => number, up: 1 | -1) { const { v, holes } = flatten(rs), t = earcut(v, holes), p: number[] = [], uv: number[] = []; for (let i = 0; i < v.length; i += 2) { p.push(v[i], y(v[i], v[i + 1]), -v[i + 1]); uv.push(v[i], -v[i + 1]); } m?.poly(slot, p, uv, t, 0, up, 0); solid?.tri(p, t); }

/** Roof surfaces. `detail` adds rake boards, gutters and rafters; `bare` leaves out the eaves as well. */
export function buildRoof(m: MeshBuilder | null, solid: SolidBuilder | null, site: Site, st: Style, rp: RoofPlan, detail: boolean, bare = false) {
  const R = st.roof; if (m) { m.tint[R.slot] = R.tint; m.tint[S.trim] = st.trimTint; m.tint[S.metal] = st.metalTint; m.tint[S.roofing] = R.slot === S.roofing ? R.tint : [176, 172, 163]; }
  if (rp.kind === 'pitched') pitched(m, solid, site, st, rp, detail, bare);
  else if (rp.kind === 'skillion') { const [a, b, c] = rp.plane!; sheet(m, solid, R.slot, site.rings, (x, y) => a * x + b * y + c, 1); if (m) for (const l of site.sides) for (const s of l) { const w = wallOf(m, s), y0 = a * s.x - b * s.z + c, x1 = s.x + s.dx * s.len, z1 = s.z + s.dz * s.len, y1 = a * x1 - b * z1 + c; w.quad(st.wall, [0, rp.wallTop, 0], [s.len, rp.wallTop, 0], [s.len, y1, 0], [0, y0, 0], [0, 0, 1]); } }
  else {
    const rs = rp.inner ?? rp.outer; sheet(m, solid, S.roofing, rs, () => rp.deck, 1); if (!m) return;
    if (rp.inner) site.sides.forEach((l, k) => l.forEach((s, i) => { // parapet: coping and inner face
      const o = site.rings[k], q = rp.inner![k], n = l.length, j = (i + 1) % n; m.quad(S.trim, o[i * 2], rp.wallTop, -o[i * 2 + 1], o[j * 2], rp.wallTop, -o[j * 2 + 1], q[j * 2], rp.wallTop, -q[j * 2 + 1], q[i * 2], rp.wallTop, -q[i * 2 + 1], 0, 1, 0, 0, 0, s.len, 0, s.len, .28, 0, .28);
      m.quad(st.wall, q[i * 2], rp.deck, -q[i * 2 + 1], q[j * 2], rp.deck, -q[j * 2 + 1], q[j * 2], rp.wallTop, -q[j * 2 + 1], q[i * 2], rp.wallTop, -q[i * 2 + 1], s.dz, 0, -s.dx, 0, rp.deck, s.len, rp.deck, s.len, rp.wallTop, 0, rp.wallTop);
    })); else if (rp.outer !== site.rings) eaves(m, site, st, rp, detail);
  }
}

/** Fascia and soffit between the wall line and the eave line. The underside is what casts the shadow of the eave; from the mid distance it only matters where eaves are deep. */
function eaves(m: MeshBuilder, site: Site, st: Style, rp: RoofPlan, detail: boolean) {
  site.sides.forEach((l, k) => l.forEach((s, i) => {
    const n = l.length, j = (i + 1) % n, o = rp.outer[k], r = site.rings[k], y0 = rp.wallTop, y1 = rp.y0, ax = o[i * 2], az = -o[i * 2 + 1], bx = o[j * 2], bz = -o[j * 2 + 1], L = Math.hypot(bx - ax, bz - az);
    m.quad(rp.over[k][i] ? S.trim : st.wall, ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az, -s.dz, 0, s.dx, 0, y0, L, y0, L, y1, 0, y1);
    if (detail || m.cast || rp.over[k][i] > .7 || rp.kind === 'flat') m.quad(S.trim, r[i * 2], y0, -r[i * 2 + 1], r[j * 2], y0, -r[j * 2 + 1], bx, y0, bz, ax, y0, az, 0, -1, 0, 0, 0, s.len, 0, s.len, rp.over[k][i], 0, rp.over[k][i]);
    if (!detail || !rp.over[k][i] || rp.kind === 'flat') return; if (st.roof.slot === S.tile) { m.id[0] = 1; const e = .045, nx = -(bz - az) / (L || 1), nz = (bx - ax) / (L || 1); m.shell = false; m.quad(S.tile, ax + nx * e, y1 - .012, az + nz * e, bx + nx * e, y1 - .012, bz + nz * e, bx + nx * e, y1 + .083, bz + nz * e, ax + nx * e, y1 + .083, az + nz * e, nx, 0, nz, 0, 0, L, 0, L, .095, 0, .095); m.shell = true; m.id[0] = 0; } const w = new Wall(m, ax, az, (bx - ax) / (L || 1), (bz - az) / (L || 1)); m.shell = false;
    if (st.gutters && L > 1) w.box(S.metal, .02, L - .02, y1 - .13, y1 - .01, 0, .12, FRONT | BOTTOM | TOP | LEFT | RIGHT);
    if (st.roof.rafters && rp.over[k][i] > .35 && L > 1.5) { const c = Math.min(60, Math.max(1, Math.floor(L / (st.form === 'house' ? 1.15 : .95)))), d = rp.over[k][i]; for (let q = 0; q < c; q++) { const a = (L * (q + .5)) / c; w.box(S.trim, a - .05, a + .05, y0 - .13, y0 + .001, -d + .02, -.06, FRONT | LEFT | RIGHT | BOTTOM); } }
    m.shell = true;
  }));
}

function pitched(m: MeshBuilder | null, solid: SolidBuilder | null, site: Site, st: Style, rp: RoofPlan, detail: boolean, bare: boolean) {
  const sk = rp.sk!, R = st.roof;
  for (const f of sk.facets) {
    const o = rp.outer[f.ring], n = o.length / 2, i = f.edge, j = (i + 1) % n, ax = o[i * 2], ay = o[i * 2 + 1], L = Math.hypot(o[j * 2] - ax, o[j * 2 + 1] - ay) || 1, ux = (o[j * 2] - ax) / L, uy = (o[j * 2 + 1] - ay) / L, c = f.pts.length / 3, p: number[] = [], uv: number[] = [], flatPts: number[] = [], len = Math.hypot(1, rp.slope);
    for (let q = 0; q < c; q++) { const x = f.pts[q * 3], y = f.pts[q * 3 + 1], t = f.pts[q * 3 + 2], u = (x - ax) * ux + (y - ay) * uy; p.push(x, rp.y0 + t * rp.slope, -y); uv.push(u, f.vertical ? rp.y0 + t * rp.slope : t * len); flatPts.push(u, f.vertical ? t * rp.slope : t); }
    const tris = c === 3 ? [0, 1, 2] : earcut(flatPts); if (!tris.length) continue; solid?.tri(p, tris); if (!m) continue; m.poly(f.vertical ? st.wall : R.slot, p, uv, tris, f.vertical ? uy : 0, f.vertical ? 0 : 1, f.vertical ? ux : 0);
    if (f.vertical && detail) rake(m, st, rp, ax, -ay, ux, -uy, flatPts, L);
  }
  for (const c of sk.caps) sheet(m, solid, st.form === 'block' ? S.roofing : R.slot, c, () => rp.top, 1);
  if (!m || bare) return; eaves(m, site, st, rp, detail); if (detail) ridges(m, st, rp);
}

/** Overhanging verge with a barge board along the slopes of a gable. */
function rake(m: MeshBuilder, st: Style, rp: RoofPlan, x: number, z: number, dx: number, dz: number, pts: number[], L: number) {
  const w = new Wall(m, x, z, dx, dz), d = Math.min(.4, st.roof.eave * .7) || .15, n = pts.length / 2, e = st.roof.eave; m.shell = false;
  for (let i = 1; i < n; i++) { const j = (i + 1) % n, s0 = pts[i * 2], h0 = pts[i * 2 + 1], s1 = pts[j * 2], h1 = pts[j * 2 + 1]; if (Math.abs(s1 - s0) < .05) continue; const y0 = rp.y0 + h0 + .02, y1 = rp.y0 + h1 + .02, t = .16;
    w.quad(st.roof.slot, [s0, y0, 0], [s1, y1, 0], [s1, y1, d], [s0, y0, d], [0, 1, 0]); w.quad(S.trim, [s0, y0 - t, d], [s1, y1 - t, d], [s1, y1, d], [s0, y0, d], [0, 0, 1]); w.quad(S.trim, [s0, y0 - t, 0], [s1, y1 - t, 0], [s1, y1 - t, d], [s0, y0 - t, d], [0, -1, 0]); }
  if (e > 0) { w.box(S.trim, -.01, .02, rp.y0 - .16, rp.y0 + .02, 0, d, LEFT | BOTTOM | FRONT); w.box(S.trim, L - .02, L + .01, rp.y0 - .16, rp.y0 + .02, 0, d, RIGHT | BOTTOM | FRONT); }
  // attic vent
  let hi = 0, at = L / 2; for (let i = 0; i < n; i++) if (pts[i * 2 + 1] > hi) { hi = pts[i * 2 + 1]; at = pts[i * 2]; } if (hi > 1.3) { const v = Math.min(.35, hi * .16); w.box(S.trim, at - v, at + v, rp.y0 + hi * .45, rp.y0 + hi * .45 + v * 2, 0, .04, FRONT | TOP | LEFT | RIGHT | BOTTOM); } m.shell = true;
}

/** Ridge and hip caps: low two-sided strips over the lines where planes meet. */
function ridges(m: MeshBuilder, st: Style, rp: RoofPlan) {
  if (st.roof.slot !== S.tile) return; m.id[0] = 2; const seen = new Set<string>(), key = (a: number[]) => a.map(v => Math.round(v * 50)).join(); m.shell = false;
  for (const f of rp.sk!.facets) { if (f.vertical) continue; const p = f.pts, n = p.length / 3; for (let i = 1; i < n; i++) { const j = (i + 1) % n, a = p.slice(i * 3, i * 3 + 3), b = p.slice(j * 3, j * 3 + 3), l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .4 || (a[2] < 1e-6 && b[2] < 1e-6)) continue; const ka = key(a), kb = key(b), k = ka < kb ? ka + kb : kb + ka; if (seen.has(k)) continue; seen.add(k);
    if (f.pts.length && isValley(rp, a, b)) continue; const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, ya = rp.y0 + a[2] * rp.slope, yb = rp.y0 + b[2] * rp.slope, r = .15, h = .09; const at = (q: number[], y: number, o: number, up: number) => [q[0] - uy * o, y + up, -(q[1] + ux * o)];
    for (const sgn of [1, -1]) { const A = at(a, ya, 0, h), B = at(b, yb, 0, h), C = at(b, yb, r * sgn, -.05), D = at(a, ya, r * sgn, -.05); m.quad(st.roof.slot, A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2], D[0], D[1], D[2], -uy * sgn, .6, -ux * sgn, 0, 0, l, 0, l, r, 0, r); } } }
  m.id[0] = 0; m.shell = true;
}
/** Valleys start at inward corners of the eave line. */
function isValley(rp: RoofPlan, a: number[], b: number[]) { const low = a[2] < b[2] ? a : b; if (low[2] > 1e-6) return false; for (const r of rp.outer) { const n = r.length / 2; for (let i = 0; i < n; i++) if (Math.abs(r[i * 2] - low[0]) < .02 && Math.abs(r[i * 2 + 1] - low[1]) < .02) { const p = (i + n - 1) % n, q = (i + 1) % n; return (r[i * 2] - r[p * 2]) * (r[q * 2 + 1] - r[i * 2 + 1]) - (r[i * 2 + 1] - r[p * 2 + 1]) * (r[q * 2] - r[i * 2]) < 0; } } return false; }
export const wallOf = (m: MeshBuilder, s: { x: number; z: number; dx: number; dz: number }) => new Wall(m, s.x, s.z, s.dx, s.dz);

/** A random spot on the flat part of a roof at least `clear` metres from its edge. */
export function deckSpot(rs: Ring[], rnd: () => number, box: [number, number, number, number], clear: number, dist: (rs: Ring[], x: number, y: number) => number): [number, number] | null { for (let i = 0; i < 10; i++) { const x = box[0] + rnd() * (box[2] - box[0]), y = -(box[1] + rnd() * (box[3] - box[1])); if (inRings(rs, x, y) && dist(rs, x, y) > clear) return [x, y]; } return null; }
export const roofArea = (rp: RoofPlan) => ringsArea(rp.outer);
