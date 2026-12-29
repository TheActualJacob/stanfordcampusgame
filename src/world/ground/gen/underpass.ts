/**
 * Underpasses (`Cut` in mapdata): everything that stands between the low road and the ground above it. Walls along the ramps and under the lid, the slabs of the paths beside the road
 * with their windows, beams, portals, parapets and railings. The road itself is terrain and comes from the painter, and so does the ground above, in a second pass.
 */
import type { Cut, MapData } from '../../../core/mapdata';
import type { Builder, P3 } from './build';
import { makeShape, subtract, type Poly, type Shape } from './convex';
import { miters } from './geom';
import { L, WHITE, type Tint } from './layers';

/** lid over the road: slab, and beams below it; lid over a path */ const LID = 0.25, BEAM = 0.65, PATH_LID = 0.4;
const BEAM_W = 0.42, BEAM_EVERY = 1.7, WALL = 0.35, LEDGE_H = 0.17, PARAPET = 0.98, PARAPET_W = 0.3, RAIL = 1.05, COPING = 0.07;
/** windows between path and road: one a bay */ const BAY = 4.6, WIN_W = 1.55, SILL = 0.78, HEADER = 2.2, CHAMFER = 0.42;
/** paint inside the path tunnels and on their windows, as in the real one; worn concrete towards the road */ const OCHRE: Tint = [255, 206, 112], ROAD_WALL: Tint = [222, 217, 206], SOFFIT: Tint = [186, 183, 176], STEEL: Tint = [70, 78, 74];

interface Quad { strip: number; road: boolean; ramp: boolean; covered: boolean; /** arc length at the start, length, direction */ s: number; len: number; ux: number; uz: number; a: number[]; b: number[]; shape: Shape }
export interface Plan { cut: Cut; quads: Quad[]; /** where the ground above is missing */ open: Shape[]; /** middles of the portals: x, z, opening height, half width */ mouths: { x: number; z: number; h: number; w: number; path: boolean }[] }
const plans = new WeakMap<Cut, Plan>();
export function planOf(cut: Cut): Plan {
  let p = plans.get(cut); if (p) return p; const quads: Quad[] = [], open: Shape[] = [], mouths: Plan['mouths'] = [];
  cut.strips.forEach((t, strip) => { const st = t.st, m = miters(st.flatMap(q => [q[0], q[1]])), side = (i: number, k: 3 | 4) => { const d = k === 3 ? -st[i][3] : st[i][4]; return [st[i][0] + m[i * 2] * d, st[i][1] + m[i * 2 + 1] * d]; }; let s = 0; for (let i = 1; i < st.length; i++) { // neighbours share their corners
    const a = st[i - 1], b = st[i], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len, shape = makeShape([...side(i - 1, 3), ...side(i, 3), ...side(i, 4), ...side(i - 1, 4)], L.concrete, 0, WHITE); if (!shape) continue;
    const covered = a[5] === 1; quads.push({ strip, road: t.kind === 'road', ramp: t.ramp, covered, s, len, ux, uz, a, b, shape }); if (!covered) open.push(shape); if (i > 1 && covered !== (t.st[i - 2][5] === 1)) mouths.push({ x: a[0], z: a[1], h: t.kind === 'road' ? 4.2 : 2.9, w: a[3] + a[4], path: t.kind !== 'road' }); s += len; } });
  plans.set(cut, (p = { cut, quads, open, mouths })); return p;
}
export const cutsIn = (map: MapData, x0: number, z0: number, x1: number, z1: number): Plan[] => map.cuts.filter(c => { const X = -2624 + c.i0 * 4, Z = -2592 + c.j0 * 4; return X < x1 && X + c.w * 4 > x0 && Z < z1 && Z + c.h * 4 > z0; }).map(planOf);

const has = (s: Shape, x: number, z: number, g = 0) => { if (x < s.x0 - g || x > s.x1 + g || z < s.z0 - g || z > s.z1 + g) return false; for (let i = 0; i < s.h.length; i += 3) if (s.h[i] * x + s.h[i + 1] * z + s.h[i + 2] < -g) return false; return true; };
/** Share of the sky in view at the floor: falls off quickly behind a portal, and a little between the walls in front of it. */
export function skyAt(all: Plan[], x: number, z: number): number {
  const cut = (p: Plan) => { const d = Math.min(...p.mouths.map(m => Math.hypot(m.x - x, m.z - z))); return d; }, p = all.length > 1 ? all.reduce((a, b) => (cut(b) < cut(a) ? b : a)) : all[0]; let under = false, road = false; for (const q of p.quads) if (has(q.shape, x, z, 0.02)) { under ||= q.covered; road ||= q.road; } let near = 1e9, k = 4.2; for (const m of p.mouths) { if (m.path === road) continue; const d = Math.hypot(m.x - x, m.z - z); if (d < near) { near = d; k = m.h; } }
  if (under) return Math.max(road ? 0.07 : 0.16, 0.5 * Math.exp(-Math.max(0, near - 1) / (k * 1.15))); return near > 30 ? 1 : 1 - 0.45 * Math.exp(-near / (k * 1.3));
}

export function underpassParts(map: MapData, plan: Plan, b: Builder): void {
  const { quads } = plan, over = (x: number, z: number) => map.over(x, z), own = (x: number, z: number) => b.owns(x, z), sky = (x: number, z: number) => skyAt([plan], x, z);
  const floorAt = (q: Quad, x: number, z: number) => { const t = Math.max(-0.05, Math.min(1.05, ((x - q.a[0]) * q.ux + (z - q.a[1]) * q.uz) / q.len)); return q.road ? map.height(x, z) : q.a[2] + (q.b[2] - q.a[2]) * t; };
  const P = (x: number, y: number, z: number): P3 => [x, y, z]; let lit = 1;
  /** Upright quad between two ground points, from y0 to y1 at each. */
  const face = (layer: number, ax: number, az: number, bx: number, bz: number, a0: number, a1: number, b0: number, b1: number, nx: number, nz: number, tint: Tint, solid = true) => { if (a1 - a0 < 0.01 && b1 - b0 < 0.01) return; b.quad(layer, P(ax, a0, az), P(bx, b0, bz), P(bx, b1, bz), P(ax, a1, az), [nx, 0, nz], tint, solid); };
  b.alpha = () => Math.round(255 * lit);

  /** Pipe rails on posts, with a plain wall as collider. */
  function railing(ax: number, az: number, bx: number, bz: number, ya: number, yb: number, h: number, l: number, ux: number, uz: number) {
      b.beam(L.metal, P(ax, ya + h - 0.06, az), P(bx, yb + h - 0.06, bz), 0.028, 0.055, STEEL); const f0 = h * 0.52, sx = -uz * 0.024, sz = ux * 0.024, side = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, y2: number, y3: number) => { for (const s of [-1, 1]) b.quad(L.metal, P(x0 + sx * s, y0, z0 + sz * s), P(x1 + sx * s, y1, z1 + sz * s), P(x1 + sx * s, y2, z1 + sz * s), P(x0 + sx * s, y3, z0 + sz * s), [sx * s, 0, sz * s], STEEL); }; side(ax, az, bx, bz, ya + f0 - 0.05, yb + f0 - 0.05, yb + f0, ya + f0); b.quad(L.metal, P(ax + sx, ya + f0, az + sz), P(bx + sx, yb + f0, bz + sz), P(bx - sx, yb + f0, bz - sz), P(ax - sx, ya + f0, az - sz), [0, 1, 0], STEEL); b.solid(P(ax, ya, az), P(bx, yb, bz), P(bx, yb + h, bz), P(ax, ya + h, az));
      const m = Math.max(1, Math.round(l / 2.4)); for (let i = 0; i <= m; i++) { const t = i / m, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ya + (yb - ya) * t, e = ux * 0.025, f = uz * 0.025; side(x - e, z - f, x + e, z + f, y, y, y + h, y + h);
        for (const k of [-1, 1]) b.quad(L.metal, P(x + e * k - sx, y, z + f * k - sz), P(x + e * k + sx, y, z + f * k + sz), P(x + e * k + sx, y + h, z + f * k + sz), P(x + e * k - sx, y + h, z + f * k - sz), [ux * k, 0, uz * k], STEEL); } // closed on all four sides: along the rail one looks straight at the ends
    }

  // ── floors of the paths, ceilings, beams ──
  const roads = quads.filter(q => q.road), first = roads[0]?.strip, inRoad = (x: number, z: number) => roads.some(o => has(o.shape, x, z));
  const done: Shape[] = []; for (const q of [...quads].sort((m, n) => +m.ramp - +n.ramp)) {
    const mx = (q.a[0] + q.b[0]) / 2, mz = (q.a[1] + q.b[1]) / 2;
    if (!q.road && Math.abs(q.b[2] - q.a[2]) > q.len * 0.3) { // stairs: a slope to walk on, treads to look at
      if (own(mx, mz)) { lit = sky(mx, mz); const p = q.shape.p, up = q.b[2] > q.a[2], n = Math.max(2, Math.round(Math.abs(q.b[2] - q.a[2]) / 0.165)), c = (side: 0 | 1, t: number, y: number): P3 => { const i = side ? 6 : 0, j = side ? 4 : 2; return P(p[i] + (p[j] - p[i]) * t, y, p[i + 1] + (p[j + 1] - p[i + 1]) * t); }, h = (t: number) => q.a[2] + (q.b[2] - q.a[2]) * t; b.solid(c(0, 0, h(0)), c(0, 1, h(1)), c(1, 1, h(1)), c(1, 0, h(0)));
        for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, y = h(up ? t1 : t0) - Math.abs(q.b[2] - q.a[2]) / n / 2, riser = up ? t0 : t1, d = Math.abs(q.b[2] - q.a[2]) / n; b.quad(L.concrete, c(0, t0, y), c(0, t1, y), c(1, t1, y), c(1, t0, y), [0, 1, 0]); b.quad(L.concrete, c(0, riser, y - d), c(1, riser, y - d), c(1, riser, y), c(0, riser, y), [q.ux * (up ? -1 : 1), 0, q.uz * (up ? -1 : 1)]); } } }
    else if (!q.road) { let rest: Poly[] = [q.shape.p]; if (q.ramp) for (const d of done) if (rest.length) rest = subtract(rest, d, []);
      if (own(mx, mz)) for (const p of rest) { const v = (i: number): P3 => { const x = p[i * 2], z = p[i * 2 + 1]; return P(x, floorAt(q, x, z), z); }; for (let i = 1; i < p.length / 2 - 1; i++) { lit = sky(mx, mz); b.tri(q.ramp || q.covered ? L.concrete : L.asphalt, v(0), v(i), v(i + 1), [0, 1, 0], WHITE, true); } }
      if (!q.ramp) done.push(q.shape); }
    if (!q.covered || !own(mx, mz)) continue; lit = sky(mx, mz) * 0.6; const p = q.shape.p, drop = q.road ? LID : PATH_LID, c = (i: number): P3 => P(p[i * 2], over(p[i * 2], p[i * 2 + 1]) - drop, p[i * 2 + 1]); b.quad(L.concrete, c(0), c(1), c(2), c(3), [0, -1, 0], q.road ? SOFFIT : OCHRE, true);
    b.shade?.push(...c(0), ...c(1), ...c(2), ...c(0), ...c(2), ...c(3));
    if (q.road && q.strip === first) for (let k = Math.ceil(q.s / BEAM_EVERY); k * BEAM_EVERY < q.s + q.len; k++) { const t = (k * BEAM_EVERY - q.s) / q.len, X = q.a[0] + (q.b[0] - q.a[0]) * t, Z = q.a[1] + (q.b[1] - q.a[1]) * t, reach = (s: number) => { let d = 1; while (d < 30 && inRoad(X - q.uz * d * s, Z + q.ux * d * s)) d += 0.1; return d - 0.05; }, l = reach(-1), r = reach(1) /* from wall to wall, over all lanes */, e = (d: number, u: number, dy: number): P3 => { const x = X - q.uz * d + q.ux * u, z = Z + q.ux * d + q.uz * u; return P(x, over(X - q.uz * d, Z + q.ux * d) - dy, z); }, h = BEAM_W / 2;
      b.quad(L.concrete, e(-l, -h, BEAM), e(-l, h, BEAM), e(r, h, BEAM), e(r, -h, BEAM), [0, -1, 0], ROAD_WALL); for (const s of [-1, 1]) b.quad(L.concrete, e(-l, s * h, BEAM), e(r, s * h, BEAM), e(r, s * h, LID), e(-l, s * h, LID), [q.ux * s, 0, q.uz * s], SOFFIT); }
  }

  // ── ends ── a riser between the floor and the ground it meets, where that lies higher or lower at the edges
  plan.cut.strips.forEach((_, k) => { const mine = quads.filter(q => q.strip === k); if (!mine.length || mine[0].road) return; for (const [q, i, j, s] of [[mine[0], 0, 6, -1], [mine[mine.length - 1], 2, 4, 1]] as const) { const p = q.shape.p, ax = p[i], az = p[i + 1], bx = p[j], bz = p[j + 1]; if (!own((ax + bx) / 2, (az + bz) / 2) || quads.some(o => o !== q && o.strip !== k && has(o.shape, (ax + bx) / 2 + q.ux * s * 0.1, (az + bz) / 2 + q.uz * s * 0.1))) continue; lit = 0.9; const a = floorAt(q, ax, az), c = floorAt(q, bx, bz), ga = over(ax, az), gb = over(bx, bz), side = (ga + gb) / 2 > (a + c) / 2 ? -s : s; face(L.concrete, ax, az, bx, bz, Math.min(a, ga) - 0.05, Math.max(a, ga), Math.min(c, gb) - 0.05, Math.max(c, gb), q.ux * side, q.uz * side, WHITE); } });

  // ── both sides of every strip ──
  for (const q of quads) for (const side of [-1, 1] as const) {
    const k = side < 0 ? 3 : 4, nx = -q.uz * side, nz = q.ux * side /* outwards */, c = q.shape.p, A = side < 0 ? [c[0], c[1]] : [c[6], c[7]], B = side < 0 ? [c[2], c[3]] : [c[4], c[5]], len = Math.hypot(B[0] - A[0], B[1] - A[1]); if (len < 0.05) continue; const n = Math.max(1, Math.round(len / 0.5)), ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
    /** what lies beyond this side: another strip, or the ground */
    const beyond = (t: number): 'ground' | 'road' | 'path' | 'same' => { const x = A[0] + (B[0] - A[0]) * t + nx * 0.07, z = A[1] + (B[1] - A[1]) * t + nz * 0.07; let r: 'ground' | 'road' | 'path' | 'same' = 'ground'; for (const o of quads) if (o !== q && (o.strip !== q.strip) && has(o.shape, x, z)) { if (o.road === q.road) return 'same'; r = o.road ? 'road' : 'path'; } return r; };
    let from = 0, kind = beyond(0.5 / n); for (let i = 1; i <= n; i++) { const next = i < n ? beyond((i + 0.5) / n) : null; if (next === kind) continue; piece(from / n, i / n, kind); from = i; kind = next ?? kind; }
    function piece(t0: number, t1: number, what: string) {
      const ax = A[0] + (B[0] - A[0]) * t0, az = A[1] + (B[1] - A[1]) * t0, bx = A[0] + (B[0] - A[0]) * t1, bz = A[1] + (B[1] - A[1]) * t1, mx = (ax + bx) / 2, mz = (az + bz) / 2, l = len * (t1 - t0); if (!own(mx, mz) || what === 'same' || l < 0.02) return;
      const fa = floorAt(q, ax, az), fb = floorAt(q, bx, bz), ga = over(ax, az), gb = over(bx, bz), inX = -nx, inZ = -nz; lit = sky(mx - nx * 0.3, mz - nz * 0.3) * (q.covered ? 1 : 0.8); if (q.covered && !q.road) lit = Math.max(lit, 0.12);
      const drop = q.road ? LID : PATH_LID, tint = q.covered && !q.road ? OCHRE : q.road && q.covered ? ROAD_WALL : WHITE;
      if (q.road) { // raised strip between the lane and the wall
        const w0 = q.a[k] + (q.b[k] - q.a[k]) * t0 - half(q), w1 = q.a[k] + (q.b[k] - q.a[k]) * t1 - half(q); if (Math.min(w0, w1) > 0.25 && (ga - fa > 0.5 || gb - fb > 0.5 || what === 'path')) { const e = (x: number, z: number, d: number, dy: number): P3 => P(x + inX * d, map.height(x + inX * d, z + inZ * d) + dy, z + inZ * d); b.quad(L.concrete, e(ax, az, 0, LEDGE_H), e(bx, bz, 0, LEDGE_H), e(bx, bz, w1, LEDGE_H), e(ax, az, w0, LEDGE_H), [0, 1, 0], WHITE, true); b.quad(L.concrete, e(ax, az, w0, -0.05), e(bx, bz, w1, -0.05), e(bx, bz, w1, LEDGE_H), e(ax, az, w0, LEDGE_H), [inX, 0, inZ], WHITE, true); }
        if (what === 'path') return; // the wall belongs to the path
      }
      if (what === 'road') { divider(ax, az, bx, bz, fa, fb, l); return; }
      if (q.covered) { face(L.concrete, ax, az, bx, bz, fa - 0.1, ga - drop, fb - 0.1, gb - drop, inX, inZ, tint); return; }
      // open: a retaining wall up to the ground above, or a kerb down to it where the slab stands proud
      if (ga < fa - 0.01 || gb < fb - 0.01) face(L.concrete, ax, az, bx, bz, Math.min(fa, ga) - 0.25, fa, Math.min(fb, gb) - 0.25, fb, nx, nz, WHITE); if (ga - fa < 0.02 && gb - fb < 0.02) return;
      const guard = Math.max(ga - fa, gb - fb) > 0.55; if (!guard) { face(L.concrete, ax, az, bx, bz, fa - 0.1, ga, fb - 0.1, gb, inX, inZ, WHITE); return; }
      parapet(ax, az, bx, bz, fa - 0.1, fb - 0.1, ga, gb, nx, nz, q.ramp ? 0.3 : COPING, t0 > 0.001 || q.s < 0.01, t1 < 0.999 || !quads.some(o => o.strip === q.strip && o.s > q.s + 0.01)); railing(ax + nx * 0.14, az + nz * 0.14, bx + nx * 0.14, bz + nz * 0.14, ga + (q.ramp ? 0.3 : COPING), gb + (q.ramp ? 0.3 : COPING), q.ramp ? RAIL - 0.25 : RAIL, l, ux, uz);
    }
    /** Wall from the floor up past the ground above, with a coping that shows on both sides. (nx, nz) points away from the cut. */
    function parapet(ax: number, az: number, bx: number, bz: number, fa: number, fb: number, ga: number, gb: number, nx: number, nz: number, h: number, capA: boolean, capB: boolean) {
      const w = PARAPET_W, o = (x: number, d: number, n: number) => x + n * d;
      face(L.concrete, ax, az, bx, bz, fa, ga + h, fb, gb + h, -nx, -nz, WHITE); face(L.concrete, o(ax, w, nx), o(az, w, nz), o(bx, w, nx), o(bz, w, nz), ga - 0.1, ga + h, gb - 0.1, gb + h, nx, nz, WHITE);
      b.quad(L.concrete, P(ax, ga + h, az), P(bx, gb + h, bz), P(o(bx, w, nx), gb + h, o(bz, w, nz)), P(o(ax, w, nx), ga + h, o(az, w, nz)), [0, 1, 0], WHITE, true); b.shade?.push(ax, fa, az, bx, fb, bz, bx, gb + h, bz, ax, fa, az, bx, gb + h, bz, ax, ga + h, az);
      b.solid(P(ax, ga, az), P(bx, gb, bz), P(bx, gb + h + 0.75, bz), P(ax, ga + h + 0.75, az)); // nobody climbs onto the coping from a ramp or its end
      for (const [x, z, f, g, s, cap] of [[ax, az, fa, ga, -1, capA], [bx, bz, fb, gb, 1, capB]] as const) { if (cap) b.solid(P(x, g - 0.1, z), P(o(x, w, nx), g - 0.1, o(z, w, nz)), P(o(x, w, nx), g + h + 0.75, o(z, w, nz)), P(x, g + h + 0.75, z)); if (cap) b.quad(L.concrete, P(x, Math.max(f, g - 0.2), z), P(o(x, w, nx), Math.max(f, g - 0.2), o(z, w, nz)), P(o(x, w, nx), g + h, o(z, w, nz)), P(x, g + h, z), [ux * s, 0, uz * s]); }
    }
    /** Between path and road: a wall with a window in every bay under the lid, a low wall with a railing in the open. */
    function divider(ax: number, az: number, bx: number, bz: number, fa: number, fb: number, l: number) {
      const ra = map.height(ax + nx * 0.2, az + nz * 0.2) - 0.1, rb = map.height(bx + nx * 0.2, bz + nz * 0.2) - 0.1, iX = -nx * WALL, iZ = -nz * WALL;
      if (!q.covered) { const h = 0.14; face(L.concrete, ax, az, bx, bz, ra, fa + h, rb, fb + h, nx, nz, WHITE); face(L.concrete, ax + iX, az + iZ, bx + iX, bz + iZ, fa - 0.05, fa + h, fb - 0.05, fb + h, -nx, -nz, WHITE); b.quad(L.concrete, P(ax, fa + h, az), P(bx, fb + h, bz), P(bx + iX, fb + h, bz + iZ), P(ax + iX, fa + h, az + iZ), [0, 1, 0], WHITE, true); railing(ax + iX / 2, az + iZ / 2, bx + iX / 2, bz + iZ / 2, fa + h, fb + h, 0.98, l, ux, uz); return; }
      const s0 = q.s + q.len * ((ax - q.a[0]) * q.ux + (az - q.a[1]) * q.uz) / q.len, dir = Math.sign(ux * q.ux + uz * q.uz) || 1; // windows keep their bay along the whole tunnel
      const y = (f0: number, f1: number, t: number) => f0 + (f1 - f0) * t, sq = sky(mid(ax, bx), mid(az, bz)), road = Math.max(0.09, sq * 0.8), path = Math.max(0.12, sq);
      const panel = (u0: number, u1: number, lo: (t: number) => number, hi: (t: number) => number, onRoad: boolean) => { if (u1 - u0 < 0.01) return; const t0 = u0 / l, t1 = u1 / l, X = onRoad ? 0 : iX, Z = onRoad ? 0 : iZ; lit = onRoad ? road : path; face(L.concrete, ax + (bx - ax) * t0 + X, az + (bz - az) * t0 + Z, ax + (bx - ax) * t1 + X, az + (bz - az) * t1 + Z, lo(t0), hi(t0), lo(t1), hi(t1), onRoad ? nx : -nx, onRoad ? nz : -nz, onRoad ? ROAD_WALL : OCHRE, false); };
      const top = (d: number) => (t: number) => over(ax + (bx - ax) * t, az + (bz - az) * t) - d, slab = (d: number) => (t: number) => y(fa, fb, t) + d, bed = (t: number) => y(ra, rb, t), foot = (t: number) => y(fa, fb, t) - 0.05;
      // bays that fall into this piece
      const wins: number[] = []; for (let i = Math.floor(s0 / BAY) - 1; i < (s0 + l) / BAY + 1; i++) { const c = (i + 0.5) * BAY, u = dir > 0 ? c - s0 : s0 - c; wins.push(u); }
      let u = 0; const spans: { u0: number; u1: number; win: number | null }[] = []; for (const w of wins.sort((p, r) => p - r)) { const a = Math.max(0, w - WIN_W / 2), e = Math.min(l, w + WIN_W / 2); if (e <= a) continue; if (a > u) spans.push({ u0: u, u1: a, win: null }); spans.push({ u0: a, u1: e, win: w }); u = e; } if (u < l) spans.push({ u0: u, u1: l, win: null });
      for (const s of spans) for (const onRoad of [true, false]) {
        const base = onRoad ? bed : foot, head = top(onRoad ? LID : PATH_LID); if (s.win === null) { panel(s.u0, s.u1, base, head, onRoad); continue; }
        // the opening has its upper corners cut off
        const x0 = s.win - WIN_W / 2, x1 = s.win + WIN_W / 2, cuts = [s.u0, x0 + CHAMFER, x1 - CHAMFER, s.u1].filter(v => v >= s.u0 - 1e-6 && v <= s.u1 + 1e-6), lintel = (t: number) => { const v = t * l, e = Math.min(v - x0, x1 - v); return y(fa, fb, t) + HEADER - Math.max(0, CHAMFER - e); };
        for (let i = 1; i < cuts.length; i++) { panel(cuts[i - 1], cuts[i], base, slab(SILL), onRoad); panel(cuts[i - 1], cuts[i], lintel, head, onRoad); }
        if (onRoad) for (let i = 1; i < cuts.length; i++) { const at = (v: number, f: (t: number) => number, inn: boolean): P3 => { const t = v / l; return P(ax + (bx - ax) * t + (inn ? iX : 0), f(t), az + (bz - az) * t + (inn ? iZ : 0)); }; lit = Math.max(road, path); b.quad(L.concrete, at(cuts[i - 1], slab(SILL), false), at(cuts[i], slab(SILL), false), at(cuts[i], slab(SILL), true), at(cuts[i - 1], slab(SILL), true), [0, 1, 0], WHITE); b.quad(L.concrete, at(cuts[i - 1], lintel, false), at(cuts[i], lintel, false), at(cuts[i], lintel, true), at(cuts[i - 1], lintel, true), [0, -1, 0], WHITE);
          b.beam(L.metal, at(cuts[i - 1], slab(SILL + 0.27), false).map((v, j) => v + (j === 0 ? iX / 2 : j === 2 ? iZ / 2 : 0)) as unknown as P3, at(cuts[i], slab(SILL + 0.27), false).map((v, j) => v + (j === 0 ? iX / 2 : j === 2 ? iZ / 2 : 0)) as unknown as P3, 0.04, 0.09, OCHRE); }
        if (onRoad) for (const v of [x0, x1]) if (v > s.u0 - 1e-6 && v < s.u1 + 1e-6) { const t = v / l, X = ax + (bx - ax) * t, Z = az + (bz - az) * t, s1 = v === x0 ? 1 : -1; b.quad(L.concrete, P(X, slab(SILL)(t), Z), P(X + iX, slab(SILL)(t), Z + iZ), P(X + iX, y(fa, fb, t) + HEADER - CHAMFER, Z + iZ), P(X, y(fa, fb, t) + HEADER - CHAMFER, Z), [ux * s1, 0, uz * s1], WHITE); }
      }
      b.solid(P(ax, ra, az), P(bx, rb, bz), P(bx, gbAt(bx, bz), bz), P(ax, gbAt(ax, az), az)); b.solid(P(ax + iX, fa - 0.05, az + iZ), P(bx + iX, fb - 0.05, bz + iZ), P(bx + iX, gbAt(bx, bz), bz + iZ), P(ax + iX, gbAt(ax, az), az + iZ));
    }
    function gbAt(x: number, z: number) { return over(x, z) - LID; }
  }

  // ── portals: where the lid ends ── one straight beam and parapet across all strips that leave it together; a ramp has its own, with a kerb and a railing like along its sides
  const ends = quads.flatMap(q => { const o = quads.find(v => v.strip === q.strip && Math.abs(v.s - (q.s + q.len)) < 1e-6); return o && o.covered !== q.covered ? [{ q, dir: q.covered ? 1 : -1 }] : []; });
  while (ends.length) { const e = ends.pop()!, { ramp } = e.q, group = [e]; if (!ramp) for (let i = ends.length - 1; i >= 0; i--) { const o = ends[i]; if (!o.q.ramp && Math.hypot(o.q.b[0] - e.q.b[0], o.q.b[1] - e.q.b[1]) < 26) { group.push(o); ends.splice(i, 1); } }
    // the line from the outermost corner on one side to that on the other
    const pts = group.flatMap(g => { const p = g.q.shape.p; return [[p[2], p[3], g.q.road ? 1 : 0], [p[4], p[5], g.q.road ? 1 : 0]]; }), ref = group.find(g => g.q.road) ?? e, ax = -ref.q.uz, az = ref.q.ux, along = (p: number[]) => p[0] * ax + p[1] * az; pts.sort((p, q) => along(p) - along(q));
    const P0 = pts[0], P1 = pts[pts.length - 1], len = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), ux = (P1[0] - P0[0]) / len, uz = (P1[1] - P0[1]) / len, sg = Math.sign((uz * ref.q.ux - ux * ref.q.uz) * ref.dir), ox = uz * sg, oz = -ux * sg /* towards the open side */, wide = ramp ? 0.3 : 0.5, inn = ramp ? 0.3 : PARAPET, w = PARAPET_W; if (!own((P0[0] + P1[0]) / 2, (P0[1] + P1[1]) / 2)) continue; lit = 0.85;
    const at = (d: number) => [P0[0] + ux * d + ox * 0.05, P0[1] + uz * d + oz * 0.05], top = (d: number) => { const [x, z] = at(d); return over(x - ox * 0.25, z - oz * 0.25); }, roadAt = pts.filter(p => p[2]).map(p => (p[0] - P0[0]) * ux + (p[1] - P0[1]) * uz), r0 = Math.min(...roadAt), r1 = Math.max(...roadAt), marks = new Set([-wide, len + wide, ...(roadAt.length ? [r0, r1] : [])]); for (let d = 3; d < len; d += 3) marks.add(d);
    const ds = [...marks].sort((p, q) => p - q).filter((d, i, l) => !i || d - l[i - 1] > 0.05);
    for (let i = 1; i < ds.length; i++) { const [x0, z0] = at(ds[i - 1]), [x1, z1] = at(ds[i]), g0 = top(ds[i - 1]), g1 = top(ds[i]), m = (ds[i] + ds[i - 1]) / 2, outside = m < 0 || m > len, t = outside ? 0.1 : m > r0 && m < r1 ? BEAM : PATH_LID, bx = -ox * w, bz = -oz * w;
      face(L.concrete, x0, z0, x1, z1, g0 - t, g0 + inn, g1 - t, g1 + inn, ox, oz, WHITE); face(L.concrete, x0 + bx, z0 + bz, x1 + bx, z1 + bz, g0 - 0.05, g0 + inn, g1 - 0.05, g1 + inn, -ox, -oz, WHITE); b.quad(L.concrete, P(x0, g0 + inn, z0), P(x1, g1 + inn, z1), P(x1 + bx, g1 + inn, z1 + bz), P(x0 + bx, g0 + inn, z0 + bz), [0, 1, 0], WHITE, true); b.quad(L.concrete, P(x0, g0 - t, z0), P(x1, g1 - t, z1), P(x1 + bx, g1 - t, z1 + bz), P(x0 + bx, g0 - t, z0 + bz), [0, -1, 0], SOFFIT);
      // a coping stands a little proud, and a thin line under it throws a shadow
      const c = (x: number, d: number, n: number) => x + n * d; b.quad(L.concrete, P(c(x0, 0.06, ox), g0 + inn - 0.15, c(z0, 0.06, oz)), P(c(x1, 0.06, ox), g1 + inn - 0.15, c(z1, 0.06, oz)), P(c(x1, 0.06, ox), g1 + inn, c(z1, 0.06, oz)), P(c(x0, 0.06, ox), g0 + inn, c(z0, 0.06, oz)), [ox, 0, oz], WHITE); b.quad(L.concrete, P(c(x0, 0.06, ox), g0 + inn, c(z0, 0.06, oz)), P(c(x1, 0.06, ox), g1 + inn, c(z1, 0.06, oz)), P(x1, g1 + inn, z1), P(x0, g0 + inn, z0), [0, 1, 0], WHITE); b.quad(L.concrete, P(c(x0, 0.06, ox), g0 + inn - 0.15, c(z0, 0.06, oz)), P(c(x1, 0.06, ox), g1 + inn - 0.15, c(z1, 0.06, oz)), P(x1, g1 + inn - 0.15, z1), P(x0, g0 + inn - 0.15, z0), [0, -1, 0], SOFFIT);
      b.shade?.push(x0, g0 - t, z0, x1, g1 - t, z1, x1, g1 + inn, z1, x0, g0 - t, z0, x1, g1 + inn, z1, x0, g0 + inn, z0);
      if (ramp && !outside) railing(x0 + bx / 2, z0 + bz / 2, x1 + bx / 2, z1 + bz / 2, g0 + inn, g1 + inn, RAIL - 0.25, ds[i] - ds[i - 1], ux, uz); }
    for (const [d, s] of [[-wide, -1], [len + wide, 1]]) { const [x, z] = at(d), g = top(d); b.quad(L.concrete, P(x, g - 0.1, z), P(x - ox * w, g - 0.1, z - oz * w), P(x - ox * w, g + inn, z - oz * w), P(x, g + inn, z), [ux * s, 0, uz * s], WHITE, true); } }
  b.alpha = null;
}
const mid = (a: number, b: number) => (a + b) / 2;
/** Half the carriageway: what a road strip has beyond it on a side is its kerb strip. */
const half = (q: Quad) => Math.min(q.a[3], q.a[4], q.b[3], q.b[4], 3.7);
