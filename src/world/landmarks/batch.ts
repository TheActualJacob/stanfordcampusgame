/** All fixed landmark geometry in one multi-draw mesh per material. The campus core is cut into cells; each cell has three versions (detailed, simple, plain) and shows one of them. Cells outside the view are skipped, in the shadow passes too. */
import * as THREE from 'three';
import type { Game } from '../../core/types';
import type { Builder, Slot } from './mesh';
import { CASTS, slotMaterial } from './materials';
import { partsOf } from './instances';
import { sendAwayBatch } from '../../core/free';

interface Cell { name: string; box: THREE.Box3; level: number; /** per mesh: instance number at each level, -1 if there is none */ parts: { mesh: THREE.BatchedMesh; id: number[] }[] }
/** Distance from the cell up to which each level is used, and how far past it before stepping down. */
const TO = [25, 125, Infinity], SLACK = 4;

export class Cells {
  readonly cells: Cell[] = []; readonly meshes: THREE.BatchedMesh[] = [];
  constructor(g: Game, parent: THREE.Object3D, built: Map<string, Builder[]>) {
    const per = new Map<Slot, { cell: Cell; geo: THREE.BufferGeometry; level: number }[]>();
    for (const [name, levels] of built) { const cell: Cell = { name, box: new THREE.Box3(), level: 2, parts: [] }; this.cells.push(cell); levels.forEach((b, level) => { for (const p of partsOf(b)) { cell.box.union(p.geo.boundingBox!); let l = per.get(p.slot); if (!l) per.set(p.slot, (l = [])); l.push({ cell, geo: p.geo, level }); } }); }
    for (const [slot, list] of per) {
      let nv = 0, ni = 0; for (const p of list) { nv += p.geo.getAttribute('position').count; ni += p.geo.index!.count; } const mesh = new THREE.BatchedMesh(list.length, nv, ni, slotMaterial(g, slot)); mesh.name = `lm-${slot}`; mesh.sortObjects = false; mesh.castShadow = CASTS[slot]; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.frustumCulled = false;
      for (const p of list) { const id = mesh.addInstance(mesh.addGeometry(p.geo)); p.geo.dispose(); let q = p.cell.parts.find(e => e.mesh === mesh); if (!q) p.cell.parts.push((q = { mesh, id: [-1, -1, -1] })); q.id[p.level] = id; mesh.setVisibleAt(id, p.level === 2); } sendAwayBatch(mesh); parent.add(mesh); this.meshes.push(mesh);
    }
  }
  /** `p` is the camera in campus-grid coordinates. */
  update(p: THREE.Vector3) { for (const c of this.cells) { const d = c.box.distanceToPoint(p); let l = 0; while (d > TO[l] + (c.level <= l ? SLACK : 0)) l++; if (l === c.level) continue; for (const q of c.parts) { if (q.id[c.level] >= 0) q.mesh.setVisibleAt(q.id[c.level], false); if (q.id[l] >= 0) q.mesh.setVisibleAt(q.id[l], true); } c.level = l; } }
  /** Triangles switched on now, before view culling. */
  triangles() { let n = 0; for (const c of this.cells) for (const { mesh, id } of c.parts) if (id[c.level] >= 0) n += mesh.getGeometryRangeAt(mesh.getGeometryIdAt(id[c.level]))!.count / 3; return n; }
  dispose() { for (const m of this.meshes) { m.dispose(); m.removeFromParent(); } }
}
