/** Reads veg.bin (tools/bake/veg.mjs): every tree and shrub, bucketed into 32 m cells. No GPU here, so it also runs in Node. */
import { WORLD, type MapData } from '../../core/mapdata'; import { beyondBorder, OUTSIDE, type Outsider } from './outside'; import { SPECIES, UNDER, type Species } from './species';
/** The cells reach past the border of the map, because trees go on out there where the town does (outside.ts). X0, Z0 = corner of the first cell. */
export const CELL = 32, X0 = WORLD.x0 - OUTSIDE, Z0 = WORLD.z0 - OUTSIDE, CELLS = (WORLD.size + OUTSIDE * 2) / CELL;
/** Models are numbered trees first (species order, then variant), then understory. */
export interface Model { sp: Species; under: boolean; v: number }
export const MODELS: Model[] = [...SPECIES.flatMap(sp => Array.from({ length: sp.variants }, (_, v) => ({ sp, under: false, v }))), ...UNDER.flatMap(sp => Array.from({ length: sp.variants }, (_, v) => ({ sp, under: true, v })))];
export const TREE_MODELS = SPECIES.reduce((a, s) => a + s.variants, 0);
const base = (l: Species[], from: number) => { let n = from; return l.map(s => { const b = n; n += s.variants; return b; }); }, TB = base(SPECIES, 0), UB = base(UNDER, TREE_MODELS);
const hash = (a: number, b: number) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export class Stand {
  x: Float32Array; y: Float32Array; z: Float32Array; /** width scale, height scale */ s: Float32Array; sy: Float32Array; yaw: Float32Array; model: Uint8Array; warm: Float32Array; bright: Float32Array; /** ground slope: rise per metre along x and z */ gx: Float32Array; gz: Float32Array;
  /** first plant of each cell, plus one */ first: Uint32Array; /** occupied cells */ cells: Uint16Array; /** per cell: y range and tallest top */ lo: Float32Array; hi: Float32Array;
  constructor(b: Uint8Array, public n: number, under: boolean, map: MapData, more: Outsider[] = []) {
    const read = n; if (more.length) { const all = new Uint8Array((n + more.length) * 9); for (let f = 0; f < 9; f++) { all.set(b.subarray(f * n, (f + 1) * n), f * (n + more.length)); more.forEach((q, i) => { all[f * (n + more.length) + n + i] = q.b[f]; }); } b = all; this.n = n += more.length; }
    const X = new Float32Array(n), Z = new Float32Array(n), key = new Uint16Array(n), P = (f: number, i: number) => b[f * n + i], q = WORLD.size / 65536; this.first = new Uint32Array(CELLS * CELLS + 1);
    for (let i = 0; i < n; i++) { const o = i < read ? null : more[i - read]; X[i] = o ? o.x : WORLD.x0 + (P(0, i) + P(1, i) * 256) * q; Z[i] = o ? o.z : WORLD.z0 + (P(2, i) + P(3, i) * 256) * q; key[i] = Math.max(0, Math.min(CELLS - 1, Math.floor((Z[i] - Z0) / CELL))) * CELLS + Math.max(0, Math.min(CELLS - 1, Math.floor((X[i] - X0) / CELL))); this.first[key[i] + 1]++; }
    for (let c = 0; c < CELLS * CELLS; c++) this.first[c + 1] += this.first[c]; const at = this.first.slice(), F = () => new Float32Array(n); this.x = F(); this.y = F(); this.z = F(); this.s = F(); this.sy = F(); this.yaw = F(); this.warm = F(); this.bright = F(); this.gx = F(); this.gz = F(); this.model = new Uint8Array(n);
    const list = under ? UNDER : SPECIES, mb = under ? UB : TB; this.lo = new Float32Array(CELLS * CELLS).fill(1e9); this.hi = new Float32Array(CELLS * CELLS).fill(-1e9);
    for (let i = 0; i < n; i++) {
      const k = at[key[i]]++, id = P(4, i), sp = list[id >> 3], h1 = hash(P(0, i) + P(1, i) * 256, P(2, i) + P(3, i) * 256), h2 = hash(P(2, i) + 7, P(0, i) + P(3, i) * 256 + 3), s = P(5, i) / 255 * 2.2, t = P(8, i); this.x[k] = X[i]; this.z[k] = Z[i]; this.y[k] = map.top(X[i], Z[i]); this.gx[k] = map.top(X[i] + .8, Z[i]) / 1.6 - map.top(X[i] - .8, Z[i]) / 1.6; this.gz[k] = map.top(X[i], Z[i] + .8) / 1.6 - map.top(X[i], Z[i] - .8) / 1.6; this.s[k] = s;
      this.sy[k] = s * (P(6, i) ? P(6, i) / 255 * 2.5 : Math.max(.72, Math.min(1.35, Math.pow(s, -.28) * (.9 + h2 * .24)))); this.yaw[k] = (P(7, i) ? P(7, i) / 256 : h1) * Math.PI * 2; this.model[k] = mb[id >> 3] + (id & 7); this.warm[k] = (t >> 4) / 7.5 - 1; this.bright[k] = (t & 15) / 7.5 - 1;
      const c = key[i]; this.lo[c] = Math.min(this.lo[c], this.y[k]); this.hi[c] = Math.max(this.hi[c], this.y[k] + sp.h * 1.12 * this.sy[k]);
    }
    this.cells = Uint16Array.from([...Array(CELLS * CELLS).keys()].filter(c => this.first[c + 1] > this.first[c]));
  }
  /** Visit plants within r of a point. */
  near(x: number, z: number, r: number, f: (i: number, d2: number) => void) { const a = Math.max(0, Math.floor((x - r - X0) / CELL)), b = Math.min(CELLS - 1, Math.floor((x + r - X0) / CELL)), c = Math.max(0, Math.floor((z - r - Z0) / CELL)), e = Math.min(CELLS - 1, Math.floor((z + r - Z0) / CELL)); for (let j = c; j <= e; j++) for (let i = a; i <= b; i++) for (let k = this.first[j * CELLS + i]; k < this.first[j * CELLS + i + 1]; k++) { const d2 = (this.x[k] - x) ** 2 + (this.z[k] - z) ** 2; if (d2 <= r * r) f(k, d2); } }
}
export interface Vegetation { trees: Stand; under: Stand }
export async function loadPlacement(url: string, map: MapData): Promise<Vegetation> {
  let raw: Uint8Array;
  if (typeof window === 'undefined' && typeof process !== 'undefined') { // tests: straight from disk
    const node = 'node:', fs: any = await import(/* @vite-ignore */ node + 'fs'), zlib: any = await import(/* @vite-ignore */ node + 'zlib'); raw = new Uint8Array(zlib.gunzipSync(fs.readFileSync('public/world/veg.bin')));
  } else raw = await gunzip(url);
  const h = JSON.parse(new TextDecoder().decode(raw.subarray(0, 64))), a = 64 + h.trees * h.fields; return { trees: new Stand(raw.subarray(64, a), h.trees, false, map, beyondBorder(map)), under: new Stand(raw.subarray(a), h.under, true, map) };
}
export async function gunzip(url: string): Promise<Uint8Array> { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
