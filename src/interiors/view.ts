/** The view outside. While the screen is dark on the way in, the game's camera stands where the windows are in the real world and takes one picture per window direction. */
import * as THREE from 'three';
import type { Game } from '../core/types';
import type { Plan, Portal } from './plan';
import { paneMaterial } from './surface';
import { daylight, TUNE } from './light';

const W = 1024, H = 640, FOV = 92, frame = () => new Promise<void>(r => (typeof requestAnimationFrame === 'undefined' ? setTimeout(r, 0) : requestAnimationFrame(() => r())));
interface Pane { target: THREE.WebGLRenderTarget; mat: THREE.ShaderMaterial; mesh: THREE.Mesh | null; n: [number, number, number]; mid: THREE.Vector3 }
export class Views {
  private pool: Pane[] = []; private used = 0; private at = { sun: 1, sky: [1, 1, 1] }; tod = -1;
  constructor(private g: Game) {}
  /** Materials and pictures stay for the next room: a new program or texture would cost a hitch. */
  private take(): Pane { return (this.pool[this.used++] ??= { target: new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), mat: paneMaterial(), mesh: null, n: [0, 0, 1], mid: new THREE.Vector3() }); }
  /** One textured sheet per side of the house that has windows. */
  build(plan: Plan, root: THREE.Object3D, origin: THREE.Vector3) {
    const by = new Map<string, Portal[]>(); for (const p of plan.portals) { const k = p.n.map(v => Math.round(v * 2)).join(); by.set(k, [...(by.get(k) ?? []), p]); }
    for (const list of by.values()) { const P: number[] = [], N: number[] = [], I: number[] = [], mid = new THREE.Vector3(); for (const w of list) { const b = P.length / 3; mid.add(new THREE.Vector3(...w.c)); for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(w.c[0] + w.u[0] * s + w.v[0] * t, w.c[1] + w.u[1] * s + w.v[1] * t, w.c[2] + w.u[2] * s + w.v[2] * t); N.push(...w.n); } I.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2); }
      mid.divideScalar(list.length); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setIndex(I); const p = this.take(); p.mesh = new THREE.Mesh(geo, p.mat); p.mesh.name = 'window view'; p.n = list[0].n; p.mid.copy(mid); p.mat.uniforms.tView.value = p.target.texture; p.mat.uniforms.uMid.value.copy(mid).add(origin); root.add(p.mesh); }
  }
  /** Takes the pictures. Call while the screen is black and before the room takes over the drawing. */
  async shoot(plan: Plan) {
    const g = this.g; if (!plan.view || typeof (g.renderer as any)?.getContext !== 'function') return; const cam = g.camera, old = g.renderer.getRenderTarget(), turn = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0); daylight(g.env.tod, g.env.weather, this.at); this.tod = g.env.tod;
    for (const p of this.pool.slice(0, this.used)) {
      const flat = Math.abs(p.n[1]) > .5, key = flat ? 'u' : p.n[0] > .5 ? 'w' : p.n[0] < -.5 ? 'e' : p.n[2] > .5 ? 'n' : 's', v = plan.views?.[key] ?? plan.view, own = Math.atan2(-p.n[2], -p.n[0]), h = flat ? 0 : v.h ?? own, pos = new THREE.Vector3(v.x, g.map.height(v.x, v.z) + (flat ? Math.max(v.y, 11) : v.y), v.z), look = pos.clone().add(flat ? new THREE.Vector3(.02, 1, 0) : new THREE.Vector3(Math.cos(h), .0, Math.sin(h)));
      g.player.camera.shot({ pos, look, fov: FOV }); for (let i = 0; i < 4; i++) await frame();
      const r = g.renderer; r.setRenderTarget(p.target); r.clear(); r.render(g.scene, cam); r.setRenderTarget(old); const m = new THREE.Matrix4().copy(cam.matrixWorldInverse); m.setPosition(0, 0, 0); turn.makeRotationAxis(up, flat ? 0 : own - h); p.mat.uniforms.uMat.value.multiplyMatrices(cam.projectionMatrix, m).multiply(turn);
    }
    g.player.camera.shot(null);
  }
  /** Follows the hour between pictures: the colours of the outside are scaled by how much the daylight changed. */
  tick() { const now = daylight(this.g.env.tod, this.g.env.weather), up = (d: { sun: number; sky: number[] }) => d.sun * .5, k = TUNE.view + (TUNE.viewNight - TUNE.view) * this.g.env.night; for (let i = 0; i < this.used; i++) { const u = this.pool[i].mat.uniforms.uGain.value as THREE.Vector3; for (let q = 0; q < 3; q++) u.setComponent(q, k * (now.sky[q] + up(now) * [.3, .26, .2][q] + .01) / (this.at.sky[q] + up(this.at) * [.3, .26, .2][q] + .01)); } }
  close() { for (let i = 0; i < this.used; i++) { const p = this.pool[i]; p.mesh?.geometry.dispose(); p.mesh?.removeFromParent(); p.mesh = null; } this.used = 0; }
  dispose() { this.close(); for (const p of this.pool) { p.target.dispose(); p.mat.dispose(); } this.pool = []; }
}
