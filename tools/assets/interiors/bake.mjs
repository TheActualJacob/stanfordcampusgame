/**
 * Bakes the light of the interiors into public/assets/interiors/<room>.bin.
 *   node tools/assets/interiors/bake.mjs dorm office …   (no names = all)     env STALE=1 (only rooms whose geometry changed), RAYS=384 (rays per vertex and bounce), THREADS=6
 * Run it after every change to a room file: the light is stored per vertex, in the order the room code creates them. The game notices a stale file and
 * falls back to flat light with a warning.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import fs from 'node:fs'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { build, bundle, load } from './load.mjs'; import { albedo, CH, direct, gather, Scene, sunDir } from './trace.mjs';
const SELF = fileURLToPath(import.meta.url), BOUNCES = 4, STEP = .7;
/** Points inside the room at which people are lit: a grid, six directions each. */
function probes(plan) { const [a, b] = plan.box, n = [0, 1, 2].map(k => Math.max(2, Math.min(24, Math.round((b[k] - a[k]) / (k === 1 ? 1.1 : STEP)) + 1))), P = []; for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) P.push([x, y, z].map((i, k) => a[k] + (b[k] - a[k]) * (.06 + .88 * i / (n[k] - 1)))); return { n, P }; }
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

if (!isMainThread) {
  const { file, id, sab, rays, hours } = workerData, plan = await build(file, id), M = plan.mesh, sc = new Scene(M), alb = albedo(M), suns = hours.map(sunDir), nv = M.verts, pr = probes(plan), total = nv + pr.P.length * 6, E = new Float32Array(sab.E), D = new Float32Array(sab.D), next = new Float32Array(sab.X), bad = new Uint8Array(sab.bad), P = M.P, N = M.N;
  const at = i => (i < nv ? [[P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]] : [pr.P[((i - nv) / 6) | 0], DIRS[(i - nv) % 6]]);
  parentPort.on('message', m => {
    if (m === 'end') process.exit(0); const { job, from, to, last } = m;
    for (let i = from; i < Math.min(to, total); i++) { const [p, n] = at(i), o = i * CH; if (job === 'direct') { D.fill(0, o, o + CH); direct(sc, plan, suns, p, n, D, o, 1); } else { next.fill(0, o, o + CH); const k = gather(sc, alb, E, p, n, last ? rays : rays >> 1, next, o); if (last) bad[i] = k > .28 ? 1 : 0; } }
    parentPort.postMessage(1);
  });
} else {
  const file = await bundle(), { ROOMS, SUN_HOURS } = await load(file), want = process.argv.slice(2), rays = +(process.env.RAYS || 256), T = +(process.env.THREADS || 7), OUT = process.env.OUT || 'public/assets/interiors'; fs.mkdirSync(OUT, { recursive: true });
  for (const r of ROOMS) {
    if (want.length && !want.includes(r.id)) continue; const t0 = Date.now(), plan = await build(file, r.id), M = plan.mesh, nv = M.verts; if (process.env.STALE) try { const b = zlib.gunzipSync(fs.readFileSync(`${OUT}/${r.id}.bin`)), h = JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0))); if (h.verts === nv && h.sum === check(M)) { console.log(r.id, 'is up to date'); continue; } } catch { /* not baked yet */ } const pr = probes(plan), total = nv + pr.P.length * 6, sh = n => new SharedArrayBuffer(n), sab = { E: sh(total * CH * 4), D: sh(total * CH * 4), X: sh(total * CH * 4), bad: sh(total) }, E = new Float32Array(sab.E), D = new Float32Array(sab.D), X = new Float32Array(sab.X), bad = new Uint8Array(sab.bad);
    const pool = Array.from({ length: T }, () => new Worker(SELF, { workerData: { file, id: r.id, sab, rays, hours: [...SUN_HOURS] } })), run = (job, last = false) => new Promise((ok, no) => { let at = 0, busy = 0; const chunk = 400, feed = w => { if (at >= total) { if (!busy) ok(); return; } busy++; w.postMessage({ job, from: at, to: at + chunk, last }); at += chunk; }; for (const w of pool) { w.removeAllListeners('message'); w.removeAllListeners('error'); w.on('error', no); w.on('message', () => { busy--; feed(w); }); feed(w); } });
    await run('direct'); E.set(D); for (let b = 0; b < BOUNCES; b++) { const last = b === BOUNCES - 1; await run('gather', last); for (let i = 0; i < E.length; i++) E[i] = X[i] + D[i]; } for (const w of pool) w.postMessage('end');
    // The game adds the sun itself, with real shadows: keep only what bounced.
    for (let i = 0; i < total; i++) for (let s = 7; s < CH; s++) E[i * CH + s] = X[i * CH + s];
    // Vertices buried in something else take the light of their neighbours.
    const I = M.I; for (let pass = 0; pass < 6; pass++) { const sum = new Float32Array(nv * CH), cnt = new Uint16Array(nv); let left = 0; for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k]; if (!bad[a]) continue; for (const b of [I[i + (k + 1) % 3], I[i + (k + 2) % 3]]) if (!bad[b]) { cnt[a]++; for (let c = 0; c < CH; c++) sum[a * CH + c] += E[b * CH + c]; } } for (let a = 0; a < nv; a++) if (bad[a]) { if (cnt[a]) { for (let c = 0; c < CH; c++) E[a * CH + c] = sum[a * CH + c] / cnt[a]; bad[a] = 0; } else left++; } if (!left) break; }
    // Smooth what is left of the sampling noise along the surface, but not across edges or shadow lines.
    for (let pass = 0; pass < 3; pass++) { const sum = new Float32Array(nv * CH), cnt = new Float32Array(nv), N = M.N, luma = i => E[i * CH + 1] + E[i * CH + 4] * .3; for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3]; if (N[a * 3] * N[b * 3] + N[a * 3 + 1] * N[b * 3 + 1] + N[a * 3 + 2] * N[b * 3 + 2] < .9) continue; const la = luma(a), lb = luma(b), w = Math.exp(-(((la - lb) / (.12 * (la + lb) + 1e-4)) ** 2)); cnt[a] += w; cnt[b] += w; for (let c = 0; c < CH; c++) { sum[a * CH + c] += w * E[b * CH + c]; sum[b * CH + c] += w * E[a * CH + c]; } } for (let a = 0; a < nv; a++) if (cnt[a] > 0) { const f = Math.min(1, cnt[a] / 2) * .5; for (let c = 0; c < CH; c++) E[a * CH + c] = E[a * CH + c] * (1 - f) + sum[a * CH + c] / cnt[a] * f; } }
    // 16 bytes per vertex: sky rgb, accent | lamp rgb, spare | sun 8 hours. Square root steps, one range per group.
    const groups = [[0, 1, 2], [3, 4, 5], [6], [7, 8, 9, 10, 11, 12, 13, 14]], range = groups.map(g => { const v = []; for (let i = 0; i < nv; i += 3) for (const c of g) v.push(E[i * CH + c]); v.sort((a, b) => a - b); return Math.max(1e-4, v[Math.floor(v.length * .9985)] * 1.15); }), byte = (v, g) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, v) / range[g]) * 255))), planes = new Uint8Array(total * 15), put = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
    for (let i = 0; i < total; i++) put.forEach((c, k) => { planes[k * total + i] = byte(E[i * CH + c], c < 3 ? 0 : c < 6 ? 1 : c < 7 ? 2 : 3); });
    // red and blue as differences from green: rooms are mostly grey, so these planes are almost empty
    for (const k of [0, 3]) for (let i = 0; i < total; i++) { const g = planes[(k + 1) * total + i]; for (const q of [k, k + 2]) { let d = Math.round((planes[q * total + i] - g) / 4) * 4; while (g + d > 255) d -= 4; while (g + d < 0) d += 4; planes[q * total + i] = d & 255; } }
    for (let k = 7; k < 15; k++) for (let i = 0; i < total; i++) planes[k * total + i] = Math.min(252, Math.round(planes[k * total + i] / 4) * 4);
    const delta = new Uint8Array(planes.length); for (let k = 0; k < 15; k++) { let last = 0; for (let i = 0; i < total; i++) { const v = planes[k * total + i]; delta[k * total + i] = v - last; last = v; } }
    const head = Buffer.from(JSON.stringify({ v: 1, verts: nv, tris: M.tris, sum: check(M), range, grid: pr.n })), len = Buffer.alloc(4); len.writeUInt32LE(head.length); const bin = zlib.gzipSync(Buffer.concat([len, head, Buffer.from(delta.buffer)]), { level: 9 }); fs.writeFileSync(`${OUT}/${r.id}.bin`, bin);
    console.log(`${r.id}: ${nv} vertices, ${M.tris} triangles, ${pr.P.length} probes, ${(bin.length / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(1)} s, range ${range.map(v => v.toFixed(2))}`);
  }
  process.exit(0);
}
/** Fingerprint of the geometry, coarse enough to be the same in every browser. */
export function check(M) { let h = 7; for (let i = 0; i < M.P.length; i += 17) h = (Math.imul(h, 31) + Math.round(M.P[i] * 50)) | 0; return h; }
