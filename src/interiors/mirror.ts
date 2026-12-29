/** Real mirrors. The room is drawn once more from behind the glass, through a frustum that ends exactly at its frame. Only while the player is near and in front of it. */
import * as THREE from 'three';
import type { Game } from '../core/types';
import type { Plan, Portal } from './plan';
import { paneMaterial } from './surface';

interface Glass { p: Portal; mesh: THREE.Mesh; mat: THREE.ShaderMaterial; rt: THREE.WebGLRenderTarget; w: number; h: number; c: THREE.Vector3; n: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; seen: number }
export class Mirrors {
  private list: Glass[] = []; private cam = new THREE.PerspectiveCamera(); private e = new THREE.Vector3();
  constructor(private g: Game) { this.cam.matrixAutoUpdate = false; this.cam.name = 'mirror'; }
  build(plan: Plan, root: THREE.Object3D, origin: THREE.Vector3) {
    for (const p of plan.mirrors ?? []) { const w = Math.hypot(...p.u) * 2, h = Math.hypot(...p.v) * 2, k = (this.g.settings.quality === 'low' ? 380 : this.g.settings.quality === 'medium' ? 560 : 760) / Math.max(w, h), rt = new THREE.WebGLRenderTarget(Math.round(w * k), Math.round(h * k), { type: THREE.HalfFloatType, generateMipmaps: false }), geo = new THREE.PlaneGeometry(w, h), mat = paneMaterial(), u = new THREE.Vector3(...p.u).normalize(), v = new THREE.Vector3(...p.v).normalize(), n = new THREE.Vector3(...p.n).normalize(), mesh = new THREE.Mesh(geo, mat); mesh.matrixAutoUpdate = false; mesh.matrix.makeBasis(u, v, n).setPosition(...p.c); mesh.name = 'mirror'; mesh.userData.noProbe = true; root.add(mesh); const c = new THREE.Vector3(...p.c).add(origin), q = mat.uniforms; q.tView.value = rt.texture; q.uMid.value.copy(c); q.uFar.value = 0; q.uDirt.value = 0; q.uGain.value.set(.86, .9, .88);
      // clip position straight from the place on the glass
      q.uMat.value.set(-u.x * 2 / w, -u.y * 2 / w, -u.z * 2 / w, 0, v.x * 2 / h, v.y * 2 / h, v.z * 2 / h, 0, 0, 0, 0, 0, 0, 0, 0, 1); this.list.push({ p, mesh, mat, rt, w, h, c, n, u, v, seen: -99 }); }
  }
  /** After the camera has its final place for this frame. */
  draw() {
    const { g } = this, r = g.renderer; for (const q of this.list) {
      const e = this.e.copy(g.camera.position).sub(q.c), d = e.dot(q.n), x = e.dot(q.u), y = e.dot(q.v); if (d < .05 || Math.abs(x) > q.w / 2 + d * 2.4 + 1) continue; if (g.time.frame - q.seen < (g.settings.quality === 'low' ? (d < 3 ? 2 : 60) : d < 4.5 ? 1 : d < 8 ? 4 : 30)) continue; const f = g.camera.matrixWorld.elements, facing = f[8] * q.n.x + f[9] * q.n.y + f[10] * q.n.z; /* 1 = looking straight at it */ if (facing < -.25) continue;
      // The eye behind the glass looks out into the room: right is left there, so the picture is read mirrored (uMat above).
      const eye = this.e.copy(q.c).addScaledVector(q.u, x).addScaledVector(q.v, y).addScaledVector(q.n, -d), c = this.cam; c.matrix.makeBasis(q.u.clone().negate(), q.v, q.n.clone().negate()).setPosition(eye); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert(); c.projectionMatrix.makePerspective(x - q.w / 2, x + q.w / 2, q.h / 2 - y, -q.h / 2 - y, d, 60, r.coordinateSystem); c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
      q.seen = g.time.frame; const old = r.getRenderTarget(); r.setRenderTarget(q.rt); r.clear(); q.mesh.visible = false; r.render(g.scene, c); q.mesh.visible = true; r.setRenderTarget(old);
    }
  }
  close() { for (const q of this.list) { q.rt.dispose(); q.mat.dispose(); q.mesh.geometry.dispose(); q.mesh.removeFromParent(); } this.list = []; }
}
