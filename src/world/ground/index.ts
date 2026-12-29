import * as THREE from 'three'; import { WORLD } from '../../core/mapdata'; import type { SystemFactory } from '../../core/types';
/** BASELINE: aerial photo draped on terrain. Replaced by the ground owner. */
const factory: SystemFactory = g => ({ id: 'ground', init() {
  const N = 640, s = WORLD.size, q = new THREE.PlaneGeometry(s, s, N, N).rotateX(-Math.PI / 2).translate(WORLD.x0 + s / 2, 0, WORLD.z0 + s / 2), p = q.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, g.map.height(p.getX(i), p.getZ(i)) - .02); q.computeVertexNormals();
  const m = new THREE.Mesh(q, new THREE.MeshStandardMaterial({ map: g.assets.tex('world/ground.webp', { srgb: true, repeat: false }), roughness: 1 })); m.receiveShadow = true; g.scene.add(m); } });
export default factory;
