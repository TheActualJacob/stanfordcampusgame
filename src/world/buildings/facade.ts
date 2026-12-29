/** Lays out storeys, bays and openings. The near mesh cuts these into the walls; the mid level hands the same grid to a shader. */
import { rng } from '../../core/rng';
import { inRings } from './poly';
import { inSpans, share, type Context, type Side, type Site } from './site';
import type { RoofPlan } from './roof';
import type { Style, WindowStyle } from './styles';
import { Win } from './types';

/** A block of identical windows: `n` bays from s0, `floors` storeys from y0. */
export interface Band { index: number; y0: number; fh: number; floors: number; s0: number; bay: number; n: number; w: number; sill: number; h: number; win: WindowStyle }
export interface Opening { type: 'window' | 'door' | 'garage' | 'shopdoor' | 'balcony' | 'arch'; s0: number; s1: number; b: number; t: number; arch: boolean; win: WindowStyle; rnd: number }
export interface SidePlan { side: Side; bands: Band[]; openings: Opening[]; loggia: { s0: number; s1: number; y1: number; depth: number } | null; street: boolean }
export interface Facade { sides: SidePlan[][]; /** Top of the ground storey, for string courses and awnings. */ groundTop: number; ceiling: number }
export const LOGGIA_WALL = .5;

/** Same formula in the mid-level shader (materials.ts): one stable random byte per window. */
export function windowRandom(hash8: number, side: number, bay: number, floor: number): number { let h = hash8 ^ Math.imul(side, 73856093) ^ Math.imul(bay, 19349663) ^ Math.imul(floor, 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) & 255; }
/** Edge number that is unique within a building (mod 256). */
export const sideNo = (s: Side) => (s.ring * 37 + s.i) & 255;

const fit = (win: WindowStyle, bay: number, fh: number) => { const wide = win.kind === Win.Ribbon || win.kind === Win.Curtain || win.kind === Win.Deck || win.kind === Win.Shop, w = Math.min(win.w * (wide ? Math.max(1, bay / (win.w + .5)) : 1), bay - (wide ? .22 : .5)), sill = Math.min(win.sill, fh * .4), h = Math.min(win.h, fh - sill - .3); return w > .35 && h > .35 ? { w, sill, h } : null; };

export function planFacade(site: Site, st: Style, rp: RoofPlan, ctx: Context): Facade {
  const y0 = site.floor, par = rp.kind === 'flat' && rp.inner ? rp.top - rp.deck : 0, ceiling = Math.max(y0 + .5, rp.wallTop - Math.max(par ? par + .05 : .1, st.cornice * .8)), total = ceiling - y0, r = rng(site.hash ^ 0x9e37);
  // storeys: a taller ground floor where the style asks for one
  let gh = st.ground && total > st.ground.h * .72 ? Math.min(st.ground.h, total) : 0; if (gh && total - gh < 2.3) gh = total < 6.4 ? total : total / 2;
  const rest = total - gh, floors = rest < 1.7 ? (gh ? 0 : total > 1.7 ? 1 : 0) : Math.max(1, Math.round(rest / st.fh)), fh = floors ? rest / floors : st.fh, groundTop = y0 + (gh || Math.min(fh, total));
  const hash8 = site.hash & 255, out: Facade = { sides: [], groundTop, ceiling };
  for (const list of site.sides) {
    const row: SidePlan[] = []; out.sides.push(row);
    for (const s of list) {
      const p: SidePlan = { side: s, bands: [], openings: [], loggia: null, street: s === site.front || (s.street < 26 && s.facing > .5) }; row.push(p); if (st.form === 'canopy' || st.form === 'stand' || total < 1.7 || s.len < 1.4 || share(s.blocked) > s.len * .8) continue;
      const margin = Math.min(st.margin, s.len * .18), use = s.len - margin * 2;
      const add = (win: WindowStyle, bayT: number, from: number, h: number, count: number) => { const n = Math.max(use > win.w * .6 + .3 || use > 1.1 ? 1 : 0, Math.floor(use / bayT + .3)); if (!n || !count) return; const bay = use / n, f = fit(win, bay, h); if (f) p.bands.push({ index: p.bands.length, y0: from, fh: h, floors: count, s0: margin, bay, n, win, ...f }); };
      // downhill sides show the storeys below the entrance level
      const drop = s.lo < y0 - 2.7 ? Math.min(8, Math.floor((y0 - s.lo - .2) / Math.min(fh, 4))) : 0; if (drop > 0) { const h = Math.min(fh, 4); add(st.win, st.bay, y0 - drop * h, h, drop); }
      if (gh) {
        const g = st.ground!, special = !g.streetOnly || p.street, room = g.loggia && loggiaFits(site, s, y0) && !row[s.i - 1]?.loggia && !(s.i === list.length - 1 && row[0].loggia);
        if (room) { p.loggia = { s0: 1.1, s1: s.len - 1.1, y1: y0 + Math.min(gh - .25, 4.1), depth: 2.9 }; add(g.win, g.bay, y0, gh, 1); }
        else if (g.loggia) add({ ...st.win, w: Math.min(1.7, st.win.w * 1.15), h: 2.45, sill: .8, arch: true }, st.bay, y0, gh, 1);
        else add(special ? g.win : st.win, special ? g.bay : st.bay, y0, gh, 1);
        add(st.win, st.bay, y0 + gh, fh, floors);
      } else add(st.win, st.bay, y0, fh, floors);
      for (const b of p.bands) for (let f = 0; f < b.floors; f++) for (let i = 0; i < b.n; i++) {
        const c = b.s0 + (i + .5) * b.bay, yb = b.y0 + f * b.fh + b.sill, w = b.w, arcade = b.win.kind === Win.Arcade; if (inSpans(s.blocked, c, w / 2 + .1)) continue;
        if (s.hi > yb - .3 && !arcade && ctx.height(s.x + s.dx * c - s.dz * .4, s.z + s.dz * c + s.dx * .4) > yb - .12) continue; // buried
        p.openings.push({ type: arcade ? 'arch' : 'window', s0: c - w / 2, s1: c + w / 2, b: yb, t: yb + b.h, arch: b.win.arch, win: b.win, rnd: windowRandom(hash8, sideNo(s), i, f + b.index * 32) });
      }
    }
  }
  doors(site, st, out, ctx, r); if (st.balcony) balconies(site, st, out, r); return out;
}

function loggiaFits(site: Site, s: Side, y0: number): boolean {
  if (s.ring !== 0 || s.len < 13 || s.turn0 < .8 || s.turn1 < .8 || s.blocked.length || s.hi - s.lo > .9 || Math.abs((s.hi + s.lo) / 2 - y0) > .8 || !(s === site.front || s.path < 18 || s.len > 24)) return false;
  for (const t of [.12, .5, .88]) for (const d of [3.6, 7]) if (!inRings(site.rings, s.x + s.dx * s.len * t + s.dz * d, -(s.z + s.dz * s.len * t - s.dx * d))) return false; return true;
}

const clear = (p: SidePlan, s0: number, s1: number, b: number, t: number, pad = .2) => { p.openings = p.openings.filter(o => o.s1 < s0 - pad || o.s0 > s1 + pad || o.t < b - .05 || o.b > t + .05); };

function doors(site: Site, st: Style, f: Facade, ctx: Context, r: ReturnType<typeof rng>) {
  const front = f.sides[site.front.ring][site.front.i], home = st.form === 'house' || st.form === 'shed', room = f.ceiling - site.floor; if (st.form === 'canopy' || st.form === 'stand' || room < 1.75) return;
  const win: WindowStyle = { ...st.win, kind: Win.None, mx: 1, my: 0 };
  const put = (p: SidePlan, at: number, w: number, h: number, type: Opening['type'], b = site.floor) => {
    const s = p.side; w = Math.min(w, s.len - .3); if (w < .7) return false; const c = Math.max(w / 2 + .12, Math.min(s.len - w / 2 - .12, at)); if (inSpans(s.blocked, c, w / 2)) return false;
    const g = ctx.height(s.x + s.dx * c, s.z + s.dz * c); if (type !== 'garage' && Math.abs(g - b) > .55 && !(p === front && type === 'door' && at === site.doorS)) return false; h = Math.min(h, f.ceiling - b); if (h < 1.7) return false;
    clear(p, c - w / 2, c + w / 2, b, b + h, home ? .12 : .2); p.openings.push({ type, s0: c - w / 2, s1: c + w / 2, b, t: b + h, arch: false, win, rnd: 0 }); return true;
  };
  const snap = (p: SidePlan, at: number) => { const g = p.bands.find(b => b.y0 <= site.floor + .1 && b.y0 + b.fh * b.floors > site.floor + .2); return g ? g.s0 + (Math.max(0, Math.min(g.n - 1, Math.floor((at - g.s0) / g.bay))) + .5) * g.bay : at; };
  const level = (p: SidePlan, at: number) => Math.abs(ctx.height(p.side.x + p.side.dx * at, p.side.z + p.side.dz * at) + .15 - site.floor) < .4;
  if (st.garage && home) { // garage door on the street side, front door beside it
    const s = site.front, wide = s.len > 11.5 ? 4.9 : s.len > 6.2 ? 2.6 : st.form === 'shed' && s.len > 3 ? Math.min(4.6, s.len - .6) : 0;
    if (wide) { const left = site.doorS > s.len / 2, c = st.form === 'shed' ? s.len / 2 : left ? wide / 2 + .5 : s.len - wide / 2 - .5, g = ctx.height(s.x + s.dx * c, s.z + s.dz * c); const moved = Math.abs(site.doorS - c) < wide / 2 + .8 ? Math.max(.7, Math.min(s.len - .7, left ? wide + 1.5 : s.len - wide - 1.5)) : site.doorS;
      if ((st.form === 'shed' || moved === site.doorS || level(front, moved)) && Math.abs(g - site.floor) < .9 && put(front, c, wide, 2.15, 'garage', g + .03)) { if (st.form === 'shed') return; site.doorS = moved; } }
  }
  if (front.loggia) { /* its doors are in the inner wall, see details.ts */ }
  else if (st.ground?.win.kind === Win.Shop && front.bands.some(b => b.win.kind === Win.Shop)) { for (const row of f.sides) for (const p of row) { const b = p.bands.find(q => q.win.kind === Win.Shop); if (!b) continue; const every = b.n < 3 ? 2 : 3, off = p === front ? Math.min(b.n - 1, 1) : r.int(every); let any = false; for (let i = off; i < b.n; i += every) any = put(p, b.s0 + (i + .5) * b.bay, 1.5, 2.6, 'shopdoor') || any; if (p === front && !any) put(p, site.doorS, 1.1, 2.3, 'door'); } }
  else { const w = home ? (st.form === 'shed' ? .85 : 1) : site.area > 700 ? 2.4 : 1.7; if (!home) { const at = snap(front, site.doorS); if (level(front, at)) site.doorS = at; } put(front, site.doorS, w, home ? 2.1 : 2.6, 'door'); }
  if (!home) for (const row of f.sides) for (const p of row) if (p !== front && !p.loggia && p.side.len > 16 && (p.side.path < 14 || p.side.ring > 0 || r.chance(.35)) && !p.openings.some(o => o.type === 'shopdoor')) put(p, snap(p, p.side.len * (.3 + r() * .4)), 1.7, 2.4, 'door');
  if (st.form === 'house') { const back = f.sides[0].filter(p => p !== front && p.side.len > 5 && !p.side.blocked.length).sort((a, b) => dot(a.side, site.front) - dot(b.side, site.front))[0]; if (back) put(back, back.side.len * .5, Math.min(2.4, back.side.len * .4), 2.1, 'door'); }
}
const dot = (a: Side, b: Side) => a.dx * b.dx + a.dz * b.dz;

function balconies(site: Site, st: Style, f: Facade, r: ReturnType<typeof rng>) {
  for (const row of f.sides) for (const p of row) { if (p.side.len < 6 || p.side.blocked.length || p.side.ring) continue; for (const b of p.bands) for (let i = 0; i < b.n; i++) { if (b.bay < 2.6 || !r.chance(st.balcony)) continue; const c = b.s0 + (i + .5) * b.bay, w = Math.min(b.bay - .5, 2.4);
    for (const o of p.openings) if (o.type === 'window' && Math.abs((o.s0 + o.s1) / 2 - c) < .1 && o.b > site.floor + 2.4 && o.b >= b.y0 && o.t <= b.y0 + b.fh * b.floors + .01) { const y = o.b - b.sill; o.type = 'balcony'; o.b = y + .06; o.t = Math.min(y + 2.15, y + b.fh - .25); o.s0 = c - w * .42; o.s1 = c + w * .42; o.arch = false; } } }
}
