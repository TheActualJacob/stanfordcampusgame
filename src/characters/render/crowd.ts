/**
 * Draws everybody. Near people use their own model at two levels of detail, one instanced draw per model part. Everyone further away comes out
 * of one texture of baked bodies at three levels (760, 170 and 48 triangles), one draw each. Three more draws supply all shadows: 760-triangle
 * bodies close to the camera, 170-triangle ones for the rest of the first cascade and for the second, each list cut to what its cascade covers.
 * Nobody is drawn into the widest cascade or the rain cover map.
 */
import * as THREE from 'three';
import type { Game } from '../../core/types';
import { readCrowd, type CrowdData } from '../rig/pack';
import { BONES } from '../rig/skeleton';
import { grab, image, loadPerson, type PersonModel } from './models';
import { dress, INST, type Uniforms } from './shader';
const region = new THREE.Box2(), corner = new THREE.Vector2();

export const ROWS = 176, SLOTS = 640, W = BONES * 3; /** the three baked levels change over at these distances */ export const FAR = 46, DOTS = 150; /** people nearer than this (m) throw a shadow with fingers and folds */ const CLOSE = 11; const PEOPLE = 128, NOBODY: number[] = [];
interface Batch { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; slots: THREE.InstancedBufferAttribute; n: number }
/** Which part of the sun's shadow map is being drawn: 0 closest, 1 second, 2 widest, 3 the top-down rain cover. */
const cascade = (c: THREE.OrthographicCamera) => (Math.abs(c.matrixWorld.elements[9]) > .9999 ? 3 : c.right < 60 ? 0 : c.right < 250 ? 1 : 2);

export class Crowd {
  readonly group = new THREE.Group(); readonly bones: Float32Array; readonly inst: Float32Array; readonly shared: Uniforms; origin = new THREE.Vector3();
  models = new Map<string, PersonModel>(); private loading = new Map<string, Promise<PersonModel | null>>(); private near = new Map<string, (Batch | null)[][]>();
  private boneTex: THREE.DataTexture; /** same numbers, never on the GPU itself: the source of partial uploads */ private boneCpu: THREE.DataTexture; private instTex: THREE.DataTexture; private levels: Batch[] = []; private shades: Batch[] = []; private seen: number[][] = [[], [], []]; private cast: number[][] = [[], [], []]; crowd: CrowdData | null = null; private index = new Map<string, number>(); private dirty = new Uint8Array(ROWS);
  half = false; /** cheaper shadows */ light = false; private none = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); stats = { near: 0, mid: 0, far: 0, distant: 0, draws: 0 };
  constructor(private g: Game) {
    this.bones = new Float32Array(W * ROWS * 4); this.inst = new Float32Array(INST * SLOTS * 4); const t = (a: Float32Array, w: number, h: number) => { const q = new THREE.DataTexture(a, w, h, THREE.RGBAFormat, THREE.FloatType); q.minFilter = q.magFilter = THREE.NearestFilter; q.generateMipmaps = false; q.needsUpdate = true; return q; };
    this.boneTex = t(this.bones, W, ROWS); this.boneCpu = new THREE.DataTexture(this.bones, W, ROWS, THREE.RGBAFormat, THREE.FloatType); this.instTex = t(this.inst, INST, SLOTS); this.shared = { uBones: { value: this.boneTex }, uInst: { value: this.instTex }, uWetness: g.env.uniforms.uWet }; this.group.name = 'people'; this.group.matrixAutoUpdate = false;
  }
  modelIndex(id: string) { return this.index.get(id) ?? 0; }

  /** Far bodies of everybody (about 0.8 MB); after this nobody is ever invisible. */
  async loadFar() {
    const g = this.g, [bin, tex] = await Promise.all([grab(g, 'crowd.bin').then(r => r.arrayBuffer()).then(readCrowd), image(g, 'crowd.webp', true, false)]);
    const h = Math.ceil(bin.data.length / 4 / 512), a = new Uint16Array(512 * h * 4); a.set(bin.data); const v = new THREE.DataTexture(a, 512, h, THREE.RGBAIntegerFormat, THREE.UnsignedShortType); v.internalFormat = 'RGBA16UI'; v.minFilter = v.magFilter = THREE.NearestFilter; v.generateMipmaps = false; v.needsUpdate = true;
    const level = (corners: number, first: number, name: string, shade = false) => { const u: Uniforms = { ...this.shared, uCrowd: { value: v }, uCorners: { value: corners }, uFirst: { value: first }, uPeople: { value: 1 / bin.people.length }, uCol: { value: tex } }, geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Uint8Array(corners * 4), 4)); geo.setAttribute('normal', geo.getAttribute('position')); geo.setAttribute('uv', geo.getAttribute('position')); const b = this.batch(geo, SLOTS, shade ? this.none : dress(new THREE.MeshLambertMaterial(), 'far', u), shade ? dress(new THREE.MeshDepthMaterial(), 'far', u, true) : null); b.mesh.name = name; return b; }, n = bin.people.length, tiny = bin.max * n, dot = tiny + bin.tiny * n;
    this.levels = [level(bin.max, 0, 'people far'), level(bin.tiny, tiny, 'people distant'), level(bin.dot, dot, 'people distant dots')]; this.shades = [level(this.light ? bin.tiny : bin.max, this.light ? tiny : 0, 'people shadow near', true), level(bin.tiny, tiny, 'people shadow', true), level(bin.tiny, tiny, 'people shadow far', true)]; bin.people.forEach((p, i) => this.index.set(p.id, i)); this.crowd = bin;
  }
  private batch(geo: THREE.InstancedBufferGeometry, max: number, mat: THREE.Material, depth: THREE.Material | null): Batch {
    const slots = (geo.getAttribute('aSlot') as THREE.InstancedBufferAttribute) ?? new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aSlot', slots); geo.instanceCount = 0; const mesh = new THREE.Mesh(geo, mat), b: Batch = { mesh, geo, slots, n: 0 };
    mesh.frustumCulled = false; mesh.castShadow = !!depth; mesh.receiveShadow = !depth; mesh.visible = false; this.group.add(mesh); if (depth) { mesh.customDepthMaterial = depth; mesh.onBeforeRender = () => { geo.instanceCount = 0; }; mesh.onBeforeShadow = (_r, _o, _c, sun) => { const k = cascade(sun as THREE.OrthographicCamera); if (k < 2) this.suns[k] = sun as THREE.OrthographicCamera; geo.instanceCount = k === this.shades.indexOf(b) >> 1 ? b.n : 0; }; } return b;
  }
  /** Start loading a near model; resolves when it can be drawn. */
  load(id: string): Promise<PersonModel | null> {
    let p = this.loading.get(id); if (p) return p; p = loadPerson(this.g, id, this.shared, this.half).then(m => { this.models.set(id, m); this.near.set(id, m.geo.map(l => this.lod(m, l))); return m; }).catch(e => { console.error('[characters]', id, e); return null; }); this.loading.set(id, p); return p;
  }
  private lod(m: PersonModel, l: PersonModel['geo'][number]): (Batch | null)[] {
    const near = m.geo[0] === l, a = this.batch(l.solid as THREE.InstancedBufferGeometry, 48, m.solid, null); if (l.cards) l.cards.setAttribute('aSlot', a.slots); const b = l.cards ? this.batch(l.cards as THREE.InstancedBufferGeometry, 48, m.cards!, null) : null; let c: Batch | null = null;
    if (l.cards && near) { const g = l.cards.clone() as THREE.InstancedBufferGeometry; for (const k in l.cards.attributes) g.setAttribute(k, l.cards.attributes[k]); g.setIndex(l.cards.index); g.setDrawRange(l.cards.drawRange.start, l.cards.drawRange.count); c = this.batch(g, 48, m.fringe!, null); c.mesh.renderOrder = -1; } a.mesh.name = `person ${m.id}`; return [a, b, c];
  }

  // ── one frame: begin, add everybody, end
  private lists = new Map<string, number[][]>();
  begin(origin: THREE.Vector3) { this.origin.copy(origin); this.group.position.copy(origin); this.group.updateMatrix(); this.group.matrixWorldNeedsUpdate = true; for (const l of [...this.lists.values(), this.seen, this.cast]) for (const e of l) e.length = 0; }
  /** tier 0 full model, 1 reduced, 2-4 the baked levels. `seen` = inside the camera's view. */
  add(slot: number, id: string, tier: number, seen: boolean) {
    if (!seen) return;
    if (tier < 2 && !this.near.has(id)) { void this.load(id); tier = 2; }
    if (tier >= 2) { this.seen[tier - 2].push(slot); return; }
    let l = this.lists.get(id); if (!l) this.lists.set(id, (l = [[], []])); if (l[tier].length < 48) l[tier].push(slot);
  }
  /** How far inside a cascade's square this person is (m), going by where the cascade was last drawn. Outside is negative. */
  private inside(k: number, x: number, y: number, z: number) { const c = this.suns[k]; if (!c) return 0; const e = c.matrixWorldInverse.elements; return c.right - Math.max(Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]), Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13])); }
  /** Throws a shadow into the cascades that will show it: a shadow falls along the light, so it lands in the square its owner is in. `dist` from the camera. */
  shade(slot: number, dist: number) {
    const I = this.inst, a = slot * INST * 4, o = this.origin, x = I[a + 3] + o.x, y = I[a + 7] + o.y + .9, z = I[a + 11] + o.z, d = this.inside(0, x, y, z); if (d > -3.5) this.cast[dist < CLOSE ? 0 : 1].push(slot); if (d < 3.5 && this.inside(1, x, y, z) > -3.5) this.cast[2].push(slot);
  }
  /** the sun's cameras, as seen in the last shadow pass */ private suns: (THREE.OrthographicCamera | null)[] = [null, null];
  touched(row: number) { this.dirty[row] = 1; }
  end(r: THREE.WebGLRenderer) {
    const s = this.stats; s.near = s.mid = s.draws = 0; s.far = this.seen[0].length; s.distant = this.seen[1].length + this.seen[2].length;
    const fill = (b: Batch | null, list: number[], write: boolean) => { if (!b) return; b.geo.instanceCount = b.n = list.length; b.mesh.visible = b.n > 0; if (!b.n) return; s.draws++; if (!write) return; (b.slots.array as Float32Array).set(list); b.slots.clearUpdateRanges(); b.slots.addUpdateRange(0, b.n); b.slots.needsUpdate = true; };
    for (const [id, lods] of this.near) { const l = this.lists.get(id); for (let i = 0; i < 2; i++) { const e = l?.[i] ?? NOBODY; if (i) s.mid += e.length; else s.near += e.length; lods[i].forEach((b, k) => fill(b, e, k === 0)); } }
    this.levels.forEach((b, i) => fill(b, this.seen[i], true)); this.shades.forEach((b, i) => fill(b, this.cast[i], true));
    this.instTex.needsUpdate = true; /* two uploads at most, one for simulated people and one for the shared walking poses: many small ones cost more than a few unchanged rows. (three's own update ranges cannot span rows.) */ for (const [a, b] of [[0, PEOPLE], [PEOPLE, ROWS]]) { let lo = -1, hi = 0; for (let r = a; r < b; r++) if (this.dirty[r]) { this.dirty[r] = 0; if (lo < 0) lo = r; hi = r + 1; } if (lo < 0) continue; region.min.set(0, lo); region.max.set(W, hi); r.copyTextureToTexture(this.boneCpu, this.boneTex, region, corner.set(0, lo)); }
  }
}
