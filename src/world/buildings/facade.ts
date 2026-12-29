/**
 * Lays out storeys, bays and openings. A side is tiled by zones: rectangles that each carry one window grid or none. The near mesh cuts the grid into the
 * walls, the mid level hands the same zones to a shader, so both show the same windows, doors and lights.
 */
import { rng, type Rng } from '../../core/rng';
import { inRings } from './poly';
import { inSpans, share, type Context, type Side, type Site } from './site';
import { massing, type Massing } from './massing';
import type { RoofPlan } from './roof';
import type { Style, WindowStyle } from './styles';
import { bayRoles } from './rhythm';
import { Room, Win, type Bld } from './types';
import { linear, type Cell } from './mesh';

/** A block of identical windows: `n` bays from s0, `floors` storeys from y0. `w` is the width of the whole group when windows come in pairs. */
export interface Band { index: number; y0: number; fh: number; floors: number; s0: number; bay: number; n: number; w: number; sill: number; h: number; win: WindowStyle }
export interface Zone { s0: number; s1: number; y0: number; y1: number; band: Band | null }
export interface Opening { type: 'window' | 'door' | 'garage' | 'shopdoor' | 'balcony' | 'arch'; s0: number; s1: number; b: number; t: number; arch: boolean; win: WindowStyle; rnd: number }
export interface SidePlan {
  side: Side; zones: Zone[]; /** Bands of all zones. */ bands: Band[]; openings: Opening[]; loggia: { s0: number; s1: number; y1: number; depth: number } | null; street: boolean;
  /** Lines between bays, for piers and pipes. */ lines: number[]; /** Stretches hidden behind volumes that stand in front of the wall. */ covers: Cover[];
}
export interface Cover { s0: number; s1: number; ground: boolean; upper: boolean; /** Bottom and top of what stands there. */ y0: number; y1: number }
export interface Storeys { y0: number; /** Height of a taller ground storey, 0 = all alike. */ gh: number; fh: number; floors: number; groundTop: number; ceiling: number; total: number }
export interface Facade extends Storeys { sides: SidePlan[][]; mass: Massing }
/** One horizontal strip of a side. */
export interface Row { y0: number; fh: number; floors: number; field: WindowStyle | null; kind: 'drop' | 'ground' | 'mid' | 'top' }
export const LOGGIA_WALL = .5, /** Stone or post between two windows of a pair. */ PAIR_GAP = .24;

/** Same formula in the mid-level shader (materials.ts): one stable random byte per window. */
export function windowRandom(hash8: number, side: number, bay: number, floor: number): number { let h = hash8 ^ Math.imul(side, 73856093) ^ Math.imul(bay, 19349663) ^ Math.imul(floor, 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) & 255; }
/** Last byte of aWin: arched | bars across × 2 | bars up × 8 | sill 32 | lintel 64 | pair 128. */
export const winFlags = (w: WindowStyle) => +w.arch | (Math.min(3, w.mx) << 1) | (Math.min(3, w.my) << 3) | (w.sillBox ? 32 : 0) | (w.lintel ? 64 : 0) | (w.pair ? 128 : 0);
/** The zones of one side with the numbers the shaders read. */
export function cellsOf(p: SidePlan, st: Style, top: number): (Cell & { id: number })[] {
  return p.zones.map(z => { const b = z.band; if (!b) return { s0: z.s0, s1: z.s1, y0: z.y0, y1: z.y1, grid: [1, 1, 0, 0], win: [0, 0, 0, 0], org: [0, 0, top], trim: [0, 0, 0, 0], id: 0 }; const c = linear(b.win.kind === Win.Punched ? st.trimTint : st.metalTint);
    return { s0: z.s0, s1: z.s1, y0: z.y0, y1: z.y1, grid: [b.bay, b.fh, b.n, b.floors], win: [(b.w / b.bay) * 255, (b.sill / b.fh) * 255, Math.min(1, (b.sill + b.h) / b.fh) * 255, winFlags(b.win)], org: [b.s0, b.y0, top], trim: [c[0], c[1], c[2], Math.min(255, (b.win.reveal / .6) * 255)], id: b.win.kind | (b.index << 4) }; });
}
/** What the rooms behind the windows are used for. */
export function roomOf(b: Bld, st: Style): Room { if (st.form === 'deck') return Room.Parking; if (st.form === 'house' || st.form === 'shed') return Room.Home; if (b.use === 'church' || st.id === 'church') return Room.Hall; switch (b.use) { case 'apartments': return Room.Home; case 'dorm': return Room.Dorm; case 'retail': return Room.Shop; case 'medical': return Room.Medical; case 'office': return Room.Office; default: return Room.Academic; } }
/** Edge number that is unique within a building (mod 256). */
export const sideNo = (s: Side) => (s.ring * 37 + s.i) & 255;

const wide = (k: Win) => k === Win.Ribbon || k === Win.Curtain || k === Win.Deck || k === Win.Shop;
/** Size of a window (or pair) in a bay; null when there is no room for one. */
function fit(win: WindowStyle, bay: number, fh: number, low = 0): { w: number; sill: number; h: number; win: WindowStyle } | null {
  const own = Math.min(win.sill, fh * .4), sill = Math.max(low, own), h = Math.min(win.h - (sill - own), fh - sill - .3); if (h < .35) return null;
  if (win.pair) { const w = Math.min(win.w * 2 + PAIR_GAP, bay - .35); if (w > 1.1) return { w, sill, h, win }; win = { ...win, pair: false }; }
  if (win.arch && h < win.w * .95) win = h > .9 ? { ...win, w: h / .95 } : { ...win, arch: false }; // round heads need height
  const w = Math.min(win.w * (wide(win.kind) && !win.balcony && !win.split ? Math.max(1, bay / (win.w + .5)) : 1), bay - (wide(win.kind) ? .22 : win.split ? .3 : .5)); return w > .35 ? { w, sill, h, win } : null;
}

/** Storeys follow from the measured height: a taller ground floor where the style asks for one, the rest divided evenly. */
export function storeys(site: Site, st: Style, rp: RoofPlan): Storeys {
  const y0 = site.floor, par = rp.kind === 'flat' && rp.inner ? rp.top - rp.deck : 0, ceiling = Math.max(y0 + .5, rp.wallTop - Math.max(par ? par + .05 : .1, st.cornice * .8)), total = ceiling - y0;
  let gh = st.ground && total > st.ground.h * .72 ? Math.min(st.ground.h, total) : 0; if (gh && total - gh < 2.3) gh = total < 6.4 ? total : total / 2;
  const rest = total - gh, floors = rest < 1.7 ? (gh ? 0 : total > 1.7 ? 1 : 0) : Math.max(1, Math.round(rest / st.fh)), fh = floors ? rest / floors : st.fh; return { y0, gh, fh, floors, groundTop: y0 + (gh || Math.min(fh, total)), ceiling, total };
}
/** Strips from bottom to top; storeys that look alike share one. */
export function rowsOf(f: Storeys, st: Style, ground: WindowStyle | null): Row[] {
  const R = st.rhythm, out: Row[] = []; let y = f.y0, n = f.floors; const up = R.upper ?? st.win;
  if (f.gh) { out.push({ y0: y, fh: f.gh, floors: 1, field: ground, kind: 'ground' }); y += f.gh; } else if (n > 1) { out.push({ y0: y, fh: f.fh, floors: 1, field: ground ?? st.win, kind: 'ground' }); y += f.fh; n--; } else if (n) { out.push({ y0: y, fh: f.fh, floors: 1, field: st.form === 'block' ? up : st.win, kind: 'ground' }); return out; }
  if (n && R.top && (n > 1 || f.gh)) { if (n > 1) out.push({ y0: y, fh: f.fh, floors: n - 1, field: up, kind: 'mid' }); out.push({ y0: y + (n - 1) * f.fh, fh: f.fh, floors: 1, field: R.top, kind: 'top' }); } else if (n) out.push({ y0: y, fh: f.fh, floors: n, field: up, kind: 'mid' }); return out;
}

export const emptySide = (side: Side, street = false): SidePlan => ({ side, zones: [], bands: [], openings: [], loggia: null, street, lines: [], covers: [] });
/** A stretch of wall with one bay grid. */
interface Stretch { a: number; b: number; s0: number; bay: number; n: number }
const stretch = (a: number, b: number, bayT: number, margin: number, w: number): Stretch => { const m = Math.min(margin, (b - a) * .18), use = b - a - m * 2, n = use > w * .6 + .3 || use > 1.1 ? Math.max(1, Math.floor(use / bayT + .3)) : 0; return { a, b, s0: a + m, bay: n ? use / n : use, n }; };
/** Adds the zones of one row over one stretch: neighbouring bays with the same window share a zone. */
function lay(p: SidePlan, q: Stretch, row: Row, from: number, to: number, pick: (i: number) => WindowStyle | null | undefined, low = 0) {
  for (let i = 0; i < Math.max(1, q.n);) {
    const win = q.n ? pick(i) : null; let j = i + 1; while (j < q.n && pick(j) === win) j++; const s0 = i ? q.s0 + i * q.bay : q.a, s1 = j >= q.n ? q.b : q.s0 + j * q.bay, at = i; i = j; if (win === undefined) continue; // covered by a stair window
    const k = win?.split ?? 1, bay = q.bay / k, f = win && fit(win, bay, row.fh, row.kind === 'ground' && !win.arch || win?.kind === Win.Punched && row.kind === 'ground' ? low : 0); let band: Band | null = null; if (f) p.bands.push((band = { index: p.bands.length & 15, y0: row.y0, fh: row.fh, floors: row.floors, s0: q.s0 + at * q.bay, bay, n: (j - at) * k, ...f })); p.zones.push({ s0, s1, y0: from, y1: to, band });
  }
}
/** Rows over the full width of a plain wall, for the faces of volumes. `n` = bays. */
export function plainSide(p: SidePlan, rows: Row[], n: number, margin: number, hash8: number) {
  const L = p.side.len, use = L - margin * 2, q: Stretch = { a: 0, b: L, s0: margin, bay: use / Math.max(1, n), n: use > .5 ? n : 0 }; rows.forEach((r, i) => lay(p, q, r, i ? r.y0 : -1e9, i < rows.length - 1 ? rows[i + 1].y0 : 1e9, () => r.field)); if (!rows.length) p.zones.push({ s0: 0, s1: L, y0: -1e9, y1: 1e9, band: null }); windows(p, hash8, null, null); return p;
}
/** Turns the bands into openings, leaving out what is buried, behind a neighbour or in the way of a door. */
function windows(p: SidePlan, hash8: number, site: Site | null, ctx: Context | null) {
  const s = p.side, no = sideNo(s), doors = p.openings.slice();
  for (const b of p.bands) { const v = b.win, arcade = v.kind === Win.Arcade, one = v.pair ? (b.w - PAIR_GAP) / 2 : b.w, off = v.pair ? (one + PAIR_GAP) / 2 : 0;
    for (let f = 0; f < b.floors; f++) for (let i = 0; i < b.n; i++) {
      const c = b.s0 + (i + .5) * b.bay, yb = b.y0 + f * b.fh + b.sill, w = b.w; if (s.blocked.length && inSpans(s.blocked, c, w / 2 + .1)) continue; if (doors.length && doors.some(o => o.s1 > c - w / 2 - .12 && o.s0 < c + w / 2 + .12 && o.t > yb - .05 && o.b < yb + b.h + .05)) continue;
      if (ctx && !arcade && s.hi > yb - .3 && ctx.height(s.x + s.dx * c - s.dz * .4, s.z + s.dz * c + s.dx * .4) > yb - .09) continue; // buried
      const rnd = windowRandom(hash8, no, i, f + b.index * 32); for (const k of v.pair ? [-off, off] : [0]) p.openings.push({ type: arcade ? 'arch' : v.balcony ? 'balcony' : 'window', s0: c + k - one / 2, s1: c + k + one / 2, b: yb, t: yb + b.h, arch: v.arch, win: v, rnd });
    } }
}

export function planFacade(site: Site, st: Style, rp: RoofPlan, ctx: Context): Facade {
  const f = storeys(site, st, rp), open = st.form === 'canopy' || st.form === 'stand', mass = massing(site, st, rp, f, ctx), out: Facade = { ...f, sides: [], mass }, hash8 = site.hash & 255, r = rng(site.hash ^ 0x9e37), home = st.form === 'house' || st.form === 'shed';
  for (const list of site.sides) {
    const row: SidePlan[] = []; out.sides.push(row);
    for (const s of list) {
      const p = emptySide(s, s === site.front || (s.street < 26 && s.facing > .5)); row.push(p); p.covers = mass.covers.get(s) ?? p.covers;
      if (open || f.total < 1.7 || s.len < 1.4 || share(s.blocked) > s.len * .8) { p.zones.push({ s0: 0, s1: s.len, y0: -1e9, y1: 1e9, band: null }); if (!open && s === site.front) doorsOf(site, st, out, p, ctx, r, []); continue; }
      const g = st.ground, special = !!g && !!f.gh && (!g.streetOnly || p.street), side = rng(site.hash ^ Math.imul(sideNo(s) + 1, 7919)), R = st.rhythm, arcade = special && g!.loggia && !mass.arcade && p.covers.reduce((a, c) => a + (c.ground ? c.s1 - c.s0 : 0), 0) < s.len * .45 && loggiaFits(site, s, f.y0) && !row[s.i - 1]?.loggia && !(s.i === list.length - 1 && row[0].loggia), hollow = !!mass.arcade && mass.arcade.side === s;
      const ground: WindowStyle | null = arcade ? g!.win : hollow ? { ...st.win, h: 2.1, sill: .85, arch: false } : g?.loggia && f.gh ? { ...st.win, w: Math.min(1.7, st.win.w * 1.15), h: 2.45, sill: .8, arch: true, lintel: false } : special ? g!.win : R.ground, bayT = special ? g!.bay : st.bay, rows = rowsOf(f, st, ground ?? st.win);
      // volumes split the wall into stretches with their own bays: nothing behind a full one, upper windows centred over a low one
      const cuts = p.covers.filter(c => c.ground).sort((a, b) => a.s0 - b.s0), parts: Stretch[] = []; let at = 0; for (const c of [...cuts, null]) { const to = c ? c.s0 : s.len; if (to - at > .05) parts.push(stretch(at, to, bayT, st.margin, st.win.w)); else if (c && c.s0 > at) c.s0 = at; if (!c) break; const from = Math.max(at, c.s0); at = Math.max(at, c.s1); if (at - from < 1e-6) continue; if (c.upper) p.zones.push({ s0: from, s1: at, y0: -1e9, y1: 1e9, band: null }); else parts.push(stretch(from, at, bayT, .3, st.win.w)); }
      for (const q of parts) for (let i = 1; i < q.n; i++) p.lines.push(q.s0 + i * q.bay);
      const big = arcade ? parts.reduce((a, q) => (q.n > a.n ? q : a), parts[0]) : null; if (big) p.loggia = { s0: Math.max(big.a + .5, big.s0 - .1), s1: Math.min(big.b - .5, big.s0 + big.n * big.bay + .1), y1: f.y0 + Math.min(f.gh - .25, 4.1), depth: 2.9 };
      // doors first: they take a bay of their own on the ground floor
      doorsOf(site, st, out, p, ctx, r, parts); const holes = p.openings.slice(), drop = s.lo < f.y0 - 2.7 ? Math.min(8, Math.floor((f.y0 - s.lo - .2) / Math.min(f.fh, 4))) : 0;
      if (drop) { const h = Math.min(f.fh, 4); rows.unshift({ y0: f.y0 - drop * h, fh: h, floors: drop, field: st.win, kind: 'drop' }); } // downhill sides show the storeys below the entrance level
      const shopDoor: WindowStyle | null = special && g!.win.kind === Win.Shop && bayT > 3.4 ? { ...g!.win, w: .84, split: 3 } : null;
      const upper = rows.filter(v => v.kind === 'mid' || v.kind === 'top'), tallH = upper.reduce((a, v) => a + v.floors, 0), roles = new Map<Stretch, Uint8Array>();
      const decks = st.balcony > 0 && s.len >= 6 && !s.blocked.length && !s.ring && !drop, roleOf = (q: Stretch) => { let k = roles.get(q); if (!k) { roles.set(q, (k = home && q.n < 3 ? new Uint8Array(q.n).map((_, i) => +(i === 0 && (s === site.front ? !!R.accent : side.chance(.35)))) : bayRoles(q.n, R, side, home))); if (decks && q.bay > 2.7) { const m = 2 + side.int(2), o = side.int(m); for (let i = 0; i < q.n; i++) if (k[i] < 2 && side.chance(i % m === o ? Math.min(1, st.balcony * 1.7) : st.balcony * .4)) k[i] = 4; } } return k; };
      // houses have few and small walls: the ground floor of the front is laid out afresh around its doors
      const around: Stretch[] = []; if (home && holes.length) { const h = holes.slice().sort((a, b) => a.s0 - b.s0); let a = 0; for (const o of [...h, null]) { const b = o ? o.s0 - .2 : s.len; const gap = b > a + .01; if (gap) around.push(stretch(a, b, bayT * .85, Math.min(.35, st.margin), .8)); if (o) { p.zones.push({ s0: gap ? b : a, s1: Math.min(s.len, o.s1 + .2), y0: -1e9, y1: rows.length > 1 ? rows[1].y0 : 1e9, band: null }); a = o.s1 + .2; } } }
      rows.forEach((row, k) => {
        const from = k ? row.y0 : -1e9, to = k < rows.length - 1 ? rows[k + 1].y0 : 1e9, up = row.kind === 'mid' || row.kind === 'top', gnd = row.kind === 'ground', soft = p.covers.filter(c => c.ground !== c.upper && (gnd || row.kind === 'drop' ? c.ground : up && c.upper)), split = around.length && !drop && k === 0;
        for (const q of split ? around : parts) {
          const role = roleOf(q), arch = gnd && !!p.loggia && q === big, field = gnd && arcade && !arch ? { ...st.win, h: 2.45, sill: .8, arch: true, lintel: false } : row.field;
          const door = (i: number) => gnd && !arch && holes.some(o => o.s1 > q.s0 + i * q.bay + .15 && o.s0 < q.s0 + (i + 1) * q.bay - .15), hidden = (i: number) => soft.some(c => c.s1 > q.s0 + i * q.bay + .2 && c.s0 < q.s0 + (i + 1) * q.bay - .2);
          // where the ground rises along the wall, low windows get a higher sill; what would still be underground is left out
          const at = (i: number) => { const c = q.s0 + (i + .5) * q.bay; return ctx.height(s.x + s.dx * c - s.dz * .4, s.z + s.dz * c + s.dx * .4); }, steep = !up && !arch && s.hi > row.y0 + (field?.sill ?? 0) - .3; let rise = 0; if (steep && gnd) for (let i = 0; i < q.n; i++) rise = Math.max(rise, at(i) - row.y0 + .16); const low = Math.max(st.plinth ? st.plinth.h + .1 : 0, Math.min(1.3, rise)), buried = (i: number) => at(i) > row.y0 + (row.floors - 1) * row.fh + Math.max(gnd ? low : 0, field?.sill ?? 0) - .1;
          const pick = Array.from({ length: q.n }, (_, i): WindowStyle | null | undefined => { const e = role[i]; if (e === 2 && up && tallH > 1) return undefined; if (hidden(i) || (steep && buried(i))) return null; if (door(i) && !split) return shopDoor; if (arch) return field; if (e === 3 && row.kind !== 'drop') return null; if (e === 4 && up && row.y0 > f.y0 + 2.3) return R.deck ?? field; if (e === 1 && up && R.juliet && row === upper[0] && row.y0 > f.y0 + 2.3 && !arcade) return R.juliet; if (e === 1 && (up || (gnd && (home || !f.gh)))) return row.kind === 'top' && R.top ? field : R.accent; return field; });
          lay(p, q, row, from, to, i => pick[i], field?.kind === Win.Shop || field?.kind === Win.Curtain ? rise && Math.min(1.3, rise) : low);
        }
      });
      if (tallH > 1) for (const q of parts) roleOf(q).forEach((e, i) => { if (e !== 2) return; const y0 = upper[0].y0, h = f.ceiling - y0, win = { ...R.stair!, h: h - R.stair!.sill - .75 }; lay(p, { a: i ? q.s0 + i * q.bay : q.a, b: i === q.n - 1 ? q.b : q.s0 + (i + 1) * q.bay, s0: q.s0 + i * q.bay, bay: q.bay, n: 1 }, { y0, fh: h, floors: 1, field: win, kind: 'mid' }, y0, 1e9, () => win); });
      windows(p, hash8, site, ctx);
    }
  }
  return out;
}

function loggiaFits(site: Site, s: Side, y0: number): boolean {
  if (s.ring !== 0 || s.len < 13 || s.turn0 < .8 || s.turn1 < .8 || s.blocked.length || s.hi - s.lo > .9 || Math.abs((s.hi + s.lo) / 2 - y0) > .8 || !(s === site.front || s.path < 18 || s.len > 24)) return false;
  for (const t of [.12, .5, .88]) for (const d of [3.6, 7]) if (!inRings(site.rings, s.x + s.dx * s.len * t + s.dz * d, -(s.z + s.dz * s.len * t - s.dx * d))) return false; return true;
}

/** Puts the doors of one side in place, before its windows are laid out. */
function doorsOf(site: Site, st: Style, f: Storeys, p: SidePlan, ctx: Context, r: Rng, parts: Stretch[]) {
  const s = p.side, front = s === site.front, home = st.form === 'house' || st.form === 'shed', room = f.ceiling - site.floor; if (room < 1.75) return; const win: WindowStyle = { ...st.win, kind: Win.None, mx: 1, my: 0, pair: false };
  const put = (at: number, w: number, h: number, type: Opening['type'], b = site.floor) => {
    w = Math.min(w, s.len - .3); if (w < .7) return false; const c = Math.max(w / 2 + .12, Math.min(s.len - w / 2 - .12, at)); if (inSpans(s.blocked, c, w / 2)) return false; if (!front && p.covers.some(q => q.ground && q.s0 < c + w / 2 && q.s1 > c - w / 2)) return false;
    const g = ctx.height(s.x + s.dx * c, s.z + s.dz * c); if (type !== 'garage' && Math.abs(g - b) > .55 && !(front && type === 'door' && at === site.doorS)) return false; h = Math.min(h, (f.gh || f.floors > 1 ? f.groundTop - .12 : f.ceiling) - b); if (h < 1.7) return false;
    if (p.openings.some(o => o.s1 > c - w / 2 - .1 && o.s0 < c + w / 2 + .1)) return false; p.openings.push({ type, s0: c - w / 2, s1: c + w / 2, b, t: b + h, arch: false, win, rnd: 0 }); return true;
  };
  /** Middle of the bay nearest to a point. */
  const snap = (at: number) => { let best = at, d = 1e9; for (const q of parts) for (let i = 0; i < q.n; i++) { const c = q.s0 + (i + .5) * q.bay, e = Math.abs(c - at); if (e < d) { d = e; best = c; } } return best; }, level = (at: number) => Math.abs(ctx.height(s.x + s.dx * at, s.z + s.dz * at) + .15 - site.floor) < .4;
  const shop = st.ground?.win.kind === Win.Shop && f.gh > 0 && p.street;
  if (front && st.garage && home) { // garage door on the street side, front door beside it
    const w = s.len > 11.5 ? 4.9 : s.len > 6.2 ? 2.6 : st.form === 'shed' && s.len > 3 ? Math.min(4.6, s.len - .6) : 0;
    if (w) { const left = site.doorS > s.len / 2, c = st.form === 'shed' ? s.len / 2 : left ? w / 2 + .5 : s.len - w / 2 - .5, g = ctx.height(s.x + s.dx * c, s.z + s.dz * c), moved = Math.abs(site.doorS - c) < w / 2 + .8 ? Math.max(.7, Math.min(s.len - .7, left ? w + 1.5 : s.len - w - 1.5)) : site.doorS;
      if ((st.form === 'shed' || moved === site.doorS || level(moved)) && Math.abs(g - site.floor) < .9 && put(c, w, 2.15, 'garage', g + .03)) { if (st.form === 'shed') return; site.doorS = moved; } }
  }
  if (p.loggia) return; // its doors are in the inner wall, see details.ts
  if (shop) { let any = false; for (const q of parts) { const every = q.n < 3 ? 2 : 3, off = front ? Math.min(q.n - 1, 1) : r.int(every); for (let i = off; i < q.n; i += every) any = put(q.s0 + (i + .5) * q.bay, 1.5, 2.6, 'shopdoor') || any; } if (front && !any) put(site.doorS, 1.1, 2.3, 'door'); return; }
  if (front) { const w = home ? (st.form === 'shed' ? .85 : 1) : site.area > 700 ? 2.4 : 1.7; if (!home && !p.covers.some(c => c.ground && c.s0 < site.doorS && c.s1 > site.doorS)) { const at = snap(site.doorS); if (level(at)) site.doorS = at; } put(site.doorS, w, home ? 2.1 : 2.6, 'door'); return; }
  if (!home && s.len > 16 && (s.path < 14 || s.ring > 0 || r.chance(.35))) put(snap(s.len * (.3 + r() * .4)), 1.7, 2.4, 'door');
  if (st.form === 'house' && s === backOf(site)) put(s.len * .5, Math.min(2.4, s.len * .4), 2.1, 'door');
}
const dot = (a: Side, b: Side) => a.dx * b.dx + a.dz * b.dz;
/** Garden side of a house: the wall that looks away from the street most. */
export const backOf = (site: Site): Side | undefined => { let best: Side | undefined, d = 1e9; for (const s of site.sides[0]) if (s !== site.front && s.len > 5 && !s.blocked.length && dot(s, site.front) < d) { d = dot(s, site.front); best = s; } return best; };
