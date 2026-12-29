/** Puts one room into the world: geometry with its baked light, collision boxes, moving parts, and takes everything away again. */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Game } from '../core/types';
import type { Mesh, Part } from './kit/mesh';
import type { Own, Plan } from './plan';
import { ROOM } from './surface';

export interface Baked { verts: number; tris: number; sum: number; range: number[]; grid: [number, number, number]; planes: Uint8Array }
/** Same fingerprint as tools/assets/interiors/bake.mjs. */
export function check(m: Mesh) { let h = 7; for (let i = 0; i < m.P.length; i += 17) h = (Math.imul(h, 31) + Math.round(m.P[i] * 50)) | 0; return h; }
export function decode(b: Uint8Array): Baked {
  const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))), p = b.slice(4 + n), total = head.verts + head.grid[0] * head.grid[1] * head.grid[2] * 6;
  for (let k = 0; k < 15; k++) { let v = 0; for (let i = k * total, e = i + total; i < e; i++) p[i] = v = (v + p[i]) & 255; } for (const k of [0, 3]) for (let i = 0; i < total; i++) { const g = p[(k + 1) * total + i]; p[k * total + i] += g; p[(k + 2) * total + i] += g; } return { ...head, planes: p };
}
export async function loadLight(g: Game, id: string): Promise<Baked | null> {
  try { const r = await fetch(g.assets.url(`assets/interiors/${id}.bin`)); if (!r.ok) throw new Error(String(r.status)); const raw = new Uint8Array(await r.arrayBuffer()); if (raw[0] !== 0x1f) return decode(raw); /* the server unpacked it */ return decode(new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())); } catch (e) { console.warn(`[interiors] no light for ${id}:`, e); return null; }
}

const DEPTH = new THREE.MeshBasicMaterial({ name: 'interior depth', colorWrite: false, polygonOffset: true, polygonOffsetFactor: .5, polygonOffsetUnits: 2 });

export class Place {
  root = new THREE.Group(); private mesh: THREE.Mesh | null = null; private first: THREE.Mesh | null = null; private geo: THREE.BufferGeometry | null = null; moving = new Map<string, THREE.Mesh>(); private cols: RAPIER.Collider[] = []; private shown = ''; private order!: Uint32Array; light: Baked | null = null; tris = 0;
  constructor(private g: Game, readonly plan: Plan, readonly origin: THREE.Vector3, private mat: THREE.Material | null) { this.root.position.copy(origin); this.root.name = 'interior'; }
  /** Walls and furniture people bump into. */
  solids() { const { g, origin: o } = this; for (const s of this.plan.mesh.solids) this.cols.push(g.physics.addBox({ x: s.x + o.x, y: s.y + o.y, z: s.z + o.z }, { x: s.w / 2, y: s.h / 2, z: s.d / 2 }, s.ry, { kind: 'static', name: 'interior', surface: 'wood' })); const [a, b] = this.plan.box; this.cols.push(g.physics.addBox({ x: (a[0] + b[0]) / 2 + o.x, y: b[1] + .25 + o.y, z: (a[2] + b[2]) / 2 + o.z }, { x: (b[0] - a[0]) / 2 + 1, y: .25, z: (b[2] - a[2]) / 2 + 1 }, 0, { kind: 'static', name: 'interior' })); }
  /** Takes the seat, and whatever a pair of knees touches, out of the way while somebody sits there; otherwise people are pushed up and sit on the table. */
  seat(x: number, z: number, taken: boolean) { for (const [i, s] of this.plan.mesh.solids.entries()) { if (s.y + s.h / 2 > 1.4 || s.y + s.h / 2 < .2) continue; const c = Math.cos(s.ry), n = Math.sin(s.ry), dx = x - s.x, dz = z - s.z, u = Math.max(0, Math.abs(dx * c - dz * n) - s.w / 2), v = Math.max(0, Math.abs(dx * n + dz * c) - s.d / 2); if (u * u + v * v < .38 * .38) this.cols[i].setEnabled(!taken); } }
  /** Turns the plan into buffers. Light that does not belong to this geometry is ignored. */
  build(light: Baked | null) {
    if (!this.mat) return; const m = this.plan.mesh, n = m.verts, geo = (this.geo = new THREE.BufferGeometry()), N = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) N[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, m.N[i * 3 + k])) * 127);
    if (light && (light.verts !== n || light.sum !== check(m))) { console.warn(`[interiors] the baked light is out of date: ${light.verts} vertices, room has ${n}. Run tools/assets/interiors/bake.mjs`); light = null; } this.light = light; const rows = light ? n + light.grid[0] * light.grid[1] * light.grid[2] * 6 : 0, pack = (a: number, b: number, c: number, d: number) => { const o = new Uint8Array(n * 4); if (!light) o.fill(90); else for (const [k, q] of [a, b, c, d].entries()) if (q >= 0) { const p = light.planes, at = q * rows; for (let i = 0; i < n; i++) o[i * 4 + k] = p[at + i]; } return new THREE.BufferAttribute(o, 4, true); };
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(m.P), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(m.U), 2)); geo.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(m.C), 4, true)); geo.setAttribute('aMat', new THREE.BufferAttribute(new Uint8Array(m.A), 4)); geo.setAttribute('aSky', pack(0, 1, 2, 6)); geo.setAttribute('aLamp', pack(3, 4, 5, -1)); geo.setAttribute('aSunA', pack(7, 8, 9, 10)); geo.setAttribute('aSunB', pack(11, 12, 13, 14));
    { const [a, b] = this.plan.box, q = new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); geo.boundingSphere = new THREE.Sphere(q, q.distanceTo(new THREE.Vector3(...b)) + 2); /* the arrays are let go after the upload */ } const r = light?.range ?? [1, 1, 1, .1]; ROOM.uInRange.value.set(r[0], r[1], r[2], r[3]); this.order = new Uint32Array(m.I); this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.name = 'room'; this.root.add(this.mesh);
    // Depth first: furniture covers most of a room several times over, and the real shader is not cheap. This draw is, and it leaves one shaded layer per pixel.
    const first = (this.first = new THREE.Mesh(geo, DEPTH)); first.name = 'room depth'; first.renderOrder = -20; first.frustumCulled = false; this.mesh.renderOrder = -10; this.root.add(first);
    for (const p of m.parts) if (p.move) { const g2 = new THREE.BufferGeometry(); for (const k in geo.attributes) g2.setAttribute(k, geo.attributes[k]); g2.setIndex(new THREE.BufferAttribute(this.order.slice(p.i0, p.i1), 1)); g2.boundingSphere = geo.boundingSphere; const q = new THREE.Mesh(g2, this.mat), pivot = new THREE.Group(); q.position.set(-p.pivot[0], -p.pivot[1], -p.pivot[2]); pivot.position.set(...p.pivot); pivot.add(q); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; this.root.add(pivot); this.moving.set(p.name, pivot as unknown as THREE.Mesh); }
    for (const k of ['position', 'normal', 'uv', 'aCol', 'aMat', 'aSky', 'aLamp', 'aSunA', 'aSunB']) (geo.attributes[k] as THREE.BufferAttribute).onUpload(function (this: { array: unknown }) { this.array = null as never; });
  }
  /** Clear panes: display cases. One more draw call, no shadow. */
  glass(mat: THREE.Material) { const m = this.plan.glass; if (!m) return; m.finish(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(m.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(m.N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(m.U, 2)); g.setIndex(m.I); const q = new THREE.Mesh(g, mat); q.name = 'glass'; q.userData.noProbe = true; q.renderOrder = 2; this.root.add(q); }
  /** Leaves out the parts the player does not have yet. */
  show(own: Own) {
    if (!this.mesh || !this.geo) return; const s = this.plan.state?.(own) ?? {}, key = JSON.stringify(s); if (key === this.shown) return; this.shown = key; const cut: Part[] = this.plan.mesh.parts.filter(p => p.move || s[p.name] === false), I = this.order, out = new Uint32Array(I.length); let n = 0, at = 0; for (const p of [...cut.sort((a, b) => a.i0 - b.i0), { i0: I.length, i1: I.length }]) { if (p.i0 < at) continue; out.set(I.subarray(at, p.i0), n); n += p.i0 - at; at = p.i1; } this.geo.setIndex(new THREE.BufferAttribute(out.slice(0, n), 1)); this.tris = n / 3;
  }
  /** Baked light at a point for people: sky, lamps, accent, sun bounce of the hour. */
  private at = new THREE.Vector3();
  sample(p: THREE.Vector3): number {
    const L = this.light; if (!L) return .4; const [a, b] = this.plan.box, q = this.at.copy(p).sub(this.origin), n = L.grid, f = [q.x, q.y, q.z].map((v, k) => Math.max(0, Math.min(n[k] - 1.001, ((v - a[k]) / (b[k] - a[k]) - .06) / .88 * (n[k] - 1)))), i = f.map(Math.floor), t = f.map((v, k) => v - i[k]), rows = L.verts + n[0] * n[1] * n[2] * 6, R = ROOM; let sum = 0;
    for (let c = 0; c < 8; c++) { const o = [c & 1, (c >> 1) & 1, c >> 2], w = o.reduce((s, v, k) => s * (v ? t[k] : 1 - t[k]), 1); if (w < 1e-4) continue; const id = L.verts + ((i[2] + o[2]) * n[1] * n[0] + (i[1] + o[1]) * n[0] + i[0] + o[0]) * 6; for (let d = 0; d < 6; d++) { const g = (k: number, r: number) => { const v = L.planes[k * rows + id + d] / 255; return v * v * L.range[r]; }; let s = 0; for (let h = 0; h < 8; h++) s += g(7 + h, 3) * R.uInHour.value[h >> 2].getComponent(h & 3); sum += w / 6 * (g(1, 0) * R.uInSky.value.y + g(4, 1) * R.uInLamp.value.y + g(6, 2) * R.uInAcc.value.y + s * R.uInSun.value.y); } } return sum;
  }
  dispose() { for (const c of this.cols) this.g.physics.removeCollider(c); this.cols = []; this.root.removeFromParent(); this.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.name !== 'window view') m.geometry.dispose(); }); this.geo?.dispose(); this.mesh = null; }
}
