/** The view outside. While the screen is dark on the way in, the game's camera stands where the windows are in the real world and takes one picture per window direction. */
import * as THREE from 'three';
import type { Game } from '../core/types';
import type { Plan, Portal } from './plan';
import { paneMaterial } from './surface';
import { daylight, TUNE } from './light';

/** Size of one picture by quality. */ const SIZE: Record<string, [number, number]> = { low: [768, 480], medium: [1280, 800], high: [2048, 1280], ultra: [2048, 1280] }, FOV = 92, frame = () => new Promise<void>(r => (typeof requestAnimationFrame === 'undefined' ? setTimeout(r, 0) : requestAnimationFrame(() => r())));
interface Pane { target: THREE.WebGLRenderTarget; mat: THREE.ShaderMaterial; mesh: THREE.Mesh | null; n: [number, number, number]; mid: THREE.Vector3; /** daylight of the picture */ at: { sun: number; sky: number[] } }
export class Views {
  private pool: Pane[] = []; private used = 0; private at = { sun: 1, sky: [1, 1, 1] }; tod = -1;
  constructor(private g: Game) {}
  /** Materials stay for the next room: a new program would cost a hitch. */
  private take(): Pane { const [W, H] = SIZE[this.g.settings.quality] ?? SIZE.high; return (this.pool[this.used++] ??= { target: new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, /* the format of the main picture: in any other one Safari makes every program of the campus once more, 2.7 s in the first room */ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), mat: paneMaterial(), mesh: null, n: [0, 0, 1], mid: new THREE.Vector3(), at: { sun: 1, sky: [1, 1, 1] } }); }
  /** One textured sheet per side of the house that has windows. */
  build(plan: Plan, root: THREE.Object3D, origin: THREE.Vector3) {
    const by = new Map<string, Portal[]>(); for (const p of plan.portals) { const k = p.n.map(v => Math.round(v * 2)).join(); by.set(k, [...(by.get(k) ?? []), p]); }
    for (const list of by.values()) { const P: number[] = [], N: number[] = [], I: number[] = [], mid = new THREE.Vector3(); for (const w of list) { const b = P.length / 3; mid.add(new THREE.Vector3(...w.c)); for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(w.c[0] + w.u[0] * s + w.v[0] * t, w.c[1] + w.u[1] * s + w.v[1] * t, w.c[2] + w.u[2] * s + w.v[2] * t); N.push(...w.n); } I.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2); }
      mid.divideScalar(list.length); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setIndex(I); const p = this.take(); p.mesh = new THREE.Mesh(geo, p.mat); p.mesh.name = 'window view'; p.n = list[0].n; p.mid.copy(mid); p.mat.uniforms.tView.value = p.target.texture; p.mat.uniforms.uMid.value.copy(mid).add(origin); root.add(p.mesh); }
  }
  /** Takes the pictures. Call while the screen is black and before the room takes over the drawing. */
  async shoot(plan: Plan) {
    const g = this.g; this.plan = plan; if (!plan.view || typeof (g.renderer as any)?.getContext !== 'function') return; const old = g.renderer.getRenderTarget(); this.stamp();
    for (const p of this.pool.slice(0, this.used)) { const { pos, look, turn } = this.stand(p); g.player.camera.shot({ pos, look, fov: FOV }); for (let i = 0; i < 4; i++) await frame(); this.take1(p, turn); } g.renderer.setRenderTarget(old); g.player.camera.shot(null);
  }
  private plan: Plan | null = null; private weather = ''; private queue: Pane[] = [];
  private stamp() { daylight(this.g.env.tod, this.g.env.weather, this.at); this.tod = this.g.env.tod; this.weather = this.g.env.weather; }
  /** Where the camera stands for one side of the house, and how far its picture is turned from the real direction. */
  private stand(p: Pane) { const g = this.g, plan = this.plan!, flat = Math.abs(p.n[1]) > .5, key = flat ? 'u' : p.n[0] > .5 ? 'w' : p.n[0] < -.5 ? 'e' : p.n[2] > .5 ? 'n' : 's', v = plan.views?.[key] ?? plan.view!, own = Math.atan2(-p.n[2], -p.n[0]), h = flat ? 0 : v.h ?? own, pos = new THREE.Vector3(v.x, g.map.height(v.x, v.z) + (flat ? Math.max(v.y, 11) : v.y), v.z); return { pos, look: pos.clone().add(flat ? new THREE.Vector3(.02, 1, 0) : new THREE.Vector3(Math.cos(h), 0, Math.sin(h))), turn: flat ? 0 : own - h }; }
  private take1(p: Pane, turn: number) { const { renderer: r, scene, camera } = this.g; r.setRenderTarget(p.target); r.clear(); r.render(scene, camera); const m = new THREE.Matrix4().copy(camera.matrixWorldInverse); m.setPosition(0, 0, 0); p.mat.uniforms.uMat.value.multiplyMatrices(camera.projectionMatrix, m).multiply(new THREE.Matrix4().makeRotationY(turn)); p.at = { ...this.at, sky: [...this.at.sky] }; }
  /** A new picture of the outside when the hour or the weather has moved on, one side at a time. Call it after the camera of this frame is final. */
  refresh(light: { world(draw: () => void): void }, all = false) {
    const g = this.g; if (!this.plan?.view || !this.used) return; const gap = Math.abs(((g.env.tod - this.tod + 36) % 24) - 12); if (all || gap > .7 || this.weather !== g.env.weather) { this.stamp(); this.queue = this.pool.slice(0, this.used); this.next = all ? 0 : g.time.now + .7; /* after a jump the sky needs a few frames itself */ } if (!this.queue.length || (!all && g.time.now < this.next)) return; this.next = g.time.now + .6;
    this.shootNext(light, all);
  }
  private shootNext(light: { world(draw: () => void): void }, all = false) {
    const g = this.g, c = g.camera, q = c.quaternion.clone(), at = c.position.clone(), fov = c.fov, old = g.renderer.getRenderTarget(); do { const p = this.queue.shift()!, { pos, look, turn } = this.stand(p); c.position.copy(pos); c.up.set(0, 1, 0); c.lookAt(look); c.fov = FOV; c.updateProjectionMatrix(); c.updateMatrixWorld(true); light.world(() => this.take1(p, turn)); } while (all && this.queue.length); c.position.copy(at); c.quaternion.copy(q); c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld(true); g.renderer.setRenderTarget(old);
  }
  private next = 0;
  /** Somebody stands at the window: the side they look at is filmed again every third frame, so leaves move and people walk by. */
  live(light: { world(draw: () => void): void }) { const c = this.g.camera, e = c.matrixWorld.elements; if (!this.plan?.view || this.g.time.frame % 3) return; let best: Pane | null = null, k = .35; for (let i = 0; i < this.used; i++) { const p = this.pool[i], d = e[8] * p.n[0] + e[9] * p.n[1] + e[10] * p.n[2]; if (d > k) { k = d; best = p; } } if (!best) return; const tod = this.tod; this.stamp(); if (this.used > 1) this.tod = tod; this.queue.unshift(best); this.next = 0; this.shootNext(light); }
  /** Follows the hour between pictures: the colours of the outside are scaled by how much the daylight changed. */
  tick() { const now = daylight(this.g.env.tod, this.g.env.weather), up = (d: { sun: number; sky: number[] }) => d.sun * .5, k = TUNE.view + (TUNE.viewNight - TUNE.view) * this.g.env.night; for (let i = 0; i < this.used; i++) { const u = this.pool[i].mat.uniforms.uGain.value as THREE.Vector3, was = this.pool[i].at; for (let q = 0; q < 3; q++) u.setComponent(q, k * (now.sky[q] + up(now) * [.3, .26, .2][q] + .01) / (was.sky[q] + up(was) * [.3, .26, .2][q] + .01)); } }
  close() { for (let i = 0; i < this.used; i++) { const p = this.pool[i]; p.mesh?.geometry.dispose(); p.mesh?.removeFromParent(); p.mesh = null; p.target.dispose(); /* up to 14 MB each; three makes it again for the next room */ } this.used = 0; this.queue = []; this.plan = null; }
  dispose() { this.close(); for (const p of this.pool) { p.target.dispose(); p.mat.dispose(); } this.pool = []; }
}
