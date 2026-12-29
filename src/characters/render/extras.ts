/** Small things around people: contact shadows under the feet, a phone or a cup in the hand. One instanced draw each. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Person } from '../person';
import { SIDE } from '../rig/skeleton';

const HAND = SIDE.map(s => s.hand);

const m = new THREE.Matrix4(), t = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
export class Extras {
  readonly group = Object.assign(new THREE.Group(), { name: 'people extras' }); private blobs: THREE.InstancedMesh; private phone: THREE.InstancedMesh; private cup: THREE.InstancedMesh; private book: THREE.InstancedMesh; private box: THREE.InstancedMesh;
  constructor() {
    const n = 32, d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const x = (i % n + .5) / n * 2 - 1, y = ((i / n | 0) + .5) / n * 2 - 1, r = Math.hypot(x, y); d[i * 4 + 3] = 255 * Math.pow(Math.max(0, 1 - r), 1.6); } const tex = new THREE.DataTexture(d, n, n); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const blob = new THREE.MeshBasicMaterial({ color: 0x000000, map: tex, transparent: true, opacity: .62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); this.blobs = this.make(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blob, 96); this.blobs.renderOrder = 1; this.blobs.name = 'contact shadows';
    const paint = (g: THREE.BufferGeometry, c: number) => { const k = new THREE.Color(c), a = new Float32Array(g.getAttribute('position').count * 3); for (let i = 0; i < a.length; i += 3) a.set([k.r, k.g, k.b], i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const glass = new THREE.PlaneGeometry(.142, .066).rotateY(Math.PI).translate(0, 0, -.0046), body = new THREE.BoxGeometry(.15, .073, .008); this.phone = this.make(mergeGeometries([paint(body, 0x17181b), paint(glass, 0x9fb8cc)])!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .28 }), 16); this.phone.castShadow = true;
    this.cup = this.make(mergeGeometries([paint(new THREE.CylinderGeometry(.04, .029, .115, 20).toNonIndexed(), 0xe6ddcb), paint(new THREE.CylinderGeometry(.0425, .0425, .012, 20).translate(0, .062, 0).toNonIndexed(), 0x35302b), paint(new THREE.CylinderGeometry(.0385, .034, .05, 20, 1, true).translate(0, -.004, 0).scale(1.03, 1, 1.03).toNonIndexed(), 0x8a5a36)])!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 }), 16); this.cup.castShadow = true;
    const leaf = (s: number, h: number, up: number, c: number) => paint(new THREE.BoxGeometry(.215 + h, .009, .145 + h).translate(0, up, s * (.0725 + h / 2)).rotateX(-s * .2), c), page = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }); this.book = this.make(mergeGeometries([leaf(1, .012, -.008, 0x6b2a2a), leaf(-1, .012, -.008, 0x6b2a2a), leaf(1, 0, 0, 0xd9d3c4), leaf(-1, 0, 0, 0xd9d3c4)])!, page, 16);
    this.box = this.make(mergeGeometries([paint(new THREE.BoxGeometry(.33, .27, .42), 0xa67c4e), paint(new THREE.BoxGeometry(.332, .272, .052), 0xc2a272), paint(new THREE.BoxGeometry(.09, .004, .13).translate(.07, .136, .11), 0xdcd8ce)])!, page, 16); this.box.castShadow = this.book.castShadow = true;
  }
  private make(g: THREE.BufferGeometry, mat: THREE.Material, n: number) { const o = new THREE.InstancedMesh(g, mat, n); o.frustumCulled = false; o.count = 0; o.receiveShadow = true; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(o); return o; }
  begin() { this.blobs.count = this.phone.count = this.cup.count = this.book.count = this.box.count = 0; }
  /** Soft shade under each foot and a wider one under the body. */
  shade(c: Person, near: boolean) {
    const d = c.drive, b = this.blobs, put = (x: number, y: number, z: number, w: number, l: number, h: number) => { if (b.count >= 96) return; m.compose(p.set(x, y + .012, z), q.setFromAxisAngle(up, -h), s.set(l, 1, w)); b.setMatrixAt(b.count++, m); }; if (c.vehicle || c.swimming || !c.anim) return; const P = c.anim.body.p, C = Math.cos(d.h) * c.scale, S = Math.sin(d.h) * c.scale, up_ = c.grounded ? 0 : 1; if (up_ && !c.down) return;
    if (c.down) { put(d.x + P[0] * C - P[2] * S, d.y, d.z + P[0] * S + P[2] * C, 1, 1.4, d.h); return; } put(d.x + P[0] * C - P[2] * S, d.y, d.z + P[0] * S + P[2] * C, .85, .95, d.h);
    if (near) for (const i of [46, 50]) { const x = P[i * 3] + .06, y = P[i * 3 + 1], z = P[i * 3 + 2], lift = y - .1; if (lift < .12) put(d.x + x * C - z * S, d.y + lift * .5, d.z + x * S + z * C, .26 * (1 - lift * 3), .46 * (1 - lift * 3), d.h); }
  }
  prop(c: Person) {
    const k = c.anim?.prop; if (!k) return; if (k === 'camera' || k === 'book' || k === 'box') { // between both hands
      const o = k === 'camera' ? this.phone : k === 'book' ? this.book : this.box, d = c.drive, P = c.anim!.body.p; if (o.count >= 16 || (k === 'box' && c.kind === 'player')) return; const a = HAND[0] * 3, b = HAND[1] * 3, [ox, oy, tilt] = k === 'camera' ? [.03, .085, 0] : k === 'book' ? [.075, .035, .5] : [.13, .06, 0];
      m.compose(p.set(d.x, d.y, d.z), q.setFromAxisAngle(up, -d.h), s.setScalar(c.scale)); if (k === 'camera') t.set(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1); else t.makeRotationZ(tilt); t.setPosition((P[a] + P[b]) / 2 + ox, (P[a + 1] + P[b + 1]) / 2 + oy, (P[a + 2] + P[b + 2]) / 2); m.multiply(t); o.setMatrixAt(o.count++, m); return;
    } const h = c.bone('handR'), o = k === 'phone' ? this.phone : this.cup; if (o.count >= 16) return; h.updateWorldMatrix(true, false); if (k === 'phone') t.makeRotationZ(.25).setPosition(.085, .012, -.032); else t.makeRotationZ(-.15).setPosition(.075, .03, -.042); m.multiplyMatrices(h.matrixWorld, t); o.setMatrixAt(o.count++, m); }
  end() { for (const o of [this.blobs, this.phone, this.cup, this.book, this.box]) { o.visible = o.count > 0; if (o.visible) o.instanceMatrix.needsUpdate = true; } }
}
