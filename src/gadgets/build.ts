/** Tiny modelling kit: parts with their own colour, roughness and metalness, merged into one geometry with one material. Models point along +X. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface Look { c: number; r?: number; m?: number }
export type V3 = [number, number, number];
export class Kit {
  private parts: THREE.BufferGeometry[] = []; private M = new THREE.Matrix4();
  add(g: THREE.BufferGeometry, k: Look, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1): this {
    const q = g.index ? g.toNonIndexed() : g.clone(); for (const n of Object.keys(q.attributes)) if (n !== 'position' && n !== 'normal') q.deleteAttribute(n); const n = q.getAttribute('position').count, col = new Float32Array(n * 3), rm = new Float32Array(n * 2), c = new THREE.Color(k.c); for (let i = 0; i < n; i++) { c.toArray(col, i * 3); rm[i * 2] = k.r ?? .5; rm[i * 2 + 1] = k.m ?? 0; } q.setAttribute('color', new THREE.BufferAttribute(col, 3)); q.setAttribute('rm', new THREE.BufferAttribute(rm, 2));
    const s: V3 = typeof scale === 'number' ? [scale, scale, scale] : scale; q.applyMatrix4(this.M.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...s))); this.parts.push(q); return this;
  }
  /** A finished model as a part of another one, colours kept. */ join(g: THREE.BufferGeometry, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]) { this.parts.push(g.clone().applyMatrix4(this.M.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(1, 1, 1)))); return this; }
  /** Box with chamfered edges. */ box(x: number, y: number, z: number, k: Look, at?: V3, rot?: V3, bevel = Math.min(x, y, z) * .16) { const s = new THREE.Shape(), a = x / 2 - bevel, b = y / 2 - bevel; s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(.0005, z - bevel * 2), bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 1 }); g.translate(0, 0, -(z - bevel * 2) / 2); return this.add(g, k, at, rot); }
  /** Turned part along X from [x, radius] pairs. */ turn(pts: [number, number][], k: Look, at?: V3, rot?: V3, seg = 20) { const g = new THREE.LatheGeometry(pts.map(([x, r]) => new THREE.Vector2(Math.max(r, 1e-4), x)), seg); g.rotateZ(-Math.PI / 2); return this.add(g, k, at, rot); }
  /** Rod along X. */ rod(r: number, l: number, k: Look, at?: V3, rot?: V3, seg = 12, r2 = r) { const g = new THREE.CylinderGeometry(r2, r, l, seg); g.rotateZ(-Math.PI / 2); return this.add(g, k, at, rot); }
  ball(r: number, k: Look, at?: V3, scale?: V3, seg = 14) { return this.add(new THREE.SphereGeometry(r, seg, Math.ceil(seg * .7)), k, at, undefined, scale ?? 1); }
  ring(R: number, r: number, k: Look, at?: V3, rot: V3 = [0, Math.PI / 2, 0], seg = 22) { return this.add(new THREE.TorusGeometry(R, r, 6, seg), k, at, rot); }
  hose(pts: V3[], r: number, k: Look, seg = 18) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, 7), k); }
  done(): THREE.BufferGeometry { const g = mergeGeometries(this.parts)!; for (const p of this.parts) p.dispose(); this.parts = []; g.computeBoundingSphere(); return g; }
}
/** Shared by every model: vertex colour plus roughness and metalness per part. */
export function kitMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }); m.name = 'gadget'; m.customProgramCacheKey = () => 'gadget:kit'; m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 rm; varying vec2 vRm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRm = rm;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRm;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRm.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRm.y;'); }; return m;
}
