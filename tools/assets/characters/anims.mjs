#!/usr/bin/env node
/** Bakes every clip of clips.mjs into public/assets/characters/anims.bin (gzip): JSON header, then per clip and bone the delta-coded 14-bit quaternions and hip positions. */
import fs from 'node:fs'; import zlib from 'node:zlib'; import * as THREE from 'three';
import { RAW, OUT } from './config.mjs'; import { CLIPS } from './clips.mjs'; import { BODY, INDEX, PARENT, BONES } from './skeleton.mjs'; import { readRocketbox, readUal, restPose } from './motion.mjs';
const only = process.argv.slice(2), rest = restPose(`${RAW}people/m01/Male_Adult_01.fbx`), hdr = { bones: BODY, clips: {} }, chunks = []; let off = 0;
const len = (P, a, b) => P[INDEX[a]].distanceTo(P[INDEX[b]]), smooth = x => x * x * (3 - 2 * x);
for (const [name, c] of Object.entries(CLIPS)) {
  if (only.length && !only.includes(name)) continue;
  const m = c.src ? readRocketbox(c.src) : await readUal(c.ual[0], c.ual[1], rest), i0 = Math.round((c.from ?? 0) * m.fps), i1 = Math.min(m.n - 1, Math.round((c.to ?? 1e9) * m.fps));
  let n = i1 - i0 + 1; const hip = len(m.p[0], 'thighL', 'calfL') + len(m.p[0], 'calfL', 'footL') + .1, L = [], P = [], up = new THREE.Vector3(0, 1, 0);
  for (let f = i0; f <= i1; f++) {
    const r = m.root[f], y = new THREE.Quaternion().setFromAxisAngle(up, -(r.yaw - m.root[i0].yaw)), l = []; for (let b = 0; b < BODY; b++) l.push((PARENT[b] < 0 ? y : m.q[f][PARENT[b]].clone().invert()).clone().multiply(m.q[f][b]).normalize()); L.push(l);
    const p = m.p[f][0].clone(); p.x -= r.x; p.z -= r.z; P.push(p.applyQuaternion(y).divideScalar(hip));
  }
  const a = m.root[i0], z = m.root[i1], dur = (n - 1) / m.fps, dist = Math.hypot(z.x - a.x, z.z - a.z), yaw = z.yaw - a.yaw, info = { fps: m.fps, loop: +!!c.loop };
  // feet: height above the lowest point of the clip and speed over the ground
  const feet = ['L', 'R'].map(s => { const T = m.p.slice(i0, i1 + 1).map(x => x[INDEX[`toe${s}`]]), H = m.p.slice(i0, i1 + 1).map(x => x[INDEX[`foot${s}`]]), lo = Math.min(...T.map(t => t.y)), la = Math.min(...H.map(t => t.y)); return T.map((t, i) => { const j = Math.min(n - 1, i + 1), k = Math.max(0, i - 1), dt = (j - k) / m.fps || 1, st = Math.hypot(T[j].x - T[k].x, T[j].z - T[k].z) / dt, sh = Math.hypot(H[j].x - H[k].x, H[j].z - H[k].z) / dt, lim = .35 + .28 * dist / dur; return (t.y - lo < .03 && st < lim) || (H[i].y - la < .035 && sh < lim); }); });
  if (c.loop) {
    let err = 0; for (let b = 0; b < BODY; b++) err = Math.max(err, L[0][b].angleTo(L[n - 1][b])); info.err = +(err * 57.3).toFixed(1);
    const w = Math.min(n - 1, Math.round(Math.max(.15, Math.min(.8, err * 1.2)) * m.fps)); if (err > .01) { const d = L[0].map((q, b) => L[n - 1][b].clone().invert().multiply(q)), dp = P[0].clone().sub(P[n - 1]); for (let k = 0; k <= w; k++) { const f = n - 1 - w + k, u = smooth(k / w); for (let b = 0; b < BODY; b++) L[f][b].multiply(new THREE.Quaternion().slerp(d[b], u)); P[f].addScaledVector(dp, u); } }
    L.pop(); P.pop(); feet.forEach(f => f.pop()); n--;
    if (dist > .4 || /sprint|sneak/.test(name)) { // start the cycle where the left foot lands
      const F = feet[0]; let s = F.findIndex((x, i) => x && !F[(i + n - 1) % n]); if (s < 0) { const dx = L.map((_, i) => m.p[i0 + i][INDEX.footL].x - m.root[i0 + i].x); s = dx.indexOf(Math.max(...dx)); } const rot = x => [...x.slice(s), ...x.slice(0, s)]; L.splice(0, n, ...rot(L)); P.splice(0, n, ...rot(P)); feet[0] = rot(feet[0]); feet[1] = rot(feet[1]); info.cycle = 1;
    }
  }
  if (dist > .02) info.speed = +(dist / dur / hip).toFixed(4); if (Math.abs(yaw) > .02) info.yaw = +yaw.toFixed(4); info.sec = +(c.loop ? n / m.fps : dur).toFixed(4);
  info.feet = feet[0].map((x, i) => +x + 2 * +feet[1][i]).join('');
  // store at the wanted rate
  const step = Math.max(1, Math.round(m.fps / (c.fps ?? 30))), keep = []; if (c.loop) { const k = Math.max(2, Math.round(n / step)); for (let i = 0; i < k; i++) keep.push(i * n / k); info.fps = +(k / info.sec).toFixed(4); } else { const k = Math.max(2, Math.round((n - 1) / step) + 1); for (let i = 0; i < k; i++) keep.push(i * (n - 1) / (k - 1)); info.fps = +((k - 1) / dur).toFixed(4); }
  const q = keep.map(x => { const i = Math.floor(x), j = c.loop ? (i + 1) % n : Math.min(n - 1, i + 1), u = x - i; return L[i].map((v, b) => v.clone().slerp(L[j][b], u)); }), p = keep.map(x => { const i = Math.floor(x), j = c.loop ? (i + 1) % n : Math.min(n - 1, i + 1); return P[i].clone().lerp(P[j], x - i); }), k = keep.length;
  const vals = new Int16Array(k * (BODY * 4 + 3)); let w = 0;
  for (let b = 0; b < BODY; b++) { for (let f = 0; f < k; f++) { const x = q[f][b], y = f ? q[f - 1][b] : null; if (y ? x.dot(y) < 0 : x.w < 0) x.set(-x.x, -x.y, -x.z, -x.w); } for (const e of ['x', 'y', 'z', 'w']) { let last = 0; for (let f = 0; f < k; f++) { const v = Math.round(q[f][b][e] * 8191); vals[w++] = v - last; last = v; } } }
  for (const e of ['x', 'y', 'z']) { let last = 0; for (let f = 0; f < k; f++) { const v = Math.round(p[f][e] * 8191); vals[w++] = v - last; last = v; } }
  info.n = k; info.o = off; off += vals.length; hdr.clips[name] = info; chunks.push(vals); console.log(name.padEnd(10), String(k).padStart(4), JSON.stringify({ ...info, feet: info.feet.slice(0, 60) }));
}
if (only.length) process.exit();
const all = new Int16Array(off); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; } const lo = Buffer.alloc(off), hi = Buffer.alloc(off); for (let i = 0; i < off; i++) { const v = (all[i] << 1) ^ (all[i] >> 15); lo[i] = v & 255; hi[i] = (v >> 8) & 255; }
const j = Buffer.from(JSON.stringify(hdr)), head = Buffer.alloc(8); head.writeUInt32LE(j.length, 0); head.writeUInt32LE(off, 4); const raw = Buffer.concat([head, j, lo, hi]), gz = zlib.gzipSync(raw, { level: 9 }); fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(OUT + 'anims.bin', gz);
console.log('clips', chunks.length, 'raw', (raw.length / 1e6).toFixed(2), 'MB, gzip', (gz.length / 1e6).toFixed(2), 'MB'); void BONES;
