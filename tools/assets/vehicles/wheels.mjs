/** Wheels made in code: tyre, rim barrel, spokes or stamped disc, nuts, brake disc and a caliper that does not spin. Axle along Z, outer face towards +Z. */
import * as THREE from 'three';
import { part, join } from './lib.mjs';
export const DET = { none: 0, tread: 1, brushed: 2, leather: 3, fabric: 4, mesh: 5, plate: 6, checker: 7, sidewall: 8, headlens: 9, taillens: 10, carpet: 11, offroad: 12, wood: 13, grip: 14 };
const TAU = Math.PI * 2, RUBBER = { rgb: [.021, .021, .022], rough: .86, metal: 0 }, lerp = (a, b, t) => a + (b - a) * t;

/** Surface of revolution around Z from smooth runs of [radius, z] points. Outer side is to the left of the direction of travel (r up = +z face). */
export function revolve(runs, seg, o = {}, a0 = 0, a1 = TAU) {
  const P = [], N = [], U = [], I = []; for (const run of runs) { let s = 0; const base = P.length / 3, m = run.length; for (let i = 0; i < m; i++) { const a = run[Math.max(0, i - 1)], b = run[Math.min(m - 1, i + 1)], dr = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dr, dz) || 1; if (i) s += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]); for (let k = 0; k <= seg; k++) { const t = a0 + (a1 - a0) * k / seg, c = Math.cos(t), q = Math.sin(t); P.push(run[i][0] * c, run[i][0] * q, run[i][1]); N.push(-dz / l * c, -dz / l * q, dr / l); U.push(o.uvr ? t / TAU : t * run[i][0], o.uvz ? run[i][1] : s); } }
    for (let i = 0; i < m - 1; i++) for (let k = 0; k < seg; k++) { const a = base + i * (seg + 1) + k, b = a + 1, c = a + seg + 1, d = c + 1; I.push(a, c, b, b, c, d); } }
  return part({ pos: new Float32Array(P), nrm: new Float32Array(N), uv: new Float32Array(U), idx: new Uint32Array(I), ...o });
}
/** Loft a cross section [[x, z], …] (open strip, flat facets) along a radius. sec(t) returns { r, w, z, d, tilt }. */
function spoke(angle, n, sec, o) {
  const prof = s => [[-.5 * s.w * .94, s.z - s.d], [-.5 * s.w, s.z - s.b], [-.5 * s.w + s.b, s.z], [.5 * s.w - s.b, s.z], [.5 * s.w, s.z - s.b], [.5 * s.w * .94, s.z - s.d]], P = [], N = [], U = [], C = [], I = [], ca = Math.cos(angle), sa = Math.sin(angle);
  for (let f = 0; f < 5; f++) { const base = P.length / 3; for (let i = 0; i <= n; i++) { const s = sec(i / n), p = prof(s), a = p[f], b = p[f + 1], nx = -(b[1] - a[1]), nz = b[0] - a[0], l = Math.hypot(nx, nz), off = s.off ?? 0; for (const q of [a, b]) { const x = s.r, y = q[0] + off; P.push(x * ca - y * sa, x * sa + y * ca, q[1]); const ny = nx / l; N.push(-ny * sa, ny * ca, nz / l); U.push(x, y); const c = f === 2 ? o.face : f === 1 || f === 3 ? o.edge ?? o.face : o.sideRgb ?? o.face; C.push(...c); } } for (let i = 0; i < n; i++) { const a = base + i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  // winding check: the front facet must face +z
  const v = i => new THREE.Vector3().fromArray(P, I[i] * 3), nz = v(2 * n * 6 + 1).sub(v(2 * n * 6)).cross(v(2 * n * 6 + 2).sub(v(2 * n * 6))).z; if (nz < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; }
  return part({ pos: new Float32Array(P), nrm: new Float32Array(N), uv: new Float32Array(U), vrgb: new Float32Array(C), idx: new Uint32Array(I), rough: o.rough, metal: o.metal, det: o.det ?? 0 });
}
/** Disc band between two radii with n oval holes; z(r) shapes the dish. */
function holed(n, ra, rb, a, b, z, o, wall = .02, K = 12) {
  const P = [], N = [], U = [], I = [], rm = (ra + rb) / 2, h = Math.PI / n, nz = r => { const e = 1e-3, d = (z(r + e) - z(r - e)) / (2 * e), l = Math.hypot(1, d); return [-d / l, 1 / l]; }, put = (r, t, zz, nr, nt, nzv) => { const c = Math.cos(t), s = Math.sin(t); P.push(r * c, r * s, zz); N.push(nr * c - nt * s, nr * s + nt * c, nzv); U.push(r * c, r * s); return P.length / 3 - 1; };
  for (let i = 0; i < n; i++) { const t0 = i * TAU / n, inner = [], outer = [], low = [], rim = []; for (let k = 0; k < K; k++) { const q = (k + .5) * TAU / K, cx = Math.cos(q), cy = Math.sin(q), r = rm + cx * b, t = t0 + cy * a / rm, m = 1 / Math.max(Math.abs(cx) / ((rb - ra) / 2), Math.abs(cy) / (h * rm)), R = rm + cx * m, T = t0 + cy * m / rm; let [nr, nn] = nz(r); inner.push(put(r, t, z(r), nr * .7 - cx * .4, -cy * .4, nn)); [nr, nn] = nz(R); outer.push(put(R, T, z(R), nr, 0, nn)); rim.push(put(r, t, z(r), -cx, -cy, .1)); low.push(put(r, t, z(r) - wall, -cx, -cy, 0)); }
    for (let k = 0; k < K; k++) { const j = (k + 1) % K; I.push(inner[k], outer[k], inner[j], inner[j], outer[k], outer[j], low[k], rim[k], low[j], low[j], rim[k], rim[j]); } }
  const p = part({ pos: new Float32Array(P), nrm: new Float32Array(N), uv: new Float32Array(U), idx: new Uint32Array(I), ...o }); return fixWinding(p);
}
/** Make every triangle face the way its normals point. */
export function fixWinding(p) { const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); for (let i = 0; i < p.idx.length; i += 3) { const [x, y, z] = [p.idx[i], p.idx[i + 1], p.idx[i + 2]]; a.fromArray(p.pos, x * 3); b.fromArray(p.pos, y * 3).sub(a); c.fromArray(p.pos, z * 3).sub(a); b.cross(c); const d = [0, 1, 2].reduce((s, k) => s + b.getComponent(k) * (p.nrm[x * 3 + k] + p.nrm[y * 3 + k] + p.nrm[z * 3 + k]), 0); if (d < 0) { p.idx[i] = y; p.idx[i + 1] = x; } } return p; }
const nuts = (n, r, z, s, o, h = .014) => join(Array.from({ length: n }, (_, i) => { const t = (i + .5) * TAU / n, p = revolve([[[s, z - .004], [s, z + h * .7]], [[s, z + h * .7], [s * .72, z + h], [.0001, z + h]].map(q => [q[0], q[1]])], 6, o); fixWinding(p); for (let k = 0; k < p.pos.length; k += 3) { p.pos[k] += Math.cos(t) * r; p.pos[k + 1] += Math.sin(t) * r; } return p; }));
/** Flat or domed cap closed at the axis; profile runs from the axis outwards. */
const cap = (pts, seg, o) => fixWinding(revolve([pts], seg, o));

/**
 * style: alloy | twin | multi | turbine | steel | hubcap | offroad | truck | trailer
 * R tyre radius, W tyre width, rim = rim radius as a fraction of R.
 */
export function wheel({ style, R, W, rim = .66, seg = 40, disc = true, calRgb = [.09, .09, .095], face = [.62, .63, .65], dark = [.09, .092, .1], tread = 'tread', whitewall = false }) {
  const Rr = R * rim, h = R - Rr, hw = W / 2, out = [], T = [];
  // tyre
  T.push(revolve([[[Rr - .003, hw * .74], [Rr + h * .1, hw * .86], [Rr + h * .28, hw * .955], [Rr + h * .52, hw], [Rr + h * .78, hw * .965], [R - h * .075, hw * .87]]], seg, { ...RUBBER, det: DET.sidewall, uvr: 1 }));
  T.push(revolve([[[R - h * .075, hw * .87], [R - h * .02, hw * .78], [R, hw * .62], [R, 0], [R, -hw * .62], [R - h * .02, -hw * .78], [R - h * .075, -hw * .87]]], seg, { ...RUBBER, det: DET[tread], uvz: 1 }));
  T.push(revolve([[[R - h * .075, -hw * .87], [Rr + h * .52, -hw], [Rr, -hw * .74]]], seg, { ...RUBBER, det: DET.sidewall, uvr: 1 }));
  if (whitewall) T.push(revolve([[[Rr + h * .3, hw * .965], [Rr + h * .5, hw * 1.012]]], seg, { rgb: [.55, .54, .5], rough: .7, metal: 0 }));
  out.push(...T);
  const metal = { rough: .3, metal: 1 }, lip = .0, zl = hw * .8, b = Rr * .045, bright = { ...metal, rgb: face }, dk = { rough: .42, metal: .75, rgb: dark };
  // barrel and lip
  const barrel = style === 'steel' || style === 'hubcap' ? dk : { ...metal, rough: .38, rgb: face.map(x => x * .55) };
  out.push(revolve([[[Rr * .9, -hw * .72], [Rr * .9, hw * .1], [Rr * .945, hw * .55], [Rr * .955, zl - .004]]], seg, { ...barrel }), revolve([[[Rr * .955, zl - .004], [Rr * .965, zl], [Rr * .995, zl], [Rr * 1.012, zl - .005], [Rr * 1.0, hw * .7]]], seg, { ...bright, rgb: style === 'steel' ? dark : face }));
  const zf = hw * .62, hub = Rr * .27; // face plane, hub radius
  const S = (n, w0, w1, dish, depth, o = {}) => { const list = []; for (let i = 0; i < n; i++) for (const s of o.twin ? [-1, 1] : [0]) { const ang = i * TAU / n + s * (o.twin ?? 0); list.push(spoke(ang, 6, t => { const r = lerp(hub * .72, Rr * .957, t), e = Math.sin(Math.min(1, t * 1.1) * Math.PI / 2); return { r, w: lerp(w0, w1, Math.pow(t, o.pw ?? 1)) * (1 + .35 * Math.pow(1 - t, 3)), z: lerp(zf - dish, zl - .006, e * e * .7 + t * .3), d: depth * lerp(1.15, .75, t), b, off: (o.sweep ?? 0) * t * t - s * (o.lean ?? 0) * t }; }, { face, edge: o.edge ?? face.map(x => x * .8), sideRgb: o.sides ?? dark, rough: .26, metal: 1 })); } return join(list); };
  const hubCap = (z, r, o2 = bright) => { out.push(cap([[.0001, z + .006], [r * .5, z + .005], [r * .78, z + .002], [r * .8, z - .004], [r, z - .006], [r * 1.04, z - .02], [r * 1.02, z - .05]], 20, o2)); };
  switch (style) {
    case 'alloy': out.push(S(5, Rr * .3, Rr * .24, R * .06, R * .09, { sides: dark })); hubCap(zf - R * .055, hub); out.push(nuts(5, hub * .66, zf - R * .058, .0095, dk)); break;
    case 'twin': out.push(S(5, Rr * .125, Rr * .11, R * .05, R * .085, { twin: .19, lean: Rr * .06, sides: dark })); hubCap(zf - R * .048, hub * 1.05); out.push(nuts(5, hub * .66, zf - R * .05, .0095, dk)); break;
    case 'multi': out.push(S(10, Rr * .1, Rr * .085, R * .07, R * .09, { sides: dark })); hubCap(zf - R * .066, hub * .95); out.push(nuts(5, hub * .62, zf - R * .068, .009, dk)); break;
    case 'turbine': out.push(S(7, Rr * .2, Rr * .42, R * .025, R * .05, { sweep: Rr * .22, pw: 1.3, sides: dark, edge: dark })); hubCap(zf - R * .022, hub * .9); break;
    case 'offroad': out.push(S(6, Rr * .26, Rr * .34, R * .03, R * .12, { sides: dark, edge: dark, pw: 1.4 })); hubCap(zf + R * .02, hub * .95, dk); out.push(nuts(6, hub * .72, zf - R * .005, .011, bright), nuts(12, Rr * .885, zl - .008, .0065, bright, .008)); break;
    case 'steel': { const z = r => zf - R * .1 * Math.cos(Math.min(1, (r - hub) / (Rr * .92 - hub)) * Math.PI) - R * .02, o2 = { rgb: dark, rough: .45, metal: .35 }; out.push(holed(10, Rr * .56, Rr * .86, Rr * .075, Rr * .085, z, o2), revolve([[[hub * .9, z(hub * .9)], [Rr * .4, z(Rr * .4) + .012], [Rr * .56, z(Rr * .56)]].map(q => q)], seg, o2), revolve([[[Rr * .86, z(Rr * .86)], [Rr * .93, zl - .02], [Rr * .96, zl - .012]]], seg, o2)); out.push(cap([[.0001, z(hub) + .035], [hub * .7, z(hub) + .03], [hub, z(hub) + .012], [hub * 1.02, z(hub) - .01]], 20, { rgb: [.6, .61, .63], rough: .14, metal: 1 })); out.push(nuts(5, hub * 1.28, z(hub * 1.28) + .004, .009, bright)); break; }
    case 'hubcap': { const z = r => zf + R * .05 * (1 - r / Rr) - R * .02, o2 = { rgb: face, rough: .34, metal: .8 }; out.push(holed(8, Rr * .52, Rr * .82, Rr * .1, Rr * .055, z, o2), cap([[.0001, z(0) + .008], [hub * .6, z(0) + .006], [hub * .9, z(hub) + .004], [Rr * .4, z(Rr * .4)], [Rr * .52, z(Rr * .52)]], 32, o2), revolve([[[Rr * .82, z(Rr * .82)], [Rr * .92, zl - .006], [Rr * .985, zl + .002]]], seg, o2)); break; }
    case 'truck': case 'trailer': { const s = style === 'truck' ? 1 : -1, o2 = { rgb: [.68, .69, .71], rough: .2, metal: 1 }, zd = style === 'truck' ? zl - .02 : -hw * .15, z = r => zd - s * R * .035 * Math.cos((r / Rr) * Math.PI * .5); out.push(holed(10, Rr * .62, Rr * .9, Rr * .075, Rr * .07, z, o2, .03), revolve([[[Rr * .3, z(Rr * .3)], [Rr * .5, z(Rr * .5) + .006], [Rr * .62, z(Rr * .62)]]], seg, o2), revolve([[[Rr * .9, z(Rr * .9)], [Rr * .955, style === 'truck' ? zl - .01 : zd]]], seg, o2)); if (style === 'trailer') out.push(fixWinding(revolve([[[Rr * .955, zd], [Rr * .955, zl - .004]]], seg, { ...o2, rgb: [.4, .41, .42] }))); out.push(nuts(10, Rr * .46, z(Rr * .46) + .008, .013, bright, .03)); const zh = z(Rr * .3), ho = { rgb: [.62, .63, .65], rough: .16, metal: 1 }; out.push(cap(style === 'truck' ? [[.0001, zh + .055], [Rr * .16, zh + .05], [Rr * .22, zh + .035], [Rr * .24, zh], [Rr * .32, zh - .01]] : [[.0001, zh + .16], [Rr * .17, zh + .155], [Rr * .22, zh + .14], [Rr * .23, zh + .02], [Rr * .32, zh - .002]], 20, ho)); break; }
  }
  // brake disc behind the face
  if (disc) { const rd = Rr * .8, zd = -hw * .12, dc = { rgb: [.42, .42, .43], rough: .32, metal: 1, det: DET.brushed }; out.push(revolve([[[Rr * .42, zd], [rd, zd]]], 32, dc), revolve([[[rd, zd], [rd, zd - .022]]], 32, { ...dc, rgb: [.2, .19, .18], det: 0 }), revolve([[[Rr * .2, zd + .03], [Rr * .4, zd + .028], [Rr * .42, zd]]], 24, { rgb: [.16, .155, .15], rough: .6, metal: .8 }), revolve([[[rd * .3, zd - .03], [Rr * .9, zd - .03]]], 24, { rgb: [.03, .03, .032], rough: .9, metal: 0 })); }
  else out.push(revolve([[[.0001, -hw * .3], [Rr * .9, -hw * .3]]], 24, { rgb: [.035, .035, .036], rough: .8, metal: 0 }));
  const wheelParts = out.map(p => fixSmall(p)); let caliper = null;
  if (disc) { const r0 = Rr * .56, r1 = Rr * .855, a0 = -.42, a1 = .42, zc = -hw * .12, t = .036, o2 = { rgb: calRgb, rough: .4, metal: .2 }; caliper = join([revolve([[[r0, zc + t], [r0 + .012, zc + t + .006], [r1 - .01, zc + t + .006], [r1, zc + t]]], 8, o2, a0, a1), revolve([[[r1, zc + t], [r1, zc - t - .02]]], 8, o2, a0, a1), fixWinding(revolve([[[r0, zc - t - .02], [r0, zc + t]]], 8, o2, a0, a1)), ...[a0, a1].map((a, i) => endCap(r0, r1, zc - t - .02, zc + t, a, i ? 1 : -1, o2))]); }
  return { wheel: wheelParts, caliper };
}
const fixSmall = p => p;
function endCap(r0, r1, z0, z1, a, s, o) { const c = Math.cos(a), q = Math.sin(a), P = [[r0, z0], [r1, z0], [r1, z1], [r0, z1]].flatMap(([r, z]) => [r * c, r * q, z]); return fixWinding(part({ pos: new Float32Array(P), nrm: new Float32Array([0, 0, 0, 0].flatMap(() => [-q * s, c * s, 0])), uv: new Float32Array(8), idx: new Uint32Array([0, 1, 2, 0, 2, 3]), ...o })); }
