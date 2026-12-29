/**
 * Plants and litter come as square tiles of pre-placed items. Items are sorted by rank, so a far tile draws only the first part of the same tile and nothing pops.
 * Attributes: root (x, z in the tile 0..1, rank 0..1, random), position (x across, y along 0..1, z depth), shape (u, v, extra random, per-kind value).
 */
import * as THREE from 'three';
import { rng } from '../../../core/rng';

export interface TileGeometry { root: THREE.BufferAttribute; position: THREE.BufferAttribute; shape: THREE.BufferAttribute; index: THREE.BufferAttribute; /** indices per item */ per: number; count: number }
/** One item: vertices [x, y, z, u, v] and triangles. */
interface Item { verts: number[][]; tris: number[] }

export const BLADE: Item = { verts: [[-1, 0, 0, 0, 0], [1, 0, 0, 1, 0], [0, 1, 0, 0.5, 1]], tris: [0, 1, 2] };
export const TALL_BLADE: Item = { verts: [[-1, 0, 0, 0, 0], [1, 0, 0, 1, 0], [-0.78, 0.5, 0, 0, 0.5], [0.78, 0.5, 0, 1, 0.5], [0, 1, 0, 0.5, 1]], tris: [0, 1, 2, 2, 1, 3, 2, 3, 4] };
export const CARD: Item = { verts: [[-1, 0, 0, 0, 0], [1, 0, 0, 1, 0], [-1, 1, 0, 0, 1], [1, 1, 0, 1, 1]], tris: [0, 1, 2, 2, 1, 3] };
/** Lies on the ground, bent along the middle. */
export const LEAF: Item = { verts: [[-0.5, 0.3, -0.5, 0, 0], [0, 0, -0.5, 0.5, 0], [0.5, 0.3, -0.5, 1, 0], [-0.5, 0.3, 0.5, 0, 1], [0, 0, 0.5, 0.5, 1], [0.5, 0.3, 0.5, 1, 1]], tris: [0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5] };
export const FLAT_LEAF: Item = { verts: [[-0.5, 0.2, -0.5, 0, 0], [0.5, 0.2, -0.5, 1, 0], [-0.5, 0.2, 0.5, 0, 1], [0.5, 0.2, 0.5, 1, 1]], tris: [0, 2, 1, 1, 2, 3] };
export const PEBBLE: Item = { verts: [[0, 0.7, 0, 0, 1], [0.55, 0.1, 0.1, 0, 0], [0.12, 0.15, 0.5, 0, 0], [-0.5, 0.1, 0.18, 0, 0], [-0.2, 0.12, -0.48, 0, 0], [0.33, 0.12, -0.36, 0, 0]], tris: [0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 5, 4, 0, 1, 5] };
/** A cut blade lying on the ground. */
export const CLIPPING: Item = { verts: [[-0.5, 0.1, -0.1, 0, 0], [-0.5, 0.1, 0.1, 0, 0], [0.5, 0.3, 0, 0, 1]], tris: [0, 1, 2] };
/** Weed: broad leaves spreading from one root, some flat, some rising. */
export const ROSETTE: Item = (() => {
  const verts: number[][] = [], tris: number[] = [];
  for (let k = 0; k < 7; k++) { const a = k * 2.4, r = k % 3 === 0 ? 0.55 : 1, y = k % 3 === 0 ? 0.9 : 0.28, c = Math.cos(a), s = Math.sin(a), w = 0.17, o = verts.length; verts.push([c * 0.06, 0.02, s * 0.06, 0, 0], [c * r * 0.6 - s * w, y * 0.8, s * r * 0.6 + c * w, 0, 0.6], [c * r * 0.6 + s * w, y * 0.8, s * r * 0.6 - c * w, 1, 0.6], [c * r, y, s * r, 0.5, 1]); tris.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); }
  return { verts, tris };
})();
/** A thin stem with a shallow cup of four petals. */
export const FLOWER: Item = (() => {
  const verts: number[][] = [[-0.04, 0, 0, 0, 0], [0.04, 0, 0, 0, 0], [0, 0.93, 0, 0, 0]], tris = [0, 1, 2]; const c = verts.length; verts.push([0, 0.9, 0, 1, 0]);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, r = k % 2 ? 0.42 : 0.3; verts.push([Math.cos(a) * r, k % 2 ? 1.02 : 0.97, Math.sin(a) * r, 1, 1]); } for (let k = 0; k < 8; k++) tris.push(c, c + 1 + ((k + 1) % 8), c + 1 + k); return { verts, tris };
})();

/** n items spread evenly over a tile in rank order (R2 sequence with jitter), so that every prefix is also even. */
export function makeTile(item: Item, n: number, seed: number): TileGeometry {
  const rnd = rng(seed), V = item.verts.length, root = new Float32Array(n * V * 4), pos = new Float32Array(n * V * 3), shape = new Float32Array(n * V * 4), idx = new Uint32Array(n * item.tris.length);
  for (let i = 0; i < n; i++) {
    const j = Math.min(0.5, 0.9 / Math.sqrt(i + 1)); // as wide as the gaps of the prefix it completes, or the sequence shows as rows
    const x = (((0.5 + i * 0.7548776662466927) % 1) + (rnd() - 0.5) * j + 1) % 1, z = (((0.5 + i * 0.5698402909980532) % 1) + (rnd() - 0.5) * j + 1) % 1, a = rnd(), b = rnd(), c = rnd();
    for (let k = 0; k < V; k++) { const v = item.verts[k], o = i * V + k; root.set([x, z, i / n, a], o * 4); pos.set([v[0], v[1], v[2]], o * 3); shape.set([v[3], v[4], b, c], o * 4); }
    for (let k = 0; k < item.tris.length; k++) idx[i * item.tris.length + k] = i * V + item.tris[k];
  }
  return { root: new THREE.BufferAttribute(root, 4), position: new THREE.BufferAttribute(pos, 3), shape: new THREE.BufferAttribute(shape, 4), index: new THREE.BufferAttribute(idx, 1), per: item.tris.length, count: n };
}
