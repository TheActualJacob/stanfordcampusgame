/** Seeded 3D gradient noise, value of -1..1, and inverted cellular noise 0..1. Shared by the bakers. */
export function makeNoise(seed) {
  const P = new Uint8Array(512), G = new Float32Array(256 * 3), J = new Float32Array(256 * 3); let s = seed >>> 0;
  const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < 256; i++) { P[i] = i; const z = r() * 2 - 1, a = r() * 6.28318, q = Math.sqrt(1 - z * z); G[i * 3] = q * Math.cos(a); G[i * 3 + 1] = q * Math.sin(a); G[i * 3 + 2] = z; J[i * 3] = r(); J[i * 3 + 1] = r(); J[i * 3 + 2] = r(); }
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0, t = P[i]; P[i] = P[j]; P[j] = t; } for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const g = (h, x, y, z) => G[h * 3] * x + G[h * 3 + 1] * y + G[h * 3 + 2] * z;
  const perlin = (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), a = x - X, b = y - Y, c = z - Z, i = X & 255, j = Y & 255, k = Z & 255, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), w = c * c * c * (c * (c * 6 - 15) + 10);
    const A = P[i] + j, B = P[i + 1] + j, AA = P[A & 511] + k, AB = P[(A + 1) & 511] + k, BA = P[B & 511] + k, BB = P[(B + 1) & 511] + k, L = (p, q, t) => p + (q - p) * t;
    return 1.5 * L(L(L(g(P[AA & 511], a, b, c), g(P[BA & 511], a - 1, b, c), u), L(g(P[AB & 511], a, b - 1, c), g(P[BB & 511], a - 1, b - 1, c), u), v), L(L(g(P[(AA + 1) & 511], a, b, c - 1), g(P[(BA + 1) & 511], a - 1, b, c - 1), u), L(g(P[(AB + 1) & 511], a, b - 1, c - 1), g(P[(BB + 1) & 511], a - 1, b - 1, c - 1), u), v), w);
  };
  const cell = (x, y, z) => { // 1 at a cell point, 0 far away
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let m = 9;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const h = P[(P[(P[(X + i) & 255] + ((Y + j) & 255)) & 511] + ((Z + k) & 255)) & 511] * 3, dx = X + i + J[h] - x, dy = Y + j + J[h + 1] - y, dz = Z + k + J[h + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; }
    return Math.max(0, 1 - Math.sqrt(m));
  };
  return { perlin, cell, r };
}
export const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
