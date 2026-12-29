/** One shadowless spotlight for the vehicle the player drives. It always exists (dark when unused), so materials never recompile. */
import * as THREE from 'three';
import type { Game } from '../core/types';
export class HeadBeam {
  private l = new THREE.SpotLight(0xfff1d6, 0, 70, .5, .55, 1.4); private f = new THREE.Vector3();
  constructor(private g: Game) { this.l.name = 'headlight'; g.scene.add(this.l, this.l.target); }
  update() {
    const v = this.g.player.char?.vehicle, l = this.l; if (!v || !v.lights?.head) { l.intensity = 0; return; }
    const o = v.object, f = this.f.set(1, 0, 0).applyQuaternion(o.quaternion); l.intensity = 260 * Math.max(.15, this.g.env.night); l.position.copy(o.position).addScaledVector(f, v.spec.size[0] * .5); l.position.y += Math.min(.9, v.spec.size[1] * .55); l.target.position.copy(l.position).addScaledVector(f, 20); l.target.position.y -= 1.6;
  }
  dispose() { this.g.scene.remove(this.l, this.l.target); }
}
