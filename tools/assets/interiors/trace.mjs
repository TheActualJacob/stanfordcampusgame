/** Ray tracing for the interiors: a small BVH and the light transport of the baker. Used by bake.mjs (light per vertex) and preview.mjs (pictures without a browser). */
export const CH = 15; // sky rgb, lamp rgb, accent lamps, 8 sun hours
const LAT = 37.43 * Math.PI / 180, DEC = 6 * Math.PI / 180, HOURS = [0, 3.4, 4.5, 5.4, 6.15, 7, 12], ANGLE = [0, 63, 77, 86.5, 94, 103, 180];
const slope = i => (i === 0 || i === HOURS.length - 1 ? 15.5 : ((ANGLE[i + 1] - ANGLE[i]) / (HOURS[i + 1] - HOURS[i]) + (ANGLE[i] - ANGLE[i - 1]) / (HOURS[i] - HOURS[i - 1])) / 2);
/** Same sun as src/render/solar.ts. */
export function sunDir(tod) { let h = ((tod - 12.5 + 36) % 24) - 12; const s = Math.sign(h) || 1; h = Math.abs(h); let i = 0; while (i < HOURS.length - 2 && h > HOURS[i + 1]) i++; const w = HOURS[i + 1] - HOURS[i], t = (h - HOURS[i]) / w, t2 = t * t, t3 = t2 * t, a = s * Math.PI / 180 * ((2 * t3 - 3 * t2 + 1) * ANGLE[i] + (t3 - 2 * t2 + t) * w * slope(i) + (3 * t2 - 2 * t3) * ANGLE[i + 1] + (t3 - t2) * w * slope(i + 1)); const sd = Math.sin(DEC), cd = Math.cos(DEC), sl = Math.sin(LAT), cl = Math.cos(LAT), ch = Math.cos(a), sh = Math.sin(a), v = [-cd * sh, sd * sl + cd * cl * ch, -(sd * cl - cd * sl * ch)], l = Math.hypot(...v); return v.map(q => q / l); }
export const lin = c => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };

/** Triangles of the opaque room. flags: 1 lamp shade (lets lamp light through), 2 ghost (never shades others) */
export class Scene {
  constructor(mesh) {
    const { P, N, I, A, C } = mesh, ghost = new Uint8Array(P.length / 3); for (const p of mesh.parts) if (p.ghost) ghost.fill(1, p.v0, p.v1); const keep = []; for (let i = 0; i < I.length; i += 3) if (!ghost[I[i]]) keep.push(i); const n = keep.length;
    this.mesh = mesh; this.n = n; this.V = new Float32Array(n * 9); this.id = new Uint32Array(n * 3); this.flag = new Uint8Array(n); this.order = new Uint32Array(n); this.nodes = []; this.P = P; this.N = N; this.ghost = ghost;
    const cen = new Float32Array(n * 3), bb = new Float32Array(n * 6);
    for (let t = 0; t < n; t++) { const a = I[keep[t]], b = I[keep[t] + 1], c = I[keep[t] + 2]; this.id.set([a, b, c], t * 3); this.flag[t] = A[a * 4] === 18 ? 1 : 0; for (let k = 0; k < 3; k++) { const p = P[a * 3 + k], q = P[b * 3 + k], r = P[c * 3 + k]; this.V[t * 9 + k] = p; this.V[t * 9 + 3 + k] = q - p; this.V[t * 9 + 6 + k] = r - p; const lo = Math.min(p, q, r), hi = Math.max(p, q, r); bb[t * 6 + k] = lo; bb[t * 6 + 3 + k] = hi; cen[t * 3 + k] = (lo + hi) / 2; } this.order[t] = t; }
    const nodes = [], order = this.order; const build = (s, e) => {
      const id = nodes.length; const node = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], l: 0, s, n: e - s }; nodes.push(node); const cl = [1e9, 1e9, 1e9], ch = [-1e9, -1e9, -1e9]; for (let i = s; i < e; i++) { const t = order[i]; for (let k = 0; k < 3; k++) { node.lo[k] = Math.min(node.lo[k], bb[t * 6 + k]); node.hi[k] = Math.max(node.hi[k], bb[t * 6 + 3 + k]); cl[k] = Math.min(cl[k], cen[t * 3 + k]); ch[k] = Math.max(ch[k], cen[t * 3 + k]); } }
      if (e - s <= 4) return id; let best = 1e30, ax = -1, at = 0; const B = 12, area = (l, h) => { const x = h[0] - l[0], y = h[1] - l[1], z = h[2] - l[2]; return x < 0 ? 0 : x * y + y * z + z * x; };
      for (let k = 0; k < 3; k++) { const w = ch[k] - cl[k]; if (w < 1e-6) continue; const cnt = new Array(B).fill(0), L = Array.from({ length: B }, () => [1e9, 1e9, 1e9]), H = Array.from({ length: B }, () => [-1e9, -1e9, -1e9]); for (let i = s; i < e; i++) { const t = order[i], b = Math.min(B - 1, ((cen[t * 3 + k] - cl[k]) / w * B) | 0); cnt[b]++; for (let q = 0; q < 3; q++) { if (bb[t * 6 + q] < L[b][q]) L[b][q] = bb[t * 6 + q]; if (bb[t * 6 + 3 + q] > H[b][q]) H[b][q] = bb[t * 6 + 3 + q]; } }
        const la = [], lc = []; let l = [1e9, 1e9, 1e9], h = [-1e9, -1e9, -1e9], c = 0; for (let b = 0; b < B - 1; b++) { for (let q = 0; q < 3; q++) { l[q] = Math.min(l[q], L[b][q]); h[q] = Math.max(h[q], H[b][q]); } c += cnt[b]; la.push(area(l, h)); lc.push(c); } l = [1e9, 1e9, 1e9]; h = [-1e9, -1e9, -1e9]; c = 0; for (let b = B - 1; b > 0; b--) { for (let q = 0; q < 3; q++) { l[q] = Math.min(l[q], L[b][q]); h[q] = Math.max(h[q], H[b][q]); } c += cnt[b]; const cost = area(l, h) * c + la[b - 1] * lc[b - 1]; if (c && lc[b - 1] && cost < best) { best = cost; ax = k; at = cl[k] + w * b / B; } } }
      if (ax < 0) return id; let i = s, j = e - 1; while (i <= j) { if (cen[order[i] * 3 + ax] < at) i++; else { const t = order[i]; order[i] = order[j]; order[j] = t; j--; } } if (i === s || i === e) return id; node.n = 0; build(s, i); node.l = build(i, e); return id; };
    build(0, n); const m = nodes.length; this.box = new Float32Array(m * 6); this.link = new Int32Array(m * 2); nodes.forEach((q, i) => { this.box.set([...q.lo, ...q.hi], i * 6); this.link[i * 2] = q.n ? q.s : -q.l; this.link[i * 2 + 1] = q.n; }); this.stack = new Int32Array(96); this.hit = { t: 0, tri: -1, u: 0, v: 0, back: false };
    const T = this.V, W = new Float32Array(n * 9), F = new Uint8Array(n), D = new Uint32Array(n * 3); for (let i = 0; i < n; i++) { const t = order[i]; W.set(T.subarray(t * 9, t * 9 + 9), i * 9); F[i] = this.flag[t]; D.set(this.id.subarray(t * 3, t * 3 + 3), i * 3); } this.V = W; this.flag = F; this.id = D;
  }
  /** Nearest hit, or any hit when `any`. skip: flag bits that let the ray pass. */
  cast(ox, oy, oz, dx, dy, dz, max, any = false, skip = 0) {
    const { box, link, V, flag, stack, hit } = this, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0, node = 0, best = max; hit.tri = -1;
    for (;;) {
      const b = node * 6; let a0 = (box[b] - ox) * ix, a1 = (box[b + 3] - ox) * ix, b0 = (box[b + 1] - oy) * iy, b1 = (box[b + 4] - oy) * iy, c0 = (box[b + 2] - oz) * iz, c1 = (box[b + 5] - oz) * iz, t; if (a0 > a1) { t = a0; a0 = a1; a1 = t; } if (b0 > b1) { t = b0; b0 = b1; b1 = t; } if (c0 > c1) { t = c0; c0 = c1; c1 = t; }
      const lo = a0 > b0 ? (a0 > c0 ? a0 : c0) : b0 > c0 ? b0 : c0, hi = a1 < b1 ? (a1 < c1 ? a1 : c1) : b1 < c1 ? b1 : c1;
      if (hi >= lo && hi > 0 && lo < best) {
        const n = link[node * 2 + 1]; if (n === 0) { stack[sp++] = -link[node * 2]; node++; continue; }
        for (let i = link[node * 2], e = i + n; i < e; i++) { if (flag[i] & skip) continue; const k = i * 9, e1x = V[k + 3], e1y = V[k + 4], e1z = V[k + 5], e2x = V[k + 6], e2y = V[k + 7], e2z = V[k + 8], px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det > -1e-12 && det < 1e-12) continue; const inv = 1 / det, tx = ox - V[k], ty = oy - V[k + 1], tz = oz - V[k + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue; const d = (e2x * qx + e2y * qy + e2z * qz) * inv; if (d > 1e-5 && d < best) { best = d; hit.tri = i; hit.u = u; hit.v = v; hit.back = det < 0; if (any) return true; } }
      }
      if (sp === 0) break; node = stack[--sp];
    }
    hit.t = best; return hit.tri >= 0;
  }
}

/** Sky seen through a window, by height of the direction. The ground outside is darker than the sky. */
export const skyAt = y => (y > 0 ? .78 + .35 * y : .30 + .48 * Math.exp(y * 9));
const vdc = i => { i = (i << 16) | (i >>> 16); i = ((i & 0x55555555) << 1) | ((i & 0xaaaaaaaa) >>> 1); i = ((i & 0x33333333) << 2) | ((i & 0xcccccccc) >>> 2); i = ((i & 0x0f0f0f0f) << 4) | ((i & 0xf0f0f0f0) >>> 4); i = ((i & 0x00ff00ff) << 8) | ((i & 0xff00ff00) >>> 8); return (i >>> 0) / 4294967296; };
let seed = 1; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

/** Light arriving straight at a point: windows, lamps, sun by the hour. Adds to out[at..at+CH]. */
export function direct(sc, plan, suns, p, n, out, at, q = 1, spread = .05) {
  const ox = p[0] + n[0] * .004, oy = p[1] + n[1] * .004, oz = p[2] + n[2] * .004;
  for (const w of plan.portals) { const pn = w.n, area = 4 * Math.hypot(...w.u) * Math.hypot(...w.v), m = Math.max(3, Math.round(7 * q)); let sum = 0; if ((p[0] - w.c[0]) * pn[0] + (p[1] - w.c[1]) * pn[1] + (p[2] - w.c[2]) * pn[2] <= .002) continue;
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { const a = (i + rnd()) / m * 2 - 1, b = (j + rnd()) / m * 2 - 1, x = w.c[0] + w.u[0] * a + w.v[0] * b - ox, y = w.c[1] + w.u[1] * a + w.v[1] * b - oy, z = w.c[2] + w.u[2] * a + w.v[2] * b - oz, d2 = x * x + y * y + z * z, d = Math.sqrt(d2), dx = x / d, dy = y / d, dz = z / d, c = dx * n[0] + dy * n[1] + dz * n[2], k = -(dx * pn[0] + dy * pn[1] + dz * pn[2]); if (c <= 0 || k <= 0) continue; if (sc.cast(ox, oy, oz, dx, dy, dz, d - .003, true)) continue; sum += Math.min(8, c * k / Math.max(d2, .01) * area) * skyAt(dy) * (w.open ?? 1); }
    sum /= m * m; out[at] += sum; out[at + 1] += sum; out[at + 2] += sum; }
  for (const l of plan.lamps) { const m = l.l ? 24 : l.r > .03 ? 14 : 5; let sum = 0; for (let i = 0; i < m; i++) { let sx, sy, sz, s; do { sx = rnd() * 2 - 1; sy = rnd() * 2 - 1; sz = rnd() * 2 - 1; s = sx * sx + sy * sy + sz * sz; } while (s > 1); const e = l.l ? (i + rnd()) / m * 2 - 1 : 0, x = l.p[0] + sx * l.r + (l.l ? l.l[0] * e : 0) - ox, y = l.p[1] + sy * l.r + (l.l ? l.l[1] * e : 0) - oy, z = l.p[2] + sz * l.r + (l.l ? l.l[2] * e : 0) - oz, d2 = x * x + y * y + z * z, d = Math.sqrt(d2), dx = x / d, dy = y / d, dz = z / d, c = dx * n[0] + dy * n[1] + dz * n[2]; if (c <= 0) continue; let f = 1; if (l.dir) { const g = -(dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]); if (l.cone) { const o = Math.cos(l.cone * Math.PI / 180), inner = Math.cos(l.cone * .45 * Math.PI / 180); f = Math.min(1, Math.max(0, (g - o) / (inner - o))); f *= f; } else f = Math.max(0, g); } if (f <= 0) continue; if (sc.cast(ox, oy, oz, dx, dy, dz, d - Math.min(.004 + l.r * .5, d * .5), true, 1)) continue; sum += f * c / Math.max(d2, .012 + l.r * l.r); }
    sum *= l.w / m; if (l.g) out[at + 6] += sum; else { out[at + 3] += sum * l.c[0]; out[at + 4] += sum * l.c[1]; out[at + 5] += sum * l.c[2]; } }
  // sun: several points round the vertex, because the edge of a patch is sharper than the mesh
  const t = Math.abs(n[1]) < .9 ? [0, 1, 0] : [1, 0, 0], ax = t[1] * n[2] - t[2] * n[1], ay = t[2] * n[0] - t[0] * n[2], az = t[0] * n[1] - t[1] * n[0], bx = n[1] * az - n[2] * ay, by = n[2] * ax - n[0] * az, bz = n[0] * ay - n[1] * ax, m = q < .5 ? 1 : 5;
  for (let s = 0; s < suns.length; s++) { const S = suns[s], c = S[0] * n[0] + S[1] * n[1] + S[2] * n[2]; if (c <= 0) continue; let sum = 0; for (let i = 0; i < m; i++) { const a = m > 1 ? (rnd() - .5) * 2 * spread : 0, b = m > 1 ? (rnd() - .5) * 2 * spread : 0; if (inSun(plan, ox + ax * a + bx * b, oy + ay * a + by * b, oz + az * a + bz * b, S) && !sc.cast(ox + ax * a + bx * b, oy + ay * a + by * b, oz + az * a + bz * b, S[0], S[1], S[2], 1e3, true)) sum++; } out[at + 7 + s] += c * sum / m; }
}
/** Does the line towards the sun leave through a window? */
export function inSun(plan, x, y, z, S) { for (const w of plan.portals) { const d = S[0] * w.n[0] + S[1] * w.n[1] + S[2] * w.n[2]; if (d >= -1e-4) continue; const t = ((w.c[0] - x) * w.n[0] + (w.c[1] - y) * w.n[1] + (w.c[2] - z) * w.n[2]) / d; if (t < 0) continue; const px = x + S[0] * t - w.c[0], py = y + S[1] * t - w.c[1], pz = z + S[2] * t - w.c[2], u2 = w.u[0] ** 2 + w.u[1] ** 2 + w.u[2] ** 2, v2 = w.v[0] ** 2 + w.v[1] ** 2 + w.v[2] ** 2; if (Math.abs(px * w.u[0] + py * w.u[1] + pz * w.u[2]) <= u2 && Math.abs(px * w.v[0] + py * w.v[1] + pz * w.v[2]) <= v2) return true; } return false; }

/** One bounce: E[] of the surfaces seen from a point. Returns the share of rays that met the back of something (1 = inside a wall). */
export function gather(sc, alb, E, p, n, rays, out, at) {
  const t = Math.abs(n[1]) < .9 ? [0, 1, 0] : [1, 0, 0]; let ax = t[1] * n[2] - t[2] * n[1], ay = t[2] * n[0] - t[0] * n[2], az = t[0] * n[1] - t[1] * n[0]; const l = Math.hypot(ax, ay, az); ax /= l; ay /= l; az /= l; const bx = n[1] * az - n[2] * ay, by = n[2] * ax - n[0] * az, bz = n[0] * ay - n[1] * ax, ox = p[0] + n[0] * .004, oy = p[1] + n[1] * .004, oz = p[2] + n[2] * .004, r0 = rnd(), r1 = rnd(); let back = 0; const w = 1 / rays, id = sc.id, hit = sc.hit;
  for (let i = 0; i < rays; i++) { const u = (i + r0) / rays, a = 6.2831853 * ((vdc(i) + r1) % 1), r = Math.sqrt(u), c = Math.sqrt(1 - u), x = Math.cos(a) * r, y = Math.sin(a) * r, dx = ax * x + bx * y + n[0] * c, dy = ay * x + by * y + n[1] * c, dz = az * x + bz * y + n[2] * c; if (!sc.cast(ox, oy, oz, dx, dy, dz, 1e3)) continue; if (hit.back) { back++; continue; } const k = hit.tri * 3, A = id[k], B = id[k + 1], C = id[k + 2], v = hit.u, q = hit.v, o = 1 - v - q; for (let ch = 0; ch < CH; ch++) { const m = ch < 3 ? ch : ch < 6 ? ch - 3 : 3; out[at + ch] += w * (o * E[A * CH + ch] * alb[A * 4 + m] + v * E[B * CH + ch] * alb[B * 4 + m] + q * E[C * CH + ch] * alb[C * 4 + m]); } }
  return back / rays;
}
/** Average reflectance per vertex: rgb and luminance. Pictures and patterned surfaces use their mean. */
export function albedo(mesh) { const n = mesh.P.length / 3, a = new Float32Array(n * 4), mean = { 10: .55, 21: .1, 11: .8, 2: .85, 1: .9, 4: .9 }; for (let i = 0; i < n; i++) { const k = mean[mesh.A[i * 4]] ?? 1; let l = 0; for (let c = 0; c < 3; c++) { const v = Math.min(.86, lin(mesh.C[i * 4 + c]) * k); a[i * 4 + c] = v; l += v * [.2126, .7152, .0722][c]; } a[i * 4 + 3] = l; } return a; }
