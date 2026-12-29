/** The whole city beyond the mid level: one BatchedMesh, one draw call, one instance per chunk that can be hidden on its own. */
import * as THREE from 'three';
import type { ChunkMesh } from './types';
import { chunkAt } from '../../core/streaming';
import { CHUNKS } from '../../core/mapdata';
import { sendAwayBatch } from '../../core/free';

export class FarField {
  private mesh: THREE.BatchedMesh | null = null; private at = new Map<number, number>(); private hidden = new Set<number>(); private count = new Map<number, number>(); /** Triangles of the chunks that show. */ tris = 0;
  constructor(private root: THREE.Object3D, private mat: THREE.Material) {}
  get ready() { return !!this.mesh; } get chunks() { return this.at.size; }
  build(parts: ChunkMesh[]) {
    const list = parts.filter(p => p.slots.length).sort((a, b) => a.key - b.key); let v = 0, i = 0; for (const p of list) { v += p.slots[0].position.length / 3; i += p.slots[0].index.length; } if (!list.length) return;
    const m = new THREE.BatchedMesh(list.length, v, i, this.mat); m.name = 'buildings-far'; m.sortObjects = false; m.receiveShadow = true; m.castShadow = false; const T = new THREE.Matrix4();
    for (const p of list) { const s = p.slots[0], q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(s.position, 3)); q.setAttribute('normal', new THREE.BufferAttribute(s.normal, 4, true)); q.setAttribute('color', new THREE.BufferAttribute(s.color, 4, true)); q.setIndex(new THREE.BufferAttribute(s.index, 1)); const c = chunkAt(p.key % CHUNKS, (p.key / CHUNKS) | 0), id = m.addInstance(m.addGeometry(q)); m.setMatrixAt(id, T.makeTranslation(c.x0, 0, c.z0)); this.at.set(p.key, id); this.count.set(p.key, p.tris); this.tris += p.tris; }
    m.frustumCulled = false; sendAwayBatch(m); this.mesh = m; for (const k of this.hidden) this.show(k, false); this.root.add(m);
  }
  show(key: number, on: boolean) { on ? this.hidden.delete(key) : this.hidden.add(key); const id = this.at.get(key); if (this.mesh && id !== undefined && this.mesh.getVisibleAt(id) !== on) { this.mesh.setVisibleAt(id, on); this.tris += (on ? 1 : -1) * this.count.get(key)!; } }
  dispose() { if (!this.mesh) return; this.root.remove(this.mesh); this.mesh.dispose(); this.mesh = null; this.at.clear(); }
}
