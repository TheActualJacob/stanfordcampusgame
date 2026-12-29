// Underpasses: where a public road is mapped as a tunnel but the elevation data carries the embankment straight across it.
//
//   dig(...) finds them by rule, lowers the terrain grid (H) to the real level of the road, and returns what the runtime needs to build the rest:
//   the level above the cut (UP, one height per grid point, equal to the terrain wherever nothing was dug) and the strips that run in it.
//   Foot tunnels that no rule can find are listed in cuts.json, by the OSM nodes they run through.
//   Every way that crosses above is split where the dug ground begins and ends; the parts in between become `over` edges: bridges that lie on the level above.
//
// A strip is a list of stations [x, z, floor, left, right, covered] in metres; `covered` holds for the piece up to the next station.
// Roads run on the dug terrain itself. Paths and ramps are slabs of their own (`br` with heights), because the 4 m grid cannot carry two levels side by side.

/** depth of a road deck, and of the lighter slab over a path */ const DECK = .65, SLAB = .4;
/** free height over the road, and over a path */ const CLEAR = 3.85, HEAD = 2.5;
/** steepest way out, road and path */ const GRADE = .08, PATH_GRADE = .085;
/** kerb strip between road and wall; thickness of the wall towards a path */ const LEDGE = .45, WALL = .35;
/** a slab lies at least this far above the dug ground */ const BED = .4;
/** longest open ramp beyond a portal */ const REACH = 34;
/** a road is dug when the ground stands this much above the line between its ends */ const STANDS = 1;
/** residential and up: garage ramps and service tunnels keep their ground */ const STREETS = 5;

const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lengths = p => { const c = [0]; for (let i = 1; i < p.length; i++) c.push(c[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return c; };
const at = (p, c, s) => { let i = 1; while (i < p.length - 1 && c[i] < s) i++; const t = clamp((s - c[i - 1]) / (c[i] - c[i - 1] || 1), 0, 1); return [lerp(p[i - 1][0], p[i][0], t), lerp(p[i - 1][1], p[i][1], t)]; };
function project(p, c, x, z) { let b = { d: 1e9, s: 0 }; for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], dx = p[i][0] - ax, dz = p[i][1] - az, L2 = dx * dx + dz * dz || 1e-9, t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < b.d) b = { d, s: c[i - 1] + (c[i] - c[i - 1]) * t }; } return b; }
/** piecewise linear function through [s, y] pairs, level beyond both ends */
const through = k => s => { if (s <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (s <= k[i][0]) return lerp(k[i - 1][1], k[i][1], (s - k[i - 1][0]) / (k[i][0] - k[i - 1][0] || 1)); return k.at(-1)[1]; };
/** do two convex polygons share more than an edge? */
function overlap(p, q) { for (const [u, v] of [[p, q], [q, p]]) for (let i = 0; i < u.length; i++) { const [ax, az] = u[i], [bx, bz] = u[(i + 1) % u.length], nx = bz - az, nz = ax - bx, l = Math.hypot(nx, nz); if (l < 1e-6) continue; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const r of u) { const d = r[0] * nx + r[1] * nz; a0 = Math.min(a0, d); a1 = Math.max(a1, d); } for (const r of v) { const d = r[0] * nx + r[1] * nz; b0 = Math.min(b0, d); b1 = Math.max(b1, d); } if (a1 - b0 < 1e-4 * l || b1 - a0 < 1e-4 * l) return false; } return true; }

export function dig({ E, N, H, demAt, rails, walks = [], world: { x0, z0, cell, n }, log = () => {} }) {
  const H0 = new Float32Array(H), UP = new Float32Array(H), cuts = [], node = k => [x0 + (k % n) * cell, z0 + ((k / n) | 0) * cell];
  const hAt = (x, z, F = H0) => { const u = clamp((x - x0) / cell, 0, n - 1.0001), v = clamp((z - z0) / cell, 0, n - 1.0001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * n + i; return a + b <= 1 ? F[k] + (F[k + 1] - F[k]) * a + (F[k + n] - F[k]) * b : F[k + n + 1] + (F[k + n] - F[k + n + 1]) * (1 - a) + (F[k + 1] - F[k + n + 1]) * (1 - b); };
  const isPath = e => e.cls >= 10;
  const stands = e => { const c = lengths(e.pts), L = c.at(-1), a = hAt(...e.pts[0]), b = hAt(...e.pts.at(-1)); let m = 0; for (let s = 0; s <= L; s++) m = Math.max(m, hAt(...at(e.pts, c, s)) - lerp(a, b, s / L)); return m; };
  /** the edge that carries on where edge i ends (end 1 = its b) */
  const next = (i, end, ok, min) => { const e = E[i], v = end ? e.b : e.a, u = end ? [e.pts.at(-1), e.pts.at(-2)] : [e.pts[0], e.pts[1]]; let best = -1, bc = min; for (const k of N[v].e) { if (k === i || !ok(k) || isPath(E[k]) !== isPath(e)) continue; const o = E[k], f = o.a === v ? [o.pts[0], o.pts[1]] : [o.pts.at(-1), o.pts.at(-2)], c = ((f[1][0] - f[0][0]) * (u[0][0] - u[1][0]) + (f[1][1] - f[0][1]) * (u[0][1] - u[1][1])) / (Math.hypot(f[1][0] - f[0][0], f[1][1] - f[0][1]) * Math.hypot(u[0][0] - u[1][0], u[0][1] - u[1][1]) || 1); if (c > bc) { bc = c; best = k; } } return best; };

  /** new edges go to the end of the list, so that no other edge changes its number */
  const split = (i, s) => { const e = E[i], c = lengths(e.pts), p = at(e.pts, c, s), k = c.findIndex(v => v > s + 1e-6), v = N.length, j = E.length; E.push({ ...e, a: v, pts: [p, ...e.pts.slice(k)] }); N.push({ id: -v, x: p[0], z: p[1], c: 0, e: [i, j] }); const far = N[e.b].e; far.splice(far.lastIndexOf(i), 1, j); e.pts = [...e.pts.slice(0, k), p]; e.b = v; return j; };

  /** Digs the strips, lifts what crosses them, and records the result. */
  function build(name, strips, c0, R0, stations) {
    // ── dig ── every triangle that a strip touches goes down with it
    const want = new Map(), box = { i0: 1e9, i1: -1, j0: 1e9, j1: -1 };
    for (const s of strips) for (let q = 1; q < s.st.length; q++) { const a = s.st[q - 1], b = s.st[q], ex = b.x - a.x, ez = b.z - a.z, m = Math.hypot(ex, ez) || 1, X = -ez / m, Z = ex / m, p = [[a.x - X * a.l, a.z - Z * a.l], [b.x - X * b.l, b.z - Z * b.l], [b.x + X * b.r, b.z + Z * b.r], [a.x + X * a.r, a.z + Z * a.r]], xs = p.map(v => v[0]), zs = p.map(v => v[1]), road = s.kind === 'road';
      for (let j = Math.floor((Math.min(...zs) - z0) / cell); j <= (Math.max(...zs) - z0) / cell; j++) for (let i = Math.floor((Math.min(...xs) - x0) / cell); i <= (Math.max(...xs) - x0) / cell; i++) { const k = j * n + i; for (const tri of [[k, k + 1, k + n], [k + 1, k + n + 1, k + n]]) if (overlap(p, tri.map(node))) for (const v of tri) { const [x, z] = node(v), f = ((x - a.x) * ex + (z - a.z) * ez) / (m * m), y = lerp(a.y, b.y, clamp(f, -1.5, 2.5)) - (road ? 0 : BED), d = Math.max(0, -f, f - 1) * m, o = want.get(v); if (!o || (road && !o.road) || (road === o.road && (road ? d < o.d : y < o.y))) want.set(v, { road, d, y }); } } }
    let depth = 0; const deep = new Set(); for (const [k, v] of want) { if (v.y < H[k] - (v.road ? .12 : .05)) { depth = Math.max(depth, H0[k] - v.y); H[k] = v.y; deep.add(k); } const i = k % n, j = (k / n) | 0; box.i0 = Math.min(box.i0, i - 1); box.i1 = Math.max(box.i1, i + 1); box.j0 = Math.min(box.j0, j - 1); box.j1 = Math.max(box.j1, j + 1); }
    // where nothing was dug there is only one level
    for (let j = Math.floor((c0[1] - R0 - z0) / cell); j <= (c0[1] + R0 - z0) / cell; j++) for (let i = Math.floor((c0[0] - R0 - x0) / cell); i <= (c0[0] + R0 - x0) / cell; i++) { const k = j * n + i; if (H[k] === H0[k]) UP[k] = H0[k]; }
    const dug = (x, z) => { const u = (x - x0) / cell, v = (z - z0) / cell, i = Math.floor(u), j = Math.floor(v), k = j * n + i; return (u - i + v - j <= 1 ? [k, k + 1, k + n] : [k + 1, k + n + 1, k + n]).some(q => deep.has(q)); };

    // the last triangles under a road reach beyond the end of its strip: they stay part of the open road, not of the level above
    for (const s of strips) if (s.kind === 'road') { const hit = c => { const p = at(s.pts, s.c, c), q = at(s.pts, s.c, c + .5), m = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, w = s.w / 2 + LEDGE; return [-1, -.5, 0, .5, 1].some(f => dug(p[0] - (q[1] - p[1]) / m * w * f, p[1] + (q[0] - p[0]) / m * w * f)); }; const end = s.c.at(-1) - .6; while (s.c0 > .5 && hit(s.c0)) s.c0 -= .5; while (s.c1 < end && hit(s.c1)) s.c1 += .5; const y = s.y; s.y = c => (c < s.cA || c > s.cB ? hAt(...at(s.pts, s.c, c), H) : y(c)); s.st = stations(s); }

    // ── the graph ──
    const dense = (p, step) => { const o = [p[0]]; for (let i = 1; i < p.length; i++) { const m = Math.max(1, Math.ceil(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) / step)); for (let k = 1; k <= m; k++) o.push([lerp(p[i - 1][0], p[i][0], k / m), lerp(p[i - 1][1], p[i][1], k / m)]); } return o; };
    const touched = { low: [], over: [] };
    for (const s of strips) for (const leg of s.legs) { let i = leg.i;
      if (leg.tail) { const Le = lengths(E[i].pts).at(-1), first = leg === s.legs[0], keep = first ? Le - s.c0 : s.c1 - (s.c.at(-1) - Le), fromA = first ? !leg.f : leg.f; if (keep < .6) continue; if (keep < Le - 2) { if (fromA) split(i, keep); else i = split(i, Le - keep); } }
      const e = E[i]; e.low = 1; e.sw = 'no'; if (s.kind === 'path') { e.br = 1; e.pts = dense(e.pts, 2.5); e.y = e.pts.map(p => s.y(project(s.pts, s.c, ...p).s)); } touched.low.push(i); }
    for (let i = 0, m = E.length; i < m; i++) { const e = E[i]; if (e.low || e.over || e.tu || !e.pts.some((p, k) => k && Math.hypot(clamp(c0[0], Math.min(p[0], e.pts[k - 1][0]), Math.max(p[0], e.pts[k - 1][0])) - c0[0], clamp(c0[1], Math.min(p[1], e.pts[k - 1][1]), Math.max(p[1], e.pts[k - 1][1])) - c0[1]) < 90)) continue;
      const c = lengths(e.pts), Le = c.at(-1), runs = []; let a = -1; for (let s = 0; ; s = Math.min(Le, s + .2)) { const d = dug(...at(e.pts, c, s)); if (d && a < 0) a = s; if (a >= 0 && (!d || s >= Le)) { const u = [a < 1.7 ? 0 : a - .2, s > Le - 1.7 ? Le : s]; if (runs.length && u[0] - runs.at(-1)[1] < 2) runs.at(-1)[1] = u[1]; else runs.push(u); a = -1; } if (s >= Le) break; }
      let id = i, off = 0; for (const [p, q] of runs) { if (p > 0) { id = split(id, p - off); off = p; } const rest = q < Le ? split(id, q - off) : -1, f = E[id]; f.over = 1; f.br = 1; f.pts = dense(f.pts, 3); f.y = f.pts.map(r => hAt(...r, UP)); touched.over.push(id); id = rest; off = q; } }
    const w = box.i1 - box.i0 + 1, h = box.j1 - box.j0 + 1, up = []; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) up.push(UP[(box.j0 + j) * n + box.i0 + i]);
    cuts.push({ name, i0: box.i0, j0: box.j0, w, h, up, strips: strips.map(s => ({ kind: s.kind, ramp: s.ramp ? 1 : 0, st: s.st.map(q => [q.x, q.z, q.y, q.l, q.r, q.cov]) })) });
    log(`  ${name} at ${c0.map(v => v.toFixed(0))}: ${deep.size} grid points, up to ${depth.toFixed(1)} m deep\n  low: ${touched.low.map(i => `${i} ${E[i].name ?? 'cls ' + E[i].cls}`).join(', ')}\n  over: ${touched.over.map(i => `${i} ${E[i].name ?? 'cls ' + E[i].cls}`).join(', ')}`);
  }

  const seeds = E.map((e, i) => i).filter(i => E[i].tu && !E[i].br && E[i].cls <= STREETS && !E[i].priv && stands(E[i]) > STANDS), taken = new Set();
  for (const seed of seeds) {
    if (taken.has(seed)) continue;
    // ── what belongs together ── carriageways side by side, the tunnelled paths beside them, and the ramps that lead down to those. s runs along the road, t across it.
    const q0 = E[seed].pts[0], q1 = E[seed].pts.at(-1), L = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]), dx = (q1[0] - q0[0]) / L, dz = (q1[1] - q0[1]) / L, S = (x, z) => (x - q0[0]) * dx + (z - q0[1]) * dz, T = (x, z) => -(x - q0[0]) * dz + (z - q0[1]) * dx, XZ = (s, t) => [q0[0] + dx * s - dz * t, q0[1] + dz * s + dx * t];
    const beside = e => e.pts.every(p => Math.abs(T(...p)) < 22 && S(...p) > -12 && S(...p) < L + 12) && Math.abs(S(...e.pts.at(-1)) - S(...e.pts[0])) > .9 * lengths(e.pts).at(-1);
    const lanes = seeds.filter(i => beside(E[i])), mid = E.map((e, i) => i).filter(i => E[i].tu && isPath(E[i]) && beside(E[i])), low = new Set([...lanes, ...mid]); lanes.forEach(i => taken.add(i));
    const tMid = i => { const c = lengths(E[i].pts); return T(...at(E[i].pts, c, c.at(-1) / 2)); }, half = [-1, 1].map(g => Math.max(...lanes.map(i => g * tMid(i) + E[i].w / 2))), wallAt = half.map(h => h + LEDGE), axis = (half[1] - half[0]) / 2;
    const sides = [-1, 1].map(g => mid.filter(i => Math.sign(tMid(i) - axis) === g).sort((a, b) => S(...at(E[a].pts, lengths(E[a].pts), 1)) - S(...at(E[b].pts, lengths(E[b].pts), 1)))), inner = new Set(mid.flatMap(i => [E[i].a, E[i].b])), ramps = E.map((e, i) => i).filter(i => E[i].tu && isPath(E[i]) && !low.has(i) && (inner.has(E[i].a) || inner.has(E[i].b))); ramps.forEach(i => low.add(i));
    // a wall has to fit between road and path: push the paths out where they were drawn too close
    const outer = [0, 0]; sides.forEach((g, k) => { if (!g.length) { outer[k] = wallAt[k] + .3; return; } const sg = k ? 1 : -1, w = Math.max(...g.map(i => E[i].w)); let t = 1e9; for (const i of g) for (const p of E[i].pts) t = Math.min(t, sg * T(...p)); t = Math.max(t, wallAt[k] + WALL + w / 2 + .1); outer[k] = t + w / 2 + .15;
      for (const v of new Set(g.flatMap(i => [E[i].a, E[i].b]))) { const q = N[v], p = XZ(S(q.x, q.z), sg * t); [q.x, q.z] = p; for (const i of q.e) { if (E[i].a === v) E[i].pts[0] = p; if (E[i].b === v) E[i].pts[E[i].pts.length - 1] = p; } } for (const i of g) E[i].pts = E[i].pts.map((p, j, a) => j && j < a.length - 1 ? XZ(S(...p), sg * t) : p); });
    const tMin = -outer[0], tMax = outer[1];

    // ── strips ── each lane and each row of paths, with the edges that lead away from both ends
    const run = (group, kind, k) => { const up = i => S(...E[i].pts[0]) < S(...E[i].pts.at(-1)), first = group[0], last = group.at(-1), pts = [], legs = [], put = (i, f, tail) => { for (const q of f ? E[i].pts : [...E[i].pts].reverse()) if (!pts.length || Math.hypot(pts.at(-1)[0] - q[0], pts.at(-1)[1] - q[1]) > .01) pts.push(q); legs.push({ i, f, tail }); }, ok = i => !low.has(i), before = next(first, up(first) ? 0 : 1, ok, .8), after = next(last, up(last) ? 1 : 0, ok, .8), vA = up(first) ? E[first].a : E[first].b, vB = up(last) ? E[last].b : E[last].a;
      if (before >= 0) put(before, E[before].b === vA, true); for (const i of group) put(i, up(i), false); if (after >= 0) put(after, E[after].a === vB, true); return { kind, k, w: Math.max(...group.map(i => E[i].w)), pts, legs, c: lengths(pts) }; };
    const strips = [...lanes.map(i => run([i], 'road', 0)), ...sides.flatMap((g, k) => (g.length ? [run(g, 'path', k)] : []))], tails = new Set(strips.flatMap(s => s.legs.filter(l => l.tail).map(l => l.i)));

    // ── portals ── just outside the outermost ways that cross
    const upper = i => !low.has(i) && !tails.has(i) && !E[i].tu, c0 = XZ(L / 2, axis), crossing = E.map((e, i) => i).filter(i => upper(i) && E[i].pts.some(p => Math.hypot(p[0] - c0[0], p[1] - c0[1]) < L * 1.6 + 40)); let sA = L / 2, sB = L / 2; const over = [];
    for (const i of crossing) { const e = E[i], c = lengths(e.pts); let a = 1e9, b = -1e9; for (let s = 0; s <= c.at(-1); s += .25) { const p = at(e.pts, c, s), t = T(...p); if (t > tMin && t < tMax && Math.abs(S(...p) - L / 2) < L / 2 + 12) { a = Math.min(a, S(...p)); b = Math.max(b, S(...p)); } } if (b < -3 || a > L + 3) continue; over.push(i); const w = e.w / 2 + (/left|right|both/.test(e.sw || '') ? 2 : 0) + 1; /* its kerb and the sidewalk that comes with it */ sA = Math.min(sA, a - w); sB = Math.max(sB, b + w); }
    sA = Math.max(sA, -3); sB = Math.min(sB, L + 3);

    // ── the level above ── ways carried straight from solid ground to solid ground, the rest hung between them
    const soft = (x, z) => { const s = S(x, z), t = T(x, z); return t > tMin - 7 && t < tMax + 7 && s > sA - 9 && s < sB + 9; }, deck = new Set();
    { const p = [XZ(sA, tMin), XZ(sB, tMin), XZ(sB, tMax), XZ(sA, tMax)], xs = p.map(v => v[0]), zs = p.map(v => v[1]); for (let j = Math.floor((Math.min(...zs) - z0) / cell); j <= (Math.max(...zs) - z0) / cell; j++) for (let i = Math.floor((Math.min(...xs) - x0) / cell); i <= (Math.max(...xs) - x0) / cell; i++) { const k = j * n + i; for (const tri of [[k, k + 1, k + n], [k + 1, k + n + 1, k + n]]) if (overlap(p, tri.map(node))) tri.forEach(v => deck.add(v)); } }
    const carried = p => { const c = lengths(p), Lp = c.at(-1), m = Math.max(1, Math.ceil(Lp / 1.5)), o = []; for (let k = 0; k <= m; k++) { const q = at(p, c, Lp * k / m); o.push({ s: Lp * k / m, q, y: soft(...q) ? NaN : hAt(...q) }); } for (let k = 0; k <= m; k++) { if (!Number.isNaN(o[k].y)) continue; let e = k; while (e <= m && Number.isNaN(o[e].y)) e++; const a = o[k - 1], b = o[e]; for (let r = k; r < e; r++) o[r].y = a && b ? lerp(a.y, b.y, (o[r].s - a.s) / (b.s - a.s)) : a ? a.y : b ? b.y : NaN; k = e; } return o; };
    const carry = [], left = new Set(over);
    while (left.size) { const i = [...left].sort((a, b) => E[a].cls - E[b].cls || a - b)[0]; left.delete(i); let p = [...E[i].pts]; for (const end of [1, 0]) { let cur = i, e1 = end; for (let g = 0; g < 12; g++) { const v = e1 ? E[cur].b : E[cur].a; if (!soft(N[v].x, N[v].z)) break; const k = next(cur, e1, upper, .5); if (k < 0) break; left.delete(k); const f = E[k].a === v ? E[k].pts : [...E[k].pts].reverse(); p = end ? [...p, ...f.slice(1)] : [...[...f].reverse().slice(0, -1), ...p]; e1 = E[k].a === v ? 1 : 0; cur = k; } } carry.push({ w: E[i].w, g: isPath(E[i]) ? 1 : 4, o: carried(p) }); }
    for (const r of rails) { let a = -1, b = -1; r.forEach((p, k) => { if (k) for (let f = 0; f <= 1; f += .02) if (soft(lerp(r[k - 1][0], p[0], f), lerp(r[k - 1][1], p[1], f))) { if (a < 0) a = k - 1; b = k; } }); if (a >= 0) carry.push({ w: 3.6, g: 4, o: carried(r.slice(a, b + 1)) }); }
    const fix = new Map(); for (const { w, g, o } of carry) for (const { q, y } of o) { if (Number.isNaN(y) || !soft(...q)) continue; const R = w / 2 + 3; for (let j = Math.ceil((q[1] - R - z0) / cell); j <= (q[1] + R - z0) / cell; j++) for (let i = Math.ceil((q[0] - R - x0) / cell); i <= (q[0] + R - x0) / cell; i++) { const d = Math.hypot(x0 + i * cell - q[0], z0 + j * cell - q[1]); if (d > R) continue; const f = g / (.3 + d * d), k = j * n + i, a = fix.get(k) ?? [0, 0]; a[0] += f; a[1] += f * y; fix.set(k, a); } }
    const free = [], R0 = L / 2 + 40; for (let j = Math.floor((c0[1] - R0 - z0) / cell); j <= (c0[1] + R0 - z0) / cell; j++) for (let i = Math.floor((c0[0] - R0 - x0) / cell); i <= (c0[0] + R0 - x0) / cell; i++) { const k = j * n + i, [x, z] = node(k), f = fix.get(k), s = S(x, z); if (!soft(x, z)) continue; if (f && (deck.has(k) || (s > sA && s < sB))) UP[k] = f[1] / f[0]; else if (deck.has(k)) { free.push(k); UP[k] = NaN; } }
    for (let it = 0; it < 500; it++) for (const k of free) { let a = 0, m = 0; for (const o of [k - 1, k + 1, k - n, k + n]) { const p = node(o), s = S(...p); if (!Number.isNaN(UP[o]) && (deck.has(o) || (s > sA && s < sB))) { a += UP[o]; m++; } } if (m) UP[k] = a / m; } for (const k of free) if (Number.isNaN(UP[k])) UP[k] = H0[k];

    // ── floors ── a straight line from portal to portal. At each portal: the real road as the elevation data shows it a few metres further out, where the grid has not smeared the bank over it, or deeper where the deck above needs it.
    const lowest = (s0, s1, ta, tb) => { let m = 1e9; for (let s = s0; s <= s1; s++) for (let t = Math.min(ta, tb); t <= Math.max(ta, tb); t++) m = Math.min(m, hAt(...XZ(s, t), UP)); return m; }, seen = (s, d) => { let m = 1e9; for (let k = 0; k <= 14; k++) { const p = XZ(s + d * k, axis); m = Math.min(m, demAt(...p), hAt(...p)); } return m; }, sM = (sA + sB) / 2;
    const fA = Math.min(seen(Math.min(0, sA), -1), lowest(sA, sM, -half[0], half[1]) - DECK - CLEAR), fB = Math.min(seen(Math.max(L, sB), 1), lowest(sM, sB, -half[0], half[1]) - DECK - CLEAR);
    for (const s of strips) {
      const road = s.kind === 'road', g = road ? GRADE : PATH_GRADE, ta = s.k ? wallAt[1] : -wallAt[0], tb = s.k ? tMax : tMin, pA = road ? fA : lowest(sA, sM, ta, tb) - SLAB - HEAD, pB = road ? fB : lowest(sM, sB, ta, tb) - SLAB - HEAD, cAt = v => { let lo = 0, hi = s.c.at(-1); for (let q = 0; q < 40; q++) { const m = (lo + hi) / 2; if (S(...at(s.pts, s.c, m)) < v) lo = m; else hi = m; } return lo; }, cA = cAt(sA), cB = cAt(sB), Ls = s.c.at(-1), ground = c => hAt(...at(s.pts, s.c, c)), raised = c => { const p = at(s.pts, s.c, c), t = T(...p); return [-2, 0, 2].some(d => { const q = XZ(S(...p), t + d); return Math.abs(hAt(...q, UP) - hAt(...q)) > .03; }); }; let a = cA, b = cB;
      while (a > 1 && cA - a < REACH && (raised(a) || Math.abs(pA - ground(a)) > g * (cA - a))) a -= .5; while (b < Ls - 1 && b - cB < REACH && (raised(b) || Math.abs(pB - ground(b)) > g * (b - cB))) b += .5;
      Object.assign(s, { cA, cB, c0: a, c1: b, y: through([[a, ground(a)], [cA, pA], [cB, pB], [b, ground(b)]]) });
    }
    // where a slab ends the path runs on over a bank: make the ground level across it there, so that nobody walks into the slope
    { const W1 = new Map(); for (const s of strips) if (s.kind === 'path') { const line = c => { let a = 0, m = 0; for (let d = -2; d <= 2; d++) if (c + d > 0 && c + d < s.c.at(-1)) { a += hAt(...at(s.pts, s.c, c + d)); m++; } return a / m; }, flat = s.w / 2 + 2.4, R = flat + 4; for (const [a, b] of [[s.c0 - 9, s.c0 + 5], [s.c1 - 5, s.c1 + 9]]) for (let c = Math.max(0, a); c <= Math.min(s.c.at(-1), b); c += .5) { const [x, z] = at(s.pts, s.c, c), y = line(c), end = Math.min(1, (a < s.c0 && b < s.cB ? c - a : b - c) / 4); for (let j = Math.ceil((z - R - z0) / cell); j <= (z + R - z0) / cell; j++) for (let i = Math.ceil((x - R - x0) / cell); i <= (x + R - x0) / cell; i++) { const k = j * n + i, d = Math.hypot(x0 + i * cell - x, z0 + j * cell - z); if (d > R || deck.has(k)) continue; const f = (d < flat ? 1 : 1 - (d - flat) / 4) * end, o = W1.get(k) ?? [0, 0, 0], g = 1 / (.3 + d * d); o[0] += g; o[1] += g * y; o[2] = Math.max(o[2], f); W1.set(k, o); } } }
      for (const [k, [g, y, f]] of W1) { const v = H0[k] + (y / g - H0[k]) * f * f * (3 - 2 * f); H[k] = H0[k] = UP[k] = v; } }
    // ramps stay low enough under whatever crosses them, then climb to the ground at their other end
    for (const i of ramps) { const e = E[i], f = inner.has(e.a), pts = (f ? e.pts : [...e.pts].reverse()).map(p => [...p]), c = lengths(pts), Lr = c.at(-1), end = f ? e.b : e.a, host = strips.filter(s => s.kind === 'path' && !s.ramp).map(s => ({ s, h: project(s.pts, s.c, ...pts[0]) })).sort((p, q) => p.h.d - q.h.d)[0], base = host.s.y(host.h.s), top = hAt(...pts.at(-1)); let cov = 2.5;
      for (const k of crossing) { const o = E[k]; if (o.a === end || o.b === end) continue; const oc = lengths(o.pts); for (let s = 0; s <= oc.at(-1); s += .25) { const h = project(pts, c, ...at(o.pts, oc, s)); if (h.d < (o.w + e.w) / 2 + .15 && h.s < Lr - 14) cov = Math.max(cov, h.s + .7); } }
      strips.push({ kind: 'path', ramp: true, w: e.w + .2, pts, c, legs: [{ i, f }], cA: 0, cB: cov, c0: 0, c1: Lr, y: through([[0, base], [2, base], [cov, Math.min(lerp(base, top, (cov - 2) / (Lr - 2)), hAt(...at(pts, c, cov), UP) - SLAB - HEAD + .1)], [Lr, top]]) }); }
    // stations; a road reaches to the wall beside it, a path to the wall between it and the road
    const stations = s => { const cs = []; for (const c of [s.c0, s.c1, s.cA, s.cB, ...s.c]) if (c >= s.c0 - 1e-6 && c <= s.c1 + 1e-6 && !cs.some(v => Math.abs(v - c) < .05)) cs.push(c); for (let c = Math.ceil(s.c0 / 3) * 3; c < s.c1; c += 3) if (!cs.some(v => Math.abs(v - c) < .8)) cs.push(c); cs.sort((a, b) => a - b);
      return cs.map(c => { const [x, z] = at(s.pts, s.c, c), t = T(x, z), w = s.w / 2; let l = w, r = w; if (s.kind === 'road') { if (wallAt[1] - t < w + 2.5) r = Math.max(w, wallAt[1] - t); if (wallAt[0] + t < w + 2.5) l = Math.max(w, wallAt[0] + t); for (const o of strips) if (o !== s && o.kind === 'road') { const h = project(o.pts, o.c, x, z), d = T(...at(o.pts, o.c, h.s)) - t, gap = Math.abs(d) - o.w / 2 + .05; /* nothing stands between two lanes */ if (gap < w + 3) { if (d > 0) r = Math.max(w, gap); else l = Math.max(w, gap); } } } else if (!s.ramp) { const to = clamp(s.k ? t - wallAt[1] : -t - wallAt[0], w, w + 3); if (s.k) { l = to; r = w + .15; } else { l = w + .15; r = to; } } return { x, z, y: s.y(c), l, r, cov: c >= s.cA - .01 && c < s.cB - .01 ? 1 : 0 }; }); }; for (const s of strips) s.st = stations(s);

    log(`underpass: ${E[seed].name}: road ${fA.toFixed(2)} to ${fB.toFixed(2)}, covered ${sA.toFixed(1)}..${sB.toFixed(1)} of ${L.toFixed(1)} m; deck from ${lowest(sA, sB, tMin, tMax).toFixed(2)}`); build(E[seed].name, strips, c0, R0, stations);
  }
  // ── foot tunnels ── one path after the other: down a ramp or stairs, level under the lid, up again
  for (const w of walks) {
    const v = w.through.map(id => N.findIndex(q => q.id === id)), legs = [], pts = [], width = []; if (v.includes(-1)) { log('foot tunnel not in the map:', w.name); continue; }
    for (let i = 1; i < v.length; i++) { const k = N[v[i]].e.find(k => E[k].a === v[i - 1] && E[k].b === v[i] || E[k].b === v[i - 1] && E[k].a === v[i]), f = E[k].a === v[i - 1]; legs.push({ i: k, f }); for (const q of f ? E[k].pts : [...E[k].pts].reverse()) if (!pts.length || Math.hypot(pts.at(-1)[0] - q[0], pts.at(-1)[1] - q[1]) > .01) { pts.push(q); width.push(w.width[i - 1]); } }
    // ways that met the tunnel on the map but stay above it lose the connection: there is a storey between them now
    const mine = new Set(legs.map(l => l.i)); for (const q of v.slice(1, -1)) for (const k of [...N[q].e]) if (!mine.has(k)) { const e = E[k], n1 = N.length; N.push({ id: -n1, x: N[q].x, z: N[q].z, c: 0, e: [k] }); N[q].e.splice(N[q].e.indexOf(k), 1); if (e.a === q) e.a = n1; else e.b = n1; e.tu = 0; e.ly = 0; }
    const c = lengths(pts), at1 = i => { const q = N[v[i]]; return project(pts, c, q.x, q.z).s; }, cA = at1(w.covered[0]) + .8, cB = at1(w.covered[1]) - 1.3, /* the corner before the stairs is in the open */ foot = cB + 2.4, Lw = c.at(-1); let top = 1e9; for (let s = cA; s <= cB; s++) top = Math.min(top, hAt(...at(pts, c, s))); const floor = top - SLAB - HEAD + .15, y = through([[0, hAt(...pts[0])], [cA - .8, floor], [foot, floor], [Lw, hAt(...pts.at(-1))]]);
    const s = { kind: 'path', ramp: true, w: 0, pts, c, legs, cA, cB, c0: 0, c1: Lw, y }, xs = pts.map(p => p[0]), zs = pts.map(p => p[1]), mid = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2]; const cs = []; for (const q of [0, Lw, cA, cB, foot, ...c]) if (!cs.some(o => Math.abs(o - q) < .05)) cs.push(q); for (let q = 3; q < Lw; q += 3) if (!cs.some(o => Math.abs(o - q) < 1.2)) cs.push(q);
    s.st = cs.sort((a, b) => a - b).map(q => { const [x, z] = at(pts, c, q); let k = 1; while (k < c.length - 1 && c[k] < q - .01) k++; const h = width[k] / 2; return { x, z, y: y(q), l: h, r: h, cov: q >= cA - .01 && q < cB - .01 ? 1 : 0 }; });
    log(`foot tunnel: ${w.name}: floor ${floor.toFixed(2)}, ${Lw.toFixed(0)} m, covered ${(cB - cA).toFixed(0)} m`); build(w.name, [s], mid, Math.max(...xs) - Math.min(...xs) + 20, null);
  }
  return { cuts, UP };
}
