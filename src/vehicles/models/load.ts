/** Reads public/assets/vehicles: one packed mesh pool per vehicle plus shared texture layers, joined into a single vertex and index buffer for the whole fleet. */
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export type Vec3 = [number, number, number];
/** A run of the shared index buffer. */ export type Range = [start: number, count: number];
/** `hull` = body and resting wheels, `all` = the same plus panes; each is one run (middle and far levels). */
export interface Lod { [group: string]: Range }
export interface Hinge { group: string; /** a point on the hinge line */ at: Vec3; axis: Vec3; /** radians when fully open */ open: number }
export interface Asset {
  id: string; near: Lod; mid: Lod; far: Lod; wheelAt: string[]; doors: (Hinge | null)[]; flaps: Partial<Record<'hood' | 'trunk' | 'bumperF' | 'bumperR', Hinge>>;
  steer: { pivot: Vec3; axis: Vec3; /** turns with the road wheel instead of a column ratio */ direct?: boolean } | null; lamps: Record<string, [x: number, y: number, z: number, facing: number, size: number]>; extra: any;
}
export interface FleetAssets { geometry: THREE.BufferGeometry; small: THREE.DataArrayTexture; large: THREE.DataArrayTexture; rm: THREE.DataArrayTexture; vehicles: Map<string, Asset> }

const BASE = `${(import.meta as any).env?.BASE_URL ?? '/'}assets/vehicles/`, STRIDE = 28;
async function get(name: string): Promise<Response> { const r = await fetch(BASE + name); if (!r.ok || r.headers.get('content-type')?.startsWith('text/html')) throw new Error(`${name} is missing (${r.status})`); return r; }
interface Raw { h: any; v: Uint8Array; idx: Uint32Array[] }
async function readVehicle(id: string): Promise<Raw> {
  const r = await get(`${id}.bin`), b = new Uint8Array(await r.arrayBuffer()), dv = new DataView(b.buffer), n = dv.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))); let o = 8 + n;
  const v = new Uint8Array(h.count * STRIDE); MeshoptDecoder.decodeGltfBuffer(v, h.count, STRIDE, b.subarray(o, o + h.vbytes), 'ATTRIBUTES'); o += h.vbytes;
  const idx = (h.idx as [number, number][]).map(([c, size]) => { const u = new Uint8Array(c * 4); MeshoptDecoder.decodeGltfBuffer(u, c, 4, b.subarray(o, o + size), 'TRIANGLES'); o += size; return new Uint32Array(u.buffer); }); return { h, v, idx };
}
async function readLayers(names: (string | null)[], suffix: string, size: number, srgb: boolean): Promise<THREE.DataArrayTexture> {
  const n = Math.max(1, names.length), data = new Uint8Array(size * size * 4 * n), cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d', { willReadFrequently: true })!;
  const bits = await Promise.all(names.map(async k => (k ? createImageBitmap(await (await get(`layers/${k}${suffix}.webp`)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) : null)));
  bits.forEach((b, i) => { if (!b) return; c.clearRect(0, 0, size, size); c.drawImage(b, 0, 0, size, size); data.set(c.getImageData(0, 0, size, size).data, i * size * size * 4); b.close(); });
  const t = new THREE.DataArrayTexture(data, size, size, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = srgb ? 8 : 2; t.needsUpdate = true; return t;
}
export async function loadFleet(ids: string[]): Promise<FleetAssets> {
  await MeshoptDecoder.ready; const names = await (await get('layers.json')).json() as { small: (string | null)[]; large: (string | null)[] };
  const [raws, small, large, rm] = await Promise.all([Promise.all(ids.map(id => readVehicle(id).catch(() => null))), readLayers(names.small, '', 512, true), readLayers(names.large, '', 1024, true), readLayers([...names.small, ...names.large], '_rm', 256, false)]);
  const ok = raws.filter(Boolean) as Raw[]; if (!ok.length) throw new Error('no vehicle models'); const V = ok.reduce((s, r) => s + r.h.count, 0), I = ok.reduce((s, r) => s + r.idx.reduce((q, l) => q + l.length, 0), 0);
  const pos = new Float32Array(V * 3), nrm = new Int16Array(V * 4), tex = new Int16Array(V * 2), col = new Uint8Array(V * 4), mat = new Uint8Array(V * 4), ids4 = new Uint8Array(V * 4), index = new Uint32Array(I), vehicles = new Map<string, Asset>(); let v0 = 0, i0 = 0; const small0 = names.small.length;
  for (const { h, v, idx } of ok) {
    const dv = new DataView(v.buffer); for (let i = 0; i < h.count; i++) { const o = i * STRIDE, q = v0 + i; for (let k = 0; k < 3; k++) pos[q * 3 + k] = h.min[k] + dv.getUint16(o + k * 2, true) * h.k; let x = dv.getInt16(o + 8, true) / 32767, y = dv.getInt16(o + 10, true) / 32767; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const a = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1), b = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = a; y = b; } const l = 32767 / Math.hypot(x, y, z); nrm[q * 4] = x * l; nrm[q * 4 + 1] = y * l; nrm[q * 4 + 2] = z * l; tex[q * 2] = dv.getInt16(o + 12, true); tex[q * 2 + 1] = dv.getInt16(o + 14, true); }
    for (let i = 0; i < h.count; i++) for (let k = 0; k < 4; k++) { col[(v0 + i) * 4 + k] = v[i * STRIDE + 16 + k]; mat[(v0 + i) * 4 + k] = v[i * STRIDE + 20 + k]; ids4[(v0 + i) * 4 + k] = v[i * STRIDE + 24 + k]; }
    const at = idx.map(l => { const r: Range = [i0, l.length]; for (let i = 0; i < l.length; i++) index[i0 + i] = l[i] + v0; i0 += l.length; return r; }), lod = (o: Record<string, number>): Lod => { const l: Lod = Object.fromEntries(Object.entries(o ?? {}).map(([g, i]) => [g, at[i]])), b = l.body, r = l.rims, p = l['body:glass']; if (b) { l.hull = r && r[0] === b[0] + b[1] ? [b[0], b[1] + r[1]] : b; l.all = p && p[0] === l.hull[0] + l.hull[1] ? [b[0], l.hull[1] + p[1]] : l.hull; } return l; };
    vehicles.set(h.id, { id: h.id, near: lod(h.lod.near), mid: lod(h.lod.mid), far: lod(h.lod.far), wheelAt: h.wheelAt, doors: h.doors, flaps: h.flaps && !Array.isArray(h.flaps) ? h.flaps : {}, steer: h.steer, lamps: h.lamps ?? {}, extra: h.extra ?? {} }); v0 += h.count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true)); g.setAttribute('aTex', new THREE.BufferAttribute(tex, 2)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 4, true)); g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4)); g.setAttribute('aIds', new THREE.BufferAttribute(ids4, 4)); g.setIndex(new THREE.BufferAttribute(index, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e6, -1e6, -1e6), new THREE.Vector3(1e6, 1e6, 1e6)); (g as any).userData.small = small0;
  return { geometry: g, small, large, rm, vehicles };
}
