/** The small objects: every fine model has the size and place of the simple one it replaces, and is cheap to draw. */
import * as THREE from 'three'; import { describe, expect, it } from 'vitest'; import { FINE, fine } from '../src/gameplay/engine/models'; import { makeThing, THINGS } from '../src/gameplay/engine/things';
const box = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
describe('small objects', () => {
  it.each(FINE)('%s', kind => {
    const l = fine(kind)!, root = new THREE.Group(); root.add(...l); const a = box(root), b = box(makeThing(kind)), A = a.getSize(new THREE.Vector3()), B = b.getSize(new THREE.Vector3()); let tris = 0; for (const m of l) { tris += m.geometry.index!.count / 3; for (const v of m.geometry.attributes.position.array) expect(Number.isFinite(v)).toBe(true); }
    expect(l.length).toBeLessThan(5); expect(tris, `${kind} triangles`).toBeLessThan(kind === 'stage' || kind === 'leaves' ? 10000 : 5200); const big = Math.max(B.x, B.y, B.z); for (const k of ['x', 'y', 'z'] as const) { expect(Math.abs(A[k] - B[k]), `${kind} ${k}: ${A[k].toFixed(2)} instead of ${B[k].toFixed(2)}`).toBeLessThan(Math.max(0.12, big * 0.45)); expect(Math.abs(a.min[k] - b.min[k]), `${kind} starts at ${k} ${a.min[k].toFixed(2)} instead of ${b.min[k].toFixed(2)}`).toBeLessThan(Math.max(0.1, big * 0.35)); }
  });
  it('shares geometry between two of a kind, and not between colours', () => { expect(fine('cup')![0].geometry).toBe(fine('cup')![0].geometry); expect(fine('cup', 0xff0000)![0].geometry).not.toBe(fine('cup')![0].geometry); });
  it('covers most of what can be placed', () => { expect(THINGS.filter(k => !FINE.includes(k)).sort()).toEqual(['basket', 'dog', 'eyes', 'plank', 'target', 'tee']); });
});
