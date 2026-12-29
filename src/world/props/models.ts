import { sendAway } from '../../core/free'; import * as THREE from 'three'; import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
/** Index ranges [first, count] in the shared index buffer. */
export interface Lod { solid: [number, number]; glass: [number, number]; mesh: [number, number] }
export interface KindGeo { box: number[]; lods: Lod[] }
export interface Pool { geometry: THREE.BufferGeometry; kinds: Record<string, KindGeo>; bytes: number }
/** Unpacks props.bin (written by tools/assets/props/build.ts): every model and level of detail in one vertex and one index buffer. */
export async function loadPool(url: string): Promise<Pool> {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); let buf = await r.arrayBuffer(); { const u = new Uint8Array(buf, 0, 2); if (u[0] === 0x1f && u[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); } await MeshoptDecoder.ready; // gzipped on disk; a server may already have unpacked it
  const dv = new DataView(buf), hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))) as Record<string, { box: number[]; lods: { v: [number, number]; i: [number, number]; n: number; c: number; r: [number, number][] }[] }>, base = 8 + hl;
  let N = 0, I = 0; for (const k of Object.values(head)) for (const l of k.lods) { N += l.n; I += l.c; }
  const P = new Float32Array(N * 3), Q = new Int8Array(N * 4), U = new Int16Array(N * 2), C = new Uint8Array(N * 4), M = new Uint8Array(N * 4), T = new Uint8Array(N * 4), X = new Uint32Array(I), kinds: Record<string, KindGeo> = {}; let v0 = 0, i0 = 0;
  for (const [name, k] of Object.entries(head)) kinds[name] = { box: k.box, lods: k.lods.map(l => {
    if (!l.c) return { solid: [0, 0], glass: [0, 0], mesh: [0, 0] } as Lod;
    const V = new Uint8Array(l.n * 32), J = new Uint8Array(l.c * 4); MeshoptDecoder.decodeVertexBuffer(V, l.n, 32, new Uint8Array(buf, base + l.v[0], l.v[1])); MeshoptDecoder.decodeIndexSequence(J, l.c, 4, new Uint8Array(buf, base + l.i[0], l.i[1]));
    const f = new Float32Array(V.buffer), b = new Int8Array(V.buffer), s = new Int16Array(V.buffer), u = new Uint32Array(J.buffer);
    for (let i = 0; i < l.n; i++) { const o = v0 + i; P[o * 3] = f[i * 8]; P[o * 3 + 1] = f[i * 8 + 1]; P[o * 3 + 2] = f[i * 8 + 2]; for (let a = 0; a < 3; a++) Q[o * 4 + a] = b[i * 32 + 12 + a]; U[o * 2] = s[i * 16 + 8]; U[o * 2 + 1] = s[i * 16 + 9]; for (let a = 0; a < 4; a++) { C[o * 4 + a] = V[i * 32 + 20 + a]; M[o * 4 + a] = V[i * 32 + 24 + a]; T[o * 4 + a] = V[i * 32 + 28 + a]; } }
    for (let i = 0; i < l.c; i++) X[i0 + i] = u[i] + v0; const R = l.r.map(q => [q[0] + i0, q[1]] as [number, number]); v0 += l.n; i0 += l.c; return { solid: R[0], glass: R[1], mesh: R[2] };
  }) };
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 4, true)); g.setAttribute('aUv', new THREE.BufferAttribute(U, 2)); g.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aMat', new THREE.BufferAttribute(M, 4)); g.setAttribute('aTone', new THREE.BufferAttribute(T, 4, true));
  g.setIndex(new THREE.BufferAttribute(X, 1)); g.setDrawRange(0, 0); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); sendAway(g); return { geometry: g, kinds, bytes: buf.byteLength };
}
