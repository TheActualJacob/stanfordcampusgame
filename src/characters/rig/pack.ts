/** Decoders for the files written by tools/assets/characters: anims.bin, <person>.bin, crowd.bin. */
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { BODY } from './skeleton';

export interface Clip {
  name: string; fps: number; loop: boolean; sec: number; /** hip-heights per second, for cycles */ speed: number; cycle: boolean; yaw: number; /** 1 = left planted, 2 = right, per 30 fps frame */ feet: string; frames: number;
  /** [bone][frame][xyzw]; loops carry a copy of frame 0 at the end */ q: Float32Array; /** hips, in hip-heights */ p: Float32Array;
}
interface Info { fps: number; loop: number; sec: number; speed?: number; cycle?: number; yaw?: number; feet: string; n: number; o: number }
const text = (b: Uint8Array) => new TextDecoder().decode(b);

/** Clips unpack on first use (well under a millisecond each). */
export class ClipBank {
  private cache = new Map<string, Clip>(); private info: Record<string, Info>; private lo: Uint8Array; private hi: Uint8Array;
  constructor(raw: Uint8Array) { const v = new DataView(raw.buffer, raw.byteOffset), h = v.getUint32(0, true), n = v.getUint32(4, true); this.info = JSON.parse(text(raw.subarray(8, 8 + h))).clips; this.lo = raw.subarray(8 + h, 8 + h + n); this.hi = raw.subarray(8 + h + n, 8 + h + 2 * n); }
  has(name: string) { return name in this.info; }
  /** `name` or its _m / _f version. */
  get(name: string, sex: 'm' | 'f' = 'm'): Clip {
    const id = name in this.info ? name : `${name}_${sex}` in this.info ? `${name}_${sex}` : `${name}_${sex === 'm' ? 'f' : 'm'}`; let c = this.cache.get(id); if (c) return c; const i = this.info[id]; if (!i) throw new Error('no clip ' + name);
    const n = i.n, m = i.loop ? n + 1 : n, q = new Float32Array(BODY * m * 4), p = new Float32Array(m * 3); let o = i.o; const { lo, hi } = this;
    for (let b = 0; b < BODY; b++) for (let k = 0; k < 4; k++) { let v = 0; for (let f = 0; f < n; f++, o++) { const z = lo[o] | (hi[o] << 8); v += (z >>> 1) ^ -(z & 1); q[(b * m + f) * 4 + k] = v / 8191; } }
    for (let k = 0; k < 3; k++) { let v = 0; for (let f = 0; f < n; f++, o++) { const z = lo[o] | (hi[o] << 8); v += (z >>> 1) ^ -(z & 1); p[f * 3 + k] = v / 8191; } }
    if (i.loop) { for (let b = 0; b < BODY; b++) { const e = (b * m + n) * 4, s = b * m * 4, l = e - 4, d = q[s] * q[l] + q[s + 1] * q[l + 1] + q[s + 2] * q[l + 2] + q[s + 3] * q[l + 3] < 0 ? -1 : 1; for (let k = 0; k < 4; k++) q[e + k] = q[s + k] * d; } for (let k = 0; k < 3; k++) p[n * 3 + k] = p[k]; }
    c = { name: id, fps: i.fps, loop: !!i.loop, sec: i.sec, speed: i.speed ?? 0, cycle: !!i.cycle, yaw: i.yaw ?? 0, feet: i.feet, frames: m, q, p }; this.cache.set(id, c); return c;
  }
}
export async function gunzip(b: ArrayBuffer): Promise<Uint8Array> { const u = new Uint8Array(b); if (u[0] !== 0x1f || u[1] !== 0x8b) return u; return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }

export interface PersonData { id: string; sex: 'm' | 'f'; n: number; /** [first, count] into index: full body, full cards, reduced body, reduced cards */ parts: [number, number][]; box: number; cards: boolean; lum: [number, number]; rest: number[][]; pos: Uint16Array; nor: Int8Array; uv: Uint16Array; joints: Uint8Array; weights: Uint8Array; index: Uint16Array }
const vertex = (src: Uint8Array, n: number, stride: number) => { const out = new Uint8Array(n * stride); MeshoptDecoder.decodeVertexBuffer(out, n, stride, src); return out; };
export async function readPerson(b: ArrayBuffer): Promise<PersonData> {
  await MeshoptDecoder.ready; const h = new DataView(b).getUint32(0, true), m = JSON.parse(text(new Uint8Array(b, 4, h))); let o = 4 + h; const s = (m.sizes as number[]).map(n => { const a = new Uint8Array(b, o, n); o += n; return a; });
  const index = new Uint8Array(m.idx * 2); MeshoptDecoder.decodeIndexBuffer(index, m.idx, 2, s[5]);
  return { ...m, pos: new Uint16Array(vertex(s[0], m.n, 8).buffer), nor: new Int8Array(vertex(s[1], m.n, 4).buffer), uv: new Uint16Array(vertex(s[2], m.n, 4).buffer), joints: vertex(s[3], m.n, 4), weights: vertex(s[4], m.n, 4), index: new Uint16Array(index.buffer) };
}
export interface CrowdData { /** corners per person */ max: number; /** corners of the level for people hundreds of metres away */ tiny: number; /** corners of the level for people a few pixels tall */ dot: number; people: { id: string; sex: 'm' | 'f'; n: number; lum: [number, number] }[]; data: Uint16Array }
export async function readCrowd(b: ArrayBuffer): Promise<CrowdData> { await MeshoptDecoder.ready; const h = new DataView(b).getUint32(0, true), m = JSON.parse(text(new Uint8Array(b, 4, h))), n = (m.max + m.tiny + m.dot) * m.people.length; return { ...m, data: new Uint16Array(vertex(new Uint8Array(b, 4 + h), n, 16).buffer) }; }
