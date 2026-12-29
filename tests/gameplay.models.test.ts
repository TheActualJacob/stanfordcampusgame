/** The small objects: every fine model has the size and place of the simple one it replaces, and is cheap to draw. */
import * as THREE from 'three'; import { describe, expect, it } from 'vitest'; import { FINE, fine } from '../src/gameplay/engine/models'; import { makeThing, THINGS } from '../src/gameplay/engine/things';
const box = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
describe('small objects', () => {
  it.each(FINE)('%s', kind => {
    const l = fine(kind)!, root = new THREE.Group(); root.add(...l); const a = box(root), b = box(makeThing(kind)), A = a.getSize(new THREE.Vector3()), B = b.getSize(new THREE.Vector3()); let tris = 0; for (const m of l) { tris += m.geometry.index!.count / 3; for (const v of m.geometry.attributes.position.array) expect(Number.isFinite(v)).toBe(true); }
    expect(l.length).toBeLessThan(5); expect(tris, `${kind} triangles`).toBeLessThan(kind === 'stage' || kind === 'leaves' ? 10000 : 5200); const big = Math.max(B.x, B.y, B.z); for (const k of ['x', 'y', 'z'] as const) { expect(Math.abs(A[k] - B[k]), `${kind} ${k}: ${A[k].toFixed(2)} instead of ${B[k].toFixed(2)}`).toBeLessThan(Math.max(0.12, big * 0.45)); expect(Math.abs(a.min[k] - b.min[k]), `${kind} starts at ${k} ${a.min[k].toFixed(2)} instead of ${b.min[k].toFixed(2)}`).toBeLessThan(Math.max(0.1, big * 0.35)); }
  });
  it('shares geometry between two of a kind, and not between colours', () => { expect(fine('cup')![0].geometry).toBe(fine('cup')![0].geometry); expect(fine('cup', 0xff0000)![0].geometry).not.toBe(fine('cup')![0].geometry); });
  it('what lies on the ground can be seen from above', () => { for (const k of ['target', 'rug', 'mat', 'tee', 'plank'] as const) { let up = 0, down = 0; for (const m of fine(k)!) { const P = m.geometry.attributes.position, I = m.geometry.index!; for (let i = 0; i < I.count; i += 3) { const [a, b, c] = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(P, I.getX(i + j))), n = b.sub(a).cross(c.sub(a)); if (n.y > 0) up += n.y; else down -= n.y; } } expect(up, k).toBeGreaterThan(down * 0.99); expect(up, k).toBeGreaterThan(0.5); } });
  it('covers everything that can be placed', () => { expect(THINGS.filter(k => !FINE.includes(k))).toEqual([]); });
});
