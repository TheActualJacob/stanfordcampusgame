import { rng, type Rng } from '../../../../src/core/rng'; export { rng, type Rng };
export type V = [number, number, number];
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s], mad = (a: V, b: V, s: number): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V) => Math.hypot(a[0], a[1], a[2]), dist = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mix = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x)), smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Any unit vector perpendicular to a. */
export const perp = (a: V): V => norm(Math.abs(a[1]) < .9 ? cross(a, [0, 1, 0]) : cross(a, [1, 0, 0]));
export const rot = (v: V, k: V, a: number): V => { const c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
export const onSphere = (r: Rng): V => { const z = r() * 2 - 1, a = r() * Math.PI * 2, q = Math.sqrt(1 - z * z); return [q * Math.cos(a), z, q * Math.sin(a)]; };
export const gauss = (r: Rng) => (r() + r() + r() + r() - 2) * 1.0;
const h3 = (x: number, y: number, z: number, s: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177) + Math.imul(s, 974634777); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Value noise -1..1 */
export function noise(x: number, y: number, z: number, s = 0): number { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), g = (a: number, b: number, c: number) => h3(i + a, j + b, k + c, s); return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), u), mix(g(0, 1, 0), g(1, 1, 0), u), v), mix(mix(g(0, 0, 1), g(1, 0, 1), u), mix(g(0, 1, 1), g(1, 1, 1), u), v), w) * 2 - 1; }
export const noise3 = (p: V, f: number, s: number): V => [noise(p[0] * f, p[1] * f, p[2] * f, s), noise(p[0] * f, p[1] * f, p[2] * f, s + 11), noise(p[0] * f, p[1] * f, p[2] * f, s + 23)];
/** Rotation-minimising frame step: carry normal n from tangent a to tangent b. */
export const carry = (n: V, b: V): V => norm(mad(n, b, -dot(n, b)));
