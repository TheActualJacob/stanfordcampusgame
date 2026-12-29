/**
 * GPU particles. A particle is written once, when it is born, into a float texture; the vertex shader works out its place, size and
 * colour from its age. The CPU only keeps the list of living slots (sorted back to front where blending needs it).
 * Motion has a closed form: linear drag, constant acceleration, wind, and one bounce or rest on the ground at a time solved at birth.
 */
import * as THREE from 'three';

/** Texels per particle. */ export const TEXELS = 6; const PER_ROW = 128, STRIDE = TEXELS * 4;
/** Float offsets inside a particle. */
export const O = { px: 0, py: 1, pz: 2, birth: 3, vx: 4, vy: 5, vz: 6, life: 7, size0: 8, size1: 9, rot: 10, spin: 11, r: 12, g: 13, b: 14, a: 15, drag: 16, lift: 17, wind: 18, tile: 19, fade: 20, heat: 21, land: 22, extra: 23 } as const;

export class Pool {
  readonly data: Float32Array<ArrayBuffer>; readonly tex: THREE.DataTexture; readonly order: THREE.InstancedBufferAttribute; readonly live: Uint16Array; n = 0; dropped = 0;
  private free: Uint16Array; private nf: number; private keys: Float32Array; private lo: Int32Array; private hi: Int32Array; private ranges: { start: number; count: number }[]; private rows: number;
  constructor(readonly cap: number, private sorted: boolean) {
    const rows = (this.rows = Math.ceil(cap / PER_ROW)); this.data = new Float32Array(rows * PER_ROW * STRIDE); this.tex = new THREE.DataTexture(this.data, PER_ROW * TEXELS, rows, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    this.order = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; this.live = new Uint16Array(cap); this.keys = new Float32Array(cap); this.free = new Uint16Array(cap); for (let i = 0; i < cap; i++) this.free[i] = cap - 1 - i; this.nf = cap;
    this.lo = new Int32Array(rows).fill(1e9); this.hi = new Int32Array(rows).fill(-1); this.ranges = Array.from({ length: rows }, () => ({ start: 0, count: 0 }));
  }
  /** Offset of a fresh particle in `data`, or -1 when full. */
  spawn(): number { if (!this.nf) { this.dropped++; return -1; } const s = this.free[--this.nf]; this.live[this.n++] = s; const row = (s / PER_ROW) | 0; if (s < this.lo[row]) this.lo[row] = s; if (s > this.hi[row]) this.hi[row] = s; return s * STRIDE; }
  /** Drops the dead, sorts far to near and queues the uploads. */
  update(now: number, wind: THREE.Vector3, eye: THREE.Vector3, dir: THREE.Vector3) {
    const { data, live, keys } = this; let m = 0; for (let i = 0; i < this.n; i++) {
      const s = live[i], o = s * STRIDE, t = now - data[o + O.birth]; if (t >= data[o + O.life]) { this.free[this.nf++] = s; continue; } live[m] = s;
      if (this.sorted) { const k = data[o + O.drag], e = (1 - Math.exp(-k * t)) / k, q = t - e, w = data[o + O.wind]; keys[m] = (data[o] + data[o + O.vx] * e + wind.x * w * q - eye.x) * dir.x + (data[o + 1] + data[o + O.vy] * e + (data[o + O.lift] / k) * q - eye.y) * dir.y + (data[o + 2] + data[o + O.vz] * e + wind.z * w * q - eye.z) * dir.z; }
      m++;
    }
    this.n = m; if (this.sorted) for (let i = 1; i < m; i++) { const k = keys[i], s = live[i]; let j = i - 1; while (j >= 0 && keys[j] < k) { keys[j + 1] = keys[j]; live[j + 1] = live[j]; j--; } keys[j + 1] = k; live[j + 1] = s; }
    const a = this.order.array as Float32Array; for (let i = 0; i < m; i++) a[i] = live[i]; if (m) { this.order.clearUpdateRanges(); this.order.addUpdateRange(0, m); this.order.needsUpdate = true; }
    let dirty = false; for (let r = 0; r < this.rows; r++) if (this.hi[r] >= 0) { const g = this.ranges[r]; g.start = this.lo[r] * STRIDE; g.count = (this.hi[r] - this.lo[r] + 1) * STRIDE; this.tex.updateRanges.push(g); this.lo[r] = 1e9; this.hi[r] = -1; dirty = true; } if (dirty) this.tex.needsUpdate = true;
  }
  clear() { while (this.n) this.free[this.nf++] = this.live[--this.n]; }
}

/** When a particle on this path meets a floor at height `floor`, or 1e6. The fall is monotonic after the top, so bisect. */
export function landTime(y: number, vy: number, drag: number, lift: number, floor: number, life: number): number {
  const at = (t: number) => { const e = (1 - Math.exp(-drag * t)) / drag; return y + vy * e + (lift / drag) * (t - e) - floor; }; if (at(0) <= 0) return vy > .3 ? 1e6 : 0; if (at(life) > 0) return 1e6; let a = 0, b = life; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (at(m) > 0) a = m; else b = m; } return b;
}

/** Shared vertex code: reads one particle and solves its motion. */
export const PARTICLE_GLSL = /* glsl */`
attribute float slot; uniform highp sampler2D uData; uniform float uNow; uniform vec3 uBlow;
vec4 pD0, pD1, pD2, pD3, pD4, pD5; float pAge, pU;
vec4 pTexel(int k) { int s = int(slot + .5); return texelFetch(uData, ivec2((s % ${PER_ROW}) * ${TEXELS} + k, s / ${PER_ROW}), 0); }
void pRead() { pD0 = pTexel(0); pD1 = pTexel(1); pD2 = pTexel(2); pD3 = pTexel(3); pD4 = pTexel(4); pD5 = pTexel(5); pAge = max(0., uNow - pD0.w); pU = clamp(pAge / pD1.w, 0., 1.); }
float pHash(float n) { return fract(sin(n * 12.9898 + slot * 78.233) * 43758.5453); }
vec3 pPos(float t) { float k = pD4.x, e = (1. - exp(-k * t)) / k; vec3 w = vec3(uBlow.x * pD4.z, pD4.y / k, uBlow.z * pD4.z); return pD0.xyz + pD1.xyz * e + w * (t - e); }
vec3 pVel(float t) { float k = pD4.x, e = exp(-k * t); vec3 w = vec3(uBlow.x * pD4.z, pD4.y / k, uBlow.z * pD4.z); return pD1.xyz * e + w * (1. - e); }
`;
