/**
 * Draws all vehicles of one scene in three multi-draw calls (clear-coated and glass for the nearest few, plain for the rest) plus one per shadow cascade.
 * Every entry of a multi-draw is still a draw for the GPU driver, so standing and distant vehicles are one entry each, wheels included. Vehicle models are plain transform nodes; before each
 * render their matrices are copied into a texture and every pass builds its own list of visible pieces at the right level of detail.
 */
import * as THREE from 'three';
import { fleetMaterials, fleetUniforms, ROW, SLOTS } from './material';
import { Contact } from './contact';
import { LampGlow } from './lamps'; import { beforeView, freshList, type Ring } from '../../render/batches';
import type { Asset, FleetAssets, Range } from './load';

/** What the fleet needs from a model. */
export interface FleetModel {
  readonly root: THREE.Object3D; readonly asset: Asset; row: number; fleet: Fleet | null; /** body, wheels 1-4, calipers 5-8, doors 9-12, steering 13, bonnet 14, boot 15, bumpers 16-17, loose 18 */ readonly nodes: (THREE.Object3D | null)[]; readonly flipped: boolean[];
  readonly radius: number; readonly height: number; /** texels changed */ dirty: boolean; write(to: Float32Array, at: number): void; level: number; dist: number; readonly lampState: Float32Array; readonly color: THREE.Color; readonly half: THREE.Vector3; readonly beam: boolean; /** wheels at rest: the baked ones will do */ readonly still: boolean;
  /** bit per wheel that has come off */ readonly missing: number; /** 0..1: how much of it stands on the ground */ readonly grounded: number; /** front axle, rear axle, half track, tyre radius, tyre width */ readonly foot: readonly number[];
}
export const SLOT = { body: 0, wheel: 1, cal: 5, door: 9, steer: 13, hood: 14, trunk: 15, bumperF: 16, bumperR: 17, loose: 18 } as const;
/** Metres (at a 50° view) where the detailed and the middle level end, and how many may be detailed. `coat`: clear coat and flake on the detailed ones. `shadow`: metres. */
export interface Levels { near: number; maxNear: number; mid: number; gone: number; coat: boolean; shadow: number }
export const TIERS: Record<string, Levels> = {
  low: { near: 9, maxNear: 1, mid: 26, gone: 450, coat: false, shadow: 70 }, medium: { near: 13, maxNear: 2, mid: 40, gone: 700, coat: true, shadow: 160 },
  high: { near: 18, maxNear: 4, mid: 60, gone: 900, coat: true, shadow: 300 }, ultra: { near: 27, maxNear: 9, mid: 90, gone: 1200, coat: true, shadow: 420 },
};
const FLIP = new THREE.Matrix4().makeRotationY(Math.PI), M = new THREE.Matrix4(), S = new THREE.Sphere(), F = new THREE.Frustum(), PV = new THREE.Matrix4(), CP = new THREE.Vector3();

class Batch extends THREE.Mesh {
  readonly isBatchedMesh = true; _multiDrawStarts = new Int32Array(1024); _multiDrawCounts = new Int32Array(1024); _multiDrawCount = 0; _multiDrawInstances = null; _colorsTexture = null; _matricesTexture!: THREE.DataTexture; _indirectTexture: THREE.DataTexture; ids = new Uint32Array(1024);
  constructor(g: THREE.BufferGeometry, m: THREE.Material) { super(g, m); this.frustumCulled = false; this.matrixAutoUpdate = false; this._indirectTexture = this.table(32); }
  private table(n: number) { this.ids = new Uint32Array(n * n); const t = new THREE.DataTexture(this.ids, n, n, THREE.RedIntegerFormat, THREE.UnsignedIntType); t.needsUpdate = true; return t; }
  begin() { this._multiDrawCount = 0; }
  put(r: readonly [number, number], slot: number) { let n = this._multiDrawCount; if (n >= this.ids.length) { const old = this.ids, s = this._multiDrawStarts, c = this._multiDrawCounts; this._indirectTexture.dispose(); this._indirectTexture = this.table(Math.sqrt(old.length) * 2); this.ids.set(old); this._multiDrawStarts = new Int32Array(this.ids.length); this._multiDrawStarts.set(s); this._multiDrawCounts = new Int32Array(this.ids.length); this._multiDrawCounts.set(c); } this._multiDrawStarts[n] = r[0] * 4; this._multiDrawCounts[n] = r[1]; this.ids[n] = slot; this._multiDrawCount = n + 1; }
  /** A texture of its own for every view: rewriting one that the shadows of this frame still read makes Safari wait for them. */ end(view: THREE.Camera) { freshList(this, view); } __ring?: Ring;
  override raycast() { /* physics does the picking */ }
}
const fleets = new Map<THREE.Object3D, Fleet>();
let shared: { assets: FleetAssets; env?: Record<string, { value: any }> } | null = null;
export const setAssets = (assets: FleetAssets) => { shared = { assets }; }, assetsReady = () => shared?.assets ?? null;
export const topOf = (o: THREE.Object3D) => { let p = o; while (p.parent) p = p.parent; return p; };
export const fleetOf = (top: THREE.Object3D): Fleet => { let f = fleets.get(top); if (!f) fleets.set(top, (f = new Fleet(top, shared!.assets))); return f; };
export const allFleets = () => fleets.values();

export class Fleet {
  readonly models: FleetModel[] = []; private solid: Batch; private plain: Batch; private glass: Batch; private planned = -1; private view: THREE.Camera | null = null; private mats: THREE.DataTexture; private rows: THREE.DataTexture; private cap = 0; private free: number[] = []; private U; readonly lamps: LampGlow; private contact: Contact; private eye = new THREE.Vector3(); private order: FleetModel[] = [];
  /** Counters for tests and tuning. */ readonly stats = { drawn: 0, near: 0, mid: 0, far: 0, triangles: 0, draws: 0, shadowTriangles: 0, shadowDraws: 0 }; private now: Levels = TIERS.high; private game: boolean;
  constructor(readonly top: THREE.Object3D, readonly assets: FleetAssets) {
    this.game = (globalThis as any).__game?.scene === top; const env = ((globalThis as any).__game?.scene === top ? (globalThis as any).__game?.env?.uniforms : undefined) ?? (top.userData.fleetEnv as any); this.U = fleetUniforms(assets, env); const m = fleetMaterials(this.U);
    this.solid = new Batch(assets.geometry, m.solid); this.plain = new Batch(assets.geometry, m.plain); this.glass = new Batch(assets.geometry, m.glass); this.plain.name = 'vehicles:plain'; this.plain.castShadow = this.plain.receiveShadow = true; this.solid.name = 'vehicles:solid'; this.glass.name = 'vehicles:glass'; this.solid.receiveShadow = this.glass.receiveShadow = true; this.glass.renderOrder = 2; this.mats = this.rows = null!; this.grow(64);
    for (const b of [this.solid, this.plain, this.glass]) b.onBeforeRender = (r, _s, cam) => { if (this.fed === cam && this.planned === r.info.render.frame) return; if (this.planned !== r.info.render.frame || this.view !== cam) { this.planned = r.info.render.frame; this.view = cam; this.plan(cam); } this.list(b, cam); };
    // Lists are filled before a pass begins (render/batches.ts); the hooks do it only for views that did not come that way.
    this.unhook = beforeView(top, (r, cam, sun) => { if (!this.models.length) return; if (sun) { this.shadow(cam); this.fed = cam; } else { this.planned = r.info.render.frame; this.view = this.fed = cam; this.plan(cam); for (const b of [this.solid, this.plain, this.glass]) this.list(b, cam); } });
    (this.plain as any).onBeforeShadow = (_r: unknown, _o: unknown, _c: unknown, sc: THREE.Camera) => { if (this.fed !== sc) this.shadow(sc); this.fed = null; }; this.lamps = new LampGlow(this); this.contact = new Contact(this); top.add(this.solid, this.plain, this.glass, this.contact.mesh, ...this.lamps.objects); this.solid.updateMatrixWorld = () => { this.lamps.update(this.eye); this.contact.update(); };
  }
  private grow(n: number) {
    const w = SLOTS * 4 * 4, a = new Float32Array(w * Math.ceil(n / 4) * 4), b = new Float32Array(ROW * n * 4); if (this.cap) { a.set(this.mats.image.data as Float32Array); b.set(this.rows.image.data as Float32Array); this.mats.dispose(); this.rows.dispose(); }
    this.mats = new THREE.DataTexture(a, w, Math.ceil(n / 4), THREE.RGBAFormat, THREE.FloatType); this.rows = new THREE.DataTexture(b, ROW, n, THREE.RGBAFormat, THREE.FloatType); this.mats.needsUpdate = this.rows.needsUpdate = true; this.solid._matricesTexture = this.plain._matricesTexture = this.glass._matricesTexture = this.mats; this.U.uFleet.value = this.rows; for (let i = n - 1; i >= this.cap; i--) this.free.push(i); this.cap = n;
  }
  /** Called while the scene graph updates, once per vehicle and render. */
  touch(m: FleetModel) {
    if (m.fleet !== this) { m.fleet?.drop(m); if (!this.free.length) this.grow(this.cap * 2); m.row = this.free.pop()!; m.fleet = this; m.dirty = true; this.models.push(m); }
    const D = this.mats.image.data as Float32Array, base = m.row * SLOTS * 16, all = m.level === 0 ? SLOTS : 5; let changed = false;
    for (let i = 0; i < all; i++) { const n = m.nodes[i]; if (!n) continue; const e = m.flipped[i] ? M.multiplyMatrices(n.matrixWorld, FLIP).elements : n.matrixWorld.elements, o = base + i * 16; if (!changed && D[o + 12] === Math.fround(e[12]) && D[o] === Math.fround(e[0]) && D[o + 1] === Math.fround(e[1]) && D[o + 2] === Math.fround(e[2]) && D[o + 13] === Math.fround(e[13]) && D[o + 14] === Math.fround(e[14]) && D[o + 5] === Math.fround(e[5])) continue; for (let k = 0; k < 16; k++) D[o + k] = e[k]; changed = true; }
    if (changed) this.mats.needsUpdate = true; if (m.dirty) { m.dirty = false; m.write(this.rows.image.data as Float32Array, m.row * ROW * 4); this.rows.needsUpdate = true; }
  }
  drop(m: FleetModel) { const i = this.models.indexOf(m); if (i < 0) return; this.models.splice(i, 1); this.free.push(m.row); m.fleet = null; m.level = 0; }
  private seen(m: FleetModel) { for (let o: THREE.Object3D | null = m.root; o; o = o.parent) { if (!o.visible) return false; if (o === this.top) return true; } return false; }
  private get tier(): Levels { return TIERS[(this.game && (globalThis as any).__game?.settings?.quality) || 'high'] ?? TIERS.high; }
  /** Pick levels of detail for this view. Only vehicles in view compete for the detailed places. */
  private plan(cam: THREE.Camera) {
    this.eye.copy(CP.setFromMatrixPosition(cam.matrixWorld)); const T = (this.now = this.tier), zoom = (cam as THREE.PerspectiveCamera).isPerspectiveCamera ? 2.144 / (cam.projectionMatrix.elements[5] || 2.144) : 1, o = this.order; o.length = 0; const s = this.stats; s.drawn = s.near = s.mid = s.far = s.triangles = s.draws = 0;
    PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); F.setFromProjectionMatrix(PV, cam.coordinateSystem, (cam as any).reversedDepth);
    for (let i = this.models.length - 1; i >= 0; i--) { const m = this.models[i]; if (!this.seen(m)) { if (topOf(m.root) !== this.top) this.drop(m); else m.dist = 1e9; continue; } const e = m.root.matrixWorld.elements; m.dist = Math.max(.1, Math.hypot(e[12] - CP.x, e[13] + m.height * .5 - CP.y, e[14] - CP.z) - m.radius * .6) * zoom; if (m.dist < T.gone && F.intersectsSphere(this.sphere(m))) o.push(m); }
    o.sort(nearer); for (let i = 0; i < o.length; i++) { const m = o[i], was = m.level, k = was === 0 ? 1.12 : 1, big = m.radius / 2.6; m.level = i < T.maxNear && m.dist < T.near * k * Math.max(.7, Math.min(1.5, big)) ? 0 : m.dist < T.mid * (was === 1 ? 1.08 : 1) * Math.max(.6, Math.min(1.8, big)) ? 1 : 2; if (m.level === 0 && was !== 0) this.touch(m); }
  }
  private sphere(m: FleetModel) { const e = m.root.matrixWorld.elements; S.center.set(e[12], e[13] + m.height * .5, e[14]); S.radius = m.radius; return S; }
  private put(b: Batch, r: Range | undefined, slot: number): number { if (!r) return 0; b.put(r, slot); return r[1] / 3; }
  /** Every movable piece of a detailed vehicle. */
  private pieces(b: Batch, m: FleetModel, suffix: '' | ':glass'): number {
    const base = m.row * SLOTS, w = m.asset.wheelAt, l = m.asset.near; let t = this.put(b, l['body' + suffix], base); if (!suffix) for (let i = 0; i < w.length; i++) if (w[i]) t += (m.missing >> i & 1 ? 0 : this.put(b, l[w[i]], base + SLOT.wheel + i)) + this.put(b, l[w[i] + 'Cal'], base + SLOT.cal + i);
    for (let i = 0; i < 4; i++) if (m.nodes[SLOT.door + i]) t += this.put(b, l[DOOR[i] + suffix], base + SLOT.door + i); for (const k of FLAPS) t += this.put(b, l[k + suffix], base + SLOT[k]); return t;
  }
  /** Middle and far levels: one run, or body and wheels apart while the wheels turn. */
  private whole(b: Batch, m: FleetModel, panes: boolean): number {
    const base = m.row * SLOTS, a = m.asset, l = m.level === 1 ? a.mid : a.far; if ((m.level !== 1 || m.still) && !m.missing) return this.put(b, panes ? l.all : l.hull, base);
    let t = this.put(b, l.body, base) + (panes ? this.put(b, l['body:glass'], base) : 0); for (let i = 0; i < a.wheelAt.length; i++) if (a.wheelAt[i] && !(m.missing >> i & 1)) t += this.put(b, l[a.wheelAt[i]] ?? a.mid[a.wheelAt[i]], base + SLOT.wheel + i); return t;
  }
  private list(b: Batch, cam: THREE.Camera) {
    b.begin(); const o = this.order, s = this.stats, glass = b === this.glass, near = glass || b === (this.now.coat ? this.solid : this.plain), rest = b === this.plain;
    for (let j = 0; j < o.length; j++) { const m = o[glass ? o.length - 1 - j : j]; if (m.level === 0) { if (near) s.triangles += this.pieces(b, m, glass ? ':glass' : ''); if (rest) s.near++; } else if (rest) { s.triangles += this.whole(b, m, true); if (m.level === 1) s.mid++; else s.far++; } } if (rest) s.drawn = o.length; s.draws += b._multiDrawCount; b.end(cam);
  }
  /** Shadow casters of one cascade: the finest one uses the middle meshes (the nearest vehicle its real ones, so open doors show), the others the far meshes. */
  private shadow(sc: THREE.Camera) {
    PV.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse); F.setFromProjectionMatrix(PV, sc.coordinateSystem, (sc as any).reversedDepth); const b = this.plain, T = this.now, wide = (sc as THREE.OrthographicCamera).right, first = this.order[0]; b.begin(); let t = 0;
    for (const m of this.models) { if (m.dist > T.shadow || (wide > 150 && m.radius < 1.6) || !F.intersectsSphere(this.sphere(m))) continue; const base = m.row * SLOTS; if (wide < 40 && m === first && m.level === 0 && m.dist < 7) t += this.pieces(b, m, ''); else t += this.put(b, (wide < 40 && m.level < 2 && m.dist < 24 ? m.asset.mid : m.asset.far).hull, base); } b.end(sc); this.stats.shadowTriangles = t; this.stats.shadowDraws = b._multiDrawCount;
  }
  get empty() { return !this.models.length; }
  /** the view the lists were already filled for */ private fed: THREE.Camera | null = null; private unhook = () => {};
  dispose() { this.unhook(); this.top.remove(this.solid, this.plain, this.glass, this.contact.mesh, ...this.lamps.objects); this.contact.dispose(); (this.solid.material as THREE.Material).dispose(); (this.plain.material as THREE.Material).dispose(); (this.glass.material as THREE.Material).dispose(); this.mats.dispose(); this.rows.dispose(); this.lamps.dispose(); fleets.delete(this.top); }
}
const DOOR = ['door0', 'door1', 'door2', 'door3'], FLAPS = ['steer', 'hood', 'trunk', 'bumperF', 'bumperR', 'loose'] as const, nearer = (a: FleetModel, b: FleetModel) => a.dist - b.dist;
