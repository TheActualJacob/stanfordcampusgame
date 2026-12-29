/** Everything that sticks out of, or into, the plain walls: mouldings, arcades, porches, awnings, chimneys, roof machines. */
import { rng } from '../../core/rng';
import { BACK, BOTTOM, FRONT, LEFT, RIGHT, TOP, Wall, type MeshBuilder, type SolidBuilder } from './mesh';
import { edgeDist } from './poly';
import { deckSpot, wallOf, type RoofPlan } from './roof';
import { drawOpening, hood, untangle, wallPanels } from './openings';
import { LOGGIA_WALL, type Facade, type Opening, type SidePlan } from './facade';
import type { Context, Side, Site } from './site';
import type { Style } from './styles';
import { S, Win } from './types';

const ends = (s: Side, d: number) => [s.turn0 > .5 ? -d : 0, s.len + (s.turn1 > .5 ? d : 0)] as const;
/** Horizontal moulding along a side, mitre-free: it runs past outward corners by its own depth. */
function band(w: Wall, slot: number, s: Side, y0: number, y1: number, d: number, gaps: Opening[] = []) {
  const [a, b] = ends(s, d); let at = a; const cut = gaps.filter(o => o.b < y1 && o.t > y0).sort((p, q) => p.s0 - q.s0); const piece = (p: number, q: number) => { if (q - p > .02) w.box(slot, p, q, y0, y1, 0, d, FRONT | TOP | BOTTOM | LEFT | RIGHT); };
  for (const o of cut) { piece(at, o.s0 - .12); at = o.s1 + .12; } piece(at, b);
}

export function trimSide(m: MeshBuilder, w: Wall, site: Site, st: Style, f: Facade, p: SidePlan, rp: RoofPlan, light: boolean) {
  const s = p.side, solid = p.openings.filter(o => o.type !== 'window' && o.type !== 'balcony'); if (s.len < .5) return; m.shell = false;
  if (st.plinth && s.len > .8) { const y = site.floor + st.plinth.h; m.tint[st.plinth.slot] = st.plinth.tint; band(w, st.plinth.slot, s, Math.min(site.base, y - .2), y, .06, solid.length ? solid : p.openings.filter(o => o.b < y)); m.tint[st.wall] = st.wallTint; }
  if (st.course && rp.wallTop - f.groundTop > 1.6) band(w, S.trim, s, f.groundTop - .11, f.groundTop + .11, .07, p.openings.filter(o => o.t > f.groundTop - .11 && o.b < f.groundTop + .11));
  if (st.cornice) { const y = rp.wallTop, c = st.cornice; band(w, S.trim, s, y - c * .55, y - (rp.kind === 'flat' ? 0 : .001), rp.kind === 'flat' ? .2 : .09); band(w, S.trim, s, y - c, y - c * .55, rp.kind === 'flat' ? .1 : .05); if (!light && rp.kind === 'flat' && st.id === 'shopfront' && s.len > 3 && p.street) { const n = Math.min(60, Math.floor(s.len / .55)); for (let i = 0; i < n; i++) { const a = (s.len * (i + .5)) / n; w.box(S.trim, a - .08, a + .08, y - c * .98, y - c * .55, .1, .18, FRONT | LEFT | RIGHT | BOTTOM); } } }
  if (st.corner === 'board') for (const [t, a, b] of [[s.turn0, 0, .12], [s.turn1, s.len - .12, s.len]] as const) if (t > .5 && s.len > 1) w.box(S.trim, a, b, site.base, rp.wallTop, 0, .025, FRONT | (a ? LEFT : RIGHT));
  if (st.corner === 'quoin' && !light) for (const [t, k] of [[s.turn0, 0], [s.turn1, 1]] as const) if (t > .7 && s.len > 3) { const h = .42, n = Math.min(40, Math.floor((rp.wallTop - st.cornice - site.floor - .7) / h)); for (let i = 0; i < n; i += 1) { const l = (i + k) % 2 ? .75 : .45, y = site.floor + .7 + i * h, a = k ? s.len - l : -.035, b = k ? s.len + .035 : l; if (p.openings.some(o => o.s0 < b && o.s1 > a && o.b < y + h && o.t > y)) continue; w.box(S.trim, a, b, y + .02, y + h - .02, 0, .035, FRONT | (k ? LEFT : RIGHT) | TOP | BOTTOM); } }
  if (st.gutters && s.turn0 > .5 && s.len > 4 && !s.blocked.length && (s.i % 2 === 0)) { const c = .3; if (!p.openings.some(o => o.s0 < c + .1)) w.box(S.metal, c - .04, c + .04, site.base, rp.wallTop, .03, .11, FRONT | LEFT | RIGHT); }
  m.shell = true;
}

/**
 * Walk-in arcade: arches in the outer wall, a paved corridor, and the real rooms behind it.
 * Draws the complete ground-storey surface of the side, so the shell stays closed.
 */
export function loggia(m: MeshBuilder | null, solid: SolidBuilder | null, w: Wall, site: Site, st: Style, p: SidePlan, light: boolean) {
  const L = p.loggia!, y0 = site.floor, arches = p.openings.filter(o => o.type === 'arch'), d0 = -LOGGIA_WALL, d1 = -L.depth;
  if (solid) { // piers, inner wall, floor, ceiling
    let s = 0; for (const a of [...arches].sort((x, y) => x.s0 - y.s0)) { solid.box(w, s, a.s0, site.base, L.y1, d0, 0); s = a.s1; } solid.box(w, s, p.side.len, site.base, L.y1, d0, 0);
    for (const a of arches) solid.quad(w, [a.s0, a.t, 0], [a.s1, a.t, 0], [a.s1, L.y1, 0], [a.s0, L.y1, 0]); solid.box(w, L.s0, L.s1, site.base, y0, d1, .35); solid.quad(w, [L.s0, y0, d1], [L.s1, y0, d1], [L.s1, L.y1, d1], [L.s0, L.y1, d1]); solid.quad(w, [L.s0, y0, d1], [L.s0, y0, 0], [L.s0, L.y1, 0], [L.s0, L.y1, d1]); solid.quad(w, [L.s1, y0, d1], [L.s1, y0, 0], [L.s1, L.y1, 0], [L.s1, L.y1, d1]);
  }
  if (!m) return;
  for (const a of arches) { // through-arches: jambs and soffit between the two faces, then columns and hood
    const one: Opening = { ...a, b: y0 }; const { spring } = reveals(w, st.wall, one, d0); m.shell = false; if (!light) { hood(w, one, .3, .05); w.box(S.trim, a.s0 - .2, a.s0 + .05, spring - .22, spring, d0 - .04, .05); w.box(S.trim, a.s1 - .05, a.s1 + .2, spring - .22, spring, d0 - .04, .05); } m.shell = true;
  }
  wallPanels(w, st.wall, L.s0, L.s1, y0, L.y1, arches.map(a => ({ ...a, b: y0 })), d0, -1); // inner face of the arcade wall
  w.flat(S.stone, L.s0, L.s1, y0, d1, d0, 1); w.flat(st.wall, L.s0, L.s1, L.y1, d1, d0, -1); w.side(st.wall, L.s0, y0, L.y1, d1, d0, 1); w.side(st.wall, L.s1, y0, L.y1, d1, d0, -1);
  for (const a of arches) w.flat(S.stone, a.s0, a.s1, y0, d0, 0, 1);
  const inner = innerOpenings(site, st, p), back = new Wall(m, w.wx(0, d1), w.wz(0, d1), w.dx, w.dz); wallPanels(back, st.wall, L.s0, L.s1, y0, L.y1, inner); for (const o of inner) drawOpening(m, back, st, o, light);
  m.shell = false; w.box(S.stone, L.s0 - .3, L.s1 + .3, site.base, y0 - .002, 0, .35, FRONT | TOP | LEFT | RIGHT); m.shell = true;
}
function reveals(w: Wall, slot: number, o: Opening, d: number) { const r = (o.s1 - o.s0) / 2, rise = Math.min(r, (o.t - o.b) * .62), spring = o.t - rise, c = (o.s0 + o.s1) / 2, N = 8; w.side(slot, o.s0, o.b, spring, d, 0, 1); w.side(slot, o.s1, o.b, spring, d, 0, -1); const q = (i: number) => { const a = (Math.PI * i) / N; return [i === N ? o.s0 : i ? c + Math.cos(a) * r : o.s1, i === 0 || i === N ? spring : spring + Math.sin(a) * rise]; }; for (let i = 0; i < N; i++) { const a = q(i), b = q(i + 1); w.quad(slot, [a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], d], [a[0], a[1], d], [c - (a[0] + b[0]) / 2, spring - .01 - (a[1] + b[1]) / 2, 0]); } return { spring }; }
/** Doors and windows of the wall behind an arcade, one per arch. */
export function innerOpenings(site: Site, st: Style, p: SidePlan): Opening[] {
  const y0 = site.floor, arches = p.openings.filter(o => o.type === 'arch'), n = arches.length, top = p.loggia!.y1 - .3, win = { ...st.win, arch: false }, mid = p.side === site.front ? Math.floor(n / 2) : 1; return arches.map((a, i): Opening => { const c = (a.s0 + a.s1) / 2, door = i % 4 === mid % 4, w = door ? 1.7 : Math.min(1.7, a.s1 - a.s0); return { type: door ? 'door' : 'window', s0: c - w / 2, s1: c + w / 2, b: door ? y0 : y0 + .85, t: door ? y0 + 2.6 : Math.min(top, y0 + 2.9), arch: false, win, rnd: a.rnd }; });
}

/** Front porch of a house with posts, slab and its own little roof. */
export function porch(m: MeshBuilder | null, solid: SolidBuilder | null, w: Wall, site: Site, st: Style, p: SidePlan, rp: RoofPlan, ctx: Context) {
  const door = p.openings.find(o => o.type === 'door'); if (!door || st.form !== 'house' && st.porch !== 'slab') return; const c = (door.s0 + door.s1) / 2, y = site.floor, garage = p.openings.find(o => o.type === 'garage'), s = p.side;
  let half = st.porch === 'gable' ? 1.45 : st.porch === 'shed' ? 1.9 : Math.max(.9, (door.s1 - door.s0) / 2 + .35); half = Math.min(half, c - .05, s.len - c - .05); if (garage) half = Math.min(half, Math.max(garage.s0 - c, c - garage.s1) - .1); if (half < .55) return;
  const d = st.porch === 'slab' ? 1.3 : 1.7, s0 = c - half, s1 = c + half, g = ctx.height(w.wx(c, d), w.wz(c, d)), drop = y - g; solid?.box(w, s0, s1, site.base, y - .01, -.1, d);
  const steps = Math.min(8, Math.ceil(drop / .19) - 1); if (solid) { for (let i = 1; i <= steps; i++) solid.box(w, s0, s1, site.base, y - .01 - (drop * i) / (steps + 1), d, d + i * .3); } if (!m) return; m.shell = false;
  w.box(S.concrete, s0, s1, Math.min(site.base, g - .3), y - .01, 0, d, FRONT | LEFT | RIGHT | TOP); for (let i = 1; i <= steps; i++) w.box(S.concrete, s0, s1, g - .3, y - .01 - (drop * i) / (steps + 1), d + (i - 1) * .3, d + i * .3, FRONT | LEFT | RIGHT | TOP);
  const eave = Math.min(y + 2.5, rp.wallTop - .05); if (st.porch !== 'slab' && eave - y > 2.05) {
    const thick = st.id === 'craftsman' ? .2 : .1; for (const a of [s0 + .1, s1 - .1 - thick]) { w.box(S.trim, a, a + thick, y, eave - .18, d - .1 - thick, d - .1); if (st.id === 'craftsman') w.box(S.brick, a - .1, a + thick + .1, y, y + .85, d - .2 - thick, d); } w.box(S.trim, s0, s1, eave - .18, eave, d - .28, d - .05); w.box(S.trim, s0, s0 + .12, eave - .18, eave, 0, d - .28); w.box(S.trim, s1 - .12, s1, eave - .18, eave, 0, d - .28); w.flat(S.trim, s0, s1, eave - .001, 0, d, -1);
    const R = st.roof.slot === S.roofing ? S.shingle : st.roof.slot, o = .25; m.tint[S.shingle] = st.roof.tint;
    if (st.porch === 'gable') { const h = half * .5, back = -Math.min(2.5, h / Math.max(.2, rp.slope || 1)); for (const k of [-1, 1]) { const e = c + k * (half + o), ye = eave - o * .5; w.quad(R, [c, eave + h, back], [c, eave + h, d + o], [e, ye, d + o], [e, ye, back], [k * .5, 1, 0]); w.quad(S.trim, [c, eave + h - .14, back], [c, eave + h - .14, d + o], [e, ye - .14, d + o], [e, ye - .14, back], [-k * .5, -1, 0]); w.quad(S.trim, [c, eave + h - .14, d + o], [e, ye - .14, d + o], [e, ye, d + o], [c, eave + h, d + o], [0, 0, 1]); w.box(S.trim, Math.min(e, e - k * .01), Math.max(e, e - k * .01), ye - .14, ye, 0, d + o, k < 0 ? LEFT : RIGHT); } w.fan(st.wall, [s0, eave, s1, eave, c, eave + h - .1], d - .06); }
    else { const h = Math.min(.55, rp.wallTop + .1 - eave + .2), ye = eave + .02; w.quad(R, [s0 - o, ye + h, 0], [s1 + o, ye + h, 0], [s1 + o, ye, d + o], [s0 - o, ye, d + o], [0, 1, .2]); w.box(S.trim, s0 - o, s1 + o, ye - .14, ye, d + o - .03, d + o, FRONT | BACK | BOTTOM); for (const k of [s0 - o, s1 + o]) w.quad(S.trim, [k, ye - .14, d + o], [k, ye, d + o], [k, ye + h, 0], [k, ye + h - .14, 0], [k < c ? -1 : 1, 0, 0]); w.quad(S.trim, [s0 - o, ye + h - .14, 0], [s1 + o, ye + h - .14, 0], [s1 + o, ye - .14, d + o], [s0 - o, ye - .14, d + o], [0, -1, 0]); }
  }
  m.shell = true;
}

/** Shop awnings and flat entrance canopies. */
export function entrances(m: MeshBuilder, w: Wall, site: Site, st: Style, f: Facade, p: SidePlan) {
  m.shell = false;
  if (st.awning && p.street) { const r = rng(site.hash ^ (p.side.i * 977)); for (const b of p.bands) if (b.win.kind === Win.Shop) for (let i = 0; i < b.n; i++) { if (!r.chance(.75)) continue; const a = b.s0 + i * b.bay + .15, e = b.s0 + (i + 1) * b.bay - .15, c = (a + e) / 2; if (!p.openings.some(o => o.b < site.floor + 1 && o.s0 < c && o.s1 > c)) continue; const y = Math.min(b.y0 + b.sill + b.h + .25, f.groundTop - .1), d = 1.15, h = .75;
    for (const [v, n] of [[0, 1], [-.02, -1]] as const) w.quad(S.fabric, [a, y + v, .02], [e, y + v, .02], [e, y - h + v, d], [a, y - h + v, d], [0, n, n * .6]); w.box(S.fabric, a, e, y - h - .24, y - h, d - .015, d, FRONT | BACK); for (const k of [a, e]) for (const n of [-1, 1]) w.quad(S.fabric, [k, y, .02], [k, y - h, d], [k, y - h - .001, .02], [k, y - h - .001, .02], [n, 0, 0]); } }
  if (st.canopy && p.side === site.front && !p.loggia) { const o = p.openings.find(q => q.type === 'door'); if (o && f.ceiling - o.t > .35) { const c = (o.s0 + o.s1) / 2, h = Math.min(2.1, c, p.side.len - c); w.box(S.metal, c - h, c + h, o.t + .12, o.t + .32, 0, 1.9); for (const k of [-1, 1]) w.quad(S.metal, [c + k * h * .8 - .02, o.t + 1.2, 0], [c + k * h * .8 + .02, o.t + 1.2, 0], [c + k * h * .8 + .02, o.t + .32, 1.7], [c + k * h * .8 - .02, o.t + .32, 1.7], [0, 1, .3]); } }
  if (st.id === 'shopfront' && p.street && p.bands.some(b => b.win.kind === Win.Shop)) { const [a, b] = ends(p.side, 0), y = f.groundTop; if (b - a > 4 && f.ceiling > y - .2) w.box(S.trim, a + .4, b - .4, y - .62, y - .16, 0, .09, FRONT | TOP | BOTTOM | LEFT | RIGHT); }
  m.shell = true;
}

/** Chimneys, air handlers, stair heads, skylights and vents. */
export function roofFixtures(m: MeshBuilder, site: Site, st: Style, rp: RoofPlan) {
  const r = rng(site.hash ^ 0x7f4a), box: [number, number, number, number] = site.b.bbox; m.shell = false; m.tint[S.brick] = [150, 92, 72];
  const at = (x: number, y: number, a: { dx: number; dz: number }) => new Wall(m, x, -y, a.dx, a.dz), axis = site.front, heightAt = (x: number, y: number) => { if (rp.kind !== 'pitched') return rp.deck; const t = edgeDist(rp.outer, x, y) * rp.slope; return Math.min(rp.top, rp.y0 + t); };
  if (st.chimney && rp.kind !== 'skillion') { const q = deckSpot(site.rings, r, box, .6, edgeDist); if (q) { const w = at(q[0], q[1], axis), a = .45, b = .3, y0 = heightAt(q[0], q[1]) - 1.2, y1 = Math.max(rp.top + .35, y0 + 2), slot = st.wall === S.stone || st.wall === S.stucco ? st.wall : S.brick; w.box(slot, -a, a, y0, y1, -b, b, FRONT | BACK | LEFT | RIGHT); w.box(S.trim, -a - .07, a + .07, y1, y1 + .12, -b - .07, b + .07); w.box(S.metal, -.14, .14, y1 + .12, y1 + .4, -.14, .14); } }
  if (rp.kind === 'pitched' && site.area > 60) for (let i = 0; i < Math.min(5, 1 + site.area / 220); i++) { const q = deckSpot(site.rings, r, box, .8, edgeDist); if (!q) continue; const y = heightAt(q[0], q[1]); at(q[0], q[1], axis).box(S.metal, -.06, .06, y - .3, y + .45, -.06, .06, 15); }
  const flatTop = rp.kind === 'flat' ? rp.inner ?? site.rings : rp.sk?.caps.length ? null : null;
  if (flatTop && st.equipment) { const n = Math.min(26, Math.round((site.area / 100) * st.equipment * r.range(.6, 1.1))); const used: [number, number, number][] = []; for (let i = 0; i < n; i++) { const big = i === 0 && site.area > 500, lx = big ? r.range(2.2, 4) : r.range(.5, 1.7), lz = big ? r.range(1.6, 2.6) : r.range(.5, 1.2), h = big ? 2.6 : r.range(.6, 1.7), q = deckSpot(flatTop, r, box, Math.hypot(lx, lz) + .8, edgeDist); if (!q || used.some(u => Math.hypot(u[0] - q[0], u[1] - q[1]) < u[2] + Math.hypot(lx, lz) + .4)) continue; used.push([q[0], q[1], Math.hypot(lx, lz)]); const w = at(q[0], q[1], axis), y = rp.deck;
    if (big) { w.box(st.wall, -lx, lx, y, y + h, -lz, lz, 47); w.box(S.door, -.45, .45, y + .05, y + 2.1, lz, lz + .02, FRONT); } else { w.box(S.metal, -lx, lx, y + .12, y + h, -lz, lz); if (h > .9) w.box(S.metal, -lx * .6, lx * .6, y + h, y + h + .18, -lz * .6, lz * .6, 15); if (r.chance(.4)) w.box(S.metal, lx, lx + r.range(1, 3), y + .3, y + .7, -.25, .25); } } }
  else if (flatTop && site.area > 45 && st.form !== 'shed') { for (let i = 0; i < 2; i++) { const q = deckSpot(flatTop, r, box, 1.1, edgeDist); if (q) at(q[0], q[1], axis).box(S.metal, -.35, .35, rp.deck, rp.deck + .4, -.35, .35, 15); } }
  m.shell = true;
}
export { untangle, wallOf };
