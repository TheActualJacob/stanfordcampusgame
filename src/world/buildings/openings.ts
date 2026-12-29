/** Near-level walls: panels around the openings, and the openings themselves with reveals, frames, sills, doors. */
import { BOTTOM, FRONT, LEFT, RIGHT, TOP, type MeshBuilder, type Wall } from './mesh';
import type { Opening } from './facade';
import type { Style } from './styles';
import { S, Win } from './types';

const ARC = 8;
/** Half circle (or a flatter segment when there is no height for it) from the right spring point over the crown to the left. */
export function arcPoints(o: { s0: number; s1: number; b: number; t: number }): { pts: number[]; spring: number } { const r = (o.s1 - o.s0) / 2, rise = Math.min(r, (o.t - o.b) * .62), c = (o.s0 + o.s1) / 2, spring = o.t - rise, pts: number[] = []; for (let i = 0; i <= ARC; i++) { const a = (Math.PI * i) / ARC; pts.push(i === ARC ? o.s0 : i ? c + Math.cos(a) * r : o.s1, i === 0 || i === ARC ? spring : spring + Math.sin(a) * rise); } return { pts, spring }; }

/** Fills the wall rectangle s0..s1 × y0..y1 at depth d around the given openings. `dir` -1 draws the inner face. */
export function wallPanels(w: Wall, slot: number, s0: number, s1: number, y0: number, y1: number, ops: Opening[], d = 0, dir: 1 | -1 = 1) {
  const list = ops.filter(o => o.t > y0 && o.b < y1).sort((a, b) => a.b - b.b); let y = y0;
  for (let i = 0; i < list.length;) {
    let j = i + 1, b = list[i].b, t = list[i].t; while (j < list.length && list[j].b < t - 1e-6) { t = Math.max(t, list[j].t); j++; } const row = list.slice(i, j).sort((p, q) => p.s0 - q.s0); i = j;
    w.face(slot, s0, s1, y, b, d, dir); y = t; let s = s0;
    if (row.every((o, k) => !k || o.s0 >= row[k - 1].s1 - 1e-6)) { for (const o of row) { w.face(slot, s, o.s0, b, t, d, dir); w.face(slot, o.s0, o.s1, b, o.b, d, dir); w.face(slot, o.s0, o.s1, o.t, t, d, dir); s = o.s1; } w.face(slot, s, s1, b, t, d, dir); }
    else { // storeys that are out of step share columns: cut the row at every jamb and stack what is left
      const cuts = [...new Set([s0, s1, ...row.flatMap(o => [o.s0, o.s1])])].sort((p, q) => p - q);
      for (let k = 1; k < cuts.length; k++) { const c = (cuts[k - 1] + cuts[k]) / 2; let at = b; for (const o of row.filter(q => q.s0 < c && q.s1 > c).sort((p, q) => p.b - q.b)) { w.face(slot, cuts[k - 1], cuts[k], at, o.b, d, dir); at = o.t; } w.face(slot, cuts[k - 1], cuts[k], at, t, d, dir); }
    }
    for (const o of row) if (o.arch) spandrels(w, slot, o, d, dir);
  }
  w.face(slot, s0, s1, y, y1, d, dir);
}
function spandrels(w: Wall, slot: number, o: Opening, d: number, dir: 1 | -1) { const { pts } = arcPoints(o), h = ARC / 2; const right = [o.s1, o.t], left = [o.s0, o.t]; for (let i = 0; i <= h; i++) right.push(pts[i * 2], pts[i * 2 + 1]); for (let i = h; i <= ARC; i++) left.push(pts[i * 2], pts[i * 2 + 1]); w.fan(slot, right, d, dir); w.fan(slot, left, d, dir); }

/** Drops openings that collide with an earlier one in the same side; doors go first. */
export function untangle(ops: Opening[], len: number): Opening[] { const rank = (o: Opening) => (o.type === 'garage' || o.type === 'door' || o.type === 'shopdoor' ? 0 : 1), out: Opening[] = []; for (const o of [...ops].sort((a, b) => rank(a) - rank(b))) if (o.s0 > .02 && o.s1 < len - .02 && o.t - o.b > .3 && !out.some(q => q.s0 < o.s1 + .02 && q.s1 > o.s0 - .02 && q.b < o.t + .02 && q.t > o.b - .02)) out.push(o); return out; }

function reveal(w: Wall, slot: number, o: Opening, d0: number, d1: number, sill = true) { // d0 = outer, d1 = inner (negative)
  if (o.arch) { const { pts, spring } = arcPoints(o); w.side(slot, o.s0, o.b, spring, d1, d0, 1); w.side(slot, o.s1, o.b, spring, d1, d0, -1); const c = (o.s0 + o.s1) / 2; for (let i = 0; i < ARC; i++) { const a = [pts[i * 2], pts[i * 2 + 1]], b = [pts[i * 2 + 2], pts[i * 2 + 3]]; w.quad(slot, [a[0], a[1], d0], [b[0], b[1], d0], [b[0], b[1], d1], [a[0], a[1], d1], [c - (a[0] + b[0]) / 2, spring - .01 - (a[1] + b[1]) / 2, 0]); } }
  else { w.side(slot, o.s0, o.b, o.t, d1, d0, 1); w.side(slot, o.s1, o.b, o.t, d1, d0, -1); w.flat(slot, o.s0, o.s1, o.t, d1, d0, -1); }
  if (sill) w.flat(slot, o.s0, o.s1, o.b, d1, d0, 1);
}
/** Pane filling an opening at depth d, arched or straight. */
function pane(w: Wall, slot: number, o: Opening, d: number) { if (o.arch) { const { pts } = arcPoints(o); w.fan(slot, [o.s0, o.b, o.s1, o.b, ...pts], d); } else w.face(slot, o.s0, o.s1, o.b, o.t, d); }
function frame(w: Wall, slot: number, o: Opening, d: number, f: number) {
  w.face(slot, o.s0, o.s1, o.b, o.b + f, d); if (!o.arch) { w.face(slot, o.s0, o.s0 + f, o.b + f, o.t, d); w.face(slot, o.s1 - f, o.s1, o.b + f, o.t, d); w.face(slot, o.s0 + f, o.s1 - f, o.t - f, o.t, d); return; }
  const { pts, spring } = arcPoints(o), c = (o.s0 + o.s1) / 2, k = 1 - f / ((o.s1 - o.s0) / 2); w.face(slot, o.s0, o.s0 + f, o.b + f, spring, d); w.face(slot, o.s1 - f, o.s1, o.b + f, spring, d);
  for (let i = 0; i < ARC; i++) { const a = pts[i * 2], b = pts[i * 2 + 1], e = pts[i * 2 + 2], g = pts[i * 2 + 3]; w.quad(slot, [a, b, d], [e, g, d], [c + (e - c) * k, spring + (g - spring) * k, d], [c + (a - c) * k, spring + (b - spring) * k, d], [0, 0, 1]); }
}

/** One opening. `light` drops the small parts for very large buildings. */
export function drawOpening(m: MeshBuilder, w: Wall, st: Style, o: Opening, light: boolean) {
  const v = o.win, id = m.id, rnd = id[0], kind = id[1], W2 = o.s1 - o.s0; id[0] = o.rnd; id[1] = v.kind;
  if (o.type === 'garage') { const d = -.12; reveal(w, S.trim, o, 0, d); id[1] = 0; w.face(S.door, o.s0, o.s1, o.b, o.t, d); m.shell = false; const rows = 4, h = (o.t - o.b) / rows; if (!light) for (let i = 1; i < rows; i++) w.box(S.trim, o.s0, o.s1, o.b + i * h - .012, o.b + i * h + .012, d, d + .012, FRONT); casing(w, o, .11); m.shell = true; }
  else if (o.type === 'door' || o.type === 'shopdoor') {
    const d = -.16, glazed = o.type === 'shopdoor' || W2 > 1.3; reveal(w, S.trim, o, 0, d); if (glazed) { id[0] = 128; id[1] = o.type === 'shopdoor' ? Win.Shop : Win.Curtain; pane(w, S.glass, o, d); id[1] = 0; m.shell = false; const leaves = W2 > 1.3 ? 2 : 1, f = .08; frame(w, S.metal, o, d + .03, f); const top = Math.min(o.t - .02, o.b + 2.15); w.face(S.metal, o.s0 + f, o.s1 - f, top - f, top, d + .032); for (let i = 1; i < leaves; i++) { const c = o.s0 + (W2 * i) / leaves; w.face(S.metal, c - f, c + f, o.b, top, d + .034); } for (let i = 0; i < leaves; i++) { const c = o.s0 + W2 / 2 + (leaves > 1 ? (i ? .14 : -.14) : W2 * .32); w.box(S.metal, c - .015, c + .015, o.b + .85, o.b + 1.35, d + .06, d + .09, FRONT | LEFT | RIGHT); } m.shell = true; }
    else { id[1] = 0; w.face(S.door, o.s0, o.s1, o.b, o.t, d); m.shell = false; if (!light) { for (const [a, b] of [[.12, .45], [.55, .88]]) for (const [c, e] of [[.08, .46], [.54, .92]]) w.box(S.door, o.s0 + W2 * c, o.s0 + W2 * e, o.b + (o.t - o.b) * a, o.b + (o.t - o.b) * b, d, d + .02, FRONT | LEFT | RIGHT | TOP | BOTTOM); w.box(S.metal, o.s0 + W2 * .86, o.s0 + W2 * .93, o.b + 1, o.b + 1.06, d, d + .06, FRONT | TOP | BOTTOM | LEFT | RIGHT); } m.shell = true; }
    m.shell = false; if (st.form !== 'block') casing(w, o, .1); m.shell = true;
  } else if (o.type === 'balcony') { const d = -.12; reveal(w, st.wall, o, 0, d); pane(w, S.glass, o, d); m.shell = false; frame(w, S.metal, o, d + .03, .06); const c = (o.s0 + o.s1) / 2; w.face(S.metal, c - .04, c + .04, o.b, o.t, d + .032); balcony(m, w, st, o); m.shell = true; }
  else if (v.kind === Win.Deck) { // parking deck: a dark bay behind the opening
    reveal(w, st.wall, o, 0, -v.reveal); id[0] = o.rnd; pane(w, S.glass, o, -v.reveal); if (!light) { m.shell = false; for (const h of [.35, .7]) w.box(S.metal, o.s0, o.s1, o.b + h, o.b + h + .06, -.2, -.16, FRONT | TOP); m.shell = true; }
  } else {
    const d = -v.reveal; reveal(w, st.wall, o, 0, d); pane(w, S.glass, o, d); m.shell = false; const f = v.frame, fs = v.kind === Win.Punched ? S.trim : S.metal; id[1] = 0;
    if (f) { frame(w, fs, o, d + .03, f); const g = f * .55, y1 = o.arch ? arcPoints(o).spring + (o.t - arcPoints(o).spring) * .98 : o.t - f; for (let i = 1; i <= v.mx; i++) { const c = o.s0 + (W2 * i) / (v.mx + 1); w.face(fs, c - g, c + g, o.b + f, o.arch ? (v.mx === 1 ? y1 : arcPoints(o).spring) : y1, d + .025); } for (let i = 1; i <= v.my; i++) { const y = o.b + ((o.arch ? arcPoints(o).spring - o.b : o.t - o.b) * i) / (o.arch ? v.my : v.my + 1); w.face(fs, o.s0 + f, o.s1 - f, y - g, y + g, d + .024); } }
    if (!light) {
      if (v.sillBox) w.box(S.trim, o.s0 - .08, o.s1 + .08, o.b - .1, o.b + .002, 0, .07, FRONT | TOP | BOTTOM | LEFT | RIGHT);
      if (v.lintel && !o.arch) w.box(S.trim, o.s0 - .12, o.s1 + .12, o.t, o.t + .2, 0, .035, FRONT | TOP | BOTTOM | LEFT | RIGHT); else if (st.wall === S.siding && !o.arch) casing(w, o, .09);
      if (o.arch && st.wall !== S.siding) hood(w, o); if (v.shutters && W2 < 1.7) for (const [a, b] of [[o.s0 - .42, o.s0 - .05], [o.s1 + .05, o.s1 + .42]]) w.box(S.door, a, b, o.b, o.t, 0, .035, FRONT | TOP | LEFT | RIGHT);
      if (v.kind === Win.Shop) w.box(S.trim, o.s0 - .02, o.s1 + .02, o.b - .3, o.b, 0, .05, FRONT | TOP | LEFT | RIGHT);
    } m.shell = true;
  }
  id[0] = rnd; id[1] = kind;
}
function casing(w: Wall, o: Opening, c: number) { w.box(S.trim, o.s0 - c, o.s0, o.b, o.t + c, 0, .025, FRONT | LEFT); w.box(S.trim, o.s1, o.s1 + c, o.b, o.t + c, 0, .025, FRONT | RIGHT); w.box(S.trim, o.s0, o.s1, o.t, o.t + c, 0, .025, FRONT | TOP); }
/** Raised ring of stones round an arch. */
export function hood(w: Wall, o: Opening, k = .22, d = .04) { const { pts, spring } = arcPoints(o), c = (o.s0 + o.s1) / 2, r = (o.s1 - o.s0) / 2, q = 1 + k / r, rise = o.t - spring, qy = 1 + k / rise; for (let i = 0; i < ARC; i++) { const a = [pts[i * 2], pts[i * 2 + 1]], b = [pts[i * 2 + 2], pts[i * 2 + 3]], A = [c + (a[0] - c) * q, spring + (a[1] - spring) * qy], B = [c + (b[0] - c) * q, spring + (b[1] - spring) * qy]; w.quad(S.trim, [a[0], a[1], d], [b[0], b[1], d], [B[0], B[1], d], [A[0], A[1], d], [0, 0, 1]); w.quad(S.trim, [A[0], A[1], 0], [B[0], B[1], 0], [B[0], B[1], d], [A[0], A[1], d], [(A[0] + B[0]) / 2 - c, (A[1] + B[1]) / 2 - spring + .01, 0]); } }
function balcony(m: MeshBuilder, w: Wall, st: Style, o: Opening) { const s0 = o.s0 - .35, s1 = o.s1 + .35, y = o.b - .06, d = 1.35; w.box(S.concrete, s0, s1, y - .18, y, 0, d); const r = S.metal, h = 1.05; if (st.id === 'tower') { w.box(st.wall, s0, s1, y, y + h, d - .1, d); w.box(st.wall, s0, s0 + .1, y, y + h, 0, d - .1); w.box(st.wall, s1 - .1, s1, y, y + h, 0, d - .1); return; }
  w.box(r, s0, s1, y + h - .05, y + h, d - .06, d - .01); w.box(r, s0, s0 + .05, y + h - .05, y + h, 0, d - .06); w.box(r, s1 - .05, s1, y + h - .05, y + h, 0, d - .06); const n = Math.max(3, Math.round((s1 - s0) / .4)); for (let i = 0; i <= n; i++) { const c = s0 + .02 + ((s1 - s0 - .04) * i) / n; w.box(r, c - .012, c + .012, y, y + h - .05, d - .05, d - .025, FRONT | LEFT | RIGHT); } for (let i = 1; i < 4; i++) for (const s of [s0 + .02, s1 - .02]) w.box(r, s - .012, s + .012, y, y + h - .05, (d * i) / 4 - .012, (d * i) / 4 + .012, FRONT | LEFT | RIGHT); }
