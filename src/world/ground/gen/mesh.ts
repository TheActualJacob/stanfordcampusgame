import { LAYERS, type Layer, type Tint } from './layers';

export interface MeshData { layer: Layer; /** relative to the chunk origin (x0, 0, z0) */ position: Float32Array; /** xyz_ normalized */ normal: Int16Array; /** world metres */ uv: Float32Array; /** rgba tint, sRGB */ color: Uint8Array; index: Uint32Array | Uint16Array }
export interface ColliderData { /** world space */ verts: Float32Array; indices: Uint32Array }

/** Growing indexed mesh; vertices with the same millimetre position and key are shared. */
export class LayerMesh {
  pos = new Float32Array(3 * 512); nrm = new Int16Array(4 * 512); uv = new Float32Array(2 * 512); col = new Uint8Array(4 * 512); idx = new Uint32Array(3 * 1024); nv = 0; ni = 0;
  private table = new Int32Array(2048).fill(-1); private hk = new Int32Array(512); private hx = new Int32Array(512); private hz = new Int32Array(512); private mask = 2047;
  private grow() {
    const g = <T extends Float32Array | Int16Array | Uint8Array | Int32Array>(a: T): T => { const b = new (a.constructor as any)(a.length * 2) as T; b.set(a as any); return b; };
    this.pos = g(this.pos); this.nrm = g(this.nrm); this.uv = g(this.uv); this.col = g(this.col); this.hk = g(this.hk); this.hx = g(this.hx); this.hz = g(this.hz);
    const n = (this.mask + 1) * 2; this.mask = n - 1; this.table = new Int32Array(n).fill(-1);
    for (let i = 0; i < this.nv; i++) { if (this.hk[i] === NOKEY) continue; let h = hash(this.hx[i], this.hz[i], this.hk[i]) & this.mask; while (this.table[h] >= 0) h = (h + 1) & this.mask; this.table[h] = i; }
  }
  /** x, z relative to the chunk. key separates vertices that share a position but not height, normal or tint; NOKEY never shares. */
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, t: Tint | ArrayLike<number>, key: number, a = 255): number {
    const qx = Math.round(x * 1000), qz = Math.round(z * 1000); let h = 0;
    if (key !== NOKEY) { h = hash(qx, qz, key) & this.mask; for (let i = this.table[h]; i >= 0; i = this.table[h]) { if (this.hx[i] === qx && this.hz[i] === qz && this.hk[i] === key) return i; h = (h + 1) & this.mask; } }
    if (this.nv * 3 >= this.pos.length) { this.grow(); if (key !== NOKEY) { h = hash(qx, qz, key) & this.mask; while (this.table[h] >= 0) h = (h + 1) & this.mask; } }
    const i = this.nv++, l = 32767 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.nrm[i * 4] = nx * l; this.nrm[i * 4 + 1] = ny * l; this.nrm[i * 4 + 2] = nz * l; this.uv[i * 2] = u; this.uv[i * 2 + 1] = v; this.col[i * 4] = t[0]; this.col[i * 4 + 1] = t[1]; this.col[i * 4 + 2] = t[2]; this.col[i * 4 + 3] = a;
    this.hk[i] = key; this.hx[i] = qx; this.hz[i] = qz; if (key !== NOKEY) this.table[h] = i;
    return i;
  }
  tri(a: number, b: number, c: number) {
    if (a === b || b === c || a === c) return;
    if (this.ni + 3 > this.idx.length) { const n = new Uint32Array(this.idx.length * 2); n.set(this.idx); this.idx = n; }
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }
  finish(layer: Layer): MeshData {
    return { layer, position: this.pos.slice(0, this.nv * 3), normal: this.nrm.slice(0, this.nv * 4), uv: this.uv.slice(0, this.nv * 2), color: this.col.slice(0, this.nv * 4), index: this.nv < 65536 ? Uint16Array.from(this.idx.subarray(0, this.ni)) : this.idx.slice(0, this.ni) };
  }
}
export const NOKEY = -1;
const hash = (x: number, z: number, k: number) => { let h = Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ Math.imul(k, 83492791); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return h ^ (h >>> 15); };

/** Collision triangles in world space, shared vertices. */
export class ColliderMesh {
  private v: number[] = []; private i: number[] = []; private m = new Map<string, number>();
  get empty() { return !this.i.length; }
  vert(x: number, y: number, z: number): number { const k = `${Math.round(x * 500)},${Math.round(y * 500)},${Math.round(z * 500)}`; let i = this.m.get(k); if (i === undefined) { i = this.v.length / 3; this.m.set(k, i); this.v.push(x, y, z); } return i; }
  tri(a: number, b: number, c: number) { if (a !== b && b !== c && a !== c) this.i.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }
  finish(): ColliderData | null { return this.i.length ? { verts: new Float32Array(this.v), indices: new Uint32Array(this.i) } : null; }
}

export class MeshSet {
  readonly layers: (LayerMesh | undefined)[] = []; readonly solid = new ColliderMesh();
  get(l: number): LayerMesh { return (this.layers[l] ??= new LayerMesh()); }
  finish(): MeshData[] { const o: MeshData[] = []; this.layers.forEach((m, i) => { if (m && m.ni) o.push(m.finish(LAYERS[i])); }); return o; }
}
