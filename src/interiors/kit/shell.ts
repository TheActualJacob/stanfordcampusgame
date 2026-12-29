/** Walls, floors, windows and doors of a room. Walls run from a to b with the room on the right-hand side. */
import type { Mesh } from './mesh';
import type { Portal, V3 } from '../plan';

export interface Hole { /** along the wall, from a */ s0: number; s1: number; y0: number; y1: number; /** depth of the reveal */ t?: number; kind?: 'window' | 'door' | 'open'; /** panes across and down */ panes?: [number, number]; frame?: number; sill?: number; open?: number }
export interface WallStyle { paint?: () => void; reveal?: () => void; frame?: () => void; skirting?: number | false; skirt?: () => void; cornice?: number; cell?: number; /** height of a lower part with its own look */ dado?: number; dadoPaint?: () => void; rail?: boolean }

export class Shell {
  portals: Portal[] = [];
  constructor(private m: Mesh) {}
  floor(x0: number, z0: number, x1: number, z1: number, y = 0, cell = .14, along: 'x' | 'z' = 'x') { this.m.rect([x0, y, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], { cell, swap: along === 'x' }); return this; }
  ceiling(x0: number, z0: number, x1: number, z1: number, y: number, cell = .3) { this.m.rect([x0, y, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], { cell }); this.roof(x0, z0, x1, z1, y); return this; }
  /** Second layer above the ceiling, against light that leaks through the corners. */
  roof(x0: number, z0: number, x1: number, z1: number, y: number) { const m = this.m, k = { ...m.mat }; m.use('paint', 0x8a8378, .9); m.rect([x0, y + .2, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], { cell: 6 }); m.mat = k; return this; }
  wall(a: [number, number], b: [number, number], H: number, holes: Hole[] = [], o: WallStyle = {}) {
    const m = this.m, L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, nx = -dz, nz = dx, P = (s: number, y: number, d: number): V3 => [a[0] + dx * s + nx * d, y, a[1] + dz * s + nz * d], base = { ...m.mat }, cell = o.cell ?? .2;
    const paint = o.paint ?? (() => { m.mat = { ...base }; }), piece = (s0: number, s1: number, y0: number, y1: number) => { if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return; const d = o.dado ?? 0; if (d && y0 < d && o.dadoPaint) { o.dadoPaint(); m.rect(P(s0, y0, 0), [(s1 - s0) * dx, 0, (s1 - s0) * dz], [0, Math.min(d, y1) - y0, 0], { cell }); if (y1 > d) { paint(); m.rect(P(s0, d, 0), [(s1 - s0) * dx, 0, (s1 - s0) * dz], [0, y1 - d, 0], { cell }); } } else { paint(); m.rect(P(s0, y0, 0), [(s1 - s0) * dx, 0, (s1 - s0) * dz], [0, y1 - y0, 0], { cell }); } };
    const cuts = [0, L, ...holes.flatMap(h => [h.s0, h.s1])].sort((p, q) => p - q); for (let i = 0; i < cuts.length - 1; i++) { const s0 = cuts[i], s1 = cuts[i + 1], mid = (s0 + s1) / 2, on = holes.filter(h => mid > h.s0 && mid < h.s1).sort((p, q) => p.y0 - q.y0); let y = 0; for (const h of on) { piece(s0, s1, y, h.y0); y = h.y1; } piece(s0, s1, y, H); }
    for (const h of holes) {
      const t = h.t ?? .16, w = h.s1 - h.s0, k = .12; (o.reveal ?? paint)();
      m.rect(P(h.s0, h.y0, 0), [-nx * t, 0, -nz * t], [0, h.y1 - h.y0, 0], { cell: k }); m.rect(P(h.s1, h.y0, -t), [nx * t, 0, nz * t], [0, h.y1 - h.y0, 0], { cell: k }); m.rect(P(h.s0, h.y1, -t), [dx * w, 0, dz * w], [nx * t, 0, nz * t], { cell: k }); if (h.y0 > .02) m.rect(P(h.s0, h.y0, 0), [dx * w, 0, dz * w], [-nx * t, 0, -nz * t], { cell: k });
      const ry = Math.atan2(-dz, dx); // wall frame: x along the wall, z into the room
      if (h.kind === 'window' || !h.kind) { m.push(...P(h.s0, h.y0, -t), ry); (o.frame ?? (() => m.use('plain', 0xe9e7e0, .42)))(); this.window(w, h.y1 - h.y0, h.panes ?? [2, 1], h.frame ?? .05, t, h.sill); m.pop(); this.portals.push({ c: P((h.s0 + h.s1) / 2, (h.y0 + h.y1) / 2, -t + .012), u: [dx * w / 2, 0, dz * w / 2], v: [0, (h.y1 - h.y0) / 2, 0], n: [nx, 0, nz], open: h.open }); m.push(...P(h.s0, h.y0, -t), ry); m.solid(0, 0, -.05, w, h.y1 - h.y0, .06); m.pop(); }
    }
    if (o.skirting !== false) { const sk = o.skirting ?? .09; (o.skirt ?? (() => m.use('plain', 0xe6e2d8, .45)))(); const low = holes.filter(h => h.y0 < sk); let s = 0; for (const h of [...low.sort((p, q) => p.s0 - q.s0), { s0: L, s1: L }]) { if (h.s0 - s > .02) { m.push(...P(s, 0, 0), Math.atan2(-dz, dx)); m.box(0, 0, 0, h.s0 - s, sk, .014, { r: .005, no: 'nd', cell: .4 }); m.pop(); } s = h.s1; } }
    { // outer skin with the same holes, so that the shadow map finds no gap between wall and ceiling. Nobody ever sees it.
      const e = .16, out = e + .02, q = (s0: number, s1: number, y0: number, y1: number) => { if (s1 - s0 > .001 && y1 - y0 > .001) m.rect(P(s1, y0, -out), [-(s1 - s0) * dx, 0, -(s1 - s0) * dz], [0, y1 - y0, 0], { cell: 6 }); }; m.use('paint', 0x8a8378, .9); const E = [-out, L + out, ...holes.flatMap(h => [h.s0, h.s1])].sort((p, r) => p - r); for (let i = 0; i < E.length - 1; i++) { const s0 = E[i], s1 = E[i + 1], mid = (s0 + s1) / 2; let y = -.12; for (const h of holes.filter(h => mid > h.s0 && mid < h.s1 && h.kind !== 'door').sort((p, r) => p.y0 - r.y0)) { q(s0, s1, y, h.y0); y = h.y1; } q(s0, s1, y, H + .22); } m.rect(P(-out, H + .06, .02), [(L + out * 2) * dx, 0, (L + out * 2) * dz], [-nx * (out + .02), 0, -nz * (out + .02)], { cell: 6 }); /* and a lid between the two */ }
    if (o.cornice) { m.push(...P(0, H - o.cornice, 0), Math.atan2(-dz, dx)); m.use('paint', 0xefece4, .8); m.box(0, 0, 0, L, o.cornice, o.cornice * .8, { r: .015, no: 'nu', cell: .5 }); m.pop(); }
    // Collision: solid pieces beside and above the holes people can walk through. Windows are closed by the solid above.
    m.push(...P(0, 0, 0), Math.atan2(-dz, dx)); const gaps = holes.filter(h => h.kind === 'open' && h.y0 < .3).sort((p, q) => p.s0 - q.s0); let s = -.3; for (const h of [...gaps, { s0: L + .3, s1: 0, y1: 0 }]) { if (h.s0 - s > .01) m.solid(s, -.2, -.4, h.s0, H + .3, 0, 'wall'); if (h.y1) m.solid(h.s0, h.y1, -.4, h.s1, H + .3, 0, 'wall'); s = h.s1; } m.pop(); return this;
  }
  /** Frame, bars, sill and handle; the glass plane is at z = .012. */
  window(w: number, h: number, [nx, ny]: [number, number], f: number, t: number, sill = .03) {
    const m = this.m, d = .055, z = .005; m.box(0, 0, z, w, f, z + d, { r: .006, no: 'nd', cell: .6 }).box(0, h - f, z, w, h, z + d, { r: .006, no: 'nu', cell: .6 }).box(0, f, z, f, h - f, z + d, { r: .006, no: 'nw', cell: .6 }).box(w - f, f, z, w, h - f, z + d, { r: .006, no: 'ne', cell: .6 });
    for (let i = 1; i < nx; i++) m.box(w * i / nx - f * .6, f, z, w * i / nx + f * .6, h - f, z + d * .9, { r: .006, no: 'n', cell: .6 }); for (let i = 1; i < ny; i++) m.box(f, h * i / ny - f * .45, z, w - f, h * i / ny + f * .45, z + d * .8, { r: .006, no: 'n', cell: .6 });
    if (sill) m.box(-.04, -sill, t - .01, w + .04, 0, t + .055, { r: .008, no: 'n', cell: .3 }); const c = { ...m.mat }; m.use('metal', 0xc9c9c6, .35, 1); for (let i = 1; i < nx; i++) { const x = w * i / nx; m.box(x - .012, h * .42, z + d * .9, x + .012, h * .42 + .05, z + d * .9 + .012, { r: .004 }); m.box(x - .009, h * .42 - .09, z + d * .9 + .012, x + .009, h * .42 + .03, z + d * .9 + .024, { r: .005 }); } m.mat = c;
  }
  /** Panelled door leaf in its frame, seen from inside: x along the wall, z into the room, hinge at x = 0. */
  door(w = .92, h = 2.08, o: { leaf?: number; frame?: number; wood?: boolean; panels?: boolean; glass?: boolean } = {}) {
    const m = this.m, fr = .07; m.use(o.wood ? 'wood' : 'plain', o.frame ?? 0xe6e2d8, .45); m.box(-fr, 0, -.05, 0, h + fr, .018, { r: .005, no: 'nd' }).box(w, 0, -.05, w + fr, h + fr, .018, { r: .005, no: 'nd' }).box(-.001, h, -.05, w + .001, h + fr, .018, { r: .005, no: 'n' });
    m.use('plain', 0x17130f, .9); m.box(-.02, -.01, -.075, w + .02, h + .02, -.056, { cell: .5 }); m.use(o.wood === false ? 'paint' : 'wood', o.leaf ?? 0xb98d5d, .42); m.box(.004, .008, -.055, w - .004, h - .004, -.02, { r: .003, grain: 'y', no: 'n' }); if (o.panels) for (const [y0, y1] of [[.22, .92], [1.08, h - .2]]) { m.box(.13, y0, -.022, w - .13, y1, -.012, { r: .008, grain: 'y', no: 'n' }); }
    m.use('metal', 0xb9b6ae, .3, 1); m.box(w - .1, .93, -.02, w - .05, 1.12, -.014, { r: .003 }); m.tube([[w - .075, 1.05, -.014], [w - .075, 1.05, .035], [w - .09, 1.05, .042], [w - .19, 1.05, .042]], .009, 8); m.cyl(w - .075, .965, -.013, .012, .001, 10); for (const y of [.25, 1.05, h - .25]) m.cyl(.004, y, -.018, .008, .09, 8); return this;
  }
  socket(double = true) { const m = this.m; m.use('plain', 0xf2f0ea, .35); m.box(-.037, 0, 0, .037, .118, .006, { r: .004, no: 'n' }); m.use('plain', 0xdedbd2, .4); for (const y of double ? [.035, .083] : [.059]) m.box(-.016, y - .017, .005, .016, y + .017, .0085, { r: .003, no: 'n' }); m.use('plain', 0x2a2826, .6); for (const y of double ? [.035, .083] : [.059]) for (const x of [-.0065, .0065]) m.box(x - .001, y, .008, x + .001, y + .008, .0088, { no: 'n' }); return this; }
  switch_() { const m = this.m; m.use('plain', 0xf2f0ea, .35); m.box(-.037, 0, 0, .037, .118, .006, { r: .004, no: 'n' }); m.box(-.012, .035, .006, .012, .083, .011, { r: .003, no: 'n' }); return this; }
}
