/**
 * Houses past the border of the map on the north and east side, where the town goes on, and a piece of every road that leaves it. Only looked at: no colliders, no doors.
 * They stand on the street grid that the trees (src/world/vegetation/outside.ts) and the ground (`town` in src/world/ground/materials/glsl/surfaces.ts) use too; keep the three alike.
 * One mesh per 640 m of border with the material of the far level, which draws windows and lights them at night.
 */
import * as THREE from 'three';
import { Cls, WORLD, type MapData } from '../../core/mapdata';

const AXIS = .663, ROW = 84, BLOCK = 190, REACH = 470, SEG = 640, C = Math.cos(AXIS), S = Math.sin(AXIS);
/** Shown within this distance of the camera; further away the colours of the ground stand for the town. */
export const SEEN = 1500;
const rnd = (i: number, j: number, k: number) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Linear colours. */
const WALLS = [[.36, .33, .27], [.3, .25, .18], [.19, .2, .19], [.15, .18, .22], [.38, .33, .24], [.23, .26, .2], [.42, .4, .36]], WHITE = [.44, .43, .4], DRIVE = [.24, .235, .22], DOORS = [[.1, .05, .03], [.16, .03, .025], [.03, .05, .09], [.05, .05, .05]], ROOFS = [[.075, .07, .065], [.11, .098, .085], [.17, .075, .045], [.055, .055, .06], [.095, .075, .058]], ROAD = [.105, .105, .108];
type V = [number, number, number];

export interface Piece { x: number; z: number; position: Float32Array; normal: Int8Array; color: Uint8Array; index: Uint32Array }
class Buf { p: number[] = []; n: number[] = []; c: number[] = []; i: number[] = [];
  constructor(readonly x: number, readonly z: number) {}
  face(v: V[], col: number[], glass = 0) { const [a, b, d] = v, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, k = this.p.length / 3; for (const q of v) { this.p.push(q[0] - this.x, q[1], q[2] - this.z); this.n.push(...n.map(e => Math.round(e / l * 127)), 0); this.c.push(...col.map(e => Math.round(e * 255)), Math.round(glass * 255)); } for (let i = 2; i < v.length; i++) this.i.push(k, k + i - 1, k + i); }
}
/** Pure, so that it can be tested without a page. */
export function outskirts(map: MapData): Piece[] {
  const x0 = WORLD.x0, z0 = WORLD.z0, x1 = x0 + WORLD.size, z1 = z0 + WORLD.size, parts = new Map<string, Buf>(), out = (x: number, z: number) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
  const buf = (x: number, z: number) => { const i = Math.floor((x - x0) / SEG), j = Math.floor((z - z0) / SEG), k = `${i},${j}`; let b = parts.get(k); if (!b) parts.set(k, (b = new Buf(x0 + (i + .5) * SEG, z0 + (j + .5) * SEG))); return b; };
  const roads: number[][] = []; for (const e of map.edges) { if (e.cls > Cls.Service) continue; const p = e.pts, n = p.length; for (const [i, j] of [[0, 2], [n - 2, n - 4]]) if (!map.inWorld(p[i], p[i + 1], 7)) { const l = Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]) || 1; roads.push([p[i], p[i + 1], (p[i] - p[j]) / l, (p[i + 1] - p[j + 1]) / l, e.w / 2]); } }
  const flat = (x: number, z: number) => (z - x) / Math.SQRT2 < 330;
  for (const [a, b, dx, dz, w] of roads) { if (!flat(a, b)) continue; for (let t = -6; t < 280; t += 22) { const e = Math.min(280, t + 22), q = (s: number, d: number): V => { const x = a + dx * s - dz * d, z = b + dz * s + dx * d; return [x, map.height(x, z) + .07, z]; }; if (out(...(([x, , z]) => [x, z] as [number, number])(q((t + e) / 2, 0))) <= 0 && t > 0) continue; buf(a + dx * 20, b + dz * 20).face([q(t, -w), q(t, w), q(e, w), q(e, -w)], ROAD); } }
  const clear = (x: number, z: number, r: number) => roads.every(([a, b, dx, dz, w]) => { const t = (x - a) * dx + (z - b) * dz; return t < -20 || t > 300 || Math.abs((x - a) * dz - (z - b) * dx) > w + r; });
  const cu = [x0 - REACH, x1 + REACH].flatMap(x => [z0 - REACH, z1 + REACH].map(z => [C * x + S * z, C * z - S * x])), lo = (a: number) => Math.min(...cu.map(q => q[a])), hi = (a: number) => Math.max(...cu.map(q => q[a]));
  for (let j = Math.floor(lo(1) / ROW); j <= hi(1) / ROW; j++) for (let i = Math.floor(lo(0) / 19); i <= hi(0) / 19; i++) for (const side of [-1, 1]) {
    const r = (k: number) => rnd(i, j, k + (side > 0 ? 50 : 0)), u = (i + .5 + (r(1) - .5) * .2) * 19, w = 10.5 + r(2) * 4.6, d = 9 + r(3) * 3.4, v = (j + .5) * ROW + side * (13.5 + r(4) * 2 + d / 2); if (r(5) < .1 || Math.abs((((u / BLOCK) % 1) + 1) % 1 - .5) * BLOCK < 13) continue;
    const at = (a: number, b: number): [number, number] => [C * (u + a) - S * (v + b), S * (u + a) + C * (v + b)], [x, z] = at(0, 0), o = out(x, z); if (o < 13 || o > REACH || (o > 260 && r(5) < .5) || !flat(x, z) || !clear(x, z, 11)) continue;
    const g = map.height(x, z), two = r(6) < .42, near = o < 62, h = g + (two ? 5.7 : 3), rise = 1.7 + r(7) * .9, B = buf(x, z), wall = WALLS[Math.floor(r(8) * WALLS.length)].map(c => c * (.88 + r(9) * .2)), roof = ROOFS[Math.floor(r(10) * ROOFS.length)], P = (a: number, y: number, b: number): V => { const [X, Z] = at(a, b); return [X, y, Z]; }, W = w / 2, D = d / 2, e = .45;
    for (const [p, q] of [[[-W, D], [W, D]], [[W, D], [W, -D]], [[W, -D], [-W, -D]], [[-W, -D], [-W, D]]]) { B.face([P(p[0], g - .6, p[1]), P(q[0], g - .6, q[1]), P(q[0], h, q[1]), P(p[0], h, p[1])], wall, near ? 0 : .15); if (!near) continue;
      // first rows: real windows, because the grid of the far material knows nothing of these floors
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l, n = Math.max(2, Math.round(l / 3.3)), O = (t: number, y: number, e: number): V => P(p[0] + ux * t + uz * e, y, p[1] + uz * t - ux * e), pane = (t: number, y: number, a: number, b: number) => { if (o < 40) B.face([O(t - a - .1, y - .1, -.03), O(t + a + .1, y - .1, -.03), O(t + a + .1, y + b + .1, -.03), O(t - a - .1, y + b + .1, -.03)], WHITE); B.face([O(t - a, y, -.05), O(t + a, y, -.05), O(t + a, y + b, -.05), O(t - a, y + b, -.05)], wall, 1); };
      for (let k = 0; k < n; k++) for (const f of two ? [0, 1] : [0]) if (rnd(i * 7 + k, j, f + 90 + Math.round(ux * 2 + uz * 5)) > .22) pane(l * (k + .5) / n, g + .95 + f * 2.75, rnd(i + k, j * 3, 95) < .3 ? 1 : .62, 1.35); }
    const hip = r(11) < .55 ? D * .9 : 0, L: V = P(-W - (hip ? e : e * .6) + hip, h + rise, 0), R: V = P(W + (hip ? e : e * .6) - hip, h + rise, 0), a = P(-W - e, h - .12, D + e), b = P(W + e, h - .12, D + e), c = P(W + e, h - .12, -D - e), f = P(-W - e, h - .12, -D - e); B.face([a, b, R, L], roof); B.face([c, f, L, R], roof); if (near) { const dn = (v: V): V => [v[0], v[1] - .1, v[2]]; B.face([L, R, b, a].map(dn) as V[], WHITE); B.face([R, L, f, c].map(dn) as V[], WHITE); } if (hip) { B.face([b, c, R], roof); B.face([f, a, L], roof); } else { B.face([P(W, h, D), P(W, h, -D), P(W, h + rise - .1, 0)], wall); B.face([P(-W, h, -D), P(-W, h, D), P(-W, h + rise - .1, 0)], wall); }
    // close to the border: a garage wing towards the street with its own gable, a drive and a front door
    if (o < 110 && out(...at(0, -side * (D + 4))) > 8) { const f = -side, k = r(12) < .5 ? -1 : 1, gw = 2.8, gd = 3.4, c0 = k * (W - gw), z0 = f * D, z1 = f * (D + gd), gh = g + 2.75, gr = gh + 1.25, X = (a: number) => c0 + a * f, Q = (v: V[], col: number[]) => B.face(v, col);
      Q([P(X(-gw), g - .6, z1), P(X(gw), g - .6, z1), P(X(gw), gh, z1), P(X(0), gr - .1, z1), P(X(-gw), gh, z1)], wall); Q([P(X(gw), g - .6, z1), P(X(gw), g - .6, z0), P(X(gw), gh, z0), P(X(gw), gh, z1)], wall); Q([P(X(-gw), g - .6, z0), P(X(-gw), g - .6, z1), P(X(-gw), gh, z1), P(X(-gw), gh, z0)], wall);
      const y0 = gh - .12, w2 = gw + .35, z2 = z1 + f * .4, z3 = f * (D - .6); Q([P(X(w2), y0, z2), P(X(w2), y0, z3), P(X(0), gr, z3), P(X(0), gr, z2)], roof); Q([P(X(-w2), y0, z3), P(X(-w2), y0, z2), P(X(0), gr, z2), P(X(0), gr, z3)], roof);
      const e1 = z1 + f * .04, e0 = z0 + f * .04, d0 = c0 - k * (gw + 1.7); Q([P(X(-2.2), g, e1), P(X(2.2), g, e1), P(X(2.2), g + 2.2, e1), P(X(-2.2), g + 2.2, e1)], WHITE); Q([P(d0 - .55 * f, g + .15, e0), P(d0 + .55 * f, g + .15, e0), P(d0 + .55 * f, g + 2.25, e0), P(d0 - .55 * f, g + 2.25, e0)], DOORS[Math.floor(r(13) * 4)]);
      const y = (a: number, b: number) => { const [p, q] = at(a, b); return map.height(p, q) + .06; }, far = z1 + f * 6.5; if (out(...at(c0, far)) > 4) Q([P(X(-2.3), y(X(-2.3), far), far), P(X(2.3), y(X(2.3), far), far), P(X(2.3), y(X(2.3), z1), z1), P(X(-2.3), y(X(-2.3), z1), z1)], DRIVE); }
  }
  return [...parts.values()].filter(b => b.i.length).map(b => ({ x: b.x, z: b.z, position: new Float32Array(b.p), normal: new Int8Array(b.n), color: new Uint8Array(b.c), index: new Uint32Array(b.i) }));
}
export function outskirtsGroup(map: MapData, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group(); g.name = 'buildings-outskirts';
  for (const p of outskirts(map)) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(p.position, 3)); q.setAttribute('normal', new THREE.BufferAttribute(p.normal, 4, true)); q.setAttribute('color', new THREE.BufferAttribute(p.color, 4, true)); q.setIndex(new THREE.BufferAttribute(p.position.length / 3 < 65536 ? new Uint16Array(p.index) : p.index, 1)); q.computeBoundingSphere(); const m = new THREE.Mesh(q, mat); m.position.set(p.x, 0, p.z); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true; m.name = 'buildings-outskirts'; m.raycast = () => {}; g.add(m); }
  return g;
}
