import * as THREE from 'three';
/**
 * three writes a batch's list of visible parts into a small texture right before drawing it, so with 20 batches a frame goes: upload, draw, upload, draw.
 * On Apple chips every upload in the middle of a pass ends that pass: the whole colour and depth buffer (or shadow atlas) is written to memory and read back,
 * up to 80 MB each time. Safari's engine paid for that with a third of its frame. Here all lists are filled and uploaded before a pass starts, and the
 * update during drawing finds nothing left to do. The picture is the same.
 */
type Batch = THREE.BatchedMesh & { _indirectTexture: THREE.Texture; _matricesTexture: THREE.Texture | null; _colorsTexture: THREE.Texture | null; __fed?: number };
const known = new Set<Batch>(), dirty = new Set<THREE.Texture>(); let pass = 0, open = false, patched = false, off = false; const seen = new THREE.Frustum(), m = new THREE.Matrix4();
export function patchBatches() {
  if (patched) return; patched = true; const P = THREE.BatchedMesh.prototype as any, update = P._updateDrawParameters; if (typeof update !== 'function') { console.warn('[env] BatchedMesh changed: uploads stay inside passes'); return; }
  // Other per-frame data travels in small textures too (vehicles, props, animals): note which ones changed, and send them along.
  const T = Object.getOwnPropertyDescriptor(THREE.Texture.prototype, 'needsUpdate'); if (T?.set) Object.defineProperty(THREE.Texture.prototype, 'needsUpdate', { ...T, set(this: THREE.DataTexture, v: boolean) { T.set!.call(this, v); if (v && this.isDataTexture) dirty.add(this); } });
  P._updateDrawParameters = function (this: Batch, ...a: unknown[]) { known.add(this); if (open && this.__fed === pass) return; return update.apply(this, a); };
}
const shown = (o: THREE.Object3D | null, root: THREE.Object3D): boolean => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === root) return true; } return false; };
const send = (r: THREE.WebGLRenderer, t: THREE.Texture | null) => { if (t && (r as any).properties.get(t).__version !== t.version) r.initTexture(t); };
/** Fill and upload the lists for one camera. Call when nothing of the pass has been drawn yet; `shadow`: only what casts, seen by `frustum`. */
export function feed(r: THREE.WebGLRenderer, scene: THREE.Object3D, camera: THREE.Camera, shadow: boolean, frustum: THREE.Frustum = seen.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))) {
  open = false; pass++; if (off) return 0; let n = 0; for (const t of dirty) if ((r as any).properties.get(t).__webglTexture) send(r, t); dirty.clear(); // first use stays with three
  for (const b of known) {
    if (!b.parent) { known.delete(b); continue; } const mat = b.material as THREE.Material; if ((shadow && !b.castShadow) || Array.isArray(mat) || !mat.visible || !shown(b, scene) || (b.frustumCulled && !b.intersectsFrustum(frustum))) continue;
    (b as any)._updateDrawParameters(camera, b.geometry, mat); send(r, b._indirectTexture); send(r, b._matricesTexture); send(r, b._colorsTexture); b.__fed = pass; n++;
  } open = true; return n;
}
/** For measuring. */
export const feeding = (on: boolean) => { off = !on; };
/** After the main pass: cameras of other views (mirrors, baked pictures) fill their own lists again. */
export const done = () => { open = false; };
