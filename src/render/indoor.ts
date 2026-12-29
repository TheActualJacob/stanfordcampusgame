import * as THREE from 'three';
let paint: THREE.MeshBasicMaterial | null = null;
/** Light for interiors: a warm room with bright ceiling panels and a tall window wall, baked once into an environment map. A `dry` run only starts its programs. */
export function bakeIndoor(p: THREE.PMREMGenerator, dry = false): THREE.Texture | null {
  const wall = (paint ??= new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true })); // one material, so one program
  const s = new THREE.Scene(), room = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 14), wall), g = room.geometry, n = g.attributes.normal, c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) { const up = n.getY(i), col = up > .5 ? [.42, .36, .29] : up < -.5 ? [.2, .165, .13] : [.36, .325, .28]; c.set(col.map(v => v * 1.15), i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); s.add(room); // back faces: a normal pointing up is the ceiling
  const panel = (w: number, h: number, x: number, y: number, z: number, rx: number, ry: number, col: [number, number, number]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wall); m.geometry.setAttribute('color', new THREE.Float32BufferAttribute([...col, ...col, ...col, ...col], 3)); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); s.add(m); };
  for (const x of [-2.6, 2.6]) for (const z of [-4.4, 0, 4.4]) panel(1.3, 2.4, x, 2.45, z, Math.PI / 2, 0, [9, 8, 6.6]); panel(8, 3, -4.95, .3, 0, 0, Math.PI / 2, [2.1, 2.4, 2.8]);
  const t = p.fromScene(s, 0, .1, 40); if (dry) t.dispose(); else { wall.dispose(); paint = null; } s.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); }); return dry ? null : t.texture;
}
