import * as THREE from 'three';
/**
 * Memory that is only needed until the graphics chip has its copy. three keeps every array for a possible second upload, so each mesh and each generated texture
 * exists twice. Call these for things that never change. Afterwards nobody can read the vertices: use colliders or `map.height` instead.
 */
type Holder = { array: ArrayLike<number> };
/** An empty array of the same kind stays, because three asks for its element size. */
function drop(this: Holder) { this.array = new (this.array.constructor as Uint8ArrayConstructor)(0); }
export function sendAwayArrays(...list: (THREE.BufferAttribute | THREE.InterleavedBuffer | THREE.InterleavedBufferAttribute | THREE.GLBufferAttribute | null)[]) { for (const a of list) { if (!a) continue; const b = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data : (a as THREE.BufferAttribute); if (b.usage === THREE.StaticDrawUsage) b.onUpload(drop as never); } }
export function sendAway<T extends THREE.BufferGeometry>(g: T): T { if (!g.boundingSphere) g.computeBoundingSphere(); sendAwayArrays(...Object.values(g.attributes), g.index); return g; }
/** The same for a batch whose shapes are complete. Boxes and spheres of the parts are worked out now, because culling asks for them later. */
export function sendAwayBatch(m: THREE.BatchedMesh) { const s = new THREE.Sphere(), n = (m as unknown as { _geometryCount: number })._geometryCount; for (let i = 0; i < n; i++) m.getBoundingSphereAt(i, s); if (m.frustumCulled && !m.boundingSphere) m.computeBoundingSphere(); m.geometry.boundingSphere ??= m.boundingSphere?.clone() ?? new THREE.Sphere(new THREE.Vector3(), 1e6); sendAway(m.geometry); }
/** The pixels of a texture that was made in code. */
export function sendAwayPixels<T extends THREE.Texture>(t: T): T { const before = t.onUpdate; t.onUpdate = x => { before?.(x as never); t.onUpdate = null; const i = t.image as { data: unknown; width: number; height: number }; t.source.data = { data: null, width: i.width, height: i.height, depth: (i as { depth?: number }).depth }; }; return t; }
