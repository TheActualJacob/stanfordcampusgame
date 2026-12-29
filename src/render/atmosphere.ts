import * as THREE from 'three';
/**
 * Clear-sky model: single scattering of Rayleigh + haze with ozone absorption, plus an isotropic multiple-scattering term
 * (after Hillaire 2020). Runs on the CPU into two small tables, so the sky dome, the fog and the light colours all come from
 * exactly the same numbers. Distances in km. Radiance is relative to a solar irradiance of 1; the caller applies exposure.
 */
const RG = 6360, RT = 6440, H_R = 8, H_M = 1.1;
// Coefficients averaged over the display primaries, not at single wavelengths: keeps sunsets orange instead of red and twilight blue instead of purple.
const BR = [6.6e-3, 14.0e-3, 30.5e-3], BO = [1.75e-3, 1.6e-3, 0.07e-3];
export const HAZE_G = 0.78;
const TW = 80, TH = 20, MW = 24, MH = 8;
export const SKY_W = 32, SKY_H = 64;
const mix = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const luma = (c: ArrayLike<number>, o = 0) => c[o] * .2126 + c[o + 1] * .7152 + c[o + 2] * .0722;

export class Atmosphere {
  /** Haze scattering and extinction per km at ground level. California valley air: noticeably hazier than textbook clean air. */
  private ms = 8.5e-3; private me = 9.4e-3;
  private T = new Float32Array(TW * TH * 3); private M = new Float32Array(MW * MH * 3);
  /** Phase-free tables: molecular + multiple scattering (phase applied for Rayleigh), and haze (phase applied by the reader). */
  ray = new Float32Array(SKY_W * SKY_H * 4); haze = new Float32Array(SKY_W * SKY_H * 4);
  private halfRay = new Uint16Array(SKY_W * SKY_H * 4); private halfHaze = new Uint16Array(SKY_W * SKY_H * 4);
  rayTex: THREE.DataTexture; hazeTex: THREE.DataTexture;
  private row = SKY_H; private sunMu = 9; private workRay = new Float32Array(SKY_W * SKY_H * 4); private workHaze = new Float32Array(SKY_W * SKY_H * 4); private pending = 9;
  constructor() {
    const tex = (d: Uint16Array) => { const t = new THREE.DataTexture(d as any, SKY_W, SKY_H, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.colorSpace = THREE.NoColorSpace; return t; };
    this.rayTex = tex(this.halfRay); this.hazeTex = tex(this.halfHaze); this.buildTransmittance(); this.buildMulti();
  }
  private density(h: number, o: number[]) { o[0] = Math.exp(-h / H_R); o[1] = Math.exp(-h / H_M); o[2] = Math.max(0, 1 - Math.abs(h - 25) / 15); }
  private static muOf(u: number) { const s = u * 2 - 1; return Math.sign(s) * s * s * (s < 0 ? .35 : 1); }
  private static uOf(mu: number) { return .5 + .5 * Math.sign(mu) * Math.sqrt(Math.abs(mu) / (mu < 0 ? .35 : 1)); }
  private buildTransmittance() {
    const d = [0, 0, 0];
    for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
      const h = Math.pow(j / (TH - 1), 2) * (RT - RG) + .02, mu = Atmosphere.muOf(i / (TW - 1)), r = RG + h, k = (j * TW + i) * 3, disc = r * r * (mu * mu - 1) + RT * RT, t = Math.max(0, -r * mu + Math.sqrt(Math.max(0, disc))), hit = mu < 0 && r * r * (mu * mu - 1) + RG * RG > 0;
      let a = 0, b = 0, c = 0; const N = 32; for (let s = 0; s < N; s++) { const x0 = (s / N) ** 2 * t, x1 = ((s + 1) / N) ** 2 * t, x = (x0 + x1) / 2; this.density(Math.max(0, Math.sqrt(r * r + x * x + 2 * r * x * mu) - RG), d); a += d[0] * (x1 - x0); b += d[1] * (x1 - x0); c += d[2] * (x1 - x0); }
      for (let q = 0; q < 3; q++) this.T[k + q] = hit ? 0 : Math.exp(-(BR[q] * a + this.me * b + BO[q] * c));
    }
  }
  /** Transmittance from height h (km) towards a direction with cosine mu. */
  transmittance(h: number, mu: number, o: number[] | Float32Array) {
    const x = clamp(Atmosphere.uOf(clamp(mu, -.35, 1)), 0, 1) * (TW - 1), y = Math.sqrt(clamp(h / (RT - RG), 0, 1)) * (TH - 1), i = Math.min(TW - 2, x | 0), j = Math.min(TH - 2, y | 0), a = x - i, b = y - j, T = this.T, k = (j * TW + i) * 3, l = k + TW * 3;
    for (let q = 0; q < 3; q++) o[q] = mix(mix(T[k + q], T[k + 3 + q], a), mix(T[l + q], T[l + 3 + q], a), b); return o;
  }
  private march(h0: number, mu: number, sunMu: number, cosPhi: number, N: number, ground: boolean, ray: number[], haze: number[], fms: number[] | null, useMs: boolean) {
    const r = RG + h0, dg = r * r * (mu * mu - 1) + RG * RG, hit = mu < 0 && dg > 0, tMax = hit ? -r * mu - Math.sqrt(dg) : -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + RT * RT));
    const sinV = Math.sqrt(1 - mu * mu), sinS = Math.sqrt(Math.max(0, 1 - sunMu * sunMu)), cosVS = mu * sunMu + sinV * sinS * cosPhi, d = [0, 0, 0], ts = [0, 0, 0], ms = [0, 0, 0], od = [0, 0, 0];
    ray[0] = ray[1] = ray[2] = haze[0] = haze[1] = haze[2] = 0; if (fms) fms[0] = fms[1] = fms[2] = 0;
    for (let s = 0; s < N; s++) {
      const x0 = (s / N) ** 2 * tMax, x1 = ((s + 1) / N) ** 2 * tMax, dx = x1 - x0, x = x0 + dx * .4, rr = Math.sqrt(r * r + x * x + 2 * r * x * mu), h = Math.max(0, rr - RG), sMu = (r * sunMu + x * cosVS) / rr; this.density(h, d); this.transmittance(h, sMu, ts); if (useMs) this.multi(h, sMu, ms);
      for (let q = 0; q < 3; q++) {
        const sR = BR[q] * d[0], sM = this.ms * d[1], ext = sR + this.me * d[1] + BO[q] * d[2], step = ext * dx, tr = Math.exp(-od[q]), w = ext > 1e-9 ? tr * (1 - Math.exp(-step)) / ext : tr * dx; od[q] += step;
        ray[q] += w * (useMs ? sR * ts[q] : 0); haze[q] += w * sM * ts[q]; if (useMs) ray[q + 3] = (s ? ray[q + 3] : 0) + w * (sR + sM) * ms[q]; else { ray[q] += w * (sR + sM) * ts[q] / (4 * Math.PI); if (fms) fms[q] += w * (sR + sM); }
      }
    }
    if (hit && ground) { const gx = tMax, nMu = (r * sunMu + gx * cosVS) / RG; this.transmittance(0, nMu, ts); for (let q = 0; q < 3; q++) ray[useMs ? q + 3 : q] += Math.exp(-od[q]) * ts[q] * Math.max(0, nMu) * .2 / Math.PI; }
  }
  private buildMulti() {
    const ray = [0, 0, 0, 0, 0, 0], hz = [0, 0, 0], f = [0, 0, 0];
    for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
      const h = Math.pow(j / (MH - 1), 2) * 60 + .05, sMu = Atmosphere.muOf(i / (MW - 1)), L = [0, 0, 0], F = [0, 0, 0]; const A = 6, B = 5;
      for (let a = 0; a < A; a++) for (let b = 0; b < B; b++) { const mu = 1 - 2 * (a + .5) / A, ph = Math.PI * (b + .5) / B; this.march(h, mu, sMu, Math.cos(ph), 10, true, ray, hz, f, false); for (let q = 0; q < 3; q++) { L[q] += ray[q] / (A * B); F[q] += f[q] / (A * B); } }
      for (let q = 0; q < 3; q++) this.M[(j * MW + i) * 3 + q] = L[q] / (1 - Math.min(.95, F[q]));
    }
  }
  private multi(h: number, mu: number, o: number[]) {
    const x = clamp(Atmosphere.uOf(clamp(mu, -.35, 1)), 0, 1) * (MW - 1), y = Math.sqrt(clamp(h / 60, 0, 1)) * (MH - 1), i = Math.min(MW - 2, x | 0), j = Math.min(MH - 2, y | 0), a = x - i, b = y - j, M = this.M, k = (j * MW + i) * 3, l = k + MW * 3;
    for (let q = 0; q < 3; q++) o[q] = mix(mix(M[k + q], M[k + 3 + q], a), mix(M[l + q], M[l + 3 + q], a), b);
  }
  static elevation(v: number) { const s = v * 2 - 1; return Math.sign(s) * s * s * Math.PI / 2; }
  /** Rebuild the sky tables for a sun height. `rows` limits the work per call; returns true when a new table was published. */
  update(sunMu: number, rows = SKY_H, restart = false): boolean {
    if (restart) this.row = SKY_H; // the clock jumped: a table half done for the old hour is of no use
    if (this.row >= SKY_H) { if (Math.abs(sunMu - this.sunMu) < 6e-4) return false; this.row = 0; this.pending = sunMu; }
    const ray = [0, 0, 0, 0, 0, 0], hz = [0, 0, 0], end = Math.min(SKY_H, this.row + rows);
    for (; this.row < end; this.row++) { const el = Atmosphere.elevation((this.row + .5) / SKY_H), mu = Math.sin(Math.max(el, -.05)); for (let i = 0; i < SKY_W; i++) { const ph = Math.PI * i / (SKY_W - 1), c = Math.cos(ph), k = (this.row * SKY_W + i) * 4; this.march(.05, mu, this.pending, c, 24, false, ray, hz, null, true); const vs = mu * this.pending + Math.sqrt(1 - mu * mu) * Math.sqrt(Math.max(0, 1 - this.pending * this.pending)) * c, pr = 3 / (16 * Math.PI) * (1 + vs * vs); for (let q = 0; q < 3; q++) { this.workRay[k + q] = ray[q] * pr + ray[q + 3]; this.workHaze[k + q] = hz[q]; } } }
    if (this.row < SKY_H) return false;
    this.sunMu = this.pending; [this.ray, this.workRay] = [this.workRay, this.ray]; [this.haze, this.workHaze] = [this.workHaze, this.haze];
    // Tables are stored x256 so twilight stays precise in half floats.
    for (let i = 0; i < this.ray.length; i++) { this.halfRay[i] = THREE.DataUtils.toHalfFloat(Math.min(60000, this.ray[i] * 256)); this.halfHaze[i] = THREE.DataUtils.toHalfFloat(Math.min(60000, this.haze[i] * 256)); }
    this.rayTex.needsUpdate = this.hazeTex.needsUpdate = true; return true;
  }
  /** Table lookup at an elevation (radians) and azimuth from the sun (0..pi). */
  sample(table: Float32Array, el: number, az: number, o: number[] | Float32Array) {
    const s = Math.sign(el) * Math.sqrt(Math.abs(el) / (Math.PI / 2)), y = clamp((s * .5 + .5) * SKY_H - .5, 0, SKY_H - 1.001), x = clamp(az / Math.PI, 0, 1) * (SKY_W - 1.001), i = x | 0, j = y | 0, a = x - i, b = y - j, k = (j * SKY_W + i) * 4, l = k + SKY_W * 4;
    for (let q = 0; q < 3; q++) o[q] = mix(mix(table[k + q], table[k + 4 + q], a), mix(table[l + q], table[l + 4 + q], a), b); return o;
  }
  /** Irradiance on level ground from the whole sky dome (no sun disc). */
  skyIrradiance(o: number[]) {
    const c = [0, 0, 0], m = [0, 0, 0]; o[0] = o[1] = o[2] = 0; const A = 8, B = 8, ss = Math.sqrt(Math.max(0, 1 - this.sunMu ** 2));
    for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const s2 = (i + .5) / A, el = Math.asin(Math.sqrt(1 - s2)), az = Math.PI * (j + .5) / B, mu = Math.sin(el); this.sample(this.ray, el, az, c); this.sample(this.haze, el, az, m); const p = hg(mu * this.sunMu + Math.cos(el) * ss * Math.cos(az)); for (let q = 0; q < 3; q++) o[q] += (c[q] + m[q] * p) * Math.PI / (A * B); }
    return o;
  }
}
/** Haze phase: a forward lobe plus a little back scatter. Mirrored in GLSL as `frHazePhase`. */
export function hg(c: number) { const g = HAZE_G, g2 = g * g; return .85 * (1 - g2) / (4 * Math.PI * Math.pow(1 + g2 - 2 * g * c, 1.5)) + .15 / (4 * Math.PI); }
