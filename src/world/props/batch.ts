import * as THREE from 'three'; import type { Pool } from './models'; import { propDepth, propMaterial, type PropUniforms, type Variant } from './material'; import type { Game } from '../../core/types'; import type { Kind } from './kinds'; import { beforeView } from '../../render/batches';
/**
 * Every prop instance in the world, in flat arrays. Works without a renderer (tests); attach() adds the GPU side.
 * Per frame: cull, choose a level of detail, sort ids by (kind, level) and issue one instanced multi-draw per pass.
 */
const CAP = 24576, STRIDE = 20, ROW = 64, LIST0 = 4096, ORDER = 256 * 128 * 4, PASS = { solid: 0, glass: 1, mesh: 2, shadow: 3 } as const, DRAWS = 512;
export interface Look { tint?: number; seed?: number; state?: number; rect?: readonly number[] }
const _pl = [...Array(6)].map(() => new Float32Array(4)), _vp = new THREE.Matrix4();
export class Batch {
  data = new Float32Array(CAP * STRIDE); kind = new Int16Array(CAP).fill(-1); /** bounding sphere */ sx = new Float32Array(CAP); sy = new Float32Array(CAP); sz = new Float32Array(CAP); sr = new Float32Array(CAP); hidden = new Uint8Array(CAP);
  hi = 0; count = 0; private free: number[] = []; private dirty = new Set<number>(); private version = 1; private seen = -1; ids = new Map<string, number>();
  stats = { visible: 0, tris: 0, shadowTris: 0, draws: 0, ms: 0 };
  constructor(readonly kinds: Kind[]) { kinds.forEach((k, i) => this.ids.set(k.id, i)); }
  alloc(kind: number): number { const id = this.free.pop() ?? this.hi++; if (id >= CAP) { this.hi = CAP; return -1; } this.kind[id] = kind; this.hidden[id] = 0; this.count++; return id; }
  /** Rows of a 3 × 4 matrix. */
  setRows(id: number, a: number, b: number, c: number, x: number, d: number, e: number, f: number, y: number, h: number, i: number, j: number, z: number) {
    const o = id * STRIDE, D = this.data; D[o] = a; D[o + 1] = b; D[o + 2] = c; D[o + 3] = x; D[o + 4] = d; D[o + 5] = e; D[o + 6] = f; D[o + 7] = y; D[o + 8] = h; D[o + 9] = i; D[o + 10] = j; D[o + 11] = z;
    const k = this.kinds[this.kind[id]], m = k.mid; this.sx[id] = a * m[0] + b * m[1] + c * m[2] + x; this.sy[id] = d * m[0] + e * m[1] + f * m[2] + y; this.sz[id] = h * m[0] + i * m[1] + j * m[2] + z; this.sr[id] = k.r * Math.sqrt(Math.max(a * a + d * d + h * h, b * b + e * e + i * i, c * c + f * f + j * j)); this.touch(id);
  }
  /** Upright at a heading, optionally stretched and sheared along its x axis (fence panels follow the ground). */
  place(id: number, x: number, y: number, z: number, heading: number, sx = 1, sy = 1, sz = 1, rise = 0, lean = 0) { const c = Math.cos(heading), s = Math.sin(heading); this.setRows(id, c * sx, c * lean * sy, -s * sz, x, rise, sy, 0, y, s * sx, s * lean * sy, c * sz, z); }
  setMatrix(id: number, m: THREE.Matrix4) { const e = m.elements; this.setRows(id, e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]); }
  getMatrix(id: number, m: THREE.Matrix4) { const o = id * STRIDE, D = this.data; return m.set(D[o], D[o + 1], D[o + 2], D[o + 3], D[o + 4], D[o + 5], D[o + 6], D[o + 7], D[o + 8], D[o + 9], D[o + 10], D[o + 11], 0, 0, 0, 1); }
  look(id: number, l: Look) { const o = id * STRIDE, D = this.data; if (l.tint !== undefined) D[o + 12] = l.tint; if (l.seed !== undefined) D[o + 13] = l.seed; if (l.state !== undefined) D[o + 14] = l.state; if (l.rect) for (let i = 0; i < 4; i++) D[o + 16 + i] = l.rect[i]; this.touch(id); }
  state(id: number, s: number) { const o = id * STRIDE + 14; if (this.data[o] !== s) { this.data[o] = s; this.touch(id); } }
  lift(id: number, y: number) { const o = id * STRIDE + 7, d = y - this.data[o]; if (Math.abs(d) < 1e-3) return; this.data[o] = y; this.sy[id] += d; this.touch(id); }
  hide(id: number, on: boolean) { this.hidden[id] = on ? 1 : 0; this.version++; }
  remove(id: number) { if (id < 0 || this.kind[id] < 0) return; this.kind[id] = -1; this.count--; this.free.push(id); this.version++; }
  private touch(id: number) { this.version++; this.dirty.add(id >> 6); }

  // ───────────── drawing ─────────────
  group = new THREE.Group(); private pool: Pool | null = null; private lod: Float32Array = new Float32Array(0); private order = new Float32Array(ORDER); private inst!: THREE.DataTexture; private ord!: THREE.DataTexture; /** Shadow lists have textures of their own, a new one for every view: rewriting one that this frame's shadows still read makes Safari wait for them. */ private cast = new Float32Array(0); private casts: { mat: THREE.Material; order: { value: THREE.Texture }; ring: THREE.DataTexture[]; at: number }[] = []; private turn = 0; private fed: THREE.Camera | null = null; private starts!: Int32Array; private counts!: Int32Array;
  private lists: { n: number; counts: Int32Array; offs: Int32Array; insts: Int32Array; tris: number }[] = []; private uloc = new Map<WebGLProgram, [WebGLUniformLocation | null, WebGLUniformLocation | null]>(); private bin = new Int32Array(0); private keyOf = new Int32Array(CAP); private vis = new Int32Array(CAP); uniforms!: PropUniforms; meshes: THREE.Mesh[] = [];
  /** Distance multiplier for detail and visibility. */ reach = 1; shadowReach = 1; private last = new THREE.Matrix4(); private lastVersion = 0;
  attach(g: Game, pool: Pool, tex: { detC: THREE.Texture; detN: THREE.Texture; gfx: THREE.Texture; names: THREE.Texture }) {
    this.pool = pool; const T = (d: Float32Array, w: number, h: number) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; }; this.inst = T(this.data, ROW * 5, CAP / ROW); this.ord = T(this.order, 256, 128); this.dirty.clear();
    const e = g.env.uniforms; this.uniforms = { uInst: { value: this.inst }, uOrder: { value: this.ord }, uDetC: { value: tex.detC }, uDetN: { value: tex.detN }, uGfx: { value: tex.gfx }, uNames: { value: tex.names }, uTime: e.uTime, uNight: e.uNight, uWet: e.uWet, uWind: e.uWind };
    const K = this.kinds.length; this.starts = new Int32Array(K * 9); this.counts = new Int32Array(K * 9); this.kinds.forEach((k, i) => { const q = pool.kinds[k.id]; if (!q) { console.warn('[props] no model for', k.id); return; } q.lods.forEach((l, j) => (['solid', 'glass', 'mesh'] as const).forEach((p, n) => { this.starts[(i * 3 + j) * 3 + n] = l[p][0] * 4; this.counts[(i * 3 + j) * 3 + n] = l[p][1]; })); });
    for (let i = 0; i < 4; i++) this.lists.push({ n: 0, counts: new Int32Array(DRAWS), offs: new Int32Array(DRAWS), insts: new Int32Array(DRAWS), tris: 0 }); this.bin = new Int32Array(K * 3 + 1);
    this.cast = new Float32Array(ORDER); for (let i = 0; i < 2; i++) { const ring = [0, 1, 2].map(() => T(this.cast, 256, 128)), order = { value: ring[0] as THREE.Texture }; this.casts.push({ mat: propDepth({ ...this.uniforms, uOrder: order }), order, ring, at: 0 }); } const depth = this.casts[0].mat;
    for (const v of ['solid', 'mesh', 'glass'] as Variant[]) { const m = new THREE.Mesh(pool.geometry, propMaterial(g, this.uniforms, v)); m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; m.name = 'props.' + v; m.raycast = () => {}; m.renderOrder = v === 'mesh' ? 1 : v === 'glass' ? 2 : 0; const p = PASS[v]; m.onAfterRender = (r, _s, _c, _g, mat) => this.draw(r as THREE.WebGLRenderer, p, mat); if (v === 'solid') { m.castShadow = true; m.customDepthMaterial = depth; m.onBeforeShadow = (_r, _o, _c, sc) => { if (this.fed !== sc) this.shadowList(sc as THREE.OrthographicCamera); this.fed = null; }; beforeView(g.scene, (_r, cam, sun) => { if (!sun || !this.group.visible) return; this.turn ^= 1; m.customDepthMaterial = this.casts[this.turn].mat; this.shadowList(cam as THREE.OrthographicCamera); this.fed = cam; }); m.onAfterShadow = (r, _o, _c, _sc, _g, mat) => this.draw(r as THREE.WebGLRenderer, PASS.shadow, mat); } this.meshes.push(m); this.group.add(m); }
    g.scene.add(this.group);
  }
  /**
   * The empty draw call three just made left our program, buffers and textures bound; add the real draws to it. While a shader is still being built,
   * core/shaders.ts leaves that call out: then something else is bound, and nothing may be drawn.
   */
  private draw(r: THREE.WebGLRenderer, pass: number, mat: THREE.Material) {
    const l = this.lists[pass]; if (!l.n) return; const gl = r.getContext() as WebGL2RenderingContext, prog = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram; if (!prog || (r.properties.get(mat) as any).currentProgram?.program !== prog) return; let u = this.uloc.get(prog); if (!u) this.uloc.set(prog, (u = [gl.getUniformLocation(prog, 'uPass'), gl.getUniformLocation(prog, 'uDraw')])); gl.uniform1i(u[0], pass);
    const ext = r.extensions.get('WEBGL_multi_draw') as any; if (ext) ext.multiDrawElementsInstancedWEBGL(gl.TRIANGLES, l.counts, 0, gl.UNSIGNED_INT, l.offs, 0, l.insts, 0, l.n); else for (let i = 0; i < l.n; i++) { gl.uniform1i(u[1], i); gl.drawElementsInstanced(gl.TRIANGLES, l.counts[i], gl.UNSIGNED_INT, l.offs[i], l.insts[i]); } r.info.render.triangles += l.tris;
  }
  private ranges(from: number, n: number, t = this.ord) { for (let r = from >> 10; r <= (from + n - 1) >> 10; r++) t.addUpdateRange(r * 1024, 1024); t.needsUpdate = true; }
  private planes(m: THREE.Matrix4) { const e = m.elements, s = (p: Float32Array, a: number, b: number, c: number, d: number) => { const l = 1 / (Math.hypot(a, b, c) || 1); p[0] = a * l; p[1] = b * l; p[2] = c * l; p[3] = d * l; }; s(_pl[0], e[3] + e[0], e[7] + e[4], e[11] + e[8], e[15] + e[12]); s(_pl[1], e[3] - e[0], e[7] - e[4], e[11] - e[8], e[15] - e[12]); s(_pl[2], e[3] + e[1], e[7] + e[5], e[11] + e[9], e[15] + e[13]); s(_pl[3], e[3] - e[1], e[7] - e[5], e[11] - e[9], e[15] - e[13]); s(_pl[4], e[3] + e[2], e[7] + e[6], e[11] + e[10], e[15] + e[14]); s(_pl[5], e[3] - e[2], e[7] - e[6], e[11] - e[10], e[15] - e[14]); }
  /** Sorts the ids in vis[0..n) by keyOf into the order texture and fills the draw lists of the given passes. */
  private emit(n: number, at: number, passes: number[], parts: number[], O = this.order) {
    const B = this.bin, K = this.kinds.length * 3; B.fill(0); for (let i = 0; i < n; i++) B[this.keyOf[i] + 1]++; for (let i = 0; i < K; i++) B[i + 1] += B[i];
    passes.forEach((p, q) => { const l = this.lists[p]; l.n = 0; l.tris = 0; for (let k = 0; k < K; k++) { const c = B[k + 1] - B[k]; if (!c) continue; const ix = this.counts[k * 3 + parts[q]]; if (!ix || l.n >= DRAWS) continue; O[p * DRAWS + l.n] = at + B[k]; l.counts[l.n] = ix; l.offs[l.n] = this.starts[k * 3 + parts[q]]; l.insts[l.n] = c; l.tris += c * ix / 3; l.n++; } });
    for (let i = 0; i < n; i++) O[at + B[this.keyOf[i]]++] = this.vis[i];
  }
  private flushInst() { if (!this.dirty.size) return; const t = this.inst; if (this.dirty.size > 120) t.clearUpdateRanges(); else for (const r of this.dirty) t.addUpdateRange(r * ROW * STRIDE, ROW * STRIDE); this.dirty.clear(); t.needsUpdate = true; }
  update(cam: THREE.PerspectiveCamera) {
    if (!this.pool) return; this.stats.shadowTris = this.shadowSum; this.shadowSum = 0; this.flushInst(); _vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); let moved = this.lastVersion !== this.version; if (!moved) { const a = _vp.elements, b = this.last.elements; for (let i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > (i === 12 || i === 13 || i === 14 ? .05 : 2e-3)) { moved = true; break; } } if (!moved) return;
    const t0 = performance.now(); this.last.copy(_vp); this.lastVersion = this.version; this.planes(_vp); const e = cam.matrixWorld.elements, cx = (this.cx = e[12]), cy = e[13], cz = (this.cz = e[14]), zoom = Math.tan(cam.fov * Math.PI / 360) / .577, S = this.reach / Math.max(.25, zoom); let n = 0;
    for (let i = 0; i < this.hi; i++) { const k = this.kind[i]; if (k < 0 || this.hidden[i]) continue; const x = this.sx[i], y = this.sy[i], z = this.sz[i], r = this.sr[i], K = this.kinds[k], dx = x - cx, dy = y - cy, dz = z - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz), f = d / S; if (f > K.far) continue; let out = false; for (let p = 0; p < 6; p++) { const q = _pl[p]; if (q[0] * x + q[1] * y + q[2] * z + q[3] < -r - .3) { out = true; break; } } if (out) continue; this.vis[n] = i; this.keyOf[n++] = k * 3 + (f < K.lod0 ? 0 : f < K.lod1 ? 1 : 2); }
    this.emit(n, LIST0, [PASS.solid, PASS.glass, PASS.mesh], [0, 1, 2]); this.ranges(0, 2048); if (n) this.ranges(LIST0, n); this.meshes[1].visible = this.lists[PASS.mesh].n > 0; this.meshes[2].visible = this.lists[PASS.glass].n > 0;
    const s = this.stats; s.visible = n; s.tris = this.lists[0].tris + this.lists[1].tris + this.lists[2].tris; s.draws = this.lists[0].n + this.lists[1].n + this.lists[2].n; s.ms = s.ms * .9 + (performance.now() - t0) * .1;
  }
  private shadowSum = 0; private cx = 0; private cz = 0;
  /** Once per shadow cascade, before its pass begins. */
  private shadowList(sc: THREE.OrthographicCamera) {
    _vp.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse); this.planes(_vp); const half = (sc.right - sc.left) / 2, near = half < 60, coarse = half > 200, q = Math.min(1, this.shadowReach), lod = near && q > .6 ? 1 : 2, min = (near ? .28 : coarse ? 1.7 : .62) / q, S = 52 * this.shadowReach; let n = 0; // the coarse cascade has half-metre texels: thin poles would only flicker there
    for (let i = 0; i < this.hi; i++) { const k = this.kind[i]; if (k < 0 || this.hidden[i]) continue; const K = this.kinds[k], r = this.sr[i]; if (!K.shadow || r < min * (K.shadow === 2 ? .7 : 1) || (coarse && K.shadow === 2)) continue; const x = this.sx[i], y = this.sy[i], z = this.sz[i]; if (!near) { const q = S * Math.max(.7, r), a = x - this.cx, b = z - this.cz; if (a * a + b * b > q * q) continue; } let out = false; for (let p = 0; p < 4; p++) { const q = _pl[p]; if (q[0] * x + q[1] * y + q[2] * z + q[3] < -r) { out = true; break; } } if (out) continue; this.vis[n] = i; this.keyOf[n++] = k * 3 + lod; }
    const c = this.casts[this.turn], t = c.ring[(c.at = (c.at + 1) % c.ring.length)]; n = Math.min(n, ORDER - LIST0); this.emit(n, LIST0, [PASS.shadow], [0], this.cast); this.ranges(PASS.shadow * DRAWS, DRAWS, t); if (n) this.ranges(LIST0, n, t); c.order.value = t; this.shadowSum += this.lists[PASS.shadow].tris;
  }
}
