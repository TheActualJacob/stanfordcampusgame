/** Anatomy shared by many animals: limbs, eyes, ears, claws, bills, feathers. */
import { Mesh, add, ball, clamp, cross, hex, lerp, mad, mirror, mix, mul, norm, patch, rot, smooth, sub, tint, tube, type Body, type PatchOpt, type Rgb, type Skin, type V } from './sculpt.ts';
import { B, BONE_NAMES, Q } from '../../../src/wildlife/rig.ts';
/** What a species file hands to the packer. Meshes run from the most to the least detailed level. */
export interface Model { id: string; kind: 'quad' | 'bird' | 'rope'; joints: Record<string, V>; lods: Mesh[]; /** hair shells grow on this one */ shell?: Mesh; info?: Record<string, number> }
export const both = (m: Mesh, side: Mesh, names: readonly string[]) => m.append(side).append(mirror(side, names));
export const W = (...e: [number, number][]): Skin => { const s = e.reduce((a, b) => a + b[1], 0); return e.filter(x => x[1] > .003).map(x => [x[0], x[1] / s]); };
/** A leg of up to four bones. `r` has one radius per joint. Muscles are extra balls. */
export function leg(b: Body, part: string, bones: string[], j: V[], r: number[], k: number, o: { squash?: V; kTop?: number } = {}) { for (let i = 0; i < bones.length; i++) b.cone(part + (i ? i + 1 : ''), bones[i], j[i], j[i + 1], r[i], r[i + 1], i ? k * .6 : o.kTop ?? k, { pair: true, s: i ? undefined : o.squash, reach: .32 }).flow(part + (i ? i + 1 : ''), j[i], sub(j[i + 1], j[i]), [-.3, 0, -1], r[i]); return b; }
export interface EyeOpt { c: V; r: number; out: V; iris: Rgb; ring?: Rgb; /** how much of the ball shows as iris, 0..1 */ show?: number; /** pupil share of the iris */ pupil?: number; slit?: boolean; lod: number; bone: number; glint?: number }
/** Wet eye with iris and pupil; `ring` is the bare or pale skin round it. */
export function eye(m: Mesh, o: EyeOpt) {
  const n = [5, 3, 2][o.lod] ?? 2, nv = [14, 8, 5][o.lod] ?? 5, pupil = o.pupil ?? .5, black: Rgb = [.012, .011, .011], cap = 1.9; const side = new Mesh();
  ball(side, o.c, o.r, o.out, cap, n, nv, { mat: 'eye', gloss: 1, skin: W([o.bone, 1]), c: (u) => { const a = u * cap / 1.25; return a < pupil ? black : a < .96 ? tint(o.iris, mul(o.iris, .45) as Rgb, smooth(.7, .96, a)) : black; } });
  if (o.ring && o.lod < 2) { const N = norm(o.out), A = norm(cross(Math.abs(N[1]) > .9 ? [1, 0, 0] : [0, 1, 0], N)), Bn = cross(N, A), c = mad(o.c, N, o.r * .22); patch(side, 2, nv, (u, v) => { const a = v * Math.PI * 2, R = o.r * mix(.92, 1.42, u), q = add(mul(A, Math.cos(a) * R), mul(Bn, Math.sin(a) * R)); return mad(add(c, q), N, o.r * (.34 - .55 * u * u)); }, { mat: 'skin', c: o.ring, skin: W([o.bone, 1]), gloss: .35, flip: true, ao: .85 }); }
  return side;
}
/** A cupped ear. `up` is its length axis, `front` the way the opening looks. */
export function ear(m: Mesh, o: { at: V; up: V; front: V; l: number; w: number; cup: number; point: number; bone: number; lod: number; outer: Rgb; inner: Rgb; edge?: Rgb; mat?: PatchOpt['mat']; bend?: number; flop?: V; fur?: number; base?: number }) {
  const U = norm(o.up), F = norm(mad(o.front, U, -(o.front[0] * U[0] + o.front[1] * U[1] + o.front[2] * U[2]))), S = cross(U, F), nu = [6, 4, 2][o.lod], nv = [8, 4, 2][o.lod], shape = (u: number) => mix(o.base ?? .55, 1, smooth(0, .45, u)) * Math.pow(Math.max(0, 1 - Math.pow(u, 1.6 + 2.2 * (1 - o.point))), .5 + .45 * o.point);
  // the spine of the ear: straight, or turning over to hang along `flop`
  const D = o.flop && norm(o.flop), axis = (u: number): { p: V; f: V } => { if (!D) return { p: mul(U, o.l * u), f: F }; let p: V = [0, 0, 0], d = U, f = F; const n = 16, w = u * n; /* whole steps and the rest of one, so the surface has a slope everywhere */ for (let i = 0; i < w; i++) { const k = smooth(.04, .42, i / n); d = norm(lerp(U, D, k)); p = mad(p, d, o.l / n * Math.min(1, w - i)); } f = norm(lerp(F, cross(S, D), smooth(.04, .42, u))); return { p, f }; };
  patch(m, D ? nu + 2 : nu, nv, (u, v) => { const w = o.w * .5 * Math.max(.02, shape(u)), a = (v * 2 - 1) * 1.25, back = o.cup * (1 - .35 * u), q = axis(u); return add(o.at, add(q.p, add(mul(S, Math.sin(a) / Math.sin(1.25) * w), mul(q.f, (1 - Math.cos(a)) * w * back - (o.bend ?? 0) * u * u * o.l)))); }, { mat: o.mat ?? 'fur', two: o.w * .07, c: (u, v) => { const e = Math.abs(v * 2 - 1); return o.edge ? tint(o.inner, o.edge, Math.max(smooth(.7, .95, e), smooth(.82, 1, u))) : o.inner; }, c2: (u, v) => o.edge ? tint(o.outer, o.edge, Math.max(smooth(.8, 1, Math.abs(v * 2 - 1)), smooth(.85, 1, u))) : o.outer, skin: W([o.bone, 1]), ao: (u, v) => mix(.35, 1, smooth(0, .7, u)) * mix(.75, 1, Math.abs(v * 2 - 1)), ao2: u => mix(.8, 1, smooth(0, .2, u)), gloss: .2, fur: o.fur ?? 0, uv: (u, v) => [u * o.l, v * o.w] });
}
/** A curved claw or nail. */
export const claw = (m: Mesh, at: V, dir: V, down: V, l: number, r: number, c: Rgb, bone: number, lod: number) => { if (lod > 0) return; const n = 3, p: V[] = []; for (let i = 0; i <= n; i++) { const t = i / n; p.push(add(at, add(mul(norm(dir), l * t * (1 - .15 * t)), mul(norm(down), l * .45 * t * t)))); } tube(m, p, p.map((_, i) => r * (1 - i / n) + r * .06), 5, { mat: 'horn', c, skin: W([bone, 1]), gloss: .6 }); };

export interface FeatherOpt { l: number; w: number; c: (t: number, e: number) => Rgb; skin: Skin | ((u: number, v: number) => Skin); /** 0 round .. 1 pointed */ point?: number; bend?: number; /** width of the leading vane, 0..1 */ lead?: number; segs?: number; two?: number; cup?: number; /** start of the taper */ from?: number; notch?: number; c2?: (t: number, e: number) => Rgb; gloss?: number; across?: number }
/** One flight or tail feather. `n` is its upper side; e runs from -1 (leading edge) to 1. */
export function feather(m: Mesh, at: V, dir: V, n: V, o: FeatherOpt) {
  const D = norm(dir), N = norm(mad(n, D, -(n[0] * D[0] + n[1] * D[1] + n[2] * D[2]))), S = cross(N, D), lead = o.lead ?? .5, pt = o.point ?? .3, from = o.from ?? .6, width = (t: number) => { const a = mix(.55, 1, smooth(0, .3, t)), q = clamp((t - from) / (1 - from)); return a * Math.sqrt(Math.max(0, 1 - Math.pow(q, mix(3.4, 1.25, pt)))) * (o.notch ? 1 - o.notch * smooth(.5, .75, t) : 1); };
  patch(m, o.segs ?? 5, o.across ?? 2, (u, v) => { const w = o.w * Math.max(.03, width(u)), e = v * 2 - 1, x = e < 0 ? e * w * lead : e * w * (1 - lead); return add(at, add(mul(D, o.l * u * (1 - .12 * (o.bend ?? 0) * u)), add(mul(S, x), mul(N, -(o.bend ?? 0) * o.l * .22 * u * u - (o.cup ?? .12) * Math.abs(e) * w * .5)))); }, { mat: 'flight', c: (u, v) => o.c(u, v * 2 - 1), c2: (u, v) => (o.c2 ?? o.c)(u, v * 2 - 1), skin: o.skin, gloss: o.gloss ?? .35, two: o.two ?? .0004, flip: true, uv: (u, v) => [u * o.l, (v * 2 - 1)], ao: (u) => mix(.7, 1, smooth(0, .35, u)) });
}
export { B, BONE_NAMES, Q, hex, tint, lerp, rot, smooth, mix, clamp, norm, add, mul, mad, sub, cross };
export type { V, Rgb, Skin };
