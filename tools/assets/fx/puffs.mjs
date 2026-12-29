/**
 * Smoke atlas: 4 variants x 16 frames of real 3D density, lit from six directions ("six-way" lightmaps), so one billboard reacts to the sun,
 * the sky, street lamps and headlights. Columns/rows: frame f of variant v sits at tile v*16+f of an 8x8 atlas.
 * Outputs (values stored as square roots): smoke_a = light from right, top, behind + opacity; smoke_b = left, below, front + heat.
 *   node tools/assets/fx/puffs.mjs [tile px]
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { makeNoise, clamp01, mix, smooth } from './noise.mjs';
const TILE = +(process.argv[2] || workerData?.tile || 144), N = TILE;

/** kind: thickness and shape of a variant over its life t = 0..1. */
const KIND = [
  { seed: 11, freq: 2.1, amp: [.8, 1.5], R: [.64, .8], sigma: [26, 3.4], soft: [.16, .5], squash: 1, cells: .95, warp: .2 }, // thick billows
  { seed: 47, freq: 1.75, amp: [.95, 1.6], R: [.64, .82], sigma: [20, 2.8], soft: [.2, .55], squash: 1, cells: .9, warp: .3 },
  { seed: 83, freq: 1.5, amp: [1.9, 2.5], R: [.5, .72], sigma: [5, 1.5], soft: [.6, 1.1], squash: 1, cells: 0, warp: .7, ridge: 1 }, // wisps: steam, exhaust, mist
  { seed: 129, freq: 2.7, amp: [.95, 1.5], R: [.66, .84], sigma: [9, 1.9], soft: [.35, .8], squash: .82, cells: .5, warp: .34 }, // dust
];
function render(v, f) {
  const K = KIND[v], t = f / 15, { perlin, cell } = makeNoise(K.seed), n = N, rho = new Float32Array(n * n * n), heat = new Float32Array(n * n * n), R = mix(...K.R, Math.sqrt(t)), amp = mix(...K.amp, t), soft = mix(...K.soft, t), sigma = mix(...K.sigma, Math.pow(t, .6)), spread = 1 + .55 * t, evolve = t * .85;
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let x = (i + .5) / n * 2 - 1, y = 1 - (j + .5) / n * 2, z = (k + .5) / n * 2 - 1; const r0 = Math.hypot(x, y / K.squash, z); if (r0 > .99) continue; const edge = smooth(.99, .78, r0);
    const sx = x / spread, sy = y / spread, sz = z / spread, wx = perlin(sx * 1.6 + 5, sy * 1.6 - evolve, sz * 1.6 + 9), wy = perlin(sx * 1.6 - 7, sy * 1.6 - evolve + 3, sz * 1.6 + 1), wz = perlin(sx * 1.6 + 2, sy * 1.6 - evolve + 8, sz * 1.6 - 4);
    x = sx + wx * K.warp; y = sy + wy * K.warp; z = sz + wz * K.warp; const F = K.freq, o = evolve * .5;
    let c = 0; if (K.cells > 0) c = .52 * cell(x * F + 3, y * F - o, z * F) + .3 * cell(x * F * 2.1, y * F * 2.1 - o * 1.7, z * F * 2.1 + 5) + .18 * cell(x * F * 4.3 + 1, y * F * 4.3 - o * 2.4, z * F * 4.3);
    let p = 0, a = .5, q = F * 1.05; for (let oct = 0; oct < 5; oct++) { const h = perlin(x * q + oct * 7.3, y * q - o * (1 + oct * .5), z * q); p += a * (K.ridge ? (.62 - 1.5 * Math.abs(h)) : h); q *= 2.05; a *= .52; }
    const b = mix(.5 + p * .75, c * 1.25 + p * .16, K.cells), d = (R - r0) / R * .95 + (b - .56) * amp - t * .1; if (d <= 0) continue;
    const at = (k * n + j) * n + i, m = smooth(0, soft, d) * edge; rho[at] = m * (.55 + .45 * clamp01(b * 1.4)); heat[at] = smooth(.02, .5, d - t * .35) * clamp01(1.25 - b * .9 + p * .5);
  }
  // six transmittance volumes, accumulated along each axis; two exponentials stand in for multiple scattering
  const ds = 2 / n, out = new Float32Array(n * n * 8), tau = new Float32Array(n * n * n), six = [], T = q => { const o = new Float32Array(q.length), s = sigma * .8; for (let i = 0; i < q.length; i++) o[i] = .62 * Math.exp(-q[i] * s) + .38 * Math.exp(-q[i] * s * .22); return o; };
  const sweep = (step, starts, len) => { for (const s of starts) { let a = 0, i = s; for (let q = 0; q < len; q++, i += step) { a += rho[i] * ds * .5; tau[i] = a; a += rho[i] * ds * .5; } } six.push(T(tau)); };
  const plane = (u, w, o) => { const a = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) a.push(i * u + j * w + o); return a; };
  const X = 1, Y = n, Z = n * n; sweep(-X, plane(Y, Z, n - 1), n); sweep(Y, plane(X, Z, 0), n); sweep(Z, plane(X, Y, 0), n); sweep(X, plane(Y, Z, 0), n); sweep(-Y, plane(X, Z, (n - 1) * Y), n); sweep(-Z, plane(X, Y, (n - 1) * Z), n); // right, top, behind, left, below, front
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let Tv = 1; const o = (j * n + i) * 8, L = [0, 0, 0, 0, 0, 0]; let e = 0; for (let k = n - 1; k >= 0; k--) { const at = (k * n + j) * n + i, q = rho[at]; if (q <= 0) continue; const a = 1 - Math.exp(-q * sigma * ds), w = Tv * a; for (let s = 0; s < 6; s++) L[s] += w * six[s][at]; e += w * heat[at]; Tv *= 1 - a; if (Tv < .003) break; }
    const A = 1 - Tv; for (let s = 0; s < 6; s++) out[o + s] = A > 1e-4 ? L[s] / A : 0; out[o + 6] = A > 1e-4 ? e / A : 0; out[o + 7] = A;
  }
  return out;
}
if (!isMainThread) { parentPort.on('message', ([v, f]) => { const o = render(v, f); parentPort.postMessage([v, f, o], [o.buffer]); }); }
else {
  const sharp = (await import('sharp')).default, dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../public/assets/fx'), S = TILE * 8, a = Buffer.alloc(S * S * 4), b = Buffer.alloc(S * S * 4), jobs = []; for (let v = 0; v < 4; v++) for (let f = 0; f < 16; f++) jobs.push([v, f]);
  const q = x => Math.round(Math.sqrt(clamp01(x)) * 255);
  const put = (v, f, o) => {
    // colour bleeds outwards so filtering at soft edges never pulls in black
    const n = TILE, fill = o.slice(); for (let it = 0; it < 10; it++) { const src = fill.slice(); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = (j * n + i) * 8; if (o[c + 7] > .004 || src[c + 5] > 0) continue; let w = 0; const s = [0, 0, 0, 0, 0, 0, 0]; for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const I = i + x, J = j + y; if (I < 0 || J < 0 || I >= n || J >= n) continue; const k = (J * n + I) * 8; if (src[k + 5] <= 0) continue; w++; for (let z = 0; z < 7; z++) s[z] += src[k + z]; } if (w) for (let z = 0; z < 7; z++) fill[c + z] = s[z] / w; } }
    const id = v * 16 + f, tx = (id % 8) * n, ty = Math.floor(id / 8) * n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = (j * n + i) * 8, k = ((ty + j) * S + tx + i) * 4, u = z => q(fill[c + z] > 0 ? fill[c + z] : .3); a[k] = u(0); a[k + 1] = u(1); a[k + 2] = u(2); a[k + 3] = Math.round(clamp01(o[c + 7]) * 255); b[k] = u(3); b[k + 1] = u(4); b[k + 2] = u(5); b[k + 3] = Math.max(1, q(fill[c + 6])); }
  };
  let left = jobs.length; const t0 = Date.now(); await new Promise(res => { for (let i = 0; i < Math.min(8, os.cpus().length - 2); i++) { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { tile: TILE } }), next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else w.terminate(); }; w.on('message', ([v, f, o]) => { put(v, f, o); if (!--left) res(); next(); }); w.on('error', e => { throw e; }); next(); } });
  const o = { quality: 72, alphaQuality: 72, smartSubsample: true, effort: 6, exact: true }, raw = { raw: { width: S, height: S, channels: 4 } }; const A = await sharp(a, raw).webp(o).toFile(dir + '/smoke_a.webp'), B = await sharp(b, raw).webp({ ...o, quality: 66, alphaQuality: 45 }).toFile(dir + '/smoke_b.webp'); console.log('smoke', S, (Date.now() - t0) / 1000 + ' s', A.size, B.size);
  if (process.argv[3]) { await sharp(a, raw).removeAlpha().png().toFile(process.argv[3] + '_a.png'); await sharp(b, raw).removeAlpha().png().toFile(process.argv[3] + '_b.png'); await sharp(a, raw).extractChannel(3).png().toFile(process.argv[3] + '_alpha.png'); }
}
