/**
 * Draws every plant. Near trees: multi-draws over a shared vertex buffer, sorted front to back: the depth of all leaves first, then wood,
 * then leaves lit once per visible pixel. Far trees: one instanced draw of baked cards. Understory: one instanced draw per model and level in view. All of them read position, size and tint from one float texture, so
 * choosing what to draw only writes index lists.
 */
import * as THREE from 'three'; import { WORLD } from '../../core/mapdata'; import { CELL, CELLS, MODELS, TREE_MODELS, type Stand, type Vegetation } from './data'; import type { Plants } from './plants'; import { BAND, LOW, patchCard, patchPlant, uniforms, type Kind } from './shaders'; import { LODS } from './species';
/** Slope packed to a byte, +-.64. */
const grade = (v: number) => Math.max(0, Math.min(255, Math.round((v + .64) * 200)));
/** Set on a plant id: draw only its leaves, turned about their stems (shaders.ts). */
const TWIN = 1 << 20;
const TWIN_LOD = 9;
/** Trees further than this throw their shadow as a baked card, also in the middle cascade. */
const CARD_SHADOW = 95;
const MAX_DRAWS = 4096, SLOT = 3072, ROW = 512, UNDER_FAR = LOW.gone;
/** Index list on the GPU. Uploads whole rows by hand, because three can only patch RGBA textures. */
class Ids {
  data: Uint32Array; tex: THREE.Texture; private t: WebGLTexture;
  constructor(private r: THREE.WebGLRenderer, n: number, private w = ROW) { const gl = r.getContext() as WebGL2RenderingContext, h = Math.ceil(n / w); this.data = new Uint32Array(w * h); this.t = gl.createTexture()!; const st = r.state as any; st.bindTexture(gl.TEXTURE_2D, this.t, gl.TEXTURE0); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32UI, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); this.tex = new THREE.ExternalTexture(this.t) as THREE.Texture; }
  /** Sets every unpack value itself. three skips a value that its own copy says is set already, so one changed behind its back would spoil the upload. */
  push(from: number, n: number) { if (!n) return; const gl = this.r.getContext() as WebGL2RenderingContext, st = this.r.state as any, w = this.w, y = Math.floor(from / w), h = Math.floor((from + n - 1) / w) - y + 1; st.bindTexture(gl.TEXTURE_2D, this.t, gl.TEXTURE0); for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_ALIGNMENT, 4], [gl.UNPACK_ROW_LENGTH, 0], [gl.UNPACK_SKIP_PIXELS, 0], [gl.UNPACK_SKIP_ROWS, 0]]) { gl.pixelStorei(k as number, v); st.pixelStorei(k, v); } gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, h, gl.RED_INTEGER, gl.UNSIGNED_INT, this.data, y * w); }
}
class DrawList { starts = new Int32Array(MAX_DRAWS); counts = new Int32Array(MAX_DRAWS); n = 0; tris = 0; ids: Ids; constructor(r: THREE.WebGLRenderer) { this.ids = new Ids(r, MAX_DRAWS, 64); } }
const _m = new THREE.Matrix4();
/** Four side planes of a view, enough for culling here. */
class Sides { p = new Float32Array(16); set(m: THREE.Matrix4) { const e = m.elements, P = this.p; for (let i = 0; i < 4; i++) { const r = i >> 1, s = i & 1 ? -1 : 1, a = e[3] + s * e[r], b = e[7] + s * e[4 + r], c = e[11] + s * e[8 + r], d = e[15] + s * e[12 + r], l = Math.hypot(a, b, c) || 1; P[i * 4] = a / l; P[i * 4 + 1] = b / l; P[i * 4 + 2] = c / l; P[i * 4 + 3] = d / l; } } hit(x: number, y: number, z: number, r: number) { const P = this.p; for (let i = 0; i < 16; i += 4) if (P[i] * x + P[i + 1] * y + P[i + 2] * z + P[i + 3] < -r) return false; return true; } }
export interface ForestOptions { /** 0 to 3 = low to ultra */ tier: number; /** level-of-detail distance multiplier */ detail: number; /** triangle target for the main view, the depth pre-pass not counted */ tris: number; /** trees nearer than this throw the shadow of single twigs and not of clumps (m) */ fine: number; shadows: boolean }
type Multi = THREE.Mesh & Record<string, any>;
export class Forest {
  group = new THREE.Group(); stats = { draws: 0, tris: 0, cards: 0, under: 0, shadowTris: 0, scale: 1, /** main thread time to choose plants, averaged */ ms: 0 };
  private inv: Float32Array; /** how far each understory plant is drawn */ private underFar: Float32Array; private rad: Float32Array; private mid: Float32Array; private sides = new Sides(); private lists: DrawList[]; private near!: Multi; private pre!: Multi; private wood!: Multi; private mats: THREE.Material[] = []; private cardShadows: THREE.Mesh[] = []; private under: { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; model: number; lod: number; slot: number }[] = [];
  private cand = new Uint32Array(MAX_DRAWS * 2); private key = new Uint16Array(MAX_DRAWS * 2); private lod = new Uint8Array(MAX_DRAWS * 2); private bucket = new Uint32Array(257); private frame = -1; private governor = 1; private list: Ids; private cellOrder: Uint16Array; private cellKey: Float32Array; private maxS = 1; private count: Uint32Array;
  private cardBase: number; private shadowBase: number; private shadowSpan: number; private treeCells: Uint16Array;
  constructor(r: THREE.WebGLRenderer, private V: Vegetation, private P: Plants, private o: ForestOptions, private info: { frame(): number; wind: THREE.Vector3; time(): number; wet(): number }) {
    const T = V.trees, U = V.under, n = T.n + U.n, h = Math.ceil(n / 512), data = new Float32Array(1024 * h * 4); this.inv = new Float32Array(T.n); this.underFar = new Float32Array(U.n); this.rad = new Float32Array(T.n); this.mid = new Float32Array(T.n); this.treeCells = T.cells; this.lists = [0, 1, 2, 3, 4].map(() => new DrawList(r));
    MODELS.forEach((m, i) => { const pm = P.models[i], f = m.under ? 1.5 : m.sp.id === 'datepalm' ? 1.3 : m.sp.id === 'fanpalm' ? 1.2 : m.sp.id === 'eucalyptus' ? .92 : 1; uniforms.uVegM.value[i].set(pm.h, m.sp.lean, m.sp.sway, f); if (!m.under) { const half = pm.h / 2 + .2; uniforms.uVegI.value[i].set(pm.r + .1, pm.h / 2, half, Math.hypot(half, pm.r) * .985); } });
    const put = (S: Stand, at: number, under: boolean) => { for (let i = 0; i < S.n; i++) {
      const o = (at + i) * 8, m = S.model[i], w = S.warm[i], b = S.bright[i], k = 1 + b * (under ? .16 : .2), c = [k * (1 + w * .15), k * (1 + w * .015), k * (1 - w * .16)].map(v => Math.max(0, Math.min(255, Math.round(v * 128)))); data[o] = S.x[i]; data[o + 1] = S.y[i] - (under ? .04 : .06) * S.s[i]; data[o + 2] = S.z[i]; data[o + 3] = S.s[i]; data[o + 4] = S.sy[i]; data[o + 5] = Math.floor(S.yaw[i] / 6.28319 * 256) % 256 + grade(S.gx[i]) * 256 + grade(S.gz[i]) * 65536; data[o + 6] = c[0] + c[1] * 256 + c[2] * 65536; data[o + 7] = m + Math.min(.99, S.yaw[i] / 6.2832 * .99);
      if (!under) { const M = uniforms.uVegM.value[m], I = uniforms.uVegI.value[m], z = Math.pow(Math.max(.02, M.x * S.sy[i] / 12), .6) * M.w; this.inv[i] = 1 / z; this.maxS = Math.max(this.maxS, z); this.mid[i] = S.y[i] + M.x * S.sy[i] * .5; this.rad[i] = Math.hypot(I.x * S.s[i], I.z * S.sy[i]); } else { const M = uniforms.uVegM.value[m]; this.underFar[i] = UNDER_FAR * Math.pow(Math.max(.02, M.x * S.sy[i] / 12), .6) * M.w; }
    } }; put(T, 0, false); put(U, T.n, true);
    const tex = new THREE.DataTexture(data, 1024, h, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true; tex.name = 'plants'; uniforms.tVeg.value = tex; uniforms.tVegLeaf.value = P.leaf; uniforms.tVegLeafN.value = P.leafN; uniforms.tVegBark.value = P.bark; uniforms.tVegBarkN.value = P.barkN;
    // One id texture shared by every instanced draw: understory slots, then cards, then card shadows.
    const slots = (MODELS.length - TREE_MODELS) * 2; this.cardBase = slots * SLOT; this.shadowBase = this.cardBase + Math.ceil(T.n / ROW) * ROW; this.shadowSpan = Math.ceil(T.n / ROW) * ROW; this.list = new Ids(r, this.shadowBase + this.shadowSpan * 2); uniforms.tVegIds.value = this.list.tex; this.count = new Uint32Array(slots); this.cellOrder = new Uint16Array(CELLS * CELLS); this.cellKey = new Float32Array(CELLS * CELLS);
    // The lit leaves are drawn where they match the depth pre-pass exactly. Metal promises that for `invariant` positions. Elsewhere allow a hair of difference and test alpha again.
    const gl = r.getContext(), info_ = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(info_ ? gl.getParameter(info_.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)), equal = /metal|apple/i.test(gpu) && !/[?&]vegsafe/.test(globalThis.location?.search ?? '');
    const std = (k: Kind) => patchPlant(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, metalness: 0 }), k, equal), deep = (k: Kind) => patchPlant(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), k), mat = std('leaf'), pre = deep('pre'), wood = std('wood'), dep = deep('shadow'), listMat = std('list'), listDep = deep('listShadow'), sphere = new THREE.Sphere(new THREE.Vector3(), 6000);
    mat.depthWrite = false; mat.depthFunc = equal ? THREE.EqualDepth : THREE.LessEqualDepth; pre.colorWrite = false; if (!equal) { pre.polygonOffset = true; pre.polygonOffsetFactor = 1; pre.polygonOffsetUnits = 2; }
    const geo = new THREE.BufferGeometry(); for (const k in P.attributes) geo.setAttribute(k, P.attributes[k]); geo.setIndex(P.index); geo.boundingSphere = sphere;
    const multi = (name: string, mt: THREE.Material, l: DrawList, order: number) => { const m = new THREE.Mesh(geo, mt) as Multi; m.name = name; m.isBatchedMesh = true; m._matricesTexture = tex; m._colorsTexture = null; this.use(m, l); m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = order; m.onBeforeRender = (_r: any, _s: any, cam: THREE.Camera) => { this.begin(cam as THREE.PerspectiveCamera); this.use(m, l); if (this.skip.main) m._multiDrawCount = 0; }; this.group.add(m); return m; };
    this.pre = multi('leaf depth', pre, this.lists[0], -20); this.wood = multi('wood', wood, this.lists[3], -19); const m = (this.near = multi('trees', mat, this.lists[0], 0)); m.castShadow = o.shadows; m.customDepthMaterial = dep;
    m.onBeforeShadow = (_r: any, _o: any, cam: THREE.Camera, sc: THREE.OrthographicCamera) => { this.begin(cam as THREE.PerspectiveCamera); const c = this.cast(sc), l = this.lists[c === 3 ? 4 : c === 1 ? 2 : 1]; this.use(m, l); if (c === 2 || this.skip['s' + c]) m._multiDrawCount = 0; };
    const inst = (g: THREE.InstancedBufferGeometry, at: number) => { g.setAttribute('aBase', new THREE.InstancedBufferAttribute(new Float32Array([at]), 1, false, 1 << 24)); g.boundingSphere = sphere; g.instanceCount = 0; return g; };
    for (let i = TREE_MODELS; i < MODELS.length; i++) for (let l = 0; l < 2; l++) { const slot = (i - TREE_MODELS) * 2 + l, g = inst(new THREE.InstancedBufferGeometry(), slot * SLOT); for (const k in P.attributes) g.setAttribute(k, P.attributes[k]); g.setIndex(P.index); g.setDrawRange(...P.models[i].lods[l]); const q = new THREE.Mesh(g, listMat); q.name = MODELS[i].sp.id; q.frustumCulled = false; q.receiveShadow = true; q.castShadow = o.shadows; q.customDepthMaterial = listDep; q.onBeforeRender = (_r, _s, cam) => { this.begin(cam as THREE.PerspectiveCamera); g.instanceCount = this.skip.under ? 0 : this.count[slot]; }; (q as any).onBeforeShadow = (_r: any, _o: any, cam: THREE.Camera, sc: THREE.OrthographicCamera) => { this.begin(cam as THREE.PerspectiveCamera); g.instanceCount = this.cast(sc) === 0 && !this.skip.s0 ? this.count[slot] : 0; }; this.under.push({ mesh: q, geo: g, model: i, lod: l, slot }); this.group.add(q); }
    const corner = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3), zero = new THREE.BufferAttribute(new Float32Array(12), 3), quad = (at: number) => { const g = inst(new THREE.InstancedBufferGeometry(), at); g.setAttribute('position', corner); g.setAttribute('normal', zero); g.setIndex([0, 1, 2, 2, 1, 3]); return g; };
    const cardMat = patchCard(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, metalness: 0 }), {}), cg = quad(this.cardBase), c = new THREE.Mesh(cg, cardMat); c.name = 'far trees'; c.frustumCulled = false; c.receiveShadow = true; c.renderOrder = 1; c.onBeforeRender = (_r, _s, cam) => { this.begin(cam as THREE.PerspectiveCamera); cg.instanceCount = this.skip.cards ? 0 : this.stats.cards; }; this.group.add(c);
    const cardDep = patchCard(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), { shadow: true });
    for (const c of [1, 2]) { const sg = quad(this.shadowBase + (c - 1) * this.shadowSpan), s = new THREE.Mesh(sg, cardMat); s.name = 'tree card shadows'; s.frustumCulled = false; s.castShadow = o.shadows; s.customDepthMaterial = cardDep; s.onBeforeRender = () => { sg.instanceCount = 0; }; (s as any).onBeforeShadow = (_r: any, _o: any, cam: THREE.Camera, sc: THREE.OrthographicCamera) => { this.begin(cam as THREE.PerspectiveCamera); sg.instanceCount = this.cast(sc) === c && !this.skip['s' + c] ? this.castCards[c] : 0; }; this.cardShadows.push(s); this.group.add(s); }
    this.mats.push(mat, pre, wood, dep, listMat, listDep, cardMat, cardDep); this.setTier(o);
  }
  private use(m: Multi, l: DrawList) { m._indirectTexture = l.ids.tex; m._multiDrawStarts = l.starts; m._multiDrawCounts = l.counts; m._multiDrawCount = l.n; }
  /** Can change while playing. */
  setTier(o: Partial<ForestOptions>) { Object.assign(this.o, o); for (const m of this.mats) { const d = (m.defines ??= {}); if (d.VEG_TIER === this.o.tier) continue; d.VEG_TIER = this.o.tier; m.needsUpdate = true; } }
  /** What each cascade was last filled for. */ private castAt = [0, 1, 2, 3].map(() => new Float64Array(5)); private castCards = [0, 0, 0, 0]; private castTris = [0, 0, 0, 0];
  /** 3 = the look straight down that env uses to keep rain off sheltered ground. */ private cascade(sc: THREE.OrthographicCamera) { return sc.right < 40 ? 0 : sc.right > 200 ? 2 : sc.right < 60 && sc.matrixWorld.elements[9] > .9999 ? 3 : 1; }
  /**
   * Call before the first pass of a frame (scene.onBeforeRender). Chooses and uploads everything here, because an upload in the middle of a pass makes
   * tile-based GPUs write the whole target out and read it back. Without this call the same work happens in the first hook that needs it.
   */
  prepare(cam: THREE.PerspectiveCamera, shadow: { getCamera(i: number): THREE.OrthographicCamera } | null) { this.begin(cam); if (shadow) for (let i = 0; i < 3; i++) this.cast(shadow.getCamera(i)); }
  /** Casters of one cascade. They are chosen again only when its camera has moved. */
  private cast(sc: THREE.OrthographicCamera): number {
    const c = this.cascade(sc), e = sc.matrixWorld.elements, A = this.castAt[c]; if (A[0] === e[12] && A[1] === e[13] && A[2] === e[14] && A[3] === e[8] && A[4] === e[9]) return c; A[0] = e[12]; A[1] = e[13]; A[2] = e[14]; A[3] = e[8]; A[4] = e[9]; if (c < 3) this.light(sc);
    if (c === 2) this.castTris[2] = this.farCasters(sc) * 2; else { const l = this.lists[c === 3 ? 4 : c + 1]; this.casters(sc, l, c); this.castTris[c] = l.tris; } return c;
  }
  private light(sc: THREE.Camera) { const e = sc.matrixWorld.elements; uniforms.uVegSun.value.set(e[8], e[9], e[10]).normalize(); }
  /** First hook of a frame does the choosing, with the camera the frame is really drawn with. */
  private begin(cam: THREE.PerspectiveCamera) {
    const t0 = performance.now();
    const f = this.info.frame(); if (f === this.frame) return; this.frame = f; const e = cam.matrixWorld.elements, w = this.info.wind, l = Math.hypot(w.x, w.z) || 1, fov = Math.tan(THREE.MathUtils.degToRad(30)) / Math.max(.05, Math.tan(THREE.MathUtils.degToRad((cam.fov ?? 60) / 2)));
    const s = this.o.detail * this.governor * Math.min(4, Math.max(.7, fov)); this.stats.scale = s; uniforms.uVegCam.value.set(e[12], e[13], e[14], 1 / s); uniforms.uVegWind.value.set(w.x / l, w.z / l, l, this.info.time()); uniforms.uVegWet.value = this.info.wet(); this.stats.shadowTris = this.castTris[0] + this.castTris[1] + this.castTris[2];
    this.sides.set(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); this.selectCards(cam, s); this.select(e[12], e[13], e[14], s); this.selectUnder(e[12], e[13], e[14], s);
    const t = this.stats.tris; this.governor = Math.max(.35, Math.min(1, this.governor * (t > this.o.tris ? .985 : t < this.o.tris * .82 ? 1.006 : 1))); this.stats.ms += (performance.now() - t0 - this.stats.ms) * .05;
  }
  /** Trees near enough for a mesh, every frame. */
  private select(cx: number, cy: number, cz: number, s: number) {
    const T = this.V.trees, half = CELL / 2, reach = BAND.gone * this.maxS * s, max = this.cand.length - 3, x0 = Math.max(0, Math.floor((cx - reach - WORLD.x0) / CELL)), x1 = Math.min(CELLS - 1, Math.floor((cx + reach - WORLD.x0) / CELL)), z0 = Math.max(0, Math.floor((cz - reach - WORLD.z0) / CELL)), z1 = Math.min(CELLS - 1, Math.floor((cz + reach - WORLD.z0) / CELL)); let n = 0;
    for (let j = z0; j <= z1; j++) for (let q = x0; q <= x1; q++) { const c = j * CELLS + q, a = T.first[c], e = T.first[c + 1]; if (a === e || !this.sides.hit(WORLD.x0 + q * CELL + half, (T.lo[c] + T.hi[c]) / 2, WORLD.z0 + j * CELL + half, Math.hypot(half + 6, half + 6, (T.hi[c] - T.lo[c]) / 2))) continue;
      for (let i = a; i < e; i++) { const dx = T.x[i] - cx, dy = this.mid[i] - cy, dz = T.z[i] - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz), f = d * this.inv[i] / s; if (f >= BAND.gone || n >= max || !this.sides.hit(T.x[i], this.mid[i], T.z[i], this.rad[i])) continue; const k = Math.min(1023, d); if (f < BAND.thin1) { this.cand[n] = i; this.key[n] = k; this.lod[n++] = 0; if (f < BAND.twin1 && this.o.tier > 0 && T.model[i] >= this.palms) { this.cand[n] = i; this.key[n] = k; this.lod[n++] = TWIN_LOD; } } else { if (f < BAND.clump1) { this.cand[n] = i; this.key[n] = k; this.lod[n++] = 1; } if (f >= BAND.clump0) { this.cand[n] = i; this.key[n] = k; this.lod[n++] = 2; } } }
    }
    const L = this.lists[0]; this.fill(L, n, this.lists[3]); this.stats.draws = L.n * 2 + this.lists[3].n; this.stats.tris = L.tris;
  }
  private cardsAt = new Float64Array(9);
  /** Far trees: tens of thousands, and the list hardly changes. So it is built a little too wide, and again only after the camera moved 4 m or turned 3 degrees. */
  private selectCards(cam: THREE.PerspectiveCamera, s: number) {
    const e = cam.matrixWorld.elements, p = cam.projectionMatrix.elements, A = this.cardsAt, cx = e[12], cy = e[13], cz = e[14]; if (this.stats.cards && (A[0] - cx) ** 2 + (A[1] - cy) ** 2 + (A[2] - cz) ** 2 < 16 && A[3] * e[8] + A[4] * e[9] + A[5] * e[10] > .99863 && Math.abs(A[6] / s - 1) < .03 && Math.abs(A[7] / p[0] - 1) < .01 && Math.abs(A[8] / p[5] - 1) < .01) return; A.set([cx, cy, cz, e[8], e[9], e[10], s, p[0], p[5]]);
    const T = this.V.trees, half = CELL / 2, order = this.cellOrder, ck = this.cellKey, reach = BAND.gone * this.maxS * s, b = this.bucket, arr = this.list.data, far = 6400, cells = this.treeCells, tmp = this.tmp, from = BAND.card0 * .94; let nc = 0; b.fill(0);
    // cells in view, near to far (bucketed by distance)
    for (let q = 0; q < cells.length; q++) { const c = cells[q], x = WORLD.x0 + (c % CELLS) * CELL + half, z = WORLD.z0 + Math.floor(c / CELLS) * CELL + half, y = (T.lo[c] + T.hi[c]) / 2, d = Math.hypot(x - cx, y - cy, z - cz), r = Math.hypot(half + 6, half + 6, (T.hi[c] - T.lo[c]) / 2); if (!this.sides.hit(x, y, z, r + 4 + d * .07)) continue; ck[c] = Math.max(0, d - r); const k = Math.min(255, Math.floor(Math.sqrt(d / far) * 256)); b[k + 1]++; tmp[nc] = c; this.tmpK[nc++] = k; }
    for (let i = 0; i < 256; i++) b[i + 1] += b[i]; for (let q = 0; q < nc; q++) order[b[this.tmpK[q]]++] = tmp[q];
    let n = this.cardBase; for (let q = 0; q < nc; q++) { const c = order[q], a = T.first[c], e = T.first[c + 1]; if (ck[c] > reach) { for (let i = a; i < e; i++) arr[n++] = i; continue; } for (let i = a; i < e; i++) { const dx = T.x[i] - cx, dy = this.mid[i] - cy, dz = T.z[i] - cz; if (Math.sqrt(dx * dx + dy * dy + dz * dz) * this.inv[i] / s >= from) arr[n++] = i; } }
    this.stats.cards = n - this.cardBase; this.list.push(this.cardBase, this.stats.cards);
  }
  /** first model that is not a palm; fronds need no second set */ private palms = MODELS.findIndex(m => !m.sp.id.endsWith('palm'));
  private tmp = new Uint16Array(CELLS * CELLS); private tmpK = new Uint8Array(CELLS * CELLS);
  /** Candidates → multi-draw arrays, ordered by distance so near leaves hide far ones. With `W`, leaves go to L and wood to W; without it whole trees go to L. */
  private fill(L: DrawList, n: number, W?: DrawList) {
    const b = this.bucket, T = this.V.trees, order = this.order; b.fill(0); for (let i = 0; i < n; i++) b[(this.key[i] >> 2) + 1]++; for (let i = 0; i < 256; i++) b[i + 1] += b[i]; for (let i = 0; i < n; i++) order[b[this.key[i] >> 2]++] = i;
    let t = 0, p = 0, q = 0; const put = (l: DrawList, at: number, id: number, start: number, count: number) => { l.ids.data[at] = id; l.starts[at] = start * 4; l.counts[at] = count; t += count; };
    for (let j = 0; j < n && p < MAX_DRAWS; j++) { const i = order[j], k = this.cand[i], M = this.P.models[T.model[k]], twin = this.lod[i] === TWIN_LOD, l = twin ? 0 : Math.min(LODS - 1, this.lod[i]), [a, c] = M.lods[l], [wood, litter] = M.parts[l]; if (!W) put(L, p++, k, a, c); else if (twin) put(L, p++, k | TWIN, a + wood + litter, c - wood - litter); else { if (wood) put(W, q++, k, a, wood); if (c > wood) put(L, p++, k, a + wood, c - wood); } }
    L.n = p; L.tris = t / 3; L.ids.push(0, p); if (W) { W.n = q; W.ids.push(0, q); }
  }
  private order = new Uint16Array(MAX_DRAWS * 2);
  private selectUnder(cx: number, cy: number, cz: number, s: number) {
    const U = this.V.under, D = this.list.data, C = this.count, R = Math.min(260, UNDER_FAR * 1.6 * s), near = 26 * s, off = this.V.trees.n; C.fill(0); const x0 = Math.max(0, Math.floor((cx - R - WORLD.x0) / CELL)), x1 = Math.min(CELLS - 1, Math.floor((cx + R - WORLD.x0) / CELL)), z0 = Math.max(0, Math.floor((cz - R - WORLD.z0) / CELL)), z1 = Math.min(CELLS - 1, Math.floor((cz + R - WORLD.z0) / CELL));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const c = j * CELLS + i, a = U.first[c], e = U.first[c + 1]; if (a === e) continue; const x = WORLD.x0 + i * CELL + 16, z = WORLD.z0 + j * CELL + 16, y = (U.lo[c] + U.hi[c]) / 2, r = 25 + (U.hi[c] - U.lo[c]) / 2; if (!this.sides.hit(x, y, z, r + 4)) continue;
      for (let k = a; k < e; k++) { const m = U.model[k], dx = U.x[k] - cx, dy = U.y[k] - cy, dz = U.z[k] - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > this.underFar[k] * s || !this.sides.hit(U.x[k], U.y[k] + .6, U.z[k], 2)) continue; const slot = (m - TREE_MODELS) * 2 + (d < near ? 0 : 1); if (C[slot] < SLOT) D[slot * SLOT + C[slot]++] = off + k; } }
    let t = 0, n = 0; for (const u of this.under) { const c = C[u.slot]; if (!c) continue; n++; t += c * this.P.models[u.model].lods[u.lod][1] / 3; this.list.push(u.slot * SLOT, c); } this.stats.under = n; this.stats.tris += t;
  }
  private shadowSides = new Sides();
  /** Trees whose shadow can fall inside a near cascade, those nearest the sun first: what they hide is never shaded. Level 1 close by, clump cards further out, then baked cards. */
  private casters(sc: THREE.OrthographicCamera, L: DrawList, c0: number) {
    const T = this.V.trees, S = this.shadowSides, close = c0 === 0; S.set(_m.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse)); const cam = uniforms.uVegCam.value, up = Math.max(.08, uniforms.uVegSun.value.y), R = sc.right * 1.75 + Math.min(420, 32 / up), max = this.cand.length - 1, D = this.list.data, sun = uniforms.uVegSun.value; let n = 0, q = this.shadowBase;
    const x0 = Math.max(0, Math.floor((cam.x - R - WORLD.x0) / CELL)), x1 = Math.min(CELLS - 1, Math.floor((cam.x + R - WORLD.x0) / CELL)), z0 = Math.max(0, Math.floor((cam.z - R - WORLD.z0) / CELL)), z1 = Math.min(CELLS - 1, Math.floor((cam.z + R - WORLD.z0) / CELL));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const c = j * CELLS + i, a = T.first[c], e = T.first[c + 1]; if (a === e) continue; if (!S.hit(WORLD.x0 + i * CELL + 16, (T.lo[c] + T.hi[c]) / 2, WORLD.z0 + j * CELL + 16, 30 + (T.hi[c] - T.lo[c]) / 2)) continue; for (let k = a; k < e && n < max; k++) { if (!S.hit(T.x[k], this.mid[k], T.z[k], this.rad[k])) continue; const d = Math.hypot(T.x[k] - cam.x, T.z[k] - cam.z); if (c0 === 1 && d > CARD_SHADOW) { D[q++] = k; continue; } this.cand[n] = k; this.key[n] = this.skip.sun ? Math.min(1023, d) : Math.max(0, Math.min(1023, 512 - ((T.x[k] - cam.x) * sun.x + (this.mid[k] + this.rad[k] - cam.y) * sun.y + (T.z[k] - cam.z) * sun.z) * 1.6)); this.lod[n++] = close && d < this.o.fine ? 1 : 2; } }
    this.fill(L, n); const m = q - this.shadowBase; if (c0 === 1) { this.castCards[1] = m; this.list.push(this.shadowBase, m); } L.tris += m * 2;
  }
  private farCasters(sc: THREE.OrthographicCamera): number { const T = this.V.trees, S = this.shadowSides, D = this.list.data; S.set(_m.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse)); const at = this.shadowBase + this.shadowSpan; let n = at; for (let q = 0; q < this.treeCells.length; q++) { const c = this.treeCells[q]; if (S.hit(WORLD.x0 + (c % CELLS) * CELL + 16, (T.lo[c] + T.hi[c]) / 2, WORLD.z0 + Math.floor(c / CELLS) * CELL + 16, 30)) for (let k = T.first[c]; k < T.first[c + 1]; k++) D[n++] = k; } n -= at; this.list.push(at, n); this.castCards[2] = n; return n; }
  /** for profiling: leave parts out. main, cards, under, s0, s1, s2 */ skip: Record<string, boolean> = {};
  /** live knobs: transmitted light, sheen, crown darkening, card alpha cut */ look = uniforms.uVegLook.value; u = uniforms;
  set detail(v: number) { this.o.detail = v; } get detail() { return this.o.detail; } set shadows(on: boolean) { for (const m of [this.near, ...this.cardShadows, ...this.under.map(u => u.mesh)]) m.castShadow = on; }
}
