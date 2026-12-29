#!/usr/bin/env node
/**
 * Bakes each person: <id>.bin (one vertex buffer, index lists for two levels of detail, meshopt), <id>_c.webp colour atlas (body left, head right),
 * <id>_n.webp normal xy + roughness, <id>_m.webp masks (R top, G bottom, B skin), <id>_h.webp hair cards and small parts with alpha.
 * Also crowd.bin / crowd.webp: the far level of everybody. Usage: people.mjs [id...]
 */
import fs from 'node:fs'; import * as THREE from 'three'; import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'; import sharp from 'sharp';
import { OUT, RAW, PEOPLE, LOOK } from './config.mjs'; import { readAvatar } from './avatar.mjs'; import { BONES } from './skeleton.mjs'; import * as T from './texture.mjs';
await MeshoptEncoder.ready; await MeshoptSimplifier.ready; const TMP = `${RAW}build/`; fs.mkdirSync(TMP, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2).filter(a => !a.startsWith('-')), ids = Object.keys(PEOPLE), AREA = b => { const n = BONES[b][0]; return n === 'eyeL' || n === 'eyeR' ? 'eye' : /^[timrp]\d[LR]$|^hand/.test(n) ? 'hand' : /^fore/.test(n) ? 'fore' : /^arm/.test(n) ? 'arm' : /^thigh/.test(n) ? 'thigh' : /^calf/.test(n) ? 'calf' : /^(foot|toe)/.test(n) ? 'foot' : /^(neck|head|clav)/.test(n) || b >= 52 ? 'neck' : 'torso'; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

async function person(id) {
  const L = LOOK[id], a = readAvatar(id, L.drop), V = a.verts, tex = (k, w, h, c) => { const f = a.files.find(x => x.endsWith(`_${k}.tga`)) ?? a.files.find(x => new RegExp(`_${k}_a\\.tga$`).test(x)); return f ? T.load(a.dir + f, w, h, c) : null; };
  // ── textures: colour 2048x1024, normals 1024x512, masks 512x256
  const S = 1024, uv = i => V[i].uv.map(x => clamp(x, 0, 1)), cover = [0, 1].map(k => { const m = new Uint8Array(S * S); T.raster(a.tris[k], uv, S, S, (x, y) => { m[y * S + x] = 1; }); return m; });
  const col = [await tex('body_color', S, S), await tex('head_color', S, S)], spec = [await tex('body_specular', 512, 512), await tex('head_specular', 512, 512)], nor = [await tex('body_normal', 512, 512), await tex('head_normal', 512, 512)];
  for (const [x0, y0, x1, y1, r] of L.erase ?? []) { const keep = new Uint8Array(S * S).fill(1), hit = (x, y) => col[0].d[(y * S + x) * 3] > r; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => hit(x + a, y + b))) keep[y * S + x] = 0; T.dilate(col[0], keep, 40); }
  const mask = await masks(id, a, L, col); for (const k of [0, 1]) T.dilate(col[k], cover[k]);
  const C = T.image(2048, 1024, 3); T.paste(C, col[0], 0, 0); T.paste(C, col[1], 1024, 0); await T.toSharp(C).webp({ quality: 90, smartSubsample: true, effort: 6 }).toFile(`${OUT}${id}_c.webp`);
  const N = T.image(1024, 512, 3); for (const k of [0, 1]) { const o = T.image(512, 512, 3), cv = new Uint8Array(512 * 512); for (let i = 0; i < cv.length; i++) { cv[i] = cover[k][((i / 512 | 0) * 2) * S + (i % 512) * 2]; const s = T.LIN[spec[k].d[i * 3 + 1]] ** .5; o.d[i * 3] = nor[k].d[i * 3]; o.d[i * 3 + 1] = nor[k].d[i * 3 + 1]; o.d[i * 3 + 2] = 255 * clamp(k ? .72 - s * .75 : .93 - s * 1.15, .22, .95); } T.dilate(o, cv, 12); T.paste(N, o, k * 512, 0); } await T.toSharp(N).webp({ quality: 88, smartSubsample: true, effort: 6 }).toFile(`${OUT}${id}_n.webp`);
  await T.toSharp(mask.img).webp({ quality: 80, effort: 6 }).toFile(`${OUT}${id}_m.webp`);
  // hair cards left half, hard parts right half; both keep alpha
  const wide = a.extra.length ? 1024 : 512, H = T.image(wide, 512, 4), extraAt = {}; const hair = a.files.find(f => /^[fm]\d+[a-z]?_opacity_color\.tga$/.test(f)), hasHair = a.tris[2].length > 0; if (hasHair) { const h = await T.load(a.dir + hair, 512, 512, 4); bleed(h); T.paste(H, h, 0, 0); }
  for (const [i, e] of a.extra.entries()) { const n = a.extra.length, w = 512, h = n > 1 ? 256 : 512, f = a.files.find(x => x.endsWith(`_${e}_color.tga`)) ?? a.files.find(x => x.endsWith(`_${e}_opacity_color.tga`)), im = await T.load(a.dir + f, w, h, 4); if (!/opacity/.test(f)) for (let j = 3; j < im.d.length; j += 4) im.d[j] = 255; else bleed(im); T.paste(H, im, 512, i * 256); extraAt[e] = [.5, i * 256 / 512, .5, h / 512]; }
  if (hasHair || a.extra.length) await T.toSharp(H).webp({ quality: 80, alphaQuality: 90, smartSubsample: true, effort: 6 }).toFile(`${OUT}${id}_h.webp`);
  // ── final UVs
  for (const v of V) { if (v.k === 0) v.u = [v.uv[0] * .5, v.uv[1]]; else if (v.k === 1) v.u = [.5 + v.uv[0] * .5, v.uv[1]]; else if (v.k === 2) v.u = [v.uv[0] * 512 / wide, v.uv[1]]; else { const e = extraAt[v.name]; v.u = [e[0] + v.uv[0] * e[2], e[1] + v.uv[1] * e[3]]; } }
  return { id, a, mask, C, H, wide, hasCards: hasHair || a.extra.length > 0 };
}
/** Hair colour under transparent texels, so filtered edges do not go black. */
function bleed(im) { const n = im.w * im.h, c = new Uint8Array(n), rgb = { w: im.w, h: im.h, c: 3, d: new Uint8Array(n * 3) }; for (let i = 0; i < n; i++) { c[i] = +(im.d[i * 4 + 3] > 100); for (let k = 0; k < 3; k++) rgb.d[i * 3 + k] = im.d[i * 4 + k]; } T.dilate(rgb, c, 40); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) im.d[i * 4 + k] = rgb.d[i * 3 + k]; }

/** Decide per texel: top, bottom, skin or none of them. Geometry says where on the body a texel is, colour decides the close calls. */
async function masks(id, a, L, col) {
  const S = 512, V = a.verts, img = T.image(1024, 512, 3), skinOk = new Set(L.skin.split(' ')), res = {};
  const field = [0, 1].map(k => { const y = new Float32Array(S * S).fill(-1), area = new Array(S * S), z = new Float32Array(S * S), xx = new Float32Array(S * S); T.raster(a.tris[k], i => V[i].uv, S, S, (x, yy, A, B, C, t) => { const v = [a.tris[k][t], a.tris[k][t + 1], a.tris[k][t + 2]].map(i => V[i]), i = yy * S + x; y[i] = v[0].p.y * A + v[1].p.y * B + v[2].p.y * C; xx[i] = v[0].p.x * A + v[1].p.x * B + v[2].p.x * C; z[i] = Math.abs(v[0].p.z * A + v[1].p.z * B + v[2].p.z * C); const w = {}; [A, B, C].forEach((q, j) => { for (const [b, s] of v[j].w) w[AREA(b)] = (w[AREA(b)] ?? 0) + s * Math.max(0, q); }); area[i] = Object.entries(w).sort((p, q) => q[1] - p[1])[0][0]; }); return { y, area, z, x: xx }; });
  const labs = [0, 1].map(k => { const o = new Float32Array(S * S * 3); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const j = (y * 2 * S * 2 + x * 2) * 3; let r = 0, g = 0, b = 0; for (const q of [0, 3, S * 6, S * 6 + 3]) { r += col[k].d[j + q]; g += col[k].d[j + q + 1]; b += col[k].d[j + q + 2]; } o.set(T.lab(r >> 2, g >> 2, b >> 2), (y * S + x) * 3); } return o; });
  // reference skin: the face, below the eyes and above the collar
  const med = l => { l.sort((x, y) => x - y); return l[l.length >> 1] ?? 0; }, face = [[], [], []]; for (let i = 0; i < S * S; i++) { const y = field[1].y[i]; if (field[1].area[i] === 'neck' && y > a.rest.p[5].y - .02 && y < a.rest.p[5].y + .06 && labs[1][i * 3] > 15 && labs[1][i * 3 + 1] > 4) for (let c = 0; c < 3; c++) face[c].push(labs[1][i * 3 + c]); } const ref = face.map(med); res.skinLab = ref.map(x => +x.toFixed(1));
  const isSkin = (k, i) => { const l = labs[k][i * 3], A = labs[k][i * 3 + 1], B = labs[k][i * 3 + 2], ch = Math.hypot(ref[1], ref[2]), hue = Math.atan2(B, A) - Math.atan2(ref[2], ref[1]), dc = Math.hypot(A, B) / ch; const s = 1 - step(.22, .42, Math.abs(hue)), t = step(.38, .6, dc) * (1 - step(1.7, 2.2, dc)), u = 1 - step(24, 40, Math.abs(l - ref[0])); return s * t * u; };
  const maps = [0, 1].map(() => [new Float32Array(S * S), new Float32Array(S * S), new Float32Array(S * S)]);
  // mean colours of the sure top and the sure bottom
  const F = field[0], mean = f => { const s = [0, 0, 0]; let n = 0; for (let i = 0; i < S * S; i++) if (F.y[i] >= 0 && f(i)) { for (let c = 0; c < 3; c++) s[c] += labs[0][i * 3 + c]; n++; } return s.map(x => x / Math.max(1, n)); };
  const sure = [mean(i => F.area[i] === 'torso' && F.y[i] > L.waist + .1), mean(i => /thigh|torso/.test(F.area[i]) && F.y[i] < L.waist - .14 && F.y[i] > .6)], dist = (k, i, m) => Math.hypot((labs[k][i * 3] - m[0]) * .6, labs[k][i * 3 + 1] - m[1], labs[k][i * 3 + 2] - m[2]);
  // texture islands of the body: a jacket is one island and must not turn into trousers at its hem
  const root = V.map((_, i) => i), find = i => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; }, seen = new Map(); for (const i of a.tris[0]) { const key = V[i].uv.map(x => Math.round(x * 4096)).join(); if (seen.has(key)) root[find(i)] = find(seen.get(key)); else seen.set(key, i); } for (let t = 0; t < a.tris[0].length; t += 3) { const r = find(a.tris[0][t]); root[find(a.tris[0][t + 1])] = r; root[find(a.tris[0][t + 2])] = r; }
  const isle = new Int32Array(S * S).fill(-1), share = new Map(); T.raster(a.tris[0], i => V[i].uv, S, S, (x, y, A, B, C, t) => { const i = y * S + x, r = find(a.tris[0][t]); isle[i] = r; const q = share.get(r) ?? [0, 0, 0, 0, 0]; q[2]++; q[3] = Math.max(q[3], F.y[i]); if (F.area[i] === 'hand') q[4]++; if (/fore|arm|hand/.test(F.area[i]) || F.y[i] > L.waist) q[0]++; else q[1]++; share.set(r, q); });
  /** part of a trouser leg or a sleeve, not a shoe or a hand */ const cloth = i => { const q = share.get(isle[i]); return !!q && q[3] > .45 && q[4] < q[2] * .5; };
  const wear = i => { const q = share.get(isle[i]); if (!q) return .5; return q[0] / (q[0] + q[1]); };
  const off = [0, 1].map(j => { const o = new Float32Array(S * S); for (let i = 0; i < S * S; i++) if (F.y[i] >= 0) o[i] = dist(0, i, sure[j]); const c = Float32Array.from(F.y, y => +(y >= 0)), n = T.blur(c, S, S, 4), b = T.blur(o, S, S, 4); return b.map((v, i) => Math.min(o[i], v / Math.max(.05, n[i]))); });
  for (const k of [0, 1]) for (let i = 0; i < S * S; i++) {
    const y = field[k].y[i], ar = field[k].area[i]; if (y < 0) continue; const sk = skinOk.has(ar) || (ar === 'torso' && skinOk.has('neck') && y > 1.32) || (ar === 'neck' && k === 1) ? isSkin(k, i) : 0; let top = 0, bot = 0;
    if (k === 0) { const low = /thigh|calf/.test(ar), arm = /fore|arm|hand/.test(ar), near = Math.abs(y - L.waist) < .09 && !arm; let up = arm || ar === 'neck' || y > L.waist; if (near && Math.abs(dist(0, i, sure[0]) - dist(0, i, sure[1])) > 6) up = dist(0, i, sure[0]) < dist(0, i, sure[1]); const wr = wear(i); if (wr > .68) up = true; else if (wr < .2) up = false; if ((ar === 'foot' || (low && y < .16)) && !cloth(i)) up = null; else if (ar === 'foot') up = false; if (up !== null) { if (up) top = 1 - sk; else bot = 1 - sk; } if (ar === 'hand' && !cloth(i)) top = bot = 0; if (L.plain) { top *= 1 - step(14, 24, off[0][i]); bot *= 1 - step(18, 30, off[1][i]); } }
    maps[k][0][i] = top; maps[k][1][i] = bot; maps[k][2][i] = k === 1 && ar === 'neck' ? Math.max(sk, 0) : sk;
  }
  // on the head the first two channels mean eyeball and hair instead; hair is what is neither skin nor mouth, plus blond or grey strands betrayed by their contrast
  const Lh = Float32Array.from({ length: S * S }, (_, i) => labs[1][i * 3]), m1 = T.blur(Lh, S, S, 3), m2 = T.blur(Lh.map(x => x * x), S, S, 3), busy = T.blur(m1.map((m, i) => step(3.2, 6.5, Math.sqrt(Math.max(0, m2[i] - m * m)))), S, S, 4), H = a.rest.p[5];
  for (let i = 0; i < S * S; i++) { const y = field[1].y[i], x = i % S / S, v = (i / S | 0) / S, ar = field[1].area[i]; if (y < 0) continue; const eye = ar === 'eye' ? 1 : 0, mouth = x < .17 && v > .58, front = field[1].x[i] > H.x + .075 && y < H.y + .14 && y > H.y - .02 && field[1].z[i] < .06, sk = maps[1][2][i], strands = front ? 0 : busy[i] * step(H.y - .01, H.y + .03, y); maps[1][0][i] = eye; maps[1][2][i] = eye || mouth ? 0 : sk * (1 - strands); maps[1][1][i] = eye || mouth || y < H.y - .06 ? 0 : 1 - maps[1][2][i]; if (front && !eye) maps[1][1][i] *= .0; }
  const lum = [0, 0], n = [0, 0];
  for (const k of [0, 1]) for (let c = 0; c < 3; c++) { let m = T.blur(maps[k][c], S, S, 1); if (c === 2) { m = T.blur(m, S, S, 2); } const im = { w: S, h: S, c: 1, d: Float32Array.from(m) }; T.dilate(im, Uint8Array.from(field[k].y, v => +(v >= 0)), 8); for (let i = 0; i < S * S; i++) { const v = clamp(c === 2 ? step(.25, .75, im.d[i]) : step(.3, .7, im.d[i]), 0, 1); img.d[((i / S | 0) * 1024 + (i % S) + k * S) * 3 + c] = 255 * v; if (k === 0 && c < 2 && v > .9) { const j = ((i / S | 0) * 2 * 1024 + (i % S) * 2) * 3; lum[c] += .2126 * T.LIN[col[0].d[j]] + .7152 * T.LIN[col[0].d[j + 1]] + .0722 * T.LIN[col[0].d[j + 2]]; n[c]++; } } }
  res.lum = lum.map((l, i) => +(l / Math.max(1, n[i])).toFixed(4)); res.img = img; return res;
}

/**
 * Strong simplification leaves triangles whose corners belong to different garments. Those (and every triangle of the smallest level) take
 * the colour the full body has at their centre. Returns one texture position per triangle, or nothing where the corners agree.
 */
function settleColours(a, tris, level) {
  const out = []; if (level === 'far') return out; const V = a.verts, use = [...new Set([...a.tris[0], ...a.tris[1]])], P = i => V[i].p;
  for (let t = 0; t < tris.length; t += 3) {
    const [A, B, C] = [tris[t], tris[t + 1], tris[t + 2]], c = P(A).clone().add(P(B)).add(P(C)).divideScalar(3), n = P(B).clone().sub(P(A)).cross(P(C).clone().sub(P(A))).normalize(); let best = A, d = 1e9;
    for (const i of use) { const e = P(i).distanceToSquared(c) + (V[i].n.dot(n) < .2 ? .02 : 0); if (e < d) { d = e; best = i; } }
    const u = [0, 1].map(k => (V[A].u[k] + V[B].u[k] + V[C].u[k]) / 3), w = V[best].u; if (level === 'dot' || Math.hypot((u[0] - w[0]) * 2, u[1] - w[1]) > .07) out[t / 3] = w;
  }
  return out;
}

/** Vertex streams + index lists. */
function geometry(p) {
  const { a } = p, V = a.verts, n = V.length, box = 2.2, pos = new Uint16Array(n * 4), nor = new Int8Array(n * 4), uv = new Uint16Array(n * 2), J = new Uint8Array(n * 4), W = new Uint8Array(n * 4), fp = new Float32Array(n * 3), attr = new Float32Array(n * 5);
  V.forEach((v, i) => { const q = v.p.toArray(); for (let c = 0; c < 3; c++) { pos[i * 4 + c] = clamp(Math.round((q[c] + (c === 1 ? .1 : box / 2)) / box * 65535), 0, 65535); fp[i * 3 + c] = q[c]; nor[i * 4 + c] = Math.round(v.n.getComponent(c) * 127); } pos[i * 4 + 3] = v.k === 3 ? 65535 : v.k === 2 ? 32768 : 0; uv[i * 2] = clamp(v.u[0], 0, 1) * 65535; uv[i * 2 + 1] = clamp(v.u[1], 0, 1) * 65535; let r = 255; v.w.forEach(([b, w], c) => { J[i * 4 + c] = b; W[i * 4 + c] = Math.round(w * 255); }); for (let c = 3; c > 0; c--) r -= W[i * 4 + c]; W[i * 4] = r; attr.set([v.n.x, v.n.y, v.n.z, v.u[0] * 2, v.u[1]], i * 5); });
  const solid = Uint32Array.from([...a.tris[0], ...a.tris[1]]), cards = Uint32Array.from([...a.tris[2], ...a.tris[3]]), simp = (idx, tris, err) => { if (!idx.length) return idx; const [o] = MeshoptSimplifier.simplifyWithAttributes(idx, fp, 3, attr, 5, [.35, .35, .35, .5, .5], null, Math.min(idx.length, tris * 3), err, []); return o; };
  const lod = [solid, cards, simp(solid, 2600, .03), simp(cards, 420, .2)], far = simp(solid, 760, .12), tiny = MeshoptSimplifier.simplifyWithAttributes(solid, fp, 3, attr, 5, [.1, .1, .1, .2, .2], null, 170 * 3, 1, ['Permissive', 'Prune'])[0], dot = MeshoptSimplifier.simplifyWithAttributes(tiny, fp, 3, attr, 5, [.05, .05, .05, .1, .1], null, 48 * 3, 1, ['Permissive', 'Prune'])[0]; return { n, box, pos, nor, uv, J, W, lod, far, tiny, dot, fp };
}
const enc = (arr, stride) => Buffer.from(MeshoptEncoder.encodeVertexBuffer(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), arr.byteLength / stride, stride));
const trunk = b => (b >= 52 ? 5 : b); const made = [];
for (const id of ids) {
  if (only.length && !only.includes(id)) continue; const p = await person(id), g = geometry(p);
  // reorder vertices for the fetch cache, following the full level
  const all = new Uint32Array(g.lod.reduce((s, l) => s + l.length, 0)); let o = 0; const parts = g.lod.map(l => { const r = [o, l.length]; all.set(l, o); o += l.length; return r; }); const [remap, count] = MeshoptEncoder.reorderMesh(all, true, true); void remap; void count;
  const idx = Uint16Array.from(g.lod.flatMap(l => [...l])), ib = Buffer.from(MeshoptEncoder.encodeIndexBuffer(new Uint8Array(idx.buffer), idx.length, 2)), streams = [enc(g.pos, 8), enc(g.nor, 4), enc(g.uv, 4), enc(g.J, 4), enc(g.W, 4), ib], meta = { id, sex: id === 'chef' || /^(f\d|prof_f|suit_f|jog_f|medic|guard_f)/.test(id) ? 'f' : 'm', n: g.n, idx: idx.length, parts, box: g.box, cards: p.hasCards, lum: p.mask.lum, skin: p.mask.skinLab, sizes: streams.map(s => s.length), rest: BONES.map((_, b) => [...p.a.rest.p[b].toArray(), ...p.a.rest.q[b].toArray()].map(x => +x.toFixed(5))) }, h = Buffer.from(JSON.stringify(meta)), pad = Buffer.alloc((4 - ((h.length + 4) % 4)) % 4, 32), head = Buffer.alloc(4); head.writeUInt32LE(h.length + pad.length); fs.writeFileSync(`${OUT}${id}.bin`, Buffer.concat([head, h, pad, ...streams]));
  // far level, kept in raw/build until everybody is there
  const mk = p.mask.img; for (const level of ['far', 'tiny', 'dot']) { const far = [], spot = settleColours(p.a, g[level], level); for (const [n, i] of [...g[level]].entries()) { const v = { ...p.a.verts[i], u: spot[(n / 3) | 0] ?? p.a.verts[i].u }, x = clamp(Math.floor(v.u[0] * 1024), 0, 1023), y = clamp(Math.floor(v.u[1] * 512), 0, 511), m = [0, 1, 2].map(c => mk.d[(y * 1024 + x) * 3 + c] / 255); far.push(v.p.x, v.p.y, v.p.z, v.n.x, v.n.y, v.n.z, v.u[0], v.u[1], trunk(v.w[0][0]), trunk(v.w[1]?.[0] ?? v.w[0][0]), v.w[0][1] / (v.w[0][1] + (v.w[1]?.[1] ?? 0)), m[0], m[1], m[2]); } fs.writeFileSync(`${TMP}${id}.${level}`, Buffer.from(Float32Array.from(far).buffer)); } await T.toSharp(p.C).resize(512, 256, { kernel: 'lanczos3' }).png().toFile(`${TMP}${id}_far.png`); fs.writeFileSync(`${TMP}${id}.json`, JSON.stringify({ sex: meta.sex, lum: meta.lum }));
  if (only.length || process.argv.includes('-r')) void made; const kb = f => (fs.existsSync(OUT + f) ? (fs.statSync(OUT + f).size / 1024).toFixed(0) : '-'); console.log(id, 'verts', g.n, 'tris', g.lod.map(l => l.length / 3).join('/'), 'far', g.far.length / 3, 'KB bin', kb(id + '.bin'), 'c', kb(id + '_c.webp'), 'n', kb(id + '_n.webp'), 'm', kb(id + '_m.webp'), 'h', kb(id + '_h.webp'), 'lum', meta.lum.join(','), 'skin', meta.skin.join(','));
}

// ── everybody's far level in one file: 760 triangles each, fetched in the vertex shader
if (ids.every(i => fs.existsSync(`${TMP}${i}.far`))) {
  const pack = level => { const list = ids.map(id => ({ id, ...JSON.parse(fs.readFileSync(`${TMP}${id}.json`)), v: new Float32Array(new Uint8Array(fs.readFileSync(`${TMP}${id}.${level}`)).buffer) })), max = Math.max(...list.map(l => l.v.length / 14)), out = new Uint16Array(ids.length * max * 8);
  list.forEach((l, k) => { for (let i = 0; i < l.v.length / 14; i++) { const v = l.v.subarray(i * 14, i * 14 + 14), o = (k * max + i) * 8, q = (x, a, b, m) => Math.round(clamp((x - a) / (b - a), 0, 1) * m); out[o] = q(v[0], -1.1, 1.1, 65535); out[o + 1] = q(v[1], -.1, 2.1, 65535); out[o + 2] = q(v[2], -1.1, 1.1, 65535); out[o + 3] = q(v[3], -1, 1, 255) | (q(v[4], -1, 1, 255) << 8); out[o + 4] = q(v[5], -1, 1, 255) | (q(v[10], 0, 1, 255) << 8); out[o + 5] = v[8] | (v[9] << 8); out[o + 6] = q(v[6], 0, 1, 255) | (q(v[7], 0, 1, 255) << 8); out[o + 7] = q(v[11], 0, 1, 31) | (q(v[12], 0, 1, 31) << 5) | (q(v[13], 0, 1, 31) << 10) | (+(v[6] > .5) << 15); } }); return { list, max, out }; };
  const { list, max, out } = pack('far'), mini = pack('tiny'), dot = pack('dot'), all = Uint16Array.from([...out, ...mini.out, ...dot.out]);
  const h = Buffer.from(JSON.stringify({ max, tiny: mini.max, dot: dot.max, people: list.map(l => ({ id: l.id, sex: l.sex, n: l.v.length / 14, lum: l.lum })) })), pad = Buffer.alloc((4 - ((h.length + 4) % 4)) % 4, 32), head = Buffer.alloc(4), e = enc(all, 16); head.writeUInt32LE(h.length + pad.length); fs.writeFileSync(OUT + 'crowd.bin', Buffer.concat([head, h, pad, e]));
  await sharp({ create: { width: 512, height: 256 * ids.length, channels: 3, background: '#000' } }).composite(ids.map((id, i) => ({ input: `${TMP}${id}_far.png`, left: 0, top: i * 256 }))).webp({ quality: 82, effort: 6 }).toFile(OUT + 'crowd.webp'); console.log('crowd', max, mini.max, dot.max, 'corners each, KB', (fs.statSync(OUT + 'crowd.bin').size / 1024).toFixed(0), (fs.statSync(OUT + 'crowd.webp').size / 1024).toFixed(0));
}
