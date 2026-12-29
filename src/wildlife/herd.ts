/** Draws all animals: one instanced draw per species and level, one for hair, one for shadows. Bodies come from rows of one small texture. */
import * as THREE from 'three';
import type { AnimalModel, Models } from './models';
import { ROW } from './pose';
import { MAX_BONES } from './rig';
import { dress, type Uniforms } from './shader';
export const ROWS = 128, SHELLS = 12;
interface Batch { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute; n: number; tris: number; max: number }
/** Which part of the sun's shadow map is being drawn: 0 closest, 1 second, 2 widest, 3 the top-down rain cover. Same test as characters. */
const cascade = (c: THREE.OrthographicCamera) => (Math.abs(c.matrixWorld.elements[9]) > .9999 ? 3 : c.right < 60 ? 0 : c.right < 250 ? 1 : 2);
export class Herd {
  readonly group = new THREE.Group(); readonly bones = new Float32Array(ROWS * ROW); readonly origin = new THREE.Vector3(); private tex: THREE.DataTexture; readonly uniforms: Uniforms; readonly material: THREE.MeshStandardMaterial; private depth: THREE.MeshDepthMaterial; private none = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  private free: number[] = []; private batches = new Map<string, Batch>(); private shades = new Map<string, Batch[]>(); stats = { draws: 0, tris: 0, shadow: 0, rows: 0 };
  constructor(private models: Models, wet: { value: number }) {
    this.tex = new THREE.DataTexture(this.bones, MAX_BONES * 3, ROWS, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; this.tex.needsUpdate = true; this.uniforms = { uWBones: { value: this.tex }, uWWet: wet, uWFrame: { value: 0 } };
    this.material = dress(new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0 }), this.uniforms); this.material.name = 'wildlife'; this.depth = dress(new THREE.MeshDepthMaterial(), this.uniforms, true); this.group.name = 'wildlife'; this.group.matrixAutoUpdate = false; for (let i = ROWS - 1; i >= 0; i--) this.free.push(i);
  }
  row() { return this.free.pop() ?? -1; } release(r: number) { if (r >= 0) this.free.push(r); } get left() { return this.free.length; }
  private batch(range: [number, number], max: number, shade: boolean): Batch {
    const g = new THREE.InstancedBufferGeometry(), src = this.models.geometry; for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index); g.setDrawRange(range[0], range[1]); const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aInst', a); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); /* three asks for one when it sorts, and the vertices are gone by then */
    const mesh = new THREE.Mesh(g, shade ? this.none : this.material), b: Batch = { mesh, geo: g, a, n: 0, tris: range[1] / 3, max }; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.castShadow = shade; mesh.receiveShadow = !shade; mesh.name = 'wildlife'; if (shade) { mesh.customDepthMaterial = this.depth; mesh.onBeforeRender = () => { g.instanceCount = 0; }; } this.group.add(mesh); return b;
  }
  private put(b: Batch, row: number, shell: number, seed: number, grain: number) { if (b.n >= b.max) return; const a = b.a.array as Float32Array, i = b.n++ * 4; a[i] = row; a[i + 1] = shell; a[i + 2] = seed; a[i + 3] = grain; }
  /** One of each program, for shaders.warm(): bodies and hair share theirs. */
  sample() { const b = this.batch(this.models.list[0].lods[0], 1, false), o = new THREE.Group(); this.group.remove(b.mesh); b.mesh.visible = true; b.geo.instanceCount = 1; o.add(b.mesh); o.name = 'wildlife'; return o; }
  begin(o: THREE.Vector3) { this.origin.copy(o); this.group.position.copy(o); this.group.updateMatrix(); this.group.matrixWorldNeedsUpdate = true; for (const b of this.batches.values()) b.n = 0; for (const s of this.shades.values()) for (const b of s) b.n = 0; }
  /** Show one animal. `hair` = number of hair layers, 0 for none. */
  add(m: AnimalModel, lod: number, row: number, seed: number, hair: number) {
    lod = Math.min(lod, m.lods.length - 1); let k = m.id + lod, b = this.batches.get(k); if (!b) this.batches.set(k, (b = this.batch(m.lods[lod], 48, false))); const grain = m.info.grain ?? 1; this.put(b, row, 0, seed, grain);
    if (hair && m.shell) { k = m.id + 's'; b = this.batches.get(k); if (!b) { this.batches.set(k, (b = this.batch(m.shell, SHELLS * 6, false))); } for (let i = 1; i <= hair; i++) this.put(b, row, i / hair, seed, grain); }
  }
  /** Throw a shadow: near = into the sharp cascade, else the second. */
  shade(m: AnimalModel, row: number, near: boolean) { let s = this.shades.get(m.id); if (!s) { const l = m.lods; s = [this.batch(l[Math.min(1, l.length - 1)], 40, true), this.batch(l[Math.min(2, l.length - 1)], 24, true)]; s.forEach((b, i) => { b.mesh.onBeforeShadow = (_r, _o, _c, sun) => { b.geo.instanceCount = cascade(sun as THREE.OrthographicCamera) === i ? b.n : 0; }; }); this.shades.set(m.id, s); } this.put(s[near ? 0 : 1], row, 0, 0, 1); }
  end() {
    const s = this.stats; s.draws = s.tris = s.shadow = 0; s.rows = ROWS - this.free.length; const up = (b: Batch) => { b.geo.instanceCount = b.n; b.mesh.visible = b.n > 0; if (!b.n) return; b.a.clearUpdateRanges(); b.a.addUpdateRange(0, b.n * 4); b.a.needsUpdate = true; s.draws++; s.tris += b.n * b.tris; };
    for (const b of this.batches.values()) up(b); const t = s.tris; for (const l of this.shades.values()) for (const b of l) up(b); s.shadow = s.tris - t; if (s.rows) this.tex.needsUpdate = true; const f = this.uniforms.uWFrame as { value: number }; f.value = (f.value + .6180339887) % 1;
  }
}
