/** Things a hider can turn into. The scooter is the real parked one; the others are close to what stands around campus. */
import * as THREE from 'three';
import type { Kit } from './kit';
import { PerPlayer, type Stage } from './stage';

export const DISGUISES = ['', 'bin', 'bush', 'scooter', 'sign'] as const;
export const LABELS = ['yourself', 'a bin', 'a bush', 'a scooter', 'a sign'] as const;

function build(k: Kit, s: Stage, what: (typeof DISGUISES)[number]): THREE.Object3D {
  const o = new THREE.Group(), add = (g: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => { const m = s.mesh(s.shape(g), s.paint(color), o); m.position.set(x, y, z); return m; };
  if (what === 'scooter' && k.g.vehicles.specs.scooter) { const p = k.g.vehicles.preview('scooter'); p.rotation.y = 0; o.add(p); return o; } // its materials belong to the vehicles system
  if (what === 'bin') { add(new THREE.CylinderGeometry(.27, .23, .86, 14), 0x35523f, 0, .43, 0); add(new THREE.CylinderGeometry(.3, .3, .07, 14), 0x22352a, 0, .89, 0); add(new THREE.BoxGeometry(.02, .12, .26), 0x11181a, .27, .72, 0); }
  else if (what === 'bush') for (const [x, y, z, r] of [[0, .42, 0, .5], [.3, .36, .2, .36], [-.28, .34, .22, .37], [.05, .36, -.34, .38], [-.12, .72, 0, .33]]) add(new THREE.IcosahedronGeometry(r, 1), r > .4 ? 0x3f6b35 : 0x4b7a3c, x, y, z);
  else if (what === 'sign') { add(new THREE.CylinderGeometry(.035, .035, 1.9, 8), 0x8a8f94, 0, .95, 0); add(new THREE.BoxGeometry(.03, .42, .6), 0x7d2a22, .04, 1.62, 0); add(new THREE.BoxGeometry(.032, .05, .42), 0xf3eee0, .045, 1.7, 0); add(new THREE.BoxGeometry(.032, .05, .3), 0xf3eee0, .045, 1.56, 0); }
  else { add(new THREE.BoxGeometry(1, .06, .16), 0x2b2f33, 0, .12, 0); add(new THREE.CylinderGeometry(.025, .025, 1.05, 8), 0x2b2f33, .45, .62, 0); add(new THREE.BoxGeometry(.04, .04, .45), 0x2b2f33, .42, 1.13, 0); } return o;
}

/** Shows disguised players as what they pretend to be, for everybody. */
export class Disguises {
  private shown: PerPlayer<THREE.Object3D>; private last = new Map<string, { x: number; z: number; h: number }>(); private bodies = new Set<THREE.Object3D>();
  constructor(private k: Kit) { this.shown = new PerPlayer(k.stage, key => { const o = build(k, k.stage, DISGUISES[+key.split('/')[1]] ?? 'bin'); k.stage.root.add(o); return o; }); }
  /** After everything has moved: hide the person, show the thing in the same place. */
  frame(worn: Map<string, number>) {
    const bodies = new Set<THREE.Object3D>();
    this.shown.update([...worn].filter(([, n]) => n > 0).map(([id, n]) => `${id}/${n}`), (o, key) => {
      const id = key.split('/')[0], p = this.k.person(id); if (!p) return false; p.object.getWorldPosition(o.position); p.object.visible = false; bodies.add(p.object);
      // A thing does not look around: it keeps its direction until it moves off.
      const at = o.position, l = this.last.get(id), moved = !l || Math.hypot(at.x - l.x, at.z - l.z) > .35; if (moved) this.last.set(id, { x: at.x, z: at.z, h: p.heading }); o.rotation.y = -(moved ? p.heading : l!.h); const v = Math.hypot(p.vel.x, p.vel.z); if (v > .4) o.position.y += Math.abs(Math.sin(this.k.g.time.now * 9)) * .12; return true;
    });
    for (const b of this.bodies) if (!bodies.has(b)) b.visible = true; this.bodies = bodies;
  }
  end() { for (const b of this.bodies) b.visible = true; this.bodies.clear(); }
}
