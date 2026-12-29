/** Simple things a game puts into the world: corner cones, coloured pads, markers over heads, ice, flags. All of it disappears with the game. */
import * as THREE from 'three';
import type { Game } from '../../core/types';
import type { NetGameField } from '../api';
import { toWorld } from './fields';

export const TEAM = [{ name: 'Orange', color: 0xf28c28, css: '#f28c28' }, { name: 'Blue', color: 0x2f8fd8, css: '#2f8fd8' }] as const;
const m4 = new THREE.Matrix4();

export class Stage {
  readonly root = new THREE.Group(); private trash: { dispose(): void }[] = []; private mats = new Map<string, THREE.MeshStandardMaterial>();
  constructor(private g: Game) { this.root.name = 'net-game'; g.scene.add(this.root); }
  ground(x: number, z: number) { return this.g.physics.groundY(x, z) ?? this.g.map.height(x, z); }
  paint(color: number, o: { glow?: number; opacity?: number } = {}): THREE.MeshStandardMaterial {
    const k = `${color}/${o.glow ?? 0}/${o.opacity ?? 1}`; let m = this.mats.get(k); if (m) return m;
    m = new THREE.MeshStandardMaterial({ color, roughness: .7, emissive: color, emissiveIntensity: o.glow ?? 0, transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1, depthWrite: (o.opacity ?? 1) >= 1 }); this.mats.set(k, m); this.trash.push(m); return m;
  }
  shape<T extends THREE.BufferGeometry>(g: T): T { this.trash.push(g); return g; }
  mesh(g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = this.root): THREE.Mesh { const o = new THREE.Mesh(g, m); o.castShadow = true; parent.add(o); return o; }
  remove(o: THREE.Object3D) { o.removeFromParent(); }

  /** Little cones around the edge. */
  fence(f: NetGameField, color = 0xf28c28) {
    const at: { x: number; z: number }[] = []; if (!f.w) for (let i = 0, n = Math.round(f.l * .8); i < n; i++) at.push({ x: f.x + Math.cos((i / n) * 2 * Math.PI) * f.l, z: f.z + Math.sin((i / n) * 2 * Math.PI) * f.l });
    else for (const [len, side, along] of [[f.l, f.w, true], [f.w, f.l, false]] as const) for (let i = 0, n = Math.round((len * 2) / 7); i <= n; i++) for (const s of [-1, 1]) { const t = -len + (i / n) * 2 * len; at.push(along ? toWorld(f, t, s * side) : toWorld(f, s * side, t)); }
    const c = new THREE.InstancedMesh(this.shape(new THREE.ConeGeometry(.16, .42, 8)), this.paint(color), at.length); at.forEach((p, i) => c.setMatrixAt(i, m4.makeTranslation(p.x, this.ground(p.x, p.z) + .21, p.z))); c.castShadow = true; c.computeBoundingSphere(); this.root.add(c);
  }
  /** A flat ring on the ground that follows the slope well enough. */
  pad(x: number, z: number, r: number, color: number): THREE.Mesh { const o = this.mesh(this.shape(new THREE.RingGeometry(r - .35, r, 40).rotateX(-Math.PI / 2)), this.paint(color, { glow: .35, opacity: .8 })); o.castShadow = false; o.position.set(x, this.ground(x, z) + .08, z); return o; }
  /** An arrow that floats above somebody. */
  arrow(color: number): THREE.Mesh { return this.mesh(this.shape(new THREE.ConeGeometry(.17, .34, 6).rotateX(Math.PI)), this.paint(color, { glow: .5 })); }
  ice(): THREE.Mesh { return this.mesh(this.shape(new THREE.BoxGeometry(.95, 1.95, .95)), this.paint(0xa9dcf5, { glow: .15, opacity: .5 })); }
  dispose() { this.root.removeFromParent(); this.root.traverse(o => { if (o instanceof THREE.InstancedMesh) o.dispose(); }); for (const t of this.trash) t.dispose(); this.trash = []; }
}
/** One object per player that needs one: made on demand, dropped when nobody asks for it any more. */
export class PerPlayer<T extends THREE.Object3D> {
  private all = new Map<string, T>(); constructor(private stage: Stage, private make: (id: string) => T) {}
  update(ids: Iterable<string>, place: (o: T, id: string) => boolean) { const want = new Set(ids); for (const [id, o] of this.all) if (!want.has(id)) { this.stage.remove(o); this.all.delete(id); } for (const id of want) { let o = this.all.get(id); if (!o) this.all.set(id, (o = this.make(id))); o.visible = place(o, id); } }
  get(id: string) { return this.all.get(id); }
}
