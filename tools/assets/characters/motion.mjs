/** Reads clips from both libraries into one form: per frame, world-space quaternion and position of each runtime bone (game axes, metres). */
import * as THREE from 'three'; import { NodeIO } from '@gltf-transform/core'; import { loadFbx } from './fbx.mjs'; import { RAW } from './config.mjs'; import { BONES, BODY, NODE, INDEX, PARENT, TURN } from './skeleton.mjs';
const Q = () => new THREE.Quaternion(), V = () => new THREE.Vector3();
const track = (tr, n, k, i, out) => { const t = tr[`${n}.${k}`]; if (!t) return false; const c = t.values, s = k === 'quaternion' ? 4 : 3, m = c.length / s, j = Math.min(i, m - 1) * s; out.fromArray(c, j); return true; };

/** Rocketbox .max.fbx → { n, fps, dur, q[f][b], p[f][b], root[f] } */
export function readRocketbox(name) {
  const o = loadFbx(`${RAW}anims/${name}.fbx`), a = o.animations.sort((x, y) => y.tracks.length - x.tracks.length)[0], tr = Object.fromEntries(a.tracks.map(t => [t.name, t])), n = Math.max(...a.tracks.map(t => t.times.length)), nodes = []; o.traverse(x => nodes.push(x)); const at = Object.fromEntries(nodes.map(x => [x.name, x]));
  const q = [], p = [], root = [], v = V();
  for (let f = 0; f < n; f++) {
    for (const x of nodes) { track(tr, x.name, 'position', f, x.position); track(tr, x.name, 'quaternion', f, x.quaternion); } o.updateMatrixWorld(true);
    const Fq = [], Fp = []; for (let b = 0; b < BODY; b++) { const x = at[NODE[b]]; if (!x) throw new Error(`${name}: no ${NODE[b]}`); Fq.push(x.getWorldQuaternion(Q()).premultiply(TURN)); Fp.push(x.getWorldPosition(V()).multiplyScalar(.01).applyQuaternion(TURN)); } q.push(Fq); p.push(Fp);
    track(tr, 'MotionExtractionHelper', 'position', f, v.set(0, 0, 0)); const h = V().copy(v).multiplyScalar(.01).applyQuaternion(TURN), hq = Q(); if (track(tr, 'MotionExtractionHelper', 'quaternion', f, hq)) { const fw = V().set(0, 0, 1).applyQuaternion(hq.clone().multiply(new THREE.Quaternion(-.5, -.5, -.5, .5).invert())); h.yaw = Math.atan2(fw.x, fw.z); } else h.yaw = 0; root.push(h);
  }
  return { n, fps: 30, dur: (n - 1) / 30, q, p, root };
}

// ── Quaternius: UE-style mannequin → our skeleton
const UE = { pelvis: 'pelvis', spine: 'spine_01', spine1: 'spine_02', chest: 'spine_03', neck: 'neck_01', head: 'Head' };
for (const [S, s] of [['L', 'l'], ['R', 'r']]) { Object.assign(UE, { [`clav${S}`]: `clavicle_${s}`, [`arm${S}`]: `upperarm_${s}`, [`fore${S}`]: `lowerarm_${s}`, [`hand${S}`]: `hand_${s}`, [`thigh${S}`]: `thigh_${s}`, [`calf${S}`]: `calf_${s}`, [`foot${S}`]: `foot_${s}`, [`toe${S}`]: `ball_${s}` }); for (const [k, g] of [['t', 'thumb'], ['i', 'index'], ['m', 'middle'], ['r', 'ring'], ['p', 'pinky']]) for (let j = 0; j < 3; j++) UE[`${k}${j}${S}`] = `${g}_0${j + 1}_${s}`; }
const docs = {};
async function ual(lib) { if (docs[lib]) return docs[lib]; const d = await new NodeIO().read(`${RAW}ual/UAL${lib}.glb`), nodes = d.getRoot().listNodes(), parent = new Map(); for (const x of nodes) for (const c of x.listChildren()) parent.set(c, x); return (docs[lib] = { d, nodes, parent, at: Object.fromEntries(nodes.map(x => [x.getName(), x])) }); }
/** Rest pose of our own skeleton (from the male reference avatar), game axes: world quats and positions. */
export function restPose(file) { const o = loadFbx(file); o.updateMatrixWorld(true); const at = {}; o.traverse(x => { if (x.isBone || !at[x.name]) at[x.name] = x; }); return { q: BONES.map(b => at[b[2]].getWorldQuaternion(Q()).premultiply(TURN)), p: BONES.map(b => at[b[2]].getWorldPosition(V()).multiplyScalar(.01).applyQuaternion(TURN)) }; }
const frame = (dir, up) => { const x = dir.clone().normalize(), z = V().crossVectors(x, up).normalize(), y = V().crossVectors(z, x); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); };
export async function readUal(lib, name, rest) {
  const { d, nodes, parent, at } = await ual(lib), anim = d.getRoot().listAnimations().find(a => a.getName() === name); if (!anim) throw new Error('no clip ' + name);
  const chan = new Map(); let end = 0; for (const c of anim.listChannels()) { const s = c.getSampler(), t = s.getInput().getArray(), v = s.getOutput().getArray(); end = Math.max(end, t[t.length - 1]); const n = c.getTargetNode(); if (!chan.has(n)) chan.set(n, {}); chan.get(n)[c.getTargetPath()] = { t, v, step: s.getInterpolation() === 'STEP' }; }
  const sample = (c, time, size, out) => { const { t, v } = c; let i = 0; while (i < t.length - 1 && t[i + 1] < time) i++; const j = Math.min(i + 1, t.length - 1), u = j === i ? 0 : THREE.MathUtils.clamp((time - t[i]) / (t[j] - t[i]), 0, 1); if (size === 4) out.fromArray(v, i * 4).slerp(Q().fromArray(v, j * 4), c.step ? 0 : u); else out.fromArray(v, i * 3).lerp(V().fromArray(v, j * 3), c.step ? 0 : u); };
  const pose = time => { const W = new Map(); const get = x => { let w = W.get(x); if (w) return w; const l = { q: Q().fromArray(x.getRotation()), p: V().fromArray(x.getTranslation()), s: x.getScale()[0] }, c = time === null ? null : chan.get(x); if (c?.rotation) sample(c.rotation, time, 4, l.q); if (c?.translation) sample(c.translation, time, 3, l.p); const P = parent.get(x) ? get(parent.get(x)) : null; w = P ? { q: P.q.clone().multiply(l.q), p: l.p.clone().multiplyScalar(P.s).applyQuaternion(P.q).add(P.p), s: P.s * l.s } : l; W.set(x, w); return w; };
    return { q: BONES.slice(0, BODY).map(b => TURN.clone().multiply(get(at[UE[b[0]]]).q)), p: BONES.slice(0, BODY).map(b => get(at[UE[b[0]]]).p.clone().applyQuaternion(TURN)) }; };
  const R = pose(null), up = V().set(0, 1, 0), fix = [];
  // how our rest pose must be turned, bone by bone, to stand like theirs
  const kid = b => { const s = b.slice(-1), k = { spine: 'spine1', spine1: 'chest', chest: 'neck', neck: 'head', [`clav${s}`]: `arm${s}`, [`arm${s}`]: `fore${s}`, [`fore${s}`]: `hand${s}`, [`thigh${s}`]: `calf${s}`, [`calf${s}`]: `foot${s}` }[b]; if (k) return k; const m = /^([timrp])([01])([LR])$/.exec(b); return m ? `${m[1]}${+m[2] + 1}${m[3]}` : null; };
  for (let b = 0; b < BODY; b++) {
    const n = BONES[b][0], s = n.slice(-1), dir = (X, a, c) => X.p[INDEX[c]].clone().sub(X.p[INDEX[a]]).normalize(); let A = Q();
    if (/^hand/.test(n)) { const f = X => frame(dir(X, n, `m0${s}`), dir(X, `p0${s}`, `i0${s}`)); A = f(R).multiply(f(rest).invert()); }
    else if (/^(foot|toe)/.test(n)) { const f = X => { const v = dir(X, `foot${s}`, `toe${s}`); v.y = 0; return Q().setFromUnitVectors(V().set(1, 0, 0), v.normalize()); }; A = f(R).multiply(f(rest).invert()); }
    else { const k = kid(n); if (k) A.setFromUnitVectors(dir(rest, n, k), dir(R, n, k)); else if (/2[LR]$/.test(n)) A = fix[b - 1].A.clone(); }
    fix.push({ A, m: R.q[b].clone().invert().multiply(A).multiply(rest.q[b]) });
  }
  const fps = 30, n = Math.max(2, Math.round(end * fps) + 1), hip = rest.p[0].y / R.p[0].y, q = [], p = [], root = []; void up;
  for (let f = 0; f < n; f++) { const P = pose(Math.min(end, f / fps)); q.push(P.q.map((x, b) => x.clone().multiply(fix[b].m))); const pel = P.p[0].clone().multiplyScalar(hip); p.push([pel]); const r = V(); r.yaw = 0; root.push(r); }
  // positions of the other bones by forward kinematics on our skeleton
  const off = BONES.slice(0, BODY).map((b, i) => (PARENT[i] < 0 ? null : rest.p[i].clone().sub(rest.p[PARENT[i]]).applyQuaternion(rest.q[PARENT[i]].clone().invert())));
  for (let f = 0; f < n; f++) for (let b = 1; b < BODY; b++) p[f][b] = off[b].clone().applyQuaternion(q[f][PARENT[b]]).add(p[f][PARENT[b]]);
  return { n, fps, dur: (n - 1) / fps, q, p, root };
}
