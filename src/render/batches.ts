import * as THREE from 'three';
/**
 * three keeps the list of visible parts of a batch in a small texture and rewrites it right before each draw: once per shadow cascade, then again for the
 * picture. Safari's engine will not write to a texture that queued work still reads, so it waits until the shadows are finished, and the graphics chip idles
 * in between: 3 to 5 ms of a 14 ms frame. So every view has textures of its own, all lists are filled before a pass begins, and an unchanged list is not sent
 * (an upload in the middle of a pass also makes Apple chips write the whole picture to memory and read it back). The picture is the same.
 */
type Batch = THREE.BatchedMesh & { _indirectTexture: THREE.Texture; _matricesTexture: THREE.Texture | null; _colorsTexture: THREE.Texture | null; __fed?: number; __ring?: Ring };
/** One view of a batch: three textures in turn (two frames may be under way), and what the last one holds. */
type View = { all: THREE.DataTexture[]; next: number; ids: Uint32Array; n: number };
export interface Ring { data: ArrayLike<number>; /** the array the list is written into */ write: THREE.DataTexture; views: Map<THREE.Camera | null, View> }
const known = new Set<Batch>(), dirty = new Set<THREE.Texture>(); let pass = 0, open = false, patched = false, off = false; const seen = new THREE.Frustum(), m = new THREE.Matrix4();
export function patchBatches() {
  if (patched) return; patched = true; const P = THREE.BatchedMesh.prototype as any, update = P._updateDrawParameters; if (typeof update !== 'function') { console.warn('[env] BatchedMesh changed: uploads stay inside passes'); return; }
  // Other per-frame data travels in small textures too (vehicles, props, animals): note which ones changed, and send them along.
  const T = Object.getOwnPropertyDescriptor(THREE.Texture.prototype, 'needsUpdate'); if (T?.set) Object.defineProperty(THREE.Texture.prototype, 'needsUpdate', { ...T, set(this: THREE.DataTexture, v: boolean) { T.set!.call(this, v); if (v && this.isDataTexture) dirty.add(this); } });
  P._updateDrawParameters = function (this: Batch, ...a: unknown[]) { known.add(this); if (open && this.__fed === pass) return; return update.apply(this, a); };
}
const shown = (o: THREE.Object3D | null, root: THREE.Object3D): boolean => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === root) return true; } return false; };
const send = (r: THREE.WebGLRenderer, t: THREE.Texture | null) => { if (t && (r as any).properties.get(t).__version !== t.version) r.initTexture(t); };
/**
 * For systems with lists of their own: called for every view (each shadow cascade, then the picture) before anything of it is drawn. Fill your lists here
 * and skip the work in onBeforeShadow / onBeforeRender when it was already done for that camera. Returns a function that ends it.
 */
export type Filler = (r: THREE.WebGLRenderer, camera: THREE.Camera, shadow: boolean) => void;
const fillers = new Map<Filler, THREE.Object3D>();
export const beforeView = (scene: THREE.Object3D, f: Filler) => { fillers.set(f, scene); return () => { fillers.delete(f); }; };
type Listed = { _indirectTexture: THREE.Texture; _multiDrawCount?: number; __ring?: Ring };
const like = (t: THREE.DataTexture, data: ArrayLike<number>) => { const n = new THREE.DataTexture(data as Uint32Array<ArrayBuffer>, t.image.width, t.image.height, t.format as THREE.PixelFormat, t.type); n.internalFormat = t.internalFormat; return n; };
const ringOf = (b: Listed): Ring => { const t = b._indirectTexture as THREE.DataTexture, data = t.image.data as unknown as ArrayLike<number>; let r = b.__ring; if (!r || r.data !== data) { if (r) for (const v of r.views.values()) v.all.forEach(o => o.dispose()); r = b.__ring = { data, write: like(t, data), views: new Map() }; } return r; };
/** The list was just written into the array of its texture. Hand it to a texture nothing is reading; if this view had the same list last time, keep that one. */
export const freshList = (b: Listed, view: THREE.Camera | null = null) => {
  const r = ringOf(b), n = b._multiDrawCount ?? r.data.length, d = r.data; let v = r.views.get(view); if (!v) r.views.set(view, (v = { all: [], next: 0, ids: new Uint32Array(d.length), n: -1 }));
  let same = v.n === n; for (let i = 0; same && i < n; i++) same = v.ids[i] === d[i]; if (same) { b._indirectTexture = v.all[v.next]; return; }
  v.next = (v.next + 1) % 3; const t = (v.all[v.next] ??= like(r.write, d)); for (let i = 0; i < n; i++) v.ids[i] = d[i]; v.n = n; t.needsUpdate = true; b._indirectTexture = t;
};
/** Fill and upload the lists for one camera. Call when nothing of the pass has been drawn yet; `shadow`: only what casts, seen by `frustum`. */
export function feed(r: THREE.WebGLRenderer, scene: THREE.Object3D, camera: THREE.Camera, shadow: boolean, frustum: THREE.Frustum = seen.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))) {
  open = false; pass++; if (off) return 0; let n = 0; for (const [f, s] of fillers) if (s === scene) f(r, camera, shadow); for (const t of dirty) if ((r as any).properties.get(t).__webglTexture) send(r, t); dirty.clear(); // first use stays with three
  for (const b of known) {
    if (!b.parent) { known.delete(b); continue; } const mat = b.material as THREE.Material; if ((shadow && !b.castShadow) || Array.isArray(mat) || !mat.visible || !shown(b, scene) || (b.frustumCulled && !b.intersectsFrustum(frustum))) continue;
    const old = b._indirectTexture, w = ringOf(b).write, was = w.version; b._indirectTexture = w; (b as any)._updateDrawParameters(camera, b.geometry, mat); if (w.version !== was) freshList(b, camera); else b._indirectTexture = old; send(r, b._indirectTexture); send(r, b._matricesTexture); send(r, b._colorsTexture); b.__fed = pass; n++;
  } open = true; return n;
}
/** For measuring. */
export const feeding = (on: boolean) => { off = !on; };
/** After the main pass: cameras of other views (mirrors, baked pictures) fill their own lists again. */
export const done = () => { open = false; };
