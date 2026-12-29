import * as THREE from 'three'; import { forgetSource } from './tight';
/**
 * Shader programs without freezes. three builds a program the first time something is drawn and then waits for the browser to finish it, one after
 * another: a fresh start froze Safari for 13 s. Here a draw whose program is still being built is left out of that frame, and the object appears a
 * few frames later. Loading waits until the first view is complete.
 *
 * What browsers are good at is building many programs that were all started together: Safari needs 24 ms for each of 200 then, and 120 ms for each if
 * somebody waits for one before starting the next. Every question to the graphics chip ("is it ready?") also waits for all work queued so far. So the
 * loading screen starts everything at once, asks one question now and then, and draws nothing twice (nobody sees it).
 *
 * The first draw with a program costs Safari another 25 ms, because the chip's own code is made then, and this cannot run side by side. So only a few
 * things are drawn for the first time in one frame, while loading and while playing.
 *
 * Systems hand over what they will show later with `warm(object)`. With `later` it is built after the start, a little at a time: things of distant
 * places, indoors. Work that draws while loading (effects, baked pictures) goes through `prepare`.
 *
 * Only the main scene and its shadows are treated this way. Everything else (post effects, baked textures) must not be skipped and still waits.
 */
const WAIT = { name: 'shader not ready' }, sleep = (ms: number) => new Promise<void>(f => setTimeout(f, ms));
type Item = { o: THREE.Object3D; scene: THREE.Scene }; type Program = { __go?: boolean; __at: number; isReady(): boolean; getUniforms(): unknown; getAttributes(): unknown; name: string; type: string; program: WebGLProgram };
/** Nothing in it: an empty batch or no instances. Never judge by drawRange: the props batch adds its own draws to such an empty call. */
const empty = (o: { isInstancedMesh?: boolean; count?: number; isBatchedMesh?: boolean; _multiDrawCount?: number }, g: { isInstancedBufferGeometry?: boolean; instanceCount?: number }) => o.isInstancedMesh ? o.count === 0 : o.isBatchedMesh ? o._multiDrawCount === 0 : !!g.isInstancedBufferGeometry && g.instanceCount === 0;
export class ShaderGate {
  /** draws left out in the current frame, and in the last complete one */ skipping = 0; skipped = 0; /** programs built so far */ built = 0; enabled = true;
  /** ms per frame spent on asking */ budget = 6; /** names of programs first needed during play: candidates for warm() */ late: string[] = []; loading = true;
  /** the loading screen hides the picture: start programs, draw everything just once */ mute = true; /** asking blocks (Safari) */ slow = false;
  private begun = 0; private since = 0; private gated = false; private dry = false; private asked = 0; private queue: Item[] = []; private rest: Item[] = []; private rested = 0; /** what was asked for: 0 its program was started, 1 it was drawn */ private seen = new Map<string, 0 | 1>(); private firsts = 0; /** first draws per frame, see above */ most = 6; private group: Program[] | null = null;
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene) {
    if (!r.getContext().getExtension('KHR_parallel_shader_compile')) { this.enabled = this.mute = false; return; }
    this.slow = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent);
    const programs = this.programs as unknown[], gate = this, push = programs.push;
    programs.push = function (...ps: any[]) {
      for (const p of ps) { const uniforms = p.getUniforms; p.__at = performance.now(); gate.group?.push(p); if (!gate.loading) gate.late.push(p.name || p.type || '?'); let light = false; p.getUniforms = () => { gate.need(p); const u = uniforms.call(p); if (!light) { light = true; forgetSource(r.getContext(), p.program); } return u; }; }
      return push.apply(this, ps);
    };
    const draw = r.renderBufferDirect; (r as any).renderBufferDirect = function (cam: THREE.Camera, scene: THREE.Scene | null, geo: THREE.BufferGeometry, mat: THREE.Material, obj: THREE.Object3D, group: any) {
      // For something empty three would still switch the program and send every uniform. While loading it must be built all the same.
      if (!gate.mute && !gate.dry && !gate.loading && empty(obj as any, geo as any)) { const p = (r as any).properties.get(mat); if (p.currentProgram !== undefined && p.__version === mat.version) return; }
      // shadow maps pass no scene
      const main = scene === null || scene === gate.scene; if (!gate.enabled || (!main && !gate.dry)) return draw.call(r, cam, scene as any, geo, mat, obj as any, group);
      if (gate.dry) { gate.gated = true; try { draw.call(r, cam, scene as any, geo, mat, obj as any, group); } catch (e) { if (e !== WAIT) throw e; } finally { gate.gated = false; } return; }
      if (gate.mute && empty(obj as any, geo as any)) { if (!gate.handed.has(mat)) { gate.handed.add(mat); gate.rest.push({ o: obj, scene: gate.scene }); } return; } // not in the first picture
      const fresh = (r as any).properties.get(mat).currentProgram === undefined; let k = '', was: 0 | 1 | undefined = 1;
      if (gate.mute || gate.slow) { if (fresh || gate.mute || !gate.drawn.has(mat)) { k = gate.kind(mat, geo, obj, scene === null); was = gate.seen.get(k); if (was === 1 && gate.mute) return; if (was !== 1 && !fresh && gate.firsts >= gate.most) { gate.skipping++; return; } } }
      if (fresh) { if (!gate.room) { gate.skipping++; return; } if (!gate.begun++) gate.since = performance.now(); }
      gate.gated = true;
      try { draw.call(r, cam, scene as any, geo, mat, obj as any, group); if (was !== 1) { gate.firsts++; gate.seen.set(k, 1); } else if (k) gate.drawn.add(mat); } catch (e) { if (e !== WAIT) throw e; if (k) gate.seen.set(k, 0); gate.skipping++; } finally { gate.gated = false; }
    };
  }
  /** materials that were drawn in all the ways they are used so far; spares the longer test below */ private drawn = new WeakSet<THREE.Material>();
  private get programs() { return this.r.info.programs as unknown as Program[]; }
  /** What decides, besides the material, which program three picks. */
  private kind(m: THREE.Material, g: THREE.BufferGeometry, o: any, shadow: boolean) { const a = g.attributes; return [m.id, shadow ? 1 : 0, m.side /* not the version: three raises it twice per frame for see-through materials with two sides */, o.isInstancedMesh ? (o.instanceColor ? 2 : 1) : 0, o.isBatchedMesh ? 1 : 0, o.isSkinnedMesh ? 1 : 0, o.receiveShadow ? 1 : 0, a.color ? a.color.itemSize : 0, a.uv ? 1 : 0, a.uv1 ? 1 : 0, a.tangent ? 1 : 0, a.normal ? 1 : 0].join(); }
  /** May this frame start another program? Putting its text together takes a few ms of script. */
  private get room() { return this.begun === 0 || (this.loading ? performance.now() - this.since < 30 : this.begun < (this.slow ? 1 : 12)); }
  private ask(p: Program): boolean { if (this.slow && !this.loading && performance.now() - p.__at < 150) return false; const t = performance.now(), ok = p.isReady(), ms = performance.now() - t; this.asked += ms; if (ms > 12) this.slow = true; return ok; }
  private need(p: Program) {
    if (this.gated && this.dry) throw WAIT; if (p.__go) return; if (this.gated) { if (this.mute) throw WAIT; /* `finish` asks */ if (this.asked > this.budget) throw WAIT; if (!this.ask(p)) throw WAIT; } p.__go = true; this.built++;
  }
  /** Builds the materials of something that is not in the scene yet, as they will be drawn in the main pass. Call it from init(). `later`: not needed in the first picture, so the start does not wait for it (`'soon'`: first in that line). */
  warm(o: THREE.Object3D, scene: THREE.Scene = this.scene, later: boolean | 'soon' = false) { if (!this.enabled) return; const list = later ? this.rest : this.queue; if (later === 'soon') { list.unshift({ o, scene }); return; } if (!o.children.length) { list.push({ o, scene }); return; } o.traverse(q => { if ((q as THREE.Mesh).material) list.push({ o: q, scene }); }); /* one by one, so that they can be spread */ }
  private like_ = new Set<string>();
  /** Hands over a whole family of materials once, drawn like `template`: surfaces of other districts are then ready before anybody gets there. */
  warmLike(family: string, template: THREE.Mesh, mats: Iterable<THREE.Material>) { if (!this.enabled || this.like_.has(family)) return; this.like_.add(family); for (const q of mats) if (q) { const m = new THREE.Mesh(template.geometry, q); m.name = `${family}:${q.name}`; m.receiveShadow = template.receiveShadow; m.castShadow = template.castShadow; this.warm(m, this.scene, true); } }
  /** Hands over everything that is in the scene but not in view yet: things behind the camera, other levels of detail. What is hidden or empty now is built after the start. */
  warmScene() { if (!this.enabled) return; const seen = this.handed, P = (this.r as any).properties, off = new Set<THREE.Object3D>(); this.scene.traverse(o => { if (!o.visible || (o.parent && off.has(o.parent))) off.add(o); const m = (o as THREE.Mesh).material; if (!m || !((o as any).isMesh || (o as any).isPoints || (o as any).isLine || (o as any).isSprite)) return; for (const q of Array.isArray(m) ? m : [m]) { if (seen.has(q)) continue; seen.add(q); if (P.get(q).currentProgram === undefined) { this.warm(o, this.scene, off.has(o) || empty(o as any, (o as THREE.Mesh).geometry as any)); break; } } }); }
  private handed = new WeakSet<THREE.Material>();
  /** Starts building what was handed over, for a few ms. `target` is what the main scene is drawn into, because the output format is part of a program. */
  start(camera: THREE.Camera, target: THREE.WebGLRenderTarget | null, calm = false) {
    if (!this.enabled) return; const now = performance.now(), until = now + (this.loading ? 25 : 4); let from = this.queue; if (!from.length) { const P = (this.r as any).properties; while (this.rest.length && [(this.rest[0].o as THREE.Mesh).material].flat().every(m => !m || P.get(m).currentProgram !== undefined)) this.rest.shift(); if (this.loading || !this.rest.length || now - this.rested < (this.slow ? (calm ? 120 : 250) : 50)) return; this.rested = now; from = this.rest; }
    const old = this.r.getRenderTarget(); this.r.setRenderTarget(target); do { const { o, scene } = from.shift()!; try { const kids = o.children; o.children = []; try { this.r.compile(o, camera, scene); } finally { o.children = kids; } } catch (e) { console.warn('[shaders] warm', o.name, e); } } while (this.queue.length && performance.now() < until && this.loading); this.r.setRenderTarget(old);
  }
  /** how many different things were asked for so far */ get asked_() { return this.seen.size; }
  /** Still to be started before the first view is complete. */ get waiting() { return this.queue.length; }
  /** Remembers what the picture needs now. Things that stream in later do not hold up the start. */
  need_: { kinds: string[]; programs: Program[] } | null = null;
  pin() { this.need_ = { kinds: [...this.seen.keys()], programs: [...this.programs] }; }
  /** What is still missing of that. */
  get missing() { const n = this.need_; if (!n) return 1; let k = 0; for (const q of n.kinds) if (this.seen.get(q) !== 1) k++; for (const p of n.programs) if (!p.__go) k++; return k; }
  /** Programs that were started but not asked about yet. */
  get open() { let n = 0; for (const p of this.programs) if (!p.__go) n++; return n; }
  /** Waits until everything started so far is built, or only `list`, then reads the names of the inputs, which the first draw would do otherwise. */
  async finish(list?: Program[], step?: (left: number) => void) { this.finishing++; try { await this.finish_(list, step); } finally { this.finishing--; } }
  finishing = 0;
  private async finish_(list?: Program[], step?: (left: number) => void) {
    for (const t0 = performance.now(); performance.now() - t0 < 30000;) {
      const open = (list ?? this.programs).filter(p => !p.__go); step?.(open.length); if (!open.length) return; if (!open[open.length - 1].isReady()) { await sleep(this.slow ? 90 : 25); continue; }
      let t = performance.now(), left = false; for (const p of open) { if (!p.isReady()) { left = true; continue; } p.__go = true; this.built++; p.getUniforms(); p.getAttributes(); if (performance.now() - t > 25) { await sleep(0); t = performance.now(); } } if (left) await sleep(this.slow ? 60 : 15);
    }
  }
  /**
   * For work that draws while loading. `f` runs twice: first dry, when nothing is drawn and all its programs are started, then for real once they are built.
   * It must be able to run twice.
   */
  async prepare(f: (dry: boolean) => void) { if (!this.enabled) return f(false); const mine: Program[] = []; this.dry = true; this.group = mine; try { f(true); } finally { this.dry = false; this.group = null; } await this.finish(mine); f(false); }
  /** Call once after each rendered frame. */
  endFrame() { this.skipped = this.skipping; this.skipping = 0; this.asked = 0; this.begun = 0; this.firsts = 0; }
}
