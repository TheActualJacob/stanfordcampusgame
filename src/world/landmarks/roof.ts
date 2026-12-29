/** Hipped tile roofs over a union of rectangles, with overhanging timber eaves, ridge tiles and rounded corners. Gives back the wall lines under the eaves. */
import { Frame } from './frame';
import type { Kit } from './kit';

export type Side = 'n' | 's' | 'w' | 'e';
export type Corner = 'nw' | 'ne' | 'sw' | 'se';
export interface Rect { u0: number; v0: number; u1: number; v1: number; /** tile tint */ tint?: [number, number, number]; /** gable ends instead of hips */ gable?: boolean; round?: Partial<Record<Corner, number>> }
export interface Wall { f: Frame; len: number; side: Side | Corner; /** position of the wall line and its extent along the other axis */ at: number; from: number; to: number; arc?: boolean }
export interface EavePiece { x: number; y: number; z: number; turn: number; len: number; tint: [number, number, number] }
export interface RoofOptions { /** underside of the eaves */ y: number; pitch?: number; over?: number; /** taller roofs that swallow these */ cover?: Rect[]; /** eave line pieces for close range */ eaves: EavePiece[]; caps?: boolean; soffit?: boolean }

const THICK = .2;
export const slopeOf = (o: RoofOptions) => o.pitch ?? .44;
/** Height of the tile surface of one rectangle at a point, or -1 outside it. */
export function roofHeight(r: Rect, y: number, pitch: number, u: number, v: number) { if (u < r.u0 || u > r.u1 || v < r.v0 || v > r.v1) return -1; const w = r.u1 - r.u0 > r.v1 - r.v0, d = r.gable ? (w ? Math.min(v - r.v0, r.v1 - v) : Math.min(u - r.u0, r.u1 - u)) : Math.min(u - r.u0, r.u1 - u, v - r.v0, r.v1 - v); return y + THICK + d * pitch; }

/** `where` picks the kit for a place, so long roofs can be split into cells. */
export function roofs(where: Kit | ((u: number, v: number) => Kit), rects: Rect[], o: RoofOptions): Wall[] {
  const pick = typeof where === 'function' ? where : () => where, y = o.y + THICK, k = slopeOf(o), over = o.over ?? .75, sl = Math.hypot(1, k), nx = k / sl, ny = 1 / sl;
  const inside = (u: number, v: number, except?: Rect) => rects.some(q => q !== except && u > q.u0 && u < q.u1 && v > q.v0 && v < q.v1), covered = (u: number, v: number) => (o.cover ?? []).some(q => u > q.u0 - .05 && u < q.u1 + .05 && v > q.v0 - .05 && v < q.v1 + .05);
  for (const r of rects) {
    const kit = pick((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2), b = kit.b; b.lamp = null; b.ao = 1; b.aoAt = null; const W = r.u1 - r.u0, D = r.v1 - r.v0, alongU = W >= D, h = Math.min(W, D) / 2, top = y + h * k, c = r.round ?? {}, t = r.tint ?? [1, 1, 1]; b.slot('tile').tint(...t);
    // ridge end points
    const g = r.gable ? 0 : h, A: [number, number] = alongU ? [r.u0 + g, r.v0 + h] : [r.u0 + h, r.v0 + g], B: [number, number] = alongU ? [r.u1 - g, r.v0 + h] : [r.u0 + h, r.v1 - g]; const H = (u: number, v: number, s: Side) => y + k * (s === 'n' ? v - r.v0 : s === 's' ? r.v1 - v : s === 'w' ? u - r.u0 : r.u1 - u);
    const N: Record<Side, [number, number, number]> = { n: [0, ny, -nx], s: [0, ny, nx], w: [-nx, ny, 0], e: [nx, ny, 0] };
    const slope = (s: Side, pts: [number, number][]) => { const P = pts.map(([u, v]) => [u, H(u, v, s), v]); b.poly(P, N[s], p => (s === 'n' ? [-p[0], (p[2] - r.v0) * sl] : s === 's' ? [p[0], (r.v1 - p[2]) * sl] : s === 'w' ? [p[2], (p[0] - r.u0) * sl] : [-p[2], (r.u1 - p[0]) * sl])); };
    const cut = (cr: Corner) => c[cr] ?? 0;
    // corners in map order; a rounded corner of radius q replaces the point by two
    const nw = cut('nw'), ne = cut('ne'), sw = cut('sw'), se = cut('se'), uniq = (p: [number, number][]) => p.filter((a, i) => { const z = p[(i + p.length - 1) % p.length]; return Math.hypot(a[0] - z[0], a[1] - z[1]) > .01; });
    const nEdge: [number, number][] = [[r.u1 - ne, r.v0], [r.u0 + nw, r.v0], ...(nw ? [[r.u0 + nw, r.v0 + nw] as [number, number]] : [])], sEdge: [number, number][] = [[r.u0 + sw, r.v1], [r.u1 - se, r.v1], ...(se ? [[r.u1 - se, r.v1 - se] as [number, number]] : [])], wEdge: [number, number][] = [[r.u0, r.v0 + nw], [r.u0, r.v1 - sw], ...(sw ? [[r.u0 + sw, r.v1 - sw] as [number, number]] : [])], eEdge: [number, number][] = [[r.u1, r.v1 - se], [r.u1, r.v0 + ne], ...(ne ? [[r.u1 - ne, r.v0 + ne] as [number, number]] : [])];
    const pre = (cr: Corner, q: number): [number, number][] => (q ? [cr === 'ne' ? [r.u1 - q, r.v0 + q] : cr === 'nw' ? [r.u0 + q, r.v0 + q] : cr === 'sw' ? [r.u0 + q, r.v1 - q] : [r.u1 - q, r.v1 - q]] : []);
    if (alongU) { slope('n', uniq([...nEdge, A, B, ...pre('ne', ne)])); slope('s', uniq([...sEdge, B, A, ...pre('sw', sw)])); if (!r.gable) { slope('w', uniq([...wEdge, A, ...pre('nw', nw)])); slope('e', uniq([...eEdge, B, ...pre('se', se)])); } }
    else { slope('w', uniq([...wEdge, B, A, ...pre('nw', nw)])); slope('e', uniq([...eEdge, A, B, ...pre('se', se)])); if (!r.gable) { slope('n', uniq([...nEdge, A, ...pre('ne', ne)])); slope('s', uniq([...sEdge, B, ...pre('sw', sw)])); } }
    const arcs: [Corner, number, number, number, number][] = [['nw', nw, r.u0 + nw, r.v0 + nw, Math.PI], ['ne', ne, r.u1 - ne, r.v0 + ne, Math.PI * 1.5], ['se', se, r.u1 - se, r.v1 - se, 0], ['sw', sw, r.u0 + sw, r.v1 - sw, Math.PI * .5]];
    for (const [, q, cu, cv, a] of arcs) if (q) { b.slot('tile').tint(...t); const n = kit.hi ? 14 : 7; for (let i = 0; i < n; i++) { const a0 = a + i / n * Math.PI / 2, a1 = a + (i + 1) / n * Math.PI / 2, am = (a0 + a1) / 2, V = (t: number, R: number) => b.xyz(cu + Math.cos(t) * R, y + (q - R) * k, cv + Math.sin(t) * R, Math.cos(t) * nx, ny, Math.sin(t) * nx, -t * q, (q - R) * sl); const p = V(a0, q), e = V(a1, q), z = b.xyz(cu, y + q * k, cv, Math.cos(am) * nx, ny, Math.sin(am) * nx, -am * q, q * sl); b.tri(e, p, z); } }
    // Closes the building at eave height. Shadow maps draw faces turned away from the sun, so without it sunlight falls through the tiles and out of the windows on the shady side.
    b.slot('flat').tint(.5); b.plate(r.u0 + over, r.v0 + over, r.u1 - over, r.v1 - over, o.y + .05, false);
    // ridge and hip tiles
    if (o.caps ?? true) { const line = (a: [number, number], za: number, e: [number, number], ze: number) => cap(kit, [a[0], za, a[1]], [e[0], ze, e[1]], t); if (Math.hypot(A[0] - B[0], A[1] - B[1]) > .3) line(A, top, B, top); if (!r.gable) { const cr: [Corner, number, number, [number, number]][] = [['nw', r.u0, r.v0, A], ['sw', r.u0, r.v1, alongU ? A : B], ['ne', r.u1, r.v0, alongU ? B : A], ['se', r.u1, r.v1, B]]; for (const [n, u, v, e] of cr) { const q = cut(n); if (q >= h - .1) continue; line([u + (n[1] === 'w' ? q : -q), v + (n[0] === 'n' ? q : -q)], y + q * k, e, top); } } }
  }
  // outline of the union
  const walls: Wall[] = [], sides: Side[] = ['n', 's', 'w', 'e'];
  for (const r of rects) for (const s of sides) {
    const hor = s === 'n' || s === 's', line = s === 'n' ? r.v0 : s === 's' ? r.v1 : s === 'w' ? r.u0 : r.u1, sg = s === 'n' || s === 'w' ? -1 : 1, a = hor ? r.u0 : r.v0, z = hor ? r.u1 : r.v1; let run: [number, number][] = [[a, z]];
    const cutAway = (c0: number, c1: number) => { run = run.flatMap(([p, q]) => (c1 <= p || c0 >= q ? [[p, q]] : [[p, Math.min(q, c0)], [Math.max(p, c1), q]]) as [number, number][]).filter(([p, q]) => q - p > .12); };
    for (const q of rects) { if (q === r) continue; const l0 = hor ? q.v0 : q.u0, l1 = hor ? q.v1 : q.u1, e0 = hor ? q.u0 : q.v0, e1 = hor ? q.u1 : q.v1, t = line + sg * .05; if (t > l0 && t < l1) cutAway(e0, e1); else { const ql = s === 'n' ? q.v0 : s === 's' ? q.v1 : s === 'w' ? q.u0 : q.u1; if (Math.abs(ql - line) < .06 && rects.indexOf(q) < rects.indexOf(r)) cutAway(e0, e1); } }
    for (const q of o.cover ?? []) { const l0 = hor ? q.v0 : q.u0, l1 = hor ? q.v1 : q.u1, e0 = hor ? q.u0 : q.v0, e1 = hor ? q.u1 : q.v1; if (line > l0 - .06 && line < l1 + .06) cutAway(e0, e1); }
    for (let [p, q] of run) {
      const R = r.round ?? {}, c0 = hor ? (s === 'n' ? 'nw' : 'sw') : s === 'w' ? 'nw' : 'ne', c1 = hor ? (s === 'n' ? 'ne' : 'se') : s === 'w' ? 'sw' : 'se', r0 = p === a ? R[c0 as Corner] ?? 0 : 0, r1 = q === z ? R[c1 as Corner] ?? 0 : 0; p += r0; q -= r1;
      const test = (x: number, out: number) => { const l = line + sg * out, [u, v] = hor ? [x, l] : [l, x]; return inside(u, v) || covered(u, v); };
      // convex end: the wall stops short of the eave corner; inner corner: it runs on
      const end = (x: number, d: number, rounded: number) => (rounded ? 0 : test(x + d * .1, .1) ? over : test(x + d * .1, -.1) ? 0 : -over), w0 = p - end(p, -1, r0), w1 = q + end(q, 1, r1);
      eave(hor ? pick((p + q) / 2, line) : pick(line, (p + q) / 2), hor ? (s === 'n' ? Frame.facing(q, line, 0, -1) : Frame.facing(p, line, 0, 1)) : s === 'w' ? Frame.facing(line, p, -1, 0) : Frame.facing(line, q, 1, 0), q - p, o.y, over, o.eaves, r.tint ?? [1, 1, 1], o.soffit ?? true, s === 'n' || s === 'e' ? [end(q, 1, r1), end(p, -1, r0)] : [end(p, -1, r0), end(q, 1, r1)]);
      const l = line - sg * over, f = hor ? (s === 'n' ? Frame.facing(w1, l, 0, -1) : Frame.facing(w0, l, 0, 1)) : s === 'w' ? Frame.facing(l, w0, -1, 0) : Frame.facing(l, w1, 1, 0); walls.push({ f, len: w1 - w0, side: s, at: l, from: w0, to: w1 });
    }
  }
  for (const r of rects) for (const [cr, q] of Object.entries(r.round ?? {}) as [Corner, number][]) { const cu = cr[1] === 'w' ? r.u0 + q : r.u1 - q, cv = cr[0] === 'n' ? r.v0 + q : r.v1 - q, a = { nw: Math.PI * 1.5, ne: Math.PI * 2, se: Math.PI * .5, sw: Math.PI }[cr]; eave(pick(cu, cv), Frame.arc(cu, cv, q, a), q * Math.PI / 2, o.y, over, o.eaves, r.tint ?? [1, 1, 1], o.soffit ?? true); walls.push({ f: Frame.arc(cu, cv, q - over, a), len: (q - over) * Math.PI / 2, side: cr, at: cu, from: cv, to: cv, arc: true }); }
  return walls;
}

/** Soffit, tile edge and the close-range pieces along one eave. f sits on the outer edge. */
function eave(kit: Kit, f: Frame, len: number, y: number, over: number, out: EavePiece[], tint: [number, number, number], soffit: boolean, ends: [number, number] = [0, 0]) {
  const b = kit.b.in(f), hi = kit.hi; if (soffit) { b.ao = .62; b.slot('wood').tint(1.15); b.run(0, len, [[y, -over - .3], [y, -.06]]); /* inner corners: close the square between the two walls */ ends.forEach((e, i) => { if (e > 0) b.run(i ? len : -e - .3, i ? len + e + .3 : 0, [[y + .002, -over - .3], [y + .002, 0]]); }); }
  b.ao = .6; b.slot('wood').tint(.6); b.run(0, len, [[y, -.06], [y + .1, -.06]]); b.slot('tile').tint(tint[0] * .75, tint[1] * .72, tint[2] * .72); b.run(0, len, [[y + .1, -.06], [y + .1, .02], [y + THICK, .02]]); b.ao = 1; b.tint(1);
  if (!hi) return; const n = Math.max(1, Math.round(len / 1.175)), l = len / n; for (let i = 0; i < n; i++) { const s = (i + .5) * l; f.at(s, 0); const x = f.px, z = f.pz; f.dir(s, 0, 1); out.push({ x, y, z, turn: Math.atan2(f.nx, f.nz), len: l / 1.175, tint }); }
}
/** Row of half-round ridge tiles. */
export function cap(kit: Kit, a: number[], e: number[], tint: [number, number, number], r = .15) {
  const b = kit.b.slot('tile').tint(tint[0] * .97, tint[1] * .95, tint[2] * .95), dx = e[0] - a[0], dy = e[1] - a[1], dz = e[2] - a[2], L = Math.hypot(dx, dy, dz); if (L < .05) return; const h = Math.hypot(dx, dz) || 1, sx = -dz / h, sz = dx / h, ux = -dy * dx / (h * L), uy = h / L, uz = -dy * dz / (h * L), n = kit.hi ? Math.max(1, Math.round(L / 1.05)) : 1, m = kit.hi ? 4 : 3;
  for (let i = 0; i < n; i++) { let p0 = -1, p1 = -1; const t0 = i / n, t1 = (i + 1) / n + (n > 1 ? .06 / L : 0), r0 = r * (n > 1 ? 1.12 : 1), r1 = r * (n > 1 ? .88 : 1); for (let j = 0; j <= m; j++) { const q = Math.PI * (j / m) * 1.1 - .157, c = Math.cos(q), s = Math.sin(q), nX = sx * c + ux * s, nY = uy * s, nZ = sz * c + uz * s, V = (t: number, R: number) => b.xyz(a[0] + dx * t + nX * R, a[1] + dy * t + nY * R - .03, a[2] + dz * t + nZ * R, nX, nY, nZ, q * R, t * L); const v0 = V(t0, r0), v1 = V(t1, r1); if (j) b.quad(p0, p1, v1, v0); p0 = v0; p1 = v1; } }
  b.tint(1);
}
