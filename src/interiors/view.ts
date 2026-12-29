/** The view outside. While the screen is dark on the way in, the game's camera stands where the windows are in the real world and takes one picture per window direction. */
import * as THREE from 'three';
import type { Game } from '../core/types';
import type { Plan, Portal } from './plan';
import { paneMaterial } from './surface';
import { daylight, TUNE } from './light';

const W = 1024, H = 640, frame = () => new Promise<void>(r => (typeof requestAnimationFrame === 'undefined' ? setTimeout(r, 0) : requestAnimationFrame(() => r())));
interface Pane { target: THREE.WebGLRenderTarget; mat: THREE.ShaderMaterial; mesh: THREE.Mesh; n: [number, number, number]; mid: THREE.Vector3 }
export class Views {
  private panes: Pane[] = []; private at = { sun: 1, sky: [1, 1, 1] }; tod = -1; private base = paneMaterial();
  constructor(private g: Game) {}
  /** One textured sheet per side of the house that has windows. */
  build(plan: Plan, root: THREE.Object3D, origin: THREE.Vector3) {
    const by = new Map<string, Portal[]>(); for (const p of plan.portals) { const k = p.n.map(v => Math.round(v * 2)).join(); by.set(k, [...(by.get(k) ?? []), p]); }
    for (const list of by.values()) { const P: number[] = [], N: number[] = [], I: number[] = [], mid = new THREE.Vector3(); for (const w of list) { const b = P.length / 3; mid.add(new THREE.Vector3(...w.c)); for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(w.c[0] + w.u[0] * s + w.v[0] * t, w.c[1] + w.u[1] * s + w.v[1] * t, w.c[2] + w.u[2] * s + w.v[2] * t); N.push(...w.n); } I.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2); }
      mid.divideScalar(list.length); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setIndex(I); const mat = this.base.clone(), target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), mesh = new THREE.Mesh(geo, mat); mesh.name = 'window view'; mat.uniforms.tView.value = target.texture; mat.uniforms.uMid.value.copy(mid).add(origin); root.add(mesh); this.panes.push({ target, mat, mesh, n: list[0].n, mid }); }
  }
  /** Takes the pictures. Call while the screen is black and before the room takes over the drawing. */
  async shoot(plan: Plan, y0: number) {
    const g = this.g, v = plan.view; if (!v || typeof (g.renderer as any)?.getContext !== 'function') return; const cam = g.camera, old = g.renderer.getRenderTarget(); daylight(g.env.tod, g.env.weather, this.at); this.tod = g.env.tod;
    for (const p of this.panes) {
      const pos = new THREE.Vector3(v.x + p.mid.x * .0 - p.n[0] * .3, y0 + v.y + (p.mid.y - 1.4), v.z - p.n[2] * .3), look = pos.clone().add(new THREE.Vector3(-p.n[0], -.06, -p.n[2])); g.player.camera.shot({ pos, look, fov: 82 }); for (let i = 0; i < 4; i++) await frame();
      const r = g.renderer; r.setRenderTarget(p.target); r.clear(); r.render(g.scene, cam); r.setRenderTarget(old); const m = new THREE.Matrix4().copy(cam.matrixWorldInverse); m.setPosition(0, 0, 0); p.mat.uniforms.uMat.value.multiplyMatrices(cam.projectionMatrix, m);
    }
    g.player.camera.shot(null);
  }
  /** Follows the hour between pictures: the colours of the outside are scaled by how much the daylight changed. */
  tick() { const now = daylight(this.g.env.tod, this.g.env.weather), up = (d: { sun: number; sky: number[] }) => d.sun * .5; for (const p of this.panes) { const k = TUNE.view + (TUNE.viewNight - TUNE.view) * this.g.env.night, u = p.mat.uniforms.uGain.value as THREE.Vector3; for (let q = 0; q < 3; q++) u.setComponent(q, k * (now.sky[q] + up(now) * [.3, .26, .2][q] + .01) / (this.at.sky[q] + up(this.at) * [.3, .26, .2][q] + .01)); } }
  dispose() { for (const p of this.panes) { p.target.dispose(); p.mat.dispose(); p.mesh.geometry.dispose(); p.mesh.removeFromParent(); } this.panes = []; }
}
