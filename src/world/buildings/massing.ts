/**
 * Decides which volumes a building gets: entrance bays, corner pavilions, stair towers, arcades, oriels, dormers, chimneys, monitors.
 * Choices follow the style, size, name and hash of the building; everything is checked against neighbours, streets and slopes.
 */
import { rng, type Rng } from '../../core/rng';
import { BACK, FRONT, LEFT, RIGHT, shade, type RGB } from './mesh';
import { edgeDist, inRings } from './poly';
import { rowsOf, plainSide, type Cover, type Row, type Storeys } from './facade';
import { share, type Context, type Side, type Site } from './site';
import type { RoofPlan } from './roof';
import type { Style, WindowStyle } from './styles';
import { blankSide, topOf, type Vol, type VolRoof } from './volume';
import { S, Win } from './types';

/** Upright slab along a wall that rises above the eave: mission gables, stepped and arched parapets. Outline as s, y pairs. */
export interface Plate { side: Side; pts: number[]; d0: number; d1: number; slot: number; tint: RGB; /** Round window in the middle: s, y, radius. */ eye?: [number, number, number] }
/** Outside stair: heights of the ground and of every landing. */
export interface Stairs { side: Side; s0: number; s1: number; levels: number[]; tint: RGB }
export interface Massing { vols: Vol[]; plates: Plate[]; stairs: Stairs[]; covers: Map<Side, Cover[]>; /** Lean-to arcade in front of this wall. */ arcade: { side: Side } | null; entrance: Vol | null; /** Highest point of all volumes. */ crown: number }

const SIDES = [FRONT, RIGHT, BACK, LEFT];
interface Spec { what: string; side: Side; s0: number; s1: number; d0: number; d1: number; y0: number; y1: number; faces: number; roof: VolRoof; lod?: 0 | 1 | 2; st?: Style; solid?: boolean; floor?: number; /** Windows of one face; null = blank wall. */ win?: (face: number, len: number) => { rows: Row[]; n: number; margin?: number } | null; more?: Partial<Vol> }
/** Attic openings under the roof of a tower. */
const belfry = (st: Style): WindowStyle => ({ ...st.win, kind: Win.Punched, w: .8, h: 1.5, sill: .35, arch: st.wall !== S.panel && st.wall !== S.concrete, mx: 0, my: 2, sillBox: true, lintel: false, pair: false, split: 1 });

export function massing(site: Site, st: Style, rp: RoofPlan, f: Storeys, ctx: Context): Massing {
  const M: Massing = { vols: [], plates: [], stairs: [], covers: new Map(), arcade: null, entrance: null, crown: site.top }; if (st.form === 'canopy' || st.form === 'stand' || f.total < 2.2) return M;
  const p = new Planner(site, st, rp, f, ctx, M); try { if (st.form === 'house' || st.form === 'shed') p.house(); else if (st.form === 'deck') p.deck(); else p.block(); } catch (e) { console.error('massing', site.b.id, e); } for (const v of M.vols) M.crown = Math.max(M.crown, topOf(v)); for (const q of M.plates) for (let i = 1; i < q.pts.length; i += 2) M.crown = Math.max(M.crown, q.pts[i]); return M;
}

class Planner {
  private r: Rng; private near; private hash8: number;
  constructor(private site: Site, private st: Style, private rp: RoofPlan, private f: Storeys, private ctx: Context, private M: Massing) { this.r = rng(site.hash ^ 0xa17c); this.near = ctx.within(site.b, 6); this.hash8 = site.hash & 255; }
  private eave(s: Side) { return this.rp.over[s.ring]?.[s.i] ?? 0; }
  /** Nothing in front of the wall between a and b, out to d metres: no neighbour, road, path or tree, and level ground. Entrances may stand on paths. */
  private free(s: Side, a: number, b: number, d: number, level = 1.1, paths = true): boolean {
    if (s.street < d + 1.4 || this.ctx.treeAt(s, a, b, d)) return false; const n = Math.max(2, Math.ceil((b - a) / 4)); for (let i = 0; i <= n; i++) for (const e of [.35, d * .55, d + .5]) { const q = a + ((b - a) * i) / n, x = s.x + s.dx * q - s.dz * e, z = s.z + s.dz * q + s.dx * e; if (inRings(this.site.rings, x, -z)) return false; for (const o of this.near) if (x > o.bbox[0] && x < o.bbox[2] && z > o.bbox[1] && z < o.bbox[3] && inRings(o.rings, x, z)) return false; if (e > d && Math.abs(this.ctx.height(x, z) - this.f.y0) > level) return false; if (e < d ? this.ctx.onRoad(x, z, paths) : this.ctx.onRoad(x, z, false)) return false; } return true;
  }
  private claimed(s: Side, a: number, b: number) { return (this.M.covers.get(s) ?? []).some(c => c.s0 < b && c.s1 > a); }
  private claim(s: Side, a: number, b: number, ground = true, upper = true, y0 = -1e9, y1 = 1e9) { let l = this.M.covers.get(s); if (!l) this.M.covers.set(s, (l = [])); l.push({ s0: Math.max(0, a), s1: Math.min(s.len, b), ground, upper, y0, y1 }); }
  private add(o: Spec): Vol {
    const s = o.side, v: Vol = { what: o.what, lod: o.lod ?? 2, x: s.x, z: s.z, dx: s.dx, dz: s.dz, s0: o.s0, s1: o.s1, d0: o.d0, d1: o.d1, y0: o.y0, y1: o.y1, faces: o.faces, st: o.st ?? this.st, roof: o.roof, sides: [], solid: o.solid ?? true, floor: o.floor, ...o.more }, ring = 7 + this.M.vols.length;
    for (const k of SIDES) { if (!(o.faces & k)) continue; const p = blankSide(v, k, ring), w = o.win?.(k, p.side.len); if (w) { p.zones.length = 0; plainSide(p, w.rows, w.n, w.margin ?? .5, this.hash8); } v.sides.push(p); } this.M.vols.push(v); return v;
  }
  /** Roof like the main one. */
  private roof(kind: VolRoof['kind'], eave = .55, slope?: number): VolRoof { const R = this.st.roof, tiled = R.slot === S.tile || R.slot === S.shingle; return { kind, slope: slope ?? (tiled ? Math.max(.3, Math.min(.6, this.rp.slope || .42)) : .3), eave, slot: kind === 'flat' ? S.roofing : tiled ? R.slot : S.metal, tint: kind === 'flat' ? [176, 172, 163] : tiled ? R.tint : this.st.metalTint, parapet: kind === 'flat' ? .45 : undefined, rich: R.rafters }; }
  /** Metres from the wall back to where the main roof is as high as y. */
  private meets(s: Side, y: number) { return this.rp.kind === 'pitched' ? Math.max(0, (y - this.rp.y0) / this.rp.slope - this.eave(s)) : 0; }

  /** Parking structures: lift tower and escape stair. */
  deck() { if (this.site.area > 700) this.tower(); this.stair(.85); }
  // ── buildings with storeys ──
  block() {
    const { site, st, r, f } = this, s = site.front, H = f.total, L = s.len, A = site.area, mission = st.id === 'quad' || st.id === 'mission' || st.id === 'mission-shop', pitched = this.rp.kind === 'pitched';
    if (st.id === 'church') this.steeple(); else if (st.id !== 'shopfront' && st.id !== 'mission-shop') {
      if (A > 260 && L > 9) this.entrance(mission);
      const corner = { quad: .5, mission: .42, academic: .4, medical: .5, office: .28, school: .16, apartments: .22, tower: 0 }[st.id] ?? 0; if (L > 27 && H > 5 && r.chance(corner)) this.pavilions();
      const tower = { quad: .4, mission: .34, academic: .5, medical: .75, office: .45, school: .25, apartments: .3, tower: .5 }[st.id] ?? 0; if (A > 380 && H > 5 && r.chance(tower)) this.tower();
      if (mission && L > 20 && H > 6.6 && f.gh && s.path > 4.4 && r.chance(.45)) this.leanTo(s); if (st.id === 'school' && L > 14 && r.chance(.6)) this.leanTo(s);
      if (st.id === 'apartments' || (st.id === 'mission' && st.fh < 3.5) || st.id === 'tower') this.boxBays(st.id === 'tower' ? 1.1 : .8);
      this.shafts(); this.stair({ apartments: .3, school: .4, academic: .22, office: .2, mission: st.fh < 3.5 ? .3 : .05 }[st.id] ?? 0);
    }
    if (st.id === 'shopfront' || st.id === 'mission-shop') this.shop();
    if (pitched) { this.dormers(mission ? (st.fh < 3.5 ? .55 : .3) : st.id === 'apartments' ? .5 : st.id === 'academic' ? .12 : .25); this.chimneys(mission ? .5 : st.id === 'apartments' ? .3 : .08); if (mission && A > 500 && r.chance(.24)) this.cupola(); if (this.rp.sk?.caps.length && A > 700) this.monitor(); }
  }
  /** Projecting entrance: a walk-in porch with arches or posts, one storey or the full height, under a gable, a hip or a parapet. */
  private entrance(mission: boolean) {
    const { site, st, r, f, rp } = this, s = site.front, L = s.len, H = f.total, big = site.area > 1100 && L > 30, three = big && r.chance(.6), modern = !mission, posts = modern || (st.id === 'mission' && r.chance(.25)), D = modern ? r.range(2.6, 3.6) : r.range(2.2, 2.9), pitch = three ? 3.3 : 3.1, W = three ? pitch * 3 + .9 : modern ? Math.min(L * .4, r.range(5, 8)) : r.range(4.4, 5.2);
    if (W > L - 3) return; const c = Math.max(W / 2 + 1, Math.min(L - W / 2 - 1, site.doorS)), a = c - W / 2, b = c + W / 2; if (Math.abs(this.ctx.height(s.x + s.dx * c, s.z + s.dz * c) + .15 - f.y0) > .5 || !this.free(s, a, b, D, 1.4, false)) return;
    const storeys2 = !!(f.gh ? f.floors : f.floors > 1), full = storeys2 && H > 6 && (modern ? r.chance(.3) : r.chance(.6)), low = Math.min(f.groundTop, rp.wallTop - .3), kind = r(), flat = rp.kind !== 'pitched' || (modern && r.chance(.6)); let y1 = full ? rp.wallTop + (flat ? .5 : r.range(-.2, .9)) : Math.min(low - .25, f.y0 + 4.1); const ceil = Math.min(f.y0 + 4, full ? f.groundTop - .3 : y1 - .3); if (ceil - f.y0 < 2.5) return;
    let roof: VolRoof = flat ? { ...this.roof('flat', 0), parapet: full ? .6 : modern ? 0 : .5 } : this.roof(kind < .55 ? 'front' : 'hip', full ? .6 : .45, full ? undefined : Math.min(.42, this.st.roof.slope)); if (!full && !flat && three) roof = this.roof('hip', .45, .3); if (!flat && !full) { y1 = Math.min(y1, f.y0 + 3.75); if (storeys2 && roof.kind !== 'flat') roof.slope = Math.max(.12, Math.min(roof.slope, (f.groundTop + .72 - y1 - .16) / (roof.kind === 'hip' ? Math.min(W / 2, D) + .45 : W / 2 + .45))); }
    const terrace = mission && !full && storeys2 && rp.kind === 'pitched' && r.chance(.3); if (terrace) { y1 = Math.min(low - .1, f.y0 + 4); roof = { ...this.roof('flat', 0), parapet: 0, balusters: true }; }
    if (!flat && !terrace) { const top = topOf({ s0: a, s1: b, d0: 0, d1: D, y1, roof } as Vol); roof.back = full ? this.meets(s, top) + .2 : roof.kind === 'hip' ? D : rp.kind === 'pitched' && !storeys2 ? this.meets(s, top) + .2 : 0; }
    const n = three ? 3 : 1, arch: WindowStyle = { ...st.win, kind: Win.Arcade, w: three ? 2.45 : Math.min(3, W - 1.5), h: Math.min(3.45, ceil - f.y0 - .25), sill: 0, arch: true, reveal: .5, frame: 0, mx: 0, my: 0, sillBox: false, lintel: false, pair: false, split: 1 }, upper = rowsOf(f, st, null).filter(q => q.kind !== 'ground').map(q => ({ ...q, field: three ? q.field : this.accent() ?? q.field })), rows: Row[] = [{ y0: f.y0, fh: f.gh || Math.min(f.fh, H), floors: 1, field: posts ? null : arch, kind: 'ground' }, ...(full ? upper : [])];
    const post = modern ? .16 : .2, k = Math.max(2, Math.round(W / 3.4) + 1), v = this.add({ what: 'entrance', side: s, s0: a, s1: b, d0: 0, d1: D, y0: site.base, y1, faces: FRONT | LEFT | RIGHT, roof, floor: posts ? undefined : f.y0, st: posts && modern ? { ...st, wall: r.chance(.5) ? S.metal : st.wall, wallTint: st.wallTint } : st,
      win: (face, len) => (face === FRONT ? { rows, n, margin: three ? .45 : .35 } : posts || len < 2.3 ? null : { rows: [{ ...rows[0], field: { ...arch, w: len - 1.15, h: Math.min(arch.h, 2.9) } }, ...(full ? upper.map(q => ({ ...q, field: null })) : [])], n: 1, margin: .1 }),
      more: { hollow: { y0: f.y0, y1: ceil, t: .45, posts, round: !modern || r.chance(.4), post, at: Array.from({ length: k }, (_, i) => a + .1 + post + ((W - .2 - post * 2) * i) / (k - 1)) }, belts: full && st.course && !posts ? [f.groundTop] : undefined } }); if (posts && modern && v.st.wall === S.metal) v.st.wallTint = st.metalTint;
    this.claim(s, a, b, true, full, -1e9, full ? 1e9 : y1); site.doorS = c; this.M.entrance = v;
    if (mission && full && roof.kind === 'front' && r.chance(.45)) { roof.kind = 'side'; roof.eave = .1; roof.back = undefined; this.missionGable({ ...s, x: s.x - s.dz * D, z: s.z + s.dx * D } as Side, a, b, y1); }
  }
  private accent(): WindowStyle | null { const a = this.st.rhythm.accent; return a && a.kind !== Win.Ribbon ? a : null; }
  /** Curved gable of the mission revival. */
  private missionGable(s: Side, a: number, b: number, y: number, rise = (b - a) * .42) {
    const c = (a + b) / 2, h = (b - a) / 2 + .12, half: number[][] = [[h, 0], [h, rise * .18], [h * .86, rise * .2], [h * .78, rise * .34], [h * .62, rise * .46], [h * .5, rise * .5], [h * .48, rise * .72], [h * .38, rise * .88], [h * .2, rise * .98], [0, rise]], pts: number[] = []; for (const q of half) pts.push(c + q[0], y - .2 + q[1]); for (const q of half.slice(0, -1).reverse()) pts.push(c - q[0], y - .2 + q[1]);
    this.M.plates.push({ side: s, pts, d0: -.42, d1: .06, slot: this.st.wall, tint: this.st.wallTint, eye: b - a > 4 ? [c, y - .2 + rise * .52, Math.min(.55, (b - a) * .08)] : undefined });
  }
  /** Corners that step forward and rise above the eave. */
  private pavilions() {
    const { site, st, r, f, rp } = this, s = site.front, l = site.sides[0], n = l.length, L = s.len, flat = rp.kind !== 'pitched', both = r.chance(.72), raise = flat ? r.range(.7, 1.6) : r.range(1, 2.3), W = Math.max(5, Math.min(9, L * r.range(.14, .19))), glass = flat && r.chance(.4), pick = r.chance(.5) ? 1 : 0;
    for (const end of [0, 1]) {
      if (!both && end !== pick) continue; const q = end ? l[(s.i + 1) % n] : l[(s.i + n - 1) % n], turn = end ? s.turn1 : s.turn0, pr = this.eave(s) + (flat ? .45 : .24), pq = Math.max(this.eave(q), this.eave(s)) + (flat ? .45 : .24); if (turn < .97 || q.len < 8 || share(q.blocked) + share(s.blocked) > 0) continue;
      const D = Math.min(W, q.len * .5), a = end ? L - W : -pq, b = end ? L + pq : W; if (this.claimed(s, a - .5, b + .5) || !this.free(s, Math.max(0, a), Math.min(L, b), pr) || !this.free(q, end ? 0 : q.len - D, end ? D : q.len, pq)) continue;
      const w: Style = glass ? { ...st, wall: st.wall === S.panel ? S.concrete : S.panel, wallTint: shade(st.metalTint, 1.5) } : flat && r.chance(.5) ? { ...st, wall: st.wall === S.stone ? S.stucco : S.stone, wallTint: shade(st.wallTint, .94) } : st, attic = raise > 1.5 && !flat, y1 = rp.wallTop + raise, rows = rowsOf(f, w, st.ground && !st.ground.loggia ? st.ground.win : { ...st.win, h: 2.3, arch: st.ground?.loggia ?? false }).map(o => ({ ...o, field: glass ? { ...st.win, kind: Win.Curtain, w: 3, h: o.fh - .7, sill: .3, mx: 2, my: 2, arch: false, sillBox: false, lintel: false, pair: false, split: 1 } : o.kind === 'ground' ? o.field : this.accent() ?? o.field })); if (attic) rows.push({ y0: rp.wallTop - .3, fh: raise, floors: 1, field: { ...belfry(st), h: raise - .75, split: 2 }, kind: 'top' });
      this.add({ what: 'pavilion', side: s, s0: a, s1: b, d0: -D, d1: pr, y0: site.base, y1, faces: FRONT | RIGHT | BACK | LEFT, st: w, floor: f.y0, roof: flat ? { ...this.roof('flat', 0), parapet: .7 } : this.roof('hip', .6), win: (face, len) => (face === FRONT || face === (end ? RIGHT : LEFT) ? { rows, n: glass || len < 6.6 ? 1 : 2, margin: .7 } : null), more: { belts: st.course ? [f.groundTop] : undefined } });
      this.claim(s, Math.max(0, a), Math.min(L, b)); this.claim(q, end ? 0 : q.len - D, end ? D : q.len);
    }
  }
  /** Stair or lift tower: narrow, taller than the rest, slit windows, its own roof. */
  private tower() {
    const { site, st, r, f, rp } = this, flat = rp.kind !== 'pitched', long = site.sides[0].filter(s => s.len > 13 && !s.blocked.length).sort((a, b) => b.len - a.len).slice(0, 3); if (!long.length) return; const s = r.chance(.6) && long.includes(site.front) ? site.front : r.pick(long), W = r.range(3.9, 5.4), pr = this.eave(s) + (flat ? r.range(.5, 1.5) : .24), e = this.M.entrance;
    const at = s === site.front && st.form === 'deck' ? s.len - W / 2 - 1 : s === site.front && e ? (r.chance(.5) ? e.s1 + W / 2 + .05 : e.s0 - W / 2 - .05) : s.len * r.pick([.22, .3, .5, .7, .78]), a = at - W / 2, b = at + W / 2; if (a < .8 || b > s.len - .8 || this.claimed(s, a, b) || (s === site.front && !e && Math.abs(at - site.doorS) < W) || !this.free(s, a, b, pr)) return;
    const raise = Math.min(4.6, Math.max(2.3, f.total * r.range(.22, .36))), blank = flat && r.chance(.5), w: Style = flat ? { ...st, wall: r.chance(.5) ? S.concrete : st.wall === S.stone ? S.stucco : S.stone, wallTint: shade(st.wallTint, r.range(.86, 1.03)) } : st, slit: WindowStyle = { ...st.win, kind: Win.Punched, w: .62, h: 1.7, sill: 1, arch: !flat, mx: 0, my: 2, sillBox: false, lintel: false, pair: false, split: 1 }, y1 = rp.wallTop + raise, rows = rowsOf(f, st, slit).map(q => ({ ...q, field: q.kind === 'ground' && !flat ? null : slit })), top: Row = { y0: rp.wallTop + raise - 2.15, fh: 2.15, floors: 1, field: blank ? null : { ...belfry(st), split: flat ? 1 : 2 }, kind: 'top' };
    if (flat && !blank && r.chance(.5)) { for (const q of rows) q.field = { ...slit, kind: Win.Curtain, w: 2.4, h: q.fh - .3, sill: .15, arch: false, mx: 1, my: 2 }; } const D = W + r.range(-.4, .8);
    this.add({ what: 'tower', side: s, s0: a, s1: b, d0: pr - D, d1: pr, y0: site.base, y1, faces: 15 & 0 | FRONT | RIGHT | BACK | LEFT, st: w, floor: f.y0, roof: flat ? { ...this.roof('flat', 0), parapet: .5 } : this.roof('hip', .6, Math.max(.45, st.roof.slope)), win: face => (face === FRONT ? { rows: [...rows, top], n: 1, margin: .6 } : face === LEFT || face === RIGHT || !flat ? { rows: [{ ...top, y0: site.base, fh: 1, field: null }, top], n: 1, margin: .6 } : null), more: { belts: flat ? undefined : [y1 - 2.3] } }); this.claim(s, a, b);
  }
  /** Arcade or covered walk that leans against the ground floor. */
  private leanTo(s: Side) {
    const { site, st, r, f } = this, school = st.id === 'school', D = school ? 2.6 : 2.8, y1 = f.y0 + Math.min(school ? 2.75 : 3.6, f.groundTop - f.y0 - (school ? .35 : .55)); if (y1 - f.y0 < 2.4 || s.hi - s.lo > .9) return; const cov = [...(this.M.covers.get(s) ?? [])].sort((a, b) => a.s0 - b.s0), hollow = this.M.entrance; let at = 0, done = false;
    for (const c of [...cov, { s0: s.len, s1: s.len }]) { const a = at + (at ? 0 : .4), b = c.s0 - (c.s0 >= s.len ? .4 : 0); at = Math.max(at, c.s1); if (b - a < 6.5 || !this.free(s, a, b, D, .8)) continue; const n = Math.max(2, Math.round((b - a) / (school ? 3.6 : 3.5))), w = (b - a) / n, arch: WindowStyle = { ...st.win, kind: Win.Arcade, w: Math.min(2.7, w - .75), h: Math.min(3.15, y1 - f.y0 - .3), sill: 0, arch: true, reveal: .5, frame: 0, mx: 0, my: 0, sillBox: false, lintel: false, pair: false, split: 1 }, fill: Row = { y0: f.y0, fh: y1 - f.y0, floors: 1, field: school ? null : arch, kind: 'ground' }, post = school ? .07 : .2;
      this.add({ what: 'arcade', side: s, s0: a, s1: b, d0: 0, d1: D, y0: site.base, y1, faces: FRONT | LEFT | RIGHT, floor: school ? undefined : f.y0, roof: { ...this.roof('shed', .4, .24) }, win: face => (face === FRONT ? { rows: [fill], n, margin: .02 } : school ? null : { rows: [{ ...fill, field: { ...arch, w: D - 1.05, h: Math.min(arch.h, 2.6) } }], n: 1, margin: .02 }), more: { hollow: { y0: f.y0, y1: y1 - (school ? .25 : .12), t: .42, posts: school, round: false, post, at: school ? Array.from({ length: n + 1 }, (_, i) => a + .1 + post + ((b - a - .2 - post * 2) * i) / n) : [] } } }); done = true; }
    if (done) this.M.arcade = { side: s }; void hollow; void r;
  }
  /** Projecting window bays in a row, from the ground or hung from the first floor. */
  private boxBays(depth: number) {
    const { site, st, r, f, rp } = this; if (!(f.gh ? f.floors : f.floors > 1) || r.chance(st.id === 'apartments' ? .3 : .45)) return; const hung = r.chance(.5), W = r.range(2.9, 3.9), y0 = hung ? f.groundTop - .05 : site.base, flat = rp.kind !== 'pitched', gable = !flat && r.chance(.5), y1 = flat ? rp.wallTop + (r.chance(.5) ? .5 : -.7) : rp.wallTop - .05, tint = r.chance(.5) ? shade(st.wallTint, r.range(.72, .92)) : st.wallTint, w: Style = { ...st, wallTint: tint, wall: st.wall === S.stucco && r.chance(.35) ? S.siding : st.wall }, wide: WindowStyle = { ...st.win, w: W - .9, h: 1.55, sill: .75, mx: 2, my: 0, pair: false, split: 1, arch: false }, small: WindowStyle = { ...wide, w: .55, mx: 0 }; let total = 0;
    for (const s of site.sides[0].filter(q => q.len > 13 && !q.blocked.length).sort((a, b) => b.len - a.len).slice(0, 4)) { const gap = W + r.range(5, 8.5), n = Math.min(5, Math.floor((s.len - 3) / gap)), pr = depth + (flat ? 0 : this.eave(s)); for (let i = 0; i < n && total < 10; i++) { const c = s.len / 2 + (i - (n - 1) / 2) * gap, a = c - W / 2, b = c + W / 2; if (a < 1 || b > s.len - 1 || this.claimed(s, a, b) || (s === site.front && !hung && Math.abs(c - site.doorS) < W / 2 + 1.6) || !this.free(s, a, b, pr)) continue; total++;
      const rows = rowsOf(f, st, null).map(q => ({ ...q, field: wide })).filter(q => !hung || q.kind !== 'ground'), roof = flat ? { ...this.roof('flat', 0), parapet: y1 > rp.wallTop ? .5 : 0 } : gable ? { ...this.roof('front', .4), back: 0 } : this.roof('none'); if (roof.kind === 'front') roof.back = this.meets(s, topOf({ s0: a, s1: b, d0: 0, d1: pr, y1, roof } as Vol)) + .2;
      this.add({ what: 'bay', side: s, s0: a, s1: b, d0: 0, d1: roof.kind === 'none' ? depth : pr, y0, y1: roof.kind === 'none' ? rp.wallTop + .02 : y1, faces: FRONT | LEFT | RIGHT, st: w, roof, lod: 1, floor: hung ? undefined : f.y0, solid: !hung || total < 6, win: face => (face === FRONT ? { rows, n: 1, margin: .2 } : depth > .75 ? { rows: rows.map(q => ({ ...q, field: small })), n: 1, margin: .05 } : null), more: { corbel: hung } }); this.claim(s, a, b, !hung, true, y0, roof.kind === 'none' ? 1e9 : y1); } }
  }
  /** Blank service shafts and lift cores on the long walls of large buildings. */
  private shafts() {
    const { site, st, r, f, rp } = this; if (site.area < 1200 || !/academic|medical|office|tower|quad/.test(st.id) || !r.chance(st.id === 'quad' ? .3 : .65)) return; const flat = rp.kind !== 'pitched'; let n = 0;
    for (const s of site.sides[0].filter(q => q !== site.front && q.len > 20 && !q.blocked.length).sort((a, b) => b.len - a.len).slice(0, 2)) for (const t of r.chance(.5) ? [.5] : [.28, .72]) { const W = r.range(2.6, 3.8), c = s.len * t, a = c - W / 2, b = c + W / 2, pr = this.eave(s) + (flat ? r.range(.7, 1.4) : .24); if (n > 2 || this.claimed(s, a, b) || !this.free(s, a, b, pr)) continue; n++; const w: Style = { ...st, wallTint: shade(st.wallTint, .93), wall: flat && st.wall === S.stucco ? S.concrete : st.wall };
      this.add({ what: 'shaft', side: s, s0: a, s1: b, d0: -1.6, d1: pr, y0: site.base, y1: rp.wallTop + (flat ? r.range(.9, 2) : r.range(1, 1.5)), faces: FRONT | RIGHT | BACK | LEFT, st: w, floor: f.y0, roof: flat ? { ...this.roof('flat', 0), parapet: .3 } : this.roof('hip', .45), win: face => (face === FRONT && r.chance(.5) ? { rows: rowsOf(f, st, null).map(q => ({ ...q, field: { ...st.win, kind: Win.Punched, w: .5, h: 1.3, sill: 1.1, arch: false, mx: 0, my: 0, sillBox: false, lintel: false, pair: false, split: 1 } })), n: 1 } : null) }); this.claim(s, a, b); }
  }
  /** Steel escape stair on a wall away from the front. */
  stair(chance: number) {
    const { site, st, r, f } = this, levels: number[] = [], n = Math.min(6, f.gh ? f.floors : f.floors - 1); if (n < 1 || !r.chance(chance)) return; for (let i = 0; i < n; i++) levels.push(f.groundTop + i * f.fh); const run = 1.3 * Math.max(f.groundTop - f.y0, f.fh) + 2.6;
    for (const s of site.sides[0].filter(q => q !== site.front && q.len > run + 1.6 && !q.blocked.length).sort((a, b) => a.len - b.len)) { const a = r.chance(.5) ? .8 : s.len - run - .8, b = a + run; if (this.claimed(s, a - .3, b + .3) || !this.free(s, a, b, 3)) continue; const g = Math.min(...[a, (a + b) / 2, b].map(q => this.ctx.height(s.x + s.dx * q - s.dz * 1.4, s.z + s.dz * q + s.dx * 1.4))); this.M.stairs.push({ side: s, s0: a, s1: b, levels: [g, ...levels], tint: r.chance(.6) ? [92, 96, 98] : shade(st.metalTint, 1.1) }); this.claim(s, a, b); return; }
  }
  /** Bell tower beside the front of a church. */
  private steeple() {
    const { site, st, r, f, rp } = this, s = site.front, A = site.area, W = Math.min(6.2, Math.max(2.6, Math.sqrt(A) * .16)); if (A < 160) return; this.chimneys(.1); const right = r.chance(.5), e = this.eave(s) + .24; let a = right ? s.len - W - .3 : .3; if (s.len < W + 5) a = right ? s.len - W * .8 : -W * .2; if (!this.free(s, Math.max(0, a), Math.min(s.len, a + W), e)) return; const y1 = rp.wallTop + Math.max(3.4, Math.min(9, f.total * .75)), bell: Row = { y0: y1 - 3.2, fh: 3.2, floors: 1, field: { ...belfry(st), w: Math.min(1.3, W * .35), h: 2.1, sill: .5, my: 3 }, kind: 'top' };
    this.add({ what: 'steeple', side: s, s0: a, s1: a + W, d0: e - W, d1: e, y0: site.base, y1, faces: FRONT | RIGHT | BACK | LEFT, floor: f.y0, roof: this.roof('hip', .35, r.pick([.6, 1.1, 2.1])), win: face => ({ rows: [{ y0: f.y0, fh: Math.min(5, f.total), floors: 1, field: face === FRONT ? { ...belfry(st), w: .7, h: 2.2, sill: 1.6 } : null, kind: 'ground' }, bell], n: 1, margin: .4 }), more: { belts: [y1 - 3.3, rp.wallTop] } }); this.claim(s, a, a + W); const n = site.sides[0].length, q = right ? site.sides[0][(s.i + 1) % n] : site.sides[0][(s.i + n - 1) % n]; if (a < 0) this.claim(q, q.len - W, q.len); else if (a + W > s.len) this.claim(q, 0, W);
  }
  /** Oriels over the shop windows, parapets with an outline. */
  private shop() {
    const { site, st, r, f, rp } = this, s = site.front, up = f.gh ? f.floors : 0, c = s.len / 2, flat = rp.kind === 'flat' && !!rp.inner;
    for (const q of site.sides[0]) { if (q.len < 6 || !(q === s || (q.street < 26 && q.facing > .5)) || share(q.blocked) > q.len * .3) continue;
      if (up && r.chance(.34) && q.street > 1.6) { const bay = 4, W = r.range(2.3, 2.9), n = Math.min(4, Math.max(1, Math.floor((q.len - 2) / 8))), d = r.range(.65, .85), y0 = f.groundTop + .22, y1 = Math.min(f.ceiling - .15, f.groundTop + (up - 1) * f.fh + 2.75), wide: WindowStyle = { ...st.win, w: W - .32, h: 1.9, sill: .55, mx: 2, my: 1, arch: false, pair: false, split: 1, lintel: false }, rows: Row[] = [{ y0: f.groundTop, fh: f.fh, floors: up, field: wide, kind: 'mid' }], hip = r.chance(.5); void bay;
        for (let i = 0; i < n; i++) { const m = (q.len * (i + .5)) / n, a = m - W / 2, b = m + W / 2; if (this.claimed(q, a, b) || a < .6 || b > q.len - .6) continue; this.add({ what: 'oriel', side: q, s0: a, s1: b, d0: 0, d1: d, y0, y1, faces: FRONT | LEFT | RIGHT, lod: 1, solid: false, st: { ...st, wall: S.trim, wallTint: st.trimTint, cut: S.trim }, roof: hip ? { ...this.roof('hip', .12, .5), back: d } : { ...this.roof('flat', 0), parapet: 0 }, win: face => (face === FRONT ? { rows, n: 1, margin: .1 } : { rows: rows.map(o => ({ ...o, field: { ...wide, w: Math.max(.36, d - .32), mx: 0 } })), n: 1, margin: 0 }), more: { corbel: true, belts: Array.from({ length: up }, (_, k) => f.groundTop + k * f.fh + .46) } }); this.claim(q, a, b, false, true, y0, y1); } }
      if (!flat || q.blocked.length && share(q.blocked) > 1) continue; const L = q.len, y = rp.wallTop, k = r(), tint = st.wallTint, slot = st.wall, m = q === s ? c : L / 2, W = Math.min(L * .4, r.range(4.5, 8)) / 2, h = r.range(.7, 1.3), put = (pts: number[], eye?: Plate['eye']) => this.M.plates.push({ side: q, pts, d0: -.3, d1: .02, slot, tint, eye }); if (L < 7 || k > .6) continue;
      if (k < .18) put([m + W, y - .1, m + W, y + h, m - W, y + h, m - W, y - .1]); else if (k < .32) put([m + W, y - .1, m + W, y + h * .35, m, y + h * 1.25, m - W, y + h * .35, m - W, y - .1]); else if (k < .44) { const p: number[] = [m + W, y - .1]; for (let i = 0; i <= 8; i++) { const t = (Math.PI * i) / 8; p.push(m + Math.cos(t) * W, y + .15 + Math.sin(t) * h); } p.push(m - W, y - .1); put(p); } else if (k < .54) put([m + W * 1.3, y - .1, m + W * 1.3, y + h * .45, m + W * .7, y + h * .45, m + W * .7, y + h, m - W * .7, y + h, m - W * .7, y + h * .45, m - W * 1.3, y + h * .45, m - W * 1.3, y - .1]); else this.missionGable(q, m - W, m + W, y, Math.min(2.2, W * .7)); }
  }

  // ── roofs ──
  /** Does the roof plane of side s run straight back from depth `t0` to `t1` over the width a..b? */
  private plane(s: Side, a: number, b: number, t0: number, t1: number) { const e = this.eave(s); if ((e <= 0 && this.rp.gable[s.ring]?.[s.i]) || t1 > (this.rp.sk?.top ?? 0)) return false; for (const q of [a, b]) for (const t of [t0, t1]) { const x = s.x + s.dx * q + s.dz * (t - e), y = -(s.z + s.dz * q - s.dx * (t - e)); if (!inRings(this.rp.outer, x, y) || edgeDist(this.rp.outer, x, y) < t - .06) return false; } return true; }
  dormers(chance: number, max = 9) {
    const { site, st, r, rp } = this; if (!r.chance(chance) || rp.slope < .2) return; const W = r.range(1.5, 2.1), h = r.range(1.15, 1.5), shed = r.chance(.3), kind: VolRoof['kind'] = shed ? 'shed' : r.chance(.4) ? 'hip' : 'front', slope = shed ? .12 : .5, t0 = r.range(1.5, 2.2), pitch = r.range(5.2, 8), win: WindowStyle = { ...st.win, kind: Win.Punched, w: W - .55, h: h - .35, sill: .2, arch: false, mx: 1, my: st.win.my ? 1 : 0, sillBox: true, lintel: false, shutters: false, pair: false, split: 1 }; let left = max;
    for (const s of site.sides[0].filter(q => q.len > 7).sort((a, b) => b.len - a.len).slice(0, 4)) { const n = Math.min(left, Math.floor((s.len - 4) / pitch) || (s.len > 8 ? 1 : 0)); for (let i = 0; i < n; i++) { const c = s.len / 2 + (i - (n - 1) / 2) * pitch, a = c - W / 2, b = c + W / 2, e = this.eave(s), y0 = rp.y0 + t0 * rp.slope, y1 = y0 + h, rise = shed ? 0 : (W / 2 + .2) * slope, back = (h + .16 + rise + (shed ? 0 : .1)) / (rp.slope - (shed ? slope : 0)); if (rp.slope - (shed ? slope : 0) < .15 || !this.plane(s, a - .3, b + .3, t0, t0 + back) || this.claimed(s, a - 1, b + 1)) continue; left--;
      const d1 = -(t0 - e), roof: VolRoof = { ...this.roof(kind, .22, slope), rich: false }; if (shed) roof.kind = 'shed'; const v = this.add({ what: 'dormer', side: s, s0: a, s1: b, d0: d1 - back, d1, y0: y0 - .15, y1, faces: FRONT | LEFT | RIGHT, roof, lod: 1, solid: false, win: face => (face === FRONT ? { rows: [{ y0, fh: h, floors: 1, field: win, kind: 'mid' }], n: 1, margin: .1 } : null) }); v.st = { ...v.st, gutters: false }; if (shed) v.y1 -= 0; } }
  }
  /** Stacks close to the ridge. */
  chimneys(chance: number, many = true) {
    const { site, st, r, rp } = this; if (!r.chance(chance)) return; const brick = st.wall === S.brick || st.wall === S.siding || (st.form === 'house' && r.chance(.6)), w: Style = { ...st, wall: brick ? S.brick : st.wall, wallTint: brick ? [139, 101, 87] : shade(st.wallTint, .97), plinth: null, corner: 'none' }, n = many ? 1 + r.int(Math.min(4, 1 + Math.floor(site.area / 700))) : 1; let k = 0;
    for (const s of site.sides[0].filter(q => q.len > 6).sort((a, b) => b.len - a.len).slice(0, 3)) for (const t of [.24, .76, .5]) { if (k >= n) return; const c = s.len * t; let d = 6; while (d > .8 && !this.plane(s, c - .5, c + .5, d, d)) d -= .7; if (d <= .8) continue; const e = this.eave(s), W = many ? r.range(1.1, 1.7) : r.range(.8, 1.1), y = rp.y0 + (d - .3) * rp.slope; k++; this.add({ what: 'chimney', side: s, s0: c - W / 2, s1: c + W / 2, d0: -(d - e) - .35, d1: -(d - e) + .35, y0: y - .5, y1: Math.max(rp.top + .5, y + 1.3), faces: FRONT | RIGHT | BACK | LEFT, st: w, roof: this.roof('none'), more: { cap: true } }); }
  }
  /** Small lantern on the ridge. */
  private cupola() {
    const { site, st, rp, r } = this, sk = rp.sk; if (!sk || sk.caps.length) return; let a: number[] | null = null, b: number[] | null = null, best = 2.5; for (const q of sk.facets) for (let i = 0; i < q.pts.length; i += 3) { const j = (i + 3) % q.pts.length; if (q.pts[i + 2] < sk.top - .02 || q.pts[j + 2] < sk.top - .02) continue; const l = Math.hypot(q.pts[j] - q.pts[i], q.pts[j + 1] - q.pts[i + 1]); if (l > best) { best = l; a = q.pts.slice(i, i + 3); b = q.pts.slice(j, j + 3); } } if (!a || !b) return;
    const x = (a[0] + b[0]) / 2, z = -(a[1] + b[1]) / 2, l = best, dx = (b[0] - a[0]) / l, dz = -(b[1] - a[1]) / l, w = r.range(1.1, 1.5), y = rp.top, side: Side = { ...site.front, x, z, dx, dz, len: w * 2 }, h = r.range(1.9, 2.5), win: WindowStyle = { ...belfry(st), w: .7, h: h - .85, sill: .3, split: 2 };
    this.add({ what: 'cupola', side, s0: -w, s1: w, d0: -w, d1: w, y0: y - w * rp.slope - .3, y1: y + h, faces: FRONT | RIGHT | BACK | LEFT, roof: this.roof('hip', .35, .6), win: () => ({ rows: [{ y0: y + .2, fh: h - .3, floors: 1, field: win, kind: 'top' }], n: 1, margin: .15 }), st: { ...st, plinth: null, corner: 'none', gutters: false }, more: { belts: [y + .15] } });
  }
  /** Deep buildings end in a flat well behind the tiles: a raised hall with clerestory windows stands in it. */
  private monitor() {
    const { site, st, rp, r } = this, cap = rp.sk!.caps[0][0]; if (!r.chance(.6)) return; const s = site.sides[0].slice().sort((a, b) => b.len - a.len)[0]; let cx = 0, cy = 0; const n = cap.length / 2; for (let i = 0; i < n; i++) { cx += cap[i * 2] / n; cy += cap[i * 2 + 1] / n; } if (!inRings(rp.sk!.caps[0], cx, cy)) return; const room = edgeDist(rp.sk!.caps[0], cx, cy); if (room < 3.6) return;
    let L = room - 1; const dir = (k: number) => inRings(rp.sk!.caps[0], cx + s.dx * k, cy - s.dz * k) && edgeDist(rp.sk!.caps[0], cx + s.dx * k, cy - s.dz * k) > Math.min(room * .8, 5); while (L < s.len * .3 && dir(L + 1.5) && dir(-L - 1.5)) L += 1.5; const D = Math.min(room - 1.4, 4), side: Side = { ...s, x: cx, z: -cy, len: L * 2 }, h = r.range(1.7, 2.3), win: WindowStyle = { ...st.win, kind: Win.Clerestory, w: 2.3, h: h - .85, sill: .4, arch: false, mx: 2, my: 0, sillBox: false, lintel: false, pair: false, split: 1 };
    this.add({ what: 'monitor', side, s0: -L, s1: L, d0: -D, d1: D, y0: rp.top - .05, y1: rp.top + h, faces: FRONT | RIGHT | BACK | LEFT, roof: this.roof(r.chance(.5) ? 'side' : 'hip', .6), st: { ...st, plinth: null, corner: 'none' }, win: (face, len) => (face === FRONT || face === BACK ? { rows: [{ y0: rp.top, fh: h, floors: 1, field: win, kind: 'top' }], n: Math.max(1, Math.round(len / 3)), margin: .5 } : null) });
  }

  // ── houses ──
  house() {
    const { site, st, r, f, rp } = this, s = site.front, L = s.len; if (st.form === 'shed' || site.area < 55) return; const pitched = rp.kind === 'pitched';
    if (pitched) { this.dormers(st.id === 'craftsman' ? .45 : st.id === 'ranch' ? .2 : .1, 2); if (st.chimney) this.chimneys(1, false); }
    if (L > 6.5 && st.id !== 'eichler' && r.chance(.42) && s.street > 3) { const W = r.range(1.9, 2.5), d = r.range(.5, .7), left = site.doorS > L / 2, gate = st.garage ? (L > 11.5 ? 4.9 : L > 6.2 ? 2.6 : 0) : 0, door = !gate ? site.doorS : left ? Math.max(site.doorS, gate + 1.5) : Math.min(site.doorS, L - gate - 1.5); // the garage stands on the other side of the front door, see doorsOf
      const lo = !gate ? (left ? .6 : door + 1.3) : left ? door + 1.3 : .6, hi = !gate ? (left ? door - 1.3 : L - .6) : left ? L - .6 : door - 1.3, c = lo + W / 2 + Math.max(0, hi - lo - W) * r.range(.3, .7), a = c - W / 2, b = c + W / 2; if (hi - lo > W && this.free(s, a, b, d)) { const y0 = f.y0 + .5, y1 = Math.min(f.y0 + 2.45, rp.wallTop - .35), wide: WindowStyle = { ...st.win, w: W - .35, h: 1.45, sill: .35, mx: 2, my: 1, arch: false, pair: false, split: 1, shutters: false, lintel: false }; if (y1 - y0 > 1.7) { this.add({ what: 'baywin', side: s, s0: a, s1: b, d0: 0, d1: d, y0, y1, faces: FRONT | LEFT | RIGHT, lod: 1, solid: false, st: { ...st, wall: S.trim, wallTint: st.trimTint, cut: S.trim, corner: 'none', gutters: false }, roof: { ...this.roof('hip', .15, .5), back: d, rich: false }, win: face => (face === FRONT ? { rows: [{ y0, fh: y1 - y0, floors: 1, field: wide, kind: 'mid' }], n: 1, margin: .05 } : { rows: [{ y0, fh: y1 - y0, floors: 1, field: { ...wide, w: Math.max(.36, d - .2), mx: 0 }, kind: 'mid' }], n: 1, margin: 0 }), more: { corbel: true } }); this.claim(s, a, b, true, false, y0, y1); } } }
  }
}
