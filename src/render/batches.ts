import * as THREE from 'three';
/**
 * three keeps the list of visible parts of a batch in a small texture and rewrites it right before each draw: once per shadow cascade, then again for the
 * picture. Safari's engine will not write to a texture that queued work still reads, so it waits until the shadows are finished, and the graphics chip idles
 * in between: 5 ms of a 14 ms frame, measured. So every list gets its own texture out of a small ring, and all are filled before a pass begins
 * (an upload in the middle of a pass also makes Apple chips write the whole picture to memory and read it back). The picture is the same.
 */
type Batch = THREE.BatchedMesh & { _indirectTexture: THREE.Texture; _matricesTexture: THREE.Texture | null; _colorsTexture: THREE.Texture | null; __fed?: number; __ring?: { data: unknown; all: THREE.Texture[]; next: number } };
const RING = 6; // two or three views per frame, two frames under way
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
/** Hand the list, just written into the shared array, to a texture nothing is reading. */
export const freshList = (b: { _indirectTexture: THREE.Texture; __ring?: Batch['__ring'] }) => {
  const t = b._indirectTexture as THREE.DataTexture, data = t.image.data; let r = b.__ring; if (!r || r.data !== data) { r?.all.slice(1).forEach(o => o.dispose()); r = b.__ring = { data, all: [t], next: 0 }; }
  r.next = (r.next + 1) % RING; let o = r.all[r.next]; if (!o) { const { width, height } = t.image, n = new THREE.DataTexture(data as Uint32Array<ArrayBuffer>, width, height, t.format as THREE.PixelFormat, t.type); n.internalFormat = t.internalFormat; n.colorSpace = t.colorSpace; r.all[r.next] = o = n; } o.needsUpdate = true; b._indirectTexture = o;
};
/** Fill and upload the lists for one camera. Call when nothing of the pass has been drawn yet; `shadow`: only what casts, seen by `frustum`. */
export function feed(r: THREE.WebGLRenderer, scene: THREE.Object3D, camera: THREE.Camera, shadow: boolean, frustum: THREE.Frustum = seen.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))) {
  open = false; pass++; if (off) return 0; let n = 0; for (const [f, s] of fillers) if (s === scene) f(r, camera, shadow); for (const t of dirty) if ((r as any).properties.get(t).__webglTexture) send(r, t); dirty.clear(); // first use stays with three
  for (const b of known) {
    if (!b.parent) { known.delete(b); continue; } const mat = b.material as THREE.Material; if ((shadow && !b.castShadow) || Array.isArray(mat) || !mat.visible || !shown(b, scene) || (b.frustumCulled && !b.intersectsFrustum(frustum))) continue;
    const was = b._indirectTexture.version; (b as any)._updateDrawParameters(camera, b.geometry, mat); if (b._indirectTexture.version !== was) freshList(b); send(r, b._indirectTexture); send(r, b._matricesTexture); send(r, b._colorsTexture); b.__fed = pass; n++;
  } open = true; return n;
}
/** For measuring. */
export const feeding = (on: boolean) => { off = !on; };
/** After the main pass: cameras of other views (mirrors, baked pictures) fill their own lists again. */
export const done = () => { open = false; };
