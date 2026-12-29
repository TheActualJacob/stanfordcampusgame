/** Everything that sticks out of, or into, the plain walls: mouldings, piers, sun shelves, arcades, porches, shop fronts, service yards, stairs. */
import { rng, type Rng } from '../../core/rng';
import { ALL, BACK, BOTTOM, FRONT, LEFT, RIGHT, TOP, shade, Wall, type MeshBuilder, type RGB, type SolidBuilder } from './mesh';
import { arcPoints, drawOpening, wallPanels } from './openings';
import { LOGGIA_WALL, type Facade, type Opening, type SidePlan } from './facade';
import { post, throughArch, volRoof, type Vol } from './volume';
import { PORCH_USE } from './porchlights';
import { SIGN, shopName, text, textWidth } from './signs';
import type { Plate, Stairs } from './massing';
import type { RoofPlan } from './roof';
import type { Context, Side, Site } from './site';
import type { Style } from './styles';
import { S, Win } from './types';

const HOOP = FRONT | TOP | BOTTOM, POST = FRONT | LEFT | RIGHT;
const ends = (s: Side, d: number) => [s.turn0 > .5 ? -d : 0, s.len + (s.turn1 > .5 ? d : 0)] as const;
/** Stretches of a wall that are hidden behind volumes at height y. */
const hidden = (p: SidePlan, _f: Facade, y: number): number[][] => p.covers.filter(c => y > c.y0 && y < c.y1 - .02).map(c => [c.s0, c.s1]);
/** Horizontal moulding along a side; it runs past outward corners by its own depth and stops at the gaps. */
function band(w: Wall, slot: number, s: Side, y0: number, y1: number, d: number, gaps: number[][], faces = ALL & ~BACK) {
  const [a, b] = ends(s, d); let at = a; for (const [g0, g1] of gaps.length > 1 ? gaps.sort((p, q) => p[0] - q[0]) : gaps) { if (g0 - at > .02) w.box(slot, at, g0, y0, y1, 0, d, faces); at = Math.max(at, g1); } if (b - at > .02) w.box(slot, at, b, y0, y1, 0, d, faces);
}
const openAt = (ops: Opening[], y0: number, y1: number, pad = .12) => ops.filter(o => o.b < y1 && o.t > y0).map(o => [o.s0 - pad, o.s1 + pad]);

export function trimSide(m: MeshBuilder, w: Wall, site: Site, st: Style, f: Facade, p: SidePlan, rp: RoofPlan, light: boolean) {
  const s = p.side, solid = p.openings.filter(o => o.type !== 'window' && o.type !== 'balcony'), cut = st.cut, flat = rp.kind === 'flat', at0 = p.covers.some(c => c.upper && c.ground && c.s0 < .4), at1 = p.covers.some(c => c.upper && c.ground && c.s1 > s.len - .4); if (s.len < .5) return; m.shell = false; w.cells = null; const tint = m.tint[cut]; if (cut !== st.wall) m.tint[cut] = st.trimTint;
  if (st.plinth && s.len > .8) { const y = site.floor + st.plinth.h, t = m.tint[st.plinth.slot]; m.tint[st.plinth.slot] = st.plinth.tint; band(w, st.plinth.slot, s, Math.min(site.base, y - .2), y, .06, [...(solid.length ? solid : p.openings.filter(o => o.b < y)).map(o => [o.s0 - .12, o.s1 + .12]), ...hidden(p, f, site.floor)]); m.tint[st.plinth.slot] = t; }
  if (st.course && rp.wallTop - f.groundTop > 1.6) { band(w, cut, s, f.groundTop - .13, f.groundTop + .11, .08, [...openAt(p.openings, f.groundTop - .13, f.groundTop + .11), ...hidden(p, f, f.groundTop)]); const top = p.zones.reduce((a, z) => Math.max(a, z.band && z.band.floors === 1 && z.band.fh < 6 ? z.y0 : 0), 0); if (!light && top > f.groundTop + 2 && s.len > 5) band(w, cut, s, top - .06, top + .1, .06, [...openAt(p.openings, top - .06, top + .1), ...hidden(p, f, top)]); }
  if (st.cornice) { const y = rp.wallTop, c = st.cornice, g = hidden(p, f, y); band(w, cut, s, y - c * .55, y - (flat ? 0 : .001), flat ? .2 : .09, g); band(w, cut, s, y - c, y - c * .55, flat ? .1 : .05, g); if (!light && flat && st.id === 'shopfront' && s.len > 3 && p.street) { const n = Math.min(60, Math.floor(s.len / .55)); for (let i = 0; i < n; i++) { const a = (s.len * (i + .5)) / n; w.box(cut, a - .08, a + .08, y - c * .98, y - c * .55, .1, .18, POST | BOTTOM); } } }
  if (st.corner === 'board') for (const [t, a, b, c] of [[s.turn0, 0, .12, at0], [s.turn1, s.len - .12, s.len, at1]] as const) if (t > .5 && s.len > 1 && !c) w.box(S.trim, a, b, site.base, rp.wallTop, 0, .025, FRONT | (a ? LEFT : RIGHT));
  if (st.corner === 'quoin' && !light) for (const [t, k, c] of [[s.turn0, 0, at0], [s.turn1, 1, at1]] as const) if (t > .7 && s.len > 3 && !c) { const h = .42, n = Math.min(40, Math.floor((rp.wallTop - st.cornice - site.floor - .7) / h)); for (let i = 0; i < n; i += 1) { const l = (i + k) % 2 ? .75 : .45, y = site.floor + .7 + i * h, a = k ? s.len - l : -.035, b = k ? s.len + .035 : l; if (p.openings.some(o => o.s0 < b && o.s1 > a && o.b < y + h && o.t > y)) continue; w.box(cut, a, b, y + .02, y + h - .02, 0, .035, FRONT | (k ? LEFT : RIGHT) | TOP | BOTTOM); } }
  if (st.brackets && !light && !flat && s.len > 3) { const o = rp.over[s.ring][s.i], y = rp.wallTop, d = Math.min(.72, o - .12), g = hidden(p, f, y), n = Math.min(40, Math.round((s.len - .8) / 1.75)); if (d > .3) for (let i = 0; i <= n; i++) { const c = .4 + ((s.len - .8) * i) / Math.max(1, n); if (g.some(q => c > q[0] - .2 && c < q[1] + .2)) continue; const a = c - .08, b = c + .08; w.box(S.trim, a, b, y - .16, y, 0, d, POST | BOTTOM); w.quad(S.trim, [a, y - .16, d * .8], [b, y - .16, d * .8], [b, y - .62, .02], [a, y - .62, .02], [0, -.5, 1]); for (const k of [a, b]) w.quad(S.trim, [k, y - .16, 0], [k, y - .16, d * .8], [k, y - .62, .02], [k, y - .62, .02], [k < c ? -1 : 1, 0, 0]); } }
  if (!s.blocked.length && s.len > 4 && !(p.street && st.ground?.win.kind === Win.Shop) && (st.gutters || (st.form === 'block' && s.len > 9)) && s.ring === 0) { // rain pipes: at bay lines on long walls, else at the corner
    const at = s.len > 15 && p.lines.length ? [p.lines[Math.floor(p.lines.length * .24)], ...(s.len > 34 ? [p.lines[Math.floor(p.lines.length * .77)]] : [])] : s.turn0 > .5 && s.i % 2 === 0 ? [.3] : []; for (const c0 of at) { const c = c0 + (st.piers ? st.piers.w / 2 + .1 : 0); if (p.openings.some(o => o.s0 < c + .12 && o.s1 > c - .12) || p.covers.some(q => q.s0 < c + .1 && q.s1 > c - .1)) continue; const top = rp.wallTop - (flat ? .35 : 0); w.box(S.metal, c - .045, c + .045, site.base, top, .04, .13, POST); if (!light) { w.box(S.metal, c - .13, c + .13, top - .34, top - .08, .02, .2, ALL & ~BACK); for (const y of [site.floor + 1.1, f.groundTop]) w.box(S.metal, c - .075, c + .075, y, y + .06, .02, .15, POST | TOP); } } }
  relief(m, w, site, st, f, p, rp, true); if (cut !== st.wall) m.tint[cut] = tint; m.shell = true;
}

/** Piers, sun shelves and fins: deep enough to change the outline of a wall, so the mid level draws them too. */
export function relief(m: MeshBuilder, w: Wall, site: Site, st: Style, f: Facade, p: SidePlan, rp: RoofPlan, near: boolean) {
  const s = p.side; if (st.form !== 'block' || s.blocked.length || s.len < 5) return; const flat = rp.kind === 'flat', top = rp.wallTop - (flat ? st.cornice : .02), shop = st.id === 'shopfront';
  if (st.piers && !p.loggia && (!shop || p.street)) { const { w: pw, d } = st.piers; for (const c of [...(s.turn0 > .5 ? [pw / 2] : []), ...p.lines, ...(s.turn1 > .5 ? [s.len - pw / 2] : [])]) { const a = c - pw / 2, b = c + pw / 2; if (p.openings.some(o => o.s0 < b + .03 && o.s1 > a - .03 && o.type !== 'balcony') || p.covers.some(q => q.s0 < b + .1 && q.s1 > a - .1)) continue; w.box(st.wall, a, b, shop && f.gh ? Math.min(f.groundTop, site.floor + 4.2) : near ? site.base : site.floor - .4, top, 0, d, shop ? POST | BOTTOM : near ? POST | TOP : POST); if (near && !shop) w.box(st.cut, a - .05, b + .05, f.groundTop - .16, f.groundTop + .12, 0, d + .05, ALL & ~BACK); } }
  if (st.shelf && s.len > 7) for (const b of p.bands) { if (b.win.kind === Win.Shop || b.win.kind === Win.Arcade || b.fh > 6 || b.n * b.bay < 2) continue; const d = st.shelf, a = b.s0 + .12, e = b.s0 + b.n * b.bay - .12; for (let i = 0; i < b.floors; i++) { const y = b.y0 + i * b.fh + b.sill + b.h + .12; if (y > top || y < site.floor + 2.2) continue; if (!near) { w.box(S.metal, a, e, y, y + .08, 0, d, TOP | BOTTOM); continue; } for (let k = 0; k < 4; k++) { const q = .1 + ((d - .16) * k) / 3; w.box(S.metal, a, e, y + .02, y + .07, q, q + .11, HOOP); } w.box(S.metal, a, e, y - .02, y + .1, d - .03, d, FRONT | BACK | TOP | BOTTOM); for (let j = 0; j <= b.n; j++) { const c = Math.min(e - .03, Math.max(a + .03, b.s0 + j * b.bay)); w.box(S.metal, c - .025, c + .025, y - .1, y + .1, 0, d, LEFT | RIGHT | BOTTOM); } } }
  if (st.blades && s.len > 7) for (const b of p.bands) { if (b.y0 < f.groundTop - .1 || b.win.kind === Win.Shop) continue; const y0 = b.y0 + .1, y1 = Math.min(top, b.y0 + b.fh * b.floors - .1), n = near ? Math.max(1, Math.round(b.bay / 1.6)) : 1; for (let i = 0; i <= b.n * n; i++) { const c = b.s0 + (i * b.bay) / n; if (i % n && b.win.kind !== Win.Ribbon && b.win.kind !== Win.Curtain) continue; w.box(S.metal, c - (near ? .04 : .07), c + (near ? .04 : .07), y0, y1, .02, .5, near ? POST | TOP | BOTTOM : LEFT | RIGHT); } }
}

/** Mid level: only what shows as light, shade or outline from 140 m. Flat parts stand at least 12 cm off the wall: the depth buffer cannot tell less at 650 m. */
export function trimMid(m: MeshBuilder, w: Wall, site: Site, st: Style, f: Facade, p: SidePlan, rp: RoofPlan) {
  const s = p.side; m.shell = false; w.cells = null; const tint = m.tint[st.cut]; if (st.cut !== st.wall) m.tint[st.cut] = st.trimTint;
  if (st.form === 'block' && s.len > 5) { const flat = rp.kind === 'flat', faces = FRONT | TOP; if (st.course && !m.cast && rp.wallTop - f.groundTop > 1.6 && s.len > 8) band(w, st.cut, s, f.groundTop - .13, f.groundTop + .11, .13, hidden(p, f, f.groundTop), FRONT); if (st.cornice && flat && s.len > 6) band(w, st.cut, s, rp.wallTop - st.cornice * .55, rp.wallTop, .2, hidden(p, f, rp.wallTop), faces | BOTTOM); }
  for (const o of p.openings) if (o.type === 'door' || o.type === 'garage' || o.type === 'shopdoor') { if (m.cast) continue; const glazed = o.type === 'shopdoor' || (o.type === 'door' && o.s1 - o.s0 > 1.3), slot = glazed ? S.metal : S.door, t = m.tint[slot]; if (glazed) m.tint[S.trim] = [46, 50, 54]; w.face(glazed ? S.trim : slot, o.s0, o.s1, o.b, o.t, .12); m.tint[S.trim] = st.trimTint; m.tint[slot] = t; } else if (o.type === 'balcony') balcony(w, st, o, false, p.openings.length > 90);
  relief(m, w, site, st, f, p, rp, false); if (st.cut !== st.wall) m.tint[st.cut] = tint; m.shell = true;
}

/** Slab with a rail. */
export function balcony(w: Wall, st: Style, o: Opening, near: boolean, light = false) {
  const kind = o.win.balcony ?? 'iron', small = o.arch, s0 = o.s0 - (small ? .3 : .35), s1 = o.s1 + (small ? .3 : .35), y = o.b - .06, d = small ? .8 : 1.35, h = 1.05, r = S.metal;
  if (!near && kind !== 'iron') { w.box(kind === 'solid' ? st.wall : S.trim, s0, s1, y - .18, y + h, 0, d, w.m.cast ? ALL & ~TOP : light ? FRONT | BOTTOM : POST | BOTTOM); return; }
  w.box(S.concrete, s0, s1, y - .18, y, 0, d, near ? ALL & ~BACK : light ? FRONT | BOTTOM : HOOP);
  if (kind !== 'iron') { const slot = kind === 'solid' ? st.wall : S.trim, a = kind === 'solid' ? 0 : .08, faces = near ? ALL & ~BOTTOM : POST; w.box(slot, s0, s1, y + a, y + h, d - .07, d, faces); w.box(slot, s0, s0 + .07, y + a, y + h, 0, d - .07, near ? LEFT | RIGHT | TOP : LEFT); w.box(slot, s1 - .07, s1, y + a, y + h, 0, d - .07, near ? LEFT | RIGHT | TOP : RIGHT); return; }
  if (!near) { w.face(r, s0, s1, y + h - .1, y + h, d - .01); return; }
  for (const [a, b] of [[y + h - .05, y + h], [y + .07, y + .11]]) { w.box(r, s0, s1, a, b, d - .06, d - .01, ALL & ~(LEFT | RIGHT)); w.box(r, s0, s0 + .04, a, b, 0, d - .06, LEFT | RIGHT | TOP); w.box(r, s1 - .04, s1, a, b, 0, d - .06, LEFT | RIGHT | TOP); }
  const n = Math.max(4, Math.round((s1 - s0) / .22)); for (let i = 0; i <= n; i++) { const c = s0 + .02 + ((s1 - s0 - .04) * i) / n, t = i === 0 || i === n ? .02 : .01; w.box(r, c - t, c + t, y, y + h - .05, d - .045, d - .025, FRONT | BACK); } for (let i = 1, k = Math.round(d / .22); i < k; i++) for (const s of [s0 + .02, s1 - .02]) w.box(r, s - .01, s + .01, y + .1, y + h - .05, (d * i) / k - .01, (d * i) / k + .01, LEFT | RIGHT);
}

/**
 * Walk-in arcade: arches in the outer wall, a paved corridor, and the real rooms behind it.
 * Draws the complete ground-storey surface of the side, so the shell stays closed.
 */
export function loggia(m: MeshBuilder | null, solid: SolidBuilder | null, w: Wall, site: Site, st: Style, p: SidePlan, light: boolean) {
  const L = p.loggia!, y0 = site.floor, arches = p.openings.filter(o => o.type === 'arch'), d0 = -LOGGIA_WALL, d1 = -L.depth;
  if (solid) { // piers, inner wall, floor, ceiling
    let s = 0; for (const a of [...arches].sort((x, y) => x.s0 - y.s0)) { solid.box(w, s, a.s0, site.base, L.y1, d0, 0); s = a.s1; } solid.box(w, s, p.side.len, site.base, L.y1, d0, 0);
    for (const a of arches) solid.quad(w, [a.s0, a.t, 0], [a.s1, a.t, 0], [a.s1, L.y1, 0], [a.s0, L.y1, 0]); solid.box(w, L.s0, L.s1, site.base, y0, d1, .35); solid.quad(w, [L.s0, y0, d1], [L.s1, y0, d1], [L.s1, L.y1, d1], [L.s0, L.y1, d1]); solid.quad(w, [L.s0, y0, d1], [L.s0, y0, 0], [L.s0, L.y1, 0], [L.s0, L.y1, d1]); solid.quad(w, [L.s1, y0, d1], [L.s1, y0, 0], [L.s1, L.y1, 0], [L.s1, L.y1, d1]); solid.quad(w, [L.s0, L.y1, d1], [L.s1, L.y1, d1], [L.s1, L.y1, 0], [L.s0, L.y1, 0]);
  }
  if (!m) return; const cells = w.cells, tint = m.tint[st.cut]; if (st.cut !== st.wall) m.tint[st.cut] = st.trimTint;
  for (const a of arches) throughArch(m, w, st.wall, st.cut, { ...a, b: y0 }, LOGGIA_WALL, light); // jambs and soffit between the two faces, then columns and hood
  wallPanels(w, st.wall, L.s0, L.s1, y0, L.y1, arches.map(a => ({ ...a, b: y0 })), d0, -1); // inner face of the arcade wall
  w.flat(S.stone, L.s0, L.s1, y0, d1, d0, 1); w.flat(st.wall, L.s0, L.s1, L.y1, d1, d0, -1); w.side(st.wall, L.s0, y0, L.y1, d1, d0, 1); w.side(st.wall, L.s1, y0, L.y1, d1, d0, -1);
  for (const a of arches) w.flat(S.stone, a.s0, a.s1, y0, d0, 0, 1);
  const inner = innerOpenings(site, st, p), back = new Wall(m, w.wx(0, d1), w.wz(0, d1), w.dx, w.dz); back.cells = cells; wallPanels(back, st.wall, L.s0, L.s1, y0, L.y1, inner); for (const o of inner) drawOpening(m, back, st, o, light);
  m.shell = false; w.box(S.stone, L.s0 - .3, L.s1 + .3, site.base, y0 - .002, 0, .35, FRONT | TOP | LEFT | RIGHT); if (!light) for (const a of arches) w.box(S.trim, a.s0 - .28, a.s0 - .12, L.y1 - .22, L.y1, d1, d0, LEFT | RIGHT | BOTTOM); m.shell = true; if (st.cut !== st.wall) m.tint[st.cut] = tint;
}
/** Doors and windows of the wall behind an arcade, one per arch. */
export function innerOpenings(site: Site, st: Style, p: SidePlan): Opening[] {
  const y0 = site.floor, arches = p.openings.filter(o => o.type === 'arch'), n = arches.length, top = p.loggia!.y1 - .3, win = { ...st.win, arch: false, pair: false }, mid = p.side === site.front ? Math.floor(n / 2) : 1; return arches.map((a, i): Opening => { const c = (a.s0 + a.s1) / 2, door = i % 4 === mid % 4, w = door ? 1.7 : Math.min(1.7, a.s1 - a.s0); return { type: door ? 'door' : 'window', s0: c - w / 2, s1: c + w / 2, b: door ? y0 : y0 + .85, t: door ? y0 + 2.6 : Math.min(top, y0 + 2.9), arch: false, win, rnd: a.rnd }; });
}

/** Steps down from the entrance floor to the ground, as wide as the porch. */
export function steps(m: MeshBuilder | null, solid: SolidBuilder | null, w: Wall, slot: number, s0: number, s1: number, y: number, d: number, ground: number, base: number, near: boolean) {
  const drop = y - ground, n = Math.min(9, Math.max(1, Math.ceil(drop / .17) - 1)), run = .32; if (drop < .1) return; for (let i = 1; i <= n; i++) { const t = y - (drop * i) / (n + 1); solid?.box(w, s0, s1, base, t, d, d + i * run); if (m && near) w.box(slot, s0, s1, ground - .3, t, d + (i - 1) * run, d + i * run, POST | TOP); } if (m && !near) w.quad(slot, [s0, y - .02, d], [s1, y - .02, d], [s1, ground, d + n * run], [s0, ground, d + n * run], [0, 1, .5]);
}

/** Steps in front of walk-in entrances and arcades. */
export function entranceSteps(m: MeshBuilder | null, solid: SolidBuilder | null, v: Vol, site: Site, ctx: Context, near: boolean) {
  if (!v.hollow || (v.what !== 'entrance' && v.what !== 'arcade')) return; const w = new Wall(m!, v.x, v.z, v.dx, v.dz), y = v.hollow.y0, wide = v.what === 'entrance', arches = v.sides[0].openings.filter(o => o.type === 'arch'), g = Math.min(...[v.s0 + .5, (v.s0 + v.s1) / 2, v.s1 - .5].map(s => ctx.height(w.wx(s, v.d1 + .3), w.wz(s, v.d1 + .3)))), a = wide && arches.length ? v.s0 + Math.min(...arches.map(o => o.s0)) - .35 : v.s0, b = wide && arches.length ? v.s0 + Math.max(...arches.map(o => o.s1)) + .35 : v.s1, shell = m?.shell ?? false; if (m) { m.shell = false; m.blank(1e4); }
  if (y - g < .1) { if (m && near) w.flat(S.stone, a, b, Math.max(g, y - .1) + .03, v.d1, v.d1 + .5, 1); } else steps(m, solid, w, S.stone, a, b, y, v.d1, g, site.base, near); if (m) m.shell = shell;
}

/** Front porch of a house with posts, slab and its own roof; a plain step elsewhere. */
export function porch(m: MeshBuilder | null, solid: SolidBuilder | null, w: Wall, site: Site, st: Style, p: SidePlan, rp: RoofPlan, ctx: Context, near = true) {
  const door = p.openings.find(o => o.type === 'door'); if (!door || (st.form !== 'house' && st.porch !== 'slab')) return; const c = (door.s0 + door.s1) / 2, y = site.floor, garage = p.openings.find(o => o.type === 'garage'), s = p.side, r = rng(site.hash ^ 0x3f0d);
  let lo = .05, hi = s.len - .05; if (garage) { if (garage.s0 > c) hi = Math.min(hi, garage.s0 - .1); else lo = Math.max(lo, garage.s1 + .1); } for (const q of p.covers) if (q.ground) { if (q.s0 > c) hi = Math.min(hi, q.s0 - .1); else if (q.s1 < c) lo = Math.max(lo, q.s1 + .1); }
  let half = st.porch === 'gable' ? r.range(1.4, 1.9) : st.porch === 'shed' ? r.range(1.6, 2.2) : Math.max(.9, (door.s1 - door.s0) / 2 + .35), s0 = Math.max(lo, c - half), s1 = Math.min(hi, c + half); const roofed = st.porch !== 'slab'; if (st.porch === 'shed' && r.chance(.62)) { s0 = Math.max(lo, c - r.range(2, 6)); s1 = Math.min(hi, c + r.range(2, 6)); } if (st.porch !== 'shed') { half = Math.min(c - s0, s1 - c); s0 = c - half; s1 = c + half; } if (s1 - s0 < 1.1) return; const W = s1 - s0;
  const d = roofed ? r.range(1.6, 2.3) : 1.3, g = ctx.height(w.wx(c, d), w.wz(c, d)), eave = Math.min(y + 2.5, rp.wallTop - .05), head = roofed && eave - y > 2.05; if (!near && !head && W < 2.6) return;
  solid?.box(w, s0, s1, site.base, y - .01, -.1, d); if (m) { m.shell = false; w.cells = null; w.box(S.concrete, s0, s1, Math.min(site.base, g - .3), y - .01, 0, d, near ? POST | TOP : FRONT | TOP); } steps(m, solid, w, S.concrete, Math.max(s0, c - 1.2), Math.min(s1, c + 1.2), y - .01, d, g, Math.min(site.base, g - .3), near);
  if (m && near && !m.cast && PORCH_USE.has(site.b.use)) { const q = door.s1 + .5 < hi ? door.s1 + .3 : door.s0 - .44, keep = m.tint[S.trim], room = m.room; m.tint[S.trim] = [206, 196, 172]; m.room = SIGN.porch; w.box(S.trim, q, q + .13, y + 1.8, y + 2.06, .04, .17, ALL & ~BACK); m.room = room; m.tint[S.trim] = [52, 48, 44]; w.box(S.trim, q - .02, q + .15, y + 2.06, y + 2.1, 0, .19, ALL & ~BACK); m.tint[S.trim] = keep; } // lamp beside the door, see porchlights.ts
  if (!head) { if (m) m.shell = true; return; }
  const thick = st.id === 'craftsman' ? .1 : .06, y1 = eave - .16, R = st.roof.slot === S.roofing ? S.shingle : st.roof.slot, n = Math.max(2, Math.round(W / 2.9) + 1), gable = st.porch === 'gable', slope = gable ? r.range(.42, .6) : Math.min(.3, Math.max(.12, (rp.wallTop + .15 - eave) / (d + .3)));
  const v: Vol = { what: 'porch', lod: 1, x: w.x, z: w.z, dx: w.dx, dz: w.dz, s0, s1, d0: 0, d1: d, y0: y, y1, faces: FRONT | LEFT | RIGHT, st: { ...st, cut: S.trim }, roof: { kind: gable ? 'front' : 'shed', slope, eave: .28, slot: R, tint: st.roof.tint, back: gable ? Math.min(3.5, Math.max(0, (eave + (W / 2 + .28) * slope - rp.y0) / Math.max(.2, rp.slope || 1))) : 0 }, sides: [], solid: true };
  if (solid) { for (let i = 0; i < n; i++) { const a = s0 + .1 + thick + ((W - .2 - thick * 2) * i) / (n - 1); solid.box(w, a - thick, a + thick, y, y1, d - .1 - thick * 2, d - .1); } volRoof(null, solid, w, v, 0); } if (!m) return;
  for (let i = 0; i < n; i++) { const a = s0 + .1 + thick + ((W - .2 - thick * 2) * i) / (n - 1), e = d - .1 - thick; const outer = i === 0 ? LEFT : i === n - 1 ? RIGHT : 0; w.box(S.trim, a - thick, a + thick, y, y1, e - thick, e + thick, near || m.cast ? POST | BACK : FRONT | outer); if (st.id === 'craftsman') { m.tint[S.brick] = st.plinth?.tint ?? [139, 101, 87]; w.box(S.brick, a - .24, a + .24, y, y + .85, e - .24, e + .24, near || m.cast ? ALL & ~BOTTOM : FRONT | outer); } }
  if (near) { w.box(S.trim, s0, s1, y1 - .2, y1, d - .24, d - .06, ALL & ~(LEFT | RIGHT)); w.box(S.trim, s0, s0 + .12, y1 - .2, y1, 0, d - .06, LEFT | RIGHT | BOTTOM); w.box(S.trim, s1 - .12, s1, y1 - .2, y1, 0, d - .06, LEFT | RIGHT | BOTTOM); if (W > 3.4 && y - g > .1 && r.chance(.5)) for (let i = 0; i < n - 1; i++) { const a = s0 + .1 + ((W - .2) * i) / (n - 1), b = s0 + .1 + ((W - .2) * (i + 1)) / (n - 1); if (a < c + .7 && b > c - .7) continue; for (const [q0, q1] of [[.82, .88], [.12, .17]]) w.box(S.trim, a, b, y + q0, y + q1, d - .19, d - .13, HOOP | BACK); const k = Math.round((b - a) / .16); for (let j = 1; j < k; j++) { const q = a + ((b - a) * j) / k; w.box(S.trim, q - .015, q + .015, y + .17, y + .82, d - .175, d - .145, FRONT | BACK); } } }
  volRoof(m, null, w, v, near ? 2 : 1); m.shell = true;
}

/** Concrete drive from the garage to the street, laid on the ground. */
/** Length of the driveway from a garage on this side to the street, 0 where there is none. */
export const driveLength = (site: Site, street: number) => (street > 15 || street < 1.5 || site.b.use === 'shed' ? 0 : Math.min(15, street + .6));
export function driveway(m: MeshBuilder, w: Wall, site: Site, p: SidePlan, ctx: Context, near: boolean) {
  const o = p.openings.find(q => q.type === 'garage'), s = p.side; const len = driveLength(site, s.street); if (!o || !len) return; const n = near ? Math.ceil(len / 1.3) : Math.ceil(len / 4), a = o.s0 - .15, b = o.s1 + .15, h = (q: number, d: number) => ctx.height(w.wx(q, d), w.wz(q, d)) + .045, keep = m.tint[S.concrete]; m.shell = false; m.tint[S.concrete] = [176, 171, 162]; w.cells = null;
  for (let i = 0; i < n; i++) { const d0 = (len * i) / n, d1 = (len * (i + 1)) / n, A = [a, h(a, d0), d0], B = [b, h(b, d0), d0], C = [b, h(b, d1), d1], D = [a, h(a, d1), d1]; w.quad(S.concrete, A, B, C, D, [0, 1, 0]); if (near) for (const [q, r, k] of [[A, D, -1], [B, C, 1]] as const) w.quad(S.concrete, q, r, [r[0], r[1] - .16, r[2]], [q[0], q[1] - .16, q[2]], [k, 0, 0]); } m.tint[S.concrete] = keep; m.shell = true;
}

// ── shop streets ──
const FASCIAS: RGB[] = [[52, 58, 62], [70, 92, 84], [122, 58, 50], [38, 52, 78], [196, 186, 164], [92, 72, 56], [150, 120, 70], [214, 208, 194]], LETTERS: RGB[] = [[232, 226, 210], [226, 200, 140], [40, 42, 44]], AWNINGS: RGB[] = [[122, 42, 42], [47, 74, 58], [39, 56, 79], [176, 138, 62], [138, 132, 120], [90, 47, 68], [168, 92, 60]];
interface Shop { a: number; b: number; door: number; name: string; board: RGB; letters: RGB; cloth: RGB; awning: 0 | 1 | 2; blade: boolean }
/** The ground floor of a street side, divided into shops of two to four bays. */
function shopsOf(site: Site, f: Facade, p: SidePlan): Shop[] {
  const r = rng(site.hash ^ Math.imul(p.side.i + 1, 977)), bays = p.bands.filter(b => b.win.kind === Win.Shop), out: Shop[] = []; if (!bays.length) return out; const doors = p.openings.filter(o => o.type === 'shopdoor').map(o => (o.s0 + o.s1) / 2).sort((a, b) => a - b), a = Math.min(...bays.map(b => b.s0)), e = Math.max(...bays.map(b => b.s0 + b.n * b.bay)); if (!doors.length) doors.push((a + e) / 2); void f;
  doors.forEach((d, i) => { const dark = r.int(FASCIAS.length), board = FASCIAS[dark]; out.push({ a: i ? (doors[i - 1] + d) / 2 : a, b: i < doors.length - 1 ? (d + doors[i + 1]) / 2 : e, door: d, name: shopName(r), board, letters: board[0] > 140 ? LETTERS[2] : LETTERS[r.int(2)], cloth: r.pick(AWNINGS), awning: (r.chance(.55) ? 1 + +r.chance(.3) : 0) as Shop['awning'], blade: r.chance(.6) }); }); return out;
}
export function shopfront(m: MeshBuilder, w: Wall, site: Site, st: Style, f: Facade, p: SidePlan, near: boolean) {
  m.shell = false; w.cells = null; const shops = shopsOf(site, f, p), y0 = site.floor, y = f.groundTop, sill = Math.min(y - .16, y0 + 4.1), keep = m.tint.slice(), clothKeep = m.tint[S.fabric], room = m.room;
  for (const s of shops) { // SIGN: lit at night, see WALL_CODE in materials.ts
    if (s.b - s.a < 2) continue; m.tint[S.trim] = s.board; m.room = SIGN.board; w.box(S.trim, s.a + .08, s.b - .08, sill - .62, sill - .02, 0, near ? .11 : .15, near ? ALL & ~BACK : FRONT | BOTTOM); m.room = room;
    if (near) { m.tint[S.trim] = shade(s.board, 1.18); w.box(S.trim, s.a + .04, s.b - .04, sill - .02, sill + .06, 0, .2, ALL & ~BACK); m.tint[S.trim] = s.letters; let h = .34; const L = s.b - s.a - .7; h = Math.min(h, (h * L) / textWidth(s.name, h)); m.room = SIGN.letters; text(w, S.trim, s.name, (s.a + s.b) / 2, sill - .32 - h / 2, h, .125); m.room = room; m.tint[S.trim] = st.trimTint; for (const q of [s.a, s.b]) { if (p.openings.some(o => o.s0 < q + .2 && o.s1 > q - .2)) continue; w.box(st.cut, q - .17, q + .17, Math.min(site.base, y0), sill - .02, 0, .14, POST); w.box(st.cut, q - .22, q + .22, y0 - .1, y0 + .42, 0, .19, POST | TOP); w.box(st.cut, q - .22, q + .22, sill - .26, sill - .02, 0, .2, ALL & ~BACK); } }
    if (s.awning) { m.tint[S.fabric] = s.cloth; const d = 1.25, t = sill - .66, h = .62; for (const b of p.bands) { if (b.win.kind !== Win.Shop) continue; for (let i = 0; i < b.n; i++) { const a = b.s0 + i * b.bay + .14, e = a + b.bay - .28, c = (a + e) / 2; if (b.win.split || c < s.a || c > s.b || p.side.blocked.length && !p.openings.some(o => o.s0 < c && o.s1 > c)) continue; awning(w, a, e, t, d, h, s.awning === 2, near); } } }
    if (s.blade && s.b - s.a > 3) { const q = s.b - .5, by = sill + (f.floors ? .15 : -1.5), hang = f.floors ? 0 : .1; if (by + .9 < f.ceiling + .6 && by > y0 + 2.3 && !p.covers.some(c => c.upper && c.s0 < q + .3 && c.s1 > q - .3)) { const x = new Wall(m, w.wx(q, 0), w.wz(q, 0), w.nx, w.nz); m.tint[S.trim] = s.board; m.tint[S.metal] = [44, 46, 48]; x.box(S.metal, 0, 1.05, by + .82, by + .87, -.02, .02, near ? ALL & ~LEFT : FRONT | BACK); m.room = SIGN.board; x.box(S.trim, .28, 1, by, by + .72, -.035, .035, near ? ALL : FRONT | BACK); m.room = SIGN.letters; if (near) { m.tint[S.trim] = s.letters; for (const k of [-1, 1]) { const z = new Wall(m, x.wx(k > 0 ? 0 : 1.28, 0), x.wz(k > 0 ? 0 : 1.28, 0), x.dx * k, x.dz * k); text(z, S.trim, s.name[0], .64, by + .16, .4, .045); } for (const g of [.36, .92]) x.box(S.metal, g - .01, g + .01, by + .72, by + .82, -.01, .01, POST | BACK); } m.room = room; void hang; } }
  }
  m.tint = keep; m.tint[S.fabric] = clothKeep; m.shell = true;
}
function awning(w: Wall, a: number, e: number, y: number, d: number, h: number, round: boolean, near: boolean) {
  const n = round ? 3 : 1, at = (i: number) => { if (!round) return [y - h * i, .02 + (d - .02) * i]; const t = (Math.PI / 2) * (i / n); return [y - h * (1 - Math.cos(t)), .02 + (d - .02) * Math.sin(t)]; };
  for (let i = 0; i < n; i++) { const [y0, d0] = at(i), [y1, d1] = at(i + 1); w.quad(S.fabric, [a, y0, d0], [e, y0, d0], [e, y1, d1], [a, y1, d1], [0, w.m.cast ? -1 : 1, w.m.cast ? -.7 : .7]); if (near) for (const k of [a, e]) w.quad(S.fabric, [k, y0, d0], [k, y1, d1], [k, y - h, d1], [k, y - h, d0], [k === a ? -1 : 1, 0, 0]); }
  w.box(S.fabric, a, e, y - h - .22, y - h, d - .012, d, w.m.cast ? FRONT | BACK : FRONT); if (near) for (const k of [a + .03, e - .03]) w.box(S.metal, k - .012, k + .012, y - h - .02, y - h + .01, 0, d, LEFT | RIGHT | BOTTOM);
}
/** Yard side of shops and offices: roller door, condensers, a duct up the wall, meters. */
export function yardSide(m: MeshBuilder, w: Wall, site: Site, st: Style, f: Facade, p: SidePlan, rp: RoofPlan, near: boolean) {
  const s = p.side; if (p.street || s === site.front || s.len < 7 || s.blocked.length || !/shopfront|office|medical|academic|school/.test(st.id)) return; const r: Rng = rng(site.hash ^ Math.imul(s.i + 3, 7351)); if (!r.chance(.6)) return; m.shell = false; w.cells = null; const keep = m.tint.slice(), free = (a: number, b: number, y0: number, y1: number) => !p.openings.some(o => o.s0 < b && o.s1 > a && o.b < y1 && o.t > y0) && !p.covers.some(c => c.s0 < b && c.s1 > a), lines = p.lines.length ? p.lines : [s.len / 2], y0 = site.floor;
  const c = lines[r.int(lines.length)]; if (free(c - .36, c + .36, y0 + 2, rp.wallTop)) { m.tint[S.metal] = [160, 164, 166]; const t = rp.wallTop + .7; w.box(S.metal, c - .3, c + .3, y0 + 2.4, t, .06, .56, near ? POST | TOP | BOTTOM : POST | TOP); w.box(S.metal, c - .3, c + .3, t, t + .5, -.9, .56, near ? ALL & ~BOTTOM : FRONT | TOP | LEFT | RIGHT); if (near) for (let y = y0 + 3.4; y < t; y += 1.5) w.box(S.metal, c - .34, c + .34, y, y + .06, .04, .6, POST | TOP | BOTTOM); }
  if (near) {
    for (let i = 0; i < 3; i++) { const q = r.range(1, s.len - 1), h = r.chance(.5) ? y0 + .3 : y0 + 2.6; if (!free(q - .5, q + .5, h, h + .8) || Math.abs(q - c) < .9) continue; m.tint[S.metal] = [204, 204, 198]; w.box(S.metal, q - .42, q + .42, h, h + .66, .1, .44, ALL & ~BACK); m.tint[S.metal] = [70, 72, 74]; w.box(S.metal, q - .27, q + .27, h + .08, h + .58, .44, .455, FRONT | TOP); w.box(S.metal, q - .36, q - .31, h - .12, h, .02, .46, POST | BOTTOM); w.box(S.metal, q + .31, q + .36, h - .12, h, .02, .46, POST | BOTTOM); w.box(S.metal, q + .46, q + .49, h + .3, rp.wallTop, .02, .05, POST); }
    const g = r.range(.8, s.len - .8); if (free(g - .6, g + .6, y0, y0 + 1.9)) { m.tint[S.metal] = [126, 132, 128]; w.box(S.metal, g - .5, g + .05, y0 + .5, y0 + 1.7, 0, .24, ALL & ~BACK); w.box(S.metal, g + .15, g + .45, y0 + .9, y0 + 1.5, 0, .16, ALL & ~BACK); w.box(S.metal, g - .25, g - .19, y0 - .3, y0 + .5, .04, .1, POST); w.box(S.metal, g + .28, g + .34, y0 + 1.5, y0 + 4, .03, .08, POST); }
  } m.tint = keep; m.shell = true;
}

/** Flat entrance canopy of offices and laboratories. */
export function canopies(m: MeshBuilder, w: Wall, site: Site, st: Style, f: Facade, p: SidePlan, near: boolean) {
  if (!st.canopy || p.loggia || p.side !== site.front && !near && !m.cast) return; m.shell = false; w.cells = null; for (const o of p.openings) if (o.type === 'door' && f.ceiling - o.t > .35 && !p.covers.some(c => c.ground && c.s0 < o.s1 && c.s1 > o.s0)) { const main = p.side === site.front, c = (o.s0 + o.s1) / 2, h = Math.min(main ? 2.2 : 1.2, c, p.side.len - c), d = main ? 1.9 : 1.1; w.box(S.metal, c - h, c + h, o.t + .12, o.t + (main ? .34 : .22), 0, d, near || m.cast ? ALL & ~BACK : ALL & ~BACK & ~BOTTOM); if (near && main) { w.box(S.metal, c - h - .04, c + h + .04, o.t + .3, o.t + .4, 0, d + .04, ALL & ~BACK); for (const k of [-1, 1]) w.quad(S.metal, [c + k * h * .8 - .02, o.t + 1.3, 0], [c + k * h * .8 + .02, o.t + 1.3, 0], [c + k * h * .8 + .02, o.t + .36, d - .2], [c + k * h * .8 - .02, o.t + .36, d - .2], [0, 1, .3]); } } m.shell = true;
}
export function solidCanopy(q: SolidBuilder, w: Wall, site: Site, st: Style, f: Facade, p: SidePlan) { if (st.canopy && !p.loggia && p.side === site.front) for (const o of p.openings) if (o.type === 'door' && f.ceiling - o.t > .35 && !p.covers.some(c => c.ground && c.s0 < o.s1 && c.s1 > o.s0)) { const c = (o.s0 + o.s1) / 2, h = Math.min(2.2, c, p.side.len - c); q.box(w, c - h, c + h, o.t + .12, o.t + .34, 0, 1.9); } }

/** Upright slab with an outline, standing on the wall. */
export function plate(m: MeshBuilder, p: Plate, st: Style, level: 0 | 1 | 2) {
  const s = p.side, w = new Wall(m, s.x, s.z, s.dx, s.dz), n = p.pts.length / 2, keep = m.tint.slice(), P = p.pts; m.shell = false; m.blank(1e4); m.tint[p.slot] = p.tint; if (st.cut !== p.slot) m.tint[st.cut] = st.trimTint;
  // the outline is symmetrical: strips between left and right points of the same height keep the faces convex
  const c = P.reduce((a, v, i) => (i % 2 ? a : a + v / n), 0), half: number[][] = []; for (let i = 0; i < n; i++) if (P[i * 2] >= c - 1e-6) half.push([P[i * 2] - c, P[i * 2 + 1]]); half.sort((a, b) => a[1] - b[1] || b[0] - a[0]); for (let i = 1; i < half.length; i++) { const [a, y0] = half[i - 1], [b, y1] = half[i]; if (y1 - y0 < 1e-3) continue; for (const [d, dir] of [[p.d1, 1], [p.d0, -1]] as const) w.quad(p.slot, [c - a, y0, d], [c + a, y0, d], [c + b, y1, d], [c - b, y1, d], [0, 0, dir]); }
  for (let i = 0; i < n - 1; i++) { const ax = P[i * 2], ay = P[i * 2 + 1], bx = P[i * 2 + 2], by = P[i * 2 + 3], t = level === 2 ? .07 : 0, nx = by - ay, ny = ax - bx, l = Math.hypot(nx, ny); if (l < .02) continue; const ux = (nx / l) * t, uy = (ny / l) * t; w.quad(st.cut, [ax, ay + uy, p.d0 - t], [bx, by + uy, p.d0 - t], [bx + ux, by + uy, p.d1 + t], [ax + ux, ay + uy, p.d1 + t], [nx, ny + .001, 0]); if (t) w.quad(st.cut, [ax + ux, ay + uy, p.d1 + t], [bx + ux, by + uy, p.d1 + t], [bx - ux * 1.6, by - uy * 1.6, p.d1 + t], [ax - ux * 1.6, ay - uy * 1.6, p.d1 + t], [0, 0, 1]); }
  if (p.eye && level) { const [s0, y, r] = p.eye, k = level === 2 ? 12 : 8, ring: number[] = [], o = { s0: s0 - r, s1: s0 + r, b: y - r, t: y + r }; void o; void arcPoints; for (let i = 0; i < k; i++) { const a = (i / k) * 6.28319, b = ((i + 1) / k) * 6.28319; ring.push(s0 + Math.cos(a) * r, y + Math.sin(a) * r); if (level === 2) w.quad(st.cut, [s0 + Math.cos(a) * r, y + Math.sin(a) * r, p.d1 + .05], [s0 + Math.cos(b) * r, y + Math.sin(b) * r, p.d1 + .05], [s0 + Math.cos(b) * r * 1.3, y + Math.sin(b) * r * 1.3, p.d1 + .05], [s0 + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3, p.d1 + .05], [0, 0, 1]); } m.tint[S.trim] = [38, 42, 46]; w.fan(S.trim, ring, p.d1 + .03); }
  m.tint = keep; m.shell = true;
}

/** Steel stair against a wall: one flight per storey, a landing and a door at each. */
export function stairs(m: MeshBuilder | null, q: SolidBuilder | null, x: Stairs, st: Style, near: boolean) {
  const w = new Wall(m!, x.side.x, x.side.z, x.side.dx, x.side.dz), W = 1.25, L = 1.3, keep = m?.tint.slice(); if (m) { m.shell = false; m.blank(1e4); m.tint[S.metal] = x.tint; }
  for (let i = 0; i + 1 < x.levels.length; i++) { const up = i % 2 === 0, y0 = x.levels[i], y1 = x.levels[i + 1], a = x.s0 + L, b = x.s1 - L, from = up ? a : b, to = up ? b : a, l0 = up ? b : x.s0, l1 = up ? x.s1 : a, d0 = up ? .12 : W + .2, d1 = d0 + W, D = W * 2 + .3;
    if (q) { q.quad(w, [from, y0, d0], [to, y1, d0], [to, y1, d1], [from, y0, d1]); q.box(w, l0, l1, y1 - .12, y1, .02, D); for (const d of [D - .04]) q.quad(w, [l0, y1, d], [l1, y1, d], [l1, y1 + 1, d], [l0, y1 + 1, d]); }
    if (!m) continue; w.box(S.metal, l0, l1, y1 - .12, y1, .02, D, near ? ALL & ~BACK : HOOP | LEFT | RIGHT); for (const d of [d0, d1]) for (const k of near ? [-1, 1] : [1]) w.quad(S.metal, [from, y0 - .1, d], [to, y1 - .1, d], [to, y1 + .16, d], [from, y0 + .16, d], [0, 0, k]);
    if (near) { const n = Math.max(6, Math.round((y1 - y0) / .19)); for (let j = 1; j < n; j++) { const s = from + ((to - from) * j) / n, y = y0 + ((y1 - y0) * j) / n, e = Math.abs(to - from) / n; w.box(S.metal, s - e * .55, s + e * .55, y - .04, y, d0, d1, TOP | BOTTOM | (up ? LEFT : RIGHT)); } } else w.quad(S.metal, [from, y0, d0], [to, y1, d0], [to, y1, d1], [from, y0, d1], [0, m.cast ? -1 : 1, 0]);
    for (const d of near ? [d0 + .02, d1 - .02] : [d1 - .02]) for (const h of near ? [1, .55] : [1]) w.quad(S.metal, [from, y0 + h, d], [to, y1 + h, d], [to, y1 + h + .05, d], [from, y0 + h + .05, d], [0, 0, 1]); w.box(S.metal, l0, l1, y1 + .98, y1 + 1.04, D - .05, D, near ? HOOP | BACK : FRONT); const end = up ? x.s1 - .04 : x.s0; w.box(S.metal, end, end + .04, y1 + .98, y1 + 1.04, 0, D, LEFT | RIGHT); if (near) { for (let j = 0; j <= 5; j++) { const s = l0 + ((l1 - l0) * j) / 5; w.box(S.metal, s - .012, s + .012, y1, y1 + 1, D - .04, D - .016, FRONT | BACK); const d = (D * j) / 5; w.box(S.metal, end + .01, end + .03, y1, y1 + 1, d - .012, d + .012, LEFT | RIGHT); } w.box(S.door, (l0 + l1) / 2 - .45, (l0 + l1) / 2 + .45, y1, y1 + 2.1, 0, .04, POST | TOP); }
    for (const s of [l0 + .06, l1 - .06]) { w.box(S.metal, s - .05, s + .05, i ? y0 : y0 - .3, y1 - .12, D - .12, D - .02, POST); q?.box(w, s - .05, s + .05, i ? y0 : y0 - .3, y1 - .12, D - .12, D - .02); }
  }
  if (m) { m.tint = keep!; m.shell = true; } void st; void post;
}
