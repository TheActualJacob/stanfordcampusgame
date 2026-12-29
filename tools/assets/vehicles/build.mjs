#!/usr/bin/env node
/**
 * Builds public/assets/vehicles from the raw sources: node tools/assets/vehicles/build.mjs [ids…]   (needs fetch.mjs first)
 * Per vehicle: <id>.bin with one vertex pool and index lists for every group and level of detail. Shared: layers/*.webp + layers.json, CREDITS.json.
 */
import fs from 'node:fs'; import path from "node:path"; import sharp from 'sharp'; import { createServer } from 'vite';
import { Bvh, bakeAO, compact, box, encode, encodeIndex, islands, join, move, refine, reorder, simplify, split, tris, weld, writeBin, xf, clone, STRIDE } from './lib.mjs'; import { wheel } from './wheels.mjs'; import { VEHICLES, CREDITS } from './vehicles.mjs'; import { LAYER_ART } from './art.mjs'; import * as THREE from 'three';
const OUT = 'public/assets/vehicles', only = process.argv.slice(2).filter(a => !a.startsWith('-')); fs.mkdirSync(OUT + '/layers', { recursive: true });
const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } }), { SPECS, RIGS } = await vite.ssrLoadModule('/src/vehicles/specs.ts'); await vite.close();

export const LAMPS = { head: [1, 2], tail: [3, 4], rev: [5, 6], indF: [7, 8], indR: [9, 10], red: [11, 11], blue: [12, 12], stop: [13, 13], drl: [14, 14], dash: [15, 15] };
const SIDES = { front: 1, rear: 2, left: 3, right: 4, top: 5 };

// ── texture layers: colour + alpha at 1024² (lettering, plates, busy sheets; ids from 128) or 512² (trim, interiors), roughness and metal at 256²
const LFILE = OUT + '/layers.json', layers = fs.existsSync(LFILE) ? JSON.parse(fs.readFileSync(LFILE)) : { small: [], large: [] };
const slot = (name, big) => { const l = big ? layers.large : layers.small; let i = l.indexOf(name); if (i < 0) i = l.indexOf(null); if (i < 0) i = l.length; l[i] = name; return big ? i + 128 : i; };
const made = new Map();
async function texLayer(p) {
  const key = p.layer ?? p.tex.key.replace(':', '_'); if (made.has(key)) return made.get(key); const big = !!LAYER_ART[key] || !!p.big, i = slot(key, big), f = `${OUT}/layers/${key}`, S = big ? 1024 : 512; made.set(key, i);
  if (LAYER_ART[key]) { const a = await LAYER_ART[key](); await a.color.webp({ quality: 88, alphaQuality: 90 }).toFile(f + '.webp'); await sharp(a.rm).resize(256, 256).webp({ quality: 85 }).toFile(f + '_rm.webp'); return i; }
  let c = sharp(p.tex.img).resize(S, S, { fit: 'fill' }).ensureAlpha(); if (p.texFix) c = await p.texFix(c, S); await c.webp({ quality: 84, alphaQuality: 80 }).toFile(f + '.webp');
  const R = 256; let raw; if (p.rmtex) raw = await sharp(p.rmtex.img).removeAlpha().resize(R, R, { fit: 'fill' }).raw().toBuffer(); const o = Buffer.alloc(R * R * 3); for (let k = 0; k < R * R; k++) { o[k * 3] = raw ? raw[k * 3 + 1] : 150; o[k * 3 + 1] = raw ? raw[k * 3 + 2] : 0; o[k * 3 + 2] = 0; } await sharp(o, { raw: { width: R, height: R, channels: 3 } }).webp({ quality: 85 }).toFile(f + '_rm.webp'); return i;
}

// ── fitting to the rig
const ROT = { '+x': (x, y, z) => [x, y, z], '-x': (x, y, z) => [-x, y, -z], '+z': (x, y, z) => [z, y, -x], '-z': (x, y, z) => [-z, y, x] };
function rotate(ps, fwd) { for (const p of ps) for (const a of [p.pos, p.nrm]) for (let i = 0; i < a.length; i += 3) { const r = ROT[fwd](a[i], a[i + 1], a[i + 2]); a[i] = r[0]; a[i + 1] = r[1]; a[i + 2] = r[2]; } return ps; }
/**
 * Maps source axles to the rig's axles, then scales the overhangs, height and width towards the spec size.
 * o: { front, rear: [x, y] wheel centres in source units (after rotation), ground, roof, nose, tail, half: body half width, limit }
 */
function fitter(id, o) {
  const spec = SPECS.find(s => s.id === id), T = RIGS[id].tune, [L, H, W] = spec.size, s = (T.axle[0] - T.axle[1]) / (o.front - o.rear), sy = o.sy ?? (H - (o.extra ?? 0)) / (o.roof - o.ground), sz = o.sz ?? W / 2 / o.half, lim = o.limit ?? .16, kf = Math.max(1 - lim, Math.min(1 + lim, (L / 2 - T.axle[0]) / ((o.nose - o.front) * s))), kr = Math.max(1 - lim, Math.min(1 + lim, (L / 2 + T.axle[1]) / ((o.rear - o.tail) * s))), cz = o.cz ?? 0;
  console.log(`  ${id}: scale x ${s.toFixed(4)} y ${sy.toFixed(4)} z ${sz.toFixed(4)} | overhang f ×${kf.toFixed(3)} r ×${kr.toFixed(3)} | wheel r ${(o.r ? o.r * Math.sqrt(s * sy) : 0).toFixed(3)} vs ${T.radius}`);
  const X = x => x > o.front ? T.axle[0] + (x - o.front) * s * kf : x < o.rear ? T.axle[1] + (x - o.rear) * s * kr : T.axle[0] + (x - o.front) * s, dX = x => s * (x > o.front ? kf : x < o.rear ? kr : 1);
  return ps => { for (const p of ps) for (let i = 0; i < p.pos.length; i += 3) { const x = p.pos[i], n = new THREE.Vector3(p.nrm[i] / dX(x), p.nrm[i + 1] / sy, p.nrm[i + 2] / sz).normalize(); p.pos[i] = X(x); p.pos[i + 1] = (p.pos[i + 1] - o.ground) * sy; p.pos[i + 2] = (p.pos[i + 2] - cz) * sz; p.nrm[i] = n.x; p.nrm[i + 1] = n.y; p.nrm[i + 2] = n.z; } return ps; };
}

/** Lamp and glass side ids per triangle group. */
function tag(ps) {
  const out = []; for (const p of ps) {
    if (typeof p.lamp === 'string') { const [l, r] = LAMPS[p.lamp]; if (l === r) out.push({ ...p, lamp: l }); else { const [a, b] = split(p, (x, y, z) => z < 0); if (a.idx.length) out.push({ ...a, lamp: l }); if (b.idx.length) out.push({ ...b, lamp: r }); } }
    else if (p.glass && !p.side && !p.lamp) for (const q of islands(p, 2e-3)) { let nx = 0, ny = 0, nz = 0; for (let i = 0; i < q.nrm.length; i += 3) { nx += q.nrm[i]; ny += q.nrm[i + 1]; nz += Math.abs(q.nrm[i + 2]); } const c = box(q).c, side = p.group.startsWith('door') || (nz > Math.abs(nx) * 1.3 && Math.abs(c[2]) > .25) ? (c[2] < 0 ? SIDES.left : SIDES.right) : c[0] > 0 || nx > 0 ? SIDES.front : SIDES.rear; out.push({ ...q, side }); }
    else out.push(p.side && typeof p.side === 'string' ? { ...p, side: SIDES[p.side] } : p);
  } return out;
}

/** Vertex pool for a list of parts plus, per part, its own index list. */
async function pool(ps) {
  const n = ps.reduce((s, p) => s + p.pos.length / 3, 0), m = { pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), uv: new Float32Array(n * 2), rgb: new Float32Array(n * 3), ao: new Float32Array(n).fill(1), mat: new Uint8Array(n * 4), ids: new Uint8Array(n * 4) }; let v = 0; const lists = [], u8 = x => Math.max(0, Math.min(255, Math.round(x * 255)));
  for (const p of ps) { const c = p.pos.length / 3, lay = p.tex || p.layer ? await texLayer(p) : 255; m.pos.set(p.pos, v * 3); m.nrm.set(p.nrm, v * 3); m.uv.set(p.uv, v * 2); for (let i = 0; i < c; i++) { const o = v + i; for (let k = 0; k < 3; k++) m.rgb[o * 3 + k] = p.vrgb ? p.vrgb[i * 3 + k] : p.rgb[k]; if (p.glass) m.ao[o] = p.alpha; m.mat.set([u8(p.rough), u8(p.metal), u8(p.coat), p.det], o * 4); m.ids.set([lay, p.lamp || 0, p.side || 0, (p.rigid ? 1 : 0) | (p.rmtex && !p.noRm ? 2 : 0) | (p.cut ? 4 : 0) | (p.interior ? 8 : 0) | (p.paintTex ? 16 : 0) | (p.glass ? 32 : 0)], o * 4); } lists.push(p.idx.map(x => x + v)); v += c; }
  return { m, lists };
}
const cat = ls => { const o = new Uint32Array(ls.reduce((s, l) => s + l.length, 0)); let i = 0; for (const l of ls) { o.set(l, i); i += l.length; } return o; };

/** Report tyres that stand proud of the wing above them. */
function tyres(parts, wheels, at, T) {
  const q = parts.filter(o => o.coat > .5 && !o.glass), P = [], I = []; for (const o of q) { const b = P.length / 3; for (const x of o.pos) P.push(x); for (const i of o.idx) I.push(i + b); } const bvh = new Bvh(new Float32Array(P), new Uint32Array(I)), out = [];
  for (const i of [1, 3]) { if (!at?.[i]) continue; const w = wheels[at[i]].wheel, zs = Math.max(...w.map(p => box(p).max[2])) + T.track, x = T.axle[i >> 1]; let worst = 0; for (let a = 20; a <= 160; a += 5) for (const r of [.96, .88, .8]) { const X = x + Math.cos(a / 57.3) * T.radius * r, Y = T.radius + Math.sin(a / 57.3) * T.radius * r, t = bvh.hit(X, Y, 4, 1e-7, 1e-7, -1, 4 - T.track + T.tyre); if (t > 0 && zs - (4 - t) < .06) worst = Math.max(worst, zs - (4 - t)); } out.push(worst.toFixed(3)); }
  console.log(`   tyres proud of the wings by ${out.join(' / ')} m`);
}
/** Number plates sit on whatever is behind them: move to the surface and take its rake. */
function mount(p, parts) {
  const q = parts.filter(o => o.layer !== 'plates' && !o.glass && !o.interior), P = [], I = []; for (const o of q) { const b = P.length / 3; for (const x of o.pos) P.push(x); for (const i of o.idx) I.push(i + b); } const bvh = new Bvh(new Float32Array(P), new Uint32Array(I)), b = box(p), [cx, cy, cz] = b.c, f = Math.sign(cx), H = Math.max(.03, b.s[1] * .42), W = b.s[2] * .42;
  const at = y => { let m = -1e9; for (const z of [-W, 0, W]) { const t = bvh.hit(f * 7, cy + y, cz + z, -f, 1e-7, 1e-7, 7); if (t > 0) m = Math.max(m, 7 - t); } return m; }, lo = at(-H), mid = at(0), hi = at(H); if (Math.min(lo, mid, hi) < Math.abs(cx) - .4) return p;
  let k = (hi - lo) / (2 * H); if (Math.abs(k) > .45) k = 0; let x0 = Math.max(mid, lo + k * H, hi - k * H); for (let i = -3; i <= 3; i++) { const y = i / 3 * H * 1.12, x = at(y); if (x > 0 && x < x0 + .12) x0 = Math.max(x0, x - k * y); } x0 += .007; const tx = f * x0 - cx, a = Math.atan(k), c = Math.cos(a), n = p.pos.length / 3; console.log(`   plate ${f > 0 ? 'front' : 'rear'} ${cx.toFixed(3)} → ${(f * x0).toFixed(3)}, rake ${(a * 57.3).toFixed(0)}`);
  const pos = p.pos.slice(), nrm = p.nrm.slice(); for (let i = 0; i < n; i++) { const dy = pos[i * 3 + 1] - cy; pos[i * 3] = f * x0 + f * k * dy * c; pos[i * 3 + 1] = cy + dy * c; nrm[i * 3] = f * c; nrm[i * 3 + 1] = -Math.sin(a); nrm[i * 3 + 2] = 0; } void tx; return { ...p, pos, nrm };
}
/** Copy the vertices of an index list to another place (optionally turned to the other side of the car); returns the new list. */
function place(m, idx, x, y, z, turn, R = 0) {
  const map = new Map(), n = m.ao.length, out = idx.map(i => { let k = map.get(i); if (k === undefined) map.set(i, (k = n + map.size)); return k; }), from = [...map.keys()], s = turn ? -1 : 1;
  for (const [key, w] of [['pos', 3], ['nrm', 3], ['uv', 2], ['rgb', 3], ['ao', 1], ['mat', 4], ['ids', 4]]) { const a = m[key], b = new a.constructor(a.length + from.length * w); b.set(a); from.forEach((i, k) => { for (let j = 0; j < w; j++) b[(n + k) * w + j] = a[i * w + j]; }); m[key] = b; }
  if (R) { let r = 0; for (let k = n; k < n + from.length; k++) r = Math.max(r, -m.pos[k * 3 + 1]); if (r > R * .6 && r < R) for (let k = n; k < n + from.length; k++) { m.pos[k * 3] *= R / r; m.pos[k * 3 + 1] *= R / r; } }
  for (let k = n; k < n + from.length; k++) { m.pos[k * 3] = m.pos[k * 3] * s + x; m.pos[k * 3 + 1] += y; m.pos[k * 3 + 2] = m.pos[k * 3 + 2] * s + z; m.nrm[k * 3] *= s; m.nrm[k * 3 + 2] *= s; } return out;
}

async function buildOne(id) {
  console.log(id); const spec = SPECS.find(s => s.id === id), T = RIGS[id].tune, kit = { spec, T, rotate, fitter: o => fitter(id, o) }, V = await VEHICLES[id](kit), B = V.budget ?? [15000, 4600, 1000];
  // body space parts → groups; wheels sit at their own origin
  let parts = tag(V.parts.filter(p => p.idx.length)).map(p => { p = weld(p); return p.coat && !p.noRefine ? refine(p, V.edge ?? .17, p.round ?? .55) : p; });
  if (T.kind === 'car') parts = parts.map(p => (p.layer === 'plates' && !p.glass ? mount(p, parts) : p));
  const wheels = {}; for (const [k, w] of Object.entries(V.wheels ?? {})) wheels[k] = { wheel: w.wheel.map(p => ({ ...weld(p), rigid: 1, group: k })), caliper: w.caliper && [{ ...weld(w.caliper), rigid: 1, group: k + 'Cal' }] };
  if (T.kind === 'car') tyres(parts, wheels, V.wheelAt, T);
  const all = [...parts, ...Object.values(wheels).flatMap(w => [...w.wheel, ...(w.caliper ?? [])])], { m, lists } = await pool(all), of = p => lists[all.indexOf(p)];
  // occlusion: closed body with wheels in place
  const occ = parts.filter(p => !p.glass && !p.noOcc), oPos = [], oIdx = []; for (const p of occ) { const b = oPos.length / 3; for (const x of p.pos) oPos.push(x); for (const i of p.idx) oIdx.push(i + b); } for (const [i, k] of (V.wheelAt ?? []).entries()) { if (!k) continue; const x = T.axle[T.kind === 'car' ? i >> 1 : i], z = T.kind === 'car' ? (i & 1 ? T.track : -T.track) : 0, g = new THREE.CylinderGeometry(T.radius * .97, T.radius * .97, T.tyre * .9, 20).rotateX(Math.PI / 2).translate(x, T.radius, z), b = oPos.length / 3; for (const q of g.attributes.position.array) oPos.push(q); for (const q of g.index.array) oIdx.push(q + b); }
  const bvh = new Bvh(new Float32Array(oPos), new Uint32Array(oIdx)); let v = 0; for (const p of all) { const c = p.pos.length / 3; if (!p.glass) { const w = p.group.startsWith('wheel'), a = w ? bakeAO(p.pos, p.nrm, wheelBvh(all, p.group), { reach: T.radius * .9, ground: 1 }) : bakeAO(p.pos, p.nrm, bvh, { reach: V.reach ?? 1.4 }); if (p.coat > .5 || p.big) for (let i = 0; i < a.length; i++) a[i] = .28 + .72 * a[i]; m.ao.set(a, v); } v += c; }
  // where the lamps are, for halos and beams
  const lamps = {}; for (const p of parts) if (p.lamp && p.lamp < 14) { const b = box(p), l = (lamps[p.lamp] ??= { n: 0, c: [0, 0, 0], d: [0, 0, 0], s: 0 }), k = tris(p); l.n += k; for (let j = 0; j < 3; j++) l.c[j] += b.c[j] * k; for (let i = 0; i < p.nrm.length; i++) l.d[i % 3] += p.nrm[i] * (p.glass ? 1 : .2); l.s = Math.max(l.s, Math.min(b.s[1], .3)); }
  const lampAt = Object.fromEntries(Object.entries(lamps).map(([k, l]) => [k, [...l.c.map(x => +(x / l.n).toFixed(3)), Math.sign(l.c[0]) || 1, +l.s.toFixed(3)]]));
  // levels
  const near = {}, group = g => parts.filter(p => p.group === g), names = [...new Set(parts.map(p => p.group))], opaque = parts.filter(p => !p.glass), glass = parts.filter(p => p.glass), budget = B[0], total = tris(opaque), k = Math.min(1, budget / total);
  for (const g of names) { const o = group(g).filter(p => !p.glass), q = group(g).filter(p => p.glass); if (o.length) near[g] = simplify(m.pos, m.nrm, cat(o.map(of)), tris(o) * k, { err: V.nearErr ?? .006, flags: V.flags ?? [], ao: m.ao, aw: V.aw ?? .02 }); if (q.length) near[g + ':glass'] = cat(q.map(of)); }
  const mids = opaque.filter(p => p.keep >= 1), fars = opaque.filter(p => p.keep >= 2), mid = simplify(m.pos, m.nrm, cat(mids.map(of)), B[1], { err: .03, nw: .12, flags: ['Prune'], ao: m.ao, aw: .05 }), far = simplify(m.pos, m.nrm, cat(fars.map(of)), B[2], { err: .14, nw: .04, flags: ['Prune', 'Permissive'], sloppy: 1.6 });
  const gl = glass.filter(p => p.keep >= 1), glMid = gl.length ? simplify(m.pos, m.nrm, cat(gl.map(of)), 260, { err: .02, nw: .1 }) : new Uint32Array(), glF = glass.filter(p => p.keep >= 2 && !p.lamp), glFar = glF.length ? simplify(m.pos, m.nrm, cat(glF.map(of)), V.farGlass ?? 90, { err: .06, nw: .05, flags: ['Permissive'] }) : new Uint32Array();
  const lod = { near, mid: { body: mid, 'body:glass': glMid }, far: { body: far, 'body:glass': glFar } };
  for (const [key, w] of Object.entries(wheels)) { const src = cat(w.wheel.map(of)), dyn = V.wheelBudget ?? [2500, 260, 44]; near[key] = simplify(m.pos, m.nrm, src, dyn[0], { err: .003 }); if (w.caliper) near[key + 'Cal'] = cat(w.caliper.map(of)); lod.mid[key] = simplify(m.pos, m.nrm, src, dyn[1], { err: .05, nw: .08, flags: ['Prune', 'Permissive'], sloppy: 1.5 }); lod.far[key] = simplify(m.pos, m.nrm, src, dyn[2], { err: .2, nw: .02, flags: ['Prune', 'Permissive'], sloppy: 1.6 }); }
  // wheels at rest, baked into body space right behind the body, so that a standing or distant vehicle is one run of the index buffer
  if ((V.wheelAt ?? []).some(Boolean)) for (const l of ['mid', 'far']) { const rims = []; V.wheelAt.forEach((w, i) => { if (!w) return; const car = T.kind === 'car', x = T.axle[car ? i >> 1 : i], z = car ? (i & 1 ? T.track : -T.track) : 0; rims.push(place(m, lod[l][w], x, T.radius, z, car && !(i & 1), T.radius)); }); const { body, 'body:glass': g, ...rest } = lod[l]; lod[l] = { body, rims: cat(rims), 'body:glass': g, ...(l === 'mid' ? rest : {}) }; }
  // drop unused vertices, order for the cache, write
  const flat = [], dir = {}; for (const [l, gs] of Object.entries(lod)) { dir[l] = {}; for (const [g, idx] of Object.entries(gs)) if (idx.length) { dir[l][g] = flat.length; flat.push(idx); } }
  const used = cat(flat), [remap, count] = reorder(used), R = (a, s, C) => { const o = new C(count * s); for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) for (let j = 0; j < s; j++) o[remap[i] * s + j] = a[i * s + j]; return o; }, M = { pos: R(m.pos, 3, Float32Array), nrm: R(m.nrm, 3, Float32Array), uv: R(m.uv, 2, Float32Array), rgb: R(m.rgb, 3, Float32Array), ao: R(m.ao, 1, Float32Array), mat: R(m.mat, 4, Uint8Array), ids: R(m.ids, 4, Uint8Array) }, E = encode(M);
  const blocks = [E.bytes], idx = flat.map(l => { const r = l.map(i => remap[i]), b = encodeIndex(r); blocks.push(b); return [r.length, b.length]; });
  writeBin(`${OUT}/${id}.bin`, { id, count, stride: STRIDE, vbytes: E.bytes.length, min: E.min, k: E.k, idx, lod: dir, wheelAt: V.wheelAt ?? [], doors: V.doors ?? [], flaps: V.flaps ?? [], steer: V.steer ?? null, lamps: { ...lampAt, ...(V.lamps ?? {}) }, extra: V.extra ?? null }, blocks);
  const T3 = o => Object.entries(o).reduce((s, [g, l]) => s + l.length / 3 * (g.startsWith('wheel') ? (o.rims ? 0 : (V.wheelAt ?? []).filter(w => w === g.replace(/Cal$/, '')).length) : 1), 0); console.log(`  source ${total} → near ${T3(near) | 0}, mid ${T3(lod.mid) | 0}, far ${T3(lod.far) | 0} triangles, ${count} vertices, ${(fs.statSync(`${OUT}/${id}.bin`).size / 1024) | 0} KB, groups ${Object.keys(near).join(' ')}`);
}
const wb = new Map(); function wheelBvh(all, g) { let b = wb.get(all); if (!b) wb.set(all, (b = {})); if (!b[g]) { const key = g.replace(/Cal$/, ''), ps = all.filter(p => p.group === key || p.group === key + 'Cal'), P = [], I = []; for (const p of ps) { const o = P.length / 3; for (const x of p.pos) P.push(x); for (const i of p.idx) I.push(i + o); } b[g] = new Bvh(new Float32Array(P), new Uint32Array(I)); } return b[g]; }

for (const id of only.length ? only : Object.keys(VEHICLES)) { const t = Date.now(); await buildOne(id); console.log(`  ${((Date.now() - t) / 1000).toFixed(1)} s`); }
for (const k of ['plates', 'decals']) await texLayer({ layer: k }); // always present
if (!only.length) { const live = new Set(made.keys()); for (const k of ['small', 'large']) { layers[k] = layers[k].map(n => (live.has(n) ? n : null)); while (layers[k].length && layers[k].at(-1) === null) layers[k].pop(); } for (const f of fs.readdirSync(OUT + '/layers')) if (!live.has(f.replace(/(_rm)?\.webp$/, ''))) fs.rmSync(`${OUT}/layers/${f}`); }
fs.writeFileSync(LFILE, JSON.stringify(layers)); fs.writeFileSync(OUT + '/CREDITS.json', JSON.stringify(CREDITS(), null, 1));
const size = d => fs.readdirSync(d, { withFileTypes: true }).reduce((s, f) => s + (f.isDirectory() ? size(path.join(d, f.name)) : fs.statSync(path.join(d, f.name)).size), 0); console.log('total', (size(OUT) / 1e6).toFixed(2), 'MB,', layers.small.length, '+', layers.large.length, 'layers'); process.exit(0);
