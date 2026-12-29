/**
 * Mesh toolkit for the vehicle build: read source GLBs as flat triangle parts, fit them to the physics rig, cut, simplify, bake occlusion, pack.
 * A part is { name, mat, pos, nrm, uv, idx, rgb, rough, metal, … } in vehicle space: metres, +X forward, +Y up, +Z right, ground at y = 0.
 */
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { metalRough } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import * as THREE from 'three';
export const RAW = 'tools/raw/vehicles';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS); await MeshoptSimplifier.ready; await MeshoptEncoder.ready; MeshoptSimplifier.useExperimentalFeatures = true;

/** Part defaults. coat = takes the vehicle's paint, 0..1. alpha < 1 with glass: true goes to the glass batch. */
const BASE = { rgb: [.5, .5, .5], rough: .6, metal: 0, coat: 0, det: 0, layer: null, rmTex: false, lamp: 0, side: 0, rigid: 0, glass: false, alpha: 1, group: 'body', keep: 2, cut: false };
export const part = (o) => ({ ...BASE, name: '', mat: '', ...o });

export async function load(id) {
  const d = await io.read(`${RAW}/${id}/model.glb`); if (d.getRoot().listExtensionsUsed().some(e => /SpecularGloss/.test(e.extensionName))) await d.transform(metalRough());
  const out = [], root = d.getRoot(), m3 = new THREE.Matrix3(), m4 = new THREE.Matrix4(), v = new THREE.Vector3();
  const walk = n => {
    const mesh = n.getMesh(); if (mesh) for (const p of mesh.listPrimitives()) {
      if (p.getMode() !== 4) continue; m4.fromArray(n.getWorldMatrix()); m3.getNormalMatrix(m4); const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), I = p.getIndices(), c = P.getCount(), pos = new Float32Array(c * 3), nrm = new Float32Array(c * 3), uv = new Float32Array(c * 2), e = [];
      for (let i = 0; i < c; i++) { v.fromArray(P.getElement(i, e)).applyMatrix4(m4).toArray(pos, i * 3); if (N) v.fromArray(N.getElement(i, e)).applyMatrix3(m3).normalize().toArray(nrm, i * 3); if (U) { U.getElement(i, e); uv[i * 2] = e[0]; uv[i * 2 + 1] = e[1]; } }
      const idx = I ? new Uint32Array(I.getArray()) : Uint32Array.from({ length: c }, (_, i) => i); if (m4.determinant() < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
      const M = p.getMaterial(), f = M?.getBaseColorFactor() ?? [.5, .5, .5, 1], t = M?.getBaseColorTexture(), rm = M?.getMetallicRoughnessTexture();
      const q = part({ name: n.getName() || mesh.getName(), mat: M?.getName() ?? '', pos, nrm, uv, idx, rgb: f.slice(0, 3), alpha: f[3], rough: M?.getRoughnessFactor() ?? .6, metal: M?.getMetallicFactor() ?? 0, tex: t ? { img: t.getImage(), key: `${id}:${root.listTextures().indexOf(t)}` } : null, rmtex: rm ? { img: rm.getImage(), key: `${id}:${root.listTextures().indexOf(rm)}` } : null, blend: M?.getAlphaMode() ?? 'OPAQUE', src: id });
      if (!N) normals(q); out.push(q);
    } n.listChildren().forEach(walk); };
  (root.getDefaultScene() || root.listScenes()[0]).listChildren().forEach(walk); return out;
}

export function box(ps) { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const p of [ps].flat()) for (let i = 0; i < p.idx.length; i++) for (let k = 0; k < 3; k++) { const x = p.pos[p.idx[i] * 3 + k]; if (x < a[k]) a[k] = x; if (x > b[k]) b[k] = x; } return { min: a, max: b, c: a.map((x, k) => (x + b[k]) / 2), s: a.map((x, k) => b[k] - x) }; }
export const tris = ps => [ps].flat().reduce((n, p) => n + p.idx.length / 3, 0);
export const map = (p, f) => { for (let i = 0; i < p.pos.length; i += 3) { const r = f(p.pos[i], p.pos[i + 1], p.pos[i + 2]); p.pos[i] = r[0]; p.pos[i + 1] = r[1]; p.pos[i + 2] = r[2]; } return p; };
export const clone = (p, o = {}) => ({ ...p, pos: p.pos.slice(), nrm: p.nrm.slice(), uv: p.uv.slice(), idx: p.idx.slice(), ...(p.vrgb ? { vrgb: p.vrgb.slice() } : {}), ...o });
/** Affine move with a matrix (normals included, winding fixed for mirrors). */
export function xf(p, m) { const n = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3(); for (let i = 0; i < p.pos.length; i += 3) { v.fromArray(p.pos, i).applyMatrix4(m).toArray(p.pos, i); v.fromArray(p.nrm, i).applyMatrix3(n).normalize().toArray(p.nrm, i); } if (m.determinant() < 0) flip(p, false); return p; }
export const flip = (p, n = true) => { for (let i = 0; i < p.idx.length; i += 3) { const t = p.idx[i]; p.idx[i] = p.idx[i + 1]; p.idx[i + 1] = t; } if (n) for (let i = 0; i < p.nrm.length; i++) p.nrm[i] *= -1; return p; };
export const move = (p, x, y, z) => xf(p, new THREE.Matrix4().makeTranslation(x, y, z));

/** Keep the triangles for which f(cx, cy, cz, nx, ny, nz, u, v) is true; returns [kept, rest]. */
export function split(p, f) { const a = [], b = [], { pos, uv, idx, nrm } = p; for (let t = 0; t < idx.length; t += 3) { const i = idx[t], j = idx[t + 1], k = idx[t + 2], s = o => (pos[i * 3 + o] + pos[j * 3 + o] + pos[k * 3 + o]) / 3, n = o => (nrm[i * 3 + o] + nrm[j * 3 + o] + nrm[k * 3 + o]) / 3; (f(s(0), s(1), s(2), n(0), n(1), n(2), (uv[i * 2] + uv[j * 2] + uv[k * 2]) / 3, (uv[i * 2 + 1] + uv[j * 2 + 1] + uv[k * 2 + 1]) / 3) ? a : b).push(i, j, k); } return [compact({ ...p, idx: new Uint32Array(a) }), compact({ ...p, idx: new Uint32Array(b) })]; }
/** Drop unused vertices. */
export function compact(p) { const m = new Map(), idx = new Uint32Array(p.idx.length); p.idx.forEach((v, i) => { let n = m.get(v); if (n === undefined) m.set(v, (n = m.size)); idx[i] = n; }); const pick = (a, s) => { const o = new Float32Array(m.size * s); for (const [v, n] of m) for (let k = 0; k < s; k++) o[n * s + k] = a[v * s + k]; return o; }; return { ...p, idx, pos: pick(p.pos, 3), nrm: pick(p.nrm, 3), uv: pick(p.uv, 2), ...(p.vrgb ? { vrgb: pick(p.vrgb, 3) } : {}), ...(p.vao ? { vao: pick(p.vao, 1) } : {}) }; }
/** Connected pieces by welded position, biggest first. */
export function islands(p, eps = 1e-4) {
  const n = p.pos.length / 3, par = Int32Array.from({ length: n }, (_, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; }, h = new Map();
  for (let i = 0; i < n; i++) { const k = `${Math.round(p.pos[i * 3] / eps)},${Math.round(p.pos[i * 3 + 1] / eps)},${Math.round(p.pos[i * 3 + 2] / eps)}`, o = h.get(k); if (o === undefined) h.set(k, i); else uni(o, i); }
  for (let i = 0; i < p.idx.length; i += 3) { uni(p.idx[i], p.idx[i + 1]); uni(p.idx[i], p.idx[i + 2]); } const g = new Map(); for (let i = 0; i < p.idx.length; i += 3) { const r = find(p.idx[i]); let a = g.get(r); if (!a) g.set(r, (a = [])); a.push(p.idx[i], p.idx[i + 1], p.idx[i + 2]); }
  return [...g.values()].sort((a, b) => b.length - a.length).map(a => compact({ ...p, idx: new Uint32Array(a) }));
}
/** Join parts of one look back together. */
export function join(ps, o = {}) { const n = ps.reduce((s, p) => s + p.pos.length / 3, 0), q = { ...ps[0], pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), uv: new Float32Array(n * 2), idx: new Uint32Array(ps.reduce((s, p) => s + p.idx.length, 0)), ...o }; let v = 0, i = 0; const col = ps.some(p => p.vrgb); if (col) q.vrgb = new Float32Array(n * 3); for (const p of ps) { q.pos.set(p.pos, v * 3); q.nrm.set(p.nrm, v * 3); q.uv.set(p.uv, v * 2); if (col) for (let k = 0; k < p.pos.length / 3; k++) q.vrgb.set(p.vrgb ? p.vrgb.subarray(k * 3, k * 3 + 3) : p.rgb, (v + k) * 3); for (const x of p.idx) q.idx[i++] = x + v; v += p.pos.length / 3; } return q; }

/** Area-weighted smooth normals with a crease angle. */
export function normals(p, crease = 40) {
  const { pos, idx } = p, T = idx.length / 3, fn = new Float32Array(T * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), cos = Math.cos(crease * Math.PI / 180), key = i => `${Math.round(pos[i * 3] * 2e4)},${Math.round(pos[i * 3 + 1] * 2e4)},${Math.round(pos[i * 3 + 2] * 2e4)}`, at = new Map();
  for (let t = 0; t < T; t++) { a.fromArray(pos, idx[t * 3] * 3); b.fromArray(pos, idx[t * 3 + 1] * 3).sub(a); c.fromArray(pos, idx[t * 3 + 2] * 3).sub(a); b.cross(c).toArray(fn, t * 3); for (let k = 0; k < 3; k++) { const h = key(idx[t * 3 + k]); let l = at.get(h); if (!l) at.set(h, (l = [])); l.push(t); } }
  const P = [], N = [], U = [], C = [], I = new Uint32Array(idx.length), seen = new Map(); for (let t = 0; t < T; t++) { a.fromArray(fn, t * 3).normalize(); for (let k = 0; k < 3; k++) { const i = idx[t * 3 + k], h = key(i); c.set(0, 0, 0); for (const o of at.get(h)) { b.fromArray(fn, o * 3); const l = b.length(); if (l > 0 && b.dot(a) / l > cos) c.add(b); } c.normalize(); const s = `${i}|${Math.round(c.x * 50)},${Math.round(c.y * 50)},${Math.round(c.z * 50)}`; let n = seen.get(s); if (n === undefined) { seen.set(s, (n = P.length / 3)); P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); N.push(c.x, c.y, c.z); U.push(p.uv[i * 2], p.uv[i * 2 + 1]); if (p.vrgb) C.push(p.vrgb[i * 3], p.vrgb[i * 3 + 1], p.vrgb[i * 3 + 2]); } I[t * 3 + k] = n; } }
  p.pos = new Float32Array(P); p.nrm = new Float32Array(N); p.uv = new Float32Array(U); if (p.vrgb) p.vrgb = new Float32Array(C); p.idx = I; return p;
}

/** three.js geometry → part. */
export function geo(g, o = {}) { g = g.index ? g : g; const n = g.attributes.position.count; return part({ pos: new Float32Array(g.attributes.position.array), nrm: new Float32Array(g.attributes.normal.array), uv: new Float32Array(g.attributes.uv?.array ?? n * 2), idx: g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i), ...o }); }

/** Weld equal vertices of one part (position, normal, uv). */
export function weld(p) { const m = new Map(), n = p.pos.length / 3, r = new Uint32Array(n); for (let i = 0; i < n; i++) { const k = [p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]].map(x => Math.round(x * 5e3)).join() + '|' + [p.nrm[i * 3], p.nrm[i * 3 + 1], p.nrm[i * 3 + 2]].map(x => Math.round(x * 40)).join() + '|' + Math.round(p.uv[i * 2] * 2048) + ',' + Math.round(p.uv[i * 2 + 1] * 2048) + (p.vrgb ? '|' + Math.round(p.vrgb[i * 3] * 200) + ',' + Math.round(p.vrgb[i * 3 + 1] * 200) + ',' + Math.round(p.vrgb[i * 3 + 2] * 200) : ''); let v = m.get(k); if (v === undefined) m.set(k, (v = i)); r[i] = v; } const idx = []; for (let i = 0; i < p.idx.length; i += 3) { const a = r[p.idx[i]], b = r[p.idx[i + 1]], c = r[p.idx[i + 2]]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); } return compact({ ...p, idx: new Uint32Array(idx) }); }

/** Reduce one index list over shared buffers. `nw` is how much shading matters compared with shape. */
export function simplify(pos, nrm, idx, target, { err = .02, nw = .35, flags = [], sloppy = 0, ao = null, aw = 0 } = {}) {
  if (ao && aw && idx.length / 3 > target) { const n = pos.length / 3, A = new Float32Array(n * 4); for (let i = 0; i < n; i++) { A[i * 4] = nrm[i * 3]; A[i * 4 + 1] = nrm[i * 3 + 1]; A[i * 4 + 2] = nrm[i * 3 + 2]; A[i * 4 + 3] = ao[i]; } const [r] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, A, 4, [nw, nw, nw, aw], null, Math.floor(target) * 3, err, ['ErrorAbsolute', ...flags]); return r; }
  if (idx.length / 3 <= target) return idx; const w = [nw, nw, nw]; let [r] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, nrm, 3, w, null, Math.floor(target) * 3, err, ['ErrorAbsolute', ...flags]);
  if (sloppy && r.length / 3 > target * sloppy) [r] = MeshoptSimplifier.simplifySloppy(r, pos, 3, null, Math.floor(target) * 3, 1); return r;
}
/** Reduce a part before it is used, keeping texture seams reasonable. */
export function reduce(p, target, err = .004, nw = .4, flags = []) { p = weld(p); if (tris(p) <= target) return p; const n = p.pos.length / 3, A = new Float32Array(n * 5); for (let i = 0; i < n; i++) { A.set(p.nrm.subarray(i * 3, i * 3 + 3), i * 5); A[i * 5 + 3] = p.uv[i * 2]; A[i * 5 + 4] = p.uv[i * 2 + 1]; } const u = p.tex || p.layer ? .5 : 0; const [r] = MeshoptSimplifier.simplifyWithAttributes(p.idx, p.pos, 3, A, 5, [nw, nw, nw, u, u], null, Math.floor(target) * 3, err, ['ErrorAbsolute', ...flags]); return compact({ ...p, idx: r }); }

/** Split long edges so occlusion and dents have vertices to live on; smooth areas are rounded slightly (Phong tessellation), creases stay put. */
export function refine(p, max = .17, round = .6) {
  let P = [...p.pos], N = [...p.nrm], U = [...p.uv], I = [...p.idx]; const C = p.vrgb ? [...p.vrgb] : null, key = i => `${Math.round(P[i * 3] * 5e3)},${Math.round(P[i * 3 + 1] * 5e3)},${Math.round(P[i * 3 + 2] * 5e3)}`;
  for (let pass = 0; pass < 5; pass++) {
    const at = new Map(), crease = new Set(); for (let i = 0; i < P.length / 3; i++) { const k = key(i), j = at.get(k); if (j === undefined) at.set(k, i); else if (N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2] < .995) crease.add(k); }
    const len = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]), memo = new Map(), edges = new Map(), out = []; for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = key(I[t + k]), b = key(I[t + (k + 1) % 3]), e = a < b ? a + '|' + b : b + '|' + a; edges.set(e, (edges.get(e) ?? 0) + 1); }
    const mid = (a, b) => { const m = a < b ? a * 4194304 + b : b * 4194304 + a; let v = memo.get(m); if (v !== undefined) return v; v = P.length / 3; const ka = key(a), kb = key(b), e = ka < kb ? ka + '|' + kb : kb + '|' + ka, q = [0, 1, 2].map(k => (P[a * 3 + k] + P[b * 3 + k]) / 2), n = [0, 1, 2].map(k => N[a * 3 + k] + N[b * 3 + k]), l = Math.hypot(...n) || 1; if (round && edges.get(e) === 2 && !crease.has(ka) && !crease.has(kb)) { const pr = i => { const d = (q[0] - P[i * 3]) * N[i * 3] + (q[1] - P[i * 3 + 1]) * N[i * 3 + 1] + (q[2] - P[i * 3 + 2]) * N[i * 3 + 2]; return [0, 1, 2].map(k => q[k] - d * N[i * 3 + k]); }, x = pr(a), y = pr(b); for (let k = 0; k < 3; k++) q[k] += ((x[k] + y[k]) / 2 - q[k]) * round; } P.push(...q); N.push(...n.map(x => x / l)); U.push((U[a * 2] + U[b * 2]) / 2, (U[a * 2 + 1] + U[b * 2 + 1]) / 2); if (C) for (let k = 0; k < 3; k++) C.push((C[a * 3 + k] + C[b * 3 + k]) / 2); memo.set(m, v); return v; };
    let any = false; for (let t = 0; t < I.length; t += 3) { const v = [I[t], I[t + 1], I[t + 2]], L = [len(v[0], v[1]), len(v[1], v[2]), len(v[2], v[0])], s = L.map(x => x > max), n = s.filter(Boolean).length; if (!n) { out.push(...v); continue; } any = true; const m = s.map((on, k) => on ? mid(v[k], v[(k + 1) % 3]) : -1); if (n === 3) out.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]); else if (n === 1) { const k = s.indexOf(true), a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3]; out.push(a, m[k], c, m[k], b, c); } else { const k = s.indexOf(false), a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], bc = m[(k + 1) % 3], ca = m[(k + 2) % 3]; out.push(c, ca, bc, a, b, bc, a, bc, ca); } } I = out; if (!any) break;
  }
  return { ...p, pos: new Float32Array(P), nrm: new Float32Array(N), uv: new Float32Array(U), ...(C ? { vrgb: new Float32Array(C) } : {}), idx: new Uint32Array(I) };
}

// ── ray casting for occlusion
export class Bvh {
  constructor(pos, idx) { const T = idx.length / 3; this.pos = pos; this.idx = idx; this.ord = Uint32Array.from({ length: T }, (_, i) => i); this.c = new Float32Array(T * 3); for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) this.c[t * 3 + k] = (pos[idx[t * 3] * 3 + k] + pos[idx[t * 3 + 1] * 3 + k] + pos[idx[t * 3 + 2] * 3 + k]) / 3; this.nodes = []; if (T) this.build(0, T); }
  build(a, b) { const n = this.nodes.length, B = new Float32Array([1e9, 1e9, 1e9, -1e9, -1e9, -1e9]), { pos, idx, ord, c } = this, node = { B, a, b, l: -1, r: -1 }; this.nodes.push(node); const m = [1e9, 1e9, 1e9], M = [-1e9, -1e9, -1e9]; for (let i = a; i < b; i++) for (let k = 0; k < 3; k++) { for (let j = 0; j < 3; j++) { const x = pos[idx[ord[i] * 3 + j] * 3 + k]; if (x < B[k]) B[k] = x; if (x > B[k + 3]) B[k + 3] = x; } const y = c[ord[i] * 3 + k]; if (y < m[k]) m[k] = y; if (y > M[k]) M[k] = y; }
    if (b - a <= 6) return n; const s = M.map((x, k) => x - m[k]), ax = s[0] > s[1] ? (s[0] > s[2] ? 0 : 2) : s[1] > s[2] ? 1 : 2; if (s[ax] < 1e-7) return n; const sub = ord.slice(a, b).sort((p, q) => c[p * 3 + ax] - c[q * 3 + ax]); ord.set(sub, a); const h = (a + b) >> 1; node.l = this.build(a, h); node.r = this.build(h, b); return n; }
  /** Distance to the nearest hit within max, or -1. */
  hit(ox, oy, oz, dx, dy, dz, max) {
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz, st = [0], { pos, idx, ord, nodes } = this; let best = max, got = false; if (!nodes.length) return -1;
    while (st.length) { const n = nodes[st.pop()], B = n.B; let t0 = (B[0] - ox) * ix, t1 = (B[3] - ox) * ix, lo = Math.min(t0, t1), hi = Math.max(t0, t1); t0 = (B[1] - oy) * iy; t1 = (B[4] - oy) * iy; lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1)); t0 = (B[2] - oz) * iz; t1 = (B[5] - oz) * iz; lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1)); if (hi < 0 || lo > hi || lo > best) continue; if (n.l >= 0) { st.push(n.l, n.r); continue; }
      for (let i = n.a; i < n.b; i++) { const a = idx[ord[i] * 3] * 3, b = idx[ord[i] * 3 + 1] * 3, c = idx[ord[i] * 3 + 2] * 3, e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2], e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2], px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue; const f = 1 / det, sx = ox - pos[a], sy = oy - pos[a + 1], sz = oz - pos[a + 2], u = f * (sx * px + sy * py + sz * pz); if (u < 0 || u > 1) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) continue; const t = f * (e2x * qx + e2y * qy + e2z * qz); if (t > 1e-4 && t < best) { best = t; got = true; } } }
    return got ? best : -1;
  }
}
const DIRS = (() => { const o = [], g = Math.PI * (3 - Math.sqrt(5)); for (let i = 0; i < 56; i++) { const y = (i + .5) / 56, r = Math.sqrt(1 - y * y); o.push([Math.cos(g * i) * r, Math.sin(g * i) * r, Math.sqrt(y) * .98 + .02]); } return o; })();
/** Sky visibility per vertex: rays over the normal's hemisphere, near hits darken more, the road counts as a dim surface. */
export function bakeAO(pos, nrm, bvh, { reach = 1.6, ground = .45, lift = .006 } = {}) {
  const n = pos.length / 3, out = new Float32Array(n), N = new THREE.Vector3(), T = new THREE.Vector3(), B = new THREE.Vector3(); for (let i = 0; i < n; i++) {
    N.fromArray(nrm, i * 3); if (N.lengthSq() < .1) { out[i] = 1; continue; } T.set(Math.abs(N.y) < .9 ? 0 : 1, Math.abs(N.y) < .9 ? 1 : 0, 0).cross(N).normalize(); B.crossVectors(N, T); const x = pos[i * 3] + N.x * lift, y = pos[i * 3 + 1] + N.y * lift, z = pos[i * 3 + 2] + N.z * lift; let s = 0, w = 0;
    for (const d of DIRS) { const dx = T.x * d[0] + B.x * d[1] + N.x * d[2], dy = T.y * d[0] + B.y * d[1] + N.y * d[2], dz = T.z * d[0] + B.z * d[1] + N.z * d[2], c = d[2]; w += c; const t = bvh.hit(x, y, z, dx || 1e-6, dy || 1e-6, dz || 1e-6, reach); if (t < 0) { s += c * (dy < -.05 && y > 0 && -y / dy < 1.2 ? ground + (1 - ground) * Math.min(1, -y / dy / 1.2) : 1); } else s += c * Math.pow(t / reach, 1.5) * .7; } out[i] = s / w; } return out;
}

// ── binary container: JSON header + meshopt blocks
/** Octahedral normal, two int16. */
export const oct = (x, y, z) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / s, v = y / s; if (z < 0) { const a = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1), b = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1); u = a; v = b; } return [Math.round(u * 32767), Math.round(v * 32767)]; };
export const STRIDE = 28;
/** Vertex: pos u16x3 + pad, oct normal s16x2, uv f16-ish s16x2 (÷4096), rgb(sqrt)+ao u8x4, rough metal coat det u8x4, layer lamp side flag u8x4. */
export function encode(mesh) {
  const n = mesh.pos.length / 3, b = Buffer.alloc(n * STRIDE), min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]; for (let i = 0; i < n * 3; i++) { min[i % 3] = Math.min(min[i % 3], mesh.pos[i]); max[i % 3] = Math.max(max[i % 3], mesh.pos[i]); } const k = Math.max(...max.map((x, i) => x - min[i])) / 65535 || 1, u8 = x => Math.max(0, Math.min(255, Math.round(x)));
  for (let i = 0; i < n; i++) { const o = i * STRIDE; for (let j = 0; j < 3; j++) b.writeUInt16LE(Math.round((mesh.pos[i * 3 + j] - min[j]) / k), o + j * 2); const [u, v] = oct(mesh.nrm[i * 3], mesh.nrm[i * 3 + 1], mesh.nrm[i * 3 + 2]); b.writeInt16LE(u, o + 8); b.writeInt16LE(v, o + 10); for (let j = 0; j < 2; j++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(mesh.uv[i * 2 + j] * 4096))), o + 12 + j * 2); for (let j = 0; j < 3; j++) b[o + 16 + j] = u8(Math.sqrt(Math.max(0, mesh.rgb[i * 3 + j])) * 255); b[o + 19] = u8(mesh.ao[i] * 255); for (let j = 0; j < 4; j++) { b[o + 20 + j] = mesh.mat[i * 4 + j]; b[o + 24 + j] = mesh.ids[i * 4 + j]; } }
  return { count: n, min, k, bytes: Buffer.from(MeshoptEncoder.encodeVertexBuffer(b, n, STRIDE)) };
}
export const encodeIndex = idx => { const pad = new Uint32Array(idx); return Buffer.from(MeshoptEncoder.encodeIndexBuffer(new Uint8Array(pad.buffer), pad.length, 4)); };
/** Better vertex order and smaller streams. Reorders buffers in place through the returned remap. */
export const reorder = idx => MeshoptEncoder.reorderMesh(new Uint32Array(idx), true, true);
export function writeBin(file, header, blocks) { const j = Buffer.from(JSON.stringify(header)), pad = (4 - (j.length % 4)) % 4, h = Buffer.alloc(8); h.write('FRV1', 0, 'latin1'); h.writeUInt32LE(j.length + pad, 4); fs.writeFileSync(file, Buffer.concat([h, j, Buffer.alloc(pad, 32), ...blocks])); }
