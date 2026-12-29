import * as THREE from 'three'; import type { SystemFactory } from '../core/types';
/** BASELINE: flat daylight. Replaced by the env owner in the visual pass. */
const factory: SystemFactory = g => ({ id: 'env', init() { g.scene.background = new THREE.Color(0x9fc4e8); g.scene.fog = new THREE.Fog(0x9fc4e8, 400, 3500); const sun = new THREE.DirectionalLight(0xfff2dd, 3); sun.position.set(400, 800, 300); g.scene.add(sun, new THREE.HemisphereLight(0xbfd8ff, 0x8a7a5a, 1.4)); if (g.renderer) g.renderer.toneMapping = THREE.ACESFilmicToneMapping; } });
export default factory;
