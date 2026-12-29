/** The player's own vehicles, parked in the bays of the garage. Models only: they are not driven in here, the menu at the bench brings one to the kerb. */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Game } from '../core/types';
import type { Own } from './plan';

export class Fleet {
  private group = new THREE.Group(); private cols: RAPIER.Collider[] = []; private key = '';
  constructor(private g: Game) { this.group.name = 'garage vehicles'; this.group.userData.noProbe = true; }
  open(root: THREE.Object3D, origin: THREE.Vector3, bays: { x: number; z: number; h: number }[], own: Own) {
    const key = JSON.stringify(own.vehicles); if (key === this.key && this.group.parent === root) return; this.clear(); this.key = key; root.add(this.group); const { g } = this;
    // large ones get a bay each, small ones share the last
    const list = own.vehicles.filter(v => g.vehicles.specs[v.spec]).sort((a, b) => g.vehicles.specs[b.spec].size[0] - g.vehicles.specs[a.spec].size[0]), small = list.filter(v => g.vehicles.specs[v.spec].size[0] < 2.4), big = list.filter(v => !small.includes(v)).slice(0, small.length ? bays.length - 1 : bays.length); const put = (v: Own['vehicles'][number], x: number, z: number, h: number) => { const s = g.vehicles.specs[v.spec]; let o: THREE.Object3D; try { o = g.vehicles.preview(v.spec, v.color); } catch { return; } o.position.set(x, 0, z); o.rotation.y = -h; this.group.add(o); this.cols.push(g.physics.addBox({ x: x + origin.x, y: s.size[1] / 2 + origin.y, z: z + origin.z }, { x: s.size[0] / 2, y: s.size[1] / 2, z: s.size[2] / 2 }, -h, { kind: 'static', name: 'interior', surface: 'metal' })); };
    big.forEach((v, i) => { const b = bays[i], out = b.h ? -1 : 1, off = 2.55 - g.vehicles.specs[v.spec].size[0] / 2; put(v, b.x - out * Math.max(-.9, off * .6), b.z, b.h); }); const b = bays[Math.min(big.length, bays.length - 1)]; small.slice(0, 5).forEach((v, i) => put(v, b.x - (b.h ? -.9 : .9), b.z - 1.15 + i * .62, b.h));
  }
  clear() { for (const c of this.cols) this.g.physics.removeCollider(c); this.cols = []; for (const o of [...this.group.children]) { this.group.remove(o); (o as { model?: { dispose?(): void } }).model?.dispose?.(); } this.group.removeFromParent(); this.key = ''; }
}
