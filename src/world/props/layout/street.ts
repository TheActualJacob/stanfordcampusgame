import { CARS, Cls, FOOT, hash, hash2, rng, ROAD, seedAt, wrap, type At, type Chain, type Plan, type Put, type RoadEdge, type Sig } from './plan'; import { nameRect } from '../looks'; import { isMall } from '../../ground/gen/fixes';
const PI = Math.PI, R90 = PI / 2;
/** Everything that follows the street network. Runs once; each function yields often so loading stays smooth. */
export function* streets(P: Plan): Generator<void> {
  const { map } = P; P.build(); yield;
  yield* signals(P); yield* stops(P); yield* mappedPosts(P); yield* streetRows(P); yield* pathLamps(P); yield* works(P);
}
const LETTER = .15; // cap height of street-name lettering, metres
/** Two crossed name blades on top of a post. */
function blades(P: Plan, post: Put, names: { n: string; h: number }[], y: number) { names.slice(0, 2).forEach((q, i) => { const r = nameRect(q.n); if (!r) return; const campus = P.zone(post.x, post.z) === 'university'; P.add({ k: 'name_blade', x: post.x, z: post.z, h: q.h, on: post, at: [0, y + i * .235, 0, wrap(q.h + R90 - post.h)], sz: Math.max(.55, Math.min(1.35, r.aspect * LETTER * 1.25)), rect: r.r, tint: campus ? 0x6b1f1a : 0x1c5a3a, seed: post.seed }); }); }

// ───────────── signals ─────────────
interface Approach { node: number; e: RoadEdge; h: number; x: number; z: number; w: number; s: number }
function* signals(P: Plan): Generator<void> {
  const { map } = P, N = map.nodes, par = new Int32Array(N.length).map((_, i) => i), find = (i: number): number => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, drive = (e: RoadEdge) => !!((1 << e.cls) & CARS), big = (i: number) => N[i].control === 1 || P.degree(i) >= 3;
  for (const e of map.edges) if (drive(e) && e.a !== e.b && e.len <= 30 && big(e.a) && big(e.b)) { const s = +(N[e.a].control === 1) + +(N[e.b].control === 1); if (e.len <= (s === 2 ? 30 : s === 1 ? 26 : 7)) par[find(e.b)] = find(e.a); }
  const groups = new Map<number, number[]>(); for (const n of N) if (big(n.i)) { const r = find(n.i), g = groups.get(r); g ? g.push(n.i) : groups.set(r, [n.i]); } let done = 0;
  for (const g of groups.values()) {
    if (!g.some(i => N[i].control === 1)) continue; const set = new Set(g); let cx = 0, cz = 0, n = 0; const core = g.filter(i => P.degree(i) >= 3); for (const i of core.length ? core : g) { cx += N[i].x; cz += N[i].z; n++; } cx /= n; cz /= n;
    const ap: Approach[] = []; for (const i of g) for (const q of N[i].edges) { const e = map.edges[q]; if (!drive(e) || e.cls === Cls.ParkingAisle || (set.has(e.a) && set.has(e.b))) continue; const inward = e.b === i, dir = inward ? 1 : -1; const s = inward ? Math.max(0, e.len - Math.min(9, e.len * .4)) : Math.min(9, e.len * .4), a = map.along(e, s); ap.push({ node: i, e, h: inward ? a.heading : a.heading + PI, x: N[i].x, z: N[i].z, w: e.w, s: e.oneway && e.oneway !== dir ? 0 : 1 }); }
    if (ap.length < 2) continue; const crossW = (h: number) => { let w = 6; for (const q of ap) if (Math.abs(Math.sin(q.h - h)) > .6) w = Math.max(w, q.w); return w; }, seed = seedAt(cx, cz), posts: Put[] = [];
    // legs of one road that are drawn as two carriageways count as one crossing
    for (const a of ap) {
      if (!a.s) continue; const fx = Math.cos(a.h), fz = Math.sin(a.h), rx = -fz, rz = fx, cw = crossW(a.h); let far = -1e9, right = 0; for (const q of ap) { const f = (q.x - a.x) * fx + (q.z - a.z) * fz; far = Math.max(far, f); } const depth = Math.max(0, Math.min(38, far)) + cw / 2 + 1.6; right = a.w / 2 + 1; const lanes = Math.max(1, a.e.oneway ? a.e.lanes : Math.ceil(a.e.lanes / 2)), lw = Math.min(3.6, a.w / Math.max(1, a.e.oneway ? a.e.lanes : Math.max(2, a.e.lanes)));
      // mast on the far right corner; slide outwards until it stands clear of every carriageway
      let px = 0, pz = 0, ok = false; for (let o = 0; o < 9 && !ok; o += .7) for (const d of [0, 1.5, -1.5, 3]) { px = a.x + fx * (depth + d) + rx * (right + o); pz = a.z + fz * (depth + d) + rz * (right + o); if (!P.onRoad(px, pz, .75) && P.clear(px, pz, .5) && !map.buildingAt(px, pz)) { ok = true; right += o; break; } } const sig: Sig = { node: a.node, edge: a.e.i }; if (!ok) continue;
      const minor = a.e.cls >= Cls.Service || a.w < 6.5; if (minor) { const p = P.add({ k: 'signal_post', x: px, z: pz, h: a.h + PI, seed }); P.take(px, pz, .5); posts.push(p); P.add({ k: 'signal_head', x: px, z: pz, h: a.h + PI, on: p, at: [.02, 3.75, 0, 0], sig, seed }); continue; }
      const reach = right + (a.e.oneway ? a.w / 2 : 0) - .4 * lw, L = reach > 10.5 ? 12 : reach > 7.4 ? 9 : 6, mast = P.add({ k: 'signal_mast' + L, x: px, z: pz, h: a.h - R90, seed }); P.take(px, pz, .6); posts.push(mast); const armY = (d: number) => 5.77 + .4 * Math.sin(Math.min(1, d / L) * R90);
      for (let l = 0; l < Math.min(3, lanes); l++) { const d = right - (a.e.oneway ? a.w / 2 - (l + .5) * lw : (l + .5) * lw); if (d < 1 || d > L) continue; P.add({ k: 'signal_head', x: px, z: pz, h: a.h + PI, on: mast, at: [d, armY(d) - .18, .16, -R90], sig, seed }); }
      P.add({ k: 'signal_head', x: px, z: pz, h: a.h + PI, on: mast, at: [0, 3.5, .27, -R90], sig, seed });
      const cross = ap.find(q => Math.abs(Math.sin(q.h - a.h)) > .6 && q.e.name && q.e.name !== a.e.name)?.e.name; if (cross) { const r = nameRect(cross); if (r) { const w = Math.max(.9, Math.min(2.6, r.aspect * .3)), d = Math.min(L - w / 2 - .5, 1.6 + w / 2); P.add({ k: 'name_mast', x: px, z: pz, h: a.h + PI, on: mast, at: [d, armY(d) - .34, .06, -R90], sy: .7, sz: w, rect: r.r, tint: 0x1c5a3a, seed }); } }
    }
    // pedestrian signals: one post per corner, a head for each crossing that starts there
    const legs = ap.slice().sort((a, b) => wrap(a.h) - wrap(b.h)).filter((a, i, l) => !i || Math.abs(wrap(a.h - l[i - 1].h)) > .5); if (legs.length >= 3) for (let i = 0; i < legs.length; i++) {
      const A = legs[i], B = legs[(i + 1) % legs.length], turn = wrap(B.h - A.h); const gap = turn < 0 ? turn + 2 * PI : turn; if (gap > 2.5 || gap < .6) continue; // outward directions are h + PI; the corner lies between them
      const oa = A.h + PI, ob = B.h + PI, mid = oa + gap / 2, need = (w: number, ang: number) => (w / 2 + 1.7) / Math.max(.35, Math.abs(Math.sin(ang))); let d = Math.max(need(A.w, gap / 2), need(B.w, gap / 2)), x = 0, z = 0, ok = false; for (let q = 0; q < 14 && !ok; q++, d += .8) { x = cx + Math.cos(mid) * d; z = cz + Math.sin(mid) * d; ok = !P.onRoad(x, z, .7) && P.clear(x, z, 1) && !map.buildingAt(x, z); } if (!ok || d > 34) continue;
      const post = P.add({ k: 'signal_post', x, z, h: mid + PI, seed: seedAt(x, z) }); P.take(x, z, .4); for (const [leg, o] of [[A, oa], [B, ob]] as const) { // the crossing over a leg runs across it, away from this corner
        const across = (Math.sin(mid - o) > 0 ? -1 : 1) * R90 + o; P.add({ k: 'signal_ped', x, z, h: across, on: post, at: [Math.cos(across - post.h) * .2, 2.55 + (leg === B ? .52 : 0), Math.sin(across - post.h) * .2, wrap(across - post.h)], sig: { node: leg.node, edge: leg.e.i, ped: true }, seed }); }
      if (i === 0) { const q = { x: x + Math.cos(mid) * 2.6, z: z + Math.sin(mid) * 2.6 }; if (P.free(q.x, q.z, .8, { road: .4 })) { P.add({ k: 'signal_cabinet', x: q.x, z: q.z, h: mid + PI, seed }); P.take(q.x, q.z, .9); } }
    }
    if (++done % 12 === 0) yield;
  }
}

// ───────────── stop and yield signs ─────────────
function* stops(P: Plan): Generator<void> {
  const { map } = P, N = map.nodes, seen = new Set<string>(); let c = 0; const named = new Set<number>();
  const sign = (e: RoadEdge, end: number, k: 'sign_stop' | 'sign_yield', all: boolean) => { // traffic arriving at node `end` along e
    const id = e.i + ':' + end; if (seen.has(id) || e.cls === Cls.ParkingAisle || e.cls > Cls.Service) return; seen.add(id); if (e.oneway && (e.oneway === 1 ? e.b : e.a) !== end) return; let cross = 7; for (const q of N[end].edges) { const f = map.edges[q]; if (f !== e && (1 << f.cls) & CARS) cross = Math.max(cross, f.w); }
    for (let back = cross / 2 + 1.6; back < cross / 2 + 9; back += 1.3) { if (back > e.len * .8) return; const s = e.b === end ? e.len - back : back, a = map.along(e, s), h = e.b === end ? a.heading : a.heading + PI; for (const o of [.7, 1.2, 1.9]) { const x = a.x - Math.sin(h) * (e.w / 2 + o), z = a.z + Math.cos(h) * (e.w / 2 + o); if (!P.free(x, z, .12, { road: .3 })) continue; const p = P.add({ k: k === 'sign_stop' && all ? 'sign_stop4' : k, x, z, h: h + PI + (seedAt(x, z) - .5) * .12, seed: seedAt(x, z) }); P.take(x, z, .3);
      if (!named.has(end)) { const names: { n: string; h: number }[] = []; for (const q of N[end].edges) { const f = map.edges[q]; if (f.name && !names.some(v => v.n === f.name) && (1 << f.cls) & CARS) { const b = map.along(f, f.a === end ? Math.min(6, f.len / 2) : Math.max(f.len - 6, f.len / 2)); names.push({ n: f.name, h: b.heading }); } } if (names.length >= 2) { named.add(end); blades(P, p, names, 3.2); } } return; } }
  };
  for (const q of map.props) {
    if (q.kind !== 'stop_sign' && q.kind !== 'yield_sign') continue; const k = q.kind === 'stop_sign' ? 'sign_stop' as const : 'sign_yield' as const, h = map.nearestEdge(q.x, q.z, CARS, 4); if (!h) continue; const e = h.edge, da = h.s, db = e.len - h.s;
    if (Math.min(da, db) < .8 && P.degree(da < db ? e.a : e.b) >= 3) { const n = da < db ? e.a : e.b, legs = N[n].edges.map(i => map.edges[i]).filter(f => (1 << f.cls) & CARS && f.cls !== Cls.ParkingAisle); for (const f of legs) sign(f, n, k, legs.length > 3); }
    else { // a point on the way: it applies to traffic heading for the nearer junction
      let n = -1, d = 1e9; for (const [end, l] of [[e.a, da], [e.b, db]] as const) if (P.degree(end) >= 3 && l < d) { n = end; d = l; } if (n < 0) { n = da < db ? e.a : e.b; const o = N[n].edges.map(i => map.edges[i]).find(f => f !== e && (1 << f.cls) & CARS); if (!o) continue; const m = o.a === n ? o.b : o.a; if (P.degree(m) < 3 || o.len > 30) continue; sign(o, m, k, false); } else if (d < 45) { const legs = N[n].edges.map(i => map.edges[i]).filter(f => (1 << f.cls) & CARS && f.cls !== Cls.ParkingAisle).length, ctl = map.props; void ctl; sign(e, n, k, false); void legs; } }
    if (++c % 60 === 0) yield;
  }
  // corners without a stop sign still get their street names
  for (const n of N) { if (named.has(n.i) || P.degree(n.i) < 3 || n.control === 1) continue; const names: { n: string; h: number; w: number }[] = []; for (const q of n.edges) { const f = map.edges[q]; if (f.name && f.cls <= Cls.Service && !names.some(v => v.n === f.name)) names.push({ n: f.name, h: map.along(f, f.a === n.i ? Math.min(6, f.len / 2) : Math.max(f.len - 6, f.len / 2)).heading, w: f.w }); } if (names.length < 2) continue; const [a, b] = names, ang = wrap(b.h - a.h), mid = a.h + ang / 2, s = Math.max(.35, Math.abs(Math.sin(ang / 2))); for (let d = (Math.max(a.w, b.w) / 2 + .9) / s; d < 16; d += .8) { const x = n.x + Math.cos(mid) * d, z = n.z + Math.sin(mid) * d; if (!P.free(x, z, .1)) continue; blades(P, P.add({ k: 'name_post', x, z, h: a.h, seed: seedAt(x, z) }), names, 2.88); P.take(x, z, .25); break; } if (++c % 60 === 0) yield; }
}

// ───────────── posts that the map gives us ─────────────
function* mappedPosts(P: Plan): Generator<void> {
  const { map } = P; let c = 0; for (const q of map.props) if (q.kind === 'bicycle_parking') P.take(q.x, q.z, 1.5); for (const q of map.props) { if (q.kind !== 'lamp' && q.kind !== 'utility_pole' && q.kind !== 'hydrant' && q.kind !== 'blue_phone') continue; let { x, z } = q; const e = map.nearestEdge(x, z, ROAD, 9), a = e ? Math.atan2(e.z - z, e.x - x) : 0;
    if (e && e.dist < e.edge.w / 2 + .45) { const h = e.heading, side = (x - e.x) * -Math.sin(h) + (z - e.z) * Math.cos(h) >= 0 ? 1 : -1, o = (e.edge.w / 2 + .75) * side; x = e.x - Math.sin(h) * o; z = e.z + Math.cos(h) * o; } { const f = map.nearestEdge(x, z, FOOT, 4); if (f && f.dist < f.edge.w / 2 + .3 && f.edge.cls !== Cls.Crossing) { const h = f.heading, s = (x - f.x) * -Math.sin(h) + (z - f.z) * Math.cos(h) >= 0 ? 1 : -1; for (const k of [s, -s]) { const o = (f.edge.w / 2 + .45) * k, X = f.x - Math.sin(h) * o, Z = f.z + Math.cos(h) * o; if (map.onEdge(X, Z, ROAD, .5) || map.onEdge(X, Z, FOOT, .15) || map.buildingAt(X, Z)) continue; x = X; z = Z; break; } } } // mapped on the line of a walk: stand beside it
    if (!P.clear(x, z, .4) || map.buildingAt(x, z)) continue; const seed = seedAt(x, z), toRoad = e ? Math.atan2(e.z - z, e.x - x) : a;
    if (q.kind === 'lamp') { const big = e && e.dist < 6 && e.edge.cls <= Cls.Tertiary; lamp(P, big ? 'lamp_cobra' : P.zone(x, z) === 'university' && historic(x, z) ? 'lamp_post' : 'lamp_path', x, z, big ? toRoad : toRoad + R90); } else { P.add({ k: q.kind, x, z, h: q.kind === 'blue_phone' ? (map.nearestEdge(x, z, FOOT, 12) ? faceEdge(P, x, z) : toRoad) : toRoad, seed }); P.take(x, z, .5); } if (++c % 80 === 0) yield; }
}
/** The old core keeps lanterns; newer parts have flat modern heads. */
const historic = (x: number, z: number) => Math.hypot(x + 10, (z + 60) * .8) < 420;
/** The fountain plaza brings its own globe lamps. */
const lit = (x: number, z: number) => Math.hypot(x - 28, z - 282) < 42;
export const faceEdge = (P: Plan, x: number, z: number, mask: number = FOOT, r = 14) => { const e = P.map.nearestEdge(x, z, mask, r); return e && e.dist > .3 ? Math.atan2(e.z - z, e.x - x) : e ? e.heading + R90 : seedAt(x, z) * PI * 2; };
function lamp(P: Plan, k: string, x: number, z: number, h: number, extra: Partial<Put> = {}) { P.take(x, z, .4); P.lamps.push({ x, z, k, h }); return P.add({ k, x, z, h, seed: seedAt(x, z), ...extra }); }
const lampNear = (P: Plan, grid: Map<number, { x: number; z: number }[]>, x: number, z: number, r: number) => { const g = (a: number) => Math.floor(a / 32); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get((g(x) + i + 200) * 1000 + g(z) + j + 200) ?? []) if ((q.x - x) ** 2 + (q.z - z) ** 2 < r * r) return true; void P; return false; };

// ───────────── rows along streets ─────────────
/** Do houses stand right behind the sidewalk? A street of shops, not a business park with lawns. */
const lined = (map: Plan['map'], x: number, z: number, r = 11) => { for (const b of map.buildingGrid.query(x - r, z - r, x + r, z + r)) if (!b.part && Math.hypot(Math.max(b.bbox[0] - x, 0, x - b.bbox[2]), Math.max(b.bbox[1] - z, 0, z - b.bbox[3])) < r) return true; return false; };
const WALKS = (1 << Cls.Footway) | (1 << Cls.Cycleway) | (1 << Cls.Pedestrian) | (1 << Cls.Sidewalk) | (1 << Cls.Path);
/** In the way of people: near the middle of a walk. Along its edges is where posts belong. */
const midWalk = (map: Plan['map'], x: number, z: number) => { const f = map.nearestEdge(x, z, WALKS, 3); return !!f && f.dist < f.edge.w * .3 + .05; };
const downtown = (z: string) => z === 'retail' || z === 'commercial';
function* streetRows(P: Plan): Generator<void> {
  const { map } = P, grid = new Map<number, { x: number; z: number }[]>(), mark = (x: number, z: number) => { const k = (Math.floor(x / 32) + 200) * 1000 + Math.floor(z / 32) + 200, a = grid.get(k); a ? a.push({ x, z }) : grid.set(k, [{ x, z }]); }; for (const l of P.lamps) mark(l.x, l.z); for (const [i, b] of P.buckets.entries()) { for (const p of b) if (p.k.startsWith('signal_mast')) mark(p.x, p.z); if (i % 100 === 99) yield; }
  let c = 0; for (const C of [...P.chains].sort((a, b) => a.cls - b.cls || b.len - a.len)) {
    if (++c % 24 === 0) yield; if (C.len < 24) continue; const seed = hash(C.name ?? '') ^ hash2(C.pts[0], C.pts[1]), R = rng(seed), res = C.zone === 'residential' || C.zone === 'none', uni = C.zone === 'university' || C.zone === 'hospital', main = C.cls <= Cls.Secondary, bike = C.cls === Cls.Tertiary;
    /** Try a few nearby spots so a driveway or tree only shifts an item. */
    const row = (step: number, start: number, side: (i: number, a: At) => number, off: number, r: number, joint: number, put: (x: number, z: number, a: At, side: number, s: number) => void, road = .25) => { let i = 0; for (let s = start; s < C.len - 3; s += step, i++) for (const d of [0, 2.2, -2.2, 4.4, -4.4]) { if (P.joint(C, s + d) < joint) continue; const a = P.at(C, s + d); if (a.e.bridge || a.e.tunnel || a.e.low) continue; const sd = side(i, a), q = [off, .27 + r, off + .9, off + 1.7, off + 2.5].map(o => P.beside(a, sd, o)).find(q => P.free(q.x, q.z, r, { road }) && !midWalk(map, q.x, q.z)); if (!q) continue; put(q.x, q.z, a, sd, s + d); break; } };
    const toRoad = (a: At, s: number) => a.h - R90 * s, facing = (a: At, s: number) => (s > 0 ? a.h + PI : a.h);
    // lamps
    const lampRow = (k: string, step: number, off: number, both: boolean, arm: boolean, only = 0) => row(both ? step / 2 : step, step * (.25 + R() * .4), i => only || (i % 2 ? 1 : -1), off, .15, k === 'lamp_cobra' ? 7 : 5, (x, z, a, s) => { if (lampNear(P, grid, x, z, step * (both ? .36 : .5))) return; mark(x, z); lamp(P, k, x, z, arm ? toRoad(a, s) : a.h, k === 'lamp_town' ? { h: a.h } : {}); });
    const poled = C.cls === Cls.Residential && res && C.len > 90 && (seed % 10) < 7, poleSide = seed & 16 ? 1 : -1; if (C.cls <= Cls.Trunk) lampRow('lamp_cobra', 46, 1.2, true, true); else if (main) lampRow('lamp_cobra', 40, .75, P.at(C, C.len / 2).w > 11, true); else if (downtown(C.zone) && C.name && C.cls <= Cls.Service) lampRow('lamp_town', 30, .6, true, false); else if (bike) lampRow('lamp_cobra', 48, .75, false, true); else if (C.cls === Cls.Residential) uni ? lampRow('lamp_post', 38, .75, false, false) : lampRow('lamp_cobra', 46, .7, false, true, poled ? -poleSide : 0); else if (C.cls === Cls.Service && C.len > 60 && (uni || downtown(C.zone))) lampRow('lamp_path', 36, .8, false, false); else if (C.cls === Cls.ParkingAisle && C.len > 34) lampRow('lamp_cobra2', 44, 5.1, false, true);
    // overhead lines on one side of older residential streets
    if (poled) { const side = poleSide, poles: { p: Put; y: number }[] = []; row(39, 9 + R() * 8, () => side, 1.05, .2, 5, (x, z, a) => { const p = P.add({ k: poles.length % 3 === 1 ? 'utility_pole_t' : 'utility_pole', x, z, h: a.h + (side > 0 ? 0 : PI), seed: seedAt(x, z) }); P.take(x, z, .4); poles.push({ p, y: map.height(x, z) }); }, .4); for (let i = 1; i < poles.length; i++) line(P, poles[i - 1], poles[i]); for (const q of poles) drop(P, q); }
    if (isMall(C.name)) { mall(P, C, row); continue; }
    if (C.name && C.cls <= Cls.Residential) { const v = P.at(C, C.len / 2).e.speed || 11.2, mph = Math.max(15, Math.min(45, Math.round(v * 2.237 / 5) * 5)); row(main ? 330 : 420, 46, i => (i % 2 ? -1 : 1), .75, .12, 16, (x, z, a, s) => { P.add({ k: 'sign_rect', x, z, h: facing(a, s), print: 'speed' + mph, seed: seedAt(x, z) }); P.take(x, z, .3); });
      const kinds = downtown(C.zone) ? ['park2h', 'park2h', 'loading', 'nopark'] : uni ? ['permit', 'permit', 'nopark'] : main ? ['nopark'] : ['nopark', 'permit']; row(downtown(C.zone) ? 34 : uni ? 58 : main ? 90 : 140, 30, i => (i % 2 ? -1 : 1), .7, .12, 9, (x, z, a, s) => { P.add({ k: 'sign_tall', x, z, h: facing(a, s) + .35 * s, print: kinds[Math.floor(seedAt(x, z) * kinds.length)], seed: seedAt(x, z) }); P.take(x, z, .3); });
      if (!main) row(560, 120, i => (i % 2 ? 1 : -1), .75, .12, 14, (x, z, a, s) => { const n = seedAt(x, z); P.add(n < .4 && uni ? { k: 'sign_square', x, z, h: facing(a, s), print: 'bikeroute', seed: n } : { k: 'sign_diamond', x, z, h: facing(a, s), print: n < .5 ? 'bikex' : n < .8 ? 'hump' : 'pedx', seed: n }); P.take(x, z, .3); }); }
    if (P.at(C, C.len / 2).e.oneway && C.len > 40 && C.cls <= Cls.Service && C.name) row(90, 12, () => 1, .75, .12, 6, (x, z, a, s) => { const dir = a.e.oneway; void s; P.add({ k: 'sign_wide', x, z, h: a.h - R90, print: dir > 0 ? 'onewayR' : 'onewayL', seed: seedAt(x, z) }); });
    // the street's plumbing
    if (C.cls <= Cls.Service && C.cls >= Cls.Primary && C.name) { let i = 0; for (let s = 20 + R() * 30; s < C.len - 10; s += 62 + R() * 50, i++) { const a = P.at(C, s); if (a.e.bridge || a.e.low) continue; const o = a.w * (.22 * (i % 2 ? 1 : -1)); P.add({ k: 'manhole', x: a.x - Math.sin(a.h) * o, z: a.z + Math.cos(a.h) * o, h: R() * 6, dy: -.012, seed: R() }); } }
    if (C.cls === Cls.Residential && res) row(150, 60, i => (i % 2 ? 1 : -1), 3.2, .8, 14, (x, z, a, s) => { const n = seedAt(x, z); if (n < .5) { P.add({ k: n < .22 ? 'transformer_box' : 'telecom_box', x, z, h: toRoad(a, s), seed: n }); P.take(x, z, .9); } });
    // downtown pavements
    if (downtown(C.zone) && C.name && C.cls <= Cls.Residential && C.cls >= Cls.Secondary) {
      row(23, 8, i => (i % 2 ? 1 : -1), .75, .5, 8, (x, z, a, s) => { const n = seedAt(x, z), H = toRoad(a, s) + PI; P.take(x, z, 1.1); if (n < .28) P.add({ k: 'bench_metal', x, z, h: H, seed: n }); else if (n < .45) P.add({ k: 'waste_bin', x, z, h: H, seed: n }); else if (n < .62) for (let i = 0; i < 3 + (n * 99 | 0) % 3; i++) P.add({ k: 'news_rack', x: x + Math.cos(a.h) * (i - 1.5) * .5, z: z + Math.sin(a.h) * (i - 1.5) * .5, h: H, seed: seedAt(x, z, i + 1) }); else if (n < .84) rackRow(P, x, z, a.h, 2 + (n * 77 | 0) % 2, n, .7, undefined, 'bike_rack_ring'); else P.add({ k: 'planter_bowl', x, z, h: 0, seed: n }); });
      row(7.2, 9, () => (seed & 4 ? 1 : -1), .45, .1, 9, (x, z, a, s) => { if (seedAt(x, z) < .8 && lined(map, x, z)) P.add({ k: 'parking_meter', x, z, h: toRoad(a, s) + PI, seed: seedAt(x, z) }); });
    }
    // bin day on some residential streets
    if (C.cls === Cls.Residential && res && C.name && hash(C.name + 'bins') % 5 === 0) row(19, 12, i => (i % 2 ? 1 : -1), -.42, .1, 9, (x, z, a, s) => { const n = seedAt(x, z); if (n > .62) return; for (let i = 0; i < 2 + (n * 50 | 0) % 2; i++) { const j = (seedAt(x, z, i + 3) - .5) * .12; P.add({ k: 'bin_cart', x: x + Math.cos(a.h) * (i - .8) * .78 + j, z: z + Math.sin(a.h) * (i - .8) * .78 + j, h: toRoad(a, s) + j * 3, tint: [0x2b2d30, 0x1f4f87, 0x2f6b38][i], seed: seedAt(x, z, i) }); } }, -1.2);
  }
  void ROAD;
}
/** Bike racks in a row along heading h, with whatever is locked to them. */
/** A mall instead of a street: bollards where cars could come in (a gap in the middle for bikes), benches and bike racks along it. */
function mall(P: Plan, C: Chain, row: (step: number, start: number, side: (i: number, a: At) => number, off: number, r: number, joint: number, put: (x: number, z: number, a: At, side: number, s: number) => void) => void) {
  for (const s of [1.6, C.len - 1.6]) { const a = P.at(C, s), end = P.at(C, s < C.len / 2 ? 0 : C.len); if (C.len < 24 || a.e.low || ![...P.map.edgeGrid.query(end.x - 7, end.z - 7, end.x + 7, end.z + 7)].some(e => e.cls <= Cls.Residential && !isMall(e.name))) continue; const n = Math.max(1, Math.round((a.w / 2 - .9) / 1.5)); for (const k of [-1, 1]) for (let i = 0; i < n; i++) { const o = k * (.9 + i * (a.w / 2 - 1.2) / Math.max(1, n - 1)), x = a.x - Math.sin(a.h) * o, z = a.z + Math.cos(a.h) * o; if (!P.clear(x, z, .3)) continue; P.add({ k: 'bollard', x, z, h: a.h, seed: seedAt(x, z) }); P.take(x, z, .25); } }
  row(24, 9, i => (i % 2 ? 1 : -1), 1.1, .85, 5, (x, z, a, s) => { const n = seedAt(x, z), H = a.h + R90 * s + PI; P.take(x, z, 1.2); if (n < .45) P.add({ k: 'bench', x, z, h: H, seed: n }); else if (n < .9) rackRow(P, x, z, a.h, 3 + (n * 77 | 0) % 3, n, .75); else P.add({ k: 'waste_bin', x, z, h: H, seed: n }); });
}
export function rackRow(P: Plan, x: number, z: number, along: number, n: number, seed: number, full: number, out: (p: Put) => void = p => { P.add(p); }, rack = 'bike_rack') {
  const dx = Math.cos(along), dz = Math.sin(along); for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * .92, X = x + dx * o, Z = z + dz * o, s = seedAt(X, Z, i); out({ k: rack, x: X, z: Z, h: along + R90, seed }); for (const side of [-1, 1]) { const q = seedAt(X, Z, i * 2 + side + 5); if (q > full) continue; const kinds = ['bike_hybrid', 'bike_city', 'bike_road', 'bike_mtb', 'bike_hybrid', 'bike_city'], b = seedAt(X, Z, i * 3 + side + 11), slide = (b - .5) * .34; out({ k: kinds[Math.floor(b * 6)], x: X + dx * side * .19 + Math.cos(along + R90) * slide, z: Z + dz * side * .19 + Math.sin(along + R90) * slide, h: along + R90 + (s < .5 ? 0 : PI) + (q - .4) * .16, roll: side * (s < .5 ? 1 : -1) * -.1, seed: q * .9 + b * .1 }); } } }
const ARM: [number, number][] = [[-1.13, 10.72], [-.63, 10.72], [.63, 10.72], [1.13, 10.72], [-1.03, 9.72], [1.03, 9.72], [0, 7.1]];
const world = (p: Put, y: number, lz: number, ly: number): [number, number, number] => { const c = Math.cos(p.h), s = Math.sin(p.h); return [p.x + c * .14 - s * lz, y + ly, p.z + s * .14 + c * lz]; };
function line(P: Plan, a: { p: Put; y: number }, b: { p: Put; y: number }) { const d = Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z); if (d > 68) return; for (const [z, y] of ARM) P.span({ a: world(a.p, a.y, z, y), b: world(b.p, b.y, z, y), sag: d * d * (y < 8 ? .00055 : .00042), r: y < 8 ? .017 : .008 }); }
/** Service drops to the nearest houses. */
function drop(P: Plan, q: { p: Put; y: number }) { let n = 0; for (const b of P.map.buildingGrid.query(q.p.x - 26, q.p.z - 26, q.p.x + 26, q.p.z + 26)) { if (b.use !== 'house' && b.use !== 'apartments') continue; const r = b.rings[0]; let bx = 0, bz = 0, bd = 27; for (let i = 0; i < r.length; i += 2) { const d = Math.hypot(r[i] - q.p.x, r[i + 1] - q.p.z); if (d < bd) { bd = d; bx = r[i]; bz = r[i + 1]; } } if (bd > 26 || bd < 4) continue; P.span({ a: world(q.p, q.y, 0, 7.4), b: [bx, b.hi + Math.min(b.h * .75, 5.2), bz], sag: bd * .02, r: .011 }); if (++n >= 3) break; } }

// ───────────── path lamps ─────────────
function* pathLamps(P: Plan): Generator<void> {
  const grid = new Map<number, { x: number; z: number }[]>(), mark = (x: number, z: number) => { const k = (Math.floor(x / 32) + 200) * 1000 + Math.floor(z / 32) + 200, a = grid.get(k); a ? a.push({ x, z }) : grid.set(k, [{ x, z }]); }; for (const l of P.lamps) mark(l.x, l.z); let c = 0;
  for (const C of [...P.paths].sort((a, b) => b.len - a.len)) { if (++c % 40 === 0) yield; if (C.len < 26 || C.zone !== 'university') continue; const step = 27; let i = 0; for (let s = 7; s < C.len; s += step, i++) for (const d of [0, 2, -2, 4]) { const a = P.at(C, s + d); if (a.e.cls === Cls.Path || P.zone(a.x, a.z) !== 'university') break; const side = i % 2 ? 1 : -1, q = P.beside(a, side, .55); if (lampNear(P, grid, q.x, q.z, step * .72)) break; if (lit(q.x, q.z) || !P.free(q.x, q.z, .12, { path: 1 })) continue; mark(q.x, q.z); lamp(P, historic(q.x, q.z) ? 'lamp_post' : 'lamp_path', q.x, q.z, a.h); break; } }
}

// ───────────── road works ─────────────
/** A handful of kerbside work sites, on open ground beside the road so traffic is not blocked. */
function* works(P: Plan): Generator<void> {
  let n = 0; for (const C of P.chains) { if (n >= 26) return; if (!C.name || C.len < 160 || C.cls > Cls.Residential || hash(C.name + C.id) % 6) continue; for (let s = 40; s < C.len - 40; s += 17) { if (P.joint(C, s) < 26) continue; const a = P.at(C, s); if (a.e.bridge || a.e.low) continue; const side = hash(C.name) & 1 ? 1 : -1, q = P.beside(a, side, 4.4); let ok = true; for (const [u, v] of [[0, 0], [-5, -2], [5, -2], [-5, 2.4], [5, 2.4], [0, 2.4], [0, -2]]) if (!P.free(q.x + Math.cos(a.h) * u - Math.sin(a.h) * v * side, q.z + Math.sin(a.h) * u + Math.cos(a.h) * v * side, .5, { path: 1 })) { ok = false; break; } if (!ok) continue;
    const put = (k: string, u: number, v: number, h: number, o: Partial<Put> = {}) => { const x = q.x + Math.cos(a.h) * u - Math.sin(a.h) * v * side, z = q.z + Math.sin(a.h) * u + Math.cos(a.h) * v * side; P.add({ k, x, z, h: a.h + h, seed: seedAt(x, z), ...o }); P.take(x, z, .6); };
    for (const u of [-3.05, 0, 3.05]) { put('fence_temp', u, -1.9, 0); put('fence_temp', u, 2.3, 0); } for (const u of [-4.55, 4.55]) for (const v of [-.45]) put('fence_temp', u, v, R90); put('fence_temp', 4.9, 1.9, .5 * side); put('pallet', -2.6, .9, .1); put('pallet', -1.1, 1.1, -.07); put('portable_toilet', 3.3, 1.1, -R90 * side); put('drum', 1, .6, 0); put('drum', 1.8, .2, 0); if (C.cls <= Cls.Tertiary) for (const u of [-6.6, 6.6]) put('barrier_jersey', u, -1.9, R90); else { put('barrier', -5.9, -1.6, 0); put('barrier', 5.9, -1.6, 0); } for (let i = 0; i < 7; i++) put('cone', -8 + i * 2.6 + Math.sin(i * 7) * .3, -3.2, i, {}); put('sign_work', -13 * side, -3.1, side > 0 ? PI : 0, { print: 'roadwork' }); n++; break; } yield; }
}
