/** Sports markings. Each pitch polygon is reduced to an oriented box; the regulation layout is scaled to fit inside it. */
import { pointInRings, type Area, type MapData } from '../../../core/mapdata';
import { cumLen, dedupe, miters } from './geom';
import { area2, type Poly } from './convex';
import { TINT, WHITE, type Tint } from './layers';
import type { Bounds, Mark } from './markings';

export interface Box { cx: number; cz: number; /** unit long axis */ ux: number; uz: number; /** half length, half width */ hu: number; hv: number }

/** Smallest-area box over the polygon's edge directions, long side first. */
export function orientedBox(r: ArrayLike<number>): Box {
  let best: Box | null = null, area = 1e18;
  for (let i = 2; i < r.length; i += 2) {
    const dx = r[i] - r[i - 2], dz = r[i + 1] - r[i - 1], l = Math.hypot(dx, dz); if (l < 0.5) continue; const x = dx / l, z = dz / l; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (let k = 0; k < r.length; k += 2) { const u = r[k] * x + r[k + 1] * z, v = -r[k] * z + r[k + 1] * x; a0 = Math.min(a0, u); a1 = Math.max(a1, u); b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
    const A = (a1 - a0) * (b1 - b0); if (A >= area - 1e-3) continue; area = A; const u = (a0 + a1) / 2, v = (b0 + b1) / 2, long = a1 - a0 >= b1 - b0; best = { cx: u * x - v * z, cz: u * z + v * x, ux: long ? x : -z, uz: long ? z : x, hu: (long ? a1 - a0 : b1 - b0) / 2, hv: (long ? b1 - b0 : a1 - a0) / 2 };
  }
  return best ?? { cx: r[0], cz: r[1], ux: 1, uz: 0, hu: 0, hv: 0 };
}

/** Draws in metres on a court centred at (u0, v0) of a box. */
class Court {
  constructor(private b: Box, private out: Mark[], private u0 = 0, private v0 = 0, private s = 1, private tint: Tint = WHITE, private swap = false) {}
  private pt(u: number, v: number, p: Poly) { if (this.swap) { const t = u; u = -v; v = t; } u = u * this.s + this.u0; v = v * this.s + this.v0; const b = this.b; p.push(b.cx + b.ux * u - b.uz * v, b.cz + b.uz * u + b.ux * v); }
  poly(q: number[]) { const p: Poly = []; for (let i = 0; i < q.length; i += 2) this.pt(q[i], q[i + 1], p); if (area2(p) < 0) { const r: Poly = []; for (let i = p.length - 2; i >= 0; i -= 2) r.push(p[i], p[i + 1]); this.out.push({ p: r, tint: this.tint }); } else this.out.push({ p, tint: this.tint }); }
  line(a: number, b: number, c: number, d: number, w: number) { const l = Math.hypot(c - a, d - b) || 1, nx = (-(d - b) / l) * w * 0.5, nz = ((c - a) / l) * w * 0.5; this.poly([a - nx, b - nz, c - nx, d - nz, c + nx, d + nz, a + nx, b + nz]); }
  rect(hu: number, hv: number, w: number, u = 0, v = 0) { const h = w / 2; this.line(u - hu, v - hv + h, u + hu, v - hv + h, w); this.line(u - hu, v + hv - h, u + hu, v + hv - h, w); this.line(u - hu + h, v - hv + w, u - hu + h, v + hv - w, w); this.line(u + hu - h, v - hv + w, u + hu - h, v + hv - w, w); }
  arc(u: number, v: number, r: number, a0: number, a1: number, w: number) { const n = Math.max(4, Math.ceil(((a1 - a0) * r) / 1.4)), i = r - w / 2, o = r + w / 2; for (let k = 0; k < n; k++) { const p = a0 + ((a1 - a0) * k) / n, q = a0 + ((a1 - a0) * (k + 1)) / n; this.poly([u + Math.cos(p) * i, v + Math.sin(p) * i, u + Math.cos(q) * i, v + Math.sin(q) * i, u + Math.cos(q) * o, v + Math.sin(q) * o, u + Math.cos(p) * o, v + Math.sin(p) * o]); } }
  disc(u: number, v: number, r: number) { const p: number[] = []; for (let k = 0; k < 8; k++) p.push(u + Math.cos((k * Math.PI) / 4) * r, v + Math.sin((k * Math.PI) / 4) * r); this.poly(p); }
}

function soccer(b: Box, out: Mark[]) {
  const s = Math.min(1, (b.hu - 1) / 50, (b.hv - 1) / 32), c = new Court(b, out, 0, 0, s), w = 0.12 / Math.max(0.5, s), L = Math.min(52.5, (b.hu - 1) / s), W = Math.min(34, (b.hv - 1) / s); if (s < 0.2) return;
  c.rect(L, W, w); c.line(0, -W, 0, W, w); c.arc(0, 0, 9.15, 0, Math.PI * 2, w); c.disc(0, 0, 0.2);
  for (const e of [-1, 1]) { const g = e * L; if (W > 21) { c.line(g, -20.16, g - e * 16.5, -20.16, w); c.line(g, 20.16, g - e * 16.5, 20.16, w); c.line(g - e * 16.5, -20.16, g - e * 16.5, 20.16, w); const a = Math.acos(5.5 / 9.15), m = e > 0 ? Math.PI : 0; c.arc(g - e * 11, 0, 9.15, m - a, m + a, w); } c.line(g, -9.16, g - e * 5.5, -9.16, w); c.line(g, 9.16, g - e * 5.5, 9.16, w); c.line(g - e * 5.5, -9.16, g - e * 5.5, 9.16, w); c.disc(g - e * 11, 0, 0.2); }
}
function football(b: Box, out: Mark[]) {
  const s = Math.min(1, b.hu / 55.5, b.hv / 25), c = new Court(b, out, 0, 0, s), yd = 0.9144; if (s < 0.3) return; c.rect(60 * yd, 24.4, 0.3);
  for (let y = -50; y <= 50; y += 5) c.line(y * yd, -24.4, y * yd, 24.4, 0.12); for (let y = -49; y < 50; y++) if (y % 5) for (const v of [-24, -6.1, 6.1, 24]) c.line(y * yd, v - 0.3, y * yd, v + 0.3, 0.1);
}
/** Best way to lay out one or more courts of a given size (with run-off) on a slab. */
function layCourts(b: Box, len: number, wide: number, padL: number, padW: number): { u: number; v: number; s: number; swap: boolean }[] {
  let best = -1, o: { u: number; v: number; s: number; swap: boolean }[] = [];
  for (const swap of [false, true]) {
    const L = swap ? b.hv * 2 : b.hu * 2, W = swap ? b.hu * 2 : b.hv * 2, nl = Math.max(1, Math.round(L / padL)), nw = Math.max(1, Math.round(W / padW));
    for (const a of new Set([1, nl])) for (const c of new Set([1, nw])) {
      const s = Math.min(1, (L / a) / (len + 0.1), (W / c) / (wide + 0.1)), score = s < 0.45 && a * c > 1 ? -1 : s * s * Math.sqrt(a * c); if (score <= best + 1e-6) continue; best = score; o = [];
      for (let i = 0; i < a; i++) for (let j = 0; j < c; j++) { const l = ((i + 0.5) / a - 0.5) * L, w = ((j + 0.5) / c - 0.5) * W; o.push(swap ? { u: w, v: l, s, swap } : { u: l, v: w, s, swap }); }
    }
  }
  return o;
}
function basketball(b: Box, out: Mark[]) {
  if (b.hu < 5) return; const w = 0.06, half = b.hu < 9.5;
  for (const q of layCourts(b, half ? 14.3 : 28.6, 15.2, half ? 16 : 32, 18)) {
    if (q.s < 0.25) continue; const c = new Court(b, out, q.u, q.v, q.s, WHITE, q.swap), H = half ? 7.15 : 14.3; c.rect(H, 7.6, w); if (!half) { c.line(0, -7.6, 0, 7.6, w); c.arc(0, 0, 1.83, 0, Math.PI * 2, w); }
    for (const e of half ? [-1] : [-1, 1]) { const g = e * H, m = e > 0 ? Math.PI : 0; c.line(g, -2.44, g - e * 5.8, -2.44, w); c.line(g, 2.44, g - e * 5.8, 2.44, w); c.line(g - e * 5.8, -2.44, g - e * 5.8, 2.44, w); c.arc(g - e * 5.8, 0, 1.83, m - Math.PI / 2, m + Math.PI / 2, w); const a = Math.acos(1.4 / 6.75); c.arc(g - e * 1.6, 0, 6.75, m - a, m + a, w); for (const v of [-6.6, 6.6]) c.line(g, v, g - e * 3, v, w); }
  }
}
function tennis(b: Box, out: Mark[], pickle: boolean) {
  const cl = pickle ? 13.41 : 23.77, cw = pickle ? 6.1 : 10.97, w = pickle ? 0.05 : 0.06;
  for (const q of layCourts(b, cl, cw, pickle ? 18 : 36, pickle ? 9 : 17)) {
    if (q.s < 0.3) continue; const c = new Court(b, out, q.u, q.v, q.s, WHITE, q.swap); c.rect(cl / 2, cw / 2, w); if (pickle) { for (const e of [-1, 1]) { c.line(e * 2.13, -cw / 2, e * 2.13, cw / 2, w); c.line(e * 2.13, 0, (e * cl) / 2, 0, w); } continue; }
    for (const v of [-4.115, 4.115]) c.line(-cl / 2, v, cl / 2, v, w); for (const e of [-1, 1]) c.line(e * 6.4, -4.115, e * 6.4, 4.115, w); c.line(-6.4, 0, 6.4, 0, w);
  }
}
function volleyball(b: Box, out: Mark[]) { const s = Math.min(1, (b.hu - 0.3) / 9, (b.hv - 0.3) / 4.5); if (s < 0.3) return; const c = new Court(b, out, 0, 0, s, TINT.blue); c.rect(9, 4.5, 0.06); }

/** Home plate = the corner closest to a right angle that looks towards the middle of the field. */
function homePlate(a: Area): { x: number; z: number; dx: number; dz: number; reach: number } | null {
  const r = dedupe(a.rings[0], 0.5), n = r.length / 2 - 1; if (n < 3) return null; let mx = 0, mz = 0; for (let i = 0; i < n; i++) { mx += r[i * 2] / n; mz += r[i * 2 + 1] / n; } let best = 1e9, o: ReturnType<typeof homePlate> = null;
  for (let i = 0; i < n; i++) { const p = (i + n - 1) % n, q = (i + 1) % n, ax = r[p * 2] - r[i * 2], az = r[p * 2 + 1] - r[i * 2 + 1], bx = r[q * 2] - r[i * 2], bz = r[q * 2 + 1] - r[i * 2 + 1], la = Math.hypot(ax, az), lb = Math.hypot(bx, bz), dx = ax / la + bx / lb, dz = az / la + bz / lb, l = Math.hypot(dx, dz); if (l < 0.2) continue; const ang = Math.acos((ax * bx + az * bz) / (la * lb)), cx = mx - r[i * 2], cz = mz - r[i * 2 + 1], cl = Math.hypot(cx, cz), face = (dx * cx + dz * cz) / (l * cl), score = Math.abs(ang - Math.PI / 2) + (1 - face) * 2 - Math.min(la, lb) * 0.004; if (score < best) { best = score; o = { x: r[i * 2] + (dx / l) * 6, z: r[i * 2 + 1] + (dz / l) * 6, dx: dx / l, dz: dz / l, reach: Math.min(la, lb) }; } }
  return o;
}
interface Diamond { x: number; z: number; dx: number; dz: number; reach: number; base: number; /** the skinned infield is already mapped */ mapped: boolean }
/** A mapped dirt infield says exactly where home plate is: its point farthest from the middle. */
function infield(a: Area, s: Area): Diamond | null {
  if (s.kind !== 'sand' && s.kind !== 'dirt') return null; const r = s.rings[0], A = Math.abs(area2(r)) / 2; if (A < 250 || A > 3000) return null; let mx = 0, mz = 0, w = 0; for (let i = 2; i < r.length; i += 2) { const ax = r[i - 2] - r[0], az = r[i - 1] - r[1], bx = r[i] - r[0], bz = r[i + 1] - r[1], k = ax * bz - bx * az; w += k; mx += (ax + bx) * k; mz += (az + bz) * k; } mx = r[0] + mx / (3 * w); mz = r[1] + mz / (3 * w); if (!pointInRings(a.rings, mx, mz)) return null;
  // axis of symmetry through the middle; home plate is at its longer end
  const N = 72, rad = new Float64Array(N); for (let k = 0; k < N; k++) { const ux = Math.cos((k * 2 * Math.PI) / N), uz = Math.sin((k * 2 * Math.PI) / N); for (let i = 2; i < r.length; i += 2) { const ex = r[i] - r[i - 2], ez = r[i + 1] - r[i - 1], den = ux * ez - uz * ex; if (Math.abs(den) < 1e-9) continue; const px = r[i - 2] - mx, pz = r[i - 1] - mz, t = (px * ez - pz * ex) / den, u = (px * uz - pz * ux) / den; if (t > 0 && u >= 0 && u <= 1) rad[k] = Math.max(rad[k], t); } }
  let best = 1e9, axis = 0; for (let k = 0; k < N; k++) { let e = 0; for (let j = 1; j < N / 2; j++) e += Math.abs(rad[(k + j) % N] - rad[(k - j + N) % N]); if (rad[k] < rad[(k + N / 2) % N]) e += 1e6; if (e < best) { best = e; axis = k; } }
  const dx = -Math.cos((axis * 2 * Math.PI) / N), dz = -Math.sin((axis * 2 * Math.PI) / N), fx = mx - dx * rad[axis], fz = mz - dz * rad[axis], deep = rad[axis] + rad[(axis + N / 2) % N], base = deep > 42 ? 27.4 : 18.3, inset = base > 20 ? 4 : 2.6; let reach = 0; const o = a.rings[0]; for (let i = 0; i < o.length; i += 2) reach = Math.max(reach, (o[i] - fx) * dx + (o[i + 1] - fz) * dz);
  return { x: fx + dx * inset, z: fz + dz * inset, dx, dz, reach: reach * 0.85, base, mapped: true };
}
// Kept apart from `infield`: as one function Safari's compiler lost `map.areaGrid.query` half way through the loop and threw for the first few chunks.
function diamond(map: MapData, a: Area): Diamond | null {
  const near = [...map.areaGrid.query(a.bbox[0], a.bbox[1], a.bbox[2], a.bbox[3])]; for (const s of near) { const d = infield(a, s); if (d) return d; }
  const h = homePlate(a); if (!h || h.reach < 15) return null; const base = /softball/.test(a.sport ?? '') || h.reach < 65 ? 18.3 : 27.4; return { ...h, base, mapped: false };
}
function baseball(map: MapData, a: Area, out: Mark[]) {
  const d = diamond(map, a); if (!d) return; const c = new Court({ cx: d.x, cz: d.z, ux: d.dx, uz: d.dz, hu: 1, hv: 1 }, out), q = Math.SQRT1_2, far = Math.max(d.base * 1.6, d.reach - 9);
  for (const e of [-1, 1]) { c.line(0.6, e * 0.6, far * q, e * far * q, 0.1); c.poly([d.base * q - 0.3, e * d.base * q, d.base * q, e * d.base * q - 0.3, d.base * q + 0.3, e * d.base * q, d.base * q, e * d.base * q + 0.3]); } c.poly([d.base * 2 * q - 0.3, 0, d.base * 2 * q, -0.3, d.base * 2 * q + 0.3, 0, d.base * 2 * q, 0.3]); c.poly([-0.22, -0.22, 0.22, -0.22, 0.22, 0.22, -0.22, 0.22]);
}
/** Dirt infields with their grass squares, as extra areas painted over the pitch. */
export function infields(map: MapData): { grass: Area[]; dirt: Area[] } {
  const grass: Area[] = [], dirt: Area[] = [], mk = (p: Poly): Area => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } return { kind: 'dirt', rings: [Float32Array.from([...p, p[0], p[1]])], bbox: [x0, z0, x1, z1] }; };
  for (const a of map.areas) {
    if (a.kind !== 'pitch' || !/baseball|softball/.test(a.sport ?? '') || a.surface === 'asphalt') continue; const d = diamond(map, a); if (!d) continue; const at = (u: number, v: number): [number, number] => [d.x + d.dx * u - d.dz * v, d.z + d.dz * u + d.dx * v], q = Math.SQRT1_2, r = d.base * 1.06, m = d.base * 0.67, p: Poly = [...at(-2.6, 0), ...at(-1.6, -2.6)], h = Math.PI / 4;
    for (let k = 0; k <= 12; k++) { const t = -h * 1.06 + (h * 2.12 * k) / 12; p.push(...at(m + Math.cos(t * 1.9) * r * 0.98, Math.sin(t * 1.9) * r * 0.98)); } p.push(...at(-1.6, 2.6)); if (!d.mapped) dirt.push(mk(p));
    if (d.base > 20) { const i = 3.2, s = d.base; grass.push(mk([...at(i * 1.6, 0), ...at(s * q, -(s * q - i * 1.6)), ...at(s * 2 * q - i * 1.6, 0), ...at(s * q, s * q - i * 1.6)])); }
  }
  return { grass, dirt };
}

/** Lane lines of a running track, following the outer edge inwards. */
function trackLanes(a: Area, out: Mark[]) {
  if (/horse/.test(a.sport ?? '')) return; const r = dedupe(a.rings[0], 0.3), box = orientedBox(r); if (box.hv < 25) return; const m = miters(r, true), sign = area2(r) > 0 ? 1 : -1, cum = cumLen(r);
  for (let k = 0; k <= 8; k++) for (let i = 1; i < cum.length; i++) { const q: Poly = [], d0 = sign * (0.15 + k * 1.22), d1 = d0 + sign * 0.06, j = i * 2; for (const [n, d] of [[j - 2, d0], [j, d0], [j, d1], [j - 2, d1]]) q.push(r[n] + m[n] * d, r[n + 1] + m[n + 1] * d); if (area2(q) < 0) { const t: Poly = []; for (let v = q.length - 2; v >= 0; v -= 2) t.push(q[v], q[v + 1]); out.push({ p: t, tint: WHITE }); } else out.push({ p: q, tint: WHITE }); }
}

export function pitchMarks(map: MapData, b: Bounds): Mark[] {
  const out: Mark[] = [];
  for (const a of map.areaGrid.query(b.x0, b.z0, b.x1 - 0.01, b.z1 - 0.01)) {
    if (a.bbox[2] <= b.x0 || a.bbox[0] >= b.x1 || a.bbox[3] <= b.z0 || a.bbox[1] >= b.z1) continue; if (a.kind === 'track') { trackLanes(a, out); continue; } if (a.kind !== 'pitch') continue; const s = a.sport ?? '', x = orientedBox(a.rings[0]);
    if (/tennis|racquet/.test(s)) tennis(x, out, false); else if (/pickleball/.test(s)) tennis(x, out, true); else if (/basketball/.test(s)) basketball(x, out); else if (/american_football/.test(s)) football(x, out); else if (/soccer|rugby|hockey|lacrosse|handball/.test(s)) soccer(x, out); else if (/baseball|softball/.test(s)) baseball(map, a, out); else if (/volleyball/.test(s)) volleyball(x, out);
    else if (/four_square/.test(s)) { const c = new Court(x, out), h = Math.min(x.hv, x.hu, 2.44); c.rect(h, h, 0.06); c.line(-h, 0, h, 0, 0.06); c.line(0, -h, 0, h, 0.06); }
  }
  return out;
}
