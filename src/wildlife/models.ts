/** Loads wildlife.bin: every animal in one vertex and one index buffer, with joints. Made by tools/assets/wildlife/build.ts. */
import { sendAway } from '../core/free';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Kind } from './rig';
export interface AnimalModel { id: string; kind: Kind; joints: number[]; info: Record<string, number>; /** first index and count, most detailed first */ lods: [number, number][]; shell: [number, number] | null }
export interface Models { list: AnimalModel[]; byId: Map<string, AnimalModel>; geometry: THREE.BufferGeometry; extra: any }
const STRIDE = 32;
export async function gunzip(url: string): Promise<Uint8Array> { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
export const header = (raw: Uint8Array) => { const n = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true); return { h: JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n))), at: 4 + n }; };
export async function loadModels(url: string): Promise<Models> {
  const raw = await gunzip(url); await MeshoptDecoder.ready; const { h, at } = header(raw), n: number = h.verts, vb = new Uint8Array(n * STRIDE), ib = new Uint32Array(h.indices);
  MeshoptDecoder.decodeVertexBuffer(vb, n, STRIDE, raw.subarray(at, at + h.v)); MeshoptDecoder.decodeIndexBuffer(new Uint8Array(ib.buffer), h.indices, 4, raw.subarray(at + h.v, at + h.v + h.i));
  const s = new Int16Array(vb.buffer), P = new Int16Array(n * 3), M = new Int16Array(n * 2), N = new Int8Array(n * 3), C = new Uint8Array(n * 4), U = new Int16Array(n * 2), J = new Uint8Array(n * 4), W = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { const o = i * STRIDE, a = o / 2; for (let k = 0; k < 4; k++) { if (k < 3) { P[i * 3 + k] = s[a + k]; N[i * 3 + k] = (vb[o + 8 + k] << 24) >> 24; } C[i * 4 + k] = vb[o + 12 + k]; J[i * 4 + k] = vb[o + 20 + k]; W[i * 4 + k] = vb[o + 24 + k]; } M[i * 2] = s[a + 3]; M[i * 2 + 1] = vb[o + 11]; U[i * 2] = s[a + 8]; U[i * 2 + 1] = s[a + 9]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); g.setAttribute('aMore', new THREE.BufferAttribute(M, 2)); g.setAttribute('aCol', new THREE.BufferAttribute(C, 4)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('aJoint', new THREE.BufferAttribute(J, 4)); g.setAttribute('aWeight', new THREE.BufferAttribute(W, 4, true)); g.setIndex(new THREE.BufferAttribute(ib, 1)); sendAway(g);
  return { list: h.models, byId: new Map(h.models.map((m: AnimalModel) => [m.id, m])), geometry: g, extra: h.extra };
}
