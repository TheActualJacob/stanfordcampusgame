/**
 * Broadleaf trees, pines and eucalyptus: foliage clumps are laid out first, a space-colonisation skeleton grows to them
 * (pipe-model radii), then leaf cards go where branches reached the clumps. Conifer spires have their own builder.
 */
import { BARK_LAYERS, KEEP, LEAF_LAYERS } from '../../../../src/world/vegetation/species';
import { Canopy, Mesh, card, rings, simplify, skirt, tube } from './mesh';
import { add, clamp, cross, dist, dot, gauss, lerp, mad, mix, mul, noise, noise3, norm, onSphere, rng, rot, smooth, sub, type Rng, type V } from './util';
export const L = (n: (typeof LEAF_LAYERS)[number]) => LEAF_LAYERS.indexOf(n), B = (n: (typeof BARK_LAYERS)[number]) => BARK_LAYERS.indexOf(n);
/** Leaf layers are 2×2: three twigs and a clump (index 3). u0, v0, u1, v1 with v up and the stem at v0. */
export const TILE: [number, number, number, number][] = [[.004, .504, .496, .996], [.504, .504, .996, .996], [.004, .004, .496, .496], [.504, .004, .996, .496]];
export const flip = (t: [number, number, number, number], f: boolean): [number, number, number, number] => (f ? [t[2], t[1], t[0], t[3]] : t);
export interface Cluster { p: V; d: V; c: V; sway: number; s: number; rnd: number; tile: number; roll: number }
export interface Chain { p: V[]; r: number[]; sw: number[] }
export interface Plant { chains: Chain[]; clusters: Cluster[]; mid: V; leaf: number; bark: number; flare: number; lobes: number; lobeDepth: number; barkTex: number; radial: number; hang: number; seed: number; density: number; clumpSize: number; lod2: number; fold: number; cardAspect: number; lift: number; /** surface roots, their reach past the trunk, and litter: tile (needles, dead leaves, bark strips, sparse), radius, height */ roots?: number; reach?: number; litter?: [number, number, number] }
interface Attr { p: V; c: V }

/** Foliage clump centres on a noisy ellipsoid, then attractor points on each clump's outer shell. */
function crown(r: Rng, o: { c: V; R: V; clumps: number; clumpR: [number, number]; flat: number; per: number; low: number; shell?: [number, number]; asym?: number; shape?: (y: number) => number; seed: number; inner?: number }): Attr[] {
  const cs: { p: V; r: number }[] = [], sh = o.shell ?? [.62, .92];
  for (let t = 0; cs.length < o.clumps && t < o.clumps * 60; t++) {
    const d = onSphere(r); if (d[1] < o.low) continue; const a = 1 + (o.asym ?? .2) * noise(d[0] * 1.6, d[1] * 1.6, d[2] * 1.6, o.seed), q = r.chance(o.inner ?? .12) ? r.range(.15, .5) : r.range(sh[0], sh[1]), f = o.shape ? o.shape(d[1]) : 1, cr = r.range(o.clumpR[0], o.clumpR[1]);
    const p: V = [o.c[0] + d[0] * o.R[0] * q * a * f, o.c[1] + d[1] * o.R[1] * q * (1 + (a - 1) * .5), o.c[2] + d[2] * o.R[2] * q * a * f], gap = mix(1.15, .62, t / (o.clumps * 60)); if (cs.some(k => dist(k.p, p) < (k.r + cr) * gap * .8)) continue; cs.push({ p, r: cr });
  }
  const out: Attr[] = []; for (const k of cs) { const n = Math.round(o.per * (k.r / o.clumpR[1]) ** 2), away = norm(sub(k.p, o.c)); for (let i = 0; i < n; i++) { let d = onSphere(r); if (dot(d, away) < -.35 || d[1] < -.55) d = mul(d, -1); const q = k.r * (r.chance(.72) ? r.range(.78, 1.05) : r.range(.25, .78)); out.push({ p: [k.p[0] + d[0] * q, k.p[1] + d[1] * q * o.flat, k.p[2] + d[2] * q], c: k.p }); } }
  return out;
}
interface Node { p: V; par: number; d: V; r: number; kids: number[]; sw: number; path: number }
interface Grow { step: number; kill: number; gnarl: number; gf: number; up: number; /** minimum branch elevation, sine */ slope: number; tip: number; exp: number; base: number; seed: number; iter?: number; smooth?: number }
function colonise(r: Rng, seedPts: V[][], attr: Attr[], o: Grow): { nodes: Node[]; hits: { a: Attr; n: number }[] } {
  const N: Node[] = []; for (const line of seedPts) { let par = -1; if (N.length) { let bd = 1e9; N.forEach((n, i) => { const d = dist(n.p, line[0]); if (d < bd) { bd = d; par = i; } }); } line.forEach((p, i) => { if (i === 0 && par >= 0 && dist(N[par].p, p) < .05) return; const pr = par; N.push({ p, par: pr, d: pr >= 0 ? norm(sub(p, N[pr].p)) : [0, 1, 0], r: 0, kids: [], sw: 0, path: 0 }); if (pr >= 0) N[pr].kids.push(N.length - 1); par = N.length - 1; }); }
  const best = attr.map(() => -1), bc = attr.map(() => 1e9), alive = attr.map(() => true), hits: { a: Attr; n: number }[] = [];
  const cost = (a: V, n: Node) => { const d = dist(a, n.p); if (d < 1e-4) return 0; return d * (1 + 1.6 * Math.max(0, o.slope - (a[1] - n.p[1]) / d)); };
  let from = 0; for (let it = 0; it < (o.iter ?? 160); it++) {
    for (let i = 0; i < attr.length; i++) if (alive[i]) for (let k = from; k < N.length; k++) { const c = cost(attr[i].p, N[k]); if (c < bc[i]) { bc[i] = c; best[i] = k; } }
    from = N.length; const pull = new Map<number, V>(); let any = false; for (let i = 0; i < attr.length; i++) if (alive[i]) { const n = best[i]; if (dist(attr[i].p, N[n].p) < o.kill) { alive[i] = false; hits.push({ a: attr[i], n }); continue; } any = true; const q = norm(sub(attr[i].p, N[n].p)); pull.set(n, pull.has(n) ? add(pull.get(n)!, q) : q); } if (!any) break;
    for (const [n, v] of pull) { const nd = N[n]; let d = norm(v); d = norm(add(add(d, mul(nd.d, .55)), add([0, o.up, 0], mul(noise3(nd.p, o.gf, o.seed), o.gnarl)))); d = norm(add(d, mul(onSphere(r), .06))); const p = mad(nd.p, d, o.step); if (nd.kids.some(k => dist(N[k].p, p) < o.step * .35)) { for (let i = 0; i < attr.length; i++) if (alive[i] && best[i] === n && r.chance(.25)) { alive[i] = false; hits.push({ a: attr[i], n }); } continue; } N.push({ p, par: n, d, r: 0, kids: [], sw: 0, path: 0 }); nd.kids.push(N.length - 1); }
  }
  return { nodes: N, hits };
}
function skeleton(r: Rng, seedPts: V[][], attr: Attr[], o: Grow): { chains: Chain[]; hits: { a: Attr; n: number }[]; nodes: Node[] } {
  const { nodes: N, hits } = colonise(r, seedPts, attr, o); for (let s = 0; s < (o.smooth ?? 2); s++) { const q = N.map(n => n.p); N.forEach((n, i) => { if (n.par < 0 || !n.kids.length || n.p[1] < .4) return; const k = n.kids.reduce((a, b) => (N[b].kids.length >= N[a].kids.length ? b : a)); n.p = lerp(q[i], lerp(q[n.par], q[k], .5), .5); }); }
  const need = new Uint8Array(N.length); need[0] = 1; for (const h of hits) for (let i = h.n; i >= 0 && !need[i]; i = N[i].par) need[i] = 1;
  for (let i = N.length - 1; i >= 0; i--) { const n = N[i]; if (!need[i]) continue; let s = 0; for (const k of n.kids) if (need[k]) s += N[k].r ** o.exp; n.r = s ? s ** (1 / o.exp) + o.step * .0006 : o.tip; }
  const r0 = N[0].r, f = Math.max(.1, (o.base - o.tip) / Math.max(1e-4, r0 - o.tip)); for (const n of N) n.r = o.tip + (n.r - o.tip) * f;
  for (const n of N) { n.path = n.par < 0 ? 0 : N[n.par].path + dist(n.p, N[n.par].p); n.sw = smooth(0, 1, 1 - Math.sqrt(clamp(n.r / o.base))) * smooth(0, 5, n.path); }
  const chains: Chain[] = [], q: [number, number][] = [[0, -1]]; while (q.length) { const [start, from] = q.shift()!, p: V[] = [], rr: number[] = [], sw: number[] = []; if (from >= 0) { p.push(N[from].p); rr.push(Math.min(N[start].r * 1.25, N[from].r * .92)); sw.push(N[from].sw); } let i = start; for (;;) { p.push(N[i].p); rr.push(N[i].r); sw.push(N[i].sw); let m = -1; const w = (k: number) => N[k].r * (1 + .5 * dot(N[k].d, N[i].d)); for (const k of N[i].kids) if (need[k] && (m < 0 || w(k) > w(m))) m = k; for (const k of N[i].kids) if (need[k] && k !== m) q.push([k, i]); if (m < 0) break; i = m; } for (let q = 0; q < 6; q++) { const c = rr.slice(); for (let j = from < 0 ? 3 : 1; j < rr.length - 1; j++) if (c[j] > .03) rr[j] = mix(c[j], (c[j - 1] + c[j + 1]) / 2, .6); } if (from >= 0 && rr[1] > .04) { rr[0] = Math.min(rr[0] * 1.3, N[from].r * .98); if (rr.length > 2) rr[1] *= 1.12; } chains.push({ p, r: rr, sw }); }
  return { chains, hits, nodes: N };
}
/** Wandering trunk line. */
function stem(from: V, to: V, step: number, wob: number, seed: number): V[] { const n = Math.max(2, Math.round(dist(from, to) / step)), o: V[] = []; for (let i = 0; i <= n; i++) { const t = i / n, p = lerp(from, to, t), q = noise3([p[0], p[1] * .35, p[2]], 1, seed), w = i ? wob * Math.sin(Math.min(1, t * 1.6) * Math.PI * .5) : 0; o.push([p[0] + q[0] * w, p[1], p[2] + q[2] * w]); } return o; }

const base = (seed: number): Omit<Plant, 'chains' | 'clusters' | 'mid' | 'leaf' | 'bark'> => ({ flare: .5, lobes: 0, lobeDepth: .08, barkTex: 1.2, radial: .5, hang: 0, seed, density: .5, clumpSize: 2.3, lod2: 130, fold: .45, cardAspect: 1, lift: .25 });
/** Leaf cards at every place a branch reached a clump, plus fillers between branch and tip. */
function leaves(r: Rng, sk: ReturnType<typeof skeleton>, o: { size: [number, number]; extra: number; hang?: number; out?: number }): Cluster[] {
  const out: Cluster[] = []; for (const h of sk.hits) { const n = sk.nodes[h.n], a = h.a, n1 = 1 + (r.chance(o.extra % 1) ? 1 : 0) + Math.floor(o.extra); for (let i = 0; i < n1; i++) { let d = norm(add(mul(norm(sub(a.p, n.p)), i ? .3 : .9), add(mul(norm(sub(a.p, a.c)), o.out ?? .7), mul(onSphere(r), i ? .9 : .45)))); if (o.hang) d = norm(add(d, [0, -o.hang * r.range(.7, 1.3), 0])); const s = r.range(o.size[0], o.size[1]); out.push({ p: lerp(n.p, a.p, i ? r.range(.1, .8) : r.range(.1, .4)), d, c: a.c, sway: n.sw, s, rnd: r(), tile: r.int(3), roll: r.range(-1, 1) }); } } return out;
}
export const KINDS: Record<string, (r: Rng, seed: number, i: number) => Plant> = {
  oak(r, seed, i) {
    const w = [7.2, 6.6, 8, 5.8, 7][i % 5], h = [10.4, 11.4, 9.6, 9.8, 10.8][i % 5], fork = r.range(1.5, 2.6), lean: V = [gauss(r) * .5, 0, gauss(r) * .5], top: V = [lean[0], fork, lean[2]], c: V = [lean[0] * 1.6, h * .5, lean[2] * 1.6];
    const attr = crown(r, { c, R: [w, h * .53, w], clumps: 40, clumpR: [1.25, 2.15], flat: .72, per: 40, low: -.34, asym: .34, seed, inner: .1, shell: [.66, .9] }), trunks: V[][] = [stem([0, -.3, 0], top, .3, .35, seed)], nl = 3 + r.int(3), a0 = r() * 6.28; for (let k = 0; k < nl; k++) { const a = a0 + (k / nl) * 6.28 + gauss(r) * .3, q = r.range(2.2, 3.6); trunks.push(stem(top, [top[0] + Math.cos(a) * q, top[1] + r.range(1.3, 2.9), top[2] + Math.sin(a) * q], .3, .7, seed + k * 7)); }
    const sk = skeleton(r, trunks, attr, { step: .3, kill: .62, gnarl: 1.15, gf: .8, up: .05, slope: .1, tip: .009, exp: 2.35, base: r.range(.4, .52), seed });
    return { ...base(seed), chains: sk.chains, clusters: leaves(r, sk, { size: [.95, 1.35], extra: .75 }), mid: [c[0], h * .36, c[2]], leaf: L('oak'), bark: B('oak'), lobes: 3, lobeDepth: .12, flare: .6, roots: 7, reach: .95, litter: [1, 2.6, .05], density: .62, clumpSize: 2.5, lod2: 150, barkTex: 1.1 };
  },
  plane(r, seed, i) {
    const w = [5.4, 4.9, 5.9, 5.2][i % 4], h = [13.6, 14.4, 12.6, 13.2][i % 4], b = r.range(3, 3.8), top: V = [gauss(r) * .4, h * .68, gauss(r) * .4], c: V = [0, b + (h - b) * .5, 0];
    const attr = crown(r, { c, R: [w, (h - b) * .53, w], clumps: 44, clumpR: [1.05, 1.75], flat: .85, per: 30, low: -.86, asym: .26, seed, inner: .16, shell: [.6, .92], shape: y => 1 - .18 * Math.max(0, y) }), sk = skeleton(r, [stem([0, -.3, 0], top, .35, .28, seed)], attr, { step: .32, kill: .6, gnarl: .55, gf: .7, up: .12, slope: .52, tip: .007, exp: 2.25, base: r.range(.2, .27), seed });
    return { ...base(seed), chains: sk.chains, clusters: leaves(r, sk, { size: [1, 1.4], extra: .55 }), mid: [0, b + (h - b) * .42, 0], leaf: L('plane'), bark: B('plane'), flare: .45, roots: 5, reach: .42, litter: [1, 1.5, .03], density: .5, clumpSize: 2.3, barkTex: .95 };
  },
  elm(r, seed, i) {
    const w = [5, 4.5, 5.6, 4.7][i % 4], h = [10.6, 11.4, 10, 9.6][i % 4], f = r.range(2, 2.8), top: V = [gauss(r) * .2, f, gauss(r) * .2], c: V = [0, f + (h - f) * .52, 0];
    const attr = crown(r, { c, R: [w, (h - f) * .52, w], clumps: 38, clumpR: [.95, 1.65], flat: .78, per: 30, low: -.62, asym: .3, seed, inner: .14, shell: [.62, .92], shape: y => mix(.72, 1, smooth(-.7, .2, y)) }), lines: V[][] = [stem([0, -.3, 0], top, .3, .16, seed)], nl = 3 + r.int(3), a0 = r() * 6.28; for (let k = 0; k < nl; k++) { const a = a0 + (k / nl) * 6.28 + gauss(r) * .3, q = r.range(.9, 1.7); lines.push(stem(top, [top[0] + Math.cos(a) * q, f + r.range(2, 3.2), top[2] + Math.sin(a) * q], .3, .22, seed + k * 5)); }
    const sk = skeleton(r, lines, attr, { step: .3, kill: .56, gnarl: .5, gf: .8, up: .14, slope: .5, tip: .006, exp: 2.25, base: r.range(.17, .23), seed });
    return { ...base(seed), chains: sk.chains, clusters: leaves(r, sk, { size: [.85, 1.25], extra: .55 }), mid: [0, f + (h - f) * .4, 0], leaf: L('elm'), bark: B('smooth'), flare: .5, roots: 5, reach: .38, litter: [1, 1.35, .03], density: .5, clumpSize: 2.1, barkTex: 1 };
  },
  camphor(r, seed, i) {
    const w = [4.8, 4.3, 5.2][i % 3], h = [9.4, 9.9, 8.8][i % 3], f = r.range(1.9, 2.5), top: V = [gauss(r) * .2, f + 1.6, gauss(r) * .2], c: V = [0, f + (h - f) * .47, 0];
    const attr = crown(r, { c, R: [w, (h - f) * .52, w], clumps: 46, clumpR: [.9, 1.5], flat: .85, per: 32, low: -.62, asym: .18, seed, inner: .08, shell: [.7, .9] }), sk = skeleton(r, [stem([0, -.3, 0], top, .3, .2, seed)], attr, { step: .3, kill: .56, gnarl: .6, gf: .8, up: .08, slope: .4, tip: .007, exp: 2.3, base: r.range(.2, .28), seed });
    return { ...base(seed), chains: sk.chains, clusters: leaves(r, sk, { size: [.85, 1.2], extra: .8 }), mid: [0, f + (h - f) * .36, 0], leaf: L('camphor'), bark: B('smooth'), flare: .6, roots: 6, reach: .5, litter: [1, 1.6, .035], density: .66, clumpSize: 2.1, barkTex: 1 };
  },
  olive(r, seed, i) {
    const w = [3.3, 2.9, 3.6][i % 3], h = [6.2, 6.6, 5.7][i % 3], stems = 1 + (i + 1) % 3, c: V = [0, h * .6, 0], lines: V[][] = []; for (let k = 0; k < stems; k++) { const a = (k / stems) * 6.28 + r(), s = stems > 1 ? .16 : 0, q = stems > 1 ? r.range(.6, 1) : .3, m: V = [Math.cos(a) * (s + q * .4), 1, Math.sin(a) * (s + q * .4)], t: V = [Math.cos(a) * (s + q), 2.1, Math.sin(a) * (s + q)]; lines.push([...stem(k ? [Math.cos(a) * .08, .02, Math.sin(a) * .08] : [0, -.3, 0], m, .22, .22, seed + k), ...stem(m, t, .22, .2, seed + k + 9).slice(1)]); }
    const attr = crown(r, { c, R: [w, h * .4, w], clumps: 26, clumpR: [.65, 1.15], flat: .85, per: 32, low: -.55, asym: .34, seed, inner: .12, shell: [.6, .9] }), sk = skeleton(r, lines, attr, { step: .22, kill: .42, gnarl: 1, gf: 1.3, up: .1, slope: .4, tip: .005, exp: 2.3, base: r.range(.19, .27), seed, smooth: 1 });
    return { ...base(seed), chains: sk.chains, clusters: leaves(r, sk, { size: [.62, .95], extra: .6 }), mid: [0, h * .5, 0], leaf: L('olive'), bark: B('oak'), lobes: 4, lobeDepth: .16, flare: .7, roots: 5, reach: .32, litter: [3, 1.2, .03], density: .42, clumpSize: 1.5, lod2: 110, barkTex: .8 };
  },
  blossom(r, seed, i) {
    const w = [2.4, 2.1, 2.7][i % 3], h = [5, 5.4, 4.6][i % 3], c: V = [0, h * .63, 0], lines: V[][] = [], n = 3 + (i % 3); for (let k = 0; k < n; k++) { const a = (k / n) * 6.28 + r(), q = r.range(.35, .8); lines.push(stem(k ? [Math.cos(a) * .07, 0, Math.sin(a) * .07] : [0, -.2, 0], [Math.cos(a) * q, r.range(1.5, 2.2), Math.sin(a) * q], .22, .12, seed + k)); }
    const attr = crown(r, { c, R: [w, h * .38, w], clumps: 24, clumpR: [.45, .85], flat: .9, per: 30, low: -.6, asym: .3, seed, inner: .12, shell: [.62, .95] }), sk = skeleton(r, lines, attr, { step: .2, kill: .36, gnarl: .5, gf: 1.3, up: .18, slope: .5, tip: .004, exp: 2.2, base: .085, seed });
    return { ...base(seed), chains: sk.chains, clusters: leaves(r, sk, { size: [.55, .85], extra: .6 }), mid: [0, h * .5, 0], leaf: L('blossom'), bark: B('smooth'), flare: .3, litter: [3, 1, .03], density: .42, clumpSize: 1.2, lod2: 90, barkTex: .7 };
  },
  pine(r, seed, i) {
    const w = [5.3, 4.7, 5.8][i % 3], h = [19, 21, 17][i % 3], b = h * r.range(.36, .46), top: V = [gauss(r) * .8, h * .93, gauss(r) * .8], c: V = [top[0] * .6, b + (h - b) * .52, top[2] * .6];
    const attr = crown(r, { c, R: [w, (h - b) * .52, w], clumps: 34, clumpR: [1.1, 1.9], flat: .42, per: 30, low: -.9, asym: .4, seed, inner: .05, shell: [.6, .98], shape: y => mix(1, .7, smooth(0, 1, y)) }), sk = skeleton(r, [stem([0, -.3, 0], top, .4, .5, seed)], attr, { step: .34, kill: .6, gnarl: .6, gf: .6, up: .05, slope: .12, tip: .009, exp: 2.4, base: r.range(.3, .38), seed });
    return { ...base(seed), chains: sk.chains, clusters: leaves(r, sk, { size: [.75, 1.15], extra: .5, out: .4 }).map(q => ({ ...q, d: norm(add(q.d, [0, .45, 0])) })), mid: [c[0], b + (h - b) * .35, c[2]], leaf: L('pine'), bark: B('pine'), flare: .5, roots: 6, reach: .6, litter: [0, 2.3, .06], density: .42, clumpSize: 2.2, lod2: 120, barkTex: 1.3, radial: .3, lift: .4 };
  },
  eucalyptus(r, seed, i) {
    const w = [6.6, 5.8, 7.4, 5.4][i % 4], h = [27, 30, 25, 23][i % 4], b = h * r.range(.3, .4), top: V = [gauss(r) * 1.4, h * .9, gauss(r) * 1.4], c: V = [top[0] * .5, b + (h - b) * .52, top[2] * .5], lines: V[][] = [stem([0, -.3, 0], top, .45, .7, seed)];
    if (i % 2) { const a = r() * 6.28, y = r.range(4, 7); lines.push(stem([0, y, 0], [Math.cos(a) * 3, h * .72, Math.sin(a) * 3], .45, .6, seed + 3)); }
    const attr = crown(r, { c, R: [w, (h - b) * .53, w], clumps: 40, clumpR: [1.2, 2.1], flat: .95, per: 34, low: -.96, asym: .42, seed, inner: .06, shell: [.55, .98], shape: y => mix(.8, 1, smooth(-.9, .1, y)) * mix(1, .8, smooth(.3, 1, y)) }), sk = skeleton(r, lines, attr, { step: .4, kill: .75, gnarl: .55, gf: .5, up: .16, slope: .62, tip: .008, exp: 2.3, base: r.range(.44, .56), seed });
    return { ...base(seed), chains: sk.chains, clusters: leaves(r, sk, { size: [1.15, 1.75], extra: .65, hang: 1.15, out: .5 }), mid: [c[0], b + (h - b) * .4, c[2]], leaf: L('eucalyptus'), bark: B('eucalyptus'), flare: .55, roots: 6, reach: .65, litter: [2, 2.8, .05], lobes: 2, lobeDepth: .05, density: .34, clumpSize: 2.8, lod2: 140, barkTex: 1.5, hang: 1, fold: .35, lift: .12 };
  },
  redwood(r, seed, i) {
    const h = [27, 30, 24][i % 3], R = [4.3, 4, 4.6][i % 3], rb = r.range(.38, .5), tr = stem([0, -.3, 0], [gauss(r) * .3, h, gauss(r) * .3], .7, .12, seed), chains: Chain[] = [{ p: tr, r: tr.map(p => Math.max(.03, rb * (1 - clamp(p[1] / h) * .97) ** .9)), sw: tr.map(p => .5 * smooth(.4, 1, p[1] / h)) }], clusters: Cluster[] = [], y0 = h * r.range(.09, .17); let y = y0, a = r() * 6.28;
    const at = (q: number): V => { const k = clamp(q / h) * (tr.length - 1), j = Math.min(tr.length - 2, Math.floor(k)); return lerp(tr[j], tr[j + 1], k - j); };
    while (y < h - .4) {
      const t = (y - y0) / (h - y0), n = r.range(.6, 1.12), l = (R * (1 - t) ** .78 * smooth(-.12, .16, t) + .35) * n; a += 2.4 + gauss(r) * .5; let p = at(y); const el = mix(-.02, .75, t * t) + gauss(r) * .12, pts: V[] = [p], rr = [.012 + l * .011], sw = [.08], st = Math.max(3, Math.round(l / .5));
      for (let k = 1; k <= st; k++) { const u = k / st, e = el - .42 * Math.sin(u * 2.2) + .32 * u * u, q = l / st, aa = a + noise(u * 2, y, 0, seed) * .3; p = [p[0] + Math.cos(aa) * Math.cos(e) * q, p[1] + Math.sin(e) * q, p[2] + Math.sin(aa) * Math.cos(e) * q]; pts.push(p); rr.push((.012 + l * .011) * (1 - u) + .004); sw.push(.08 + .8 * u * clamp(l / R + .2)); }
      chains.push({ p: pts, r: rr, sw }); const dir = norm([Math.cos(a), 0, Math.sin(a)]), side = cross(dir, [0, 1, 0]), m = Math.max(5, Math.round(l * 4.8));
      for (let k = 0; k < m; k++) { const u = mix(.16, 1, (k + r()) / m), f = u * st, j = Math.min(st - 1, Math.floor(f)), s = k === m - 1 ? 0 : k % 2 ? 1 : -1, d = norm(add(add(mul(dir, s ? .55 : 1), mul(side, s * .85)), [0, r.range(-.5, .02), 0])); clusters.push({ p: lerp(pts[j], pts[j + 1], f - j), d, c: at(y), sway: sw[Math.round(f)] ?? .5, s: r.range(1, 1.5) * mix(1.15, .8, u) * mix(1, .72, t), rnd: r(), tile: r.int(3), roll: r.range(-.35, .35) }); }
      y += .21 * r.range(.5, 1.3);
    }
    clusters.push({ p: at(h - .7), d: [0, 1, 0], c: at(h - 1), sway: .6, s: 1, rnd: .5, tile: 0, roll: 0 });
    return { ...base(seed), chains, clusters, mid: [0, h * .3, 0], leaf: L('redwood'), bark: B('redwood'), flare: .8, roots: 8, reach: .7, litter: [0, 2.7, .08], lobes: 6, lobeDepth: .09, density: .4, clumpSize: 2.15, lod2: 250, barkTex: 1.4, radial: .55, fold: .3, lift: .75, cardAspect: .95 };
  },
  cypress(r, seed, i) {
    const h = [11.5, 12.6][i % 2], R = [1.05, .95][i % 2], tr = stem([0, -.2, 0], [0, h * .95, 0], 1, .06, seed), clusters: Cluster[] = [], n = 760;
    for (let k = 0; k < n; k++) { const t = ((k + r()) / n) ** 1.05, y = .35 + t * (h - .9), a = k * 2.39996 + gauss(r) * .3, q = R * Math.sin(Math.PI * clamp(.13 + t * .87) ** .75) ** .55 * (1 + .16 * noise(Math.cos(a) * 1.5, y * .8, Math.sin(a) * 1.5, seed)) * r.range(.66, .86); clusters.push({ p: [Math.cos(a) * q, y, Math.sin(a) * q], d: norm([Math.cos(a) * .32, 1, Math.sin(a) * .32]), c: [0, y - .2, 0], sway: .15 + .5 * t, s: r.range(.75, 1.1), rnd: r(), tile: r.int(3), roll: r.range(-.6, .6) }); }
    return { ...base(seed), chains: [{ p: tr, r: tr.map(p => .2 * (1 - p[1] / h) + .02), sw: tr.map(p => .5 * smooth(.3, 1, p[1] / h)) }], clusters, mid: [0, h * .4, 0], leaf: L('cypress'), bark: B('smooth'), flare: .3, density: .9, clumpSize: 1.5, lod2: 60, barkTex: .8, radial: .85, fold: .5, cardAspect: .8 };
  },
};
const spread = (r: Rng, n: number, reach: number) => { const a0 = r() * 6.2832; return Array.from({ length: n }, (_, i) => ({ a: a0 + (i / n) * 6.2832 + gauss(r) * .24, w: r.range(.2, .33), reach: reach * r.range(.5, 1.3) })); };
/** Turn a plant into its three meshes: every twig, fewer larger twigs, then clump cards. */
export function lods(P: Plant): Mesh[] {
  const lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9]; for (const c of P.clusters) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], c.p[k] - 1); hi[k] = Math.max(hi[k], c.p[k] + 1); } const can = new Canopy(lo, hi, clamp(Math.max(hi[0] - lo[0], hi[1] - lo[1]) / 26, .28, .75), 1);
  for (const c of P.clusters) for (const t of [.3, .7]) can.put(mad(c.p, c.d, c.s * t), c.s * c.s * P.cardAspect * P.density * .5);
  const r = rng(P.seed + 5), ao = (p: V) => .06 + .94 * can.sky(p) ** .8, aoBark = (p: V, n: V) => (.14 + .86 * can.sky(mad(p, n, .2), n)) * mix(.55, 1, smooth(-.05, .7, p[1]));
  const nrm = (out: V) => (p: V, f: V): V => { const g = norm(can.out(p)), q = norm(sub(p, P.mid)), s = Math.sign(dot(f, add(q, mul(g, .5)))) || 1; return norm(add(add(mul(q, P.radial), mul(g, .55)), add(mul(f, s * .3), add(mul(out, .25), [0, .12, 0])))); };
  const up = (c: Cluster): V => { const o = norm(sub(c.p, c.c)); let u: V = P.hang ? norm(add(norm([c.d[2] + o[0], .1, -c.d[0] + o[2]]), mul(o, .6))) : norm(add(add(mul(norm(sub(c.p, P.mid)), .55), mul(o, .35)), [0, P.lift * 2, 0])); u = norm(mad(u, c.d, -dot(u, c.d))); return rot(u, c.d, c.roll * (P.hang ? 1.6 : .85)); };
  const out: Mesh[] = [], order = P.clusters.map((c, i) => ({ c, k: rng(P.seed * 31 + i)() })).sort((a, b) => a.k - b.k).map(x => x.c), thick = P.chains[0].r[0];
  for (let lod = 0; lod < 3; lod++) {
    const m = new Mesh(); let ci = 0;
    for (const ch of P.chains) {
      ci++; const main = ch === P.chains[0], rm = Math.max(...ch.r), cut = [.0115, .036, .085][lod] * clamp(thick / .3, .35, 1.75); if (!main && rm < cut) continue; let e = ch.r.length; while (e > 2 && ch.r[e - 1] < cut * .8) e--;
      const s = simplify(ch.p.slice(0, e), ch.r.slice(0, e), [clamp(rm * .42, .022, .05), clamp(rm * .8, .09, .18), .3][lod]), sw = s.p.map(p => ch.sw[ch.p.indexOf(p)] ?? 0), sides = lod === 0 ? (main && P.roots ? 30 : rm > .3 ? 16 : rm > .16 ? 10 : rm > .08 ? 6 : rm > .05 ? 4 : 3) : lod === 1 ? (main && P.roots ? 12 : rm > .16 ? 6 : rm > .08 ? 4 : 3) : main ? 5 : 3;
      if (s.p[0][1] < .3) rings(s.p, s.r, sw, [[-.02, .025, .06, .11, .2, .34, .56, .9, 1.5, 2.6], [0, .06, .2, .55, 1.4], [.3, 1.4]][lod]);
      tube(m, s.p, s.r, { layer: P.bark, sides, tex: P.barkTex, sway: sw, ao: aoBark, flare: main ? P.flare : 0, lobes: rm > .12 && lod < 2 ? P.lobes : 0, lobeDepth: P.lobeDepth, seed: ci * 1.7 + P.seed, roots: main && P.roots && lod < 2 ? spread(rng(P.seed + 77), P.roots, P.reach ?? 1) : undefined, vOff: (ci * .37) % 1 });
    }
    const foot = thick * (1 + P.flare * 1.35);
    if (lod < 2 && P.litter) skirt(m, LEAF_LAYERS.indexOf('litter'), P.litter[0], foot, P.litter[1], P.litter[2], P.seed, lod);
    m.split = m.idx.length;
    if (lod < 2) { const n = lod === 0 ? order.length : Math.round(order.length * KEEP); for (let i = 0; i < n; i++) { const c = order[i], s = c.s; card(m, c.p, c.d, up(c), { rank: i / order.length, layer: P.leaf, rect: flip(TILE[c.tile], c.rnd > .5), w: s * P.cardAspect, l: s, fold: lod ? 0 : P.fold, across: lod ? 1 : 2, normal: nrm(norm(sub(c.p, c.c))), ao, sway: Math.min(1, c.sway * .8 + .3), swayBase: c.sway * .8, rnd: c.rnd }); } }
    else {
      const cell = P.clumpSize * .62, g = new Map<string, Cluster[]>(); for (const c of P.clusters) { const q = mad(c.p, c.d, c.s * .5), k = `${Math.floor(q[0] / cell)},${Math.floor(q[1] / cell)},${Math.floor(q[2] / cell)}`, a = g.get(k); a ? a.push(c) : g.set(k, [c]); } const gs = [...g.values()].sort((a, b) => b.length - a.length).slice(0, P.lod2);
      for (const a of gs) { let q: V = [0, 0, 0], sw = 0; for (const c of a) { q = add(q, mad(c.p, c.d, c.s * .5)); sw += c.sway / a.length; } q = mul(q, 1 / a.length); const o = norm(add(sub(q, P.mid), mul(norm(can.out(q)), 2))), fill = clamp(a.length / (P.clusters.length / gs.length), .35, 1.6), s = P.clumpSize * mix(.72, 1.1, clamp(fill - .35)), f = norm(add(o, mul(onSphere(r), .55))); let d = norm(cross(f, onSphere(r))); if (P.hang) d = norm(add(mul(d, .5), [0, -1, 0])); card(m, mad(q, d, -s * .5), d, f, { anchor: q, layer: P.leaf, rect: flip(TILE[3], r.chance(.5)), w: s, l: s, normal: nrm(o), ao, sway: Math.min(1, sw * .8 + .2), rnd: r() }); }
    }
    out.push(m);
  }
  return out;
}
