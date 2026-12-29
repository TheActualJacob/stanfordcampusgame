/** What stands on flat roofs and flat wells behind tiles: plant screens, air handlers, ducts, skylights, solar rows; solar panels and vents on slopes. */
import { rng } from '../../core/rng';
import { BACK, BOTTOM, FRONT, LEFT, RIGHT, TOP, Wall, type MeshBuilder, type RGB, type SolidBuilder } from './mesh';
import { edgeDist, inRings, orientedBox, type Ring } from './poly';
import type { RoofPlan } from './roof';
import type { Site } from './site';
import type { Style } from './styles';
import type { Massing } from './massing';
import { S } from './types';

type Kind = 'screen' | 'unit' | 'duct' | 'skylight' | 'solar' | 'hut' | 'vent' | 'slope';
export interface Fix { kind: Kind; /** Coarsest level: 0 near, 1 mid, 2 far. */ lod: 0 | 1 | 2; x: number; z: number; dx: number; dz: number; /** Half sizes along and across. */ u: number; v: number; y0: number; y1: number; tint: RGB; /** Slope of panels lying on a roof. */ k?: number }
const GALV: RGB = [168, 172, 174], WHITE: RGB = [214, 214, 208], SOLAR: RGB = [34, 42, 62], PIPE: RGB = [140, 144, 146], SIDES = FRONT | BACK | LEFT | RIGHT;

/** `big` only plans what shows from afar. */
export function fixtures(site: Site, st: Style, rp: RoofPlan, M: Massing, big = false): Fix[] {
  const out: Fix[] = [], r = rng(site.hash ^ 0x7f4a), A = site.area; if (st.form === 'canopy' || st.form === 'stand' || rp.kind === 'skillion') return out;
  const well = rp.kind === 'pitched' && rp.sk?.caps.length && st.form === 'block' ? rp.sk.caps[0] : null, deck: Ring[] | null = rp.kind === 'flat' ? rp.inner ?? site.rings : well, y = rp.kind === 'flat' ? rp.deck : rp.top;
  if (deck && A > 45) {
    const o = orientedBox(deck[0]), ux = o.ux, uy = o.uy, used: number[][] = []; for (const v of M.vols) if (v.y1 > y + .3) { const s = (v.s0 + v.s1) / 2, d = (v.d0 + v.d1) / 2, x = v.x + v.dx * s - v.dz * d, z = -(v.z + v.dz * s + v.dx * d), R = Math.hypot(v.s1 - v.s0, v.d1 - v.d0) / 2 + .6; used.push([x * ux + z * uy, -x * uy + z * ux, R, R]); }
    const spot = (u: number, v: number, clear: number, tries: number, middle = false): [number, number] | null => {
      let best: [number, number] | null = null, score = -1; for (let t = 0; t < tries; t++) { const a = (r() - .5) * Math.max(0, o.w - 2 * u - 2 * clear), b = (r() - .5) * Math.max(0, o.d - 2 * v - 2 * clear), x = o.cx + ux * a - uy * b, z = o.cy + uy * a + ux * b, p = x * ux + z * uy, q = -x * uy + z * ux; if (used.some(k => Math.abs(k[0] - p) < k[2] + u + .5 && Math.abs(k[1] - q) < k[3] + v + .5)) continue; let ok = inRings(deck, x, z); for (const i of [-1, 1]) for (const j of [-1, 0, 1]) ok &&= inRings(deck, x + ux * i * (u + clear) - uy * j * (v + clear), z + uy * i * (u + clear) + ux * j * (v + clear)); if (!ok) continue; const e = edgeDist(deck, x, z); if (e < Math.min(u, v) + clear) continue; if (!middle) { used.push([p, q, u, v]); return [x, z]; } if (e > score) { score = e; best = [x, z]; } }
      if (best) used.push([best[0] * ux + best[1] * uy, -best[0] * uy + best[1] * ux, u, v]); return best;
    };
    const put = (kind: Kind, lod: 0 | 1 | 2, c: [number, number], u: number, v: number, y0: number, y1: number, tint: RGB) => out.push({ kind, lod, x: c[0], z: -c[1], dx: ux, dz: -uy, u, v, y0, y1, tint });
    const tech = /academic|medical|office|tower/.test(st.id) ? 1 : st.equipment ? .5 : .25;
    if (A > 650 && st.equipment && r.chance(.45 + tech * .4)) { const u = Math.min(o.w * r.range(.14, .26), 17), v = Math.min(o.d * r.range(.12, .2), 7.5), c = u > 2 && v > 1.6 ? spot(u, v, 2.2, 8, true) : null; if (c) put('screen', 2, c, u, v, y, y + (st.id === 'tower' ? 3.4 : r.range(2.1, 3)), r.chance(.5) ? GALV : st.metalTint); }
    else if (A > 300 && st.equipment) { const c = spot(2.2, 1.6, 1.4, 6); if (c) put('hut', 1, c, 2.2, 1.6, y, y + 2.6, [200, 200, 200]); }
    if (big) return out;
    const park = st.form === 'deck', lift = park ? 2.6 : 0; // panels over the top parking level stand on posts
    if (A > 380 && r.chance(park ? .75 : tech === 1 ? .5 : .35)) { // solar rows, all facing the same way
      const u = Math.min(park ? 16 : 9, o.w * (park ? .3 : .22)), n = Math.min(6, Math.floor((o.d - 5) / 4.4)), c = n > 0 ? spot(u, n * 1.05, 1.6, 7) : null; if (c) for (let i = 0; i < n; i++) { const b = (i - (n - 1) / 2) * 2.1; put('solar', 1, [c[0] - uy * b, c[1] + ux * b], u, .82, y + .3 + lift, y + .72 + lift, SOLAR); if (lift) out[out.length - 1].k = lift; } }
    if (park) return out;
    if (A > 250 && r.chance(.45)) { const n = 2 + r.int(3), u = r.range(.8, 1.3), c = spot(n * (u + .7), u, 1.4, 6); if (c) for (let i = 0; i < n; i++) { const a = (i - (n - 1) / 2) * (u * 2 + 1.2); put('skylight', 1, [c[0] + ux * a, c[1] + uy * a], u, u, y, y + .85, [66, 84, 96]); } }
    const rows = Math.min(4, Math.round((A / 700) * tech * r.range(.7, 1.3))); for (let k = 0; k < rows; k++) { const n = 2 + r.int(3), u = r.range(1, 1.7), v = r.range(.8, 1.2), h = r.range(1.3, 2), c = spot(n * (u + .55), v, 1.3, 5); if (!c) continue; const tint = r.chance(.5) ? GALV : WHITE; for (let i = 0; i < n; i++) { const a = (i - (n - 1) / 2) * (u * 2 + 1.1); put('unit', 1, [c[0] + ux * a, c[1] + uy * a], u, v, y + .15, y + h, tint); } put('duct', 0, [c[0] - uy * (v + .1), c[1] + ux * (v + .1)], n * (u + .5), .24, y + .45, y + .95, GALV); }
    const small = Math.min(12, Math.round((A / 100) * (st.equipment || .3) * r.range(.5, 1))); for (let k = 0; k < small; k++) { const u = r.range(.35, .8), v = r.range(.3, .6), c = spot(u, v, .8, 3); if (c) put(r.chance(.4) ? 'vent' : 'unit', 0, c, u, v, y, y + r.range(.5, 1.1), r.chance(.5) ? GALV : WHITE); }
  }
  if (rp.kind === 'pitched' && !big) for (const l of site.sides.slice(0, 1)) { // on the slopes
    const plane = (s: (typeof l)[number], a: number, b: number, t0: number, t1: number) => { const e = rp.over[0][s.i] ?? 0; if (t1 > (rp.sk?.top ?? 0) - .1) return false; for (const q of [a, b]) for (const t of [t0, t1]) { const x = s.x + s.dx * q + s.dz * (t - e), yy = -(s.z + s.dz * q - s.dx * (t - e)); if (!inRings(rp.outer, x, yy) || edgeDist(rp.outer, x, yy) < t - .06) return false; } return true; }, long = l.filter(s => s.len > 5 && !rp.gable[0][s.i]).sort((a, b) => b.len - a.len).slice(0, 5);
    const busy = (s: (typeof l)[number], a: number, b: number) => M.vols.some(v => v.x === s.x && v.z === s.z && v.s0 < b + .3 && v.s1 > a - .3);
    if (st.form === 'house' ? r.chance(.24) : A > 300 && r.chance(.2)) { const s = long.filter(q => q.dx > .2)[0] ?? long[0]; if (s) for (const [w, t1] of [[Math.min(12, s.len * .55), 3.9], [Math.min(5, s.len * .45), 2.9]] as const) { const c = s.len / 2, e = rp.over[0][s.i] ?? 0, t0 = .75, d = (t0 + t1) / 2 - e; if (w < 2 || !plane(s, c - w / 2, c + w / 2, t0, t1) || busy(s, c - w / 2, c + w / 2)) continue; out.push({ kind: 'slope', lod: 1, x: s.x + s.dx * c + s.dz * d, z: s.z + s.dz * c - s.dx * d, dx: s.dx, dz: s.dz, u: w / 2, v: (t1 - t0) / 2, y0: rp.y0 + ((t0 + t1) / 2) * rp.slope, y1: 0, tint: SOLAR, k: rp.slope }); break; } }
    const n = A > 60 ? Math.min(6, 1 + Math.floor(A / 200)) : 0; for (let i = 0; i < n && long.length; i++) { const s = long[i % long.length], c = s.len * r.range(.2, .8), t = r.range(1.4, 3.6), e = rp.over[0][s.i] ?? 0; if (!plane(s, c, c, t, t) || busy(s, c, c)) continue; const yy = rp.y0 + t * rp.slope; out.push({ kind: 'vent', lod: 0, x: s.x + s.dx * c + s.dz * (t - e), z: s.z + s.dz * c - s.dx * (t - e), dx: s.dx, dz: s.dz, u: .07, v: .07, y0: yy - .15, y1: yy + .5, tint: PIPE }); }
  }
  return out;
}

export function drawFixtures(m: MeshBuilder, st: Style, list: Fix[], level: 0 | 1 | 2) {
  const shell = m.shell, keep = m.tint.slice(), near = level === 2; m.shell = false; m.blank(1e4);
  for (const f of list) {
    if (f.lod + level < 2) continue; const w = new Wall(m, f.x, f.z, f.dx, f.dz), { u, v, y0, y1 } = f; m.tint[S.metal] = f.tint;
    if (f.kind === 'screen') { w.box(S.metal, -u, u, y0, y1, -v, v, near ? SIDES : SIDES | TOP); if (near) { for (const [x, z, dx, dz, L] of [[-u, v, 1, 0, u * 2], [u, v, 0, -1, v * 2], [u, -v, -1, 0, u * 2], [-u, -v, 0, 1, v * 2]] as const) { const q = new Wall(m, w.wx(x, z), w.wz(x, z), w.dx * dx - w.dz * dz, w.dz * dx + w.dx * dz), n = Math.max(1, Math.round(L / 1.6)); for (let i = 0; i <= n; i++) { const s = (L * i) / n; q.box(S.metal, s - .05, s + .05, y0, y1 + .08, 0, .08, FRONT | LEFT | RIGHT); } for (let y = y0 + .35; y < y1; y += .42) q.quad(S.metal, [.05, y + .22, .005], [L - .05, y + .22, .005], [L - .05, y, .07], [.05, y, .07], [0, .5, 1]); q.box(S.metal, 0, L, y1, y1 + .08, -.05, .05, FRONT | BACK | TOP); q.face(S.metal, 0, L, y0, y1, -.04, -1); } m.tint[S.metal] = GALV; w.box(S.metal, -u * .7, u * .1, y0, y1 - .5, -v * .55, v * .5, SIDES | TOP); w.box(S.metal, u * .3, u * .75, y0, y1 - .25, -v * .5, v * .4, SIDES | TOP); } }
    else if (f.kind === 'hut') { w.box(st.wall, -u, u, y0, y1, -v, v, SIDES | TOP); if (near) { m.tint[S.metal] = PIPE; w.box(S.trim, -u - .08, u + .08, y1 - .02, y1 + .1, -v - .08, v + .08, SIDES | TOP | BOTTOM); w.box(S.door, -.45, .45, y0 + .05, y0 + 2.1, v, v + .03, FRONT | LEFT | RIGHT | TOP); } }
    else if (f.kind === 'unit') { w.box(S.metal, -u, u, y0, y1, -v, v, SIDES | TOP); if (near && y1 - y0 > .9) { m.tint[S.metal] = PIPE; w.box(S.metal, -u * .62, u * .62, y1, y1 + .16, -v * .62, v * .62, SIDES | TOP); for (const k of [.25, .5, .75]) w.box(S.metal, -u * .85, u * .85, y0 + (y1 - y0) * k, y0 + (y1 - y0) * k + .05, v, v + .03, FRONT | TOP); } }
    else if (f.kind === 'duct') { w.box(S.metal, -u, u, y0, y1, -v, v, SIDES | TOP); for (const k of [-.6, 0, .6]) w.box(S.metal, u * k - .06, u * k + .06, y0 - .45, y0, -.06, .06, SIDES); }
    else if (f.kind === 'vent') { w.box(S.metal, -u, u, y0, y1, -v, v, SIDES | TOP); if (u > .2) w.box(S.metal, -u - .1, u + .1, y1, y1 + .1, -v - .1, v + .1, SIDES | TOP); }
    else if (f.kind === 'skylight') { const h = y0 + .32; m.tint[S.trim] = WHITE; w.box(S.trim, -u, u, y0, h, -v, v, SIDES); w.quad(S.metal, [-u, h, v], [u, h, v], [u, y1, 0], [-u, y1, 0], [0, 1, 1]); w.quad(S.metal, [-u, h, -v], [u, h, -v], [u, y1, 0], [-u, y1, 0], [0, 1, -1]); for (const k of [-1, 1]) w.quad(S.trim, [u * k, h, v], [u * k, h, -v], [u * k, y1, 0], [u * k, y1, 0], [k, 0, 0]); if (near) for (const k of [-1, 0, 1]) for (const e of [-1, 1]) w.quad(S.trim, [u * k * .97 - .03, h + .02, v * e], [u * k * .97 + .03, h + .02, v * e], [u * k * .97 + .03, y1 + .03, 0], [u * k * .97 - .03, y1 + .03, 0], [0, 1, e]); }
    else if (f.kind === 'solar') { w.quad(S.metal, [-u, y0, v], [u, y0, v], [u, y1, -v], [-u, y1, -v], [0, 1, .3]); m.tint[S.metal] = GALV; w.quad(S.metal, [-u, y0 - .25, -v], [u, y0 - .25, -v], [u, y1, -v], [-u, y1, -v], [0, 0, -1]); if (near) panelLines(w, u, v, y => y0 + ((v - y) / (2 * v)) * (y1 - y0) + .02, u, 1); if (f.k) { w.quad(S.metal, [-u, y0 - .02, v], [u, y0 - .02, v], [u, y1 - .02, -v], [-u, y1 - .02, -v], [0, -1, 0]); const n = Math.max(1, Math.round(u / 3)); for (let i = 0; i <= n; i++) { const s = -u + .3 + ((2 * u - .6) * i) / n; w.box(S.metal, s - .07, s + .07, y0 - f.k - .3, y0 + .2, -.07, .07, near ? SIDES : FRONT | LEFT); } } }
    else if (f.kind === 'slope') { const k = f.k!, at = (d: number) => y0 - d * k + .14; w.quad(S.metal, [-u, at(v), v], [u, at(v), v], [u, at(-v), -v], [-u, at(-v), -v], [0, 1, .2]); m.tint[S.metal] = GALV; w.quad(S.metal, [-u, at(v) - .12, v], [u, at(v) - .12, v], [u, at(v), v], [-u, at(v), v], [0, 0, 1]); for (const e of near ? [-1, 1] : []) w.quad(S.metal, [u * e, at(v) - .12, v], [u * e, at(v), v], [u * e, at(-v), -v], [u * e, at(-v) - .12, -v], [e, 0, 0]); if (near) panelLines(w, u, v, y => at(y) + .012, u, Math.max(1, Math.round(v))); }
  }
  m.tint = keep; m.shell = shell;
}
/** Frames of the single modules. */
function panelLines(w: Wall, u: number, v: number, y: (d: number) => number, L: number, rows: number) { const n = Math.max(1, Math.round((u * 2) / 1.05)), t = .018; for (let i = 0; i <= n; i++) { const s = -L + (2 * L * i) / n; w.quad(S.metal, [s - t, y(v), v], [s + t, y(v), v], [s + t, y(-v), -v], [s - t, y(-v), -v], [0, 1, 0]); } for (let i = 0; i <= rows; i++) { const d = -v + (2 * v * i) / rows; w.quad(S.metal, [-L, y(d + t), d + t], [L, y(d + t), d + t], [L, y(d - t), d - t], [-L, y(d - t), d - t], [0, 1, 0]); } }

/** Only what is tall enough to stop a player. */
export function solidFixtures(q: SolidBuilder, list: Fix[]) { for (const f of list) if ((f.kind === 'screen' || f.kind === 'hut' || (f.kind === 'unit' && f.lod)) && f.y1 - f.y0 > .9) { const w = new Wall(null!, f.x, f.z, f.dx, f.dz); q.box(w, -f.u, f.u, f.y0 - .15, f.y1, -f.v, f.v); } }
