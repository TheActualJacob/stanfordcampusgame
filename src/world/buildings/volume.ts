/**
 * Volumes: small boxes with their own walls, windows and roof that stand on, in or in front of the main body. Pavilions, stair towers, entrance bays,
 * arcades, dormers, bay windows, chimneys, penthouses are all this. Planned once in massing.ts and drawn at every level from the same numbers.
 */
import { ALL, BACK, BOTTOM, FRONT, LEFT, RIGHT, shade, TOP, Wall, type MeshBuilder, type RGB, type SolidBuilder } from './mesh';
import { arcPoints, drawOpening, hood, SHOP_DOOR, wallPanels } from './openings';
import { cellsOf, emptySide, sideNo, type Opening, type SidePlan } from './facade';
import type { Side } from './site';
import type { Style } from './styles';
import { S } from './types';

/** `front`: ridge runs away from the wall, gable end outwards. `side`: ridge runs along it. `shed`: falls away from it. */
export interface VolRoof { kind: 'hip' | 'front' | 'side' | 'shed' | 'flat' | 'none'; slope: number; eave: number; slot: number; tint: RGB; /** Flat roofs: height of the parapet. */ parapet?: number; /** Rafter tails. */ rich?: boolean; /** Runs this much further back than the walls, into the main roof. */ back?: number; /** Flat roofs: open rail of stone balusters instead of a parapet. */ balusters?: boolean }
/** Ground storey you can walk into: arches or posts in the outer walls, floor and ceiling. */
export interface Hollow { y0: number; y1: number; t: number; posts: boolean; /** Rounds or squares. */ round: boolean; /** Post positions along the front. */ at: number[]; post: number }
export interface Vol {
  what: string; /** Coarsest level that shows it: 0 near, 1 mid, 2 far. */ lod: 0 | 1 | 2; /** Wall frame: s along, d outwards. */ x: number; z: number; dx: number; dz: number;
  s0: number; s1: number; d0: number; d1: number; /** Bottom and top of the walls. */ y0: number; y1: number; faces: number; /** Style of its walls (material, tints, windows). */ st: Style; roof: VolRoof; sides: SidePlan[]; hollow?: Hollow; solid: boolean;
  /** Floor level of the building, for the plinth; none on roofs. */ floor?: number; /** Moulding under the roof and round the middle. */ belts?: number[]; /** Cap on top: chimneys. */ cap?: boolean; louvre?: boolean; /** Corbel under a hanging bay. */ corbel?: boolean; piers?: boolean;
}
export const topOf = (v: Vol) => { const e = v.roof.eave, W = v.s1 - v.s0 + e * 2, D = v.d1 - v.d0 + e * 2, k = v.roof.slope; switch (v.roof.kind) { case 'hip': return v.y1 + .16 + (Math.min(W, D) / 2) * k; case 'front': return v.y1 + .16 + (W / 2) * k; case 'side': return v.y1 + .16 + (D / 2) * k; case 'shed': return v.y1 + .16 + (v.d1 + e - v.d0) * k; default: return v.y1 + (v.cap ? .45 : v.roof.balusters ? .98 : 0); } };

/** Pseudo side for one wall of a volume; `ring` keeps the numbers of its windows apart from those of the main walls. */
export function faceSide(v: Pick<Vol, 'x' | 'z' | 'dx' | 'dz' | 's0' | 's1' | 'd0' | 'd1'>, face: number, ring: number): Side {
  const at = (s: number, d: number, dx: number, dz: number, len: number, i: number): Side => ({ ring, i, x: v.x + v.dx * s - v.dz * d, z: v.z + v.dz * s + v.dx * d, dx, dz, len, turn0: 1, turn1: 1, blocked: [], lo: 0, hi: 0, street: 0, path: 0, facing: 1 }), W = v.s1 - v.s0, D = v.d1 - v.d0;
  return face === FRONT ? at(v.s0, v.d1, v.dx, v.dz, W, 0) : face === RIGHT ? at(v.s1, v.d1, v.dz, -v.dx, D, 1) : face === BACK ? at(v.s1, v.d0, -v.dx, -v.dz, W, 2) : at(v.s0, v.d0, -v.dz, v.dx, D, 3);
}
export const blankSide = (v: Parameters<typeof faceSide>[0], face: number, ring: number): SidePlan => { const p = emptySide(faceSide(v, face, ring)); p.zones.push({ s0: 0, s1: p.side.len, y0: -1e9, y1: 1e9, band: null }); return p; };

/** Mean of joints, dirt and shaded relief that the horizon does not draw, as a factor on the sRGB tint, per wall slot. */
export const FAR_TONE: Partial<Record<number, number>> = { [S.stucco]: .94, [S.stone]: .88, [S.brick]: .97, [S.siding]: .92, [S.concrete]: .91, [S.panel]: .97 };
const wallAt = (m: MeshBuilder, s: Side) => new Wall(m, s.x, s.z, s.dx, s.dz);
/** Near level: wall panels zone by zone, then the openings. */
export function nearWall(m: MeshBuilder, w: Wall, st: Style, p: SidePlan, y0: number, y1: number, light: boolean) {
  const cells = cellsOf(p, st, y1), ops = p.openings; m.side = sideNo(p.side); let inside = 0; const own = p.zones.map(z => { const o = ops.filter(q => q.s0 >= z.s0 - 1e-6 && q.s1 <= z.s1 + 1e-6 && q.b >= z.y0 - 1e-6 && q.t <= z.y1 + 1e-6); inside += o.length; return o; });
  if (inside === ops.length) p.zones.forEach((z, i) => { w.cells = [cells[i]]; wallPanels(w, st.wall, z.s0, z.s1, Math.max(y0, z.y0), Math.min(y1, z.y1), own[i]); }); else { w.cells = cells; wallPanels(w, st.wall, 0, p.side.len, y0, y1, ops); } // an opening that crosses zones
  w.cells = cells; for (const o of ops) if (o.type !== 'arch') drawOpening(m, w, st, o, light);
}
/** Mid level: one quad per zone; the shader draws the windows. */
export function midWall(m: MeshBuilder, w: Wall, st: Style, p: SidePlan, y0: number, y1: number) { m.id[1] = sideNo(p.side); const cells = cellsOf(p, st, y1); w.cells = null; for (const c of cells) { m.id[0] = c.id; m.grid = c.grid; m.win = c.win; m.org = c.org; m.trim = c.trim; w.face(st.wall, c.s0, c.s1, Math.max(y0, c.y0), Math.min(y1, c.y1)); } m.blank(y1); m.id[0] = 0; m.id[1] = 250; }

/** Shadow hull of a wall: open arches, and the reveals that shade glass and doors. The faces towards the sun do not cast, so windows need no holes. */
export function castWall(m: MeshBuilder, w: Wall, st: Style, p: SidePlan, y0: number, y1: number, deep: { s0: number; s1: number; y0: number; y1: number; t: number } | null) {
  const arches = deep ? p.openings.filter(o => o.type === 'arch') : []; w.cells = null; if (arches.length && deep) { wallPanels(w, st.wall, 0, p.side.len, y0, y1, arches); for (const o of arches) throughArch(m, w, st.wall, st.wall, o, deep.t, true); wallPanels(w, st.wall, deep.s0, deep.s1, deep.y0, deep.y1, arches, -deep.t, -1); } else w.face(st.wall, 0, p.side.len, y0, y1);
  for (const o of p.openings) { if (o.type === 'arch') continue; const d = o.type === 'shopdoor' ? SHOP_DOOR : o.type === 'door' ? .16 : o.type === 'garage' ? .12 : o.win.reveal; if (d < .1) continue; w.flat(st.wall, o.s0, o.s1, o.t, -d, 0, -1); w.side(st.wall, o.s0, o.b, o.t, -d, 0, 1); w.side(st.wall, o.s1, o.b, o.t, -d, 0, -1); }
}

/** Arch cut right through a wall of thickness t, with ring and imposts. */
export function throughArch(m: MeshBuilder, w: Wall, slot: number, cut: number, o: Opening, t: number, light: boolean) {
  const { pts, spring } = arcPoints(o), n = pts.length / 2 - 1, c = (o.s0 + o.s1) / 2; w.side(slot, o.s0, o.b, spring, -t, 0, 1); w.side(slot, o.s1, o.b, spring, -t, 0, -1);
  for (let i = 0; i < n; i++) { const ax = pts[i * 2], ay = pts[i * 2 + 1], bx = pts[i * 2 + 2], by = pts[i * 2 + 3]; w.quad(slot, [ax, ay, 0], [bx, by, 0], [bx, by, -t], [ax, ay, -t], [c - (ax + bx) / 2, spring - .01 - (ay + by) / 2, 0]); }
  if (light) return; const s = m.shell; m.shell = false; hood(w, o, .3, .05, cut); for (const [a, b] of [[o.s0 - .2, o.s0 + .05], [o.s1 - .05, o.s1 + .2]]) w.box(cut, a, b, spring - .22, spring, -t - .04, .05); m.shell = s;
}

/** Column or square post with base and capital, standing free in a wall frame. */
export function post(m: MeshBuilder, w: Wall, slot: number, s: number, d: number, r: number, y0: number, y1: number, round: boolean, detail: boolean) {
  if (!detail) { w.box(slot, s - r, s + r, y0, y1, d - r, d + r, FRONT | LEFT | RIGHT | (m.cast ? BACK : 0)); return; } const c = r * 1.35; w.box(slot, s - c, s + c, y0, y0 + .16, d - c, d + c, ALL & ~BOTTOM); w.box(slot, s - c, s + c, y1 - .2, y1, d - c, d + c, ALL & ~TOP); y0 += .16; y1 -= .2;
  if (!round) { w.box(slot, s - r, s + r, y0, y1, d - r, d + r, FRONT | BACK | LEFT | RIGHT); return; } const n = 8, q = r * .84; for (let i = 0; i < n; i++) { const a = (i / n) * 6.28319, b = ((i + 1) / n) * 6.28319, k = (a + b) / 2, p = (t: number, y: number, e: number) => [s + Math.cos(t) * e, y, d + Math.sin(t) * e]; w.quad(slot, p(a, y0, r), p(b, y0, r), p(b, y1, q), p(a, y1, q), [Math.cos(k), 0, Math.sin(k)]); }
}

/** `level` 0 far, 1 mid, 2 near. */
export function drawVol(m: MeshBuilder, v: Vol, level: 0 | 1 | 2, light: boolean) {
  const st = v.st, w0 = new Wall(m, v.x, v.z, v.dx, v.dz), h = v.hollow, near = level === 2, shell = m.shell, keep = m.tint.slice(), cut = st.cut; m.shell = false; m.tint[st.wall] = level ? st.wallTint : shade(st.wallTint, FAR_TONE[st.wall] ?? 1); m.tint[S.trim] = st.trimTint; if (cut !== st.wall) m.tint[cut] = st.trimTint; m.tint[S.metal] = st.metalTint;
  for (const p of v.sides) { const w = wallAt(m, p.side), y0 = h?.posts ? h.y1 : v.y0;
    if (m.cast) castWall(m, w, st, p, y0, v.y1, h && !h.posts ? { s0: h.t, s1: p.side.len - h.t, y0: h.y0, y1: h.y1, t: h.t } : null); else if (near) nearWall(m, w, st, p, y0, v.y1, light); else if (level) midWall(m, w, st, p, y0, v.y1); else w.face(st.wall, 0, p.side.len, y0, v.y1);
    if (near && h && !h.posts) { const L = p.side.len, arches = p.openings.filter(o => o.type === 'arch'), side = m.side; w.cells = null; for (const o of arches) throughArch(m, w, st.wall, cut, o, h.t, light); const back = p.side.i === 3, front = p.side.i === 0; if (h.y1 > h.y0) wallPanels(w, st.wall, back ? 0 : h.t, front ? L - h.t : p.side.i === 1 ? L : L - h.t, h.y0, h.y1, arches, -h.t, -1); m.side = side; }
    if (near && v.floor !== undefined && st.plinth && !h?.posts) { const y = v.floor + st.plinth.h, t = m.tint[st.plinth.slot]; m.tint[st.plinth.slot] = st.plinth.tint; let a = -.06; const L = p.side.len; for (const o of [...p.openings.filter(q => q.b < y), null]) { const b = o ? o.s0 - .12 : L + .06; if (b - a > .05) w.box(st.plinth.slot, a, b, v.y0, y, 0, .06, FRONT | TOP | LEFT | RIGHT); if (o) a = o.s1 + .12; } m.tint[st.plinth.slot] = t; }
    if (v.belts && level && !m.cast) for (const y of v.belts) if (y < v.y1 && y > y0) w.box(cut, -.08, p.side.len + .08, y - .11, y + .11, 0, near ? .08 : .13, near ? FRONT | TOP | BOTTOM : FRONT); if (near && v.louvre) louvres(w, st, p.side.len, v.y0, v.y1);
    if (near && st.corner === 'quoin' && v.floor !== undefined && !light) for (let y = v.floor + .7, i = 0; y < v.y1 - .5; y += .42, i++) { const l = i & 1 ? .62 : .4; if (p.side.len < 2.4) break; w.box(cut, -.035, l, y + .02, y + .4, 0, .035, FRONT | TOP | BOTTOM | RIGHT); w.box(cut, p.side.len - l, p.side.len + .035, y + .02, y + .4, 0, .035, FRONT | TOP | BOTTOM | LEFT); }
  }
  m.side = -1; m.blank(v.y1);
  if (h && m.cast) w0.flat(st.wall, v.s0, v.s1, h.y1, v.d0, v.d1, -1);
  if (h && level) { if (near) { w0.flat(st.wall === S.siding ? S.trim : st.wall, v.s0, v.s1, h.y1, v.d0, v.d1 - (h.posts ? 0 : h.t), -1); w0.flat(S.stone, v.s0, v.s1, h.y0, v.d0, v.d1, 1); if (h.posts) for (const f of [FRONT, LEFT, RIGHT]) w0.box(cut, v.s0, v.s1, v.y0, h.y0, v.d0, v.d1, f); } if (h.posts) for (const s of h.at) post(m, w0, cut, s, v.d1 - h.post - .08, h.post, h.y0, h.y1, h.round, near); }
  if (v.corbel && near) { const y = v.y0, k = .45; w0.quad(cut, [v.s0, y, v.d1], [v.s1, y, v.d1], [v.s1 - .25, y - k, v.d0], [v.s0 + .25, y - k, v.d0], [0, -.4, 1]); w0.quad(cut, [v.s0, y, v.d0], [v.s0, y, v.d1], [v.s0 + .25, y - k, v.d0], [v.s0 + .25, y - k, v.d0], [-1, -.5, 0]); w0.quad(cut, [v.s1, y, v.d0], [v.s1, y, v.d1], [v.s1 - .25, y - k, v.d0], [v.s1 - .25, y - k, v.d0], [1, -.5, 0]); } else if (v.corbel && level) w0.flat(cut, v.s0, v.s1, v.y0, v.d0, v.d1, -1);
  const room = m.room; if (!level) m.room = 0; volRoof(m, null, w0, v, level); m.room = room; if (v.cap) { const c = .08; w0.box(cut, v.s0 - c, v.s1 + c, v.y1 - .02, v.y1 + .14, v.d0 - c, v.d1 + c, near ? ALL : level ? ALL & ~BOTTOM : TOP); if (near) { const s = (v.s0 + v.s1) / 2, d = (v.d0 + v.d1) / 2; w0.box(S.metal, s - .13, s + .13, v.y1 + .14, v.y1 + .45, d - .13, d + .13, ALL & ~BOTTOM); } }
  m.tint = keep; m.shell = shell;
}
/** Horizontal blades of a plant screen or belfry. */
function louvres(w: Wall, st: Style, L: number, y0: number, y1: number) { const n = Math.min(12, Math.floor((y1 - y0 - .3) / .28)); for (let i = 0; i < n; i++) { const y = y0 + .2 + i * .28; w.quad(S.metal, [.08, y + .2, .01], [L - .08, y + .2, .01], [L - .08, y, .1], [.08, y, .1], [0, .5, 1]); } for (let i = 0, k = Math.max(1, Math.round(L / 2.4)); i <= k; i++) { const s = .05 + ((L - .1) * i) / k; w.box(S.metal, s - .05, s + .05, y0, y1, 0, .13, FRONT | LEFT | RIGHT); } }

type P3 = [number, number, number];
/** Flat face in a wall frame; u runs along the first edge, v up the slope from it. */
function sheet(m: MeshBuilder | null, q: SolidBuilder | null, w: Wall, slot: number, p: P3[], hint: P3) {
  const [a, b] = p, l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, e = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l], xyz: number[] = [], uv: number[] = [], tris = p.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3];
  for (const c of p) { const x = c[0] - a[0], y = c[1] - a[1], z = c[2] - a[2], u = x * e[0] + y * e[1] + z * e[2]; xyz.push(w.wx(c[0], c[2]), c[1], w.wz(c[0], c[2])); uv.push(u, Math.sqrt(Math.max(0, x * x + y * y + z * z - u * u))); }
  m?.poly(slot, xyz, uv, tris, w.dx * hint[0] - w.dz * hint[2], hint[1], w.dz * hint[0] + w.dx * hint[2]); q?.tri(xyz, tris);
}
/** Stone rail on turned balusters between square pedestals. */
function balustrade(m: MeshBuilder, w: Wall, slot: number, L: number, y: number, near: boolean) {
  w.box(slot, -.1, L + .1, y - .2, y + .12, -.26, .1, near ? ALL & ~BOTTOM : FRONT | TOP); w.box(slot, -.02, L + .02, y + .8, y + .95, -.24, .02, near ? ALL : FRONT | TOP | BACK); const k = Math.max(1, Math.round(L / 2.6)); for (let i = 0; i <= k; i++) { const s = .17 + ((L - .34) * i) / k; w.box(slot, s - .19, s + .19, y + .12, y + .98, -.29, .07, near ? ALL & ~BOTTOM : FRONT | BACK); }
  const n = Math.max(2, Math.round(L / (near ? .27 : .8))); for (let i = 0; i < n; i++) { const s = (L * (i + .5)) / n; if (!near) { w.face(slot, s - .12, s + .12, y + .12, y + .8, -.1); continue; } const r = [.035, .085, .04, .06]; for (let j = 0; j < 3; j++) for (const [ux, uz] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) { const a = r[j], b = r[j + 1], y0 = y + .12 + (j * .68) / 3, y1 = y0 + .68 / 3; w.quad(slot, [s + ux * a - uz * a, y0, -.11 + uz * a + ux * a], [s + ux * a + uz * a, y0, -.11 + uz * a - ux * a], [s + ux * b + uz * b, y1, -.11 + uz * b - ux * b], [s + ux * b - uz * b, y1, -.11 + uz * b + ux * b], [ux, .1, uz]); } }
}
/** Rounded cap over a ridge or hip. */
function ridge(m: MeshBuilder, w: Wall, slot: number, a: P3, b: P3) { const l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (l < .3) return; const ux = (b[0] - a[0]) / l, uz = (b[2] - a[2]) / l, r = .15; m.id[0] = 2; for (const k of [1, -1]) w.quad(slot, [a[0], a[1] + .09, a[2]], [b[0], b[1] + .09, b[2]], [b[0] - uz * r * k, b[1] - .05, b[2] + ux * r * k], [a[0] - uz * r * k, a[1] - .05, a[2] + ux * r * k], [-uz * k, .6, ux * k]); m.id[0] = 0; }

/** Roof of a volume, also used on its own for porches. */
export function volRoof(m: MeshBuilder | null, q: SolidBuilder | null, w: Wall, v: Vol, level: number) {
  const R = v.roof, k = R.kind; if (k === 'none') { if (!v.cap && v.d1 - v.d0 > .3) { if (m) w.flat(R.slot, v.s0, v.s1, v.y1, v.d0, v.d1, 1); if (q) q.quad(w, [v.s0, v.y1, v.d0], [v.s1, v.y1, v.d0], [v.s1, v.y1, v.d1], [v.s0, v.y1, v.d1]); } return; }
  const near = level === 2, slot = R.slot, trim = v.st.cut === S.concrete && k === 'flat' ? v.st.cut : S.trim; if (m) { m.tint[slot] = R.tint; m.id[0] = 0; }
  if (k === 'flat' && R.balusters) { if (m) { w.flat(slot, v.s0, v.s1, v.y1, v.d0, v.d1, 1); if (level) for (const p of v.sides) { const f = p.side; balustrade(m, new Wall(m, f.x, f.z, f.dx, f.dz), v.st.cut, f.len, v.y1, near); } } q?.quad(w, [v.s0, v.y1, v.d0], [v.s1, v.y1, v.d0], [v.s1, v.y1, v.d1], [v.s0, v.y1, v.d1]); if (q) for (const p of v.sides) { const f = p.side; q.quad(new Wall(null!, f.x, f.z, f.dx, f.dz), [0, v.y1, 0], [f.len, v.y1, 0], [f.len, v.y1 + .95, 0], [0, v.y1 + .95, 0]); } return; }
  if (k === 'flat') { const par = R.parapet ?? 0, deck = v.y1 - par, t = .22; if (m) { w.flat(slot, v.s0 + (par ? t : 0), v.s1 - (par ? t : 0), deck, v.d0 + (par ? t : 0), v.d1 - (par ? t : 0), 1); if (par) { for (const p of v.sides) { const f = p.side, W2 = new Wall(m, f.x, f.z, f.dx, f.dz); W2.flat(trim, 0, f.len, v.y1, -t, 0, 1); if (level) W2.face(v.st.wall, t, f.len - t, deck, v.y1, -t, -1); if (near) W2.box(trim, -.08, f.len + .08, v.y1 - .14, v.y1 + .02, 0, .08, FRONT | TOP | BOTTOM); } } } q?.quad(w, [v.s0, v.y1, v.d0], [v.s1, v.y1, v.d0], [v.s1, v.y1, v.d1], [v.s0, v.y1, v.d1]); return; }
  const e = R.eave, a0 = v.s0 - e, a1 = v.s1 + e, b1 = v.d1 + e, b0 = v.d0 - (R.back ?? 0) - ((k === 'hip' || k === 'side') && v.faces & BACK ? e : 0), y = v.y1 + .16, W = a1 - a0, D = b1 - b0, sm = (a0 + a1) / 2, dm = (b0 + b1) / 2, up = (p: P3[], h: P3) => sheet(m, q, w, slot, p, h), caps: [P3, P3][] = [], eaves: [P3, P3][] = [];
  if (k === 'hip') { const run = Math.min(W, D) / 2, h = y + run * R.slope, r0: P3 = W >= D ? [a0 + run, h, dm] : [sm, h, b0 + run], r1: P3 = W >= D ? [a1 - run, h, dm] : [sm, h, b1 - run], A: P3 = [a0, y, b1], B: P3 = [a1, y, b1], C: P3 = [a1, y, b0], E: P3 = [a0, y, b0];
    if (W >= D) { up([A, B, r1, r0], [0, 1, 1]); up([C, E, r0, r1], [0, 1, -1]); up([B, C, r1], [1, 1, 0]); up([E, A, r0], [-1, 1, 0]); caps.push([A, r0], [B, r1], [C, r1], [E, r0], [r0, r1]); } else { up([B, C, r0, r1], [1, 1, 0]); up([E, A, r1, r0], [-1, 1, 0]); up([A, B, r1], [0, 1, 1]); up([C, E, r0], [0, 1, -1]); caps.push([A, r1], [B, r1], [C, r0], [E, r0], [r0, r1]); } eaves.push([A, B], [B, C], [E, A]); if (v.faces & BACK) eaves.push([C, E]); }
  else if (k === 'front' || k === 'side') { const fr = k === 'front', h = y + (fr ? W : D) / 2 * R.slope, g = Math.min(e, .45), f1 = fr ? v.d1 + g : 0, l0 = v.s0 - g, l1 = v.s1 + g, A: P3 = fr ? [a0, y, f1] : [l0, y, b1], B: P3 = fr ? [a1, y, f1] : [l1, y, b1], C: P3 = fr ? [a1, y, b0] : [l1, y, b0], E: P3 = fr ? [a0, y, b0] : [l0, y, b0], r0: P3 = fr ? [sm, h, f1] : [l0, h, dm], r1: P3 = fr ? [sm, h, b0] : [l1, h, dm];
    if (fr) { up([E, A, r0, r1], [-1, 1, 0]); up([B, C, r1, r0], [1, 1, 0]); eaves.push([E, A], [B, C]); } else { up([A, B, r1, r0], [0, 1, 1]); up([C, E, r0, r1], [0, 1, -1]); eaves.push([A, B]); if (v.faces & BACK) eaves.push([C, E]); } caps.push([r0, r1]);
    if (m) { const tri = (s0: number, d: number, dir: 1 | -1) => { const lo = y - .16; if (fr) { m.quad(v.st.wall, w.wx(v.s0, d), lo, w.wz(v.s0, d), w.wx(v.s1, d), lo, w.wz(v.s1, d), w.wx(v.s1, d), y + e * R.slope - .02, w.wz(v.s1, d), w.wx(v.s0, d), y + e * R.slope - .02, w.wz(v.s0, d), w.nx, 0, w.nz, 0, lo, v.s1 - v.s0, lo, v.s1 - v.s0, y, 0, y); sheet(m, null, w, v.st.wall, [[v.s0, y + e * R.slope - .02, d], [v.s1, y + e * R.slope - .02, d], [sm, h - .02, d]], [0, 0, 1]); } else sheet(m, null, w, v.st.wall, [[s0, lo, v.d0], [s0, lo, v.d1], [s0, h - .02, dm]], [dir, 0, 0]); }; if (fr) tri(0, v.d1, 1); else { if (v.faces & LEFT) tri(v.s0, 0, -1); if (v.faces & RIGHT) tri(v.s1, 0, 1); }
      if (level) for (const [p0, p1, n] of fr ? ([[A, r0, [0, 0, 1]], [B, r0, [0, 0, 1]]] as [P3, P3, P3][]) : ([[A, r0, [-1, 0, 0]], [E, r0, [-1, 0, 0]], [B, r1, [1, 0, 0]], [C, r1, [1, 0, 0]]] as [P3, P3, P3][])) { const t = .18; w.quad(S.trim, [p0[0], p0[1] - t, p0[2]], [p1[0], p1[1] - t, p1[2]], p1, p0, n); if (near) { const back = (c: P3): P3 => (fr ? [c[0], c[1] - t, v.d1] : [n[0] < 0 ? v.s0 : v.s1, c[1] - t, c[2]]); w.quad(S.trim, [p0[0], p0[1] - t, p0[2]], [p1[0], p1[1] - t, p1[2]], back(p1), back(p0), [0, -1, 0]); } } } }
  else { const h = y + D * R.slope, A: P3 = [a0, y, b1], B: P3 = [a1, y, b1], C: P3 = [a1, h, b0], E: P3 = [a0, h, b0]; up([A, B, C, E], [0, 1, .4]); eaves.push([A, B]); if (m) for (const [s, s2, n] of [[a0, v.s0, -1], [a1, v.s1, 1]] as const) { sheet(m, null, w, S.trim, [[s, y - .16, b1], [s, y, b1], [s, h, b0], [s, h - .16, b0]], [n, 0, 0]); if (level) sheet(m, null, w, v.st.wall, [[s2, v.y1, b0], [s2, v.y1, v.d1], [s2, y + e * R.slope - .05, v.d1], [s2, h - .1, b0]], [n, 0, 0]); } }
  if (!m || !level) return;
  for (const [a, b] of eaves) { // fascia, and near: open tile ends, gutter, rafter tails
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / L, uz = (b[2] - a[2]) / L, W2 = new Wall(m, w.wx(a[0], a[2]), w.wz(a[0], a[2]), w.dx * ux - w.dz * uz, w.dz * ux + w.dx * uz); W2.face(S.trim, 0, L, y - .16, y, 0);
    if (!near) continue; if (slot === S.tile) { m.id[0] = 1; const p: P3[] = [[0, y - .012, .045], [L, y - .012, .045], [L, y + .083, .045], [0, y + .083, .045]]; W2.quad(slot, p[0], p[1], p[2], p[3], [0, 0, 1]); m.id[0] = 0; } if (v.st.gutters && L > 2) W2.box(S.metal, .02, L - .02, y - .13, y - .01, 0, .11, FRONT | BOTTOM | TOP);
    if (R.rich && e > .3 && L > 1.2) { const n = Math.min(14, Math.max(2, Math.round(L / .85))); for (let i = 0; i < n; i++) { const s = (L * (i + .5)) / n; W2.box(S.trim, s - .05, s + .05, y - .29, y - .15, -e + .02, -.06, FRONT | LEFT | RIGHT | BOTTOM); } } }
  if (near || ((m.cast || e > .5) && e > .05)) { if (e > .05) w.flat(S.trim, k === 'side' ? v.s0 - Math.min(e, .45) : a0, k === 'side' ? v.s1 + Math.min(e, .45) : a1, v.y1, b0, k === 'front' ? v.d1 + Math.min(e, .45) : b1, -1); if (near && slot === S.tile) for (const [a, b] of caps) ridge(m, w, slot, a, b); }
}

/** Triangles for physics: walls you can bump into, floors and roofs you can stand on. */
export function solidVol(q: SolidBuilder, v: Vol) {
  if (!v.solid) return; const w = new Wall(null!, v.x, v.z, v.dx, v.dz), h = v.hollow;
  if (!h) { for (const p of v.sides) { const f = new Wall(null!, p.side.x, p.side.z, p.side.dx, p.side.dz), L = p.side.len; q.quad(f, [0, v.y0, 0], [L, v.y0, 0], [L, v.y1, 0], [0, v.y1, 0]); } if (v.corbel) q.quad(w, [v.s0, v.y0, v.d0], [v.s1, v.y0, v.d0], [v.s1, v.y0, v.d1], [v.s0, v.y0, v.d1]); }
  else {
    q.box(w, v.s0, v.s1, v.y0, h.y0, v.d0, v.d1); q.quad(w, [v.s0, h.y1, v.d0], [v.s1, h.y1, v.d0], [v.s1, h.y1, v.d1], [v.s0, h.y1, v.d1]); if (h.posts) for (const s of h.at) q.box(w, s - h.post, s + h.post, h.y0, h.y1, v.d1 - h.post * 2 - .08, v.d1 - .08);
    for (const p of v.sides) { const f = new Wall(null!, p.side.x, p.side.z, p.side.dx, p.side.dz), L = p.side.len; q.quad(f, [0, h.y1, 0], [L, h.y1, 0], [L, v.y1, 0], [0, v.y1, 0]); if (h.posts) continue; let s = 0; for (const o of [...p.openings.filter(c => c.type === 'arch').sort((a, b) => a.s0 - b.s0), null]) { const e = o ? o.s0 : L; if (e - s > .05) q.box(f, s, e, h.y0, h.y1, -h.t, 0); if (o) { q.quad(f, [o.s0, o.t, 0], [o.s1, o.t, 0], [o.s1, h.y1, 0], [o.s0, h.y1, 0]); s = o.s1; } } }
  }
  volRoof(null, q, w, v, 0); if (v.cap) q.quad(w, [v.s0, v.y1, v.d0], [v.s1, v.y1, v.d0], [v.s1, v.y1, v.d1], [v.s0, v.y1, v.d1]);
}
