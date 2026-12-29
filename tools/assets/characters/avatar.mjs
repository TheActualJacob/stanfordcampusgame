/** Rocketbox FBX → welded mesh on our skeleton, in game axes and metres. */
import fs from 'node:fs'; import * as THREE from 'three'; import { loadFbx } from './fbx.mjs'; import { RAW } from './config.mjs'; import { BONES, TURN, boneOf } from './skeleton.mjs';
export const PARTS = { body: 0, head: 1, opacity: 2 }; // anything else (hat, helmet, glasses, stethoscope, belt kit) = 3
const partName = m => m.replace(/^[fm]\d+[a-z]?_/i, '').replace(/^A_/, '');
export function readAvatar(id, drop = []) {
  const dir = `${RAW}people/${id}/`, files = fs.readdirSync(dir), o = loadFbx(dir + files.find(f => f.endsWith('.fbx'))); o.updateMatrixWorld(true);
  let mesh; o.traverse(x => { if (x.isSkinnedMesh) mesh = x; }); const g = mesh.geometry, names = [].concat(mesh.material).map(m => partName(m.name)), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, J = g.attributes.skinIndex, W = g.attributes.skinWeight;
  const kind = names.map(k => PARTS[k] ?? 3), extra = [...new Set(names.filter(k => PARTS[k] === undefined && !drop.includes(k)))];
  const map = mesh.skeleton.bones.map(b => boneOf(b.name)), at = {}; o.traverse(x => { if (x.isBone || !at[x.name]) at[x.name] = x; });
  // bake the mesh exactly as the skeleton stands
  const M = mesh.skeleton.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix)), v = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), nm = new THREE.Matrix3();
  const key = new Map(), verts = [], tris = [[], [], [], []], groups = g.groups.length ? g.groups : [{ start: 0, count: P.count, materialIndex: 0 }];
  for (const q of groups) {
    const name = names[q.materialIndex]; if (drop.includes(name)) continue; const k = kind[q.materialIndex];
    for (let i = q.start; i < q.start + q.count; i++) {
      const p = new THREE.Vector3(), no = new THREE.Vector3(), w = {}; let s = 0; v.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i);
      for (let c = 0; c < 4; c++) { const x = W.getComponent(i, c); if (!x) continue; const j = J.getComponent(i, c); s += x; p.addScaledVector(t.copy(v).applyMatrix4(M[j]), x); no.addScaledVector(t.copy(n).applyMatrix3(nm.setFromMatrix4(M[j])), x); w[map[j]] = (w[map[j]] ?? 0) + x; }
      p.divideScalar(s * 100).applyQuaternion(TURN); no.normalize().applyQuaternion(TURN); const ws = Object.entries(w).map(([b, x]) => [+b, x / s]).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const uv = [U.getX(i), 1 - U.getY(i)], h = `${k}|${p.toArray().map(x => Math.round(x * 5e3))}|${no.toArray().map(x => Math.round(x * 24))}|${uv.map(x => Math.round(x * 4096))}`; let r = key.get(h); if (r === undefined) { key.set(h, (r = verts.length)); verts.push({ p, n: no, uv, w: ws, k, name }); } tris[k].push(r);
    }
  }
  for (const T of tris) for (let i = T.length - 3; i >= 0; i -= 3) if (T[i] === T[i + 1] || T[i + 1] === T[i + 2] || T[i] === T[i + 2]) T.splice(i, 3);
  return { id, dir, files, verts, tris, extra, rest: { q: BONES.map(b => at[b[2]].getWorldQuaternion(new THREE.Quaternion()).premultiply(TURN)), p: BONES.map(b => at[b[2]].getWorldPosition(new THREE.Vector3()).multiplyScalar(.01).applyQuaternion(TURN)) } };
}
