import * as THREE from 'three'; import { feed } from './batches';
/**
 * The one directional light of the world (sun by day, moon by night). three r187 has a built-in "SunLight" uniform path with an
 * atlas shadow map; this supplies three cascades of our own fitting and only redraws the ones that are due.
 * Atlas: cascade 0 bottom left, 1 bottom right, 2 top left, top right = top-down cover map for rain.
 */
export interface CascadeTune { /** half-width in metres */ r: number; /** redraw at least every n frames */ every: number; /** max penumbra radius (m), 0 = plain filter */ soft: number }
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _c = new THREE.Vector3(), _f = new THREE.Vector3(), _a = new THREE.Vector3(), _z = new THREE.Vector3(), _up = new THREE.Vector3(), _d = new THREE.Vector3();

export class CascadedShadow extends (THREE.LightShadow as unknown as new (c: THREE.OrthographicCamera) => any) {
  isSunLightShadow = true; _cascadeData = [0, 1, 2].map(() => new THREE.Vector4());
  private cams: THREE.OrthographicCamera[] = []; private mats: THREE.Matrix4[] = []; private frusta: THREE.Frustum[] = [];
  tune: CascadeTune[] = [{ r: 26, every: 1, soft: .34 }, { r: 105, every: 3, soft: .6 }, { r: 520, every: 90, soft: 0 }];
  /** Light travels along -dir. */ dir = new THREE.Vector3(0, 1, 0); private drawnDir = [0, 1, 2, 3].map(() => new THREE.Vector3()); private at = [0, 1, 2, 3].map(() => new THREE.Vector3(1e9, 0, 0)); private age = [1e9, 1e9, 1e9, 1e9];
  due: number[] = [0, 1, 2]; private drawing = false; cover = false; coverMatrix = new THREE.Matrix4(); enabled = true; drawn = 0;
  constructor(size: number) {
    super(new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); this.autoUpdate = false; this.normalBias = 0; this.bias = 0; this.radius = 1; this._frameExtents.set(2, 2); this._viewports = [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(1, 0, 1, 1), new THREE.Vector4(0, 1, 1, 1), new THREE.Vector4(1, 1, 1, 1)];
    for (let i = 0; i < 4; i++) { this.cams.push(new THREE.OrthographicCamera()); this.mats.push(new THREE.Matrix4()); this.frusta.push(new THREE.Frustum()); } this.setSize(size);
  }
  setSize(size: number) {
    if (this.map && this.mapSize.x === size) return; this.mapSize.set(size, size); this.map?.depthTexture?.dispose(); this.map?.dispose(); const n = size * 2;
    const t = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }), d = new THREE.DepthTexture(n, n, THREE.UnsignedShortType); // 16 bits are steps of 1 to 3 cm. Apple chips read and write the whole atlas for every pass, however small, so its bytes are frame time
    d.format = THREE.DepthFormat; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; d.name = 'sun.shadowMap'; t.depthTexture = d; t.scissorTest = true; this.map = t; this.bare = false; this.age.fill(1e9);
  }
  invalidate() { this.age.fill(1e9); }
  /** Three only knows about "all viewports". While the shadow pass runs we present just the cascades that are due. */
  wrap(renderer: THREE.WebGLRenderer) { const sm = renderer.shadowMap as any, orig = sm.render; sm.render = (l: unknown, s: THREE.Scene, c: THREE.Camera) => { this.drawing = true; this.feeding = { renderer, scene: s }; try { orig.call(sm, l, s, c); if (!this.bare && this.drawn) this.strip(renderer); } finally { this.drawing = false; this.feeding = null; if (s === this.world) feed(renderer, s, c, false); } }; }
  /** the main scene, whose batches are filled before its pass starts */ world: THREE.Scene | null = null; private feeding: { renderer: THREE.WebGLRenderer; scene: THREE.Scene } | null = null;
  private bare = false;
  /** Three wants a colour texture next to the depth. Nothing reads it, so it goes after the first pass: 17 MB less to keep and to move in every frame. */
  private strip(renderer: THREE.WebGLRenderer) {
    this.bare = true; const gl = renderer.getContext() as WebGL2RenderingContext, props = (renderer as any).properties, tex = props.get(this.map.texture), old = renderer.getRenderTarget(); if (!tex.__webglTexture) return;
    renderer.setRenderTarget(this.map); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); gl.drawBuffers([gl.NONE]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) gl.deleteTexture(tex.__webglTexture); else { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex.__webglTexture, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); }
    renderer.setRenderTarget(old);
  }
  getViewportCount() { return this.drawing ? this.due.length : 3; }
  getViewport(i: number) { return this._viewports[this.drawing ? this.due[i] : i]; }
  getCamera(i = 0) { return this.cams[this.drawing ? this.due[i] : i]; }
  /** Three asks for this right before it draws a cascade. */
  getFrustum(i = 0) { const k = this.drawing ? this.due[i] : i, f = this.feeding; if (f && f.scene === this.world) feed(f.renderer, f.scene, this.cams[k], true, this.frusta[k]); return this.frusta[k]; }
  getMatrix(i = 0) { return this.mats[i]; }
  /** Matrices are final before three asks (see plan). */ updateMatrices() {}
  /** Choose and fit this frame's cascades. Call once per frame, before rendering. */
  plan(view: THREE.PerspectiveCamera) {
    for (let i = 0; i < 4; i++) this.age[i]++; this.due.length = 0; _f.set(0, 0, -1).transformDirection(view.matrixWorld); const e = view.matrixWorld.elements;
    let far = -1, worst = 0;
    for (let i = 0; i < 4; i++) {
      if (i === 3 && !this.cover) continue; const t = this.tune[Math.min(i, 2)], r = i === 3 ? 48 : t.r;
      // Look ahead, less so when looking down; the far one stays centred so turning around is free.
      const ahead = (i === 0 ? .72 : i === 1 ? .6 : i === 2 ? .35 : 0) * r; _c.set(e[12] + _f.x * ahead, e[13] + _f.y * Math.min(ahead, e[13]), e[14] + _f.z * ahead);
      if (i === 3) { if (this.age[3] < 45 && this.at[3].distanceToSquared(_c) < 100) continue; const s = this.age[3] / 45 + this.at[3].distanceTo(_c) / 10; if (s > worst) { worst = s; far = 3; } this.want[3].copy(_c); continue; }
      this.want[i].copy(_c); if (i === 0) { if (this.age[0] >= t.every) this.due.push(0); continue; }
      const moved = this.at[i].distanceTo(_c) / (r * (i === 1 ? .04 : .1)), turned = this.drawnDir[i].angleTo(this.dir) / (i === 1 ? .0008 : .004), s = Math.max(this.age[i] / t.every, moved, turned); if (s >= 1 && s > worst) { worst = s; far = i; }
    }
    // With the near one resting every other frame, the others use the gaps.
    if (far >= 0 && (this.tune[0].every === 1 || !this.due.length || worst > 3)) this.due.push(far); if (this.age[1] > 1e8) this.due = [0, 1, 2]; if (!this.enabled) this.due.length = 0;
    if (this.due.includes(3)) this.due = [3]; if (this.due.length === 3) this.age[3] = 1e9;
    for (const i of this.due) this.fit(i); this.drawn = this.due.length; const S = this.mapSize.x, sc = (this.map as THREE.WebGLRenderTarget).scissor; let x0 = 1, y0 = 1, x1 = 0, y1 = 0; for (const i of this.due) { x0 = Math.min(x0, i & 1); x1 = Math.max(x1, i & 1); y0 = Math.min(y0, i >> 1); y1 = Math.max(y1, i >> 1); }
    // Three clears the target once per light; the scissor limits that clear to the tiles about to be redrawn.
    if (this.due.length) sc.set(x0 * S, y0 * S, (x1 - x0 + 1) * S, (y1 - y0 + 1) * S);
    this.needsUpdate = this.due.length > 0; return this.needsUpdate;
  }
  private want = [0, 1, 2, 3].map(() => new THREE.Vector3());
  private fit(i: number) {
    const cam = this.cams[i], r = i === 3 ? 48 : this.tune[i].r, S = this.mapSize.x, want = this.want[i]; if (i === 3) _d.set(0, 1, 0); else _d.copy(this.dir);
    this.at[i].copy(want); this.drawnDir[i].copy(this.dir); this.age[i] = 0; Math.abs(_d.y) > .995 ? _up.set(0, 0, 1) : _up.set(0, 1, 0);
    _m.lookAt(_d, _z.set(0, 0, 0), _up); _inv.copy(_m).transpose();
    // Snap to whole texels, measured from a nearby anchor so the slow turn of the sun cannot make the grid crawl.
    _a.set(Math.round(want.x / 64) * 64, 0, Math.round(want.z / 64) * 64); _c.copy(want).sub(_a).applyMatrix4(_inv); const texel = 2 * r / S; _c.x = Math.round(_c.x / texel) * texel; _c.y = Math.round(_c.y / texel) * texel;
    // Casters up to 130 m above the view centre must reach it: Hoover Tower at sunset throws a very long shadow.
    const reach = Math.min(1400, 130 / Math.max(.09, _d.y) + r * 1.2), depth = reach + r * 1.5 + 40; _c.z += reach; _c.applyMatrix4(_m).add(_a);
    cam.position.copy(_c); cam.quaternion.setFromRotationMatrix(_m); cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.near = 0; cam.far = depth; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this._updateMatrix(cam, this.mats[i], this.frusta[i], this._viewports[i]); if (i < 3) this._cascadeData[i].set(r * 2, depth, 1 / (S * 2), this.tune[i].soft); else this.coverMatrix.copy(this.mats[3]);
  }
}
export class WorldSun extends THREE.Light {
  isSunLight = true; declare shadow: any;
  constructor(size: number) { super(0xffffff, 0); (this as any).type = 'SunLight'; this.shadow = new CascadedShadow(size); this.castShadow = true; this.name = 'sun'; }
}
