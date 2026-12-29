import * as THREE from 'three'; import { forgetSource } from './tight';
/**
 * Shader programs without freezes. three builds a program the first time something is drawn and then waits for the browser to finish it, one after
 * another: a fresh start froze Safari for 13 s. Here a draw whose program is still being built is left out of that frame, and the object appears a
 * few frames later. Loading waits until the first view is complete.
 *
 * Chrome builds many programs at once and answers "ready?" immediately. Safari has the same call, but asking makes the page wait for the work
 * queued so far, and so does every other question to the graphics chip. So there only a few programs are started per frame, and little time is
 * spent on asking.
 *
 * Systems hand over what they will show later with `warm(object)`: its materials are built while the loading screen is up.
 *
 * Only the main scene and its shadows are treated this way. Everything else (post effects, baked textures) must not be skipped and still waits.
 */
const WAIT = { name: 'shader not ready' };
export class ShaderGate {
  /** draws left out in the current frame, and in the last complete one */ skipping = 0; skipped = 0; /** programs built so far */ built = 0; enabled = true;
  /** ms per frame spent on asking; higher while loading */ budget = 60; /** names of programs first needed during play: candidates for warm() */ late: string[] = []; loading = true;
  /** asking blocks (Safari) */ slow = false; private begun = 0; private gated = false; private asked = 0; private queue: { o: THREE.Object3D; scene: THREE.Scene }[] = [];
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene) {
    if (!r.getContext().getExtension('KHR_parallel_shader_compile')) { this.enabled = false; return; }
    this.slow = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent);
    const programs = r.info.programs as any[], gate = this, push = programs.push;
    programs.push = function (...ps: any[]) {
      for (const p of ps) { const uniforms = p.getUniforms; if (!gate.loading) gate.late.push(p.name || p.type || '?'); let light = false; p.getUniforms = () => { gate.need(p); const u = uniforms.call(p); if (!light) { light = true; forgetSource(r.getContext(), p.program); } return u; }; }
      return push.apply(this, ps);
    };
    const draw = r.renderBufferDirect; (r as any).renderBufferDirect = function (cam: THREE.Camera, scene: THREE.Scene | null, geo: THREE.BufferGeometry, mat: THREE.Material, obj: THREE.Object3D, group: any) {
      // shadow maps pass no scene
      if (!gate.enabled || (scene !== null && scene !== gate.scene)) return draw.call(r, cam, scene as any, geo, mat, obj as any, group);
      const known = (r as any).properties.get(mat); if (known.currentProgram === undefined) { if (gate.begun >= gate.limit) { gate.skipping++; return; } gate.begun++; }
      gate.gated = true;
      try { draw.call(r, cam, scene as any, geo, mat, obj as any, group); } catch (e) { if (e !== WAIT) throw e; gate.skipping++; } finally { gate.gated = false; }
    };
  }
  /** New programs per frame. */
  private get limit() { return this.slow ? (this.loading ? 4 : 1) : this.loading ? 48 : 12; }
  private ask(p: any): boolean { const t = performance.now(), ok = p.isReady(), ms = performance.now() - t; this.asked += ms; if (ms > 12) this.slow = true; return ok; }
  private need(p: any) {
    if (p.__go) return; if (this.gated) { if (this.asked > this.budget) throw WAIT; if (!this.ask(p)) throw WAIT; } p.__go = true; this.built++;
  }
  /** Builds the materials of something that is not in the scene yet, as they will be drawn in the main pass. Call it from init(). */
  warm(o: THREE.Object3D, scene: THREE.Scene = this.scene) { this.queue.push({ o, scene }); }
  private like_ = new Set<string>();
  /** Hands over a whole family of materials once, drawn like `template`: surfaces of other districts are then ready before anybody gets there. */
  warmLike(family: string, template: THREE.Mesh, mats: Iterable<THREE.Material>) { if (!this.enabled || this.like_.has(family)) return; this.like_.add(family); for (const q of mats) if (q) { const m = new THREE.Mesh(template.geometry, q); m.name = `${family}:${q.name}`; m.receiveShadow = template.receiveShadow; m.castShadow = template.castShadow; this.warm(m); } }
  /** Hands over everything that is in the scene but not in view yet: hidden pools, other levels of detail, things behind the camera. */
  warmScene() { const seen = new Set<THREE.Material>(), P = (this.r as any).properties; this.scene.traverse(o => { const m = (o as THREE.Mesh).material; if (!m || !((o as any).isMesh || (o as any).isPoints || (o as any).isLine || (o as any).isSprite)) return; for (const q of Array.isArray(m) ? m : [m]) { if (seen.has(q)) continue; seen.add(q); if (P.get(q).currentProgram === undefined) { this.warm(o); break; } } }); }
  /** Starts building everything handed over so far. `target` is what the main scene is drawn into, because the output format is part of a program. */
  start(camera: THREE.Camera, target: THREE.WebGLRenderTarget | null) { const old = this.r.getRenderTarget(); this.r.setRenderTarget(target); for (const { o, scene } of this.queue.splice(0, this.slow ? 2 : 64)) try { const kids = o.children; if ((o as any).isMesh) o.children = []; try { this.r.compile(o, camera, scene); } finally { o.children = kids; } } catch (e) { console.warn('[shaders] warm', o.name, e); } this.r.setRenderTarget(old); }
  /** Programs that were started but not asked about yet. */
  get open() { let n = 0; for (const p of this.r.info.programs as any[]) if (!p.__go) n++; return n; }
  /** Finishes warmed programs within the budget. Returns how many are left. */
  settle(): number { let left = this.queue.length; for (const p of this.r.info.programs as any[]) { if (p.__go) continue; if (this.asked > this.budget) { left++; continue; } if (this.ask(p)) { p.__go = true; this.built++; } else left++; } return left; }
  /** Call once after each rendered frame. */
  endFrame() { this.skipped = this.skipping; this.skipping = 0; this.asked = 0; this.begun = 0; }
}
