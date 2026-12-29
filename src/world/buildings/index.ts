/** Buildings: streams generated chunks round the focus. See docs/notes/buildings.md. */
import * as THREE from 'three';
import { CHUNKS } from '../../core/mapdata';
import { ChunkStreamer, chunkAt, type Chunk } from '../../core/streaming';
import type { SystemFactory } from '../../core/types';
import type RAPIER from '@dimforge/rapier3d-compat';
import './api';
import { Catalog } from './catalog';
import { Pool } from './pool';
import { createMaterials, type BuildingMaterials } from './materials';
import { design } from './generate';
import { Context } from './site';
import { FarField } from './farfield';
import { S, type ChunkMesh, type Door, type Lod, type SlotMesh } from './types';

export const TUNING = { /** Full detail within this distance of a chunk; shrinks when the budget is spent. */ nearRadius: 140, midRadius: 800, solidRadius: 330, /** Triangles of the near and mid sets together. */ budget: 900_000, margin: 32 };
interface Loaded { meshes: THREE.Mesh[]; tris: number }
interface Solid { collider: RAPIER.Collider | null; doors: Door[]; windows?: Float32Array }

export function toGeometry(s: SlotMesh): THREE.BufferGeometry {
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(s.position, 3)); q.setAttribute('normal', new THREE.BufferAttribute(s.normal, 4, true)); q.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2)); q.setAttribute('color', new THREE.BufferAttribute(s.color, 4, true)); q.setAttribute('aId', new THREE.BufferAttribute(s.aId, 4));
  if (s.aGrid) q.setAttribute('aGrid', new THREE.BufferAttribute(s.aGrid, 4)); if (s.aWin) q.setAttribute('aWin', new THREE.BufferAttribute(s.aWin, 4, true)); q.setIndex(new THREE.BufferAttribute(s.position.length / 3 < 65536 ? new Uint16Array(s.index) : s.index, 1)); q.computeBoundingSphere(); return q;
}
const distance = (c: Chunk, x: number, z: number) => Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1));

const factory: SystemFactory = g => {
  // Without a DOM (tests, servers) only colliders and doors are needed; ?buildings=full forces everything.
  const visuals = typeof document !== 'undefined' || g.params.get('buildings') === 'full', root = new THREE.Group(); root.name = 'buildings';
  let catalog: Catalog, pool: Pool, mats: BuildingMaterials, far: FarField | null = null, skipped = -1, epoch = 0; const doorCache = new Map<string, Door[]>(), cost = new Map<number, number>();
  const all = Array.from({ length: CHUNKS * CHUNKS }, (_, k) => chunkAt(k % CHUNKS, (k / CHUNKS) | 0));

  /** One level per chunk. Checked every frame: async loads land in any order. */
  const pickLevels = () => { for (const [k, m] of mid.loaded) { const on = !near.loaded.has(k); for (const q of m.v.meshes) q.visible = on; } if (far) for (const c of all) far.show(c.key, !near.loaded.has(c.key) && !mid.loaded.has(c.key)); };
  const build = (lod: Lod, prio: number, c: Chunk) => pool.run(lod, prio, () => catalog.job(c.key));
  const place = (r: ChunkMesh, c: Chunk, pick: (slot: number) => THREE.Material): Loaded => ({ tris: r.tris, meshes: r.slots.map(s => { const m = new THREE.Mesh(toGeometry(s), pick(s.slot)); m.position.set(c.x0, 0, c.z0); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.name = `buildings-${r.lod}-${c.key}-${s.slot}`; root.add(m); return m; }) });
  const drop = (v: Loaded) => { for (const m of v.meshes) { root.remove(m); m.geometry.dispose(); } };
  const visual = (lod: 'near' | 'mid', radius: number, prio: number, concurrency: number, pick: (slot: number) => THREE.Material) => new ChunkStreamer<Loaded>({ radius, margin: TUNING.margin, concurrency, unload: drop, load(c) { if (!catalog.chunks[c.key].length) return { meshes: [], tris: 0 }; const e = epoch, end = (r: ChunkMesh) => { if (e !== epoch) return { meshes: [], tris: 0 }; const v = place(r, c, pick); if (lod === 'near') cost.set(c.key, r.tris); return v; }, r = build(lod, prio, c); return r instanceof Promise ? r.then(end) : end(r); } });
  const near = visual('near', TUNING.nearRadius, 1, 2, s => mats.near[s]), mid = visual('mid', TUNING.midRadius, 2, 3, s => (s === S.roofing ? mats.roof : mats.facade));
  const solid = new ChunkStreamer<Solid>({ radius: TUNING.solidRadius, margin: 64, concurrency: 3, unload(v) { if (v.collider) g.physics.removeCollider(v.collider); },
    load(c) { if (!catalog.chunks[c.key].length) return { collider: null, doors: [] }; const e = epoch, end = (r: ChunkMesh): Solid => ({ collider: r.solid && e === epoch ? g.physics.addTrimesh(r.solid.verts, r.solid.indices, { kind: 'static', name: 'building' }) : null, doors: r.doors, windows: r.windows }), r = build('solid', 0, c); return r instanceof Promise ? r.then(end) : end(r); } });

  /** Largest near radius whose chunks fit the budget; unseen chunks are estimated from their building count. */
  const fitRadius = (x: number, z: number) => { let left = TUNING.budget; for (const m of mid.loaded.values()) if (m.v.meshes[0]?.visible) left -= m.v.tris; const c = all.map(q => ({ q, d: distance(q, x, z) })).filter(q => q.d < TUNING.nearRadius + TUNING.margin).sort((a, b) => a.d - b.d); for (const { q, d } of c) { left -= cost.get(q.key) ?? catalog.chunks[q.key].length * 1300; if (left < 0 && d > 0) return Math.min(TUNING.nearRadius, Math.max(1, d - TUNING.margin - 1)); } return TUNING.nearRadius; };

  /** (Re)starts everything when the landmark skip list is first known or changes. */
  const reset = () => {
    skipped = g.landmarks.replaces.size; epoch++; catalog = new Catalog(g.map, g.landmarks.replaces); doorCache.clear(); cost.clear(); for (const s of [near, mid]) for (const [k, e] of s.loaded) { drop(e.v); s.loaded.delete(k); } for (const [k, e] of solid.loaded) { if (e.v.collider) g.physics.removeCollider(e.v.collider); solid.loaded.delete(k); }
    if (!visuals) return; far?.dispose(); const f = (far = new FarField(root, mats.far)), e = epoch, keys = all.filter(c => catalog.chunks[c.key].length); let next = 0; const parts: ChunkMesh[] = []; // the horizon goes last and never blocks nearer work
    const pull = (): void => { const c = keys[next++]; if (!c) return; const r = build('far', 10, c), end = (q: ChunkMesh) => { if (e !== epoch) return; parts.push(q); if (parts.length === keys.length) f.build(parts); else pull(); }; r instanceof Promise ? r.then(end, err => { console.error('[buildings] far', c.key, err); end({ key: c.key, lod: 'far', slots: [], doors: [], tris: 0, ms: 0 }); }) : farSync.push(() => end(r)); }; for (let i = 0; i < 4; i++) pull();
  };
  const farSync: (() => void)[] = [];

  g.buildings = {
    doors(id) { let d = doorCache.get(id); if (d) return d; const b = catalog?.byId.get(id); if (!b) return []; const job = catalog.job(Math.max(0, catalog.chunks.findIndex(c => c.includes(b))), [b]); d = design(b, new Context(job)).doors.sort((p, q) => +(q.kind === 'main') - +(p.kind === 'main')); doorCache.set(id, d); return d; },
    doorsNear(x, z, r) { const o: { d: Door; q: number }[] = []; for (const { c, v } of solid.loaded.values()) if (distance(c, x, z) < r + 130) for (const d of v.doors) { const q = Math.hypot(d.x - x, d.z - z); if (q <= r) o.push({ d, q }); } return o.sort((a, b) => a.q - b.q).map(e => e.d); },
    windowsNear(x, z, r) { const o: number[][] = []; for (const { c, v } of solid.loaded.values()) if (v.windows && distance(c, x, z) < r + 130) for (let i = 0; i < v.windows.length; i += 7) if (Math.hypot(v.windows[i] - x, v.windows[i + 2] - z) <= r) o.push([...v.windows.subarray(i, i + 7)]); return o; },
    ready: (x, z, r = 0) => skipped >= 0 && solid.ready(x, z, r),
    roofTop(id) { const b = catalog?.byId.get(id); return b ? Math.max((b.lo + b.hi) / 2, b.hi - b.h * .4) + b.h : null; },
    stats() { let nt = 0, mt = 0, dc = far?.ready ? 1 : 0; for (const e of near.loaded.values()) { nt += e.v.tris; dc += e.v.meshes.length; } for (const e of mid.loaded.values()) if (e.v.meshes[0]?.visible) { mt += e.v.tris; dc += e.v.meshes.length; } return { near: near.loaded.size, mid: mid.loaded.size, far: far?.chunks ?? 0, solid: solid.loaded.size, nearTris: nt, midTris: mt, farTris: far?.tris ?? 0, drawCalls: dc, nearRadius: near.radius, pending: pool?.pending ?? 0 }; },
  };

  let tick = 0;
  return {
    id: 'buildings',
    init() { pool = new Pool(visuals ? Math.max(1, Math.min(3, (globalThis.navigator?.hardwareConcurrency ?? 4) - 2)) : 0); if (visuals) { mats = createMaterials(g); g.scene.add(root); } },
    start() { reset(); },
    update() {
      const { x, z } = g.focus; if (g.landmarks.replaces.size !== skipped) reset(); solid.update(x, z); if (!visuals) return;
      if (tick++ % 15 === 0) near.radius = fitRadius(x, z); near.update(x, z); mid.update(x, z); farSync.splice(0, 2).forEach(f => f()); pickLevels();
    },
    dispose() { epoch++; pool.dispose(); for (const s of [near, mid]) for (const e of s.loaded.values()) drop(e.v); for (const e of solid.loaded.values()) if (e.v.collider) g.physics.removeCollider(e.v.collider); far?.dispose(); mats?.dispose(); g.scene.remove(root); delete g.buildings; },
  };
};
export default factory;
