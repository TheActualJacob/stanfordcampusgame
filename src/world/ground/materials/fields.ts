/**
 * Three small maps that follow the camera, drawn from above:
 *   cover  what the generator really put on the ground, 0.2 m per texel. R lawn, G open terrain (turf counts as half of each; what is missing to 1 is hard), B height above the bare terrain (0..0.5 m), A closeness to a building wall (1 inside).
 *   ways   the road, path or pitch at each point, 0.5 m per texel, read without filtering: R distance along plus an offset per way, G signed distance across (right positive), B heading, A packed type, lanes, half width and strength.
 *   kerb   the nearest curb line within half a metre or so, 0.25 m per texel, read without filtering: R distance along, G signed distance across (pavement side positive), B heading, A 1 + painted zone * 2 + curb height share * .9.
 * They give the materials and the grass exact edges, lanes and joints without extra vertex data in the ground meshes.
 */
import * as THREE from 'three';
import { stripAt, CHUNKS, Cls, WORLD } from '../../../core/mapdata';
import type { Game } from '../../../core/types';
import { CURB_STRIDE } from '../gen/curbs';
import { CURB_H, GUTTER_W, type Chain, type Net } from '../gen/net';
import { HEIGHT_GLSL } from './glsl/height';

export const COVER_SIZE = 204.8, COVER_RES = 1024, COARSE = 64, WAYS_CELL = 0.5, WAYS_RES = 1024, WAYS_SIZE = WAYS_CELL * WAYS_RES, KERB_CELL = 0.25, KERB_RES = 1024, KERB_SIZE = KERB_CELL * KERB_RES;
/** The maps move in steps, so that texels keep their world position. */
const COVER_STEP = 12.8, WAYS_STEP = 64, KERB_STEP = 16, WALL_REACH = 1.6;
/** How far the kerb map reaches from the curb line: onto the road past the gutter pan, and onto the pavement. */
const KERB_ROAD = GUTTER_W + 0.4, KERB_WALK = 0.6;
/** What a square of the coarse map can hold. */
export const HOLDS = { green: 1, dry: 2, bare: 4, leaves: 8, border: 16, curb: 32 } as const;
export const WAY = { road: 1, oneway: 2, path: 3, pitch: 4, lot: 5 } as const;

const PASS_VERT = /* glsl */`
  uniform vec4 uRect; uniform highp sampler2D gHeight; varying float vRaise; ${HEIGHT_GLSL}
  void main() { vec4 w = modelMatrix * vec4(position, 1.); vRaise = w.y - gGroundY(w.xz); gl_Position = vec4((w.xz - uRect.xy) * uRect.z * 2. - 1., - w.y / 1000., 1.); }`;
const PASS_FRAG = /* glsl */`uniform vec2 uClass; varying float vRaise; void main() { gl_FragColor = vec4(uClass, clamp(vRaise * 2., 0., 1.), 0.); }`;
const WALL_VERT = /* glsl */`uniform vec4 uRect; attribute vec3 wall; varying vec3 vWall; void main() { vWall = wall; gl_Position = vec4((position.xz - uRect.xy) * uRect.z * 2. - 1., 0., 1.); }`;
const WALL_FRAG = /* glsl */`varying vec3 vWall; void main() { float d = length(vec2(max(0., max(-vWall.x, vWall.x - vWall.z)), max(0., vWall.y))); gl_FragColor = vec4(0., 0., 0., clamp(1. - d / ${WALL_REACH.toFixed(2)}, 0., 1.)); }`;
const WAY_VERT = /* glsl */`uniform vec4 uRect; attribute vec4 way; attribute float fade; varying vec4 vWay; varying float vFade; void main() { vWay = way; vFade = fade; gl_Position = vec4((position.xz - uRect.xy) * uRect.z * 2. - 1., - position.y / 100., 1.); }`;
const WAY_FRAG = /* glsl */`varying vec4 vWay; varying float vFade; void main() { gl_FragColor = vec4(vWay.xyz, floor(vWay.w + .5) + clamp(vFade, 0., 1.) * .9); }`;

const COARSE_FRAG = /* glsl */`uniform sampler2D t; uniform sampler2D s; uniform vec4 uRect; varying vec2 u;
  void main() { vec4 c = textureLod(t, u, 4.), m = vec4(0.), l = vec4(1.); vec2 w = (u / uRect.z + uRect.xy - vec2(${WORLD.x0.toFixed(1)}, ${WORLD.z0.toFixed(1)})) / ${WORLD.size.toFixed(1)}; for (int k = 0; k < 5; k ++) { vec4 q = textureLod(s, w + (k == 4 ? vec2(0.) : vec2(k & 1, k >> 1) * 2. - 1.) * ${(1.4 / WORLD.size).toFixed(7)}, 0.); m = max(m, q); l = min(l, q); }
    gl_FragColor = vec4(max(c.r, c.g * smoothstep(.2, .3, m.r)), c.g * smoothstep(.75, .6, l.r), (step(.02, c.g * smoothstep(.3, .45, m.g)) * 128. + step(.004, c.r + c.g) * step(c.r + c.g, .996) * 64. + step(.002, c.b) * 32.) / 255., m.b); }`;

const KERB_VERT = /* glsl */`uniform vec4 uRect; attribute vec4 kerb; varying vec4 vKerb; void main() { vKerb = kerb; gl_Position = vec4((position.xz - uRect.xy) * uRect.z * 2. - 1., position.y * 2. - 1., 1.); }`;
const KERB_FRAG = /* glsl */`varying vec4 vKerb; void main() { gl_FragColor = vKerb; }`;

interface Near { x0: number; z0: number; meshes: THREE.Mesh[]; kerb: THREE.Mesh | null }
interface Rect { value: THREE.Vector4 }

export class Fields {
  readonly cover: THREE.WebGLRenderTarget; readonly ways: THREE.WebGLRenderTarget; readonly kerb: THREE.WebGLRenderTarget;
  /** x0, z0, 1 / size, 1 once drawn */ readonly coverRect: Rect = { value: new THREE.Vector4(1e6, 1e6, 1 / COVER_SIZE, 0) }; readonly waysRect: Rect = { value: new THREE.Vector4(1e6, 1e6, 1 / WAYS_SIZE, 0) }; readonly kerbRect: Rect = { value: new THREE.Vector4(1e6, 1e6, 1 / KERB_SIZE, 0) };
  /** What each 3.2 m square can hold, for the CPU, see HOLDS. */ readonly coarse = new Uint8Array(COARSE * COARSE); coarseAt: [number, number] | null = null;
  private scene = new THREE.Scene(); private wayScene = new THREE.Scene(); private kerbScene = new THREE.Scene(); private cam = new THREE.Camera(); private near = new Map<THREE.Object3D, Near>(); private buildings = new Map<number, THREE.Object3D>(); private wayMeshes = new Map<number, THREE.Object3D>();
  private dirty = true; private kerbDirty = true; private reading = false; private stale = false; private classes = new Map<string, THREE.ShaderMaterial>(); private wallMat: THREE.ShaderMaterial; private fillMat: THREE.ShaderMaterial; private wayMat: THREE.ShaderMaterial; private kerbMat: THREE.ShaderMaterial;
  private small = new THREE.WebGLRenderTarget(COARSE, COARSE, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); private copyScene = new THREE.Scene(); private copy: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(private g: Game, private net: Net, private height: THREE.Texture, splat: THREE.Texture) {
    this.cover = new THREE.WebGLRenderTarget(COVER_RES, COVER_RES, { samples: g.settings.quality === 'low' ? 2 : 4 /* coverage at the borders gives their place to a few centimetres */, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); this.cover.texture.anisotropy = 4;
    const z = WAYS_RES === KERB_RES ? new THREE.DepthTexture(WAYS_RES, WAYS_RES, THREE.UnsignedIntType) : undefined; // only needed while one of them is drawn, so they share it
    this.ways = new THREE.WebGLRenderTarget(WAYS_RES, WAYS_RES, { depthTexture: z, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.kerb = new THREE.WebGLRenderTarget(KERB_RES, KERB_RES, { depthTexture: z, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const flat = { side: THREE.DoubleSide, depthTest: false, depthWrite: false } as const;
    this.wallMat = new THREE.ShaderMaterial({ ...flat, uniforms: { uRect: this.coverRect }, vertexShader: WALL_VERT, fragmentShader: WALL_FRAG, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, blendEquation: THREE.AddEquation, blendEquationAlpha: THREE.MaxEquation });
    this.fillMat = new THREE.ShaderMaterial({ ...flat, uniforms: { uRect: this.coverRect }, vertexShader: 'uniform vec4 uRect; void main() { gl_Position = vec4((position.xz - uRect.xy) * uRect.z * 2. - 1., 0., 1.); }', fragmentShader: 'void main() { gl_FragColor = vec4(0., 0., 0., 1.); }', transparent: true, blending: THREE.NoBlending });
    this.wayMat = new THREE.ShaderMaterial({ uniforms: { uRect: this.waysRect }, vertexShader: WAY_VERT, fragmentShader: WAY_FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending });
    this.kerbMat = new THREE.ShaderMaterial({ uniforms: { uRect: this.kerbRect }, vertexShader: KERB_VERT, fragmentShader: KERB_FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending });
    this.copy = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { t: { value: this.cover.texture }, s: { value: splat }, uRect: this.coverRect }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: COARSE_FRAG, depthTest: false, depthWrite: false, blending: THREE.NoBlending })); this.copy.frustumCulled = false; this.copyScene.add(this.copy);
  }

  /** What a ground mesh counts as in the cover map. */
  private classOf(layer: string): THREE.ShaderMaterial {
    const key = layer === 'lawn' || layer === 'turf' || layer === 'terrain' ? layer : 'hard'; let m = this.classes.get(key);
    if (!m) { const v = key === 'lawn' ? [1, 0] : key === 'turf' ? [0.5, 0.5] : key === 'terrain' ? [0, 1] : [0, 0]; m = new THREE.ShaderMaterial({ uniforms: { uRect: this.coverRect, uClass: { value: new THREE.Vector2(v[0], v[1]) }, gHeight: { value: this.height } }, vertexShader: PASS_VERT, fragmentShader: PASS_FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending }); this.classes.set(key, m); }
    return m;
  }
  /** A detailed chunk appeared. Its geometry is shared, not copied. */
  add(group: THREE.Group) {
    const meshes: THREE.Mesh[] = [];
    for (const o of group.children as THREE.Mesh[]) { if (o.name === 'paint' || !o.geometry) continue; const m = new THREE.Mesh(o.geometry, this.classOf(o.name)); m.position.copy(group.position); m.frustumCulled = false; m.updateMatrixWorld(); m.matrixAutoUpdate = false; meshes.push(m); this.scene.add(m); }
    const kerb = group.userData.curbs?.length ? new THREE.Mesh(kerbRibbon(group.userData.curbs), this.kerbMat) : null; if (kerb) { kerb.frustumCulled = false; this.kerbScene.add(kerb); }
    this.near.set(group, { x0: group.position.x, z0: group.position.z, meshes, kerb }); this.dirty = this.kerbDirty = true;
  }
  remove(group: THREE.Object3D) { const n = this.near.get(group); if (!n) return; for (const m of n.meshes) this.scene.remove(m); if (n.kerb) { this.kerbScene.remove(n.kerb); n.kerb.geometry.dispose(); } this.near.delete(group); this.dirty = this.kerbDirty = true; }

  /** Once per frame, before drawing. A map is redrawn only when the camera has moved a step or chunks changed. */
  update(x: number, z: number) {
    const at = (v: number, step: number, size: number) => Math.round(v / step) * step - size / 2, c = this.coverRect.value, w = this.waysRect.value, cx = at(x, COVER_STEP, COVER_SIZE), cz = at(z, COVER_STEP, COVER_SIZE), wx = at(x, WAYS_STEP, WAYS_SIZE), wz = at(z, WAYS_STEP, WAYS_SIZE), k = this.kerbRect.value, kx = at(x, KERB_STEP, KERB_SIZE), kz = at(z, KERB_STEP, KERB_SIZE);
    if (this.kerbDirty || k.x !== kx || k.y !== kz) { this.kerbDirty = false; k.set(kx, kz, 1 / KERB_SIZE, 1); this.draw(this.kerb, this.kerbScene); }
    if (++this.look % 45 === 0 && c.w && this.drives().length !== this.garages) this.dirty = true; // houses arrive after the ground
    if (this.dirty || c.x !== cx || c.y !== cz) { this.dirty = false; c.set(cx, cz, 1 / COVER_SIZE, 1); this.drawCover(); }
    if (w.x !== wx || w.y !== wz) { w.set(wx, wz, 1 / WAYS_SIZE, 1); this.drawWays(); }
  }
  /** Draws all maps anew. For the start, see `prepare` in core/shaders.ts. */
  redraw(x: number, z: number) { this.dirty = this.kerbDirty = true; this.waysRect.value.x = 1e9; this.update(x, z); }
  private draw(target: THREE.WebGLRenderTarget, scene: THREE.Scene) {
    const R = this.g.renderer, old = R.getRenderTarget(), auto = R.autoClear, a = R.getClearAlpha(), c = R.getClearColor(new THREE.Color());
    R.setRenderTarget(target); R.setClearColor(0x000000, 0); R.autoClear = true; R.render(scene, this.cam); R.setRenderTarget(old); R.setClearColor(c, a); R.autoClear = auto;
  }
  /** Driveways belong to the buildings and lie a few centimetres above the ground. Drawn as hard here, or grass would grow through them. */
  private slabs: THREE.Mesh | null = null; private garages = -1; private look = 0;
  private drives() { const { x, y } = this.coverRect.value; return (this.g.buildings?.doorsNear(x + COVER_SIZE / 2, y + COVER_SIZE / 2, COVER_SIZE * .72) ?? []).filter(d => d.drive); }
  private driveways() {
    const list = this.drives(), pos: number[] = [], idx: number[] = []; this.garages = list.length; if (this.slabs) { this.scene.remove(this.slabs); this.slabs.geometry.dispose(); this.slabs = null; } if (!list.length) return;
    for (const d of list) { const c = Math.cos(d.heading), s = Math.sin(d.heading), h = d.width / 2 + .16, n = Math.ceil(d.drive! / 2.5), b = pos.length / 3; for (let i = 0; i <= n; i++) for (const k of [-1, 1]) { const u = d.drive! * i / n, X = d.x + c * u - s * h * k, Z = d.z + s * u + c * h * k; pos.push(X, this.g.map.top(X, Z) + .16, Z); if (i && k > 0) { const v = b + i * 2; idx.push(v - 2, v - 1, v, v - 1, v + 1, v); } } }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setIndex(idx); this.slabs = new THREE.Mesh(q, this.classOf('driveway')); this.slabs.frustumCulled = false; this.slabs.renderOrder = 1; this.scene.add(this.slabs);
  }
  private drawCover() {
    this.driveways();
    const { x, y } = this.coverRect.value; for (const n of this.near.values()) { const v = n.x0 < x + COVER_SIZE && n.x0 + WORLD.chunk > x && n.z0 < y + COVER_SIZE && n.z0 + WORLD.chunk > y; for (const m of n.meshes) m.visible = v; }
    this.cached(this.buildings, this.scene, x, y, COVER_SIZE, k => this.buildingMeshes(k)); this.draw(this.cover, this.scene); this.draw(this.small, this.copyScene); this.readBack();
  }
  private readBack() {
    if (this.reading) { this.stale = true; return; } this.reading = true; this.stale = false; const at: [number, number] = [this.coverRect.value.x, this.coverRect.value.y], buf = new Uint8Array(COARSE * COARSE * 4);
    this.g.renderer.readRenderTargetPixelsAsync(this.small, 0, 0, COARSE, COARSE, buf).then(() => { for (let i = 0; i < this.coarse.length; i++) this.coarse[i] = (buf[i * 4] > 5 ? HOLDS.green : 0) | (buf[i * 4 + 1] > 5 ? HOLDS.dry : 0) | (buf[i * 4 + 2] & 128 ? HOLDS.bare : 0) | (buf[i * 4 + 2] & 64 ? HOLDS.border : 0) | (buf[i * 4 + 2] & 32 ? HOLDS.curb : 0) | (buf[i * 4 + 3] > 5 ? HOLDS.leaves : 0); this.coarseAt = at; }, () => {}).finally(() => { this.reading = false; if (this.stale) this.readBack(); });
  }
  private drawWays() { const { x, y } = this.waysRect.value; this.cached(this.wayMeshes, this.wayScene, x, y, WAYS_SIZE, k => this.wayMesh(k)); this.draw(this.ways, this.wayScene); }
  /** Shows the helper meshes of the chunks under a window, building them on first use and dropping old ones. */
  private cached(all: Map<number, THREE.Object3D>, scene: THREE.Scene, x: number, z: number, size: number, make: (k: number) => THREE.Object3D) {
    const C = WORLD.chunk, lo = (v: number) => Math.max(0, Math.floor(v / C)), hi = (v: number) => Math.min(CHUNKS - 1, Math.floor(v / C)), keep = new Set<number>();
    for (let j = lo(z - WORLD.z0); j <= hi(z + size - WORLD.z0); j++) for (let i = lo(x - WORLD.x0); i <= hi(x + size - WORLD.x0); i++) { const k = j * CHUNKS + i; keep.add(k); let m = all.get(k); if (!m) { m = make(k); all.set(k, m); scene.add(m); } m.visible = true; }
    for (const [k, m] of all) if (!keep.has(k)) { m.visible = false; if (all.size > 24) { scene.remove(m); m.traverse(o => (o as THREE.Mesh).geometry?.dispose()); all.delete(k); } }
  }

  /** Footprints as solid fills plus a ribbon along each wall that fades outwards. */
  private buildingMeshes(k: number): THREE.Object3D {
    const ci = k % CHUNKS, cj = Math.floor(k / CHUNKS), x0 = WORLD.x0 + ci * WORLD.chunk, z0 = WORLD.z0 + cj * WORLD.chunk, pos: number[] = [], wall: number[] = [], idx: number[] = [], fill: number[] = [], fidx: number[] = [], P = WALL_REACH + 0.1;
    for (const b of this.g.map.buildingGrid.query(x0, z0, x0 + WORLD.chunk, z0 + WORLD.chunk)) {
      if (b.part || b.use === 'canopy' || b.minH > 1.5 || Math.floor((b.cx - WORLD.x0) / WORLD.chunk) !== ci || Math.floor((b.cz - WORLD.z0) / WORLD.chunk) !== cj) continue;
      const loops = b.rings.map(r => { const v: THREE.Vector2[] = []; for (let i = 0; i + 1 < r.length; i += 2) v.push(new THREE.Vector2(r[i], r[i + 1])); if (v.length > 3 && v[0].distanceToSquared(v[v.length - 1]) < 1e-6) v.pop(); return v; }).filter(v => v.length > 2); if (!loops.length) continue;
      const base = fill.length / 3; for (const l of loops) for (const v of l) fill.push(v.x, 0, v.y); for (const t of THREE.ShapeUtils.triangulateShape(loops[0], loops.slice(1))) fidx.push(base + t[0], base + t[1], base + t[2]);
      loops.forEach((l, n) => { const s = (THREE.ShapeUtils.area(l) > 0 ? 1 : -1) * (n ? -1 : 1); for (let i = 0; i < l.length; i++) { const a = l[i], c = l[(i + 1) % l.length], L = a.distanceTo(c); if (L < 0.05) continue; const ux = (c.x - a.x) / L, uz = (c.y - a.y) / L, nx = uz * s, nz = -ux * s, v = pos.length / 3; for (const [u, w] of [[-P, -0.4], [L + P, -0.4], [L + P, P], [-P, P]]) { pos.push(a.x + ux * u + nx * w, 0, a.y + uz * u + nz * w); wall.push(u, w, L); } idx.push(v, v + 1, v + 2, v, v + 2, v + 3); } });
    }
    const group = new THREE.Group(), add = (p: number[], ix: number[], mat: THREE.Material, order: number, extra?: number[]) => { if (!ix.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (extra) g.setAttribute('wall', new THREE.Float32BufferAttribute(extra, 3)); g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = order; group.add(m); };
    add(fill, fidx, this.fillMat, 5); add(pos, idx, this.wallMat, 6, wall); return group;
  }

  private wayMesh(k: number): THREE.Object3D {
    const x0 = WORLD.x0 + (k % CHUNKS) * WORLD.chunk, z0 = WORLD.z0 + Math.floor(k / CHUNKS) * WORLD.chunk, x1 = x0 + WORLD.chunk, z1 = z0 + WORLD.chunk, out: WayBuffers = { pos: [], way: [], fade: [], idx: [] }, net = this.net;
    for (const a of this.g.map.areaGrid.query(x0, z0, x1, z1)) if (a.kind === 'pitch') pitchQuad(a.rings[0], out);
    // decks standing clear of the ground are left out: the map describes the road below them
    for (const id of net.segGrid.query(x0, z0, x1, z1)) { const c = net.chains[net.segChain[id]]; if (!c.lift && !this.under(c, net.segIndex[id])) ribbon(c, net.segIndex[id], out); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3)); g.setAttribute('way', new THREE.Float32BufferAttribute(out.way, 4)); g.setAttribute('fade', new THREE.Float32BufferAttribute(out.fade, 1)); g.setIndex(out.idx); const m = new THREE.Mesh(g, this.wayMat); m.frustumCulled = false; return m;
  }
  /** A piece of road below the lid of an underpass: the map shows the street above it there. */
  private under(c: Net['chains'][number], i: number) { if (!c.low) return false; const x = (c.pts[i * 2 - 2] + c.pts[i * 2]) / 2, z = (c.pts[i * 2 - 1] + c.pts[i * 2 + 1]) / 2, cut = this.g.map.cutAt(x, z); return !!cut && !!stripAt(cut, x, z)?.covered; }
  dispose() { for (const n of this.near.values()) n.kerb?.geometry.dispose(); this.slabs?.geometry.dispose(); for (const t of [this.cover, this.ways, this.kerb, this.small]) t.dispose(); for (const o of [...this.buildings.values(), ...this.wayMeshes.values()]) o.traverse(m => (m as THREE.Mesh).geometry?.dispose()); for (const m of [...this.classes.values(), this.wallMat, this.fillMat, this.wayMat, this.kerbMat, this.copy.material]) m.dispose(); this.copy.geometry.dispose(); }
}

interface WayBuffers { pos: number[]; way: number[]; fade: number[]; idx: number[] }
const pack = (type: number, lanes: number, half: number) => type * 4096 + Math.min(7, Math.max(0, lanes)) * 512 + Math.min(511, Math.round(half * 20));
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** One centreline segment as quads. Roads lie above paths, wider classes above narrower ones, bridges above what they cross. */
function ribbon(c: Chain, i: number, o: WayBuffers) {
  const p = c.pts, m = c.mit, a = i * 2 - 2, b = i * 2, L = c.cum[i] - c.cum[i - 1]; if (L < 1e-3) return;
  const road = c.kind === 'drive' && c.cls <= Cls.ParkingAisle && c.cls !== Cls.Driveway, n = Math.max(1, Math.ceil(L / 8)), h = Math.atan2(p[b + 1] - p[a + 1], p[b] - p[a]);
  const type = road ? (c.cls >= Cls.Service ? WAY.lot : c.oneway ? WAY.oneway : WAY.road) : WAY.path, y = (road ? 40 - c.cls : 20 - c.half * 0.1) + c.grade * 10, id = (c.id % 31) * 2048, code = pack(type, c.lanes, c.half), pad = road ? 0.35 : 0.3, turn = (k: number) => { let t = Math.atan2(-m[k], m[k + 1]) - h; t -= Math.round(t / (Math.PI * 2)) * Math.PI * 2; return h + Math.max(-0.7, Math.min(0.7, t)); }, ha = turn(a), hb = turn(b), l = c.half + (c.walk[0] ? c.walk[0] + 0.15 : 0) + pad, r = c.half + (c.walk[1] ? c.walk[1] + 0.15 : 0) + pad;
  for (let k = 0; k <= n; k++) {
    const u = k / n, s = c.cum[i - 1] + L * u, x = p[a] + (p[b] - p[a]) * u, z = p[a + 1] + (p[b + 1] - p[a + 1]) * u, mx = m[a] + (m[b] - m[a]) * u, mz = m[a + 1] + (m[b + 1] - m[a + 1]) * u, f = smooth(-2, 7, s - (c.set0 || 0)) * smooth(-2, 7, c.len - (c.set1 || 0) - s), hu = ha + (hb - ha) * u, v = o.pos.length / 3; // the heading turns with the miters, so joints stay whole in bends
    o.pos.push(x - mx * l, y, z - mz * l, x + mx * r, y, z + mz * r); o.way.push(s + id, -l, hu, code, s + id, r, hu, code); o.fade.push(f, f); if (k) o.idx.push(v - 2, v - 1, v, v, v - 1, v + 1);
  }
}
/** Pitches: distance along and across their longest side, for mowing stripes. */
function pitchQuad(r: ArrayLike<number>, o: WayBuffers) {
  let best = 0, h = 0; for (let i = 2; i + 1 < r.length; i += 2) { const dx = r[i] - r[i - 2], dz = r[i + 1] - r[i - 1], l = Math.hypot(dx, dz); if (l > best) { best = l; h = Math.atan2(dz, dx); } }
  const ux = Math.cos(h), uz = Math.sin(h); let s0 = 1e9, s1 = -1e9, d0 = 1e9, d1 = -1e9; for (let i = 0; i + 1 < r.length; i += 2) { const s = r[i] * ux + r[i + 1] * uz, d = -r[i] * uz + r[i + 1] * ux; s0 = Math.min(s0, s); s1 = Math.max(s1, s); d0 = Math.min(d0, d); d1 = Math.max(d1, d); }
  const v = o.pos.length / 3, code = pack(WAY.pitch, 0, (d1 - d0) / 2), mid = (d0 + d1) / 2; for (const [s, d] of [[s0 - 1, d0 - 1], [s1 + 1, d0 - 1], [s1 + 1, d1 + 1], [s0 - 1, d1 + 1]]) { o.pos.push(s * ux - d * uz, 1, s * uz + d * ux); o.way.push(s - s0, d - mid, h, code); o.fade.push(1); } o.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
}

/** Curb lines as ribbons, in world space. Height is the distance from the line, so the depth test keeps the nearest curb. */
function kerbRibbon(L: Float32Array): THREE.BufferGeometry {
  const n = L.length / CURB_STRIDE, pos = new Float32Array(n * 18), kerb = new Float32Array(n * 24), idx = new Uint32Array(n * 12), D = [-KERB_ROAD, 0, KERB_WALK]; let v = 0;
  for (let i = 0; i < n; i++) {
    const o = i * CURB_STRIDE, base = v, h = Math.atan2(L[o + 3] - L[o + 1], L[o + 2] - L[o]); // of the stretch itself: that is how d grows between texels
    for (let e = 0; e < 2; e++) for (const d of D) { const q = o + e * 2; pos.set([L[q] + L[q + 4] * d, Math.abs(d), L[q + 1] + L[q + 5] * d], v * 3); kerb.set([L[o + 8 + e], d, h, 1 + L[o + 12] * 2 + Math.min(1, L[o + 10 + e] / CURB_H) * 0.9], v * 4); v++; }
    idx.set([base, base + 1, base + 3, base + 3, base + 1, base + 4, base + 1, base + 2, base + 4, base + 4, base + 2, base + 5], i * 12);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('kerb', new THREE.BufferAttribute(kerb, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}
